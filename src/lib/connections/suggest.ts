import type { ConnectionCheck } from "@/lib/pipeline/schemas";
import {
  findBrainCandidates,
  loadRecordingSources,
  recordingsMissingEmbedding,
  saveRecordingEmbeddings,
  saveSuggestions,
  type BrainCandidate,
} from "./store";
import { recordingEmbeddingText, recordingPoints } from "./text";

/**
 * Menyusun saran koneksi untuk satu rekaman (docs/PLAN.md bagian 11): embedding yang belum ada dihitung, brain kandidat
 * dicari, lalu AI memeriksa mana yang benar terkait. Panggilan AI disuntikkan supaya bisa diuji tanpa penyedia.
 */

export interface SuggestDeps {
  embed(texts: string[]): Promise<number[][]>;
  embedModel: string;
  judge(input: { recording: { title: string; points: string[] }; candidates: BrainCandidate[] }): Promise<ConnectionCheck>;
}

export interface SuggestResult {
  embedded: number;
  candidates: number;
  saved: number;
}

const EMBED_BATCH = 20;

export async function suggestConnections(
  databaseUrl: string,
  userId: string,
  recordingId: string,
  deps: SuggestDeps,
): Promise<SuggestResult> {
  const missing = await recordingsMissingEmbedding(databaseUrl, userId, recordingId);
  const sources = await loadRecordingSources(databaseUrl, userId, [...new Set([recordingId, ...missing])]);
  const toEmbed = sources.filter((s) => missing.includes(s.id));
  for (let i = 0; i < toEmbed.length; i += EMBED_BATCH) {
    const batch = toEmbed.slice(i, i + EMBED_BATCH);
    const vectors = await deps.embed(batch.map((s) => recordingEmbeddingText(s.title, s.parts)));
    if (vectors.length !== batch.length) throw new Error(`embedding: ${vectors.length} vektor untuk ${batch.length} rekaman`);
    await saveRecordingEmbeddings(
      databaseUrl,
      userId,
      batch.map((s, j) => ({ recordingId: s.id, embedding: vectors[j] })),
      deps.embedModel,
    );
  }

  const candidates = await findBrainCandidates(databaseUrl, userId, recordingId);
  const self = sources.find((s) => s.id === recordingId);
  if (candidates.length === 0 || !self) return { embedded: toEmbed.length, candidates: candidates.length, saved: 0 };

  const check = await deps.judge({ recording: { title: self.title, points: recordingPoints(self.parts) }, candidates });
  const related = check.saran
    .filter((s) => s.terkait && s.topik && s.alasan)
    .map((s) => ({ verdict: s, candidate: candidates[s.nomor - 1] }))
    .filter((x): x is { verdict: (typeof check.saran)[number]; candidate: BrainCandidate } => x.candidate !== undefined);
  const unique = new Map(related.map((x) => [x.candidate.brainId, x]));
  await saveSuggestions(
    databaseUrl,
    userId,
    recordingId,
    [...unique.values()].map(({ verdict, candidate }) => ({
      brainId: candidate.brainId,
      score: candidate.score,
      topic: verdict.topik,
      reason: verdict.alasan,
    })),
  );
  return { embedded: toEmbed.length, candidates: candidates.length, saved: unique.size };
}

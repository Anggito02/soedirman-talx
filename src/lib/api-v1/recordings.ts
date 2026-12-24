import { z } from "zod";
import { readAccount } from "@/lib/account/bootstrap";
import { readAsUser } from "@/lib/db/client";
import { docToMindMap } from "@/lib/maps/mindmap-doc";
import { getMapEdit } from "@/lib/maps/edit-store";
import { buildMindMap, type MindMap, type MindMapNode } from "@/lib/recordings/mindmap";
import { getBrainVersion, getRecordingContent, getRecordingHeader, listExtractions } from "@/lib/recordings/queries";
import { recordingMapFor } from "@/lib/recordings/recording-map";
import { nameLayers, namesOf, withSpeakerNames } from "@/lib/recordings/speakers";
import { readOwnRecording, readProgress } from "@/lib/recordings/store";

/**
 * Data rekaman untuk API v1 (docs/PLAN.md bagian 41.3). Aplikasi hanya melihat rekaman milik pemilik token yang
 * dibuatnya sendiri (`recordings.client_id`); semua kueri lewat `readAsUser`, jadi Row Level Security tetap berlaku.
 */

/** Rekaman milik pengguna yang dibuat aplikasi ini; selain itu dianggap tidak ada. */
export async function isClientRecording(databaseUrl: string, userId: string, clientId: string, recordingId: string): Promise<boolean> {
  const own = await readOwnRecording(databaseUrl, userId, recordingId);
  return own !== null && own.client_id === clientId;
}

const listRow = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  session_type: z.string(),
  duration_ms: z.number().nullable(),
  recorded_at: z.coerce.date(),
  created_at: z.coerce.date(),
  /** `created_at` utuh sampai mikrodetik, untuk kursor (toISOString memotong ke milidetik). */
  cursor_at: z.string(),
});

export interface V1RecordingItem {
  id: string;
  title: string;
  status: string;
  sessionType: string;
  durationMs: number | null;
  recordedAt: string;
  createdAt: string;
}

const encodeCursor = (createdAt: string, id: string) => btoa(`${createdAt}|${id}`).replace(/=+$/, "");

/** Waktu dari Postgres (`created_at::text`), mis. `2026-12-24 10:00:00.123456+00`. */
const PG_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/;
const UUID = z.uuid();

/** Kursor dari jawaban sebelumnya; `null` bila tidak sah, supaya Postgres tidak menolaknya dengan galat server. */
export function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  try {
    const [createdAt, id, extra] = atob(cursor).split("|");
    if (extra !== undefined || !createdAt || !PG_TIMESTAMP.test(createdAt) || !UUID.safeParse(id).success) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/** Rekaman buatan aplikasi ini, terbaru dulu. */
export async function listClientRecordings(
  databaseUrl: string,
  userId: string,
  clientId: string,
  cursor: { createdAt: string; id: string } | null,
  limit: number,
): Promise<{ items: V1RecordingItem[]; nextCursor: string | null }> {
  const rows = await readAsUser(databaseUrl, userId, (q) =>
    cursor
      ? q`select id, title, status, session_type, duration_ms, recorded_at, created_at, created_at::text as cursor_at from recordings
           where owner_id = ${userId} and client_id = ${clientId}::uuid
             and (created_at, id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)
           order by created_at desc, id desc limit ${limit + 1}`
      : q`select id, title, status, session_type, duration_ms, recorded_at, created_at, created_at::text as cursor_at from recordings
           where owner_id = ${userId} and client_id = ${clientId}::uuid
           order by created_at desc, id desc limit ${limit + 1}`,
  );
  const parsed = z.array(listRow).parse(rows);
  const items = parsed.slice(0, limit).map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    sessionType: r.session_type,
    durationMs: r.duration_ms,
    recordedAt: r.recorded_at.toISOString(),
    createdAt: r.created_at.toISOString(),
  }));
  const last = parsed[limit - 1];
  return { items, nextCursor: parsed.length > limit && last ? encodeCursor(last.cursor_at, last.id) : null };
}

export interface V1RecordingStatus {
  id: string;
  title: string;
  status: string;
  progress: string | null;
  error: string | null;
  stale: boolean;
  durationMs: number | null;
  recordedAt: string;
  hasSummary: boolean;
}

export async function readClientStatus(databaseUrl: string, userId: string, recordingId: string): Promise<V1RecordingStatus | null> {
  const [header, progress] = await Promise.all([getRecordingHeader(databaseUrl, userId, recordingId), readProgress(databaseUrl, userId, recordingId)]);
  if (!header || !progress) return null;
  return {
    id: header.id,
    title: header.title,
    status: progress.status,
    progress: progress.progress,
    error: progress.error,
    stale: progress.stale,
    durationMs: header.durationMs,
    recordedAt: header.recordedAt,
    hasSummary: header.hasSummary,
  };
}

/** Simpul mind map untuk API: tanpa warna dan penanda tampilan. */
export interface V1MindMapNode {
  kind: string;
  text: string;
  ms: number | null;
  by?: string;
  note?: string;
  children: V1MindMapNode[];
}

function apiNode(node: MindMapNode): V1MindMapNode {
  return {
    kind: node.kind,
    text: node.text,
    ms: node.ms,
    ...(node.by ? { by: node.by } : {}),
    ...(node.note ? { note: node.note } : {}),
    children: node.children.map(apiNode),
  };
}

export interface V1Intisari {
  recording: { id: string; title: string; sessionType: string; status: string; recordedAt: string; durationMs: number | null; speakerCount: number };
  brain: { id: string; name: string; type: "main" | "collective" };
  summaryCreatedAt: string;
  inti: string;
  poinKunci: Array<{ teks: string; ms: number | null }>;
  mindMap: { center: string; form: MindMap["form"]; edited: boolean; branches: V1MindMapNode[] };
  teamBrains: Array<{ id: string; name: string; hasSummary: boolean }>;
}

const teamBrainRow = z.object({ id: z.string(), name: z.string(), has_summary: z.boolean() });

export type IntisariResult = { ok: true; intisari: V1Intisari } | { ok: false; reason: "not_found" | "summary_unavailable" };

/**
 * Intisari rekaman: sama dengan yang dilihat pengguna di halaman rekaman. Nama pembicara diterapkan, dan mind map
 * memakai suntingan pengguna bila ada. `brainId` memilih versi Team Brain (Collective Brain yang memuat rekaman ini).
 */
export async function readIntisari(databaseUrl: string, userId: string, recordingId: string, brainId: string | null): Promise<IntisariResult> {
  const [header, account, detail, teamRows] = await Promise.all([
    getRecordingHeader(databaseUrl, userId, recordingId),
    readAccount(databaseUrl, userId),
    getRecordingContent(databaseUrl, userId, recordingId),
    readAsUser(
      databaseUrl,
      userId,
      (q) => q`select b.id, b.name,
                      exists (select 1 from summaries s where s.recording_id = ${recordingId} and s.brain_id = b.id) as has_summary
               from brain_recordings br join brains b on b.id = br.brain_id
               where br.recording_id = ${recordingId} and b.type = 'collective'
               order by b.name`,
    ),
  ]);
  if (!header || !account) return { ok: false, reason: "not_found" };
  const teamBrains = z
    .array(teamBrainRow)
    .parse(teamRows)
    .map((b) => ({ id: b.id, name: b.name, hasSummary: b.has_summary }));

  let brain: V1Intisari["brain"];
  let summary: { layers: NonNullable<typeof detail.summary>["layers"]; createdAt: string } | null;
  if (brainId) {
    const team = teamBrains.find((b) => b.id === brainId);
    if (!team) return { ok: false, reason: "not_found" };
    brain = { id: team.id, name: team.name, type: "collective" };
    summary = (await getBrainVersion(databaseUrl, userId, recordingId, brainId)).summary;
  } else {
    brain = { id: account.mainBrain.id, name: account.mainBrain.name, type: "main" };
    summary = detail.summary;
  }
  if (!summary) return { ok: false, reason: "summary_unavailable" };

  const edit = await getMapEdit(databaseUrl, userId, { recordingId, brainId: brain.id, kind: "mindmap" });
  const names = namesOf(detail.speakers);
  const layers = nameLayers(summary.layers, names);
  const startOf = new Map(detail.segments.map((s) => [s.seq, s.startMs]));
  const timeOf = (sumber: number[]) => {
    const times = sumber.map((seq) => startOf.get(seq)).filter((t): t is number => t !== undefined);
    return times.length ? Math.min(...times) : null;
  };
  const edited = Boolean(edit?.editedAt && edit.kind === "mindmap");
  let mindMap: MindMap;
  if (edit?.editedAt && edit.kind === "mindmap") {
    mindMap = docToMindMap(edit.doc);
  } else {
    // Peta konsep (berat untuk rekaman panjang) hanya dipakai mind map pembelajaran yang punya bagian contoh
    // (syarat yang sama dengan buildMindMap), jadi hanya dihitung saat itu.
    const needsMap = layers.khusus?.jenis === "learning" && layers.khusus.contoh !== undefined;
    const map = needsMap
      ? recordingMapFor({
          extractions: await listExtractions(databaseUrl, userId, recordingId),
          layers: summary.layers,
          segments: detail.segments,
          otherTitle: "Lain-lain",
          rename: (text) => withSpeakerNames(text, names),
        })
      : null;
    mindMap = buildMindMap(layers, header.title, timeOf, { followUp: "Tindak lanjut", differences: "Perbedaan pendapat" }, map && map.concepts.length > 0 ? map : null);
  }

  return {
    ok: true,
    intisari: {
      recording: {
        id: header.id,
        title: header.title,
        sessionType: header.sessionType,
        status: header.status,
        recordedAt: header.recordedAt,
        durationMs: header.durationMs,
        speakerCount: new Set(detail.segments.map((s) => s.speaker).filter((s) => s !== null)).size,
      },
      brain,
      summaryCreatedAt: summary.createdAt,
      inti: layers.inti,
      poinKunci: layers.poinKunci.map((p) => ({ teks: p.teks, ms: timeOf(p.sumber) })),
      mindMap: { center: mindMap.center, form: mindMap.form, edited, branches: mindMap.branches.map(apiNode) },
      teamBrains,
    },
  };
}

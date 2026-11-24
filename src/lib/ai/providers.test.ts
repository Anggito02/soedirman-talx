import { describe, expect, it } from "vitest";
import { encodeWav } from "@/lib/audio/wav";
import { deepgramUrl, DeepgramTranscriber, mapDeepgramOutput } from "./deepgram";
import { GeminiSpeechSynthesizer, parseWav } from "./gemini-tts";

const fakeFetch = (status: number, body: unknown, calls: Array<{ url: string; init?: RequestInit }> = []) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;

describe("Deepgram", () => {
  const sample = {
    metadata: { duration: 34.78 },
    results: {
      utterances: [
        { start: 0, end: 1.0, transcript: " Selamat pagi. ", confidence: 0.96, speaker: 0 },
        { start: 5.8, end: 7.0, transcript: "Saya paham.", confidence: 1, speaker: 1 },
        { start: 8, end: 8.2, transcript: "  ", confidence: 0.4, speaker: 1 },
      ],
    },
  };

  it("memetakan ujaran menjadi segmen berlabel pembicara", () => {
    expect(mapDeepgramOutput(sample)).toEqual({
      durationMs: 34_780,
      segments: [
        { startMs: 0, endMs: 1000, text: "Selamat pagi.", confidence: 0.96, speaker: 0 },
        { startMs: 5800, endMs: 7000, text: "Saya paham.", confidence: 1, speaker: 1 },
      ],
    });
  });

  it("menolak balasan tanpa utterances", () => {
    expect(() => mapDeepgramOutput({ results: { channels: [] } })).toThrow();
  });

  it("meminta pemisahan pembicara dan bahasa, dan selalu keluar dari program data (PLAN bagian 19)", () => {
    const withLang = new URL(deepgramUrl("id"));
    expect(withLang.searchParams.get("diarize")).toBe("true");
    expect(withLang.searchParams.get("language")).toBe("id");
    expect(withLang.searchParams.get("mip_opt_out")).toBe("true");
    const auto = new URL(deepgramUrl());
    expect(auto.searchParams.get("detect_language")).toBe("true");
    expect(auto.searchParams.get("mip_opt_out")).toBe("true");
  });

  it("mengirim kunci di header dan mengalirkan audio", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const audio = new Response(new Uint8Array([1, 2])).body as ReadableStream<Uint8Array>;
    const out = await new DeepgramTranscriber("kunci-uji", { fetcher: fakeFetch(200, sample, calls) }).transcribe({
      audio,
      contentType: "audio/webm",
      languageHint: "id",
    });
    expect(out.segments).toHaveLength(2);
    expect(calls[0].init?.headers).toMatchObject({ Authorization: "Token kunci-uji", "Content-Type": "audio/webm" });
    expect(calls[0].init?.body).toBe(audio);
  });

  it("membedakan galat yang layak diulang dari yang tidak", async () => {
    const audio = () => new Response(new Uint8Array([1])).body as ReadableStream<Uint8Array>;
    const run = (status: number) =>
      new DeepgramTranscriber("k", { fetcher: fakeFetch(status, "galat") })
        .transcribe({ audio: audio(), contentType: "audio/wav" })
        .catch((e: unknown) => e);
    expect(await run(429)).toMatchObject({ retryable: true });
    expect(await run(503)).toMatchObject({ retryable: true });
    expect(await run(400)).toMatchObject({ retryable: false });
  });
});

describe("Gemini TTS", () => {
  const wav = encodeWav(new Float32Array([0, 0.5, -0.5]), 24_000);
  const base64 = Buffer.from(wav).toString("base64");

  it("membaca PCM dan laju sampel dari WAV", () => {
    const { pcm, sampleRate } = parseWav(wav);
    expect(sampleRate).toBe(24_000);
    expect(pcm.byteLength).toBe(6);
    expect(() => parseWav(new Uint8Array([1, 2, 3]))).toThrow(/bukan berkas WAV/);
  });

  it("mengirim teks, gaya, dan suara, lalu mengembalikan PCM", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const reply = {
      steps: [{ type: "model_output", content: [{ type: "audio", data: base64 }] }],
      usage: { total_input_tokens: 10, total_output_tokens: 99 },
    };
    const out = await new GeminiSpeechSynthesizer("kunci", { fetcher: fakeFetch(200, reply, calls) }).synthesize({
      text: "Halo.",
      style: "santai",
    });
    expect(out.sampleRate).toBe(24_000);
    expect(out.pcm.byteLength).toBe(6);
    expect(out.usage).toEqual({ inputTokens: 10, outputTokens: 99 });
    const sent = JSON.parse(String(calls[0].init?.body));
    expect(sent.input[0].content[0]).toMatchObject({ text: "Halo.", annotations: [{ style: "santai" }] });
    expect(sent.generation_config.speech_config[0].voice).toBe("Sulafat");
  });

  it("menolak balasan tanpa audio", async () => {
    const error = await new GeminiSpeechSynthesizer("k", { fetcher: fakeFetch(200, { steps: [] }) })
      .synthesize({ text: "x" })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "AiProviderError", retryable: false });
  });
});

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DEEPSEEK_URL, DeepSeekJsonGenerator, mapDeepSeekOutput } from "./deepseek";
import { FallbackJsonGenerator } from "./fallback";
import { textGenerator } from "./text";
import type { JsonGenerator } from "./types";
import { AiProviderError, WorkersAiJsonGenerator } from "./workers-ai";

const schema = z.object({ sama: z.array(z.number()) });
const request = { system: "Balas dalam JSON.", prompt: "Pasangan: 1", schema, maxTokens: 500 };

const reply = (content: string, status = 200) =>
  new Response(
    status === 200
      ? JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 12, completion_tokens: 5 } })
      : content,
    { status },
  );

describe("DeepSeek", () => {
  it("mengirim mode JSON dan memvalidasi balasan dengan Zod", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return reply('{"sama":[1]}');
    }) as typeof fetch;
    const result = await new DeepSeekJsonGenerator("kunci", { fetcher }).generate(request);
    expect(result).toEqual({ data: { sama: [1] }, usage: { inputTokens: 12, outputTokens: 5 }, model: "deepseek/deepseek-chat" });
    expect(calls[0].url).toBe(DEEPSEEK_URL);
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body).toMatchObject({ model: "deepseek-chat", max_tokens: 500, response_format: { type: "json_object" } });
    expect(body.messages).toEqual([
      { role: "system", content: request.system },
      { role: "user", content: request.prompt },
    ]);
    expect(new Headers(calls[0].init?.headers).get("authorization")).toBe("Bearer kunci");
  });

  it("saldo habis tidak diulang; batas laju dan galat server diulang", async () => {
    const failWith = (status: number) =>
      new DeepSeekJsonGenerator("k", { fetcher: (async () => reply("galat", status)) as typeof fetch }).generate(request);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(failWith(402)).rejects.toMatchObject({ name: "AiProviderError", retryable: false });
    await expect(failWith(429)).rejects.toMatchObject({ retryable: true });
    await expect(failWith(503)).rejects.toMatchObject({ retryable: true });
  });

  it("balasan yang tidak sesuai skema menjadi galat penyedia", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const generator = new DeepSeekJsonGenerator("k", { fetcher: (async () => reply('{"lain":true}')) as typeof fetch });
    await expect(generator.generate(request)).rejects.toBeInstanceOf(AiProviderError);
  });

  it("memetakan pemakaian token", () => {
    expect(mapDeepSeekOutput({ choices: [{ message: { content: " {} " } }] })).toEqual({
      text: "{}",
      usage: { inputTokens: undefined, outputTokens: undefined },
      finishReason: null,
    });
  });
});

describe("cadangan dan pemilih penyedia", () => {
  const fixed = (model: string): JsonGenerator => ({
    generate: async <T>() => ({ data: { sama: [] } as T, usage: {}, model }),
  });
  const broken: JsonGenerator = {
    generate: async () => {
      throw new AiProviderError("gagal", "deepseek/deepseek-chat", false);
    },
  };

  it("memakai cadangan bila penyedia utama gagal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await new FallbackJsonGenerator(fixed("utama"), fixed("cadangan")).generate(request)).model).toBe("utama");
    expect((await new FallbackJsonGenerator(broken, fixed("cadangan")).generate(request)).model).toBe("cadangan");
  });

  it("DeepSeek dengan cadangan Workers AI bila kunci diisi; tanpa kunci langsung Workers AI", () => {
    expect(textGenerator({ AI: {}, DEEPSEEK_API_KEY: "k" })).toBeInstanceOf(FallbackJsonGenerator);
    expect(textGenerator({ AI: {} })).toBeInstanceOf(WorkersAiJsonGenerator);
    expect(textGenerator({ AI: {}, DEEPSEEK_API_KEY: "" })).toBeInstanceOf(WorkersAiJsonGenerator);
  });
});

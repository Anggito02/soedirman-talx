import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DEEPSEEK_ACCOUNT_MESSAGE, DEEPSEEK_URL, DeepSeekAccountError, DeepSeekJsonGenerator, DeepSeekTruncatedError, mapDeepSeekOutput } from "./deepseek";
import { FallbackJsonGenerator, SHORTER_INSTRUCTION } from "./fallback";
import { textGenerator } from "./text";
import type { JsonGenerator, JsonRequest } from "./types";
import { AiProviderError, aiRunner, WorkersAiJsonGenerator } from "./workers-ai";

const schema = z.object({ sama: z.array(z.number()) });
const request = { system: "Balas dalam JSON.", prompt: "Pasangan: 1", schema, maxTokens: 500 };

/** Binding AI tiruan: cukup punya `run`. */
const binding = { run: async () => ({}) };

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

  it("balasan kosong atau terpotong (finish_reason length) menjadi galat yang tidak diulang", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const empty = new DeepSeekJsonGenerator("k", { fetcher: (async () => reply("")) as typeof fetch });
    await expect(empty.generate(request)).rejects.toMatchObject({ name: "AiProviderError", retryable: false });
    const cut = () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '{"sama":[1,' }, finish_reason: "length" }] }), { status: 200 });
    const truncated = new DeepSeekJsonGenerator("k", { fetcher: (async () => cut()) as typeof fetch });
    await expect(truncated.generate(request)).rejects.toMatchObject({ name: "DeepSeekTruncatedError", retryable: false, length: 11 });
  });

  it("kunci salah dan saldo habis menjadi galat akun; batas laju dan galat server diulang", async () => {
    const failWith = (status: number) =>
      new DeepSeekJsonGenerator("k", { fetcher: (async () => reply("galat", status)) as typeof fetch }).generate(request);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(failWith(402)).rejects.toBeInstanceOf(DeepSeekAccountError);
    await expect(failWith(401)).rejects.toMatchObject({ retryable: false, status: 401 });
    await expect(failWith(400)).rejects.toMatchObject({ name: "AiProviderError", retryable: false });
    await expect(failWith(429)).rejects.toMatchObject({ retryable: true });
    await expect(failWith(503)).rejects.toMatchObject({ retryable: true });
  });

  it("jaringan putus, termasuk saat isi balasan dibaca, bisa diulang", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const thrown = new DeepSeekJsonGenerator("k", {
      fetcher: (async () => {
        throw new TypeError("network");
      }) as typeof fetch,
    });
    await expect(thrown.generate(request)).rejects.toMatchObject({ retryable: true });
    const brokenBody = new DeepSeekJsonGenerator("k", {
      fetcher: (async () => new Response('{"choices": [', { status: 200 })) as typeof fetch,
    });
    await expect(brokenBody.generate(request)).rejects.toMatchObject({ retryable: true });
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

  it("jawaban terpotong diminta ulang sekali ke penyedia utama dengan instruksi lebih ringkas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const systems: string[] = [];
    const cutOnce: JsonGenerator = {
      generate: async <T,>(req: JsonRequest<T>) => {
        systems.push(req.system);
        if (systems.length === 1) throw new DeepSeekTruncatedError(26970);
        return { data: { sama: [1] } as T, usage: {}, model: "utama" };
      },
    };
    expect((await new FallbackJsonGenerator(cutOnce, fixed("cadangan")).generate(request)).model).toBe("utama");
    expect(systems).toEqual([request.system, `${request.system}\n\n${SHORTER_INSTRUCTION}`]);

    let calls = 0;
    const alwaysCut: JsonGenerator = {
      generate: async () => {
        calls++;
        throw new DeepSeekTruncatedError(30000);
      },
    };
    expect((await new FallbackJsonGenerator(alwaysCut, fixed("cadangan")).generate(request)).model).toBe("cadangan");
    expect(calls).toBe(2);
  });

  it("setelah kunci atau saldo bermasalah, penyedia utama tidak dicoba lagi", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let primaryCalls = 0;
    const noBalance: JsonGenerator = {
      generate: async () => {
        primaryCalls++;
        throw new DeepSeekAccountError(402);
      },
    };
    const generator = new FallbackJsonGenerator(noBalance, fixed("cadangan"));
    expect((await generator.generate(request)).model).toBe("cadangan");
    expect((await generator.generate(request)).model).toBe("cadangan");
    expect(primaryCalls).toBe(1);
  });

  it("bila cadangan juga gagal: galat cadangan, atau pesan akun bila penyebabnya saldo DeepSeek", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const quota: JsonGenerator = {
      generate: async () => {
        throw new AiProviderError("Jatah harian Workers AI habis", "@cf/x", false);
      },
    };
    await expect(new FallbackJsonGenerator(broken, quota).generate(request)).rejects.toThrow("Jatah harian Workers AI habis");
    const noBalance: JsonGenerator = {
      generate: async () => {
        throw new DeepSeekAccountError(402);
      },
    };
    await expect(new FallbackJsonGenerator(noBalance, quota).generate(request)).rejects.toThrow(DEEPSEEK_ACCOUNT_MESSAGE);
  });

  it("DeepSeek dengan cadangan Workers AI bila kunci diisi; tanpa kunci langsung Workers AI", () => {
    expect(textGenerator({ AI: binding, DEEPSEEK_API_KEY: "k" })).toBeInstanceOf(FallbackJsonGenerator);
    expect(textGenerator({ AI: binding })).toBeInstanceOf(WorkersAiJsonGenerator);
    expect(textGenerator({ AI: binding, DEEPSEEK_API_KEY: "" })).toBeInstanceOf(WorkersAiJsonGenerator);
  });
});

describe("binding AI", () => {
  it("aiRunner menerima binding yang punya run, dan menolak yang tidak", async () => {
    const runner = aiRunner({ run: async (model: string) => ({ model }) });
    expect(await runner.run("@cf/x", {})).toEqual({ model: "@cf/x" });
    expect(() => aiRunner({})).toThrow("Binding AI tidak tersedia");
    expect(() => aiRunner(undefined)).toThrow("Binding AI tidak tersedia");
  });
});

describe("aiRunner: galat langsung dari binding", () => {
  it("menjadi penolakan promise, bukan lemparan langsung", async () => {
    const runner = aiRunner({
      run: () => {
        throw new Error("rusak");
      },
    });
    const call = runner.run("@cf/x", {});
    expect(call).toBeInstanceOf(Promise);
    await expect(call).rejects.toThrow("rusak");
  });
});

import { expect, it } from "vitest";
import { providerEndpoint } from "../../server/providerEndpoint";
import { embeddingProvider } from "../../server/embeddings";
import { extractionProvider } from "../../server/extraction";

it("permits only TLS or exact loopback HTTP for local model adapters", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    expect(providerEndpoint(`http://${host}:11434/v1/embeddings`, "Test").hostname).toBe(host);
  }
  for (const url of ["http://remote.test/v1", "http://127.0.0.1.evil.test/v1", "http://192.168.1.2/v1", "file:///tmp/model", "https://user:password@remote.test/v1", "https://remote.test/v1?token=secret", "https://remote.test/v1#token"]) {
    expect(() => providerEndpoint(url, "Test")).toThrow(/HTTPS/);
  }
});

it("both providers accept explicitly configured local models without dropping validation", async () => {
  const fake: typeof fetch = async () => new Response(JSON.stringify({ data: [{ embedding: [1, ...Array(383).fill(0)] }] }));
  expect(await embeddingProvider({ EMBEDDING_URL: "http://127.0.0.1:11434/v1/embeddings", EMBEDDING_MODEL: "all-minilm", EMBEDDING_API_KEY: "local" }, fake)!.embed("sample")).toHaveLength(384);
  expect(extractionProvider({ EXTRACTION_URL: "http://127.0.0.1:11434/v1/chat/completions", EXTRACTION_MODEL: "qwen2.5:0.5b", EXTRACTION_API_KEY: "local" })).not.toBeNull();
});

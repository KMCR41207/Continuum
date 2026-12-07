import { test, expect, chromium } from "@playwright/test";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { LocalStorage } from "../../server/localStorage";
import { startLocalBridge } from "../../server/localBridge";

test("unpacked Chromium extension pairs and uploads through native extension fetch to scoped Local storage", async () => {
  const dir = await mkdtemp(join(tmpdir(), "continuum-extension-runtime-"));
  const out = join(dir, "extension"),
    path = join(dir, "db.sqlite"),
    storage = new LocalStorage(path),
    owner = "a".repeat(64),
    project = storage.createProject("Extension QA", owner);
  let context:
      Awaited<ReturnType<typeof chromium.launchPersistentContext>> | undefined,
    bridge: Awaited<ReturnType<typeof startLocalBridge>> | undefined;
  try {
    execFileSync(process.execPath, ["apps/browser-extension/build.mjs"], {
      cwd: resolve("."),
      env: {
        ...process.env,
        CONTINUUM_EXTENSION_OUT_DIR: out,
        CONTINUUM_EXTENSION_SUPABASE_URL: "https://fixture.supabase.co",
        CONTINUUM_EXTENSION_SUPABASE_KEY: "sb_publishable_fixture",
      },
      stdio: "pipe",
    });
    // Pregrant loopback in this disposable manifest. This tests native transport,
    // not the browser's interactive optional-permission prompt or live chat DOM.
    const manifestPath = join(out, "chrome", "manifest.json"),
      manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.host_permissions.push("http://127.0.0.1/*");
    await writeFile(manifestPath, JSON.stringify(manifest));
    const extension = join(out, "chrome");
    context = await chromium.launchPersistentContext(join(dir, "profile"), {
      headless: true,
      channel: "chromium",
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    });
    const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker")),
      origin = new URL(worker.url()).origin;
    // Node URL reports extension origins as null; preserve the exact scheme+host.
    const extensionUrl = new URL(worker.url()),
      approvedOrigin =
        origin === "null"
          ? `${extensionUrl.protocol}//${extensionUrl.host}`
          : origin;
    bridge = await startLocalBridge({
      path,
      project,
      ownerToken: owner,
      origin: approvedOrigin,
      port: 0,
      permissions: { retrieval: true, writing: false, capture: true },
    });
    const page = await context.newPage();
    await page.goto(approvedOrigin + "/options.html");
    const result = await page.evaluate(
      async ({ endpoint, code }) => {
        const runtimePath = "./lib/runtime.js", apiPath = "./lib/api.js";
        const runtime = await import(runtimePath), api = await import(apiPath);
        const config = await runtime.pairRuntime(endpoint, code, "local");
        const conversation = {
          title: "Extension native transport",
          platform: "chatgpt",
          metadata: { source_url: "https://chatgpt.com/c/transport-qa" },
          messages: [{ role: "user", content: "First" }],
        };
        const first = await api.upload(config, conversation);
        conversation.messages.push({ role: "assistant", content: "Appended" });
        const second = await api.upload(config, conversation);
        return {
          first: first.id,
          second: second.id,
          consent: config.consent,
          project: config.project,
        };
      },
      { endpoint: bridge.url, code: bridge.pairCode! },
    );
    expect(result.consent).toBe(false);
    expect(result.project).toBe(project);
    expect(result.first).toBe(result.second);
    const records = await storage.call(owner)("search_conversations", {});
    expect(records).toHaveLength(1);
    expect(
      await storage.call(owner)("get_conversation", { id: result.first }),
    ).toMatchObject({
      messages: [{ content: "First" }, { content: "Appended" }],
    });
  } finally {
    await context?.close();
    if (bridge)
      await new Promise<void>((resolve) =>
        bridge!.server.close(() => resolve()),
      );
    storage.close();
    await rm(dir, { recursive: true, force: true });
  }
});

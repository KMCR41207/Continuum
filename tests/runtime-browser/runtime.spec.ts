import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { LocalStorage } from "../../server/localStorage";
import { DriveCache } from "../../server/driveCache";
import { startLocalBridge } from "../../server/localBridge";
for (const provider of ["local", "drive"] as const)
  test(`${provider}: real browser pairs, appends, reviews, stores files/preferences and reconnects after runtime restart`, async ({
    page,
  }) => {
    const dir = await mkdtemp(join(tmpdir(), "continuum-runtime-browser-")),
      path = join(dir, "cache.sqlite"),
      owner = "a".repeat(64);
    const cache =
        provider === "drive" ? new DriveCache(path, "test-account") : null,
      storage = cache?.local ?? new LocalStorage(path);
    const project =
      provider === "drive"
        ? randomUUID()
        : storage.createProject("Browser fixture", owner);
    if (cache) cache.attach(project, "Browser fixture", owner);
    const options = {
      path,
      project,
      ownerToken: owner,
      origin: "http://127.0.0.1:5177",
      port: 0,
      provider,
      permissions: {
        retrieval: true,
        writing: true,
        capture: true,
        review: true,
        backup: true,
      },
      ...(cache
        ? {
            call: (token: string) => async (op: string, args: any) =>
              cache.execute(token, op, args),
            review: async (id: string, status: "approved" | "rejected") =>
              cache.reviewMemory(owner, project, id, status),
          }
        : {}),
    };
    let bridge = await startLocalBridge(options);
    try {
      await page.goto("/local", { waitUntil: "domcontentloaded" });
      await page
        .getByLabel("Storage provider", { exact: true })
        .selectOption(provider);
      await page.getByLabel("Runtime address").fill(bridge.url);
      await page
        .getByLabel("Pairing code", { exact: true })
        .fill(bridge.pairCode!);
      await page.getByLabel("Remember this browser").check();
      await page
        .getByRole("button", { name: "Connect selected storage" })
        .click();
      await expect(
        page.getByRole("navigation", { name: "Runtime workspace" }),
      ).toBeVisible();
      const click = async (name: string) =>
        page
          .getByRole("navigation", { name: "Runtime workspace" })
          .getByRole("button", { name, exact: true })
          .click();
      await click("Conversations");
      const conversation = {
        title: "Stable browser conversation",
        platform: "chatgpt",
        metadata: { source_url: "https://chatgpt.com/c/fixture" },
        messages: [{ role: "user", content: "First message" }],
      };
      await page
        .getByLabel("Import normalized conversation JSON")
        .fill(JSON.stringify(conversation));
      await page
        .getByRole("button", { name: "Import conversation", exact: true })
        .click();
      await expect(
        page.getByText(/Saved (locally|to the selected storage)/),
      ).toBeVisible();
      conversation.messages.push({ role: "user", content: "Appended message" });
      await page
        .getByLabel("Import normalized conversation JSON")
        .fill(JSON.stringify(conversation));
      await page
        .getByRole("button", { name: "Import conversation", exact: true })
        .click();
      await click("Conversations");
      await expect(
        page.getByRole("button", { name: "Stable browser conversation" }),
      ).toHaveCount(1);
      await page
        .getByRole("button", { name: "Stable browser conversation" })
        .click();
      await expect(page.getByText(/Appended message/)).toBeVisible();
      await click("Memories");
      await page
        .getByLabel("Propose a memory")
        .fill("A durable approved preference");
      await page.getByRole("button", { name: "Save for review" }).click();
      await page
        .getByRole("button", { name: "Review pending memories" })
        .click();
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      await click("Memories");
      await expect(
        page.getByRole("button", { name: "A durable approved preference" }),
      ).toBeVisible();
      await click("Preferences");
      await page.getByLabel("Preferences JSON").fill('{"language":"en"}');
      await page.getByRole("button", { name: "Save preferences" }).click();
      await click("Files");
      await page
        .getByLabel("Project file")
        .setInputFiles({
          name: "notes.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Fixture file"),
        });
      await page.getByRole("button", { name: "Save file" }).click();
      await click("Files");
      await expect(
        page.getByRole("button", { name: "notes.txt" }),
      ).toBeVisible();
      await page.getByRole('button',{name:'notes.txt',exact:true}).click();
      const fileDownload=page.waitForEvent('download');
      await page.getByRole('button',{name:'Download selected file'}).click();
      expect((await fileDownload).suggestedFilename()).toBe('notes.txt');
      await click("Storage");
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export project backup" }).click();
      expect((await download).suggestedFilename()).toContain(project);
      const port = Number(new URL(bridge.url).port);
      await new Promise<void>((resolve) =>
        bridge.server.close(() => resolve()),
      );
      bridge = await startLocalBridge({ ...options, port });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(
        page.getByRole("navigation", { name: "Runtime workspace" }),
      ).toBeVisible();
      await click("Memories");
      await expect(
        page.getByRole("button", { name: "A durable approved preference" }),
      ).toBeVisible();
      await click("Storage");
      await page
        .getByRole("button", { name: "Disconnect this browser" })
        .click();
      await expect(
        page.getByRole("button", { name: "Connect selected storage" }),
      ).toBeVisible();
      expect(storage.exportProject(project).records.length).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) =>
        bridge.server.close(() => resolve()),
      );
      cache ? cache.close() : storage.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
test('signed-out users can choose Local or Drive without Personal Supabase login',async({page})=>{
 await page.goto('/storage',{waitUntil:'domcontentloaded'});
 const choices=page.getByRole('region',{name:'Storage choices'});
 await expect(choices).toBeVisible();
 await page.getByText('Local Storage — Beginner',{exact:true}).click();
 await page.getByRole('link',{name:'Set up Local Storage'}).click();
 await expect(page.getByRole('heading',{name:'Your runtime workspace'})).toBeVisible();
});

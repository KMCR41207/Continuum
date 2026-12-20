import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

test("fresh installed runtime guides a new browser through Local setup", async ({ page }) => {
  const cli = process.env.CONTINUUM_TEST_INSTALLED_CLI;
  test.skip(!cli, "Set CONTINUUM_TEST_INSTALLED_CLI to a clean installed package's CLI file.");
  const home = await mkdtemp(join(tmpdir(), "continuum-guided-install-"));
  const env = { ...process.env, USERPROFILE: home, CONTINUUM_TOKEN: undefined, CONTINUUM_API_URL: undefined, CONTINUUM_SUPABASE_URL: undefined, CONTINUUM_SUPABASE_KEY: undefined };
  const child = spawn(process.execPath, [cli!, "storage", "bridge", "--setup", "--origin", "http://127.0.0.1:5177", "--port", "3103", "--approve", "--write", "--review"], {
    cwd: home, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  try {
    const pairing = await new Promise<{ pairing_code: string; project_id: string; url: string }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Installed runtime did not start")), 12000);
      child.once("exit", () => { clearTimeout(timeout); reject(Error("Installed runtime exited before pairing")); });
      child.stdout!.on("data", chunk => {
        output += String(chunk);
        try {
          const data = JSON.parse(output);
          if (typeof data.pairing_code === "string") {
            clearTimeout(timeout);
            resolve(data);
          }
        } catch { /* Wait for complete JSON. Never print pairing credentials. */ }
      });
    });
    const hostedRequests: string[] = [];
    expect(pairing.url).toBe("http://127.0.0.1:3103");
    page.on("request", request => {
      if (new URL(request.url()).hostname.endsWith(".supabase.co")) hostedRequests.push(request.url());
    });
    await page.goto("/local");
    await expect(page.getByRole("heading", {name:"1. Install"})).toBeVisible();
    await expect(page.getByRole("heading", {name:"2. Connect"})).toBeVisible();
    await page.getByLabel("Runtime address").fill(pairing.url);
    await page.getByRole("button", {name:"Find runtime"}).click();
    await expect(page.getByText(/Runtime found/)).toBeVisible();
    await page.getByLabel("Pairing code").fill(pairing.pairing_code);
    await page.getByRole("button", {name:"Connect selected storage"}).click();
    await expect(page.getByRole("heading", {name:"Overview", exact:true})).toBeVisible();
    await page.goto("/app/projects");
    await expect(page.getByRole("heading", {name:"Local project", exact:true, level:2})).toBeVisible();
    const db = new DatabaseSync(join(home, "AppData", "Local", "Continuum", "storage.sqlite"), {readOnly:true});
    try {
      expect(db.prepare("SELECT id FROM projects").all()).toEqual([{id:pairing.project_id}]);
    } finally { db.close(); }
    expect(hostedRequests).toEqual([]);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  }
});

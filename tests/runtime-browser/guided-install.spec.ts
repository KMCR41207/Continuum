import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

for (const automatic of [false, true]) test(`fresh installed runtime guides a new browser through Local setup${automatic ? " with the terminal connection link" : ""}`, async ({ page }) => {
  const cli = process.env.CONTINUUM_TEST_INSTALLED_CLI;
  test.skip(!cli, "Set CONTINUUM_TEST_INSTALLED_CLI to a clean installed package's CLI file.");
  const origin = process.env.CONTINUUM_TEST_WEB_ORIGIN ?? "http://127.0.0.1:5177";
  if (origin.startsWith("https://")) await page.context().grantPermissions(["local-network-access"], { origin });
  const home = await mkdtemp(join(tmpdir(), "continuum-guided-install-"));
  const env = { ...process.env, USERPROFILE: home, CONTINUUM_TOKEN: undefined, CONTINUUM_API_URL: undefined, CONTINUUM_SUPABASE_URL: undefined, CONTINUUM_SUPABASE_KEY: undefined };
  const args = ["storage", "bridge", "--setup", "--origin", origin, "--port", "3103", "--approve", "--write", "--review"];
  const launchScript = `import {pathToFileURL} from 'node:url';
const {runCommand} = await import(pathToFileURL(process.argv[1]).href);
let openedUrl;
const result = await runCommand(process.argv.slice(2), {home:process.env.USERPROFILE,cwd:process.cwd(),env:process.env,openUrl:async url=>{openedUrl=url;return true;}});
console.log(JSON.stringify({...result,openedUrl}));`;
  const child = spawn(process.execPath, automatic ? ["--input-type=module", "-e", launchScript, cli!, ...args, "--open"] : [cli!, ...args], {
    cwd: home, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  try {
    const pairing = await new Promise<{ pairing_code: string; project_id: string; url: string; openedUrl?: string }>((resolve, reject) => {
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
    if (automatic) {
      if (!pairing.openedUrl) throw Error("CLI did not request opening a browser");
      await page.goto(pairing.openedUrl);
      await expect(page.getByText(/Ready to connect/)).toBeVisible();
      await expect(page).toHaveURL(/\/local$/);
      await expect(page.getByLabel("Pairing code", { exact: true })).toHaveCount(0);
    } else {
      await page.goto(`${origin}/local`);
      await expect(page.getByRole("heading", {name:"1. Install"})).toBeVisible();
      await expect(page.getByRole("heading", {name:"2. Connect"})).toBeVisible();
      await page.getByLabel("Runtime address").fill(pairing.url);
      await page.getByRole("button", {name:"Find runtime"}).click();
      await expect(page.getByText(/Runtime found/)).toBeVisible();
      await page.getByLabel("Pairing code").fill(pairing.pairing_code);
    }
    await page.getByRole("button", {name:"Connect selected storage"}).click();
    await expect(page.getByRole("heading", {name:"Overview", exact:true})).toBeVisible();
    await page.goto(`${origin}/app/projects`);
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

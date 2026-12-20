import { test, expect } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { LocalStorage } from "../../server/localStorage";
import { DriveCache } from "../../server/driveCache";
import { startLocalBridge } from "../../server/localBridge";

test("a terminal pairing link opens a one-click Local connection", async ({ page }) => {
  const dir = await mkdtemp(join(tmpdir(), "continuum-pairing-link-"));
  const path = join(dir, "storage.sqlite");
  const storage = new LocalStorage(path);
  const owner = "a".repeat(64);
  const project = storage.createProject("Pairing link QA", owner);
  const bridge = await startLocalBridge({ path, project, ownerToken: owner, origin: "http://127.0.0.1:5177", port: 0 });
  try {
    const requests: string[] = [];
    page.on("request", request => { if (request.url().endsWith("/api/v1/pair")) requests.push(request.url()); });
    const fragment = new URLSearchParams({ pair: bridge.pairCode, endpoint: bridge.url });
    await page.goto(`/local#${fragment}`);
    await expect(page.getByText(/Ready to connect/)).toBeVisible();
    await expect(page).toHaveURL(/\/local$/);
    await expect(page.getByLabel("Pairing code", { exact: true })).toHaveCount(0);
    expect(requests).toHaveLength(0);
    await page.getByRole("button", { name: "Connect selected storage" }).click();
    await expect(page).toHaveURL(/\/app$/);
    expect(requests).toHaveLength(1);
    await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  } finally {
    await new Promise<void>(resolve => bridge.server.close(() => resolve()));
    storage.close();
    await rm(dir, { recursive: true, force: true });
  }
});
// Product behavior intentionally changed: /local only pairs; assertions now use
// the existing /app pages, retaining append/review/files/preferences/restart checks.
for (const provider of ["local", "drive"] as const)
  test(`${provider}: existing dashboard uses the selected runtime without hosted requests`, async ({
    page,
  }) => {
    const dir = await mkdtemp(join(tmpdir(), "continuum-app-runtime-")),
      path = join(dir, "cache.sqlite"),
      owner = "a".repeat(64);
    const cache = provider === "drive" ? new DriveCache(path, "fixture") : null,
      storage = cache?.local ?? new LocalStorage(path),
      project = cache
        ? randomUUID()
        : storage.createProject("Dashboard QA", owner);
    if (cache) cache.attach(project, "Dashboard QA", owner);
    const session=randomUUID(),source=cache?async(op:string,args:any)=>cache.execute(owner,op,args):storage.call(owner);
    await source('start_session',{project_id:project,session_id:session});await source('publish_progress',{project_id:project,session_id:session,base_revision:0,idempotency_key:randomUUID(),progress:{summary:'Persisted dashboard checkpoint'}});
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
        clearQueue: provider === "drive",
      },
      ...(cache
        ? {
            nativeBackup:async()=>cache.exportBackup(project),
            clearQueue:()=>cache.clearQueue(project),
            call: (token: string) => async (op: string, args: any) =>
              cache.execute(token, op, args),
            review: async (id: string, status: "approved" | "rejected") =>
              cache.reviewMemory(owner, project, id, status),
          }
        : {}),
    };
    let bridge = await startLocalBridge(options);
    const hosted: string[] = [];
    page.on("pageerror", (error) =>
      console.log("Fixture browser error:", error.message),
    );
    page.on("request", (r) => {
      if (new URL(r.url()).hostname.endsWith(".supabase.co"))
        hosted.push(r.url());
    });
    try {
      await page.goto("/local", { waitUntil: "domcontentloaded" });
      await page
        .getByLabel("Storage provider", { exact: true })
        .selectOption(provider === "drive" ? "local" : provider);
      await page.getByLabel("Runtime address").fill(bridge.url);
      await page
        .getByLabel("Pairing code", { exact: true })
        .fill(bridge.pairCode!);
      await page.getByLabel("Remember this browser").check();
      await page
        .getByRole("button", { name: "Connect selected storage" })
        .click();
      if (provider === "drive") {
        await expect(page.getByText(/Change the selection and try the same code/)).toBeVisible();
        await page.getByLabel("Storage provider", { exact: true }).selectOption("drive");
        await page.getByRole("button", { name: "Connect selected storage" }).click();
      }
      await expect(page).toHaveURL(/\/app$/);
      await expect(
        page.getByRole("heading", { name: "Overview", exact: true }),
      ).toBeVisible();
      const conversation = {
        title: "Stable dashboard conversation",
        platform: "chatgpt",
        metadata: { source_url: "https://chatgpt.com/c/qa" },
        messages: [{ role: "user", content: "First" }],
      };
      const go = async (path: string) => {
        await page.goto("/app/" + path, { waitUntil: "domcontentloaded" });
      };
      for (const append of [false, true]) {
        await go("conversations");
        await page
          .getByRole("button", { name: "Import conversation", exact: true })
          .click();
        if (append)
          conversation.messages.push({
            role: "assistant",
            content: "Appended",
          });
        await page
          .getByLabel("Conversation JSON")
          .fill(JSON.stringify(conversation));
        await page.getByRole("checkbox", { name: /I have permission/ }).check();
        await page
          .getByRole("button", { name: "Import and propose memories" })
          .click();
        await expect(
          page.getByRole("heading", { name: conversation.title }),
        ).toBeVisible();
      }
      await expect(
        page.getByRole("heading", { name: conversation.title }),
      ).toHaveCount(1);
      await page.getByRole("heading", { name: conversation.title }).click();
      await expect(page.getByText("Appended", { exact: true })).toBeVisible();
      await go("memories");
      await page
        .getByLabel("Propose a memory")
        .fill("Keep this durable decision");
      await page.getByRole("button", { name: "Save for review" }).click();
      await page
        .getByRole("button", {
          name: "Keep this durable decision",
          exact: true,
        })
        .click();
      await page.getByRole("button", { name: "Save and approve" }).click();
      await expect(page.getByRole("dialog")).not.toBeVisible();
      await go("memories");
      await expect(
        page.getByRole("button", {
          name: "Keep this durable decision",
          exact: true,
        }),
      ).toBeVisible();
      await go("storage");
      await expect(page.getByLabel("Preferences JSON")).toBeEnabled();
      await page.getByLabel("Preferences JSON").fill('{"language":"en"}');
      await page.getByRole("button", { name: "Save preferences" }).click();
      await expect(
        page.getByText("Preferences saved.", { exact: true }),
      ).toBeVisible();
      await go("files");
      await page.getByLabel("Project", { exact: true }).selectOption(project);
      await page
        .getByLabel(/Document/)
        .setInputFiles({
          name: "notes.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Fixture file"),
        });
      await page.getByRole("button", { name: "Import project file" }).click();
      await expect(
        page.getByRole("heading", { name: "notes.txt" }),
      ).toBeVisible();
      const file = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download file" }).click();
      expect((await file).suggestedFilename()).toBe("notes.txt");
      await go("projects");
      await expect(
        page
          .getByRole("main")
          .getByText("Dashboard QA", { exact: true })
          .first(),
      ).toBeVisible();
      await go("activity");
      await expect(
        page.getByRole("heading", { name: "Activity", exact: true }),
      ).toBeVisible();
      await expect(page.getByText('Persisted dashboard checkpoint',{exact:true})).toBeVisible();
      await go("links");
      await expect(
        page.getByText(conversation.title, { exact: true }),
      ).toBeVisible();
      await go('connections');await expect(page.getByRole('heading',{name:'Paired browser permissions'})).toBeVisible();
      await page.getByRole("button", { name: "Project setup link" }).click();
      await page.getByRole("link", { name: "Connect an AI tool" }).click();
      await expect(page).toHaveURL(new RegExp(`project=${project}`));
      await expect(page.getByRole("heading", { name: "Runtime CLI and IDE setup" })).toBeVisible();
      await page.getByRole("combobox", { name: "IDE", exact: true }).selectOption("kiro");
      await expect(page.getByText(`continuum sync bind ${project} --ide kiro --provider ${provider} --approve`, { exact: false })).toBeVisible();
      await expect(page.getByText("continuum mcp on --ide kiro", { exact: false })).toBeVisible();
      const write = page.getByRole("checkbox", { name: "Allow this IDE to publish project updates" });
      await expect(write).not.toBeChecked();
      await expect(page.getByText("--approve --write", { exact: false })).toHaveCount(0);
      await write.check();
      await expect(page.getByText(`continuum sync bind ${project} --ide kiro --provider ${provider} --approve --write`, { exact: false })).toBeVisible();
      await page.getByRole("combobox", { name: "IDE", exact: true }).selectOption("cursor");
      await expect(write).not.toBeChecked();
      await page.goto(`/app/tools?tool=mcp&project=${randomUUID()}`);
      await expect(page.getByRole("alert")).toContainText("paired with a different project");
      await expect(page.getByText("continuum sync bind", { exact: false })).toHaveCount(0);
      await go("storage");
      const exported = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export project backup" }).click();
      expect((await exported).suggestedFilename()).toContain(project);
      if(provider==='drive'){const native=page.waitForEvent('download');await page.getByRole('button',{name:'Export native Drive backup'}).click();expect((await native).suggestedFilename()).toBe(`continuum-drive-${project}.json`);}
      const port = Number(new URL(bridge.url).port);
      await new Promise<void>((resolve) =>
        bridge.server.close(() => resolve()),
      );
      bridge = await startLocalBridge({ ...options, port });
      await go("memories");
      await expect(
        page.getByRole("button", {
          name: "Keep this durable decision",
          exact: true,
        }),
      ).toBeVisible();
      expect(hosted).toEqual([]);
      await go("storage");
      if (cache) {
        const clear = page.getByRole("button", { name: "Clear Drive queue" });
        await expect(clear).toBeDisabled();
        await page.getByLabel("Type the project UUID to confirm clearing transfers").fill(project);
        await clear.click();
        await expect(page.getByText(/Cleared [1-9]\d* pending transfer/)).toBeVisible();
        expect(cache.status().pending).toBe(0);
        expect(storage.exportProject(project).records.length).toBeGreaterThan(0);
      }
      await page
        .getByRole("button", { name: "Disconnect this browser" })
        .click();
      await expect(page).toHaveURL(/\/local$/);
      expect(storage.exportProject(project).records.length).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) =>
        bridge.server.close(() => resolve()),
      );
      cache ? cache.close() : storage.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
test("signed-out storage choices open pairing without a personal Supabase account", async ({
  page,
}) => {
  await page.goto("/storage", { waitUntil: "domcontentloaded" });
  await page.getByText("Local Storage — Beginner", { exact: true }).click();
  await page.getByRole("link", { name: "Set up Local Storage" }).click();
  await expect(
    page.getByRole("heading", { name: "Connect your storage" }),
  ).toBeVisible();
});
test('browser project erasure is separately granted, exactly confirmed and keeps another project',async({page})=>{
 const dir=await mkdtemp(join(tmpdir(),'continuum-browser-erase-')),path=join(dir,'db.sqlite'),s=new LocalStorage(path),owner='a'.repeat(64),project=s.createProject('Erase browser QA',owner),other=s.createProject('Retain other project','b'.repeat(64));
 const bridge=await startLocalBridge({path,project,ownerToken:owner,origin:'http://127.0.0.1:5177',port:0,permissions:{retrieval:true,capture:false,writing:false,erase:true},erase:async confirmation=>(await import('../../server/storagePrivacy')).eraseLocalProject(s,project,confirmation)});
 try{await page.goto('/local',{waitUntil:'domcontentloaded'});await page.getByLabel('Runtime address').fill(bridge.url);await page.getByLabel('Pairing code',{exact:true}).fill(bridge.pairCode!);await page.getByRole('button',{name:'Connect selected storage'}).click();await expect(page).toHaveURL(/\/app$/);await page.getByRole('link',{name:'Storage and preferences'}).click();
 const erase=page.getByRole('button',{name:'Erase project data'});await expect(erase).toBeDisabled();await page.getByLabel('Type the project UUID to confirm erasure').fill(other);await expect(erase).toBeDisabled();await page.getByLabel('Type the project UUID to confirm erasure').fill(project);await erase.click();await expect(page.getByText(/Project erasure acknowledged/)).toBeVisible();expect(s.database.prepare('SELECT 1 FROM projects WHERE id=?').get(other)).toBeTruthy();expect(s.database.prepare('SELECT 1 FROM projects WHERE id=?').get(project)).toBeUndefined();
 }finally{await new Promise<void>(resolve=>bridge.server.close(()=>resolve()));s.close();await rm(dir,{recursive:true,force:true});}
});
test('a secure HTTPS-origin dashboard pairs with the explicitly approved loopback runtime',async({page})=>{
 page.on('console',message=>{if(message.type()==='error')console.log('HTTPS fixture browser:',message.text());});
 const dir=await mkdtemp(join(tmpdir(),'continuum-https-origin-')),path=join(dir,'db.sqlite'),s=new LocalStorage(path),owner='a'.repeat(64),project=s.createProject('Secure origin QA',owner),origin='https://continuum-staging.invalid';
 const bridge=await startLocalBridge({path,project,ownerToken:owner,origin,port:0,permissions:{retrieval:true,writing:false,capture:false}});
 try{
  // Serve built local assets under an intercepted HTTPS origin. Loopback API
  // requests remain real browser requests; no CORS/network permission is disabled.
  await page.route(origin+'/**',async route=>{const url=new URL(route.request().url());await route.fulfill({response:await route.fetch({url:'http://127.0.0.1:5177'+url.pathname+url.search})});});
  await page.goto(origin+'/local',{waitUntil:'domcontentloaded'});expect(await page.evaluate(()=>window.isSecureContext)).toBe(true);await page.getByLabel('Runtime address').fill(bridge.url);await page.getByLabel('Pairing code',{exact:true}).fill(bridge.pairCode!);await page.getByRole('button',{name:'Connect selected storage'}).click();await expect(page.getByRole('alert')).toContainText('allow local-network access');
  // Model the user's explicit, origin-specific browser permission approval.
  // This grants the supported permission; it does not disable browser security.
  await page.context().grantPermissions(['local-network-access'],{origin});
  await page.getByRole('button',{name:'Connect selected storage'}).click();await expect(page).toHaveURL(origin+'/app');await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
 }finally{await page.close();bridge.server.closeAllConnections();await new Promise<void>(resolve=>bridge.server.close(()=>resolve()));s.close();await rm(dir,{recursive:true,force:true});}
});

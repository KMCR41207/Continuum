import { test, expect, type Page } from "@playwright/test";
const account = "11111111-1111-4111-8111-111111111111";
const personalUser = "22222222-2222-4222-8222-222222222222";
function session(id: string) {
  return {
    access_token: `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.fixture`,
    refresh_token: "fixture",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id,
      email: "test@example.test",
      user_metadata: {},
      app_metadata: {},
    },
  };
}
async function fixture(page: Page, schemaVersion = 20, syncVersion: number | null = 21) {
  const accountWrites: string[] = [],
    personalCalls: string[] = [];
  await page.addInitScript(
    (s) =>
      localStorage.setItem("sb-account-test-auth-token", JSON.stringify(s)),
    session(account),
  );
  await page.route("https://account-test.supabase.co/**", async (route) => {
    if (route.request().url().includes("/rest/"))
      accountWrites.push(route.request().url());
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(session(account).user),
    });
  });
  await page.route("https://personal-test.supabase.co/**", async (route) => {
    const url = route.request().url();
    personalCalls.push(url);
    let data: unknown = [];
    if (url.includes("/token")) data = session(personalUser);
    if (url.includes("/user")) data = session(personalUser).user;
    if (url.includes("personal_storage_status"))
      data = { schema_version: schemaVersion, compatible: schemaVersion === 20, sync_schema_version: syncVersion };
    if (url.includes("/workspaces"))
      data = [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          name: "My own database",
          owner_id: personalUser,
          preferences: {},
        },
      ];
    if (url.includes("workspace_usage"))
      data = {
        memories: 0,
        pending: 0,
        conversations: 0,
        projects: 0,
        connections: 0,
        verified_agents: 0,
        requests_30d: 0,
        jobs: 0,
        stored_text_bytes: 0,
        limits: {},
      };
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
  return { accountWrites, personalCalls };
}
async function fill(page: Page) {
  await page.getByRole("button", { name: "Enter settings manually" }).click();
  await page
    .getByLabel("Supabase Project URL")
    .fill("https://personal-test.supabase.co");
  await page
    .getByLabel("Publishable or anon key")
    .fill("sb_publishable_personal_test");
  await page.getByLabel("Personal database email").fill("test@example.test");
  await page
    .getByLabel("Personal database password")
    .fill("fixture-password-only");
}
for (const savedSession of [true, false]) test("Supabase picker connects with " + (savedSession ? "a saved session" : "a database sign-in"), async ({page}) => {
  const calls = await fixture(page);
  const state = "ctm-picker-test";
  const ref = "abcdefghijklmnopqrst";
  const host = ref + ".supabase.co";
  if (savedSession) await page.addInitScript(({key,value}) => localStorage.setItem(key,value), {
    key: "continuum-personal-" + account + "-" + host, value: JSON.stringify(session(personalUser)),
  });
  await page.route("https://" + host + "/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/token")) {
      expect(savedSession).toBe(false);
      return route.fulfill({json:session(personalUser)});
    }
    if (path.endsWith("/user")) return route.fulfill({json:session(personalUser).user});
    if (path.endsWith("/personal_storage_status"))
      return route.fulfill({json:{schema_version:20,compatible:true,sync_schema_version:21}});
    return route.fulfill({json:[]});
  });
  await page.route("**/api/storage/supabase", async route => {
    const body = route.request().postDataJSON();
    expect(route.request().headers().authorization).toMatch(/^Bearer eyJ/);
    if (body.action === "start") return route.fulfill({json: {state, authorize:"https://api.supabase.com/v1/oauth/authorize?state=" + state}});
    if (body.action === "list") {
      expect(body).toEqual({action:"list",state,code:"approved"});
      return route.fulfill({json:{projects:[{name:"My storage",region:"test",ref}],handle:"handle"}});
    }
    expect(body).toEqual({action:"select",state:"handle",ref});
    await route.fulfill({json:{url:"https://" + ref + ".supabase.co",key:"sb_publishable_fixture"}});
  });
  await page.route("https://api.supabase.com/v1/oauth/authorize**", route => route.fulfill({
    status:302, headers:{location:"http://127.0.0.1:5176/storage?state=" + state + "&code=approved"},
  }));
  await page.goto("/storage");
  await page.getByRole("button",{name:"Connect with Supabase"}).click();
  await page.getByRole("button",{name:/My storage/}).click();
  if (!savedSession) {
    await expect(page).toHaveURL(/\/storage$/);
    await page.getByLabel("Personal database email").fill("test@example.test");
    await page.getByLabel("Personal database password").fill("fixture-password-only");
    await page.getByRole("button",{name:"Continue",exact:true}).click();
  }
  await expect(page).toHaveURL(/\/app\/?$/);
  expect(calls.accountWrites).toEqual([]);
  await expect(page.getByLabel("Supabase Project URL")).toHaveCount(0);
  await expect(page.getByLabel("Publishable or anon key")).toHaveCount(0);
});

test("Supabase picker recovers from denied listing without sending a full link", async ({ page }) => {
  await fixture(page);
  const state = "ctm-picker-recovery";
  const ref = "abcdefghijklmnopqrst";
  const requests: unknown[] = [];
  await page.route("**/api/storage/supabase", async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (body.action === "list") return route.fulfill({status:403,json:{error:"Project list denied"}});
    if (body.projectRef) return route.fulfill({status:503,contentType:"text/html",body:"Unavailable"});
    return route.fulfill({json:{state,authorize:"https://api.supabase.com/v1/oauth/authorize?state="+state}});
  });
  await page.route("https://api.supabase.com/v1/oauth/authorize**", route => route.fulfill({
    status:302, headers:{location:"http://127.0.0.1:5176/storage?state=" + state + "&code=approved"},
  }));
  await page.goto("/storage");
  await page.getByRole("button",{name:"Connect with Supabase"}).click();
  await expect(page.getByRole("alert")).toContainText("Project list denied");
  await expect(page.getByRole("button",{name:"Use project URL and public key"})).toBeVisible();
  const link = page.getByLabel("Supabase dashboard link");
  await expect(link).toBeVisible();
  await link.fill("https://supabase.com.example.test/dashboard/project/"+ref);
  await page.getByRole("button",{name:"Connect this project"}).click();
  await expect(page.getByRole("alert")).toContainText("Open a specific project");
  expect(requests).toHaveLength(2);
  await link.fill("https://supabase.com/dashboard/project/"+ref+"/editor?private=discard");
  await page.getByRole("button",{name:"Connect this project"}).click();
  await expect(page.getByRole("alert")).toContainText("temporarily unavailable");
  expect(requests[2]).toEqual({action:"start",projectRef:ref});
  await page.getByRole("button",{name:"Enter settings manually"}).click();
  await expect(page.getByLabel("Publishable or anon key")).toBeVisible();
});

test("switching authentication modes clears the previous error and password", async ({ page }) => {
  await page.route("https://account-test.supabase.co/**", async route => {
    if (route.request().url().includes("/auth/v1/settings")) {
      await route.fulfill({ json: { external: { google: false, github: false } } });
    } else if (route.request().url().includes("/auth/v1/token")) {
      await route.fulfill({ status: 400, json: { code: "invalid_credentials", msg: "Invalid login credentials" } });
    } else {
      await route.fulfill({ json: {} });
    }
  });
  await page.goto("/signin");
  await page.getByLabel("Email address").fill("test@example.test");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Invalid login credentials", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  await expect(page.getByText("Invalid login credentials", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password-only");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
});
test("new browser can verify an email token without a prior PKCE session", async ({ page }) => {
  let verificationCount = 0;
  await page.route("https://account-test.supabase.co/**", async route => {
    if (route.request().url().includes("/auth/v1/verify")) {
      verificationCount++;
      expect(route.request().postDataJSON()).toMatchObject({type:"email",token_hash:"fixture-confirmation-token"});
      await route.fulfill({json:session(account)});
    } else {
      await route.fulfill({json:session(account).user});
    }
  });
  await page.goto("/auth/confirm?type=email&token_hash=fixture-confirmation-token");
  await expect(page.getByRole("button",{name:"Confirm email"})).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/confirm$/);
  expect(verificationCount).toBe(0);
  await page.getByRole("button",{name:"Confirm email"}).click();
  await expect(page.getByRole("heading",{name:"Set up your storage"})).toBeVisible();
  expect(verificationCount).toBe(1);
});
test("expired personal-storage confirmation stays on the storage setup route", async ({ page }) => {
  await page.goto("/storage?error_code=otp_expired&error_description=expired");
  await expect(page.getByRole("heading",{name:"Set up your storage"})).toBeVisible();
  await expect(page.getByText(/database confirmation link may have expired/)).toBeVisible();
  await expect(page).toHaveURL(/\/storage$/);
});
test("expired website confirmation offers sign-in without accepting an invalid token", async ({ page }) => {
  await page.route("https://account-test.supabase.co/**", async route => {
    await route.fulfill({status:400,json:{code:"otp_expired",error_code:"otp_expired",msg:"expired"}});
  });
  await page.goto("/auth/confirm?type=email&token_hash=expired-fixture-token");
  await page.getByRole("button",{name:"Confirm email"}).click();
  await expect(page.getByText(/link may have expired/)).toBeVisible();
  await expect(page.getByRole("link",{name:"Sign in",exact:true})).toBeVisible();
});
test("requires storage, validates it, and routes workspace reads only to the personal project", async ({
  page,
}) => {
  const calls = await fixture(page);
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: "Set up your storage" }),
  ).toBeVisible();
  expect(calls.accountWrites).toEqual([]);
  await fill(page);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Overview", exact: true }),
  ).toBeVisible();
  expect(calls.personalCalls.some((url) => url.includes("/workspaces"))).toBe(
    true,
  );
  expect(calls.accountWrites).toEqual([]);
  await page.goto("/app/conversations");
  await expect(
    page.getByRole("heading", { name: "Conversations", exact: true }),
  ).toBeVisible();
  expect(
    calls.personalCalls.some((url) => url.includes("/conversations")),
  ).toBe(true);
  expect(calls.accountWrites).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 2,
    ),
  ).toBe(true);
});
for (const [path, status, message] of [
  ["rpc/personal_storage_status", 503, "temporarily unavailable"],
  ["messages", 403, "permission"],
] as const) test("storage verification explains " + status + " and preserves retry", async ({page}) => {
  const calls = await fixture(page);
  const pattern = "https://personal-test.supabase.co/rest/v1/" + path + "**";
  await page.route(pattern, route => route.fulfill({status,json:{message:"provider detail"}}));
  await page.goto("/storage");
  await fill(page);
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText(message);
  await expect(alert).toBeInViewport();
  await expect(alert).not.toContainText(/migration|provider detail/i);
  expect(await page.evaluate(id=>localStorage.getItem("continuum:storage:v1:"+id),account)).toBeNull();
  await page.unroute(pattern);
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  expect(calls.accountWrites).toEqual([]);
});

test("rejects missing schema without falling back to the account database", async ({
  page,
}) => {
  const calls = await fixture(page, 0);
  await page.goto("/app");
  await fill(page);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Database setup is incomplete",
  );
  expect(
    await page.evaluate(
      (id) => localStorage.getItem(`continuum:storage:v1:${id}`),
      account,
    ),
  ).toBe(null);
  expect(calls.accountWrites).toEqual([]);
});
test('F04 rejects an old schema-20 compatibility response without the sync capability marker',async({page})=>{
 const calls=await fixture(page,20,null);await page.goto('/app');await fill(page);
 await page.getByRole('button',{name:'Continue',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Database setup is incomplete');
 expect(await page.evaluate(id=>localStorage.getItem(`continuum:storage:v1:${id}`),account)).toBe(null);
 expect(calls.accountWrites).toEqual([]);
});

test("downloads the full schema only when requested", async ({ page }) => {
  await fixture(page);
  const schemaRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/supabase/migrations/"))
      schemaRequests.push(request.url());
  });
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: "Set up your storage" }),
  ).toBeVisible();
  expect(schemaRequests).toHaveLength(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download database schema" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("continuum-personal-database.sql");
  const { readFile } = await import("node:fs/promises");
  const sql = await readFile((await file.path())!, "utf8");
  expect(sql).toContain("create table public.workspaces");
  expect(sql).toContain("enable row level security");
  expect(sql).toContain("personal_storage_status");
  expect(sql).toContain("'schema_version',20");
});

test("explains database credentials and provider email limits without retrying signup", async ({
  page,
}) => {
  await fixture(page);
  await page.route(
    "https://personal-test.supabase.co/auth/v1/token**",
    (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          code: "invalid_credentials",
          message: "Invalid login credentials",
        }),
      }),
  );
  let signupCalls = 0;
  await page.route(
    "https://personal-test.supabase.co/auth/v1/signup**",
    (route) => {
      signupCalls++;
      return route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({
          code: "over_email_send_rate_limit",
          message: "email rate limit exceeded",
        }),
      });
    },
  );
  await page.goto("/app");
  await fill(page);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "not your Supabase administrator password",
  );
  await page.getByRole("combobox", { name: /Action/ }).selectOption("signup");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Avoid repeated signup attempts",
  );
  expect(signupCalls).toBe(1);
});

test("public profile signs out of the account before a personal database is connected", async ({
  page,
}) => {
  await fixture(page);
  let signedOut = false;
  await page.route(
    "https://account-test.supabase.co/auth/v1/logout**",
    (route) => {
      signedOut = true;
      return route.fulfill({ status: 204 });
    },
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Open menu", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect.poll(() => signedOut).toBe(true);
  await expect(page.getByRole("button", { name: "Profile menu" })).toHaveCount(
    0,
  );
  expect(errors).toEqual([]);
});

for (const active of [true, false]) test("saved project reconnect " + active, async ({page}) => {
  const calls = await fixture(page);
  await page.addInitScript(({owner, personal}) => {
    localStorage.setItem("continuum:storage:v1:"+owner, JSON.stringify({
      url:"https://personal-test.supabase.co",key:"sb_publishable_personal_test"
    }));
    if (personal) localStorage.setItem("continuum-personal-"+owner+"-personal-test.supabase.co",JSON.stringify(personal));
  }, {owner:account,personal:active ? session(personalUser) : null});
  await page.goto("/storage");
  await page.getByRole("button",{name:"Reconnect saved project"}).click();
  if (!active) {
    await expect(page.getByText(/Project selected/)).toBeVisible();
    await page.getByLabel("Personal database email").fill("test@example.test");
    await page.getByLabel("Personal database password").fill("fixture-password-only");
    await page.getByRole("button",{name:"Continue",exact:true}).click();
  }
  await expect(page).toHaveURL(/\/app\/?$/);
  expect(calls.personalCalls.some(url=>url.includes("personal_storage_status"))).toBe(true);
  expect(calls.accountWrites).toEqual([]);
});

test("uses the current account and saved storage to approve terminal access", async ({ page, context }) => {
  await fixture(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const token = "ctm_" + "a".repeat(64);
  const origin = "https://personal-test.supabase.co";
  const key = "sb_publishable_personal_test";
  let approvals = 0;
  await page.addInitScript(({ owner, personal, origin, key }) => {
    localStorage.setItem(`continuum:storage:v1:${owner}`, JSON.stringify({ url: origin, key }));
    localStorage.setItem("continuum-personal-" + owner + "-personal-test.supabase.co", JSON.stringify(personal));
  }, { owner: account, personal: session(personalUser), origin, key });
  const credential = { id, name: "Continuum IDE", provider: "other", project_ids: [], conversation_ids: [], retrieval: true, capture: false };
  await page.route(origin + "/rest/v1/rpc/configure_connection", async route => {
    approvals++;
    expect(route.request().postDataJSON().p_permissions).toMatchObject({ retrieval: true, writing: false, capture: false, global_access: false, all_history: false });
    await route.fulfill({ json: { id, token } });
  });
  await page.route(origin + "/rest/v1/agent_connections**", async route => {
    await route.fulfill({ json: new URL(route.request().url()).searchParams.has("id") ? credential : [] });
  });
  await page.goto("/app/connections?ide_login=1");
  await expect(page.getByRole("region", { name: "Terminal access" })).toContainText("test@example.test");
  await expect(page.getByRole("button", { name: "Use another account" })).toBeVisible();
  await page.getByRole("button", { name: "Continue with this account" }).click();
  expect(approvals).toBe(0);
  await page.getByLabel(/I authorize the selected/).check();
  await page.getByRole("button", { name: "Create scoped credential" }).click();
  await page.getByRole("button", { name: "Copy terminal credential" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe("continuum-login-v1:" + JSON.stringify({ url: origin, key, token }));
  expect(page.url()).not.toContain(token);
  expect(approvals).toBe(1);
});

test("returns to terminal setup after switching the website account", async ({ page }) => {
  await fixture(page);
  let switched = 0;
  await page.route("https://account-test.supabase.co/auth/v1/logout**", route => route.fulfill({ status: 204 }));
  await page.route("https://account-test.supabase.co/auth/v1/token**", async route => {
    switched++;
    const other = session("33333333-3333-4333-8333-333333333333");
    await route.fulfill({ json: { ...other, user: { ...other.user, email: "other@example.test" } } });
  });
  await page.goto("/app/connections?ide_login=1");
  await expect(page.getByRole("region", { name: "Continuum account" })).toContainText("test@example.test");
  await page.getByRole("button", { name: "Use another account" }).click();
  await expect(page).toHaveURL(/signin\?for=terminal$/);
  await page.getByLabel("Email address", { exact: true }).fill("other@example.test");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/app\/connections\?ide_login=1$/);
  await expect(page.getByRole("region", { name: "Continuum account" })).toContainText("other@example.test");
  expect(switched).toBe(1);
});

test("long conversation deep links keep paging and close controls visible", async ({ page }) => {
  await fixture(page);
  const origin = "https://personal-test.supabase.co";
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb";
  const title = "Long conversation";
  await page.addInitScript(({ owner, personal, origin }) => {
    localStorage.setItem(`continuum:storage:v1:${owner}`, JSON.stringify({ url: origin, key: "sb_publishable_personal_test" }));
    localStorage.setItem(`continuum-personal-${owner}-personal-test.supabase.co`, JSON.stringify(personal));
  }, { owner: account, personal: session(personalUser), origin });
  await page.route(origin + "/rest/v1/conversations**", route => route.fulfill({ json: [{
    id, title, platform: "chatgpt", created_at: "2026-12-10T00:00:00Z", processing_status: "complete", message_count: 91,
  }] }));
  await page.route(origin + "/rest/v1/messages**", route => route.fulfill({ json:
    Array.from({ length: 91 }, (_, index) => ({
      id: String(index + 1), role: index % 2 ? "assistant" : "user", content: "Message " + (index + 1),
    })),
  }));
  await page.goto("/app/conversations?open=" + id);
  const dialog = page.getByRole("dialog", { name: title });
  const transcript = dialog.getByRole("region", { name: "Conversation transcript" });
  const navigation = dialog.getByRole("navigation", { name: "Conversation message pages" });
  await expect(navigation.getByRole("status")).toHaveText("Messages 1 to 30 of 91");
  await expect(transcript.getByRole("article")).toHaveCount(30);
  await transcript.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(navigation.getByRole("button", { name: "Latest" })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Close dialog" })).toBeInViewport();
  await navigation.getByRole("button", { name: "Next" }).click();
  await expect(navigation.getByRole("status")).toHaveText("Messages 31 to 60 of 91");
  expect(await transcript.evaluate(element => element.scrollTop)).toBe(0);
  await navigation.getByRole("button", { name: "Latest" }).click();
  await expect(transcript.getByRole("article")).toHaveText(/Message 91/);
  await expect(navigation.getByRole("button", { name: "Next" })).toBeDisabled();
  await navigation.getByRole("button", { name: "Previous" }).click();
  await expect(navigation.getByRole("status")).toHaveText("Messages 61 to 90 of 91");
  await navigation.getByRole("button", { name: "First" }).click();
  await expect(transcript.getByText("Message 1", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/app\/conversations$/);
});

test("project setup links prefill only that project and keep capture approvals separate", async ({ page }) => {
  await fixture(page);
  const origin = "https://personal-test.supabase.co";
  const project = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb";
  const other = "bbbbbbbb-bbbb-4bbb-8bbb-cccccccccccc";
  await page.addInitScript(({ owner, personal, origin }) => {
    localStorage.setItem(`continuum:storage:v1:${owner}`, JSON.stringify({ url: origin, key: "sb_publishable_personal_test" }));
    localStorage.setItem(`continuum-personal-${owner}-personal-test.supabase.co`, JSON.stringify(personal));
  }, { owner: account, personal: session(personalUser), origin });
  await page.route(origin + "/rest/v1/projects**", route => route.fulfill({ json: [
    { id: project, name: "Selected project", status: "active" },
    { id: other, name: "Other project", status: "active" },
  ] }));
  let approvals = 0;
  await page.route(origin + "/rest/v1/rpc/configure_connection", async route => {
    approvals++;
    const value = route.request().postDataJSON();
    expect(value.p_permissions).toMatchObject({
      retrieval: true, writing: true, capture: false, global_access: false, all_history: true, project_ids: [project],
    });
    await route.fulfill({ status: 403, json: { message: "Browser fixture stopped before storage" } });
  });
  let imports = 0;
  await page.route(origin + "/rest/v1/rpc/import_conversation", async route => {
    imports++;
    expect(route.request().postDataJSON()).toMatchObject({
      p_project: project,
      p_input: { title: "From phone", platform: "Claude", messages: [{ role: "assistant", content: "A copied excerpt" }] },
    });
    await route.fulfill({ json: { id: "imported", duplicate: false, proposals: 0 } });
  });
  await page.goto("/app/connections");
  await page.getByRole("button", { name: "Project setup link", exact: true }).click();
  await page.getByLabel("Project for setup").selectOption(project);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const copyLink = page.getByRole("button", { name: "Copy setup link" });
  const expectedLink = new URL(`/app/connections?project=${project}`, page.url()).href;
  await copyLink.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expectedLink);
  await page.getByRole("combobox", { name: "Agent or IDE" }).selectOption("cursor");
  await copyLink.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expectedLink);
  await page.goto(`/app/tools?tool=mcp&project=${project}`);
  await page.getByRole("combobox", { name: "IDE", exact: true }).selectOption("cursor");
  await expect(page.getByText(`continuum login --ide cursor --project ${project}`, { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Authorize IDE access for this project" }).click();
  await expect(page).toHaveURL(url => url.pathname === "/app/connections" && url.searchParams.get("project") === project);
  await expect(page.getByRole("combobox", { name: "Agent or IDE" })).toHaveValue("cursor");
  await page.getByText("Import chat from phone", { exact: true }).click();
  await page.getByRole("combobox", { name: "Source", exact: true }).selectOption("Claude");
  await page.getByLabel("Title", { exact: true }).fill("From phone");
  await page.getByLabel("Chat excerpt").fill("https://example.test/shared-chat");
  await page.getByRole("button", { name: "Save to project" }).click();
  await expect(page.getByRole("alert")).toContainText("shared URL alone");
  expect(imports).toBe(0);
  await page.getByLabel("Chat excerpt").fill("A copied excerpt");
  await page.getByRole("button", { name: "Save to project" }).click();
  await expect(page.getByText("Excerpt saved to this project.")).toBeVisible();
  expect(imports).toBe(1);
  await page.goto("/app/projects");
  await page.getByRole("button", { name: /^Selected project/ }).click();
  await page.getByRole("link", { name: "Connect an AI tool" }).click();
  await expect(page).toHaveURL(url => url.pathname === "/app/connections" && url.searchParams.get("project") === project);
  await page.getByRole("button", { name: "Set up ChatGPT capture" }).click();
  const dialog = page.getByRole("dialog", { name: "Create connection" });
  await expect(dialog.getByLabel("Connection name")).toHaveValue("ChatGPT capture - Selected project");
  await expect(dialog.getByLabel(/Conversation capture/)).toBeChecked();
  await expect(dialog.getByLabel(/Memory writing/)).not.toBeChecked();
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Set up Claude capture" }).click();
  await expect(dialog.getByLabel("Connection name")).toHaveValue("Claude capture - Selected project");
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("combobox", { name: "Agent or IDE" }).selectOption("chatgpt");
  if (process.env.VITE_REMOTE_MCP_ORIGIN && process.env.VITE_REMOTE_MCP_DATABASE_ORIGIN === origin &&
      process.env.VITE_REMOTE_MCP_OAUTH_ENABLED === "true") {
    await expect(page.getByRole("button", { name: "Copy project MCP URL" })).toBeVisible();
  } else {
    await expect(page.getByText(/workspace operator configures an HTTPS MCP endpoint and OAuth/)).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Set up IDE access" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Agent or IDE" }).selectOption("claude-web");
  if (process.env.VITE_REMOTE_MCP_ORIGIN && process.env.VITE_REMOTE_MCP_DATABASE_ORIGIN === origin) {
    await expect(page.getByText(`${process.env.VITE_REMOTE_MCP_ORIGIN}/mcp/projects/${project}`, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Create Claude credential" }).click();
    await expect(dialog.getByLabel("Connection name")).toHaveValue("Claude web - Selected project");
    await expect(dialog.getByLabel("Selected project")).toBeChecked();
    await dialog.getByRole("button", { name: "Close dialog" }).click();
  } else {
    await expect(page.getByText(/endpoint must be configured/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Create Claude credential" })).toHaveCount(0);
  }
  await page.getByRole("combobox", { name: "Agent or IDE" }).selectOption("cursor");
  await page.getByRole("button", { name: "Set up IDE access" }).click();
  await expect(dialog.getByLabel("Connection name")).toHaveValue("Cursor - Selected project");
  await expect(dialog.getByLabel("Selected project")).toBeChecked();
  await expect(dialog.getByLabel("Other project")).toHaveCount(0);
  await expect(dialog.getByLabel(/Allow global context/)).toHaveCount(0);
  expect(approvals).toBe(0);
  await dialog.getByLabel(/Memory writing/).check();
  await dialog.getByLabel(/I authorize the selected/).check();
  await dialog.getByRole("button", { name: "Create scoped credential" }).click();
  await expect.poll(() => approvals).toBe(1);
});

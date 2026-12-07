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

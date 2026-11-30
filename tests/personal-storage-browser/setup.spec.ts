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
async function fixture(page: Page, schemaVersion = 10) {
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
      data = { schema_version: schemaVersion };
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

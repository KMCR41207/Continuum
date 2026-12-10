import { expect, test } from "@playwright/test";

test("project setup link shows setup instructions without resolving or disclosing project data", async ({ page }) => {
  const path = "/connect/p/cprj_" + "a".repeat(48);
  const dataRequests: string[] = [];
  page.on("request", request => {
    if (request.resourceType() === "fetch" || request.resourceType() === "xhr") dataRequests.push(request.url());
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Connect this project" })).toBeVisible();
  await expect(page.locator("code")).toHaveText(`continuum connect http://127.0.0.1:5177${path} --client codex --permission read --approve`);
  await page.getByLabel("AI client").selectOption("kiro");
  await page.getByLabel("Permission").selectOption("read-write");
  await expect(page.locator("code")).toContainText("--client kiro --permission read-write");
  await page.getByLabel("AI client").selectOption("chatgpt");
  await expect(page.getByText(/requires an authorized remote connection/)).toBeVisible();
  await expect(page.locator("code")).toHaveCount(0);
  expect(dataRequests).toEqual([]);
});

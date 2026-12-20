import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("installs through a browser prompt when available and reloads for updates", async ({ page }) => {
  await page.goto("/install");
  await expect(page.getByRole("heading", { name: "Install Continuum" })).toBeVisible();
  await expect(page.getByText("Add to Home Screen", { exact: false }).first()).toBeVisible();
  const config = JSON.parse(await readFile("vercel.json", "utf8"));
  const fallback = new RegExp("^" + config.rewrites[0].source + "$");
  expect(config.trailingSlash).toBe(false);
  expect(fallback.test("/help")).toBe(true);
  expect(fallback.test("/auth/confirm")).toBe(true);
  for (const staticPath of ["/help/setup.webm", "/downloads/extension.zip", "/models/scene.glb", "/textures/cover.png", "/fonts/text.woff2", "/favicon.svg"])
    expect(fallback.test(staticPath)).toBe(false);
  expect(fallback.test("/install")).toBe(true);
  expect(fallback.test("/manifest.webmanifest")).toBe(false);
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ id: "/app", start_url: "/app", display: "standalone" });
  for (const icon of manifest.icons) {
    expect(fallback.test(icon.src)).toBe(false);
    const response = await page.request.get(icon.src);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/png");
    const png = await response.body();
    const size = Number(icon.sizes.split("x")[0]);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
  }
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.defineProperty(event, "prompt", { value: async () => ({ outcome: "accepted" }) });
    window.dispatchEvent(event);
  });
  await page.getByRole("button", { name: "Install app", exact: true }).click();
  await expect(page.getByText("Continuum is installed on this device.")).toBeVisible();
  const reload = page.waitForRequest(request => request.isNavigationRequest() && request.url().endsWith("/install"));
  await page.getByRole("button", { name: "Reload to update" }).click();
  await reload;
  await expect(page.getByRole("heading", { name: "Install Continuum" })).toBeVisible();
});

test("mobile visitors reach installation from the menu and installed users see updates", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/help");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Install app", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Install Continuum" })).toBeVisible();
  await expect(page.getByText("iPhone or iPad", { exact: true })).toBeVisible();
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.reload();
  await expect(page.getByText("Continuum is installed on this device.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload to update" })).toBeVisible();
});

import { it, expect } from "vitest";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
it("opt-in adapters preserve existing instructions and remain repeatable and removable", async () => {
  const root = await mkdtemp(join(tmpdir(), "continuum-adapters-"));
  const file = join(root, "AGENTS.md");
  const run = (args: string[] = []) =>
    execFileSync(
      process.execPath,
      [resolve("scripts/setup-project-sync.mjs"), `--root=${root}`, ...args],
      { timeout: 10000, windowsHide: true },
    );
  try {
    await writeFile(file, "Existing instructions.\n");
    run();
    run();
    const content = await readFile(file, "utf8");
    expect(content).toContain("Existing instructions.");
    expect(content.match(/continuum-project-sync:start/g)).toHaveLength(1);
    expect(
      await readFile(
        join(root, ".kiro", "steering", "continuum-sync.md"),
        "utf8",
      ),
    ).toContain("inclusion: always");
    run(["--remove"]);
    expect(await readFile(file, "utf8")).not.toContain(
      "continuum-project-sync:start",
    );
    expect(await readFile(file, "utf8")).toContain("Existing instructions.");
  } finally {
    expect(root.startsWith(join(tmpdir(), "continuum-adapters-"))).toBe(true);
    await rm(root, { recursive: true, force: true });
  }
});

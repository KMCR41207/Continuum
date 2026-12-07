import { it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalStorage } from "../../server/localStorage";
import { runtimeView } from "../../server/runtimeViews";
it("dashboard projections expose only the bound project, approved memories unless review is granted, and no file bytes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "continuum-views-")),
    s = new LocalStorage(join(dir, "db.sqlite"));
  try {
    const project = s.createProject("Selected", "a".repeat(64)),
      other = s.createProject("Other", "b".repeat(64)),
      call = s.call("a".repeat(64));
    await call("save_memory", { content: "Pending private proposal" });
    await s.call("b".repeat(64))("save_memory", { content: "Other tenant" });
    await call("save_project_file", { name: "private.txt", base64: "aGk=" });
    expect(runtimeView(s, project, "memories", false)).toEqual([]);
    expect(runtimeView(s, project, "memories", true)).toHaveLength(1);
    expect(runtimeView(s, project, "projects", true).map((p) => p.id)).toEqual([
      project,
    ]);
    expect(
      runtimeView(s, project, "project_files", true)[0],
    ).not.toHaveProperty("base64");
    expect(() => runtimeView(s, project, "credentials", true)).toThrow(
      /unavailable/,
    );
    expect(runtimeView(s,project,'runtime_metrics',true)[0].stored_text_bytes).toBeGreaterThan(0);
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

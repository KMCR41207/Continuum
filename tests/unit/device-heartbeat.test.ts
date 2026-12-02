import { expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { heartbeat, statePaths, type CliContext } from "../../server/cli";
import { AgentError } from "../../server/gateway";

it("revoked device removes its local credential and blocks the CLI operation", async () => {
  const home = await mkdtemp(join(tmpdir(), "continuum-device-"));
  const paths = statePaths(home);
  try {
    await mkdir(paths.dir, { recursive: true });
    await writeFile(paths.token, "ctm_disposable_fixture");
    await writeFile(paths.device, JSON.stringify({ device_id: "revoked-fixture" }));
    const context = {
      home,
      call: async () => { throw new AgentError("Device revoked", "device_revoked"); },
    } as unknown as CliContext;
    await expect(heartbeat(context)).rejects.toThrow("This device was revoked");
    await expect(readFile(paths.token)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(paths.device)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

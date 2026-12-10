import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DriveCache, inspectDriveBackup } from "./driveCache.ts";
import { restoreWithRecovery } from "./restoreRecovery.ts";
import { readBinding } from "./storageBindings.ts";

/** Replay an owner-selected offline backup and import its verified logical projection. */
export function migrateDriveBackupToLocal(home: string, raw: unknown) {
  const account = (raw as { account_id?: unknown } | null)?.account_id;
  if (typeof account !== "string" || !account || account.length > 200)
    throw Error("Invalid Drive backup account");
  const backup = inspectDriveBackup(raw, account);
  if (readBinding(home, backup.project.id))
    throw Error("Project has existing canonical storage; choose a clean destination");

  const directory = mkdtempSync(join(tmpdir(), "continuum-drive-replay-"));
  try {
    const cache = new DriveCache(join(directory, "replay.sqlite"), account);
    try {
      const replayToken = "ctm_" + randomBytes(32).toString("hex");
      cache.restoreBackup(backup, replayToken);
      const snapshot = cache.local.exportProject(backup.project.id);
      return { ...restoreWithRecovery(home, snapshot), source: "drive-backup", source_events: backup.events.length };
    } finally {
      cache.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

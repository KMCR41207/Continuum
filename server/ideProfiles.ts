import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AgentError, createGateway, type AgentCall } from "./gateway.ts";
import { bindingEnvironment, bindStorage, readBinding, removeStorageBinding, type StorageBinding } from "./storageBindings.ts";
import { LocalStorage, localStoragePath } from "./localStorage.ts";

export const ideProfiles = ["codex", "cursor", "claude", "kiro"] as const;
export type IdeProfile = (typeof ideProfiles)[number];
const projectId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function parseIdeProfile(value: string): IdeProfile {
  if (!(ideProfiles as readonly string[]).includes(value)) throw Error("Choose codex, cursor, claude or kiro for --ide");
  return value as IdeProfile;
}

export function ideProfileHome(home: string, ide: IdeProfile) {
  return join(home, ".continuum", "ides", parseIdeProfile(ide));
}

const selectionFile = (home: string) => join(home, ".continuum", "selected-project");

export async function readIdeProject(home: string) {
  try {
    const id = (await readFile(selectionFile(home), "utf8")).trim();
    if (!projectId.test(id)) throw Error("Invalid IDE project binding");
    return id;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function selectIdeProject(home: string, project: string) {
  if (!projectId.test(project)) throw Error("Invalid IDE project UUID");
  const destination = selectionFile(home);
  const temporary = destination + "." + randomUUID();
  await mkdir(join(home, ".continuum"), { recursive: true, mode: 0o700 });
  try {
    await writeFile(temporary, project + "\n", { flag: "wx", mode: 0o600 });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function openRuntime(ownerHome: string, binding: StorageBinding) {
  if (binding.provider === "local") return new LocalStorage(localStoragePath(ownerHome));
  const { driveAuthorization, driveCachePath } = await import("./driveRuntime.ts");
  const { DriveCache } = await import("./driveCache.ts");
  const account = binding.drive_account!;
  if ((await driveAuthorization(binding.drive_profile!).credentials()).account_id !== account)
    throw Error("Drive account does not match the project's storage binding");
  return new DriveCache(driveCachePath(ownerHome, account), account).local;
}

function runtimeToken(owner: StorageBinding, ide: IdeProfile, nonce?: string) {
  const label = `continuum-runtime-ide:${ide}${nonce ? `:${nonce}` : ""}`;
  return "ctm_" + createHmac("sha256", owner.token).update(label).digest("hex");
}

function matchesRuntime(owner: StorageBinding | null, binding: StorageBinding, ide: IdeProfile): owner is StorageBinding {
  return !!owner && owner.provider === binding.provider && owner.drive_profile === binding.drive_profile &&
    owner.drive_account === binding.drive_account && binding.token === runtimeToken(owner, ide, binding.ide_nonce);
}

export async function bindRuntimeIde(
  ownerHome: string, profileHome: string, ide: IdeProfile, project: string,
  provider: "local" | "drive", writing: boolean,
) {
  const owner = readBinding(ownerHome, project);
  if (!owner || owner.provider !== provider) throw Error("The project is not bound to this storage provider");
  const previous = readBinding(profileHome, project);
  if (previous && !matchesRuntime(owner, previous, ide)) throw Error("This IDE already has a different storage binding for this project");
  const nonce = randomUUID();
  const binding = previous ?? { ...owner, ide_nonce: nonce, token: runtimeToken(owner, ide, nonce) };
  const local = await openRuntime(ownerHome, owner);
  try {
    local.transaction(() => {
      local.invoke(owner.token, "get_project_state", { project_id: project }, false);
      const hash = createHash("sha256").update(binding.token).digest("hex");
      const existing = local.database.prepare(
        "SELECT project_id, revoked FROM credentials WHERE hash=?",
      ).get(hash);
      if (existing && (existing.revoked || existing.project_id !== project))
        throw Error("This IDE credential was revoked or belongs to another project");
      if (!existing) local.grant(project, binding.token, { retrieval: true, writing, capture: false });
      else local.database.prepare("UPDATE credentials SET writing=? WHERE hash=?").run(Number(writing), hash);
      bindStorage(profileHome, project, binding);
    });
    await selectIdeProject(profileHome, project);
    return { project_id: project, provider, writing };
  } finally {
    local.close();
  }
}

export async function disconnectRuntimeIde(home: string, ownerHome: string, ide: IdeProfile) {
  const project = await readIdeProject(home);
  if (!project) return;
  const binding = readBinding(home, project);
  if (!binding || binding.provider === "supabase") return;
  const owner = readBinding(ownerHome, project);
  if (!matchesRuntime(owner, binding, ide)) throw Error("The original storage binding changed. Reconnect before revoking this IDE.");
  const local = await openRuntime(ownerHome, owner);
  try {
    local.revoke(binding.token);
    removeStorageBinding(home, project, binding);
    if (await readIdeProject(home) === project) await rm(selectionFile(home), { force: true });
    return { logged_out: true, revoked: true };
  } finally {
    local.close();
  }
}

export function createIdeProjectGateway(home: string, ownerHome: string, ide: IdeProfile, env: NodeJS.ProcessEnv): AgentCall {
  return async (operation, args = {}) => {
    const project = await readIdeProject(home);
    if (!project) throw new AgentError("Bind a project for this IDE before connecting", "forbidden");
    if (args.project_id !== undefined && args.project_id !== project)
      throw new AgentError("Project permission denied", "forbidden");
    const binding = readBinding(home, project);
    if (!binding) throw new AgentError("The selected IDE binding is unavailable", "forbidden");
    if (binding.provider === "supabase") {
      const token = await readFile(join(home, ".continuum", "token"), "utf8").catch(() => "");
      if (!token || binding.token !== token.trim())
        throw new AgentError("Sign in and bind this IDE with its current credential", "unauthorized");
    } else {
      const owner = readBinding(ownerHome, project);
      if (!matchesRuntime(owner, binding, ide))
        throw new AgentError("The original storage binding changed. Reauthorize this IDE.", "forbidden");
    }
    const result = await createGateway({
      ...bindingEnvironment(ownerHome, binding),
      CONTINUUM_SYNC_HOOK_ACTIVE: env.CONTINUUM_SYNC_HOOK_ACTIVE,
    })(operation, { ...args, project_id: project });
    if (operation === "test_connection" && result && typeof result === "object" && !Array.isArray(result))
      return { ...result, project_id: project };
    return result;
  };
}

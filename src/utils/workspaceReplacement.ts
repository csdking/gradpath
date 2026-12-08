import type { University } from "../types/university";
import type { StudyState, SyncConfig, WorkspaceData } from "../types/study";
import { PRACTICE_DRAFT_KEY } from "./questionPractice";

export const CHAT_STORAGE_KEY = "gradpath_copilot_chat_v1";

/** Keep local drafts until the replacement has finished persisting. */
export async function loadWorkspaceAndClearDrafts(
  load: () => Promise<WorkspaceData>,
  getStorage: () => Pick<Storage, "removeItem">,
): Promise<{ workspace: WorkspaceData; clearError?: unknown }> {
  const workspace = await load();
  let clearError: unknown;
  for (const key of [PRACTICE_DRAFT_KEY, CHAT_STORAGE_KEY]) {
    try {
      getStorage().removeItem(key);
    } catch (error) {
      clearError = error;
    }
  }
  return { workspace, clearError };
}

export interface RestoreWorkspaceOptions {
  revision?: string;
  syncedAt?: string;
  syncConfig?: SyncConfig;
  saveRollback?: boolean;
  portableMedia?: boolean;
  merge?: boolean;
  reason?: string;
}

export async function prepareWorkspaceRestore(
  workspace: WorkspaceData, current: StudyState, universities: University[], ready: boolean,
  options: RestoreWorkspaceOptions | undefined, onRollback: (restore: () => Promise<void>) => void,
): Promise<WorkspaceData> {
  const [{ prepareRestoredWorkspace, stageRollbackSnapshot, sanitizeWorkspaceForSync }, media] = await Promise.all([
    import("./cloudSync"), import("./workspaceMedia"),
  ]);
  let incoming = options?.portableMedia ? await media.restoreWorkspaceMedia(workspace) : workspace;
  let syncOptions = options;
  if (options?.merge) {
    const [{ mergeWorkspaces }, { validateBackupWorkspace }] = await Promise.all([
      import("./workspaceMerge"), import("./backupSchema"),
    ]);
    const merged = mergeWorkspaces(sanitizeWorkspaceForSync(universities, current), incoming);
    const validated = validateBackupWorkspace(merged);
    if (!validated) throw new Error("合并后的工作区未通过备份格式校验");
    await media.makeWorkspaceMediaPortable(validated);
    incoming = validated;
    if (options.syncConfig) {
      syncOptions = { ...options, syncConfig: { ...options.syncConfig, webdavPassword: current.syncConfig.webdavPassword } };
    }
  }
  const prepared = prepareRestoredWorkspace(incoming, current, syncOptions);
  if (ready && options?.saveRollback !== false) {
    onRollback(await stageRollbackSnapshot(
      universities, current, options?.reason || "同步或恢复前自动备份",
    ));
  }
  return prepared;
}

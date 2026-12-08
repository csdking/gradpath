import type { StudyState, WorkspaceData } from "../types/study";
import type { University } from "../types/university";
import { withPulledWorkspaceCredentials } from "../utils/credentialStore";
import { isTauriRuntime, LOCAL_STORAGE_KEY, saveUniversities, saveWorkspaceStudyImmediately } from "./storage";

/** Called under the workspace replacement lock after pending writes have flushed. */
export async function persistWorkspaceReplacement(
  workspace: WorkspaceData,
  previous: { universities?: University[]; study?: StudyState },
  savePulledCredential = false,
): Promise<WorkspaceData> {
  const persist = async (next: WorkspaceData) => {
    const { version: _version, universities, ...study } = next;
    const desktop = isTauriRuntime();
    const saveStudy = (state: StudyState) => saveWorkspaceStudyImmediately(state, savePulledCredential);
    const rawUniversities = !desktop && !previous.universities ? localStorage.getItem(LOCAL_STORAGE_KEY) : null;
    await saveUniversities(universities);
    try {
      await saveStudy(study);
    } catch (error) {
      // A failed replacement must never be submitted again by the debounced save queue.
      const restoreUniversities = async () => {
        if (previous.universities) await saveUniversities(previous.universities);
        else if (!desktop) {
          if (rawUniversities === null) localStorage.removeItem(LOCAL_STORAGE_KEY);
          else localStorage.setItem(LOCAL_STORAGE_KEY, rawUniversities);
        }
      };
      const restored = await Promise.allSettled([
        restoreUniversities(),
        previous.study ? saveStudy(previous.study) : Promise.resolve(),
      ]);
      const recoveryErrors = restored.flatMap((result) => result.status === "rejected" ? [result.reason] : []);
      if (recoveryErrors.length > 0) {
        throw new AggregateError([error, ...recoveryErrors], "替换工作区失败，且恢复原工作区时发生错误，请重新载入并核对数据。");
      }
      throw error;
    }
    return next;
  };
  return savePulledCredential ? withPulledWorkspaceCredentials(workspace, persist) : persist(workspace);
}

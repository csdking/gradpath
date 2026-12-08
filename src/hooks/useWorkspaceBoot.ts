import { runExclusive } from "../utils/exclusiveAction";
import { useEffect, useRef, useState, type RefObject } from "react";
import { getCredentialLoadWarning, hasInlineStudyMedia, loadStudyState, loadUniversities, saveStudyState } from "../db/storage";
import type { StudyState, WorkspaceData } from "../types/study";
import type { University } from "../types/university";
import { errorMessage } from "../utils/errorMessage";
import type { CloudBaseline } from "./useCloudAutoSync";

interface Options {
  autoSyncBaselineRef: RefObject<CloudBaseline | null>;
  workspaceReady: RefObject<boolean>;
  workspaceReplacing: RefObject<boolean>;
  savedUniversitiesRef: RefObject<University[]>;
  studyRef: RefObject<StudyState>;
  setCurrentStudy: (study: StudyState) => void;
  setCurrentUniversities: (universities: University[]) => void;
  openProfile: () => void;
  closeSettings: () => void;
  showToast: (message: string) => void;
}

export function useWorkspaceBoot({ autoSyncBaselineRef, workspaceReady, workspaceReplacing, savedUniversitiesRef,
  studyRef, setCurrentStudy, setCurrentUniversities, openProfile, closeSettings, showToast }: Options) {
  const initialWorkspaceRef = useRef<Promise<[University[], StudyState]> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const startupFallback = useRef<{ universities?: University[]; study?: StudyState }>({});
  const startupImportFailed = useRef(false);
  useEffect(() => {
    let cancelled = false;
    const request = initialWorkspaceRef.current ??= (async () => {
      const [universities, study] = await Promise.allSettled([
        loadUniversities({ includeSamples: false }), loadStudyState({ includeSamples: false }),
      ]);
      // Keep any readable data available to a deliberate full-backup recovery.
      startupFallback.current = {
        universities: universities.status === "fulfilled" ? universities.value : undefined,
        study: study.status === "fulfilled" ? study.value : undefined,
      };
      if (universities.status === "rejected") throw universities.reason;
      if (study.status === "rejected") throw study.reason;
      return [universities.value, study.value];
    })();
    const isCurrent = () => !cancelled && request === initialWorkspaceRef.current && !workspaceReplacing.current;
    const initialize = async () => {
      try {
        const [univs, study] = await request;
        if (!isCurrent()) return;
        savedUniversitiesRef.current = univs;
        autoSyncBaselineRef.current = { universities: univs, study };
        setCurrentUniversities(univs);
        setCurrentStudy(study);
        workspaceReady.current = true;
        const isBrandNewUser = !study.userProfile.updatedAt &&
          study.userProfile.completedSteps === 0 && !study.activeGoal && study.subjects.length === 0;
        if (isBrandNewUser) openProfile();
        const credentialWarning = getCredentialLoadWarning();
        if (credentialWarning) showToast(credentialWarning);
        if (hasInlineStudyMedia(study)) void import("../utils/workspaceMedia").then(async ({ externalizeStudyMedia }) => {
          const updated = await externalizeStudyMedia(study);
          if (!isCurrent() || updated === study || studyRef.current !== study) return;
          if (autoSyncBaselineRef.current?.study === study) autoSyncBaselineRef.current = { universities: univs, study: updated };
          setCurrentStudy(updated);
          await saveStudyState(updated, true);
        }).catch((error) => { if (isCurrent()) showToast(errorMessage("图片存储更新失败", error)); });
      } catch (error) {
        if (!isCurrent()) return;
        startupImportFailed.current = /dynamically imported module|importing a module script|unable to preload/i.test(String(error));
        setLoadError(errorMessage("加载工作台失败", error));
      } finally {
        if (isCurrent()) setLoading(false);
      }
    };
    void initialize();
    return () => { cancelled = true; };
  }, [autoSyncBaselineRef, loadAttempt, openProfile, savedUniversitiesRef, setCurrentStudy,
    setCurrentUniversities, showToast, studyRef, workspaceReady, workspaceReplacing]);

  const retryWorkspaceLoad = () => {
    if (!loadError || !initialWorkspaceRef.current || workspaceReplacing.current) return;
    initialWorkspaceRef.current = null;
    closeSettings();
    setLoadError(null);
    setLoading(true);
    if (startupImportFailed.current) {
      // Browsers can retain a failed module fetch until the document is replaced.
      window.location.reload();
    } else {
      setLoadAttempt((attempt) => attempt + 1);
    }
  };

  const runWorkspaceReplacement = async ({
    load, workspaceRevision, workspaceRevisionRef, workspaceOperationEpoch, setReplacingWorkspace,
    flushWorkspace, universityRef, savePulledCredential, beforeReplace, onApplied, onFailure,
  }: {
    load: () => Promise<WorkspaceData>;
    workspaceRevision: number;
    workspaceRevisionRef: RefObject<number>;
    workspaceOperationEpoch: RefObject<number>;
    setReplacingWorkspace: (replacing: boolean) => void;
    flushWorkspace: () => Promise<void>;
    universityRef: RefObject<University[]>;
    savePulledCredential: boolean;
    beforeReplace: () => Promise<void>;
    onApplied: (workspace: WorkspaceData, clearError?: unknown) => void;
    onFailure?: (error: unknown) => Promise<void>;
  }) => {
    if (workspaceRevision !== workspaceRevisionRef.current || loading) return false;
    return await runExclusive(workspaceReplacing, async () => {
      workspaceOperationEpoch.current++;
      setReplacingWorkspace(true);
      try {
        await beforeReplace();
        await initialWorkspaceRef.current?.catch(() => undefined);
        await flushWorkspace();
        const previous = workspaceReady.current
          ? { universities: universityRef.current, study: studyRef.current }
          : startupFallback.current;
        const [{ persistWorkspaceReplacement }, { loadWorkspaceAndClearDrafts }] = await Promise.all([
          import("../db/workspaceStorage"), import("../utils/workspaceReplacement"),
        ]);
        const { workspace, clearError } = await loadWorkspaceAndClearDrafts(
          async () => persistWorkspaceReplacement(await load(), previous, savePulledCredential),
          () => window.localStorage,
        );
        initialWorkspaceRef.current = null;
        workspaceReady.current = true;
        setLoadError(null);
        setLoading(false);
        onApplied(workspace, clearError);
        return true;
      } catch (error) {
        await onFailure?.(error);
        throw error;
      } finally {
        setReplacingWorkspace(false);
      }
    }) ?? false;
  };

  return { loading, loadError, retryWorkspaceLoad, startupFallback, runWorkspaceReplacement };
}

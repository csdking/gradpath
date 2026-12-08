import { useEffect, useRef, useState, type RefObject } from "react";
import { flushPendingStudyStateSave } from "../db/storage";
import type { StudyState } from "../types/study";
import type { University } from "../types/university";
import type { RollbackSnapshot } from "../utils/cloudSync";
import { errorMessage } from "../utils/errorMessage";

export interface CloudBaseline {
  universities: University[];
  study: StudyState;
  digest?: string;
}

interface Options {
  loading: boolean;
  loadError: string | null;
  inTauri: boolean;
  backupModalOpen: boolean;
  workspaceRevision: number;
  workspaceOperationEpoch: RefObject<number>;
  workspaceReplacing: RefObject<boolean>;
  universities: University[];
  universityRef: RefObject<University[]>;
  studyState: StudyState;
  studyRef: RefObject<StudyState>;
  autoSyncBaselineRef: RefObject<CloudBaseline | null>;
  flushWorkspace: () => Promise<void>;
  persistStudy: (update: (study: StudyState) => StudyState) => Promise<void>;
  showToast: (message: string) => void;
}

export function useCloudAutoSync({ loading, loadError, inTauri, backupModalOpen, workspaceRevision, workspaceOperationEpoch,
  workspaceReplacing, universities, universityRef, studyState, studyRef, autoSyncBaselineRef, flushWorkspace,
  persistStudy, showToast }: Options) {
  const [hasRemoteSyncUpdate, setHasRemoteSyncUpdate] = useState(false);
  const [syncCheckFailed, setSyncCheckFailed] = useState(false);
  const [rollbackSnapshot, setRollbackSnapshot] =
    useState<RollbackSnapshot | null>(null);
  const autoSyncInFlightRef = useRef<Promise<void> | null>(null);
  const autoSyncMountedRef = useRef(false);
  const startupSyncCheckedRef = useRef(false);
  useEffect(() => {
    if (!backupModalOpen) return;
    let cancelled = false;
    const epoch = workspaceOperationEpoch.current;
    void import("../utils/cloudSync").then(async ({ loadRollbackSnapshot }) => {
      const snapshot = await loadRollbackSnapshot();
      if (!cancelled && epoch === workspaceOperationEpoch.current && !workspaceReplacing.current) setRollbackSnapshot(snapshot);
    }).catch((error) => {
      if (!cancelled) showToast(errorMessage("读取回滚快照失败", error));
    });
    return () => { cancelled = true; };
  }, [backupModalOpen, workspaceRevision, showToast, workspaceOperationEpoch, workspaceReplacing]);

  useEffect(() => {
    autoSyncMountedRef.current = true;
    const flush = () => {
      void flushPendingStudyStateSave().catch((error) => {
        console.error(errorMessage("学习记录保存失败", error));
        if (autoSyncMountedRef.current) showToast(errorMessage("学习记录保存失败", error));
      });
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      autoSyncMountedRef.current = false;
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, [showToast]);

  // 启动时静默检查云端是否有更新版本（仅提示，不静默覆盖本地）
  useEffect(() => {
    if (loading || loadError || !inTauri || startupSyncCheckedRef.current) return;
    startupSyncCheckedRef.current = true;
    const cfg = studyState.syncConfig;
    if (cfg.mode === "off" || !cfg.checkOnStartup) return;

    let cancelled = false;
    const epoch = workspaceOperationEpoch.current;
    const active = () => !cancelled && !workspaceReplacing.current &&
      workspaceOperationEpoch.current === epoch && studyRef.current.syncConfig === cfg;
    const inspect = async () => {
      const { inspectRemoteSync } = await import("../utils/cloudSync");
      if (!active()) return;
      const res = await inspectRemoteSync(cfg);
      if (!active()) return;
      setSyncCheckFailed(!res.ok);
      if (!res.ok || !res.remote?.exists) return;
      if (res.remote.revision && res.remote.revision !== cfg.lastSyncedRev) {
        setHasRemoteSyncUpdate(true);
        showToast("检测到云端有较新学习记录，可在「设置 → 备份与同步」拉取");
      }
    };
    void inspect().catch((error) => {
      if (active()) {
        setSyncCheckFailed(true);
        showToast(errorMessage("检查云端备份失败", error));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loading, loadError, inTauri, studyState.syncConfig, showToast, studyRef, workspaceOperationEpoch, workspaceReplacing]);

  useEffect(() => {
    const cfg = studyState.syncConfig;
    if (loading || loadError || !inTauri || !cfg.autoPushOnChange || cfg.mode === "off") return;
    const baseline = autoSyncBaselineRef.current;
    if (!baseline || (baseline.study === studyState && baseline.universities === universities)) {
      return;
    }

    let cancelled = false;
    const epoch = workspaceOperationEpoch.current;
    const isCurrentConfig = () =>
      autoSyncMountedRef.current && !workspaceReplacing.current && epoch === workspaceOperationEpoch.current &&
      studyRef.current.syncConfig === cfg;
    const timer = window.setTimeout(() => {
      const run = async () => {
        await autoSyncInFlightRef.current;
        if (cancelled || !isCurrentConfig()) return;
        await flushWorkspace();
        if (cancelled || !isCurrentConfig() ||
          studyRef.current !== studyState || universityRef.current !== universities) return;

        const { isSyncConfigValid, sanitizeWorkspaceForSync, pushWorkspaceToSync } = await import("../utils/cloudSync");
        if (cancelled || !isCurrentConfig() || !isSyncConfigValid(cfg) ||
          studyRef.current !== studyState || universityRef.current !== universities) return;

        // Ignore app-local settings and credentials when comparing sync content.
        const previous = autoSyncBaselineRef.current;
        if (!previous) return;
        const syncContentDigest = JSON.stringify(sanitizeWorkspaceForSync(universities, studyState));
        previous.digest ??= JSON.stringify(sanitizeWorkspaceForSync(previous.universities, previous.study));
        if (syncContentDigest === previous.digest) return;
        const res = await pushWorkspaceToSync(cfg, universities, studyState, {
          isCurrent: () => !cancelled && isCurrentConfig() && studyRef.current === studyState && universityRef.current === universities,
        });
        if (!isCurrentConfig()) return;
        if (res.ok && res.revision) {
          autoSyncBaselineRef.current = { universities, study: studyState, digest: syncContentDigest };
          setHasRemoteSyncUpdate(false);
          const syncedAt = res.syncedAt || new Date().toISOString();
          void persistStudy((prev) => ({
            ...prev,
            syncConfig: {
              ...prev.syncConfig,
              lastSyncedAt: syncedAt,
              lastSyncedRev: res.revision || prev.syncConfig.lastSyncedRev,
              lastSyncedDirection: "push",
            },
          }));
        } else if (res.conflict) {
          setHasRemoteSyncUpdate(true);
          showToast("自动推送暂停，云端有更新版本，请在「设置 → 备份与同步」确认");
        } else if (!res.ok) {
          showToast(`自动推送失败：${res.message}`);
        }
      };
      const work = run().catch((error) => {
        if (isCurrentConfig()) showToast(errorMessage("自动推送失败", error));
      });
      autoSyncInFlightRef.current = work;
      void work.then(() => {
        if (autoSyncInFlightRef.current === work) autoSyncInFlightRef.current = null;
      });
    }, 15_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loading, loadError, inTauri, studyState, universities, flushWorkspace, persistStudy, showToast,
    autoSyncBaselineRef, studyRef, universityRef, workspaceOperationEpoch, workspaceReplacing]);


  return { hasRemoteSyncUpdate, setHasRemoteSyncUpdate, syncCheckFailed, setSyncCheckFailed, rollbackSnapshot, setRollbackSnapshot };
}

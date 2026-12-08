import { useLayoutEffect } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  FolderSync,
  HardDriveDownload,
  HelpCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { openLocalPath, pickLocalDirectory } from "../db/storage";
import { errorMessage } from "../utils/errorMessage";
import { useModalEscape } from "../hooks/useModalEscape";
import type {
  StudyState,
  SyncConfig,
  WebDavProviderId,
  WorkspaceData,
} from "../types/study";
import type { University } from "../types/university";
import {
  getWebDavPreset,
  inspectRemoteSync,
  JIANGUOYUN_GUIDE_STEPS,
  getPulledSyncConfig,
  pullWorkspaceFromSync,
  pushWorkspaceToSync,
  testSyncConnection,
  WEBDAV_PROVIDER_PRESETS,
  type RemoteSyncMeta,
  type RollbackSnapshot,
} from "../utils/cloudSync";

type BackupTab = "webdav" | "folder" | "json" | "maintenance";
type BusyAction = "test" | "push" | "pull" | "rollback" | "config" | "directory" | "download" | "copy" | "import";

interface BackupModalProps {
  embedded?: boolean;
  onBusyChange?: (busy: boolean) => void;
  isTauri: boolean;
  syncConfig: SyncConfig;
  getPersistedWorkspace: () => Promise<{ universities: University[]; studyState: StudyState }>;
  hasRemoteUpdate: boolean;
  rollbackSnapshot: RollbackSnapshot | null;
  getExportJsonText: () => Promise<string>;
  onSaveSyncConfig: (next: SyncConfig, message?: string) => Promise<void>;
  onApplyPulledWorkspace: (
    workspace: WorkspaceData,
    syncConfig: SyncConfig,
    message: string,
    merge?: boolean,
  ) => Promise<boolean>;
  onRestoreRollback: () => Promise<void>;
  onClearRemoteUpdateFlag: () => void;
  onDownloadFile: () => Promise<void>;
  onImportText: (rawText: string) => Promise<boolean>;
  onRequestLoadDemo: () => void;
  onRequestReset: () => void;
  confirmationOpen: boolean;
  replacingWorkspace: boolean;
  recoveryOnly: boolean;
  onClose: () => void;
}

function formatSyncTime(isoText?: string): string {
  if (!isoText) return "尚未同步";
  const d = new Date(isoText);
  if (Number.isNaN(d.getTime())) return "同步时间无法识别";
  return d.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BackupModal({
  isTauri,
  syncConfig,
  getPersistedWorkspace,
  hasRemoteUpdate,
  rollbackSnapshot,
  getExportJsonText,
  onSaveSyncConfig,
  onApplyPulledWorkspace,
  onRestoreRollback,
  onClearRemoteUpdateFlag,
  onDownloadFile,
  onImportText,
  onRequestLoadDemo,
  onRequestReset,
  confirmationOpen,
  replacingWorkspace,
  recoveryOnly,
  onClose,
  embedded,
  onBusyChange,
}: BackupModalProps) {
  const [activeTab, setActiveTab] = useState<BackupTab>(() =>
    recoveryOnly || syncConfig.mode === "off" ? "json" : syncConfig.mode,
  );
  const [draft, setDraft] = useState<SyncConfig>(() => ({ ...syncConfig }));
  const [showPassword, setShowPassword] = useState(false);
  const [guideExpanded, setGuideExpanded] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction | null>(null);
  const actionInProgress = useRef(false);
  const blocked = busyAction !== null || replacingWorkspace;
  useLayoutEffect(() => {
    onBusyChange?.(blocked);
    return () => onBusyChange?.(false);
  }, [blocked, onBusyChange]);
  const closeIfIdle = () => {
    if (!actionInProgress.current && !replacingWorkspace) onClose();
  };
  const layer = useModalEscape<HTMLDivElement>(closeIfIdle, !embedded && !confirmationOpen && !blocked);
  const [statusFeedback, setStatusFeedback] = useState<{
    tone: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [remoteMeta, setRemoteMeta] = useState<RemoteSyncMeta | null>(null);
  const [conflictRemote, setConflictRemote] = useState<RemoteSyncMeta | null>(
    null,
  );

  // 手动 JSON 页签状态
  const [copied, setCopied] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [jsonErrorMsg, setJsonErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft((prev) => ({
      ...prev,
      lastSyncedAt: syncConfig.lastSyncedAt,
      lastSyncedRev: syncConfig.lastSyncedRev,
      lastSyncedDirection: syncConfig.lastSyncedDirection,
    }));
  }, [
    syncConfig.lastSyncedAt,
    syncConfig.lastSyncedRev,
    syncConfig.lastSyncedDirection,
  ]);

  const currentPreset = getWebDavPreset(draft.provider);

  const buildEffectiveConfig = (targetMode: "webdav" | "folder"): SyncConfig => ({
    ...draft,
    mode: targetMode,
    webdavDir: draft.webdavDir.trim() || "/GradPath",
    deviceName: draft.deviceName.trim() || "研路桌面端",
  });

  const handleSelectProvider = (providerId: WebDavProviderId) => {
    const preset = getWebDavPreset(providerId);
    const knownDefaultUrls = WEBDAV_PROVIDER_PRESETS.map((p) => p.defaultUrl);
    const shouldSwapUrl =
      !draft.webdavUrl.trim() || knownDefaultUrls.includes(draft.webdavUrl.trim());
    setDraft((prev) => ({
      ...prev,
      provider: providerId,
      webdavUrl:
        providerId === "custom"
          ? knownDefaultUrls.includes(prev.webdavUrl.trim())
            ? ""
            : prev.webdavUrl
          : shouldSwapUrl
            ? preset.defaultUrl
            : prev.webdavUrl,
      webdavDir: prev.webdavDir || preset.defaultDir,
    }));
    setStatusFeedback(null);
    setConflictRemote(null);
    if (providerId === "jianguoyun") {
      setGuideExpanded(true);
    }
  };

  const runAction = async (
    action: BusyAction,
    failureMessage: string,
    task: () => Promise<void>,
  ) => {
    if (actionInProgress.current || replacingWorkspace || (recoveryOnly && action !== "import" && action !== "rollback")) return;
    actionInProgress.current = true;
    setBusyAction(action);
    const isJson = action === "download" || action === "copy" || action === "import";
    if (isJson) setJsonErrorMsg(null);
    else setStatusFeedback(null);
    try {
      await task();
    } catch (error) {
      const text = errorMessage(failureMessage, error);
      if (isJson) setJsonErrorMsg(text);
      else setStatusFeedback({ tone: "error", text });
    } finally {
      actionInProgress.current = false;
      setBusyAction(null);
    }
  };

  const requireSyncTarget = (config: SyncConfig) => {
    if (config.mode === "webdav" && !config.webdavUrl.trim()) {
      throw new Error("请先填写 WebDAV 服务器地址。");
    }
    if (config.mode === "folder" && !config.folderPath.trim()) {
      throw new Error("请先选择或填写本地云盘同步文件夹。");
    }
  };

  const handleSaveConfig = (targetMode: "webdav" | "folder") =>
    runAction("config", "保存同步配置失败", async () => {
      const next = { ...buildEffectiveConfig(targetMode), mode: draft.mode };
      await onSaveSyncConfig(next, "已保存云同步配置");
      setDraft(next);
      setStatusFeedback({
        tone: "success",
        text: next.mode === "off"
          ? "已保存配置参数，当前同步开关为关闭"
          : `已保存「${next.mode === "webdav" ? "WebDAV 云同步" : "本地云盘目录同步"}」配置`,
      });
    });

  const handleToggleMode = (targetMode: "webdav" | "folder") =>
    runAction("config", "切换同步模式失败", async () => {
      const enabled = draft.mode === targetMode;
      const next: SyncConfig = { ...buildEffectiveConfig(targetMode), mode: enabled ? "off" : targetMode };
      await onSaveSyncConfig(
        next,
        enabled
          ? "已暂停自动云同步"
          : `已启用「${targetMode === "webdav" ? "WebDAV 云同步" : "本地云盘目录同步"}」`,
      );
      setDraft(next);
      setConflictRemote(null);
    });

  const handleTestConnection = (targetMode: "webdav" | "folder") =>
    runAction("test", "测试连接失败", async () => {
      setConflictRemote(null);
      const effective = buildEffectiveConfig(targetMode);
      requireSyncTarget(effective);
      const res = await testSyncConnection(effective);
      if (res.remote) setRemoteMeta(res.remote);
      setStatusFeedback({ tone: res.ok ? "success" : "error", text: res.message });
    });

  const handlePush = (targetMode: "webdav" | "folder", force = false) =>
    runAction("push", "推送备份失败", async () => {
      const effective = buildEffectiveConfig(targetMode);
      requireSyncTarget(effective);
      const { universities, studyState } = await getPersistedWorkspace();
      const res = await pushWorkspaceToSync(effective, universities, studyState, {
        force, expectedRevision: force ? conflictRemote?.revision : undefined,
      });

      if (res.remote) setRemoteMeta(res.remote);
      if (res.conflict && res.remote) {
        setConflictRemote(res.remote);
        setStatusFeedback({ tone: "info", text: res.message });
        return;
      }
      if (!res.ok) {
        setStatusFeedback({ tone: "error", text: res.message });
        return;
      }

      setConflictRemote(null);
      onClearRemoteUpdateFlag();
      const updated: SyncConfig = {
        ...effective,
        lastSyncedAt: res.syncedAt || new Date().toISOString(),
        lastSyncedRev: res.revision || effective.lastSyncedRev,
        lastSyncedDirection: "push",
      };
      await onSaveSyncConfig(updated);
      setDraft(updated);
      setStatusFeedback({ tone: "success", text: res.message });
    });

  const handlePull = (targetMode: "webdav" | "folder", merge = false) =>
    runAction("pull", merge ? "合并双端备份失败" : "拉取备份失败", async () => {
      const effective = buildEffectiveConfig(targetMode);
      requireSyncTarget(effective);
      await getPersistedWorkspace();
      const res = await pullWorkspaceFromSync(effective);
      if (res.remote) setRemoteMeta(res.remote);
      if (!res.ok || !res.workspace) {
        setStatusFeedback({ tone: "error", text: res.message });
        return;
      }

      if (merge && res.remote?.revision !== conflictRemote?.revision) {
        setConflictRemote(res.remote ?? null);
        setStatusFeedback({ tone: "info", text: "云端版本已变更，请确认最新版本后重新合并。" });
        return;
      }
      const updated = getPulledSyncConfig(effective, res.remote?.revision, new Date().toISOString());
      const message = merge ? "已合并双端记录，可将合并结果推送到云端。" : res.message;
      if (!(await onApplyPulledWorkspace(res.workspace, updated, message, merge))) {
        throw new Error("工作区正在替换或已变更，请重新拉取。");
      }
      setDraft(merge ? { ...updated, webdavPassword: syncConfig.webdavPassword } : updated);
      onClearRemoteUpdateFlag();
      setConflictRemote(null);
      setStatusFeedback({
        tone: "success",
        text: message + " 已保存本机回滚快照。",
      });
    });

  const handleRefreshRemoteInfo = (targetMode: "webdav" | "folder") =>
    runAction("test", "读取远端备份信息失败", async () => {
      const effective = buildEffectiveConfig(targetMode);
      requireSyncTarget(effective);
      const inspected = await inspectRemoteSync(effective);
      if (inspected.remote) setRemoteMeta(inspected.remote);
      setStatusFeedback({ tone: inspected.ok ? "info" : "error", text: inspected.message });
    });

  const handlePickSyncDirectory = () =>
    runAction("directory", "选择目录失败", async () => {
      if (!isTauri) {
        setStatusFeedback({
          tone: "info",
          text: "浏览器预览模式无法弹出系统文件夹选择器；在桌面端可点击直接选定 OneDrive / iCloud / 坚果云同步文件夹，或直接在此粘贴目录路径预览。",
        });
        return;
      }
      const dir = await pickLocalDirectory();
      if (!dir) return;
      setDraft((prev) => ({ ...prev, folderPath: dir, mode: "folder" }));
      setStatusFeedback({
        tone: "success",
        text: `已选定云盘同步目录：${dir}，点击「保存配置」或直接「写入云盘目录」即可同步。`,
      });
    });

  const handleOpenSyncDirectory = () =>
    runAction("directory", "打开同步目录失败", async () => {
      if (!draft.folderPath.trim()) throw new Error("请先选择同步文件夹路径。");
      const res = await openLocalPath(draft.folderPath);
      if (!res.ok) setStatusFeedback({ tone: "info", text: res.message });
    });

  const handleRollback = () =>
    runAction("rollback", "恢复回滚快照失败", async () => {
      await onRestoreRollback();
      setStatusFeedback({ tone: "success", text: "已恢复到拉取云端前的本地回滚快照" });
    });

  const handleCopy = () =>
    runAction("copy", "复制备份失败", async () => {
      setCopied(false);
      if (!navigator.clipboard) throw new Error("当前环境无法写入剪贴板，请下载 JSON 备份文件。");
      const json = getExportJsonText();
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        try {
          const text = json.then((value) => new Blob([value], { type: "text/plain" }));
          // WebKit requires clipboard access to start during the click.
          const write = async () => navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
          await Promise.all([text, write()]);
        } catch {
          await navigator.clipboard.writeText(await json);
        }
      } else {
        await navigator.clipboard.writeText(await json);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });

  const handleImport = async (raw: Promise<string> | string) => {
    const text = await raw;
    if (!text.trim()) throw new Error("请先提供 JSON 备份文本。");
    if (!(await onImportText(text))) throw new Error("内容不是有效的研路工作台备份、同步包或院校数据。");
    onClose();
  };

  const handleFileChange = (file: File) =>
    runAction("import", "导入备份文件失败", () => handleImport(file.text()));

  const handleImportPaste = () =>
    runAction("import", "导入备份文本失败", () => handleImport(pasteText));

  const renderRemoteAndActionFooter = (targetMode: "webdav" | "folder") => (
    <div className="space-y-3">
      {/* 自动化策略与设备名称 */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            本机设备标识（同步时记录来源）
          </label>
          <input
            type="text"
            value={draft.deviceName}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, deviceName: e.target.value }))
            }
            placeholder="例如：MacBook 图书馆 / 宿舍 Windows"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div className="flex flex-col justify-center gap-2 text-xs text-slate-700">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.checkOnStartup}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  checkOnStartup: e.target.checked,
                }))
              }
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>启动时检测云端更新（仅提醒，不静默覆盖）</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft.autoPushOnChange}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  autoPushOnChange: e.target.checked,
                }))
              }
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>本地改动后自动推送（15 秒防抖）</span>
          </label>
        </div>
      </div>

      {/* 同步状态与云端摘要 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              上次同步：{formatSyncTime(syncConfig.lastSyncedAt)}
              {syncConfig.lastSyncedDirection === "push"
                ? "（推送到云端）"
                : syncConfig.lastSyncedDirection === "pull"
                  ? "（从云端拉取）"
                  : ""}
            </span>
            {hasRemoteUpdate && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                云端有新版本
              </span>
            )}
          </div>
          {remoteMeta?.exists && remoteMeta.counts ? (
            <p className="text-[11px] text-slate-500">
              云端快照：{remoteMeta.deviceName} ·{" "}
              {remoteMeta.exportedAt
                ? formatSyncTime(remoteMeta.exportedAt)
                : remoteMeta.lastModifiedText || "已就绪"}{" "}
              · 含 {remoteMeta.counts.universities} 院校 /{" "}
              {remoteMeta.counts.questionBanks} 题库 /{" "}
              {remoteMeta.counts.mistakes} 错题 / {remoteMeta.counts.tasks} 日程
            </p>
          ) : (
            <p className="text-[11px] text-slate-400">
              同步文件将自动剥离 AI API Key、搜索 API Key 与 WebDAV 密码，保障密钥安全。
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={blocked}
          onClick={() => void handleRefreshRemoteInfo(targetMode)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3 w-3 ${busyAction === "test" ? "animate-spin" : ""}`}
          />
          检测远端
        </button>
      </div>

      {/* 反馈提示条 */}
      {statusFeedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
            statusFeedback.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : statusFeedback.tone === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-indigo-200 bg-indigo-50 text-indigo-800"
          }`}
        >
          {statusFeedback.text}
        </div>
      )}

      {/* 冲突防护确认框 */}
      {conflictRemote && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="flex-1 space-y-2">
              <div className="font-bold">发现云端较新/不同版本，已暂停覆盖推送</div>
              <p className="text-[11px] leading-relaxed text-amber-800">
                云端来源：{conflictRemote.deviceName}（
                {conflictRemote.exportedAt
                  ? formatSyncTime(conflictRemote.exportedAt)
                  : conflictRemote.lastModifiedText || "未知时间"}
                ）
                {conflictRemote.counts
                  ? `，含 ${conflictRemote.counts.universities} 院校 / ${conflictRemote.counts.subjects} 科目 / ${conflictRemote.counts.mistakes} 错题。`
                  : "。"}
              </p>
              <p className="text-[11px] leading-relaxed text-amber-800">合并保留双方独有条目，重复记录按已有时间选择，时间相同或缺失时以本机为准。已删除的条目可能从另一端恢复。</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => void handlePull(targetMode, true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  智能合并双端变更（推荐）
                </button>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => void handlePull(targetMode)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  先拉取云端（自动备份本地）
                </button>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => void handlePush(targetMode, true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  <ArrowUpFromLine className="h-3.5 w-3.5" />
                  以本机为准，强制覆盖云端
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const renderFixedActionBar = (targetMode: "webdav" | "folder") => (
    <div className="shrink-0 border-t border-slate-200 bg-white px-6 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={blocked}
            onClick={() => handleSaveConfig(targetMode)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5 text-indigo-600" />
            保存配置
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={() => void handleTestConnection(targetMode)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {busyAction === "test" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            ) : (
              <Wifi className="h-3.5 w-3.5 text-indigo-600" />
            )}
            {targetMode === "webdav" ? "测试连接并建目录" : "检测目录可读写"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={blocked}
            onClick={() => void handlePull(targetMode)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            {busyAction === "pull" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowDownToLine className="h-3.5 w-3.5" />
            )}
            {targetMode === "webdav" ? "从云端拉取" : "从目录拉取"}
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={() => void handlePush(targetMode, false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            {busyAction === "push" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowUpFromLine className="h-3.5 w-3.5" />
            )}
            {targetMode === "webdav" ? "推送到云端" : "写入云盘目录"}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={embedded ? "contents" : "fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"}
      onClick={closeIfIdle}
    >
      <div ref={embedded ? undefined : layer} role={embedded ? undefined : "dialog"}
        aria-modal={embedded ? undefined : true} aria-label={embedded ? undefined : "云同步与数据备份中心"}
        className={embedded ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden" : "flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部标题 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                云同步与数据备份中心
              </h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  syncConfig.mode === "webdav"
                    ? "bg-emerald-50 text-emerald-700"
                    : syncConfig.mode === "folder"
                      ? "bg-sky-50 text-sky-700"
                      : "bg-slate-100 text-slate-500"
                }`}
              >
                {syncConfig.mode === "webdav"
                  ? "已启用 WebDAV 同步"
                  : syncConfig.mode === "folder"
                    ? "已启用云盘目录同步"
                    : "仅本地保存"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              零服务器私有同步：支持坚果云 / AList / NAS WebDAV、OneDrive / iCloud 同步目录，以及本地脱敏 JSON 导入导出
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {rollbackSnapshot && (
              <button
                type="button"
                disabled={blocked}
                onClick={() => void handleRollback()}
                title={`${formatSyncTime(rollbackSnapshot.savedAt)} · ${rollbackSnapshot.reason}`}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                恢复本机快照
              </button>
            )}
            {!embedded && <button
              type="button"
              disabled={blocked}
              onClick={closeIfIdle}
              aria-label="关闭弹窗"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>}
          </div>
        </div>

        {/* 页签切换栏 */}
        <div className="border-b border-slate-100 bg-slate-50/60 px-6 pt-2.5">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "webdav" as const, label: "WebDAV 云同步", icon: Cloud },
              {
                id: "folder" as const,
                label: "本地云盘目录",
                icon: FolderSync,
              },
              {
                id: "json" as const,
                label: "手动备份 (JSON)",
                icon: HardDriveDownload,
              },
              { id: "maintenance" as const, label: "数据维护", icon: RotateCcw },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={blocked || (recoveryOnly && tab.id !== "json")}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setStatusFeedback(null);
                    setConflictRemote(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-t-xl border border-b-0 px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? "border-slate-200 bg-white text-indigo-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {replacingWorkspace && (
          <p role="status" className="px-6 pt-3 text-xs font-medium text-indigo-700">正在替换本地工作台…</p>
        )}

        {/* 主体区域 */}
        <fieldset disabled={blocked} className="min-w-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {!isTauri && (activeTab === "webdav" || activeTab === "folder") && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs leading-relaxed text-sky-800">
              当前处于浏览器预览模式，可正常预览与保存同步配置；实际发起原生 WebDAV 请求或读写本地云盘同步文件夹需在 macOS / Windows 桌面客户端内运行（也可随时切换「手动备份 (JSON)」导入导出）。
            </div>
          )}

          {activeTab === "maintenance" && (
            <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <h4 className="text-sm font-bold text-slate-900">替换当前工作台</h4>
              <p className="text-xs leading-relaxed text-slate-600">
                两项操作都会替换当前工作区的数据，请按需先导出备份。
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => { if (!actionInProgress.current) onRequestLoadDemo(); }}
                  className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  加载示范数据
                </button>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => { if (!actionInProgress.current) onRequestReset(); }}
                  className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  清空全部并重新引导
                </button>
              </div>
            </section>
          )}

          {activeTab === "webdav" && (
            <div className="space-y-4">
              {/* 启用开关与预设网盘选择 */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    启用 WebDAV 跨设备同步
                  </div>
                  <p className="text-[11px] text-slate-500">
                    数据保存在你自己的网盘中，适合 MacBook 与 Windows 台式机同步进度
                  </p>
                </div>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => handleToggleMode("webdav")}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    draft.mode === "webdav"
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {draft.mode === "webdav" ? "已启用（点击暂停）" : "启用 WebDAV 同步"}
                </button>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-slate-700">
                  选择网盘 / WebDAV 服务类型
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {WEBDAV_PROVIDER_PRESETS.map((preset) => {
                    const selected = draft.provider === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectProvider(preset.id)}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                          selected
                            ? "border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-500/30"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <span
                          className={`text-xs font-bold ${
                            selected ? "text-indigo-700" : "text-slate-800"
                          }`}
                        >
                          {preset.label}
                        </span>
                        <span className="mt-0.5 line-clamp-1 text-[10px] text-slate-500">
                          {preset.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {currentPreset.hint}
                </p>
              </div>

              {/* 坚果云 3 步获取应用密码教程（可折叠） */}
              {draft.provider === "jianguoyun" && (
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => setGuideExpanded((v) => !v)}
                    className="flex w-full items-center justify-between text-left text-xs font-semibold text-indigo-800"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <HelpCircle className="h-3.5 w-3.5 text-indigo-600" />
                      坚果云免费 WebDAV 3 步配置教程（务必使用“应用密码”）
                    </span>
                    {guideExpanded ? (
                      <ChevronUp className="h-4 w-4 text-indigo-500" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-indigo-500" />
                    )}
                  </button>
                  {guideExpanded && (
                    <ol className="mt-2 space-y-1 pl-4 text-[11px] leading-relaxed text-indigo-900 list-decimal">
                      {JIANGUOYUN_GUIDE_STEPS.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  )}
                </div>
              )}

              {/* 连接参数表单 */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    WebDAV 服务器根地址
                  </label>
                  <input
                    type="url"
                    value={draft.webdavUrl}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, webdavUrl: e.target.value }))
                    }
                    placeholder="https://dav.jianguoyun.com/dav/"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    网盘同步目录
                  </label>
                  <input
                    type="text"
                    value={draft.webdavDir}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, webdavDir: e.target.value }))
                    }
                    placeholder="/GradPath"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    账号 / 邮箱
                  </label>
                  <input
                    type="text"
                    value={draft.webdavUsername}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        webdavUsername: e.target.value,
                      }))
                    }
                    placeholder={currentPreset.usernamePlaceholder}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    应用密码 / 授权密码（保存在独立的本机凭据库）
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={draft.webdavPassword}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          webdavPassword: e.target.value,
                        }))
                      }
                      placeholder={currentPreset.passwordPlaceholder}
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "隐藏密码" : "显示密码"}
                      className="absolute inset-y-0 right-2 flex items-center text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {renderRemoteAndActionFooter("webdav")}
            </div>
          )}

          {activeTab === "folder" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    启用本地云盘同步目录模式
                  </div>
                  <p className="text-[11px] text-slate-500">
                    适合已安装 OneDrive、iCloud Drive、坚果云同步盘或百度同步空间的电脑，零网络配置即可跨机同步
                  </p>
                </div>
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => handleToggleMode("folder")}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    draft.mode === "folder"
                      ? "bg-sky-600 text-white hover:bg-sky-700"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {draft.mode === "folder" ? "已启用（点击暂停）" : "启用目录同步"}
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    云盘同步文件夹路径（软件将在该目录下读写 gradpath-sync.json）
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={draft.folderPath}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, folderPath: e.target.value }))
                      }
                      placeholder="例如：/Users/xxx/Library/Mobile Documents/com~apple~CloudDocs/GradPath 或 D:\OneDrive\GradPath"
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => void handlePickSyncDirectory()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      选择云盘文件夹
                    </button>
                    {draft.folderPath.trim() && (
                      <button
                        type="button"
                        disabled={blocked}
                        onClick={() => void handleOpenSyncDirectory()}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        打开目录
                      </button>
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
                  提示：建议在 iCloud / OneDrive / 坚果云同步盘中新建一个名为{" "}
                  <code className="rounded bg-white px-1 py-0.5 font-mono text-slate-700">
                    GradPath
                  </code>{" "}
                  的空文件夹再选定；当你在另一台电脑打开相同云盘文件夹并点击「从目录拉取」即可接续复习。
                </div>
              </div>

              {renderRemoteAndActionFooter("folder")}
            </div>
          )}

          {activeTab === "json" && (
            <div className="space-y-4">
              {!recoveryOnly && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="text-sm font-bold text-slate-900">导出当前全量备份</div>
                  <p className="mt-1 text-xs text-slate-500">
                    备份排除 AI API Key、搜索 API Key 与 WebDAV 密码。导入或回滚会保留当前设备的凭据。
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => void runAction("download", "导出备份失败", onDownloadFile)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      下载 .json 备份文件
                    </button>
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          已复制完整 JSON
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-slate-500" />
                          复制 JSON 到剪贴板
                        </>
                      )}
                  </button>
                </div>
              </div>

              )}

              {/* 导入恢复 */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      从备份文件或文本恢复
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {recoveryOnly ? "请选择包含学习记录的完整工作台备份。" : "兼容普通备份 JSON、云同步生成的 gradpath-sync.json 以及旧版院校数据包，恢复前会自动保留一份本地回滚快照。"}
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                    <Upload className="h-3.5 w-3.5" />
                    选择 .json 文件
                    <input
                      type="file"
                      accept="application/json,.json"
                      disabled={blocked}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleFileChange(file);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>

                <textarea
                  rows={5}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="或者直接将 JSON 备份文本粘贴到这里..."
                  className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50/60 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />

                {jsonErrorMsg && (
                  <p className="mt-2 text-xs font-medium text-rose-600">
                    {jsonErrorMsg}
                  </p>
                )}

                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    disabled={blocked}
                    onClick={handleImportPaste}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    从粘贴文本恢复
                  </button>
                </div>
              </div>
            </div>
          )}
        </fieldset>

        {activeTab === "webdav" && renderFixedActionBar("webdav")}
        {activeTab === "folder" && renderFixedActionBar("folder")}
      </div>
    </div>
  );
}

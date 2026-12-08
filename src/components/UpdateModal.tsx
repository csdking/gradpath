import { useLayoutEffect,useState } from "react";
import { useUpdatePreferences } from "../hooks/useAppUpdaterLifecycle";
import {
AlertTriangle,
ArrowUpCircle,
CheckCircle2,
Download,
ExternalLink,
Loader2,
RefreshCw,
ShieldCheck,
Sparkles,
X,
} from "lucide-react";
import { openExternalUrl } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import {
formatBytes,
getUpdateMirrorPrefix,
GITHUB_RELEASES_URL,
setUpdateMirrorPrefix,
type AppUpdateCheckResult,
type AppUpdateDownloadProgress,
} from "../utils/appUpdater";

interface UpdateModalProps {
  embedded?: boolean;
  onBusyChange?: (busy: boolean) => void;
  currentVersion: string;
  checkResult: AppUpdateCheckResult | null;
  checking: boolean;
  installing: boolean;
  progress: AppUpdateDownloadProgress | null;
  installError: string | null;
  onInstall: () => void;
  onRecheck: (proxyUrl?: string) => Promise<void>;
  onIgnoreVersion: (version: string) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

function formatReleaseDate(dateStr?: string): string {
  if (!dateStr) return "";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return "日期无法识别";
  return parsed.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function UpdateModal({
  currentVersion,
  checkResult,
  checking,
  installing,
  progress,
  installError,
  onInstall,
  onRecheck,
  onIgnoreVersion,
  onNotify,
  onClose,
  embedded,
  onBusyChange,
}: UpdateModalProps) {
  const [proxyUrl, setProxyUrl] = useState("");
  const { autoCheck, mirror, editMirror, mirrorFeedback, toggleAutoCheck, saveMirror } =
    useUpdatePreferences(getUpdateMirrorPrefix, setUpdateMirrorPrefix, onNotify);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const layer = useModalEscape<HTMLDivElement>(() => {
    if (!installing) onClose();
  }, !embedded);

  useLayoutEffect(() => {
    onBusyChange?.(installing);
    return () => onBusyChange?.(false);
  }, [installing, onBusyChange]);
  const status = checkResult?.status;
  const hasUpdate = status === "available" && Boolean(checkResult?.latestVersion);

  return (
    <div
      className={embedded ? "contents" : "fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"}
      onClick={() => {
        if (!installing) onClose();
      }}
    >
      <div ref={layer} role={embedded ? undefined : "dialog"} aria-modal={embedded ? undefined : true}
        aria-label={embedded ? undefined : "软件更新与版本推送"}
        className={embedded ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden" : "flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <ArrowUpCircle className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">软件更新与版本推送</h2>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                  v{currentVersion}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                支持后台检测新版本、数字签名校验与一键重启覆盖安装
              </p>
            </div>
          </div>

          {!embedded && <button
            type="button"
            disabled={installing}
            onClick={onClose}
            aria-label="关闭更新窗口"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>}
        </div>

        {/* 主内容区 */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* 操作栏 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              {checkResult?.checkedAt
                ? `最近检查：${checkResult.checkedAt}`
                : "点击右侧按钮立即联网检索最新正式版本"}
            </span>
            <button
              type="button"
              disabled={checking || installing}
              onClick={() => void onRecheck(proxyUrl)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin text-indigo-600" : ""}`} />
              {checking ? "正在检查..." : "重新检查更新"}
            </button>
          </div>

          {/* 发现新版本 */}
          {hasUpdate && checkResult && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <span className="text-sm font-bold text-indigo-950">
                    发现新版本 v{checkResult.latestVersion}
                  </span>
                </div>
                {checkResult.releaseDate && (
                  <span className="text-[11px] text-indigo-700">
                    发布于 {formatReleaseDate(checkResult.releaseDate)}
                  </span>
                )}
              </div>

              <div className="mt-2 flex items-center gap-2 text-xs text-indigo-800">
                <span className="rounded bg-white px-2 py-0.5 font-mono">
                  v{checkResult.currentVersion}
                </span>
                <span>→</span>
                <span className="rounded bg-indigo-600 px-2 py-0.5 font-mono font-semibold text-white">
                  v{checkResult.latestVersion}
                </span>
              </div>

              {checkResult.releaseNotes && (
                <div className="mt-3 max-h-44 overflow-y-auto rounded-xl border border-indigo-200/70 bg-white p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
                  {checkResult.releaseNotes}
                </div>
              )}

              {/* 下载安装进度 */}
              {installing && progress && (
                <div className="mt-3 space-y-1.5 rounded-xl border border-indigo-200 bg-white p-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-indigo-900">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                      {progress.phase === "relaunching"
                        ? "覆盖完成，正在重启研路 GradPath..."
                        : progress.phase === "installing"
                          ? "下载完成，正在校验签名并覆盖安装..."
                          : "正在下载更新安装包..."}
                    </span>
                    <span className="font-mono">
                      {progress.percent !== null ? `${progress.percent}%` : "下载中"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${progress.percent ?? 35}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      已下载：{formatBytes(progress.downloadedBytes)}
                      {progress.totalBytes ? ` / ${formatBytes(progress.totalBytes)}` : ""}
                    </span>
                    <span>请勿关闭软件</span>
                  </div>
                </div>
              )}

              {installError && (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {installError}
                </div>
              )}

              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                {checkResult.isTauri && checkResult.rawUpdate ? (
                  <button
                    type="button"
                    disabled={checking || installing}
                    onClick={onInstall}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {installing ? "正在更新..." : "立即下载并重启更新"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      void openExternalUrl(checkResult.downloadUrl || GITHUB_RELEASES_URL)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    前往 GitHub 下载桌面更新包
                  </button>
                )}

                {checkResult.latestVersion && !installing && (
                  <button
                    type="button"
                    onClick={() => {
                      const ver = checkResult.latestVersion || "";
                      onIgnoreVersion(ver);
                      onClose();
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    忽略此版本
                  </button>
                )}

                {!installing && (
                  <button
                    type="button"
                    onClick={() =>
                      void openExternalUrl(checkResult.downloadUrl || GITHUB_RELEASES_URL)
                    }
                    className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    手动下载
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 已是最新版本 */}
          {status === "up-to-date" && checkResult && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-emerald-900">
                    当前已是最新版本（v{checkResult.currentVersion}）
                  </div>
                  <p className="text-emerald-800">
                    {checkResult.hintMessage ||
                      "当发布新版本正式 Release 后，桌面端会自动提醒并支持一键重启升级。"}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 检查失败 */}
          {status === "error" && checkResult && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="min-w-0 flex-1 space-y-2 text-xs">
                  <div className="font-bold text-amber-900">暂时无法获取在线更新信息</div>
                  <p className="break-words text-amber-800">{checkResult.errorMessage}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={checking}
                      onClick={() => void onRecheck(proxyUrl)}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                    >
                      重试检查
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExternalUrl(GITHUB_RELEASES_URL)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <ExternalLink className="h-3 w-3" />
                      打开 Releases 页面
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 尚未检查时的占位状态 */}
          {!checkResult && (
            <div className="flex items-center justify-center rounded-2xl border border-dashed border-slate-200 py-8 text-xs text-slate-500">
              {checking ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  正在联网检索 GitHub 最新正式版本...
                </span>
              ) : (
                "点击上方「重新检查更新」获取最新版本状态"
              )}
            </div>
          )}

          {/* 启动检查设置与可选代理 */}
          <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-800">
                  启动时自动静默检查更新
                </div>
                <div className="text-[11px] text-slate-500">
                  仅在桌面端启动 3 秒后静默比对版本号，绝不未经同意自动重启
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoCheck}
                onChange={(e) => toggleAutoCheck(e.target.checked)}
                className="h-4 w-4 rounded accent-indigo-600"
              />
            </label>

            {checkResult?.isTauri && (
              <div className="border-t border-slate-200/70 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-[11px] font-medium text-indigo-600 hover:underline"
                >
                  {showAdvanced ? "收起网络代理设置" : "连 GitHub 较慢？配置临时 HTTP 代理"}
                </button>
                {showAdvanced && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      value={proxyUrl}
                      onChange={(e) => setProxyUrl(e.target.value)}
                      placeholder="可选代理地址，如 http://127.0.0.1:7890"
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={checking}
                      onClick={() => void onRecheck(proxyUrl)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                    >
                      按代理检查
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 p-3">
            <label htmlFor="update-mirror" className="block text-xs font-semibold text-slate-700">更新镜像前缀</label>
            <input
              id="update-mirror"
              value={mirror}
              onChange={(event) => editMirror(event.target.value)}
              placeholder="留空使用官方源"
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
            <div className="flex items-center gap-3 text-xs">
              <button type="button" disabled={checking || installing} onClick={() => saveMirror(mirror)} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">保存镜像</button>
              <button type="button" disabled={checking || installing} onClick={() => saveMirror("")} className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">清空并恢复默认</button>
              <span role="status">{mirrorFeedback}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              覆盖更新经过 Ed25519 数字签名校验，仅替换软件程序本体，你的本地 SQLite
              院校、刷题、错题与日程数据将 100% 完整保留。
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

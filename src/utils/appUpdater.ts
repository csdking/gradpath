import type { DownloadEvent, Update } from "@tauri-apps/plugin-updater";
import { isTauriRuntime } from "../db/storage";

export const GITHUB_RELEASES_URL = "https://github.com/csdking/gradpath/releases";
export const GITHUB_LATEST_API_URL =
  "https://api.github.com/repos/csdking/gradpath/releases/latest";
export const GITHUB_LATEST_JSON_URL =
  "https://github.com/csdking/gradpath/releases/latest/download/latest.json";

const KEY_AUTO_CHECK = "gradpath_auto_check_update";
const KEY_IGNORED_VERSION = "gradpath_ignored_update_version";
const KEY_MIRROR_PREFIX = "gradpath_update_mirror_prefix";

export type AppUpdateStatus = "available" | "up-to-date" | "error";

export interface AppUpdateCheckResult {
  status: AppUpdateStatus;
  currentVersion: string;
  latestVersion?: string;
  releaseDate?: string;
  releaseNotes?: string;
  downloadUrl?: string;
  rawUpdate?: Update;
  errorMessage?: string;
  hintMessage?: string;
  checkedAt: string;
  isTauri: boolean;
}

export interface AppUpdateDownloadProgress {
  phase: "starting" | "downloading" | "installing" | "relaunching";
  downloadedBytes: number;
  totalBytes?: number;
  percent: number | null;
}

function parseSemverParts(raw: string): {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
} {
  const cleaned = raw.trim().replace(/^[vV]/, "");
  const [core, prerelease = ""] = cleaned.split("-", 2);
  const segs = core.split(".").map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return {
    major: segs[0] ?? 0,
    minor: segs[1] ?? 0,
    patch: segs[2] ?? 0,
    prerelease: prerelease.trim(),
  };
}

/** 比较两个语义化版本号：a > b 返回 1，a < b 返回 -1，相等返回 0 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  if (!pa.prerelease && !pb.prerelease) return 0;
  if (!pa.prerelease) return 1;
  if (!pb.prerelease) return -1;
  return pa.prerelease.localeCompare(pb.prerelease);
}

/** 判断候选版本是否严格高于当前版本 */
export function isNewerVersion(current: string, candidate: string): boolean {
  if (!candidate.trim()) return false;
  return compareSemver(candidate, current) > 0;
}

/** 格式化文件字节数为易读单位 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** 根据可选 GitHub 镜像加速前缀构造更新检查端点列表（保留官方源作为兜底） */
export function buildUpdaterEndpoints(mirrorPrefix?: string): string[] {
  const trimmed = (mirrorPrefix ?? "").trim();
  if (!trimmed) return [GITHUB_LATEST_JSON_URL];
  const normalizedPrefix = trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  const mirrored = `${normalizedPrefix}${GITHUB_LATEST_JSON_URL}`;
  return mirrored === GITHUB_LATEST_JSON_URL
    ? [GITHUB_LATEST_JSON_URL]
    : [mirrored, GITHUB_LATEST_JSON_URL];
}

function readLocalFlag(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalFlag(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 忽略存储限制
  }
}

export function getAutoCheckUpdate(): boolean {
  const val = readLocalFlag(KEY_AUTO_CHECK);
  return val === null ? true : val === "1";
}

export function setAutoCheckUpdate(enabled: boolean): void {
  writeLocalFlag(KEY_AUTO_CHECK, enabled ? "1" : "0");
}

export function getIgnoredUpdateVersion(): string {
  return readLocalFlag(KEY_IGNORED_VERSION) || "";
}

export function setIgnoredUpdateVersion(version: string): void {
  writeLocalFlag(KEY_IGNORED_VERSION, version.trim().replace(/^[vV]/, ""));
}

export function getUpdateMirrorPrefix(): string {
  return readLocalFlag(KEY_MIRROR_PREFIX) || "";
}

export function setUpdateMirrorPrefix(prefix: string): void {
  writeLocalFlag(KEY_MIRROR_PREFIX, prefix.trim());
}

export function getBuildAppVersion(): string {
  return typeof __APP_VERSION__ !== "undefined" && __APP_VERSION__ ? __APP_VERSION__ : "0.2.1";
}

export async function getCurrentAppVersion(): Promise<string> {
  const fallback = getBuildAppVersion();
  if (!isTauriRuntime()) return fallback;
  try {
    const { getVersion } = await import("@tauri-apps/api/app");
    const ver = await getVersion();
    return ver || fallback;
  } catch {
    return fallback;
  }
}

function normalizeCheckErrorMessage(rawErr: unknown): {
  isNoReleaseYet: boolean;
  message: string;
} {
  const text = rawErr instanceof Error ? rawErr.message : String(rawErr);
  const lower = text.toLowerCase();
  if (
    lower.includes("404") ||
    lower.includes("not found") ||
    lower.includes("could not fetch a valid release json")
  ) {
    return {
      isNoReleaseYet: true,
      message: "当前仓库尚未发布带签名清单（latest.json）的正式 Release，已视为最新状态。",
    };
  }
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return {
      isNoReleaseYet: false,
      message: "连接 GitHub 更新服务超时，请稍后重试或配置加速镜像 / 手动前往 Releases 下载。",
    };
  }
  return {
    isNoReleaseYet: false,
    message: `检查更新失败：${text}`,
  };
}

/** 检查是否存在新版本（桌面端使用 Tauri Updater，浏览器端降级查询 GitHub Releases API） */
export async function checkAppUpdate(options?: {
  timeoutMs?: number;
  proxyUrl?: string;
}): Promise<AppUpdateCheckResult> {
  const checkedAt = new Date().toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const currentVersion = await getCurrentAppVersion();
  const inTauri = isTauriRuntime();

  if (inTauri) {
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const update = await check({
        timeout: options?.timeoutMs ?? 15_000,
        proxy: options?.proxyUrl?.trim() || undefined,
      });

      if (update) {
        return {
          status: "available",
          currentVersion: update.currentVersion || currentVersion,
          latestVersion: update.version.replace(/^[vV]/, ""),
          releaseDate: update.date,
          releaseNotes: update.body?.trim() || "包含功能优化与问题修复，建议升级到最新版。",
          downloadUrl: GITHUB_RELEASES_URL,
          rawUpdate: update,
          checkedAt,
          isTauri: true,
        };
      }

      return {
        status: "up-to-date",
        currentVersion,
        checkedAt,
        isTauri: true,
      };
    } catch (err) {
      const normalized = normalizeCheckErrorMessage(err);
      if (normalized.isNoReleaseYet) {
        return {
          status: "up-to-date",
          currentVersion,
          hintMessage: normalized.message,
          checkedAt,
          isTauri: true,
        };
      }
      return {
        status: "error",
        currentVersion,
        errorMessage: normalized.message,
        checkedAt,
        isTauri: true,
      };
    }
  }

  // 浏览器预览模式：直接比对 GitHub Releases API
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(),
      options?.timeoutMs ?? 10_000,
    );
    const resp = await fetch(GITHUB_LATEST_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timer));

    if (resp.status === 404) {
      return {
        status: "up-to-date",
        currentVersion,
        hintMessage: "GitHub 仓库尚无正式发布的 Release，当前本地即为最新构建。",
        checkedAt,
        isTauri: false,
      };
    }
    if (!resp.ok) {
      return {
        status: "error",
        currentVersion,
        errorMessage: `GitHub Releases 接口返回 HTTP ${resp.status}`,
        checkedAt,
        isTauri: false,
      };
    }

    const data = (await resp.json()) as {
      tag_name?: string;
      published_at?: string;
      body?: string;
      html_url?: string;
    };
    const latestVersion = (data.tag_name || "").replace(/^[vV]/, "");
    if (latestVersion && isNewerVersion(currentVersion, latestVersion)) {
      return {
        status: "available",
        currentVersion,
        latestVersion,
        releaseDate: data.published_at,
        releaseNotes: data.body?.trim() || "检测到新版本发布，请下载桌面端安装包升级。",
        downloadUrl: data.html_url || GITHUB_RELEASES_URL,
        checkedAt,
        isTauri: false,
      };
    }

    return {
      status: "up-to-date",
      currentVersion,
      checkedAt,
      isTauri: false,
    };
  } catch (err) {
    const isAbort =
      (err instanceof Error && err.name === "AbortError") ||
      String(err).toLowerCase().includes("abort");
    const msg = isAbort
      ? "请求 GitHub Releases 超时，请稍后重试或检查网络代理设置。"
      : `获取版本信息失败：${err instanceof Error ? err.message : String(err)}`;
    return {
      status: "error",
      currentVersion,
      errorMessage: msg,
      checkedAt,
      isTauri: false,
    };
  }
}

/** 下载校验更新包，安装覆盖并立即重启桌面端应用 */
export async function downloadAndInstallAppUpdate(
  rawUpdate: Update,
  onProgress: (progress: AppUpdateDownloadProgress) => void,
): Promise<void> {
  let totalBytes: number | undefined;
  let downloadedBytes = 0;

  onProgress({
    phase: "starting",
    downloadedBytes: 0,
    totalBytes: undefined,
    percent: 0,
  });

  await rawUpdate.downloadAndInstall((event: DownloadEvent) => {
    if (event.event === "Started") {
      totalBytes = event.data.contentLength;
      downloadedBytes = 0;
      onProgress({
        phase: "downloading",
        downloadedBytes: 0,
        totalBytes,
        percent: totalBytes ? 0 : null,
      });
    } else if (event.event === "Progress") {
      downloadedBytes += event.data.chunkLength;
      const percent =
        totalBytes && totalBytes > 0
          ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
          : null;
      onProgress({
        phase: "downloading",
        downloadedBytes,
        totalBytes,
        percent,
      });
    } else if (event.event === "Finished") {
      onProgress({
        phase: "installing",
        downloadedBytes: totalBytes ?? downloadedBytes,
        totalBytes,
        percent: 100,
      });
    }
  });

  onProgress({
    phase: "relaunching",
    downloadedBytes: totalBytes ?? downloadedBytes,
    totalBytes,
    percent: 100,
  });

  const { relaunch } = await import("@tauri-apps/plugin-process");
  await relaunch();
}

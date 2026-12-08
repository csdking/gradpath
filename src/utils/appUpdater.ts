import type { DownloadEvent, Update } from "@tauri-apps/plugin-updater";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentAppVersion } from "./appUpdateSettings";
import { isTauriRuntime, parseHttpJson, requestHttpText } from "./runtimeHttp";
import { errorMessage, redactCredentialText } from "./errorMessage";

export const GITHUB_RELEASES_URL = "https://github.com/csdking/gradpath/releases";
export const GITHUB_LATEST_API_URL =
  "https://api.github.com/repos/csdking/gradpath/releases/latest";
const GITHUB_LATEST_JSON_URL =
  "https://github.com/csdking/gradpath/releases/latest/download/latest.json";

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
  const [withoutBuild] = cleaned.split("+", 1);
  const hyphen = withoutBuild.indexOf("-");
  const core = hyphen < 0 ? withoutBuild : withoutBuild.slice(0, hyphen);
  const prerelease = hyphen < 0 ? "" : withoutBuild.slice(hyphen + 1);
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
  const left = pa.prerelease.split(".");
  const right = pb.prerelease.split(".");
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const a = left[index];
    const b = right[index];
    if (a === b) continue;
    const numericA = /^\d+$/.test(a);
    const numericB = /^\d+$/.test(b);
    if (numericA && numericB) {
      if (BigInt(a) !== BigInt(b)) return BigInt(a) > BigInt(b) ? 1 : -1;
      continue;
    }
    if (numericA !== numericB) return numericA ? -1 : 1;
    return a > b ? 1 : -1;
  }
  return Math.sign(left.length - right.length);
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
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("镜像前缀须为无账号、查询参数或片段的 HTTPS 地址");
  }
  const normalizedPrefix = `${parsed.href.replace(/\/+$/, "")}/`;
  const mirrored = `${normalizedPrefix}${GITHUB_LATEST_JSON_URL}`;
  return mirrored === GITHUB_LATEST_JSON_URL
    ? [GITHUB_LATEST_JSON_URL]
    : [mirrored, GITHUB_LATEST_JSON_URL];
}

function readMirrorPrefix(): string {
  try {
    return typeof window === "undefined" ? "" : window.localStorage.getItem(KEY_MIRROR_PREFIX) ?? "";
  } catch {
    return "";
  }
}

export function getUpdateMirrorPrefix(): string {
  return readMirrorPrefix();
}

export function setUpdateMirrorPrefix(prefix: string): void {
  buildUpdaterEndpoints(prefix);
  if (typeof window === "undefined") return;
  try {
    if (prefix.trim()) window.localStorage.setItem(KEY_MIRROR_PREFIX, prefix.trim());
    else window.localStorage.removeItem(KEY_MIRROR_PREFIX);
  } catch {
    throw new Error("无法保存更新镜像设置");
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
    message: errorMessage("检查更新失败", text),
  };
}

function isReleaseVersion(version: unknown): version is string {
  if (typeof version !== "string") return false;
  const parts = /^[vV]?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(version);
  return Boolean(parts && !parts[1]?.split(".").some((part) => /^0\d+$/.test(part)));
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

  let endpoints: string[];
  try {
    endpoints = buildUpdaterEndpoints(getUpdateMirrorPrefix());
  } catch {
    endpoints = buildUpdaterEndpoints();
  }
  if (inTauri) {
    try {
      const { Update: NativeUpdate } = await import("@tauri-apps/plugin-updater");
      type Metadata = ConstructorParameters<typeof NativeUpdate>[0];
      const metadata = await invoke<Metadata | null>("check_app_update", {
        endpoints,
        timeout: options?.timeoutMs ?? 15_000,
        proxy: options?.proxyUrl?.trim() || null,
      });
      const update = metadata ? new NativeUpdate(metadata) : null;

      if (update) {
        return {
          status: "available",
          currentVersion: update.currentVersion || currentVersion,
          latestVersion: update.version.replace(/^[vV]/, ""),
          releaseDate: update.date,
          releaseNotes: redactCredentialText(update.body?.trim() || "") || "包含功能优化与问题修复，建议升级到最新版。",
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
    if (endpoints.length > 1) {
      try {
        const mirror = await requestHttpText(endpoints[0], { timeoutMs: options?.timeoutMs ?? 10_000 });
        if (mirror.status === 204) {
          return { status: "up-to-date", currentVersion, checkedAt, isTauri: false };
        }
        if (mirror.ok) {
          const manifest = parseHttpJson<{ version?: string; pub_date?: string; notes?: string } | null>(mirror.body);
          const version = manifest?.version;
          if (manifest && isReleaseVersion(version)) {
            if (!isNewerVersion(currentVersion, version)) {
              return { status: "up-to-date", currentVersion, checkedAt, isTauri: false };
            }
            return {
              status: "available", currentVersion, latestVersion: version.replace(/^[vV]/, ""),
              releaseDate: typeof manifest.pub_date === "string" ? manifest.pub_date : undefined,
              releaseNotes: typeof manifest.notes === "string" ? redactCredentialText(manifest.notes) : undefined,
              downloadUrl: GITHUB_RELEASES_URL, checkedAt, isTauri: false,
            };
          }
        }
      } catch {
        // Official release metadata remains available if the mirror fails.
      }
    }
    const resp = await requestHttpText(GITHUB_LATEST_API_URL, {
      headers: { Accept: "application/vnd.github+json" }, timeoutMs: options?.timeoutMs ?? 10_000,
    });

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

    const data = parseHttpJson<{
      tag_name?: string; published_at?: string; body?: string; html_url?: string;
    }>(resp.body);
    const latestVersion = (data.tag_name || "").replace(/^[vV]/, "");
    if (latestVersion && isNewerVersion(currentVersion, latestVersion)) {
      return {
        status: "available",
        currentVersion,
        latestVersion,
        releaseDate: data.published_at,
        releaseNotes: redactCredentialText(data.body?.trim() || "") || "检测到新版本发布，请下载桌面端安装包升级。",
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
    const isAbort = err instanceof Error && (err.name === "AbortError" || err.message.includes("超时"));
    const msg = isAbort
      ? "请求 GitHub Releases 超时，请稍后重试或检查网络代理设置。"
      : errorMessage("获取版本信息失败", err);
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

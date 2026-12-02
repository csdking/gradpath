import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../db/storage";
import { createDefaultSyncConfig } from "../db/studySeed";
import type {
  StudyState,
  SyncConfig,
  SyncEnvelope,
  SyncSummaryCounts,
  WebDavProviderId,
  WorkspaceData,
} from "../types/study";
import type { University } from "../types/university";

export const SYNC_FILE_NAME = "gradpath-sync.json";
const ROLLBACK_STORAGE_KEY = "gradpath_v1_sync_rollback";

export interface WebDavProviderPreset {
  id: WebDavProviderId;
  label: string;
  badge: string;
  defaultUrl: string;
  defaultDir: string;
  usernamePlaceholder: string;
  passwordPlaceholder: string;
  hint: string;
}

export const WEBDAV_PROVIDER_PRESETS: WebDavProviderPreset[] = [
  {
    id: "jianguoyun",
    label: "坚果云",
    badge: "国内推荐 · 免费不限速",
    defaultUrl: "https://dav.jianguoyun.com/dav/",
    defaultDir: "/GradPath",
    usernamePlaceholder: "你的坚果云注册邮箱（如 name@qq.com）",
    passwordPlaceholder: "在网页端安全选项生成的第三方应用密码（非登录密码）",
    hint: "官方原生支持标准 WebDAV，免费版每月 1GB 上传 + 3GB 下载，适合日常跨设备同步研路数据包。",
  },
  {
    id: "alist",
    label: "AList / 网盘挂载",
    badge: "兼容阿里云/百度/夸克",
    defaultUrl: "http://127.0.0.1:5244/dav/",
    defaultDir: "/GradPath",
    usernamePlaceholder: "AList 用户名（如 admin）",
    passwordPlaceholder: "AList 密码",
    hint: "适合已在本地或服务器部署 AList 的用户，可挂载阿里云盘、百度网盘、夸克或 OneDrive。",
  },
  {
    id: "nas",
    label: "私有 NAS",
    badge: "群晖 / 飞牛 / Nextcloud",
    defaultUrl: "https://your-nas-domain:5006/",
    defaultDir: "/GradPath",
    usernamePlaceholder: "NAS 账号",
    passwordPlaceholder: "NAS 密码或应用专用密码",
    hint: "群晖 WebDAV 默认 HTTPS 端口 5006；Nextcloud 地址通常为 https://域名/remote.php/dav/files/用户名/。",
  },
  {
    id: "koofr",
    label: "Koofr",
    badge: "海外免费 10GB",
    defaultUrl: "https://app.koofr.net/dav/Koofr/",
    defaultDir: "/GradPath",
    usernamePlaceholder: "Koofr 注册邮箱",
    passwordPlaceholder: "Koofr App Password",
    hint: "海外免费 10GB 原生 WebDAV 网盘，需在 Account -> Password 生成专用 App Password。",
  },
  {
    id: "custom",
    label: "自定义 WebDAV",
    badge: "标准 RFC 4918",
    defaultUrl: "",
    defaultDir: "/GradPath",
    usernamePlaceholder: "WebDAV 用户名（可留空）",
    passwordPlaceholder: "WebDAV 密码 / Token",
    hint: "填写任意支持 HTTP Basic Auth 与 PROPFIND/MKCOL/GET/PUT 的标准 WebDAV 根地址。",
  },
];

export const JIANGUOYUN_GUIDE_STEPS: string[] = [
  "登录坚果云网页版（jianguoyun.com），点击右上角头像进入「账户信息」→「安全选项」。",
  "找到「第三方应用管理」，点击「添加应用密码」，名称填 GradPath（研路），系统会生成一串随机应用密码。",
  "下方服务器地址保持 https://dav.jianguoyun.com/dav/，账号填坚果云登录邮箱，密码粘贴刚生成的应用密码即可。",
];

interface WebDavInvokeResponse {
  ok: boolean;
  status: number;
  body: string;
  etag: string;
  lastModified: string;
  contentLength: number;
}

interface SyncFolderReadResponse {
  exists: boolean;
  content: string;
  modifiedMs: number;
  sizeBytes: number;
  filePath: string;
}

interface SyncFolderWriteResponse {
  ok: boolean;
  filePath: string;
  modifiedMs: number;
  sizeBytes: number;
}

export interface RemoteSyncMeta {
  exists: boolean;
  revision: string;
  exportedAt: string;
  deviceName: string;
  sizeBytes: number;
  lastModifiedText?: string;
  counts?: SyncSummaryCounts;
}

export interface SyncActionResult {
  ok: boolean;
  conflict?: boolean;
  remote?: RemoteSyncMeta;
  revision?: string;
  syncedAt?: string;
  message: string;
}

export interface PullSyncResult {
  ok: boolean;
  message: string;
  envelope?: SyncEnvelope | null;
  workspace?: WorkspaceData;
  remote?: RemoteSyncMeta;
}

export interface RollbackSnapshot {
  savedAt: string;
  reason: string;
  workspace: WorkspaceData;
}

export function getWebDavPreset(id: WebDavProviderId): WebDavProviderPreset {
  return (
    WEBDAV_PROVIDER_PRESETS.find((item) => item.id === id) ??
    WEBDAV_PROVIDER_PRESETS[0]
  );
}

export function normalizeWebDavDir(rawDir: string): string {
  const cleaned = rawDir
    .trim()
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== "." && seg !== "..");
  return cleaned.length > 0 ? `/${cleaned.join("/")}` : "";
}

export function buildWebDavTargetUrls(
  rawBaseUrl: string,
  rawDir: string,
): {
  rootUrl: string;
  dirUrls: string[];
  targetDirUrl: string;
  fileUrl: string;
} {
  const trimmed = rawBaseUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error("WebDAV 服务器地址必须以 http:// 或 https:// 开头");
  }
  const rootUrl = trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  const normalizedDir = normalizeWebDavDir(rawDir);
  const segments = normalizedDir ? normalizedDir.slice(1).split("/") : [];

  const dirUrls: string[] = [];
  let cursor = rootUrl;
  for (const seg of segments) {
    cursor = `${cursor}${encodeURIComponent(seg)}/`;
    dirUrls.push(cursor);
  }
  const targetDirUrl = dirUrls.length > 0 ? dirUrls[dirUrls.length - 1] : rootUrl;
  const fileUrl = `${targetDirUrl}${SYNC_FILE_NAME}`;
  return { rootUrl, dirUrls, targetDirUrl, fileUrl };
}

export function summarizeWorkspaceCounts(
  universities: University[],
  studyState: StudyState,
): SyncSummaryCounts {
  return {
    universities: universities.length,
    subjects: studyState.subjects.length,
    materials: studyState.materials.length,
    questionBanks: studyState.questionBanks.length,
    mistakes: studyState.mistakes.length,
    tasks: studyState.tasks.length,
  };
}

export function sanitizeWorkspaceForSync(
  universities: University[],
  studyState: StudyState,
): WorkspaceData {
  return {
    version: 1,
    universities,
    ...studyState,
    aiConfig: {
      ...studyState.aiConfig,
      apiKey: "",
    },
    searchConfig: {
      ...studyState.searchConfig,
      apiKey: "",
    },
    syncConfig: createDefaultSyncConfig(),
  };
}

function quickHash36(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 6);
}

export function buildSyncEnvelope(
  universities: University[],
  studyState: StudyState,
  deviceName: string,
): SyncEnvelope {
  const workspace = sanitizeWorkspaceForSync(universities, studyState);
  const exportedAt = new Date().toISOString();
  const counts = summarizeWorkspaceCounts(universities, studyState);
  const digest = quickHash36(JSON.stringify(workspace));
  const revision = `rev-${Date.now().toString(36)}-${digest}`;

  return {
    format: "gradpath-sync-v1",
    syncMeta: {
      revision,
      exportedAt,
      deviceName: deviceName.trim() || "研路桌面端",
      counts,
    },
    workspace,
  };
}

export function parseSyncPayload(rawText: string): {
  envelope: SyncEnvelope | null;
  workspace: WorkspaceData;
  counts: SyncSummaryCounts;
} | null {
  try {
    const parsed = JSON.parse(rawText) as
      | Partial<SyncEnvelope>
      | Partial<WorkspaceData>;
    if (
      parsed &&
      "format" in parsed &&
      parsed.format === "gradpath-sync-v1" &&
      parsed.workspace &&
      Array.isArray(parsed.workspace.universities)
    ) {
      const ws = parsed.workspace as WorkspaceData;
      const counts =
        parsed.syncMeta?.counts ??
        summarizeWorkspaceCounts(ws.universities, ws);
      const envelope: SyncEnvelope = {
        format: "gradpath-sync-v1",
        syncMeta: {
          revision:
            parsed.syncMeta?.revision || `legacy-${quickHash36(rawText)}`,
          exportedAt: parsed.syncMeta?.exportedAt || "",
          deviceName: parsed.syncMeta?.deviceName || "未知设备",
          counts,
        },
        workspace: ws,
      };
      return { envelope, workspace: ws, counts };
    }

    if (
      parsed &&
      "universities" in parsed &&
      Array.isArray(parsed.universities)
    ) {
      const ws = parsed as WorkspaceData;
      const counts = summarizeWorkspaceCounts(ws.universities, ws);
      return { envelope: null, workspace: ws, counts };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveRollbackSnapshot(
  universities: University[],
  studyState: StudyState,
  reason: string,
): boolean {
  try {
    const snapshot: RollbackSnapshot = {
      savedAt: new Date().toISOString(),
      reason,
      workspace: sanitizeWorkspaceForSync(universities, studyState),
    };
    localStorage.setItem(ROLLBACK_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadRollbackSnapshot(): RollbackSnapshot | null {
  try {
    const raw = localStorage.getItem(ROLLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RollbackSnapshot>;
    if (
      parsed &&
      parsed.workspace &&
      Array.isArray(parsed.workspace.universities)
    ) {
      return {
        savedAt: parsed.savedAt || "",
        reason: parsed.reason || "云端拉取前自动备份",
        workspace: parsed.workspace,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRollbackSnapshot(): void {
  try {
    localStorage.removeItem(ROLLBACK_STORAGE_KEY);
  } catch {
    // 忽略本地存储异常
  }
}

function describeWebDavHttpError(status: number, actionLabel: string): string {
  if (status === 401 || status === 403) {
    return `${actionLabel}失败（HTTP ${status}）：账号或应用密码校验未通过。如使用坚果云，请在网页版安全选项生成“第三方应用密码”，不要填登录密码。`;
  }
  if (status === 404) {
    return `${actionLabel}失败（HTTP 404）：WebDAV 服务器地址或目录路径不存在，请检查基础地址格式。`;
  }
  if (status === 405) {
    return `${actionLabel}被服务端拒绝（HTTP 405）：请检查 WebDAV 地址是否指向根路径而非文件。`;
  }
  if (status === 503 || status === 429) {
    return `${actionLabel}触发网盘频控（HTTP ${status}）：请求过于频繁，请稍等 1 分钟后再试。`;
  }
  return `${actionLabel}失败（HTTP ${status}），请检查网络或 WebDAV 服务端状态。`;
}

async function callWebDav(params: {
  method: "OPTIONS" | "PROPFIND" | "MKCOL" | "HEAD" | "GET" | "PUT";
  url: string;
  config: SyncConfig;
  headers?: Record<string, string>;
  body?: string;
}): Promise<WebDavInvokeResponse> {
  return invoke<WebDavInvokeResponse>("webdav_request", {
    req: {
      method: params.method,
      url: params.url,
      username: params.config.webdavUsername.trim() || undefined,
      password: params.config.webdavPassword || undefined,
      headers: params.headers ?? {},
      body: params.body,
      timeoutMs: 22_000,
    },
  });
}

async function ensureWebDavDirectories(
  config: SyncConfig,
  dirUrls: string[],
): Promise<void> {
  for (const dirUrl of dirUrls) {
    const resp = await callWebDav({
      method: "MKCOL",
      url: dirUrl,
      config,
    });
    const okStatuses = [200, 201, 204, 301, 302, 405, 409];
    if (!okStatuses.includes(resp.status)) {
      throw new Error(describeWebDavHttpError(resp.status, "创建云端同步目录"));
    }
  }
}

function buildRemoteMetaFromText(
  rawText: string,
  sizeBytes: number,
  lastModifiedText?: string,
): RemoteSyncMeta {
  const parsed = parseSyncPayload(rawText);
  if (!parsed) {
    return {
      exists: true,
      revision: `unknown-${quickHash36(rawText)}`,
      exportedAt: "",
      deviceName: "格式无法识别的云端文件",
      sizeBytes,
      lastModifiedText,
    };
  }
  return {
    exists: true,
    revision:
      parsed.envelope?.syncMeta.revision || `legacy-${quickHash36(rawText)}`,
    exportedAt: parsed.envelope?.syncMeta.exportedAt || "",
    deviceName: parsed.envelope?.syncMeta.deviceName || "兼容备份文件",
    sizeBytes,
    lastModifiedText,
    counts: parsed.counts,
  };
}

function requireTauriSyncGuard(): SyncActionResult | null {
  if (!isTauriRuntime()) {
    return {
      ok: false,
      message:
        "当前处于浏览器预览模式，原生 WebDAV 请求与云盘目录读写需在 macOS / Windows 桌面客户端内运行；您仍可正常保存配置或使用「手动备份 (JSON)」。",
    };
  }
  return null;
}

export async function inspectRemoteSync(
  config: SyncConfig,
): Promise<{ ok: boolean; remote?: RemoteSyncMeta; rawText?: string; message: string }> {
  const guard = requireTauriSyncGuard();
  if (guard) return guard;

  if (config.mode === "folder") {
    try {
      const res = await invoke<SyncFolderReadResponse>("read_sync_folder", {
        folderPath: config.folderPath,
        fileName: SYNC_FILE_NAME,
      });
      if (!res.exists) {
        return {
          ok: true,
          remote: {
            exists: false,
            revision: "",
            exportedAt: "",
            deviceName: "",
            sizeBytes: 0,
          },
          message: "同步文件夹已就绪，目录内尚无云端备份文件（可直接推送生成）。",
        };
      }
      const modifiedText =
        res.modifiedMs > 0
          ? new Date(res.modifiedMs).toLocaleString("zh-CN")
          : "";
      const remote = buildRemoteMetaFromText(
        res.content,
        res.sizeBytes,
        modifiedText,
      );
      return {
        ok: true,
        remote,
        rawText: res.content,
        message: "已读取云盘目录中的同步快照",
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : "读取云盘同步文件夹失败",
      };
    }
  }

  if (config.mode === "webdav") {
    try {
      const { fileUrl } = buildWebDavTargetUrls(
        config.webdavUrl,
        config.webdavDir,
      );
      const resp = await callWebDav({
        method: "GET",
        url: fileUrl,
        config,
      });
      if (resp.status === 404) {
        return {
          ok: true,
          remote: {
            exists: false,
            revision: "",
            exportedAt: "",
            deviceName: "",
            sizeBytes: 0,
          },
          message: "云端目录尚未生成同步文件，可直接推送建立首次备份。",
        };
      }
      if (!resp.ok) {
        return {
          ok: false,
          message: describeWebDavHttpError(resp.status, "检测云端备份"),
        };
      }
      const remote = buildRemoteMetaFromText(
        resp.body,
        resp.contentLength || resp.body.length,
        resp.lastModified || undefined,
      );
      return {
        ok: true,
        remote,
        rawText: resp.body,
        message: "已获取云端同步快照",
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : "检测 WebDAV 云端状态失败",
      };
    }
  }

  return { ok: false, message: "当前尚未启用同步模式" };
}

export async function testSyncConnection(
  config: SyncConfig,
): Promise<SyncActionResult> {
  const guard = requireTauriSyncGuard();
  if (guard) return guard;

  if (config.mode === "folder") {
    const inspected = await inspectRemoteSync({ ...config, mode: "folder" });
    return {
      ok: inspected.ok,
      remote: inspected.remote,
      message: inspected.ok
        ? inspected.remote?.exists
          ? `目录验证通过！已检测到云盘中的同步快照（来自「${inspected.remote.deviceName}」）。`
          : "目录验证通过！同步文件夹可正常读写。"
        : inspected.message,
    };
  }

  try {
    const { rootUrl, dirUrls } = buildWebDavTargetUrls(
      config.webdavUrl,
      config.webdavDir,
    );
    const probe = await callWebDav({
      method: "PROPFIND",
      url: rootUrl,
      config,
      headers: { Depth: "0" },
    });
    if (!(probe.ok || probe.status === 207)) {
      return {
        ok: false,
        message: describeWebDavHttpError(probe.status, "连接 WebDAV 服务器"),
      };
    }
    await ensureWebDavDirectories(config, dirUrls);
    const inspected = await inspectRemoteSync({ ...config, mode: "webdav" });
    if (!inspected.ok) {
      return { ok: false, message: inspected.message };
    }
    return {
      ok: true,
      remote: inspected.remote,
      message: inspected.remote?.exists
        ? `WebDAV 连接成功，同步目录已就绪！检测到云端备份（设备：${inspected.remote.deviceName}）。`
        : "WebDAV 连接成功，已自动就绪同步目录（云端暂无备份，可点击“推送到云端”）。",
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "测试 WebDAV 连接失败",
    };
  }
}

export async function pushWorkspaceToSync(
  config: SyncConfig,
  universities: University[],
  studyState: StudyState,
  options?: { force?: boolean },
): Promise<SyncActionResult> {
  const guard = requireTauriSyncGuard();
  if (guard) return guard;

  if (config.mode === "off") {
    return { ok: false, message: "请先在配置中启用 WebDAV 或本地云盘目录同步" };
  }

  const inspected = await inspectRemoteSync(config);
  if (!inspected.ok) {
    return { ok: false, message: inspected.message };
  }

  const remote = inspected.remote;
  if (
    !options?.force &&
    remote?.exists &&
    (!config.lastSyncedRev || remote.revision !== config.lastSyncedRev)
  ) {
    return {
      ok: false,
      conflict: true,
      remote,
      message: `检测到云端存在其他版本备份（设备：${remote.deviceName}，时间：${
        remote.exportedAt
          ? new Date(remote.exportedAt).toLocaleString("zh-CN")
          : remote.lastModifiedText || "未知"
      }），为防误覆盖已暂停上传，请选择“先拉取云端”或“强制覆盖云端”。`,
    };
  }

  const envelope = buildSyncEnvelope(universities, studyState, config.deviceName);
  const payloadText = JSON.stringify(envelope, null, 2);

  if (config.mode === "folder") {
    try {
      await invoke<SyncFolderWriteResponse>("write_sync_folder", {
        folderPath: config.folderPath,
        fileName: SYNC_FILE_NAME,
        content: payloadText,
      });
      return {
        ok: true,
        revision: envelope.syncMeta.revision,
        syncedAt: envelope.syncMeta.exportedAt,
        remote: {
          exists: true,
          revision: envelope.syncMeta.revision,
          exportedAt: envelope.syncMeta.exportedAt,
          deviceName: envelope.syncMeta.deviceName,
          sizeBytes: payloadText.length,
          counts: envelope.syncMeta.counts,
        },
        message: "已将脱敏学习档案写入云盘同步文件夹",
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : "写入云盘目录失败",
      };
    }
  }

  try {
    const { dirUrls, fileUrl } = buildWebDavTargetUrls(
      config.webdavUrl,
      config.webdavDir,
    );
    await ensureWebDavDirectories(config, dirUrls);
    const putResp = await callWebDav({
      method: "PUT",
      url: fileUrl,
      config,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: payloadText,
    });
    if (!putResp.ok) {
      return {
        ok: false,
        message: describeWebDavHttpError(putResp.status, "推送至 WebDAV"),
      };
    }
    return {
      ok: true,
      revision: envelope.syncMeta.revision,
      syncedAt: envelope.syncMeta.exportedAt,
      remote: {
        exists: true,
        revision: envelope.syncMeta.revision,
        exportedAt: envelope.syncMeta.exportedAt,
        deviceName: envelope.syncMeta.deviceName,
        sizeBytes: payloadText.length,
        counts: envelope.syncMeta.counts,
      },
      message: "已成功推送学习档案至 WebDAV 云端（已自动脱敏密钥）",
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "推送到 WebDAV 失败",
    };
  }
}

export async function pullWorkspaceFromSync(
  config: SyncConfig,
): Promise<PullSyncResult> {
  const guard = requireTauriSyncGuard();
  if (guard) return guard;

  if (config.mode === "off") {
    return { ok: false, message: "请先在配置中启用 WebDAV 或本地云盘目录同步" };
  }

  const inspected = await inspectRemoteSync(config);
  if (!inspected.ok) {
    return { ok: false, message: inspected.message };
  }
  if (!inspected.remote?.exists || !inspected.rawText) {
    return {
      ok: false,
      remote: inspected.remote,
      message: "云端目录暂无可拉取的同步文件，请先在一台设备上点击推送。",
    };
  }

  const parsed = parseSyncPayload(inspected.rawText);
  if (!parsed) {
    return {
      ok: false,
      remote: inspected.remote,
      message: "云端同步文件 JSON 解析失败，可能损坏或格式不兼容。",
    };
  }

  return {
    ok: true,
    envelope: parsed.envelope,
    workspace: parsed.workspace,
    remote: inspected.remote,
    message: `已拉取云端快照（设备：${inspected.remote.deviceName}）`,
  };
}

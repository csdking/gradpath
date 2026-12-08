import { createSerialQueue } from "../db/writeQueue";
import { sha256 } from "./mediaStore";
import { clearLegacyRollback, lockRollback, readLegacyRollback, readRollbackStorage, writeRollbackStorage } from "./rollbackStorage";
import { makeWorkspaceMediaPortable, restoreWorkspaceMedia } from "./workspaceMedia";
import { isRecord, textValue, validateBackupUniversities, validateBackupWorkspace } from "./backupSchema";
import { getCredentials, hasLegacyCredentialFields, restoreLocalCredentials, stripCredentials } from "./credentialStore";
import { errorMessage, redactCredentialText } from "./errorMessage";
import { invoke } from "@tauri-apps/api/core";
import { hydrateUniversityLogos, isTauriRuntime, normalizeStudyState } from "../db/storage";
import { reconcileActiveGoal } from "./goalLifecycle";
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
export const SYNC_META_NAME = "gradpath-sync-meta.json";
const MAX_META_BYTES = 1023;
const MAX_SYNC_BYTES = 100 * 1024 * 1024;
const pushQueue = createSerialQueue();


export function prepareRestoredWorkspace(workspace: WorkspaceData, current: StudyState, options?: {
  syncConfig?: SyncConfig;
  syncedAt?: string;
  revision?: string;
}): WorkspaceData {
  const study = restoreLocalCredentials(normalizeStudyState(workspace), current);
  const universities = hydrateUniversityLogos(workspace.universities);
  const syncConfig = options?.syncConfig ?? {
    ...current.syncConfig,
    lastSyncedAt: options?.syncedAt || current.syncConfig.lastSyncedAt,
    lastSyncedRev: options?.revision || current.syncConfig.lastSyncedRev,
  };
  return { ...reconcileActiveGoal({ ...study, syncConfig }, universities), universities, version: workspace.version };
}

export function getPulledSyncConfig(effective: SyncConfig, revision: string | undefined, syncedAt: string): SyncConfig {
  return {
    ...effective,
    lastSyncedAt: syncedAt,
    lastSyncedRev: revision || effective.lastSyncedRev,
    lastSyncedDirection: "pull",
  };
}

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
  validator: string;
}

interface SyncFolderWriteResponse {
  ok: boolean;
  validator: string;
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
  validator?: string;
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

export function isSyncConfigValid(config: SyncConfig): boolean {
  if (config.mode === "folder") return config.folderPath.trim().length > 0;
  if (config.mode !== "webdav") return false;
  const address = config.webdavUrl.trim();
  if (!/^https?:\/\//i.test(address)) return false;
  try {
    return Boolean(new URL(address).hostname);
  } catch {
    return false;
  }
}

export function summarizeWorkspaceCounts(
  universities: University[],
  studyState: StudyState,
): SyncSummaryCounts {
  return {
    universities: universities.length,
    subjects: studyState.subjects?.length ?? 0,
    materials: studyState.materials?.length ?? 0,
    questionBanks: studyState.questionBanks?.length ?? 0,
    mistakes: studyState.mistakes?.length ?? 0,
    tasks: studyState.tasks?.length ?? 0,
  };
}

export function sanitizeWorkspaceForSync(
  universities: University[],
  studyState: StudyState,
): WorkspaceData {
  return {
    ...stripCredentials({ ...studyState, syncConfig: createDefaultSyncConfig() }),
    version: 1,
    universities,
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
  const nonce = globalThis.crypto?.getRandomValues(new Uint32Array(1))[0]?.toString(36);
  const revision = `rev-${Date.now().toString(36)}-${digest}${nonce ? `-${nonce}` : ""}`;

  return {
    format: "gradpath-sync-v1",
    syncMeta: {
      revision,
      exportedAt,
      deviceName: redactCredentialText(deviceName.trim(), Object.values(getCredentials(studyState))) || "研路桌面端",
      counts,
    },
    workspace,
  };
}

function readJson(rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

type ParsedSync = {
  envelope: SyncEnvelope | null;
  workspace: WorkspaceData;
  counts: SyncSummaryCounts;
  revision: string;
};

function legacyRevision(workspace: Record<string, unknown>): string {
  return `legacy-${quickHash36(JSON.stringify(stripCredentials(workspace)))}`;
}

function parseSyncValue(parsed: unknown, secrets: string[] = []): ParsedSync | null {
  if (!isRecord(parsed)) return null;
  if (parsed.format === undefined) {
    const workspace = validateBackupWorkspace(parsed);
    if (!workspace) return null;
    return { envelope: null, workspace, revision: legacyRevision(parsed), counts: summarizeWorkspaceCounts(workspace.universities, workspace) };
  }
  if (parsed.format !== "gradpath-sync-v1") return null;
  if (!isRecord(parsed.workspace) || (parsed.syncMeta !== undefined && !isRecord(parsed.syncMeta))) return null;
  const workspace = validateBackupWorkspace(parsed.workspace);
  if (!workspace) return null;
  const meta = isRecord(parsed.syncMeta) ? parsed.syncMeta : {};
  if ([meta.revision, meta.exportedAt, meta.deviceName].some((field) => field !== undefined && !textValue(field))) return null;
  const counts = summarizeWorkspaceCounts(workspace.universities, workspace);
  const revision = textValue(meta.revision) && meta.revision ? meta.revision : legacyRevision(parsed.workspace);
  const envelope: SyncEnvelope = {
    format: "gradpath-sync-v1",
    syncMeta: {
      revision,
      exportedAt: textValue(meta.exportedAt) ? meta.exportedAt : "",
      deviceName: textValue(meta.deviceName) ? redactCredentialText(meta.deviceName, secrets) : "未知设备",
      counts,
    },
    workspace,
  };
  return { envelope, workspace, counts, revision };
}

export function parseSyncPayload(rawText: string, secrets: string[] = []): ParsedSync | null {
  return parseSyncValue(readJson(rawText), secrets);
}

export function parseBackupImport(rawText: string) {
  const parsed = readJson(rawText);
  if (Array.isArray(parsed)) {
    const universities = validateBackupUniversities(parsed);
    return universities ? { kind: "universities" as const, universities } : null;
  }
  const sync = parseSyncValue(parsed);
  return sync ? { kind: "workspace" as const, ...sync } : null;
}

async function serializeRollbackSnapshot(universities: University[], study: StudyState, reason: string): Promise<string> {
  const snapshot: RollbackSnapshot = {
    savedAt: new Date().toISOString(),
    reason: redactCredentialText(reason, Object.values(getCredentials(study))),
    workspace: await makeWorkspaceMediaPortable(sanitizeWorkspaceForSync(universities, study)),
  };
  return JSON.stringify(snapshot);
}

function parseRollbackSnapshot(raw: string | null): { snapshot: RollbackSnapshot; clean: string } | null {
  if (!raw) return null;
  const parsed = readJson(raw);
  if (!isRecord(parsed) || !isRecord(parsed.workspace)) return null;
  const workspace = validateBackupWorkspace(parsed.workspace);
  if (!workspace) return null;
  const snapshot = {
    savedAt: textValue(parsed.savedAt) ? parsed.savedAt : "",
    reason: textValue(parsed.reason)
      ? redactCredentialText(parsed.reason, Object.values(getCredentials(parsed.workspace)))
      : "云端拉取前自动备份",
    workspace,
  };
  return { snapshot, clean: hasLegacyCredentialFields(parsed.workspace) ? JSON.stringify(snapshot) : raw };
}

export async function saveRollbackSnapshot(universities: University[], study: StudyState, reason: string): Promise<boolean> {
  try {
    await lockRollback(async () => {
      const payload = await serializeRollbackSnapshot(universities, study, reason);
      const legacy = readLegacyRollback();
      await writeRollbackStorage(payload);
      if (legacy !== null) clearLegacyRollback(legacy);
    });
    return true;
  } catch {
    return false;
  }
}

export async function stageRollbackSnapshot(universities: University[], study: StudyState, reason: string): Promise<() => Promise<void>> {
  const { staged, previous } = await lockRollback(async () => {
    const staged = await serializeRollbackSnapshot(universities, study, reason);
    const current = await readRollbackStorage({ forReplacement: true });
    const legacy = readLegacyRollback({ forReplacement: true });
    const previous = parseRollbackSnapshot(current ?? legacy)?.clean ?? null;
    await writeRollbackStorage(staged, { forReplacement: true });
    if (legacy !== null) clearLegacyRollback(legacy);
    return { staged, previous };
  }).catch((error) => {
    throw new Error(errorMessage("无法安全保存回滚快照，已停止覆盖本机数据", error));
  });
  return () => lockRollback(async () => {
    if (await readRollbackStorage({ forReplacement: true }) === staged) {
      await writeRollbackStorage(previous ?? "null", { forReplacement: true });
    }
  });
}

export function loadRollbackSnapshot(): Promise<RollbackSnapshot | null> {
  return lockRollback(async () => {
    const legacy = readLegacyRollback();
    let raw: string | null;
    try { raw = await readRollbackStorage(); } catch {
      if (legacy !== null) return parseRollbackSnapshot(legacy)?.snapshot ?? null;
      throw new Error("无法读取应用回滚快照");
    }
    const parsed = parseRollbackSnapshot(raw ?? legacy);
    if (parsed && (raw === null || raw !== parsed.clean)) {
      try {
        await writeRollbackStorage(parsed.clean);
        if (legacy !== null) clearLegacyRollback(legacy);
      } catch { /* The older durable copy can still be used for recovery. */ }
    }
    return parsed?.snapshot ?? null;
  });
}

export function clearRollbackSnapshot(expected?: RollbackSnapshot): Promise<boolean> {
  return lockRollback(async () => {
    if (expected) {
      const current = parseRollbackSnapshot(await readRollbackStorage() ?? readLegacyRollback());
      if (!current || current.snapshot.savedAt !== expected.savedAt || current.snapshot.reason !== expected.reason) return false;
    }
    const legacy = readLegacyRollback();
    await writeRollbackStorage("null");
    if (legacy !== null) clearLegacyRollback(legacy);
    return true;
  });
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
  const secrets = [params.config.webdavPassword];
  try {
    return await invoke<WebDavInvokeResponse>("webdav_request", {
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
  } catch (error) {
    throw new Error(redactCredentialText(errorMessage("WebDAV 请求失败", error), secrets));
  }
}

async function ensureWebDavDirectories(
  config: SyncConfig,
  dirUrls: string[],
  isCurrent?: () => boolean,
): Promise<void> {
  for (const dirUrl of dirUrls) {
    if (isCurrent?.() === false) return;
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
  secrets: string[] = [],
): RemoteSyncMeta {
  const parsed = parseSyncPayload(rawText, secrets);
  if (!parsed) {
    return {
      exists: true,
      revision: `unknown-${sizeBytes.toString(36)}`,
      exportedAt: "",
      deviceName: "格式无法识别的云端文件",
      sizeBytes,
      lastModifiedText,
    };
  }
  return {
    exists: true,
    revision: parsed.revision,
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

type SyncSidecar = {
  formatVersion: 1;
  revision: string;
  updatedAt: string;
  deviceName: string;
  contentDigest: string;
  validator: string;
  summary: SyncSummaryCounts;
};

export function parseSyncSidecar(raw: string): SyncSidecar | null {
  if (new TextEncoder().encode(raw).byteLength > MAX_META_BYTES) return null;
  const parsed = readJson(raw);
  if (!isRecord(parsed) || parsed.formatVersion !== 1 || !isRecord(parsed.summary)) return null;
  const { summary } = parsed;
  const keys = ["universities", "subjects", "materials", "questionBanks", "mistakes", "tasks"] as const;
  const bounded = (value: unknown, limit: number) => typeof value === "string" && value.length > 0 && value.length <= limit;
  if (!bounded(parsed.revision, 100) || !bounded(parsed.deviceName, 96) || !bounded(parsed.validator, 200) ||
    !bounded(parsed.updatedAt, 32) || typeof parsed.updatedAt !== "string" || !Number.isFinite(Date.parse(parsed.updatedAt)) ||
    typeof parsed.contentDigest !== "string" || !/^[a-f0-9]{64}$/.test(parsed.contentDigest) ||
    !keys.every((key) => typeof summary[key] === "number" && Number.isSafeInteger(summary[key]) && summary[key] >= 0 && summary[key] <= 10_000_000)) return null;
  return parsed as unknown as SyncSidecar;
}

type SyncFile = { exists: boolean; content: string; size: number; modified?: string; validator?: string };
function strongETag(etag: string | undefined) {
  return etag && /^"[!#-~\x80-\xff]*"$/.test(etag) ? etag : undefined;
}

function fileUrlFor(config: SyncConfig, name: string) {
  return buildWebDavTargetUrls(config.webdavUrl, config.webdavDir).targetDirUrl + name;
}

async function readSyncFile(config: SyncConfig, name: string, statOnly = false): Promise<SyncFile> {
  if (config.mode === "folder") {
    const res = await invoke<SyncFolderReadResponse>("read_sync_folder", { folderPath: config.folderPath, fileName: name, statOnly });
    return {
      exists: res.exists, content: res.content ?? "", size: res.sizeBytes,
      modified: res.modifiedMs > 0 ? new Date(res.modifiedMs).toISOString() : undefined,
      validator: res.validator,
    };
  }
  const response = await callWebDav({ method: statOnly ? "HEAD" : "GET", url: fileUrlFor(config, name), config });
  if (response.status === 404) return { exists: false, content: "", size: 0 };
  if (!response.ok) throw new Error(describeWebDavHttpError(response.status, "检测云端备份"));
  return {
    exists: true, content: response.body ?? "", size: response.contentLength || response.body?.length || 0,
    modified: Number.isFinite(Date.parse(response.lastModified)) ? response.lastModified : undefined,
    validator: strongETag(response.etag),
  };
}

export async function inspectRemoteSync(
  config: SyncConfig,
  { full = false }: { full?: boolean } = {},
): Promise<{ ok: boolean; remote?: RemoteSyncMeta; rawText?: string; message: string }> {
  const guard = requireTauriSyncGuard();
  if (guard) return guard;
  if (config.mode === "off") return { ok: false, message: "当前尚未启用同步模式" };
  try {
    const secrets = [config.webdavPassword];
    if (!full) {
      try {
        const small = await readSyncFile(config, SYNC_META_NAME);
        const meta = small.exists ? parseSyncSidecar(small.content) : null;
        if (meta) {
          const stat = await readSyncFile(config, SYNC_FILE_NAME, true);
          if (stat.exists && stat.validator === meta.validator) {
            return {
              ok: true,
              remote: {
                exists: true, revision: meta.revision, exportedAt: meta.updatedAt,
                deviceName: redactCredentialText(meta.deviceName, secrets), sizeBytes: stat.size,
                lastModifiedText: stat.modified, counts: meta.summary, validator: stat.validator,
              },
              message: "已读取云端备份摘要",
            };
          }
        }
      } catch { /* Missing sidecars, unsupported HEAD and cloud races fall back to the primary file. */ }
    }
    const main = await readSyncFile(config, SYNC_FILE_NAME);
    if (!main.exists) {
      return {
        ok: true,
        remote: { exists: false, revision: "", exportedAt: "", deviceName: "", sizeBytes: 0, validator: main.validator },
        message: "云端尚无同步快照，可推送建立首次备份。",
      };
    }
    return {
      ok: true,
      remote: { ...buildRemoteMetaFromText(main.content, main.size, main.modified, secrets), validator: main.validator },
      rawText: main.content,
      message: "已读取云端同步快照",
    };
  } catch (error) {
    return { ok: false, message: errorMessage("读取云端同步快照失败", error) };
  }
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

interface PushOptions {
  force?: boolean;
  expectedRevision?: string;
  isCurrent?: () => boolean;
}

export function pushWorkspaceToSync(
  config: SyncConfig,
  universities: University[],
  studyState: StudyState,
  options?: PushOptions,
): Promise<SyncActionResult> {
  return pushQueue(() => publishWorkspace(config, universities, studyState, options));
}

async function writeSidecar(config: SyncConfig, payloadText: string, envelope: SyncEnvelope, validator: string) {
  const payload = JSON.stringify({
    formatVersion: 1,
    revision: envelope.syncMeta.revision,
    updatedAt: envelope.syncMeta.exportedAt,
    deviceName: Array.from(envelope.syncMeta.deviceName).slice(0, 40).join(""),
    contentDigest: await sha256(new TextEncoder().encode(payloadText)),
    validator,
    summary: envelope.syncMeta.counts,
  } satisfies SyncSidecar);
  if (!parseSyncSidecar(payload)) return false;
  if (config.mode === "folder") {
    const res = await invoke<SyncFolderWriteResponse>("write_sync_folder", {
      folderPath: config.folderPath, fileName: SYNC_META_NAME, content: payload,
    });
    return res.ok;
  }
  return (await callWebDav({
    method: "PUT", url: fileUrlFor(config, SYNC_META_NAME), config, body: payload,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  })).ok;
}

async function publishWorkspace(
  config: SyncConfig,
  universities: University[],
  studyState: StudyState,
  options?: PushOptions,
): Promise<SyncActionResult> {
  const guard = requireTauriSyncGuard();
  if (guard) return guard;
  if (config.mode === "off") return { ok: false, message: "请先启用 WebDAV 或本地云盘目录同步" };

  const cancelled = { ok: false, message: "同步配置或工作区已变更，本次推送已取消" };
  const current = () => options?.isCurrent?.() !== false;
  if (!current()) return cancelled;
  const conflict = (remote?: RemoteSyncMeta): SyncActionResult => ({
    ok: false, conflict: true, remote,
    message: "云端有其他版本或刚刚发生变更，已暂停推送。您可以合并双端变更、拉取云端备份或确认覆盖。",
  });
  const refreshConflict = async (previous?: RemoteSyncMeta) => {
    const latest = await inspectRemoteSync(config);
    return conflict(latest.remote ?? previous);
  };

  try {
    const inspected = await inspectRemoteSync(config);
    if (!current()) return cancelled;
    if (!inspected.ok) return { ok: false, message: inspected.message };
    const remote = inspected.remote;
    if (options?.expectedRevision !== undefined && remote?.revision !== options.expectedRevision) return conflict(remote);
    if (!options?.force && remote?.exists && remote.revision !== config.lastSyncedRev) return conflict(remote);
    if (config.mode === "folder" && remote?.exists && !remote.validator) {
      return { ok: false, message: "同步目标未提供可验证的文件版本，已停止覆盖。可先拉取备份，或选择支持版本校验的同步目标。" };
    }
    const unconditionalOverwrite = config.mode === "webdav" && remote?.exists && (options?.force || !remote.validator);

    const draft = buildSyncEnvelope(universities, studyState, config.deviceName);
    const envelope = { ...draft, workspace: await makeWorkspaceMediaPortable(draft.workspace) };
    const payloadText = JSON.stringify(envelope);
    const payloadSize = new TextEncoder().encode(payloadText).byteLength;
    if (payloadSize > MAX_SYNC_BYTES) return { ok: false, message: "同步备份超过 100 MiB" };
    if (!current()) return cancelled;
    let validator: string | undefined;
    if (config.mode === "folder") {
      const res = await invoke<SyncFolderWriteResponse>("write_sync_folder", {
        folderPath: config.folderPath,
        fileName: SYNC_FILE_NAME,
        content: payloadText,
        expectedValidator: remote?.validator ?? "",
      });
      if (!res.ok) return refreshConflict(remote);
      validator = res.validator;
    } else {
      const { dirUrls, fileUrl } = buildWebDavTargetUrls(config.webdavUrl, config.webdavDir);
      await ensureWebDavDirectories(config, dirUrls, current);
      if (!current()) return cancelled;
      const put = await callWebDav({
        method: "PUT", url: fileUrl, config,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          ...(!remote?.exists ? { "If-None-Match": "*" } : unconditionalOverwrite ? {} : { "If-Match": remote.validator! }),
        },
        body: payloadText,
      });
      if (put.status === 409 || put.status === 412) return refreshConflict(remote);
      if (!put.ok) return { ok: false, message: describeWebDavHttpError(put.status, "推送至 WebDAV") };
      validator = strongETag(put.etag);
    }
    // A HEAD with a weak, missing or changed validator falls back to the primary file.
    // Only a strong validator returned by this PUT can bind a new WebDAV sidecar.
    const metadataSaved = Boolean(validator && current() &&
      await writeSidecar(config, payloadText, envelope, validator).catch(() => false));
    const message = metadataSaved ? "已推送脱敏学习档案和云端摘要" : "已推送脱敏学习档案。摘要暂未更新，下次将验证完整备份。";
    return {
      ok: true,
      revision: envelope.syncMeta.revision,
      syncedAt: envelope.syncMeta.exportedAt,
      remote: {
        exists: true, revision: envelope.syncMeta.revision, exportedAt: envelope.syncMeta.exportedAt,
        deviceName: envelope.syncMeta.deviceName, sizeBytes: payloadSize, counts: envelope.syncMeta.counts, validator,
      },
      message: unconditionalOverwrite ? `${message} 本次使用普通 PUT，检查之后的并发写入可能被覆盖。` : message,
    };
  } catch (error) {
    return { ok: false, message: errorMessage("推送云端备份失败", error) };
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

  const inspected = await inspectRemoteSync(config, { full: true });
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

  const parsed = parseSyncPayload(inspected.rawText, [config.webdavPassword]);
  if (!parsed) {
    return {
      ok: false,
      remote: inspected.remote,
      message: "云端同步文件 JSON 解析失败，可能损坏或格式不兼容。",
    };
  }

  try {
    return {
      ok: true,
      envelope: parsed.envelope,
      workspace: await restoreWorkspaceMedia(parsed.workspace),
      remote: inspected.remote,
      message: '已拉取云端快照（设备：' + inspected.remote.deviceName + '）',
    };
  } catch (error) {
    return { ok: false, remote: inspected.remote, message: errorMessage("云端备份图片校验失败", error) };
  }
}

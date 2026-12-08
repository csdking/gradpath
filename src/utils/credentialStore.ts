import { invoke } from "@tauri-apps/api/core";
import { createSerialQueue } from "../db/writeQueue";
import type { StudyState } from "../types/study";
import { BrowserCredentialError, readBrowserCredentials, writeBrowserCredentials } from "./browserCredentials";
import { setRedactedCredentials } from "./errorMessage";
import { isTauriRuntime } from "./runtimeEnvironment";

export interface LocalCredentials {
  ai: string;
  search: string;
  webdav: string;
}

type Configs = Pick<StudyState, "aiConfig" | "searchConfig" | "syncConfig">;

export const CREDENTIAL_STORAGE_ERROR = "无法保存或读取本机凭据。旧记录将保留，请检查本机存储权限后重试。";

export function getCredentials(value: Partial<Configs>): LocalCredentials {
  const safe = (input: unknown) => typeof input === "string" ? input : "";
  return {
    ai: safe(value.aiConfig?.apiKey),
    search: safe(value.searchConfig?.apiKey),
    webdav: safe(value.syncConfig?.webdavPassword),
  };
}

function applyCredentials<T extends Partial<Configs>>(value: T, credentials: Partial<LocalCredentials>): T {
  return {
    ...value,
    ...(value.aiConfig && { aiConfig: { ...value.aiConfig, apiKey: credentials.ai ?? "" } }),
    ...(value.searchConfig && { searchConfig: { ...value.searchConfig, apiKey: credentials.search ?? "" } }),
    ...(value.syncConfig && { syncConfig: { ...value.syncConfig, webdavPassword: credentials.webdav ?? "" } }),
  };
}

export function stripCredentials<T extends Partial<Configs>>(value: T): T {
  const result = applyCredentials(value, {});
  // Omit fields in business persistence and backups. Normalization supplies empty defaults on load.
  if (result.aiConfig) Reflect.deleteProperty(result.aiConfig, "apiKey");
  if (result.searchConfig) Reflect.deleteProperty(result.searchConfig, "apiKey");
  if (result.syncConfig) Reflect.deleteProperty(result.syncConfig, "webdavPassword");
  return result;
}

export function restoreLocalCredentials<T extends Partial<Configs>>(value: T, local: Partial<Configs>): T {
  return applyCredentials(value, getCredentials(local));
}

export function hasLegacyCredentialFields(value: Partial<Configs>): boolean {
  return [value.aiConfig, value.searchConfig, value.syncConfig].some(
    (config) => config && typeof config === "object" && ("apiKey" in config || "webdavPassword" in config),
  );
}

export class CredentialStorageError extends Error {
  constructor(cause?: unknown) {
    super(cause instanceof BrowserCredentialError
      ? `${cause.message}旧凭据保持原状。`
      : CREDENTIAL_STORAGE_ERROR);
  }
}

// During a failed migration, only the fields already present in the business record may survive.
export function preserveLegacyCredentials<T extends Configs>(value: T, previous: Partial<Configs>): T {
  const clean = stripCredentials(value);
  for (const [section, field] of [
    ["aiConfig", "apiKey"], ["searchConfig", "apiKey"], ["syncConfig", "webdavPassword"],
  ] as const) {
    const config = previous[section];
    if (!config || !Object.prototype.hasOwnProperty.call(config, field)) continue;
    const existing: unknown = Reflect.get(config, field);
    if (typeof existing === "string") Reflect.set(clean[section], field, existing);
  }
  return clean;
}

export function createCredentialStore(
  read: () => Promise<string | null>,
  write: (payload: string) => Promise<void>,
) {
  const enqueue = createSerialQueue();
  const keys = ["ai", "search", "webdav"] as const;
  const lock = <T>(fn: () => Promise<T>) => enqueue(async () => {
    if (!isTauriRuntime() && typeof navigator !== "undefined" && navigator.locks) {
      return navigator.locks.request("gradpath-local-credentials", fn);
    }
    return fn();
  });
  const checked = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (error) {
      throw new CredentialStorageError(error);
    }
  };
  const serialized = (fn: () => Promise<LocalCredentials>) => lock(() => checked(fn));

  const load = async (): Promise<Partial<LocalCredentials>> => {
    const raw = await read();
    if (raw == null) return {};
    const stored = JSON.parse(raw) as Partial<LocalCredentials>;
    if (!stored || typeof stored !== "object" || Array.isArray(stored) || keys.some((key) => stored[key] !== undefined && typeof stored[key] !== "string")) {
      throw new Error(CREDENTIAL_STORAGE_ERROR);
    }
    return stored;
  };

  return {
    migrate: (legacy: LocalCredentials) => serialized(async () => {
      const stored = await load();
      const value: LocalCredentials = {
        ai: stored.ai ?? legacy.ai,
        search: stored.search ?? legacy.search,
        webdav: stored.webdav ?? legacy.webdav,
      };
      if (keys.some((key) => stored[key] === undefined) && keys.some((key) => Boolean(value[key]))) {
        await write(JSON.stringify(value));
      }
      return value;
    }),
    save: (value: LocalCredentials, presented?: LocalCredentials) => serialized(async () => {
      const stored = await load();
      const choose = (key: keyof LocalCredentials) => presented?.[key] === value[key]
        ? stored[key] ?? value[key]
        : value[key];
      const merged = { ai: choose("ai"), search: choose("search"), webdav: choose("webdav") };
      const hasRecord = keys.some((key) => stored[key] !== undefined || merged[key] || presented?.[key]);
      if (hasRecord && keys.some((key) => stored[key] !== merged[key])) await write(JSON.stringify(merged));
      return merged;
    }),
    withWebdavPassword: <T>(password: string, legacy: LocalCredentials, persist: (credentials: LocalCredentials) => Promise<T>) =>
      lock(async () => {
        const { persistWithWebDavCredential } = await import("./workspaceCredentialTransaction");
        return persistWithWebDavCredential(await checked(load), legacy, password,
          (value) => checked(() => write(JSON.stringify(value))), persist);
      }),
  };
}

const credentialStore = createCredentialStore(
  () => isTauriRuntime() ? invoke<string | null>("read_credentials") : readBrowserCredentials(),
  (payload) => isTauriRuntime() ? invoke<void>("write_credentials", { payload }) : writeBrowserCredentials(payload),
);

export function useCredentialsForRedaction(credentials: LocalCredentials): void {
  setRedactedCredentials(Object.values(credentials));
}

const enqueueStudyCredentials = createSerialQueue();
let presentedCredentials = getCredentials({});
let migrationConfirmed = false;

export function migrateStudyCredentials(state: StudyState, legacy: LocalCredentials): Promise<StudyState> {
  return enqueueStudyCredentials(async () => {
    migrationConfirmed = false;
    presentedCredentials = legacy;
    const credentials = await credentialStore.migrate(legacy);
    migrationConfirmed = true;
    presentedCredentials = credentials;
    useCredentialsForRedaction(credentials);
    return applyCredentials(state, credentials);
  });
}

async function reconcileCredentials(credentials: LocalCredentials): Promise<boolean> {
  const previous = presentedCredentials;
  const changed = (["ai", "search", "webdav"] as const).some((key) => previous[key] !== credentials[key]);
  if (!changed) {
    if (migrationConfirmed) return true;
    try {
      const migrated = await credentialStore.migrate(previous);
      migrationConfirmed = true;
      setRedactedCredentials([...Object.values(migrated), ...Object.values(previous)]);
    } catch (error) {
      if (!(error instanceof CredentialStorageError)) throw error;
    }
    return migrationConfirmed;
  }

  const saved = await credentialStore.save(credentials, previous);
  migrationConfirmed = true;
  presentedCredentials = credentials;
  setRedactedCredentials([...Object.values(saved), ...Object.values(credentials)]);
  return true;
}

export function saveStudyCredentials(state: StudyState, preserve = false): Promise<boolean> {
  return enqueueStudyCredentials(() => reconcileCredentials(preserve ? presentedCredentials : getCredentials(state)));
}

export function saveCredentialSetting(key: keyof LocalCredentials, value: string): Promise<boolean> {
  return enqueueStudyCredentials(() => reconcileCredentials({ ...presentedCredentials, [key]: value }));
}

export function withPulledWorkspaceCredentials<T extends Configs>(
  workspace: T,
  persist: (prepared: T) => Promise<T>,
): Promise<T> {
  return enqueueStudyCredentials(async () => {
    const result = await credentialStore.withWebdavPassword(
      getCredentials(workspace).webdav, presentedCredentials,
      (credentials) => persist(applyCredentials(workspace, credentials)),
    );
    migrationConfirmed = true;
    presentedCredentials = result.credentials;
    useCredentialsForRedaction(result.credentials);
    return result.value;
  });
}

import { version as packageVersion } from "../../package.json";
import { isTauriRuntime } from "./runtimeEnvironment";

const KEY_AUTO_CHECK = "gradpath_auto_check_update";
const KEY_IGNORED_VERSION = "gradpath_ignored_update_version";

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

export function getBuildAppVersion(): string {
  return typeof __APP_VERSION__ !== "undefined" && __APP_VERSION__ ? __APP_VERSION__ : packageVersion;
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

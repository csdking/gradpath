import { invoke } from "@tauri-apps/api/core";
import { createSerialQueue } from "../db/writeQueue";
import { readBrowserAsset, writeBrowserAsset } from "./browserAssets";
import { isTauriRuntime } from "./runtimeHttp";

export const LEGACY_ROLLBACK_KEY = "gradpath_v1_sync_rollback";
const FALLBACK_KEY = "gradpath_rollback_fallback_v1";
const KEY = "rollback-snapshot";
const MAX_BYTES = 100 * 1024 * 1024;
const enqueue = createSerialQueue();

export function lockRollback<T>(work: () => Promise<T>): Promise<T> {
  return enqueue(async () => !isTauriRuntime() && typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("gradpath-rollback-snapshot", work) : work());
}

function readLocal(key: string, forReplacement = false): string | null {
  try { return localStorage.getItem(key); } catch (error) {
    if (forReplacement) throw error;
    return null;
  }
}

function removeLocal(key: string): void {
  try { localStorage.removeItem(key); } catch { /* IndexedDB or desktop copy may already be durable. */ }
}

export function readLegacyRollback({ forReplacement = false } = {}): string | null {
  return readLocal(LEGACY_ROLLBACK_KEY, forReplacement);
}

export function clearLegacyRollback(expected: string): void {
  if (readLegacyRollback() === expected) removeLocal(LEGACY_ROLLBACK_KEY);
}

interface WebSnapshot {
  generation: number;
  payload: string;
}

function parseWebSnapshot(raw?: string | null): WebSnapshot | undefined {
  if (!raw) return;
  let snapshot: Partial<WebSnapshot> | null;
  try { snapshot = JSON.parse(raw); } catch { return; }
  if (!snapshot || !Number.isSafeInteger(snapshot.generation) || typeof snapshot.payload !== "string") {
    return;
  }
  return snapshot as WebSnapshot;
}

async function readIndexedSnapshot(forReplacement: boolean): Promise<WebSnapshot | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  try {
    return parseWebSnapshot(await readBrowserAsset(KEY, { allowUnavailable: true }));
  } catch (error) {
    if (forReplacement) throw error;
    return undefined;
  }
}

export async function readRollbackStorage({ forReplacement = false } = {}): Promise<string | null> {
  if (isTauriRuntime()) return await invoke<string | null>("read_rollback_snapshot");
  const fallback = readLocal(FALLBACK_KEY, forReplacement);
  const local = parseWebSnapshot(fallback);
  const indexed = await readIndexedSnapshot(forReplacement);
  if (local && (!indexed || local.generation > indexed.generation)) {
    if (!forReplacement) {
      try {
        await writeBrowserAsset(KEY, fallback!);
        if (readLocal(FALLBACK_KEY) === fallback) removeLocal(FALLBACK_KEY);
      } catch { /* Keep the only current copy. */ }
    }
    return local.payload;
  }
  return indexed?.payload ?? null;
}

export async function writeRollbackStorage(payload: string, { forReplacement = false } = {}): Promise<void> {
  if (new TextEncoder().encode(payload).byteLength > MAX_BYTES) throw new Error("回滚快照超过 100 MiB");
  if (isTauriRuntime()) {
    await invoke("write_rollback_snapshot", { payload });
    return;
  }
  const fallback = readLocal(FALLBACK_KEY, forReplacement);
  const small = parseWebSnapshot(fallback);
  const primary = await readIndexedSnapshot(forReplacement);
  const webPayload = JSON.stringify({
    generation: Math.max(Date.now(), (small?.generation ?? 0) + 1, (primary?.generation ?? 0) + 1),
    payload,
  } satisfies WebSnapshot);
  try {
    await writeBrowserAsset(KEY, webPayload);
    if (readLocal(FALLBACK_KEY) === fallback) removeLocal(FALLBACK_KEY);
  } catch {
    localStorage.setItem(FALLBACK_KEY, webPayload);
  }
}

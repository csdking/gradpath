import type { LocalCredentials } from "./credentialStore";
import { setRedactedCredentials } from "./errorMessage";

export async function persistWithWebDavCredential<T>(
  stored: Partial<LocalCredentials>,
  legacy: LocalCredentials,
  password: string,
  write: (credentials: LocalCredentials) => Promise<void>,
  persist: (credentials: LocalCredentials) => Promise<T>,
) {
  const previous = {
    ai: stored.ai ?? legacy.ai,
    search: stored.search ?? legacy.search,
    webdav: stored.webdav ?? legacy.webdav,
  };
  const credentials = { ...previous, webdav: password };
  const keys = ["ai", "search", "webdav"] as const;
  const changed = keys.some((key) => stored[key] !== credentials[key])
    && keys.some((key) => stored[key] !== undefined || previous[key] || credentials[key]);
  setRedactedCredentials([...Object.values(previous), ...Object.values(credentials)]);
  if (changed) await write(credentials);
  try {
    return { credentials, value: await persist(credentials) };
  } catch (error) {
    if (changed) {
      try {
        await write(previous);
      } catch (restoreError) {
        throw new AggregateError([error, restoreError], "工作区替换失败，且无法恢复原 WebDAV 凭据，请核对本机同步设置。");
      }
    }
    throw error;
  }
}

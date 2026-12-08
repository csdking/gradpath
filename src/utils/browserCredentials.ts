interface SealedCredentials {
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

export class BrowserCredentialError extends Error {
  constructor(reason: "indexedDB" | "crypto") {
    super(reason === "indexedDB"
      ? "浏览器的 IndexedDB 凭据库不可用，请检查站点存储权限。"
      : "浏览器的 WebCrypto 不可用，请使用支持加密的 HTTPS 或 localhost 页面。");
  }
}

function browserCredentialApis() {
  if (typeof globalThis.indexedDB?.open !== "function") throw new BrowserCredentialError("indexedDB");
  if (!globalThis.crypto?.subtle) throw new BrowserCredentialError("crypto");
  return { database: globalThis.indexedDB, crypto: globalThis.crypto };
}

function openDatabase(database: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let blocked = false;
    try {
      const request = database.open("gradpath-local-credentials", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("sealed");
      request.onsuccess = () => {
        if (blocked) request.result.close();
        else resolve(request.result);
      };
      request.onerror = () => reject(new BrowserCredentialError("indexedDB"));
      request.onblocked = () => {
        blocked = true;
        reject(new BrowserCredentialError("indexedDB"));
      };
    } catch {
      reject(new BrowserCredentialError("indexedDB"));
    }
  });
}

async function transaction<T>(
  factory: IDBFactory,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase(factory);
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction("sealed", mode);
      const request = operation(tx.objectStore("sealed"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(new BrowserCredentialError("indexedDB"));
    });
  } catch {
    throw new BrowserCredentialError("indexedDB");
  } finally {
    database.close();
  }
}

export async function readBrowserCredentials(): Promise<string | null> {
  const { database, crypto } = browserCredentialApis();
  const sealed: SealedCredentials | undefined = await transaction(database, "readonly", (store) => store.get("v1"));
  if (!sealed) return null;
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.iv }, sealed.key, sealed.ciphertext);
  return new TextDecoder().decode(data);
}

export async function writeBrowserCredentials(payload: string): Promise<void> {
  const { database, crypto } = browserCredentialApis();
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(payload));
  await transaction(database, "readwrite", (store) => store.put({ key, iv, ciphertext } satisfies SealedCredentials, "v1"));
}

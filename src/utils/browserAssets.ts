let database: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("gradpath-assets-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("assets");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("浏览器资源数据库暂不可用"));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
  }).catch((error) => { database = undefined; throw error; });
}

function transact(db: IDBDatabase, key: string, value?: string): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("assets", value === undefined ? "readonly" : "readwrite");
    const store = transaction.objectStore("assets");
    const request = value === undefined ? store.get(key) : store.put(value, key);
    transaction.oncomplete = () => resolve(value === undefined && typeof request.result === "string" ? request.result : undefined);
    transaction.onabort = () => reject(transaction.error ?? new Error("浏览器资源存储事务已取消"));
  });
}

export async function readBrowserAsset(key: string, { allowUnavailable = false } = {}): Promise<string | undefined> {
  const db = await openDatabase().catch((error) => {
    if (allowUnavailable && error instanceof DOMException &&
        ["SecurityError", "NotSupportedError"].includes(error.name)) return undefined;
    throw error;
  });
  return db && transact(db, key);
}

export const writeBrowserAsset = async (key: string, value: string) => transact(await openDatabase(), key, value);

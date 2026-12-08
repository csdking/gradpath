import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "./runtimeEnvironment";
import { readBrowserAsset, writeBrowserAsset } from "./browserAssets";

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_CACHE_CHARS = 12 * 1024 * 1024;
const PREFIX = "gradpath-media:";
const NAME = /^[0-9a-f]{64}\.(?:png|jpg|jpeg|webp)$/;
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string>>();
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
let cacheChars = 0;

function remember(key: string, value: string): string {
  if (cache.has(key)) {
    cacheChars -= cache.get(key)!.length;
    cache.delete(key);
  }
  if (value.length <= MAX_CACHE_CHARS) {
    cache.set(key, value);
    cacheChars += value.length;
    for (const [oldKey, oldValue] of cache) {
      if (cache.size <= 48 && cacheChars <= MAX_CACHE_CHARS) break;
      cache.delete(oldKey);
      cacheChars -= oldValue.length;
    }
  }
  return value;
}

function nameFromReference(source: string): string | undefined {
  if (!source.startsWith(PREFIX)) return;
  const name = source.slice(PREFIX.length);
  if (!NAME.test(name)) throw new Error("图片引用格式无效");
  return name;
}

function readInline(source: string) {
  const comma = source.indexOf(",");
  const header = source.slice(0, comma).match(/^data:image\/(png|jpe?g|webp|gif);base64$/i);
  const encoded = source.slice(comma + 1);
  if (!header || encoded.length === 0 || encoded.length > Math.ceil(MAX_BYTES / 3) * 4 || encoded.length % 4 ||
      !/^[a-z0-9+/]+={0,2}$/i.test(encoded)) throw new Error("图片格式或大小不符合要求（上限 20 MiB）");
  if ((encoded.endsWith("==") && (BASE64.indexOf(encoded[encoded.length - 3]) & 15) !== 0) ||
      (encoded.endsWith("=") && !encoded.endsWith("==") && (BASE64.indexOf(encoded[encoded.length - 2]) & 3) !== 0)) {
    throw new Error("图片编码无效");
  }
  const binary = atob(encoded);
  const type = header[1].toLowerCase().replace(/^jpg$/, "jpeg");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  const ascii = (start: number, value: string) => [...value].every((char, index) => bytes[start + index] === char.charCodeAt(0));
  const valid = type === "png" ? bytes.length >= 57 && ascii(0, "\x89PNG\r\n\x1a\n") && ascii(12, "IHDR") && ascii(bytes.length - 8, "IEND") :
    type === "jpeg" ? ascii(0, "\xff\xd8\xff") && ascii(bytes.length - 2, "\xff\xd9") :
    type === "webp" ? ascii(0, "RIFF") && ascii(8, "WEBP") :
    (ascii(0, "GIF87a") || ascii(0, "GIF89a")) && bytes[bytes.length - 1] === 0x3b;
  if (!valid || bytes.length > MAX_BYTES) throw new Error("图片内容与类型不一致或超过 20 MiB");
  if (type === "png" || type === "gif") {
    const view = new DataView(bytes.buffer);
    const dimensions = type === "png" ? [view.getUint32(16), view.getUint32(20)] :
      bytes.length >= 14 ? [view.getUint16(6, true), view.getUint16(8, true)] : [0, 0];
    checkDimensions(dimensions[0], dimensions[1]);
  } else if (type === "jpeg") {
    const dimensions = jpegDimensions(bytes);
    checkDimensions(dimensions[0], dimensions[1]);
  } else {
    const dimensions = webpDimensions(bytes);
    checkDimensions(dimensions[0], dimensions[1]);
  }
  return { bytes, type, url: `data:image/${type};base64,${encoded}` };
}

function checkDimensions(width: number, height: number): void {
  if (!width || !height || width > 16384 || height > 16384 || width * height > 64 * 1024 * 1024) {
    throw new Error("图片分辨率超出限制");
  }
}

function jpegDimensions(bytes: Uint8Array): [number, number] {
  const view = new DataView(bytes.buffer);
  let offset = 2;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset++;
    if (offset + 3 >= bytes.length) break;
    const marker = bytes[offset];
    const length = view.getUint16(offset + 1);
    if (length < 2 || offset + length + 1 > bytes.length || marker === 0xda) break;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && length >= 8) {
      return [view.getUint16(offset + 6), view.getUint16(offset + 4)];
    }
    offset += length + 1;
  }
  return [0, 0];
}

function webpDimensions(bytes: Uint8Array): [number, number] {
  if (bytes.length < 25) return [0, 0];
  const view = new DataView(bytes.buffer);
  if (view.getUint32(4, true) !== bytes.length - 8 || view.getUint32(16, true) > bytes.length - 20) return [0, 0];
  switch (String.fromCharCode(...bytes.slice(12, 16))) {
    case "VP8X":
      return bytes.length >= 30 && view.getUint32(16, true) === 10 ? [(view.getUint32(24, true) & 0xffffff) + 1,
        (bytes[27] | bytes[28] << 8 | bytes[29] << 16) + 1] : [0, 0];
    case "VP8L": {
      const size = view.getUint32(21, true);
      return bytes[20] === 0x2f ? [(size & 0x3fff) + 1, ((size >> 14) & 0x3fff) + 1] : [0, 0];
    }
    case "VP8 ":
      return bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a
        ? [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff] : [0, 0];
    default:
      return [0, 0];
  }
}

async function validateDecoding(url: string): Promise<void> {
  if (typeof Image === "undefined") return;
  const image = new Image();
  image.src = url;
  await image.decode().catch(() => { throw new Error("图片解码失败"); });
  checkDimensions(image.naturalWidth, image.naturalHeight);
}

export async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  if (!globalThis.crypto?.subtle && isTauriRuntime()) return invoke("hash_workspace_bytes", bytes);
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function contentName(image: ReturnType<typeof readInline>): Promise<string> {
  return `${await sha256(image.bytes)}.${image.type === "jpeg" ? "jpg" : image.type}`;
}

function sameName(expected: string, current: string) {
  return expected.replace(/\.jpeg$/, ".jpg") === current;
}

async function storeImage(image: ReturnType<typeof readInline>, expectedName?: string): Promise<string> {
  // Legacy GIFs remain inline and display through the same validated resolver.
  if (image.type === "gif" && !expectedName) return image.url;
  const name = await contentName(image);
  if (expectedName && !sameName(expectedName, name)) throw new Error("备份图片内容与引用不一致");
  try {
    if (isTauriRuntime()) {
      const saved = await invoke<string>("store_media", { dataUrl: image.url });
      if (saved !== name) throw new Error("桌面媒体存储返回了不一致的引用");
    } else {
      await writeBrowserAsset(PREFIX + name, image.url);
    }
  } catch {
    return image.url;
  }
  return PREFIX + name;
}

export async function retainImage(source: string): Promise<string> {
  if (nameFromReference(source)) return source;
  const image = readInline(source);
  await validateDecoding(image.url);
  try { return await storeImage(image); } catch { return image.url; }
}

async function readStoredImage(source: string): Promise<string> {
  const name = nameFromReference(source);
  if (!name) return readInline(source).url;
  const key = name.replace(/\.jpeg$/, ".jpg");
  const stored = isTauriRuntime()
    ? await invoke<string | null>("load_media", { name: key })
    : await readBrowserAsset(PREFIX + key);
  if (!stored) throw new Error(`缺少图片 ${name}`);
  const image = readInline(stored);
  if (!sameName(name, await contentName(image))) throw new Error(`图片校验失败 ${name}`);
  return image.url;
}

export function resolveImage(source: string, fresh = false): Promise<string> {
  if (fresh) return readStoredImage(source).then(async (url) => {
    await validateDecoding(url);
    return url;
  });
  const existing = cache.get(source);
  if (existing) return Promise.resolve(remember(source, existing));
  const reading = pending.get(source);
  if (reading) return reading;
  const promise = readStoredImage(source)
    .then((url) => source.startsWith(PREFIX) ? remember(source, url) : url)
    .finally(() => pending.delete(source));
  pending.set(source, promise);
  return promise;
}

export async function restorePortableImage(source: string): Promise<string> {
  if (nameFromReference(source)) throw new Error(`备份缺少引用图片 ${source.slice(PREFIX.length)}`);
  return retainImage(source);
}

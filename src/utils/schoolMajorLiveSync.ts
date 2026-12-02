import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../db/storage";
import { registerDynamicUniversityLogoIds, UNIVERSITY_LOGO_IDS } from "../db/universityLogos";

export interface OfficialUndergradMajorItem {
  name: string;
  disciplineName: string;
  categoryName: string;
  categoryCode: string;
  isFeatured: boolean;
}

export interface OfflineUndergradMajorCatalog {
  version: number;
  generatedAt: string;
  source: string;
  schoolCount: number;
  recordCount: number;
  majors: Array<[string, string, string, string]>;
  schools: Record<string, [string, number[], number[]]>;
}

export interface LiveSchoolMajorCacheEntry {
  schoolName: string;
  gaokaoSchoolId: string;
  syncedAt: string;
  majors: OfficialUndergradMajorItem[];
}

interface ProxyHttpResponse {
  ok: boolean;
  status: number;
  body: string;
}

interface GaokaoSchoolNameItem {
  school_id?: string | number;
  name?: string;
  short?: string;
  answer_short?: string;
  old_name?: string;
}

const GAOKAO_STATIC_BASE = "https://static-data.gaokao.cn/www/2.0/school";
const LIVE_CACHE_STORAGE_KEY = "gradpath_school_majors_live_cache_v1";

let offlineCatalogSingleton: OfflineUndergradMajorCatalog | null = null;
let offlineCatalogPromise: Promise<OfflineUndergradMajorCatalog | null> | null = null;
let nameIndexPromise: Promise<GaokaoSchoolNameItem[]> | null = null;

function normalizeSchoolKey(raw: string): string {
  return raw.trim().replace(/（/g, "(").replace(/）/g, ")").replace(/\s+/g, "");
}

/** 解析公开高校专业 JSON（data.special_detail["1"] 回退 data["1"]），去重并把国家一流/特色排前 */
export function parseGaokaoPcSpecialPayload(raw: unknown): OfficialUndergradMajorItem[] {
  const payload = raw as {
    data?: {
      special_detail?: Record<string, unknown[]>;
      "1"?: unknown[];
    };
  };
  const data = payload?.data;
  if (!data || typeof data !== "object") return [];

  const detailList = Array.isArray(data.special_detail?.["1"])
    ? data.special_detail["1"]
    : [];
  const fallbackList = Array.isArray(data["1"]) ? data["1"] : [];
  const rawList = detailList.length > 0 ? detailList : fallbackList;

  const seen = new Set<string>();
  const items: OfficialUndergradMajorItem[] = [];
  for (const row of rawList) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const name = String(item.special_name ?? item.name ?? "").trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const disciplineName = String(item.level2_name ?? "").trim() || "其他";
    const categoryName = String(item.level3_name ?? "").trim() || disciplineName;
    const categoryCode = String(item.code ?? "").trim();
    const isFeatured =
      String(item.nation_first_class ?? "") === "1" ||
      String(item.nation_feature ?? "") === "1";

    items.push({
      name,
      disciplineName,
      categoryName,
      categoryCode,
      isFeatured,
    });
  }

  items.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  return items;
}

/** 从压缩离线全量专业库中还原指定高校的官方本科专业列表 */
export function expandOfflineSchoolMajors(
  catalog: OfflineUndergradMajorCatalog | null | undefined,
  schoolName: string,
): { gaokaoSchoolId: string; majors: OfficialUndergradMajorItem[] } | null {
  if (!catalog || !schoolName.trim()) return null;
  const trimmed = schoolName.trim();
  const normalizedTarget = normalizeSchoolKey(trimmed);

  let row = catalog.schools[trimmed];
  if (!row) {
    const matchedKey = Object.keys(catalog.schools).find(
      (k) => normalizeSchoolKey(k) === normalizedTarget,
    );
    if (matchedKey) {
      row = catalog.schools[matchedKey];
    }
  }
  if (!row) return null;

  const [gaokaoSchoolId, indices, featuredIndices] = row;
  const featuredSet = new Set(featuredIndices || []);
  const majors: OfficialUndergradMajorItem[] = [];

  for (const idx of indices || []) {
    const tuple = catalog.majors[idx];
    if (!tuple) continue;
    majors.push({
      name: tuple[0],
      disciplineName: tuple[1] || "其他",
      categoryName: tuple[2] || tuple[1] || "其他",
      categoryCode: tuple[3] || "",
      isFeatured: featuredSet.has(idx),
    });
  }

  majors.sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  return { gaokaoSchoolId, majors };
}

export function getLoadedOfflineCatalog(): OfflineUndergradMajorCatalog | null {
  return offlineCatalogSingleton;
}

function registerLogoIdsFromCatalog(catalog: OfflineUndergradMajorCatalog): void {
  const mapping: Record<string, string> = {};
  for (const [name, row] of Object.entries(catalog.schools)) {
    if (row?.[0]) {
      mapping[name] = row[0];
    }
  }
  registerDynamicUniversityLogoIds(mapping);
}

/** 按需懒加载离线全量高校专业库（仅加载一次并常驻内存） */
export async function loadOfflineUndergradMajorCatalog(): Promise<OfflineUndergradMajorCatalog | null> {
  if (offlineCatalogSingleton) return offlineCatalogSingleton;
  if (offlineCatalogPromise) return offlineCatalogPromise;
  if (typeof fetch === "undefined") return null;

  offlineCatalogPromise = (async () => {
    try {
      const resp = await fetch("/data/school-undergrad-majors.json");
      if (!resp.ok) return null;
      const parsed = (await resp.json()) as OfflineUndergradMajorCatalog;
      if (!parsed || !Array.isArray(parsed.majors) || !parsed.schools) {
        return null;
      }
      offlineCatalogSingleton = parsed;
      registerLogoIdsFromCatalog(parsed);
      return parsed;
    } catch {
      return null;
    }
  })();

  const result = await offlineCatalogPromise;
  if (!result) {
    offlineCatalogPromise = null;
  }
  return result;
}

function readLiveCacheMap(): Record<string, LiveSchoolMajorCacheEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LIVE_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LiveSchoolMajorCacheEntry>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getLiveCachedSchoolMajors(schoolName: string): LiveSchoolMajorCacheEntry | null {
  const clean = schoolName.trim();
  if (!clean) return null;
  const map = readLiveCacheMap();
  if (map[clean]) return map[clean];
  const normalized = normalizeSchoolKey(clean);
  const hitKey = Object.keys(map).find((k) => normalizeSchoolKey(k) === normalized);
  return hitKey ? map[hitKey] : null;
}

export function saveLiveCachedSchoolMajors(entry: LiveSchoolMajorCacheEntry): void {
  if (typeof window === "undefined") return;
  try {
    const map = readLiveCacheMap();
    map[entry.schoolName.trim()] = entry;
    window.localStorage.setItem(LIVE_CACHE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略容量限制，内存态和离线库依然可用
  }
}

async function fetchGaokaoJson(subPath: string): Promise<unknown> {
  const cleanSub = subPath.replace(/^\/+/, "");
  if (isTauriRuntime()) {
    const res = await invoke<ProxyHttpResponse>("http_proxy_request", {
      req: {
        method: "GET",
        url: `${GAOKAO_STATIC_BASE}/${cleanSub}`,
        timeoutMs: 12_000,
      },
    });
    if (!res.ok) {
      throw new Error(`院校专业数据接口返回 HTTP ${res.status}`);
    }
    return JSON.parse(res.body);
  }

  const resp = await fetch(`/api/gaokao-static/${cleanSub}`);
  if (!resp.ok) {
    throw new Error(`院校专业数据接口返回 HTTP ${resp.status}`);
  }
  return resp.json();
}

async function loadAllGaokaoSchoolNames(): Promise<GaokaoSchoolNameItem[]> {
  if (nameIndexPromise) return nameIndexPromise;
  nameIndexPromise = (async () => {
    const json = (await fetchGaokaoJson("name.json")) as { data?: GaokaoSchoolNameItem[] };
    return Array.isArray(json?.data) ? json.data : [];
  })();
  try {
    const list = await nameIndexPromise;
    if (list.length === 0) nameIndexPromise = null;
    return list;
  } catch (err) {
    nameIndexPromise = null;
    throw err;
  }
}

async function resolveGaokaoSchoolIdOnline(schoolName: string): Promise<string | null> {
  const trimmed = schoolName.trim();
  const catalog = getLoadedOfflineCatalog();
  const offlineRow = catalog?.schools[trimmed];
  if (offlineRow?.[0]) return offlineRow[0];

  const halfWidthName = trimmed.replace(/\(/g, "（").replace(/\)/g, "）");
  if (UNIVERSITY_LOGO_IDS[trimmed]) return UNIVERSITY_LOGO_IDS[trimmed];
  if (UNIVERSITY_LOGO_IDS[halfWidthName]) return UNIVERSITY_LOGO_IDS[halfWidthName];

  const items = await loadAllGaokaoSchoolNames();
  const target = normalizeSchoolKey(trimmed);

  const exact = items.find((s) => normalizeSchoolKey(String(s.name || "")) === target);
  if (exact?.school_id) return String(exact.school_id).trim();

  const byShortOrOld = items.find((s) => {
    const candidates = [
      s.short,
      s.answer_short,
      ...(s.old_name ? String(s.old_name).split(/[,，、/]/) : []),
    ];
    return candidates.some((c) => c && normalizeSchoolKey(String(c)) === target);
  });
  if (byShortOrOld?.school_id) return String(byShortOrOld.school_id).trim();

  if (target.length >= 4) {
    const suffixHit = items.find((s) =>
      normalizeSchoolKey(String(s.name || "")).endsWith(target),
    );
    if (suffixHit?.school_id) return String(suffixHit.school_id).trim();
  }

  return null;
}

/** 联网实时核验并缓存指定高校的全部官方本科专业（支持内置 573 校之外的任意国内本科院校） */
export async function syncSchoolUndergradMajorsOnline(
  schoolName: string,
): Promise<LiveSchoolMajorCacheEntry> {
  const cleanName = schoolName.trim();
  if (!cleanName) {
    throw new Error("请先输入或选择需要核验的高校名称");
  }

  const gaokaoSchoolId = await resolveGaokaoSchoolIdOnline(cleanName);
  if (!gaokaoSchoolId) {
    throw new Error(`未在全国高校公开目录中找到「${cleanName}」，请检查校名全称是否准确`);
  }

  const payload = await fetchGaokaoJson(`${gaokaoSchoolId}/pc_special.json`);
  const majors = parseGaokaoPcSpecialPayload(payload);
  if (majors.length === 0) {
    throw new Error(`「${cleanName}」暂未公示本科普通专业列表（可能为纯研究生培养单位）`);
  }

  const entry: LiveSchoolMajorCacheEntry = {
    schoolName: cleanName,
    gaokaoSchoolId,
    syncedAt: new Date().toISOString(),
    majors,
  };
  saveLiveCachedSchoolMajors(entry);
  registerDynamicUniversityLogoIds({ [cleanName]: gaokaoSchoolId });
  return entry;
}

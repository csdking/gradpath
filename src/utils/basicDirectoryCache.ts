import type { DegreeType, UniversityTag } from "../types/university";

export type DirectorySubTab = "universities" | "majors";
export type UnivFilterKey = "all" | "A区" | "B区" | UniversityTag;

interface DirectoryUiCache {
  subTab: DirectorySubTab;
  schoolQuery: string;
  provinceFilter: string;
  tagFilter: UnivFilterKey;
  groupByProvince: boolean;
  majorQuery: string;
  disciplineFilter: string;
  degreeFilter: "all" | DegreeType;
  unifiedOnly: boolean;
  collapsedGroups: Record<string, boolean>;
}

let lastDirectoryUiCache: DirectoryUiCache | null = null;

export function readBasicDirectoryCache() {
  return lastDirectoryUiCache;
}

export function saveBasicDirectoryCache(cache: DirectoryUiCache): void {
  lastDirectoryUiCache = cache;
}

/** 清空院校基础资料页的筛选和子栏现场。 */
export function clearBasicDirectoryCache(): void {
  lastDirectoryUiCache = null;
}

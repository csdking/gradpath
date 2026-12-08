import type { SearchResourceCategory, SearchYearRange } from "../types/study";
import type { AiSearchDigest, ResourceSearchResponse } from "./resourceSearch";

interface SearchSessionCache {
  goalRevision: number;
  subjectInput: string;
  includeSchool: boolean;
  explicitSchool?: string;
  category: SearchResourceCategory;
  yearRange: SearchYearRange;
  onlyTrusted: boolean;
  preferPdf: boolean;
  response: ResourceSearchResponse | null;
  aiDigest: AiSearchDigest | null;
}

let lastSearchSessionCache: SearchSessionCache | null = null;

export function readResourceSearchCache(goalRevision: number) {
  return lastSearchSessionCache?.goalRevision === goalRevision ? lastSearchSessionCache : null;
}

export function saveResourceSearchCache(cache: SearchSessionCache) {
  lastSearchSessionCache = cache;
}

/** 清空内存中的搜索会话现场。 */
export function clearResourceSearchCache(): void {
  lastSearchSessionCache = null;
}

import type { SearchConfig, SearchProviderId } from "../types/study";

const keyProviders = new Set<SearchProviderId>(["bocha", "baidu_qianfan", "tavily", "serper", "exa", "brave", "google_cse"]);

export function searchProviderRequirements(provider: SearchProviderId) {
  return { requiresKey: keyProviders.has(provider), requiresExtraParam: provider === "google_cse" || undefined };
}

export function isSearchConfigReady(config: SearchConfig): boolean {
  const requirements = searchProviderRequirements(config.provider);
  return Boolean(config.endpoint.trim() &&
    (!requirements.requiresKey || config.apiKey.trim()) &&
    (!requirements.requiresExtraParam || config.extraParam.trim()));
}

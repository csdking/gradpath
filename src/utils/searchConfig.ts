import type { SearchProviderId } from "../types/study";
import { searchProviderRequirements } from "./searchRequirements";

export { isSearchConfigReady } from "./searchRequirements";

export type SearchRegionBadge = "国内直连" | "国际接口" | "免 Key 开源" | "自建/自定义";

export interface SearchProviderPreset {
  id: SearchProviderId;
  providerLabel: string;
  endpoint: string;
  requiresKey: boolean;
  requiresExtraParam?: boolean;
  extraParamLabel?: string;
  extraParamPlaceholder?: string;
  regionBadge: SearchRegionBadge;
  docsUrl: string;
  hint: string;
}

const providerDetails: Omit<SearchProviderPreset, "requiresKey" | "requiresExtraParam">[] = [
  {
    id: "bocha",
    providerLabel: "博查 AI 搜索",
    endpoint: "https://api.bochaai.com/v1/web-search",
    regionBadge: "国内直连",
    docsUrl: "https://open.bochaai.com/",
    hint: "国内网络直连，中文考研真题、高校官网简章与大纲召回率高",
  },
  {
    id: "baidu_qianfan",
    providerLabel: "百度千帆 AI 搜索",
    endpoint: "https://qianfan.baidubce.com/v2/ai_search/web_search",
    regionBadge: "国内直连",
    docsUrl: "https://cloud.baidu.com/doc/qianfan-api/s/Hm7u6w7m2",
    hint: "百度全网中文检索，适合查国内高校研究生院与考研经验贴",
  },
  {
    id: "tavily",
    providerLabel: "Tavily Search",
    endpoint: "https://api.tavily.com/search",
    regionBadge: "国际接口",
    docsUrl: "https://app.tavily.com/",
    hint: "面向学习与研发的 AI 搜索引擎，每月提供 1000 次免费额度",
  },
  {
    id: "serper",
    providerLabel: "Serper.dev (Google)",
    endpoint: "https://google.serper.dev/search",
    regionBadge: "国际接口",
    docsUrl: "https://serper.dev/",
    hint: "Google 实时检索，filetype:pdf 搜历年真题和官方大纲非常精准",
  },
  {
    id: "exa",
    providerLabel: "Exa 语义搜索",
    endpoint: "https://api.exa.ai/search",
    regionBadge: "国际接口",
    docsUrl: "https://dashboard.exa.ai/",
    hint: "语义理解能力强，适合检索高质量讲义、课程主页与专业课论文资料",
  },
  {
    id: "brave",
    providerLabel: "Brave Search",
    endpoint: "https://api.search.brave.com/res/v1/web/search",
    regionBadge: "国际接口",
    docsUrl: "https://api.search.brave.com/",
    hint: "独立网页索引，每月提供 2000 次免费查询额度",
  },
  {
    id: "google_cse",
    providerLabel: "Google Custom Search",
    endpoint: "https://www.googleapis.com/customsearch/v1",
    extraParamLabel: "搜索引擎 ID (cx)",
    extraParamPlaceholder: "输入 Programmable Search Engine cx 参数",
    regionBadge: "国际接口",
    docsUrl: "https://programmablesearchengine.google.com/",
    hint: "Google 官方自定义搜索接口，每日免费 100 次，可限定全网或高校域名",
  },
  {
    id: "searxng",
    providerLabel: "SearXNG 开源聚合",
    endpoint: "http://127.0.0.1:8080/search",
    regionBadge: "自建/自定义",
    docsUrl: "https://docs.searxng.org/",
    hint: "支持连接本地或自建 SearXNG 实例（format=json），无需商业 API Key",
  },
  {
    id: "github",
    providerLabel: "GitHub 开源考研库（免 Key）",
    endpoint: "https://api.github.com/search/repositories",
    regionBadge: "免 Key 开源",
    docsUrl: "https://github.com/settings/tokens",
    hint: "内置开箱即用，直接检索高 Star 开源真题、408/数学/专业课笔记仓库（填 Token 可提升并发限额）",
  },
  {
    id: "custom",
    providerLabel: "自定义兼容接口",
    endpoint: "",
    extraParamLabel: "附加请求头 / 参数备注（可选）",
    extraParamPlaceholder: "例如自定义认证头名称，留空默认使用 Bearer",
    regionBadge: "自建/自定义",
    docsUrl: "",
    hint: "支持 GET（URL 含 {query} 占位符）或 POST JSON { query, count }",
  },
];

export const SEARCH_PROVIDER_PRESETS: SearchProviderPreset[] = providerDetails.map((provider) => ({
  ...provider,
  ...searchProviderRequirements(provider.id),
}));

export function getSearchPreset(id: SearchProviderId): SearchProviderPreset {
  return SEARCH_PROVIDER_PRESETS.find((p) => p.id === id) ?? SEARCH_PROVIDER_PRESETS[8];
}

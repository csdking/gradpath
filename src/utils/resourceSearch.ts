import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../db/storage";
import type {
  AiConfig,
  MaterialType,
  SearchConfig,
  SearchProviderId,
  SearchResourceCategory,
  SearchYearRange,
  SubjectCategory,
} from "../types/study";
import { callAiJson, isAiReady } from "./aiClient";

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

export const SEARCH_PROVIDER_PRESETS: SearchProviderPreset[] = [
  {
    id: "bocha",
    providerLabel: "博查 AI 搜索",
    endpoint: "https://api.bochaai.com/v1/web-search",
    requiresKey: true,
    regionBadge: "国内直连",
    docsUrl: "https://open.bochaai.com/",
    hint: "国内网络直连，中文考研真题、高校官网简章与大纲召回率高",
  },
  {
    id: "baidu_qianfan",
    providerLabel: "百度千帆 AI 搜索",
    endpoint: "https://qianfan.baidubce.com/v2/ai_search/web_search",
    requiresKey: true,
    regionBadge: "国内直连",
    docsUrl: "https://cloud.baidu.com/doc/qianfan-api/s/Hm7u6w7m2",
    hint: "百度全网中文检索，适合查国内高校研究生院与考研经验贴",
  },
  {
    id: "tavily",
    providerLabel: "Tavily Search",
    endpoint: "https://api.tavily.com/search",
    requiresKey: true,
    regionBadge: "国际接口",
    docsUrl: "https://app.tavily.com/",
    hint: "面向学习与研发的 AI 搜索引擎，每月提供 1000 次免费额度",
  },
  {
    id: "serper",
    providerLabel: "Serper.dev (Google)",
    endpoint: "https://google.serper.dev/search",
    requiresKey: true,
    regionBadge: "国际接口",
    docsUrl: "https://serper.dev/",
    hint: "Google 实时检索，filetype:pdf 搜历年真题和官方大纲非常精准",
  },
  {
    id: "exa",
    providerLabel: "Exa 语义搜索",
    endpoint: "https://api.exa.ai/search",
    requiresKey: true,
    regionBadge: "国际接口",
    docsUrl: "https://dashboard.exa.ai/",
    hint: "语义理解能力强，适合检索高质量讲义、课程主页与专业课论文资料",
  },
  {
    id: "brave",
    providerLabel: "Brave Search",
    endpoint: "https://api.search.brave.com/res/v1/web/search",
    requiresKey: true,
    regionBadge: "国际接口",
    docsUrl: "https://api.search.brave.com/",
    hint: "独立网页索引，每月提供 2000 次免费查询额度",
  },
  {
    id: "google_cse",
    providerLabel: "Google Custom Search",
    endpoint: "https://www.googleapis.com/customsearch/v1",
    requiresKey: true,
    requiresExtraParam: true,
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
    requiresKey: false,
    regionBadge: "自建/自定义",
    docsUrl: "https://docs.searxng.org/",
    hint: "支持连接本地或自建 SearXNG 实例（format=json），无需商业 API Key",
  },
  {
    id: "github",
    providerLabel: "GitHub 开源考研库（免 Key）",
    endpoint: "https://api.github.com/search/repositories",
    requiresKey: false,
    regionBadge: "免 Key 开源",
    docsUrl: "https://github.com/settings/tokens",
    hint: "内置开箱即用，直接检索高 Star 开源真题、408/数学/专业课笔记仓库（填 Token 可提升并发限额）",
  },
  {
    id: "custom",
    providerLabel: "自定义兼容接口",
    endpoint: "",
    requiresKey: false,
    extraParamLabel: "附加请求头 / 参数备注（可选）",
    extraParamPlaceholder: "例如自定义认证头名称，留空默认使用 Bearer",
    regionBadge: "自建/自定义",
    docsUrl: "",
    hint: "支持 GET（URL 含 {query} 占位符）或 POST JSON { query, count }",
  },
];

export type TrustLevel = "official" | "trusted" | "community" | "general" | "low_trust";

export interface SearchResourceParams {
  subject: string;
  schoolName?: string;
  category: SearchResourceCategory;
  yearRange: SearchYearRange;
  preferPdf: boolean;
  onlyTrusted: boolean;
}

export interface SearchResourceResult {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  publishedAt?: string;
  trustLevel: TrustLevel;
  trustLabel: string;
  trustScore: number;
  trustReason: string;
  detectedYears: string[];
  fileBadge: "PDF" | "GitHub 仓库" | "视频" | "网页";
  inferredMaterialType: MaterialType;
  inferredSubjectCategory: SubjectCategory | "通用";
  stars?: number;
}

export interface ResourceSearchResponse {
  results: SearchResourceResult[];
  effectiveQuery: string;
  provider: SearchProviderId;
  providerLabel: string;
  filteredLowTrustCount: number;
  rawCount: number;
  elapsedMs: number;
  usedFallbackHint?: string;
}

export interface AuthorityQuickLink {
  id: string;
  title: string;
  sourceLabel: string;
  trustBadge: string;
  description: string;
  searchQuery: string;
  url: string;
}

export interface AiSearchDigest {
  summary: string;
  topPickIds: string[];
  studyAdvice: string;
}

interface ProxyHttpResponse {
  ok: boolean;
  status: number;
  body: string;
}

export interface FetchedPageTextResult {
  url: string;
  title: string;
  text: string;
  contentType: string;
  truncated: boolean;
}

export function getSearchPreset(id: SearchProviderId): SearchProviderPreset {
  return SEARCH_PROVIDER_PRESETS.find((p) => p.id === id) ?? SEARCH_PROVIDER_PRESETS[8];
}

export function isSearchConfigReady(config: SearchConfig): boolean {
  const preset = getSearchPreset(config.provider);
  if (!config.endpoint.trim()) return false;
  if (preset.requiresKey && !config.apiKey.trim()) return false;
  if (preset.requiresExtraParam && !config.extraParam.trim()) return false;
  return true;
}

function getTargetYearsList(yearRange: SearchYearRange): string[] {
  const nowYear = Math.max(2026, new Date().getFullYear());
  if (yearRange === "3y") {
    return [String(nowYear - 2), String(nowYear - 1), String(nowYear)];
  }
  if (yearRange === "5y") {
    return [
      String(nowYear - 4),
      String(nowYear - 3),
      String(nowYear - 2),
      String(nowYear - 1),
      String(nowYear),
    ];
  }
  return [];
}

const CATEGORY_QUERY_SUFFIX: Record<SearchResourceCategory, string> = {
  all: "考研 真题 资料",
  past_paper: "考研 历年真题 答案 解析",
  syllabus: "考研 招生简章 考试大纲 参考书目",
  notes: "考研 复习讲义 核心笔记 知识点",
  open_bank: "考研 题库 习题 刷题",
  video: "考研 课程 讲解 视频",
};

/** 构造针对不同搜索引擎优化的考研检索式 */
export function buildExamSearchQuery(
  params: SearchResourceParams,
  provider: SearchProviderId,
): string {
  const parts: string[] = [];
  const subjectClean = params.subject.trim();
  const schoolClean = (params.schoolName ?? "").trim();

  if (schoolClean) {
    parts.push(schoolClean);
  }
  if (subjectClean) {
    parts.push(subjectClean);
  }

  if (provider === "github") {
    // GitHub 搜索对中文多词空格和 site:/filetype: 兼容较弱，精简为高召回关键短语
    if (!/考研/.test(subjectClean)) {
      parts.push("考研");
    }
    if (params.category === "past_paper") parts.push("真题");
    else if (params.category === "syllabus") parts.push("大纲");
    else if (params.category === "notes") parts.push("笔记");
    else if (params.category === "open_bank") parts.push("题库");
    return parts.join(" ").trim();
  }

  parts.push(CATEGORY_QUERY_SUFFIX[params.category]);

  if (params.yearRange === "3y") {
    const yrs = getTargetYearsList("3y");
    parts.push(`(${yrs.join(" OR ")})`);
  } else if (params.yearRange === "5y") {
    const yrs = getTargetYearsList("5y");
    parts.push(`(${yrs.slice(1).join(" OR ")})`);
  }

  if (params.preferPdf && provider !== "exa") {
    parts.push("filetype:pdf");
  } else if (params.preferPdf) {
    parts.push("PDF");
  }

  if (
    params.onlyTrusted &&
    (provider === "serper" || provider === "google_cse" || provider === "searxng")
  ) {
    if (params.category === "syllabus") {
      parts.push("(site:edu.cn OR site:yz.chsi.com.cn)");
    }
  }

  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function normalizeUrlForDedup(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, "")}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

const LOW_TRUST_KEYWORDS = [
  "加微信",
  "加v",
  "扫码领",
  "扫码免费",
  "私信领",
  "保过班",
  "一对一辅导",
  "高价回收",
  "淘宝同款",
  "拼多多",
  "点击下载安装包",
  "vip专享解锁",
  "充值会员查看",
];

const LOW_TRUST_DOMAINS = [
  "doc88.com",
  "docin.com",
  "book118.com",
  "renrendoc.com",
  "max.book118.com",
  "taodocs.com",
  "wendangxiazai.com",
];

const OFFICIAL_DOMAIN_SUFFIXES = [
  ".edu.cn",
  "yz.chsi.com.cn",
  "chsi.com.cn",
  "neea.edu.cn",
  "moe.gov.cn",
];

const TRUSTED_OPEN_DOMAINS = [
  "github.com",
  "gitee.com",
  "icourse163.org",
  "xuetangx.com",
  "open.163.com",
  "cnki.net",
  "arxiv.org",
  "wanfangdata.com.cn",
  "openstax.org",
  "mit.edu",
];

const COMMUNITY_DOMAINS = [
  "zhihu.com",
  "zhuanlan.zhihu.com",
  "bilibili.com",
  "cnblogs.com",
  "juejin.cn",
  "csdn.net",
  "douban.com",
  "jianshu.com",
  "yuque.com",
];

function inferSubjectCategory(text: string): SubjectCategory | "通用" {
  const lower = text.toLowerCase();
  if (/政治|肖秀荣|腿姐|徐涛|101|马原|毛中特|史纲|思修/.test(lower)) return "政治";
  if (/英语|阅读|作文|长难句|201|204|单词|新东方|唐迟/.test(lower)) return "英语";
  if (/数学|高数|线代|概率论|301|302|303|396|汤家凤|张宇|李永乐|武忠祥/.test(lower)) {
    return "数学";
  }
  if (/专业课|408|431|333|311|312|数据结构|操作系统|组成原理|计网|金融|教育|法硕/.test(lower)) {
    return "专业课";
  }
  return "通用";
}

function inferMaterialType(
  title: string,
  snippet: string,
  url: string,
  requestedCategory: SearchResourceCategory,
): MaterialType {
  const combined = `${title} ${snippet} ${url}`.toLowerCase();
  if (/真题|试卷|试题|历年/.test(combined) || requestedCategory === "past_paper") {
    return "历年真题";
  }
  if (/大纲|招生简章|目录|参考书/.test(combined) || requestedCategory === "syllabus") {
    return "考试大纲";
  }
  if (/bilibili\.com|icourse163|xuetangx|视频|网课/.test(combined) || requestedCategory === "video") {
    return "网课视频";
  }
  if (/讲义|笔记|总结|知识点|教材/.test(combined) || requestedCategory === "notes") {
    return "教材讲义";
  }
  return "在线资源";
}

/** 对搜索结果进行可信度评分、防广告判定与元数据提取 */
export function evaluateResourceTrust(
  raw: {
    id: string;
    title: string;
    url: string;
    snippet: string;
    publishedAt?: string;
    stars?: number;
  },
  requestedCategory: SearchResourceCategory,
  subjectHint: string,
): SearchResourceResult {
  const domain = extractDomain(raw.url);
  const combinedText = `${raw.title} ${raw.snippet} ${raw.url}`.toLowerCase();

  const yearMatches = Array.from(
    new Set(
      `${raw.title} ${raw.snippet} ${raw.publishedAt ?? ""}`.match(/202[0-6]/g) ?? [],
    ),
  ).sort((a, b) => Number(b) - Number(a));

  let trustLevel: TrustLevel = "general";
  let trustLabel = "一般网页";
  let trustScore = 52;
  let trustReason = "普通互联网结果，建议核对出版年份与出处";

  const hitSpamWord = LOW_TRUST_KEYWORDS.find((kw) => combinedText.includes(kw.toLowerCase()));
  const hitLowDomain = LOW_TRUST_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));

  if (hitSpamWord || hitLowDomain) {
    trustLevel = "low_trust";
    trustLabel = "疑似引流/付费站";
    trustScore = 18;
    trustReason = hitLowDomain
      ? "文库付费/预览限流站点，完整下载体验较差"
      : `含引流或商业广告关键词（${hitSpamWord}）`;
  } else if (OFFICIAL_DOMAIN_SUFFIXES.some((s) => domain === s.replace(/^\./, "") || domain.endsWith(s))) {
    trustLevel = "official";
    trustLabel = "S 级 · 官方权威";
    trustScore = 96;
    trustReason = "来自高校或教育考试官方域名，权威性与准确性最高";
  } else if (TRUSTED_OPEN_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    trustLevel = "trusted";
    trustLabel = "A 级 · 开源/公开课";
    trustScore = raw.stars && raw.stars >= 100 ? 91 : 85;
    trustReason =
      domain === "github.com" || domain === "gitee.com"
        ? "开源代码/资料仓库，内容透明可核验，无强制引流"
        : "权威公开课或学术文献平台";
  } else if (COMMUNITY_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    trustLevel = "community";
    trustLabel = "B 级 · 优质社区";
    trustScore = 72;
    trustReason = "技术/考研社区整理内容，适合查备考经验与解析思路";
  }

  const isPdf = /\.pdf(\?|$)/i.test(raw.url) || /\[pdf\]|\bpdf\b/i.test(raw.title);
  const isGithub = domain === "github.com" || domain === "gitee.com";
  const isVideo = domain.includes("bilibili.com") || domain.includes("icourse163.org");

  const fileBadge: SearchResourceResult["fileBadge"] = isPdf
    ? "PDF"
    : isGithub
      ? "GitHub 仓库"
      : isVideo
        ? "视频"
        : "网页";

  // 近年真题加权
  if (yearMatches.some((y) => Number(y) >= 2024)) {
    trustScore = Math.min(100, trustScore + 4);
  }

  return {
    id: raw.id,
    title: raw.title.trim() || raw.url,
    url: raw.url.trim(),
    domain: domain || "未知域名",
    snippet: raw.snippet.trim() || "暂无摘要描述，可点击打开原网页查看详情。",
    publishedAt: raw.publishedAt,
    trustLevel,
    trustLabel,
    trustScore,
    trustReason,
    detectedYears: yearMatches,
    fileBadge,
    inferredMaterialType: inferMaterialType(
      raw.title,
      raw.snippet,
      raw.url,
      requestedCategory,
    ),
    inferredSubjectCategory: inferSubjectCategory(`${subjectHint} ${raw.title}`),
    stars: raw.stars,
  };
}

async function requestJsonViaRuntime(options: {
  method: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}): Promise<unknown> {
  const bodyStr =
    options.body !== undefined ? JSON.stringify(options.body) : undefined;
  const headers: Record<string, string> = {
    ...(options.headers ?? {}),
  };
  if (bodyStr && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
    headers["Content-Type"] = "application/json";
  }

  if (isTauriRuntime()) {
    const res = await invoke<ProxyHttpResponse>("http_proxy_request", {
      req: {
        method: options.method,
        url: options.url,
        headers,
        body: bodyStr ?? null,
        timeoutMs: options.timeoutMs ?? 18_000,
      },
    });
    if (!res.ok) {
      if (res.status === 403 && options.url.includes("api.github.com")) {
        throw new Error("GitHub 公共检索接口触发频率限制（403），可在「搜索 API 设置」填入 GitHub Token 或切换博查/Tavily");
      }
      throw new Error(`HTTP ${res.status}：${res.body.slice(0, 180) || "接口调用失败"}`);
    }
    try {
      return JSON.parse(res.body);
    } catch {
      throw new Error("接口返回内容不是合法的 JSON 格式");
    }
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), options.timeoutMs ?? 18_000);
  try {
    const resp = await fetch(options.url, {
      method: options.method,
      headers,
      body: bodyStr,
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      if (resp.status === 403 && options.url.includes("api.github.com")) {
        throw new Error("GitHub 未认证接口触发每分钟速率限制，请稍等片刻或在配置中填入 Token");
      }
      throw new Error(`HTTP ${resp.status}：${errText.slice(0, 180) || "接口返回异常"}`);
    }
    return await resp.json();
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("搜索请求超时，请检查网络连接或稍后重试");
    }
    if (err instanceof TypeError) {
      throw new Error(
        "浏览器预览模式下该搜索 API 可能拦截了跨域请求（CORS）；在打包后的桌面客户端内会自动通过内置代理正常直连，或请先切换为「GitHub 开源考研库（免 Key）」体验。",
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

interface RawSearchHit {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  stars?: number;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function pickStr(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

async function dispatchProviderSearch(
  config: SearchConfig,
  query: string,
  yearRange: SearchYearRange,
): Promise<RawSearchHit[]> {
  const count = Math.min(20, Math.max(3, config.maxResults || 12));
  const endpoint = config.endpoint.trim();
  const apiKey = config.apiKey.trim();

  switch (config.provider) {
    case "bocha": {
      const freshness =
        yearRange === "3y" || yearRange === "5y" ? "oneYear" : "noLimit";
      const data = await requestJsonViaRuntime({
        method: "POST",
        url: endpoint,
        headers: { Authorization: `Bearer ${apiKey}` },
        body: { query, freshness, summary: true, count },
      });
      const rec = asRecord(data);
      const innerData = asRecord(rec?.data) ?? rec;
      const webPages = asRecord(innerData?.webPages);
      const list = Array.isArray(webPages?.value)
        ? webPages.value
        : Array.isArray(innerData?.results)
          ? innerData.results
          : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["name", "title"]),
          url: pickStr(item, ["url", "link"]),
          snippet: pickStr(item, ["summary", "snippet", "description"]),
          publishedAt: pickStr(item, ["datePublished", "dateLastCrawled"]),
        }))
        .filter((h) => h.url);
    }

    case "baidu_qianfan": {
      const data = await requestJsonViaRuntime({
        method: "POST",
        url: endpoint,
        headers: { Authorization: `Bearer ${apiKey}` },
        body: {
          messages: [{ role: "user", content: query }],
          search_source: "baidu_search_v2",
          resource_type_filter: [{ type: "web", top_k: count }],
        },
      });
      const rec = asRecord(data);
      const inner = asRecord(rec?.data) ?? rec;
      const list = Array.isArray(inner?.references)
        ? inner.references
        : Array.isArray(inner?.results)
          ? inner.results
          : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title", "name"]),
          url: pickStr(item, ["url", "link"]),
          snippet: pickStr(item, ["content", "snippet", "summary"]),
          publishedAt: pickStr(item, ["date", "publish_time"]),
        }))
        .filter((h) => h.url);
    }

    case "tavily": {
      const data = await requestJsonViaRuntime({
        method: "POST",
        url: endpoint,
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        body: {
          api_key: apiKey,
          query,
          search_depth: "basic",
          max_results: count,
          include_answer: false,
        },
      });
      const rec = asRecord(data);
      const list = Array.isArray(rec?.results) ? rec.results : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title"]),
          url: pickStr(item, ["url"]),
          snippet: pickStr(item, ["content", "snippet"]),
          publishedAt: pickStr(item, ["published_date"]),
        }))
        .filter((h) => h.url);
    }

    case "serper": {
      const data = await requestJsonViaRuntime({
        method: "POST",
        url: endpoint,
        headers: { "X-API-KEY": apiKey },
        body: { q: query, gl: "cn", hl: "zh-cn", num: count },
      });
      const rec = asRecord(data);
      const list = Array.isArray(rec?.organic) ? rec.organic : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title"]),
          url: pickStr(item, ["link", "url"]),
          snippet: pickStr(item, ["snippet", "description"]),
          publishedAt: pickStr(item, ["date"]),
        }))
        .filter((h) => h.url);
    }

    case "exa": {
      const data = await requestJsonViaRuntime({
        method: "POST",
        url: endpoint,
        headers: { "x-api-key": apiKey },
        body: {
          query,
          numResults: count,
          type: "auto",
          contents: { text: { maxCharacters: 420 } },
        },
      });
      const rec = asRecord(data);
      const list = Array.isArray(rec?.results) ? rec.results : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title"]),
          url: pickStr(item, ["url"]),
          snippet:
            pickStr(item, ["text", "summary"]) ||
            (Array.isArray(item.highlights)
              ? item.highlights.filter((x): x is string => typeof x === "string").join(" ... ")
              : ""),
          publishedAt: pickStr(item, ["publishedDate"]),
        }))
        .filter((h) => h.url);
    }

    case "brave": {
      const sep = endpoint.includes("?") ? "&" : "?";
      const url = `${endpoint}${sep}q=${encodeURIComponent(query)}&count=${count}`;
      const data = await requestJsonViaRuntime({
        method: "GET",
        url,
        headers: {
          "X-Subscription-Token": apiKey,
          Accept: "application/json",
        },
      });
      const rec = asRecord(data);
      const web = asRecord(rec?.web);
      const list = Array.isArray(web?.results) ? web.results : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title"]),
          url: pickStr(item, ["url"]),
          snippet: pickStr(item, ["description", "snippet"]),
          publishedAt: pickStr(item, ["age", "page_age"]),
        }))
        .filter((h) => h.url);
    }

    case "google_cse": {
      const cx = config.extraParam.trim();
      if (!cx) {
        throw new Error("请先在「搜索 API 设置」中填写 Google Custom Search 的搜索引擎 ID (cx)");
      }
      const sep = endpoint.includes("?") ? "&" : "?";
      const url = `${endpoint}${sep}key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(query)}&num=${Math.min(10, count)}`;
      const data = await requestJsonViaRuntime({ method: "GET", url });
      const rec = asRecord(data);
      const list = Array.isArray(rec?.items) ? rec.items : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title"]),
          url: pickStr(item, ["link", "url"]),
          snippet: pickStr(item, ["snippet"]),
        }))
        .filter((h) => h.url);
    }

    case "searxng": {
      const sep = endpoint.includes("?") ? "&" : "?";
      const url = `${endpoint}${sep}q=${encodeURIComponent(query)}&format=json&language=zh-CN`;
      const headers: Record<string, string> = { Accept: "application/json" };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const data = await requestJsonViaRuntime({ method: "GET", url, headers });
      const rec = asRecord(data);
      const list = Array.isArray(rec?.results) ? rec.results : [];
      return list
        .slice(0, count)
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title"]),
          url: pickStr(item, ["url"]),
          snippet: pickStr(item, ["content", "snippet"]),
          publishedAt: pickStr(item, ["publishedDate"]),
        }))
        .filter((h) => h.url);
    }

    case "github": {
      const sep = endpoint.includes("?") ? "&" : "?";
      const url = `${endpoint}${sep}q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=${count}`;
      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
      };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const data = await requestJsonViaRuntime({ method: "GET", url, headers });
      const rec = asRecord(data);
      const list = Array.isArray(rec?.items) ? rec.items : [];
      return list
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => {
          const fullName = pickStr(item, ["full_name", "name"]);
          const desc = pickStr(item, ["description"]);
          const topics = Array.isArray(item.topics)
            ? item.topics.filter((t): t is string => typeof t === "string").slice(0, 5)
            : [];
          const stars =
            typeof item.stargazers_count === "number" ? item.stargazers_count : undefined;
          const updatedAt = pickStr(item, ["updated_at"]).slice(0, 10);
          return {
            title: fullName,
            url: pickStr(item, ["html_url", "url"]),
            snippet: [desc, topics.length ? `标签：${topics.join(" / ")}` : ""]
              .filter(Boolean)
              .join(" · "),
            publishedAt: updatedAt,
            stars,
          };
        })
        .filter((h) => h.url);
    }

    case "custom": {
      if (!endpoint) {
        throw new Error("请先在「搜索 API 设置」中填写自定义搜索接口地址");
      }
      const headers: Record<string, string> = { Accept: "application/json" };
      if (apiKey) {
        const customHeader = config.extraParam.trim();
        if (customHeader && !customHeader.includes(" ")) {
          headers[customHeader] = apiKey;
        } else {
          headers.Authorization = `Bearer ${apiKey}`;
        }
      }
      const isTemplateGet = endpoint.includes("{query}");
      const data = isTemplateGet
        ? await requestJsonViaRuntime({
            method: "GET",
            url: endpoint.replace(/\{query\}/g, encodeURIComponent(query)),
            headers,
          })
        : await requestJsonViaRuntime({
            method: "POST",
            url: endpoint,
            headers,
            body: { query, q: query, count },
          });
      const rec = asRecord(data);
      const candidates = Array.isArray(data)
        ? data
        : Array.isArray(rec?.results)
          ? rec.results
          : Array.isArray(rec?.items)
            ? rec.items
            : Array.isArray(rec?.data)
              ? rec.data
              : [];
      return candidates
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => ({
          title: pickStr(item, ["title", "name"]),
          url: pickStr(item, ["url", "link", "html_url"]),
          snippet: pickStr(item, ["snippet", "description", "content", "summary"]),
          publishedAt: pickStr(item, ["publishedAt", "date", "updated_at"]),
        }))
        .filter((h) => h.url);
    }
  }
}

/** 执行一次完整的多引擎搜索、可信度分级与去重排序 */
export async function executeResourceSearch(
  config: SearchConfig,
  params: SearchResourceParams,
): Promise<ResourceSearchResponse> {
  const startedAt = Date.now();
  const preset = getSearchPreset(config.provider);
  if (preset.requiresKey && !config.apiKey.trim()) {
    throw new Error(
      `「${config.providerLabel || preset.providerLabel}」尚未填写 API Key，请点击右上角「配置搜索 API」填入密钥，或先切到免 Key 的 GitHub 开源考研库体验。`,
    );
  }

  const effectiveQuery = buildExamSearchQuery(params, config.provider);
  if (!effectiveQuery) {
    throw new Error("请输入需要检索的考试科目或关键词");
  }

  const rawHits = await dispatchProviderSearch(config, effectiveQuery, params.yearRange);
  const dedupMap = new Map<string, SearchResourceResult>();

  rawHits.forEach((hit, idx) => {
    const key = normalizeUrlForDedup(hit.url);
    if (dedupMap.has(key)) return;
    const evaluated = evaluateResourceTrust(
      {
        id: `res-${idx}-${key.slice(0, 24)}`,
        title: hit.title,
        url: hit.url,
        snippet: hit.snippet,
        publishedAt: hit.publishedAt,
        stars: hit.stars,
      },
      params.category,
      params.subject,
    );
    dedupMap.set(key, evaluated);
  });

  const allEvaluated = Array.from(dedupMap.values());
  let filteredLowTrustCount = 0;
  const visible = allEvaluated
    .filter((item) => {
      if (params.onlyTrusted && (item.trustLevel === "low_trust" || item.trustLevel === "general")) {
        filteredLowTrustCount += 1;
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (params.preferPdf && a.fileBadge !== b.fileBadge) {
        if (a.fileBadge === "PDF") return -1;
        if (b.fileBadge === "PDF") return 1;
      }
      return b.trustScore - a.trustScore;
    });

  return {
    results: visible,
    effectiveQuery,
    provider: config.provider,
    providerLabel: config.providerLabel || preset.providerLabel,
    filteredLowTrustCount,
    rawCount: allEvaluated.length,
    elapsedMs: Date.now() - startedAt,
  };
}

/** 验证当前配置的搜索引擎接口是否连通 */
export async function testSearchConnection(config: SearchConfig): Promise<{
  ok: boolean;
  message: string;
  sampleCount?: number;
}> {
  const preset = getSearchPreset(config.provider);
  if (!config.endpoint.trim()) {
    return { ok: false, message: "请先填写 API Endpoint 地址" };
  }
  if (preset.requiresKey && !config.apiKey.trim()) {
    return { ok: false, message: `${preset.providerLabel} 需要先填写 API Key` };
  }
  if (preset.requiresExtraParam && !config.extraParam.trim()) {
    return { ok: false, message: `请填写 ${preset.extraParamLabel ?? "附加参数"}` };
  }

  try {
    const hits = await dispatchProviderSearch(
      { ...config, maxResults: 3 },
      config.provider === "github" ? "考研 408" : "考研 数学一 真题",
      "3y",
    );
    return {
      ok: true,
      sampleCount: hits.length,
      message:
        hits.length > 0
          ? `连接成功，测试查询返回 ${hits.length} 条可用结果`
          : "接口请求正常（返回 0 条结果，可检查搜索词或搜索引擎限制规则）",
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "连接测试失败",
    };
  }
}

/** 抓取网页正文，供一键送去「刷题题库」生成专属题目 */
export async function fetchResourcePageText(url: string): Promise<FetchedPageTextResult> {
  if (isTauriRuntime()) {
    return invoke<FetchedPageTextResult>("fetch_url_text", { url });
  }

  // 浏览器开发预览模式对 GitHub 仓库自动拉取 README.md（raw.githubusercontent.com 支持 CORS）
  const ghMatch = url.match(/^https?:\/\/github\.com\/([^/]+)\/([^/#?]+)/i);
  if (ghMatch) {
    const owner = ghMatch[1];
    const repo = ghMatch[2].replace(/\.git$/i, "");
    for (const branch of ["main", "master"]) {
      for (const file of ["README.md", "readme.md"]) {
        const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${file}`;
        try {
          const resp = await fetch(rawUrl);
          if (resp.ok) {
            const text = await resp.text();
            return {
              url,
              title: `${owner}/${repo} README`,
              text: text.slice(0, 18_000),
              contentType: "text/markdown",
              truncated: text.length > 18_000,
            };
          }
        } catch {
          // 尝试下一分支
        }
      }
    }
  }

  throw new Error(
    "浏览器预览模式无法直接抓取第三方网页正文（存在 CORS 限制）；在打包后的桌面客户端内可直接抓取任意网页正文，当前将自动带入标题与摘要供你补充。",
  );
}

/** 构造免 API Key 即可一键直达的权威来源检索链接 */
export function buildAuthorityQuickLinks(params: {
  subject: string;
  schoolName?: string;
  yearRange: SearchYearRange;
}): AuthorityQuickLink[] {
  const subject = params.subject.trim() || "考研专业课";
  const school = (params.schoolName ?? "").trim();
  const years = getTargetYearsList(params.yearRange);
  const yearToken = years.length > 0 ? years.slice(-2).join(" ") : "历年";
  const baseTarget = school ? `${school} ${subject}` : subject;

  const eduQuery = `${baseTarget} ${yearToken} 真题 OR 考试大纲 site:edu.cn`;
  const chsiQuery = `${baseTarget} 招生目录 考试科目 site:yz.chsi.com.cn`;
  const githubQuery = `${subject} 考研 真题 笔记`;
  const moocQuery = `${subject} 考研`;
  const biliQuery = `${baseTarget} 考研 真题讲解`;
  const zhihuQuery = `${baseTarget} ${yearToken} 考研 真题 复习资料 site:zhihu.com`;

  return [
    {
      id: "auth-edu",
      title: "高校官网真题 / 大纲 (.edu.cn)",
      sourceLabel: "S 级官方教育域名",
      trustBadge: "极高可信",
      description: "限定教育网域名检索招生简章、自命题大纲与官方样卷",
      searchQuery: eduQuery,
      url: `https://www.baidu.com/s?wd=${encodeURIComponent(eduQuery)}`,
    },
    {
      id: "auth-chsi",
      title: "研招网权威目录与科目核验",
      sourceLabel: "yz.chsi.com.cn",
      trustBadge: "官方平台",
      description: "核对官方专业代码、研究方向与初试统考/自命题科目",
      searchQuery: chsiQuery,
      url: `https://www.baidu.com/s?wd=${encodeURIComponent(chsiQuery)}`,
    },
    {
      id: "auth-github",
      title: "GitHub 开源真题与高星笔记仓",
      sourceLabel: "github.com",
      trustBadge: "免费开源",
      description: "直接按 Star 降序检索开源真题整理、错题集与复试经验",
      searchQuery: githubQuery,
      url: `https://github.com/search?q=${encodeURIComponent(githubQuery)}&type=repositories&s=stars&o=desc`,
    },
    {
      id: "auth-mooc",
      title: "中国大学 MOOC 官方公开课",
      sourceLabel: "icourse163.org",
      trustBadge: "高校名师",
      description: "免费观看各高校专业课国家精品课与配套讲义",
      searchQuery: moocQuery,
      url: `https://www.icourse163.org/search.htm?search=${encodeURIComponent(moocQuery)}`,
    },
    {
      id: "auth-bili",
      title: "B 站近几年真题精讲视频",
      sourceLabel: "bilibili.com",
      trustBadge: "免费课程",
      description: "检索近年逐题讲解视频与高分上岸经验复盘",
      searchQuery: biliQuery,
      url: `https://search.bilibili.com/all?keyword=${encodeURIComponent(biliQuery)}`,
    },
    {
      id: "auth-zhihu",
      title: "知乎精选经验与参考书避坑",
      sourceLabel: "zhihu.com",
      trustBadge: "经验精选",
      description: "定向过滤普通引流站，快速定位上岸学长经验贴",
      searchQuery: zhihuQuery,
      url: `https://www.baidu.com/s?wd=${encodeURIComponent(zhihuQuery)}`,
    },
  ];
}

/** 可选联动 AI 服务，对搜索结果进行去噪、推荐优先级排序与学习建议提炼 */
export async function summarizeSearchResultsWithAi(
  aiConfig: AiConfig,
  query: string,
  results: SearchResourceResult[],
): Promise<AiSearchDigest> {
  if (!isAiReady(aiConfig)) {
    throw new Error("尚未配置可用的 AI 大模型服务");
  }

  const compactItems = results.slice(0, 12).map((r) => ({
    id: r.id,
    title: r.title,
    domain: r.domain,
    trustLabel: r.trustLabel,
    years: r.detectedYears,
    snippet: r.snippet.slice(0, 180),
  }));

  const systemPrompt =
    "你是考研资料甄别与复习规划助手。请根据用户的搜索词和结果列表，甄别最具权威性、时效性且适合备考的资源，严禁编造列表之外的网址。严格输出 JSON：{\"summary\": string, \"topPickIds\": string[], \"studyAdvice\": string}";
  const userPrompt = `检索词：${query}\n候选结果：${JSON.stringify(compactItems)}`;

  const parsed = await callAiJson<Partial<AiSearchDigest>>(
    aiConfig,
    systemPrompt,
    userPrompt,
    24_000,
  );
  const validIds = new Set(results.map((r) => r.id));
  return {
    summary:
      typeof parsed.summary === "string" && parsed.summary.trim()
        ? parsed.summary.trim()
        : "已为你优先筛选出高可信度与近期年份的参考资料，建议优先核对官方大纲与高星开源仓。",
    topPickIds: Array.isArray(parsed.topPickIds)
      ? parsed.topPickIds.filter((id): id is string => typeof id === "string" && validIds.has(id)).slice(0, 4)
      : [],
    studyAdvice:
      typeof parsed.studyAdvice === "string" && parsed.studyAdvice.trim()
        ? parsed.studyAdvice.trim()
        : "建议先对照考试大纲确认考点范围，再用近 3 年真题限时套卷检验掌握度。",
  };
}

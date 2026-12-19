import { examSubjectLabel } from "../utils/examScheme";
import { fetchResourcePageText } from "../utils/resourcePageText";
import { OfficialPortalMenu } from "./OfficialPortalMenu";
import { readResourceSearchCache, saveResourceSearchCache } from "../utils/resourceSearchCache";
import {
  AlertCircle,
  BookmarkCheck,
  BookmarkPlus,
  Bot,
  Check,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Filter,
  Globe,
  History,
  Loader2,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { generateId, openExternalUrl } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import type {
  AiConfig,
  SearchConfig,
  SearchHistoryItem,
  SearchResourceCategory,
  SearchYearRange,
  StudyMaterial,
  SubjectCategory,
  SubjectItem,
} from "../types/study";
import { isAiReady } from "../utils/aiConfig";
import {
  buildAuthorityQuickLinks,
  buildExamSearchQuery,
  resolveSearchSchool,
  executeResourceSearch,
  summarizeSearchResultsWithAi,
  type AiSearchDigest,
  type ResourceSearchResponse,
  type SearchResourceResult,
  type TrustLevel,
} from "../utils/resourceSearch";
import { getSearchPreset, isSearchConfigReady } from "../utils/searchConfig";

export interface IncomingBankDraft {
  id: string;
  title: string;
  subjectCategory: SubjectCategory | "通用";
  referenceText: string;
  outlineText?: string;
}

/** 从网页或 Markdown 正文中提取章节与标题要点，便于直接用于抽题 */
function extractOutlineHintsFromText(rawText: string): string {
  const hints: string[] = [];
  const seen = new Set<string>();
  const lines = rawText.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let candidate = "";
    const mdMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (mdMatch) {
      candidate = mdMatch[1];
    } else if (/^(第[一二三四五六七八九十0-9]+[章节篇讲]|[一二三四五六七八九十]+[、.．])\s*.+/.test(trimmed)) {
      candidate = trimmed;
    }

    if (!candidate) continue;
    candidate = candidate
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[`*_~]/g, "")
      .trim();

    if (candidate.length < 2 || candidate.length > 60) continue;
    if (/^https?:\/\//i.test(candidate)) continue;
    if (seen.has(candidate)) continue;

    seen.add(candidate);
    hints.push(candidate);
    if (hints.length >= 12) break;
  }

  return hints.join("\n");
}

interface ResourceSearchViewProps {
  goalRevision: number;
  subjects: SubjectItem[];
  materials: StudyMaterial[];
  searchConfig: SearchConfig;
  searchHistory: SearchHistoryItem[];
  aiConfig: AiConfig;
  activeGoalInfo?: {
    universityName: string;
    majorName: string;
  } | null;
  pendingQuery?: {
    id: string;
    subject: string;
    schoolName?: string;
    category?: SearchResourceCategory;
  } | null;
  onConsumePendingQuery?: () => void;
  onOpenSearchConfig: () => void;
  onOpenAiConfig: () => void;
  onAddMaterialFromSearch: (material: StudyMaterial) => boolean;
  onSendToQuestionBank: (draft: IncomingBankDraft) => void;
  onRecordHistory: (item: SearchHistoryItem) => void;
  onClearHistory: () => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_OPTIONS: Array<{ value: SearchResourceCategory; label: string }> = [
  { value: "all", label: "全部资料" },
  { value: "past_paper", label: "历年真题" },
  { value: "syllabus", label: "大纲 / 简章" },
  { value: "notes", label: "讲义笔记" },
  { value: "open_bank", label: "开源题库" },
  { value: "video", label: "公开课视频" },
];

const YEAR_OPTIONS: Array<{ value: SearchYearRange; label: string }> = [
  { value: "3y", label: "近 3 年" },
  { value: "5y", label: "近 5 年" },
  { value: "all", label: "不限年份" },
];

const DEMO_SUBJECT_CHIPS = [
  "408 计算机学科专业基础",
  "数学一",
  "英语一",
  "431 金融学综合",
  "333 教育综合",
  "311 教育学专业基础",
];

const TRUST_BADGE_MAP: Record<TrustLevel, { cls: string }> = {
  official: { cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
  trusted: { cls: "bg-indigo-50 text-indigo-700 border border-indigo-200" },
  community: { cls: "bg-sky-50 text-sky-700 border border-sky-200" },
  general: { cls: "bg-slate-100 text-slate-600 border border-slate-200" },
  low_trust: { cls: "bg-rose-50 text-rose-700 border border-rose-200" },
};

export function ResourceSearchView({
  goalRevision,
  subjects,
  materials,
  searchConfig,
  searchHistory,
  aiConfig,
  activeGoalInfo,
  pendingQuery,
  onConsumePendingQuery,
  onOpenSearchConfig,
  onOpenAiConfig,
  onAddMaterialFromSearch,
  onSendToQuestionBank,
  onRecordHistory,
  onClearHistory,
  onNotify,
}: ResourceSearchViewProps) {
  const cache = readResourceSearchCache(goalRevision);
  const [subjectInput, setSubjectInput] = useState(
    cache?.subjectInput ??
      (subjects[0] ? examSubjectLabel(subjects[0]) : ""),
  );
  const [includeSchool, setIncludeSchool] = useState(
    cache?.includeSchool ?? false,
  );
  const [explicitSchool, setExplicitSchool] = useState(cache?.explicitSchool);
  const searchRequest = useRef(0);
  const aiDigestRequest = useRef(0);
  const extractionRequest = useRef(0);
  useLayoutEffect(() => () => {
    searchRequest.current++;
    aiDigestRequest.current++;
    extractionRequest.current++;
  }, []);

  const [category, setCategory] = useState<SearchResourceCategory>(
    cache?.category ?? "past_paper",
  );
  const [yearRange, setYearRange] = useState<SearchYearRange>(
    cache?.yearRange ?? "3y",
  );
  const [onlyTrusted, setOnlyTrusted] = useState(
    cache?.onlyTrusted ?? searchConfig.onlyTrustedDefault,
  );
  const [preferPdf, setPreferPdf] = useState(
    cache?.preferPdf ?? searchConfig.preferPdfDefault,
  );

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [response, setResponse] = useState<ResourceSearchResponse | null>(
    cache?.response ?? null,
  );

  const [aiDigest, setAiDigest] = useState<AiSearchDigest | null>(
    cache?.aiDigest ?? null,
  );
  const [summarizingAi, setSummarizingAi] = useState(false);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [copiedQueryId, setCopiedQueryId] = useState<string | null>(null);

  const activePreset = getSearchPreset(searchConfig.provider);
  const configReady = isSearchConfigReady(searchConfig);
  const aiReady = isAiReady(aiConfig);

  useEffect(() => {
    saveResourceSearchCache({
      goalRevision,
      subjectInput,
      includeSchool,
      explicitSchool,
      category,
      yearRange,
      onlyTrusted,
      preferPdf,
      response,
      aiDigest,
    });
  }, [
    goalRevision,
    subjectInput,
    includeSchool,
    explicitSchool,
    category,
    yearRange,
    onlyTrusted,
    preferPdf,
    response,
    aiDigest,
  ]);

  const savedUrlSet = useMemo(() => {
    return new Set(materials.map((m) => m.location.trim().toLowerCase()));
  }, [materials]);

  const schoolNameForQuery =
    resolveSearchSchool(explicitSchool, includeSchool, activeGoalInfo?.universityName);

  const previewQuery = useMemo(() => {
    return buildExamSearchQuery(
      {
        subject: subjectInput || "考研真题",
        schoolName: schoolNameForQuery,
        category,
        yearRange,
        preferPdf,
        onlyTrusted,
      },
      searchConfig.provider,
    );
  }, [
    subjectInput,
    schoolNameForQuery,
    category,
    yearRange,
    preferPdf,
    onlyTrusted,
    searchConfig.provider,
  ]);

  const authorityLinks = useMemo(
    () =>
      buildAuthorityQuickLinks({
        subject: subjectInput || (subjects[0]?.name ?? "考研专业课"),
        schoolName: schoolNameForQuery,
        yearRange,
      }),
    [subjectInput, subjects, schoolNameForQuery, yearRange],
  );

  const runSearch = async (
    overrideSubject?: string,
    overrideCat?: SearchResourceCategory,
    overrideSchool?: string,
    overrideYearRange?: SearchYearRange,
  ) => {
    const querySubject = (overrideSubject ?? subjectInput).trim();
    if (!querySubject) {
      setSearchError("请先输入要查找真题或资料的考试科目（如：408、数学一、431 金融学综合）");
      return;
    }

    const request = ++searchRequest.current;
    aiDigestRequest.current++;
    setSummarizingAi(false);
    setSearching(true);
    setSearchError(null);
    setAiDigest(null);

    const catToUse = overrideCat ?? category;
    const schoolToUse = resolveSearchSchool(overrideSchool ?? explicitSchool, includeSchool, activeGoalInfo?.universityName);
    const yearsToUse = overrideYearRange ?? yearRange;

    try {
      const res = await executeResourceSearch(searchConfig, {
        subject: querySubject,
        schoolName: schoolToUse,
        category: catToUse,
        yearRange: yearsToUse,
        preferPdf,
        onlyTrusted,
      });
      if (request !== searchRequest.current) return;
      setResponse(res);
      onRecordHistory({
        id: generateId("sh"),
        query: res.effectiveQuery,
        subjectName: querySubject,
        schoolName: schoolToUse,
        category: catToUse,
        yearRange: yearsToUse,
        provider: searchConfig.provider,
        resultCount: res.results.length,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      if (request === searchRequest.current) setSearchError(err instanceof Error ? err.message : "搜索请求发生异常");
    } finally {
      if (request === searchRequest.current) setSearching(false);
    }
  };

  // Dispatch after the mount effect settles so Strict Mode cannot submit twice.
  useEffect(() => {
    if (!pendingQuery) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const nextSubject = pendingQuery.subject;
      const nextCat = pendingQuery.category ?? "past_paper";
      const nextSchool = pendingQuery.schoolName?.trim() ?? "";
      setSubjectInput(nextSubject);
      setExplicitSchool(nextSchool);
      setIncludeSchool(false);
      setCategory(nextCat);
      onConsumePendingQuery?.();
      void runSearch(nextSubject, nextCat, nextSchool);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuery?.id]);

  const handleSaveToMaterials = (item: SearchResourceResult) => {
    const mat: StudyMaterial = {
      id: generateId("mat"),
      title: item.title,
      subjectCategory: item.inferredSubjectCategory,
      type: item.inferredMaterialType,
      status: "未开始",
      progress: 0,
      location: item.url,
      starred: item.trustLevel === "official" || item.trustLevel === "trusted",
      tags: Array.from(
        new Set([
          item.fileBadge,
          ...item.detectedYears.slice(0, 2),
          item.trustLevel === "official" ? "官方来源" : "全网检索",
        ]),
      ),
      note: `[${item.trustLabel}] ${item.snippet.slice(0, 180)}`,
      updatedAt: getTodayStr(),
    };
    const added = onAddMaterialFromSearch(mat);
    if (!added) {
      onNotify("该资料链接已存在于学习资料库中");
    }
  };

  const handleExtractToBank = async (item: SearchResourceResult) => {
    const request = ++extractionRequest.current;
    setExtractingId(item.id);
    try {
      const page = await fetchResourcePageText(item.url);
      if (request !== extractionRequest.current) return;
      const textBody = page.text.trim();
      if (!textBody) {
        throw new Error("未从页面提取到有效文本，已为你带入标题与摘要");
      }
      const extractedOutline = extractOutlineHintsFromText(textBody);
      onSendToQuestionBank({
        id: generateId("draft"),
        title: `${item.title.slice(0, 36)} · 搜题出题`,
        subjectCategory: item.inferredSubjectCategory,
        referenceText: `来源网址：${item.url}\n网页标题：${page.title || item.title}\n\n${textBody}`,
        outlineText: extractedOutline || `${item.title}\n${item.snippet.slice(0, 80)}`,
      });
      onNotify("已抓取网页正文并自动填入题库生成区");
    } catch (err) {
      if (request !== extractionRequest.current) return;
      // 若是 PDF 或浏览器跨域受限，使用标题+摘要作为兜底草稿送过去，让用户可直接补充后出题
      const fallbackMsg = err instanceof Error ? err.message : "抓取失败";
      onSendToQuestionBank({
        id: generateId("draft"),
        title: `${item.title.slice(0, 36)} · 搜题出题`,
        subjectCategory: item.inferredSubjectCategory,
        referenceText: `来源网址：${item.url}\n标题：${item.title}\n摘要：${item.snippet}\n\n（注：${fallbackMsg}，可在此粘贴大纲要点或打开原链接复制真题文本后直接出题）`,
        outlineText: item.title,
      });
      onNotify(fallbackMsg);
    } finally {
      if (request === extractionRequest.current) setExtractingId(null);
    }
  };

  const handleRunAiDigest = async () => {
    if (!aiReady) {
      onOpenAiConfig();
      return;
    }
    if (searching || !response || response.results.length === 0) return;
    const request = ++aiDigestRequest.current;
    setSummarizingAi(true);
    try {
      const digest = await summarizeSearchResultsWithAi(
        aiConfig,
        response.effectiveQuery,
        response.results,
      );
      if (request === aiDigestRequest.current) setAiDigest(digest);
    } catch (err) {
      if (request === aiDigestRequest.current) onNotify(err instanceof Error ? err.message : "AI 结果整理失败");
    } finally {
      if (request === aiDigestRequest.current) setSummarizingAi(false);
    }
  };

  const handleCopyQuery = async (id: string, q: string) => {
    try {
      await navigator.clipboard.writeText(q);
      setCopiedQueryId(id);
      setTimeout(() => setCopiedQueryId((c) => (c === id ? null : c)), 1800);
    } catch {
      onNotify("复制失败，请手动选中复制");
    }
  };

  const trustStats = useMemo(() => {
    if (!response) return null;
    let official = 0;
    let trusted = 0;
    let community = 0;
    for (const r of response.results) {
      if (r.trustLevel === "official") official += 1;
      else if (r.trustLevel === "trusted") trusted += 1;
      else if (r.trustLevel === "community") community += 1;
    }
    return { official, trusted, community };
  }, [response]);

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题与引擎状态 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            全网真题与资料搜索
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            输入需要学习的科目自动检索近年真题、大纲与高星开源笔记，过滤引流广告并一键入库或生成刷题练习
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                configReady ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            <span className="font-medium text-slate-500">当前引擎：</span>
            <span className="font-semibold text-slate-800">
              {searchConfig.providerLabel || activePreset.providerLabel}
            </span>
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
              {activePreset.regionBadge}
            </span>
          </div>

          <OfficialPortalMenu />
          <button
            type="button"
            onClick={onOpenSearchConfig}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Settings2 className="h-3.5 w-3.5" />
            切换 / 配置搜索 API
          </button>
        </div>
      </div>

      {/* 主搜索表单卡 */}
      <div className="mt-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        {/* 个性化快捷科目带入 */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">
            {subjects.length > 0 ? "我的考试科目：" : "热门考研科目示例："}
          </span>
          {subjects.length > 0
            ? subjects.map((sub) => {
                const label = examSubjectLabel(sub);
                const active = subjectInput.trim() === label;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => {
                      setSubjectInput(label);
                      void runSearch(label);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                    }`}
                  >
                    {label}
                  </button>
                );
              })
            : DEMO_SUBJECT_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setSubjectInput(chip);
                    void runSearch(chip);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    subjectInput.trim() === chip
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                  }`}
                >
                  {chip}
                </button>
              ))}

          {explicitSchool && (
            <span className="ml-auto inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs text-indigo-800">
              限校：{explicitSchool}
              <button type="button" onClick={() => { setExplicitSchool(undefined); setIncludeSchool(false); }} className="underline">
                清除限校
              </button>
            </span>
          )}
          {activeGoalInfo?.universityName && (
            <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-800">
              <input
                type="checkbox"
                checked={includeSchool && !explicitSchool}
                onChange={(e) => { setExplicitSchool(undefined); setIncludeSchool(e.target.checked); }}
                className="h-3.5 w-3.5 rounded border-indigo-300 text-indigo-600"
              />
              附带目标院校「{activeGoalInfo.universityName}」搜自命题真题
            </label>
          )}
        </div>

        {/* 主输入框 */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="mt-3.5 flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={subjectInput}
              onChange={(e) => setSubjectInput(e.target.value)}
              placeholder="输入要查找的考试科目，例如：408 计算机学科专业基础 / 数学一 / 431 金融学综合 / 821 数据结构"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-4 pl-10 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {searching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            {searching ? "正在全网检索..." : "立即检索资料"}
          </button>
        </form>

        {/* 过滤维度栏 */}
        <div className="mt-3.5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3.5">
          {/* 资料类型 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setCategory(opt.value)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  category === opt.value
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-slate-200 hidden sm:block" />

          {/* 年份范围 */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
            {YEAR_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setYearRange(opt.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  yearRange === opt.value
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* 开关项 */}
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={onlyTrusted}
                onChange={(e) => setOnlyTrusted(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
              />
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              仅看高可信源（屏蔽广告/文库）
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={preferPdf}
                onChange={(e) => setPreferPdf(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
              />
              <FileText className="h-3.5 w-3.5 text-rose-500" />
              优先 PDF
            </label>
          </div>
        </div>

        {/* 实际检索词预览 */}
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
          <span className="truncate">
            <Filter className="mr-1 inline h-3 w-3 text-slate-400" />
            智能检索词预览：<code className="font-mono text-slate-700">{previewQuery}</code>
          </span>
          {!configReady && (
            <button
              type="button"
              onClick={onOpenSearchConfig}
              className="shrink-0 font-semibold text-amber-700 hover:underline"
            >
              当前引擎缺少必填 Key，点此配置 →
            </button>
          )}
        </div>
      </div>

      {/* 主体两栏布局 */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 左侧主结果区 (2 列) */}
        <div className="space-y-4 lg:col-span-2">
          {searchError && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="space-y-1.5">
                <div className="font-semibold">未能完成检索</div>
                <p className="leading-relaxed">{searchError}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenSearchConfig}
                    className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700"
                  >
                    检查 / 切换搜索 API
                  </button>
                  <span className="text-[11px] text-rose-600">
                    也可直接使用右侧「免 Key 权威源一键直达」快速打开高校官网与高星开源仓
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 空态引导 */}
          {!response && !searching && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                <Globe className="h-6 w-6" />
              </div>
              <h3 className="mt-3 text-base font-bold text-slate-900">
                输入科目，实时全网检索近年真题与开源学习资料
              </h3>
              <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500">
                当前默认已启用免 Key 的「GitHub 开源考研库」；点击右上角可随时接入{" "}
                <strong>博查 AI、百度千帆、Tavily、Serper、Exa、Brave、Google、SearXNG</strong> 等全网搜索引擎。
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void runSearch(subjectInput || "408 计算机")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Search className="h-3.5 w-3.5" />
                  立即用当前科目试搜一次
                </button>
                <button
                  type="button"
                  onClick={onOpenSearchConfig}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Settings2 className="h-3.5 w-3.5 text-indigo-600" />
                  配置商业全网搜索 API
                </button>
              </div>
            </div>
          )}

          {/* 加载中骨架 */}
          {searching && (
            <div className="space-y-3">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5"
                >
                  <div className="h-4 w-1/3 rounded bg-slate-200" />
                  <div className="mt-3 h-5 w-3/4 rounded bg-slate-200" />
                  <div className="mt-2 h-3.5 w-full rounded bg-slate-100" />
                  <div className="mt-1.5 h-3.5 w-2/3 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          )}

          {/* 搜索结果列表 */}
          {response && !searching && (
            <>
              {/* 摘要栏 */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>
                    共返回{" "}
                    <strong className="text-slate-900">{response.results.length}</strong> 条结果
                  </span>
                  <span className="text-slate-300">·</span>
                  <span>耗时 {response.elapsedMs} ms</span>
                  {trustStats && (
                    <>
                      {trustStats.official > 0 && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                          官方权威 {trustStats.official}
                        </span>
                      )}
                      {trustStats.trusted > 0 && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                          开源/公开课 {trustStats.trusted}
                        </span>
                      )}
                      {trustStats.community > 0 && (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">
                          社区经验 {trustStats.community}
                        </span>
                      )}
                    </>
                  )}
                  {response.filteredLowTrustCount > 0 && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                      已过滤 {response.filteredLowTrustCount} 条普通/疑似引流结果
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {response.results.length > 0 && (
                    <button
                      type="button"
                      disabled={searching || summarizingAi}
                      onClick={() => void handleRunAiDigest()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
                    >
                      {summarizingAi ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Bot className="h-3.5 w-3.5" />
                      )}
                      {aiReady ? "AI 筛选推荐优先看" : "配置 AI 自动整理"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      searchRequest.current++;
                      aiDigestRequest.current++;
                      setSearching(false);
                      setSummarizingAi(false);
                      setResponse(null);
                      setAiDigest(null);
                      setSearchError(null);
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
                  >
                    清空结果
                  </button>
                </div>
              </div>

              {/* AI 精选推荐卡 */}
              {aiDigest && (
                <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 to-white p-4 shadow-xs">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800">
                    <Sparkles className="h-4 w-4 text-indigo-600" />
                    AI 资料甄别与备考建议
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    {aiDigest.summary}
                  </p>
                  <p className="mt-1 text-xs font-medium text-indigo-700">
                    复习建议：{aiDigest.studyAdvice}
                  </p>
                </div>
              )}

              {response.results.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                  <p className="text-sm font-semibold text-slate-800">
                    当前条件下暂无匹配结果
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    可尝试：1）关闭「仅看高可信源」或「优先 PDF」；2）将年份改为「不限年份」；3）精简关键词（如只输入「408」或「数据结构」）。
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {response.results.map((item) => {
                    const alreadySaved = savedUrlSet.has(item.url.trim().toLowerCase());
                    const isAiTop = aiDigest?.topPickIds.includes(item.id);
                    const isExtracting = extractingId === item.id;
                    return (
                      <article
                        key={item.id}
                        className={`rounded-2xl border bg-white p-4 shadow-xs transition hover:border-indigo-200 ${
                          isAiTop ? "border-indigo-300 ring-1 ring-indigo-200" : "border-slate-200/80"
                        }`}
                      >
                        {/* 顶栏徽章 */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              TRUST_BADGE_MAP[item.trustLevel].cls
                            }`}
                            title={item.trustReason}
                          >
                            {item.trustLabel}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                            {item.fileBadge}
                          </span>
                          {item.detectedYears.slice(0, 3).map((yr) => (
                            <span
                              key={yr}
                              className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700"
                            >
                              {yr}
                            </span>
                          ))}
                          {typeof item.stars === "number" && (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                              <Star className="h-3 w-3 text-amber-500" />
                              {item.stars}
                            </span>
                          )}
                          {isAiTop && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                              <Sparkles className="h-2.5 w-2.5" />
                              AI 重点推荐
                            </span>
                          )}
                          <span className="ml-auto text-[11px] text-slate-400">
                            {item.domain}
                          </span>
                        </div>

                        {/* 标题 */}
                        <h3 className="mt-2">
                          <button
                            type="button"
                            onClick={() => void openExternalUrl(item.url)}
                            className="text-left text-sm font-bold text-slate-900 transition hover:text-indigo-600"
                          >
                            {item.title}
                          </button>
                        </h3>

                        {/* 摘要 */}
                        <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
                          {item.snippet}
                        </p>

                        {/* 可信度依据 & 操作栏 */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                          <span className="text-[11px] text-slate-400">
                            {item.trustReason}
                            {item.publishedAt ? ` · ${item.publishedAt}` : ""}
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void openExternalUrl(item.url)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <ExternalLink className="h-3 w-3" />
                              打开网页
                            </button>

                            <button
                              type="button"
                              disabled={alreadySaved}
                              onClick={() => handleSaveToMaterials(item)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                                alreadySaved
                                  ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                              }`}
                            >
                              {alreadySaved ? (
                                <>
                                  <BookmarkCheck className="h-3 w-3" />
                                  已在资料库
                                </>
                              ) : (
                                <>
                                  <BookmarkPlus className="h-3 w-3" />
                                  收进资料库
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isExtracting}
                              onClick={() => void handleExtractToBank(item)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-60"
                            >
                              {isExtracting ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Wand2 className="h-3 w-3" />
                              )}
                              {isExtracting ? "抓取中..." : "抓正文去出题"}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* 右侧：免 Key 权威源一键直达 + 最近检索历史 */}
        <aside className="space-y-5">
          {/* 免 Key 权威源一键直达 */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                免 API 权威源一键直达
              </h3>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              无需配置商业 Key，自动按「{subjectInput || "当前科目"}」拼接防广告高级检索式直达官网、GitHub 与公开课平台
            </p>

            <div className="mt-3 space-y-2.5">
              {authorityLinks.map((link) => (
                <div
                  key={link.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 transition hover:border-indigo-200"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{link.title}</span>
                    <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                      {link.trustBadge}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{link.description}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyQuery(link.id, link.searchQuery)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600"
                    >
                      {copiedQueryId === link.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          已复制检索式
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          复制检索式
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openExternalUrl(link.url)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                    >
                      打开检索
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 最近搜索历史 */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-bold text-slate-900">最近搜索记录</h3>
              </div>
              {searchHistory.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3 w-3" />
                  清空
                </button>
              )}
            </div>

            {searchHistory.length === 0 ? (
              <p className="mt-2.5 text-xs text-slate-400">
                暂无搜索记录，发起搜索后会自动保留最近检索条件。
              </p>
            ) : (
              <div className="mt-2.5 space-y-1.5">
                {searchHistory.slice(0, 8).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setSubjectInput(h.subjectName);
                      setCategory(h.category);
                      setYearRange(h.yearRange);
                      setExplicitSchool(h.schoolName);
                      if (h.schoolName !== undefined) setIncludeSchool(false);
                      const school = resolveSearchSchool(h.schoolName, includeSchool, activeGoalInfo?.universityName);
                      void runSearch(h.subjectName, h.category, school, h.yearRange);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-left transition hover:border-indigo-200 hover:bg-indigo-50/50"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-800">
                        {h.subjectName}
                      </div>
                      <div className="truncate text-[10px] text-slate-400">
                        {getSearchPreset(h.provider).providerLabel} · {h.resultCount} 条结果
                      </div>
                    </div>
                    <Search className="ml-2 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

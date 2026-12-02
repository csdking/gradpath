import {
  AlertTriangle,
  Award,
  Bot,
  Building2,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FolderPlus,
  Globe,
  Loader2,
  Mail,
  MessageSquareText,
  Search,
  Sparkles,
  Target,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { CatalogUniversityEntry } from "../db/chinaUniversityCatalog";
import { openExternalUrl } from "../db/storage";
import type {
  ActiveGoalLink,
  AiConfig,
  PastPaperRecord,
  RetestChecklistItem,
  RetestPrepState,
  SearchResourceCategory,
  UserProfile,
} from "../types/study";
import type { RegionZone, University } from "../types/university";
import { callAiJson, isAiReady } from "../utils/aiClient";
import {
  ADJUSTMENT_RULES,
  evaluatePreliminaryScore,
  generateEnglishIntroTemplate,
  generateMentorEmailTemplate,
  inferDisciplineKeyFromMajorCode,
  NATIONAL_SCORE_LINES,
  RETEST_INTERVIEW_FAQS,
  searchAdjustmentCandidates,
} from "../utils/retestAdvisor";
import { UniversityLogo } from "./UniversityLogo";

interface RetestPrepViewProps {
  retestPrep: RetestPrepState;
  activeGoal: ActiveGoalLink | null;
  universities: University[];
  pastPapers: PastPaperRecord[];
  userProfile: UserProfile;
  aiConfig: AiConfig;
  onChangeRetestPrep: (next: RetestPrepState) => void;
  onAddCatalogUniversity: (entry: CatalogUniversityEntry) => void;
  onSearchResources: (
    query: string,
    schoolName?: string,
    category?: SearchResourceCategory,
  ) => void;
  onOpenGoalUniversity: (universityId: string) => void;
  onPushRetestChecklistToSchedule?: (items: RetestChecklistItem[]) => void;
  onNotify: (msg: string) => void;
}

type RetestSubTab = "score" | "materials" | "adjustment";

const CHECKLIST_CATEGORIES = [
  "资格证件",
  "联系导师",
  "面试与专业课",
  "调剂预案",
] as const;

export function RetestPrepView({
  retestPrep,
  activeGoal,
  universities,
  pastPapers,
  userProfile,
  aiConfig,
  onChangeRetestPrep,
  onAddCatalogUniversity,
  onSearchResources,
  onOpenGoalUniversity,
  onPushRetestChecklistToSchedule,
  onNotify,
}: RetestPrepViewProps) {
  const [subTab, setSubTab] = useState<RetestSubTab>("score");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [polishingTarget, setPolishingTarget] = useState<"email" | "intro" | null>(
    null,
  );

  // 调剂检索条件
  const [adjKeyword, setAdjKeyword] = useState("");
  const [adjRegion, setAdjRegion] = useState<"all" | RegionZone>("all");
  const [adjTier, setAdjTier] = useState<"all" | "985_211" | "ordinary">("all");

  const aiReady = useMemo(() => isAiReady(aiConfig), [aiConfig]);

  const goalPair = useMemo(() => {
    if (!activeGoal) return null;
    const univ = universities.find((u) => u.id === activeGoal.universityId);
    const major = univ?.majors.find((m) => m.id === activeGoal.majorId);
    if (!univ || !major) return null;
    return { univ, major };
  }, [activeGoal, universities]);

  const inferredDisciplineKey = useMemo(
    () => inferDisciplineKeyFromMajorCode(goalPair?.major.code),
    [goalPair?.major.code],
  );

  const effectiveDisciplineKey =
    retestPrep.disciplineKey || inferredDisciplineKey;

  const inferredLineLabel = useMemo(() => {
    const found = NATIONAL_SCORE_LINES.find(
      (l) => l.disciplineKey === inferredDisciplineKey,
    );
    return found ? found.label.split("（")[0] : inferredDisciplineKey;
  }, [inferredDisciplineKey]);

  const selectedLine = useMemo(
    () =>
      NATIONAL_SCORE_LINES.find((l) => l.disciplineKey === effectiveDisciplineKey) ??
      NATIONAL_SCORE_LINES[0],
    [effectiveDisciplineKey],
  );

  const scoreEval = useMemo(
    () =>
      evaluatePreliminaryScore({
        disciplineKey: effectiveDisciplineKey,
        politics: retestPrep.politicsScore,
        english: retestPrep.englishScore,
        pro1: retestPrep.pro1Score,
        pro2: retestPrep.pro2Score,
        targetUniv: goalPair?.univ,
        targetMajor: goalPair?.major,
      }),
    [effectiveDisciplineKey, goalPair, retestPrep],
  );

  const latestMockBySubject = useMemo(() => {
    if (pastPapers.length === 0) return null;
    const sorted = [...pastPapers].sort((a, b) => b.date.localeCompare(a.date));
    const pick = (cat: PastPaperRecord["subjectCategory"]) =>
      sorted.find((p) => p.subjectCategory === cat) ?? null;
    const politicsRec = pick("政治");
    const englishRec = pick("英语");
    const mathRec = pick("数学");
    const majorRec = pick("专业课");
    const count = [politicsRec, englishRec, mathRec, majorRec].filter(Boolean).length;
    if (count === 0) return null;
    const scaleToFull = (rec: PastPaperRecord | null, stdFull: number): number | null => {
      if (!rec) return null;
      if (rec.fullScore > 0 && rec.fullScore !== stdFull) {
        return Math.round((rec.score / rec.fullScore) * stdFull);
      }
      return rec.score;
    };
    return {
      politics: scaleToFull(politicsRec, 100),
      english: scaleToFull(englishRec, 100),
      math: scaleToFull(mathRec, 150),
      major: scaleToFull(majorRec, 150),
      count,
    };
  }, [pastPapers]);

  const checklistDoneCount = retestPrep.checklist.filter((c) => c.done).length;
  const checklistPct =
    retestPrep.checklist.length > 0
      ? Math.round((checklistDoneCount / retestPrep.checklist.length) * 100)
      : 0;

  const existingUnivNameSet = useMemo(
    () => new Set(universities.map((u) => u.name.trim())),
    [universities],
  );

  const adjustmentCandidates = useMemo(
    () =>
      searchAdjustmentCandidates({
        keyword: adjKeyword,
        regionFilter: adjRegion,
        tierFilter: adjTier,
        excludeNames: goalPair ? [goalPair.univ.name] : [],
        limit: 24,
      }),
    [adjKeyword, adjRegion, adjTier, goalPair],
  );

  const handleScoreField = (
    field: "politicsScore" | "englishScore" | "pro1Score" | "pro2Score",
    raw: string,
    maxScore: number,
  ) => {
    if (raw.trim() === "") {
      onChangeRetestPrep({ ...retestPrep, [field]: null });
      return;
    }
    const num = Number(raw);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(0, Math.min(maxScore, Math.round(num)));
    onChangeRetestPrep({ ...retestPrep, [field]: clamped });
  };

  const handleImportFromMock = () => {
    if (!latestMockBySubject) return;
    onChangeRetestPrep({
      ...retestPrep,
      politicsScore: latestMockBySubject.politics ?? retestPrep.politicsScore,
      englishScore: latestMockBySubject.english ?? retestPrep.englishScore,
      pro1Score: latestMockBySubject.math ?? retestPrep.pro1Score,
      pro2Score: latestMockBySubject.major ?? retestPrep.pro2Score,
    });
    onNotify("已按标准满分折算带入最近各科真题/模考台账分数");
  };

  const handleToggleChecklist = (id: string) => {
    onChangeRetestPrep({
      ...retestPrep,
      checklist: retestPrep.checklist.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item,
      ),
    });
  };

  const handleGenerateEmail = () => {
    const text = generateMentorEmailTemplate({
      universityName: goalPair?.univ.name,
      majorName: goalPair ? `${goalPair.major.code} ${goalPair.major.name}` : undefined,
      totalScore: scoreEval.totalScore,
      profile: userProfile,
    });
    onChangeRetestPrep({ ...retestPrep, mentorEmailDraft: text });
    onNotify("已生成联系导师自荐信模板");
  };

  const handleGenerateEnglishIntro = () => {
    const text = generateEnglishIntroTemplate({
      universityName: goalPair?.univ.name,
      majorName: goalPair?.major.name,
      profile: userProfile,
    });
    onChangeRetestPrep({ ...retestPrep, selfIntroEnDraft: text });
    onNotify("已生成英文自我介绍模板");
  };

  const handleCopyText = async (key: string, text: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify("已复制到剪贴板");
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1600);
    } catch {
      onNotify("复制失败，请手动全选复制");
    }
  };

  const handleAiPolish = async (target: "email" | "intro") => {
    if (!aiReady) {
      onNotify("请先在左下角「AI 设置」配置模型后再使用 AI 润色");
      return;
    }
    const source =
      target === "email"
        ? retestPrep.mentorEmailDraft ||
          generateMentorEmailTemplate({
            universityName: goalPair?.univ.name,
            majorName: goalPair?.major.name,
            totalScore: scoreEval.totalScore,
            profile: userProfile,
          })
        : retestPrep.selfIntroEnDraft ||
          generateEnglishIntroTemplate({
            universityName: goalPair?.univ.name,
            majorName: goalPair?.major.name,
            profile: userProfile,
          });

    setPolishingTarget(target);
    try {
      const res = await callAiJson<{ polished: string }>(
        aiConfig,
        '你是资深考研复试指导老师。请润色用户的文本，使其更加真诚、专业、简洁且有学术潜力，保留占位符供用户补充真实信息。严格返回 JSON：{"polished": "..."}',
        target === "email"
          ? `请润色这封联系考研导师的自荐信（中文）：\n${source}`
          : `Please polish this graduate interview self-introduction in fluent, natural academic English:\n${source}`,
      );
      if (res.polished) {
        onChangeRetestPrep({
          ...retestPrep,
          ...(target === "email"
            ? { mentorEmailDraft: res.polished }
            : { selfIntroEnDraft: res.polished }),
        });
        onNotify("AI 润色完成");
      }
    } catch (err) {
      onNotify(`AI 润色失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPolishingTarget(null);
    }
  };

  const verdictStyle = (() => {
    switch (scoreEval.level) {
      case "safe":
        return "border-emerald-200 bg-emerald-50 text-emerald-900";
      case "borderline":
        return "border-amber-200 bg-amber-50 text-amber-900";
      case "adjust_a":
      case "adjust_b":
        return "border-indigo-200 bg-indigo-50 text-indigo-900";
      case "below_line":
        return "border-rose-200 bg-rose-50 text-rose-900";
      default:
        return "border-slate-200 bg-slate-50 text-slate-800";
    }
  })();

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 头部 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            复试与调剂冲刺
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            初试查分诊断、A/B 区参考国家线对比、复试材料清单、导师自荐信与调剂备选池筛选
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {goalPair && (
            <button
              type="button"
              onClick={() => onOpenGoalUniversity(goalPair.univ.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Target className="h-3.5 w-3.5" />
              主目标：{goalPair.univ.shortName} · {goalPair.major.name}
            </button>
          )}
          <button
            type="button"
            onClick={() => openExternalUrl("https://yz.chsi.com.cn/yztj/")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5 text-indigo-600" />
            研招网调剂官网
          </button>
        </div>
      </div>

      {/* 子页签 */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { key: "score" as const, label: "1. 初试查分与过线诊断", icon: Award },
          {
            key: "materials" as const,
            label: `2. 复试材料与导师沟通 (${checklistDoneCount}/${retestPrep.checklist.length})`,
            icon: ClipboardCheck,
          },
          { key: "adjustment" as const, label: "3. 调剂选校与防坑指南", icon: Building2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                active
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 页签 1：初试查分诊断 */}
      {subTab === "score" && (
        <div className="mt-5 space-y-5">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* 左侧录入 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  录入初试成绩（或估分）
                </h2>
                {latestMockBySubject && (
                  <button
                    type="button"
                    onClick={handleImportFromMock}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Sparkles className="h-3 w-3" />
                    折算带入最近 {latestMockBySubject.count} 科模考分
                  </button>
                )}
              </div>

              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-600">
                    报考学科门类（用于匹配 A/B 区参考国家线）
                  </label>
                  {goalPair && retestPrep.disciplineKey === "" && (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      已按主目标（{goalPair.major.code}）自动匹配
                    </span>
                  )}
                  {goalPair && effectiveDisciplineKey !== inferredDisciplineKey && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeRetestPrep({ ...retestPrep, disciplineKey: "" })
                      }
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      跟随主目标（{inferredLineLabel}）
                    </button>
                  )}
                </div>
                <select
                  value={effectiveDisciplineKey}
                  onChange={(e) =>
                    onChangeRetestPrep({
                      ...retestPrep,
                      disciplineKey: e.target.value,
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                >
                  {NATIONAL_SCORE_LINES.map((line) => (
                    <option key={line.disciplineKey} value={line.disciplineKey}>
                      {line.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: "政治 (满分100)",
                    field: "politicsScore" as const,
                    value: retestPrep.politicsScore,
                    max: 100,
                    lineRef: selectedLine.areaASingle100,
                  },
                  {
                    label: "英语 (满分100)",
                    field: "englishScore" as const,
                    value: retestPrep.englishScore,
                    max: 100,
                    lineRef: selectedLine.areaASingle100,
                  },
                  {
                    label: "业务一 (满分150)",
                    field: "pro1Score" as const,
                    value: retestPrep.pro1Score,
                    max: 150,
                    lineRef: selectedLine.areaASingle150,
                  },
                  {
                    label: "业务二 (满分150/300)",
                    field: "pro2Score" as const,
                    value: retestPrep.pro2Score,
                    max: 300,
                    lineRef: selectedLine.areaASingle150,
                  },
                ].map((item) => (
                  <div key={item.field}>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {item.label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={item.max}
                      placeholder={`A区线 ${item.lineRef}`}
                      value={item.value ?? ""}
                      onChange={(e) =>
                        handleScoreField(item.field, e.target.value, item.max)
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              {/* 诊断结论 */}
              <div className={`mt-5 rounded-2xl border p-4 ${verdictStyle}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold">{scoreEval.headline}</span>
                  {scoreEval.allFourEntered && (
                    <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-extrabold text-slate-900">
                      总分 {scoreEval.totalScore}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed opacity-90">
                  {scoreEval.advice}
                </p>
                {scoreEval.singleIssuesA.length > 0 && (
                  <div className="mt-2.5 text-[11px] font-medium">
                    A 区单科差距：{scoreEval.singleIssuesA.join("；")}
                  </div>
                )}
              </div>
            </div>

            {/* 右侧国家线与目标院校复试要求 */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">
                  参考国家线基准（{selectedLine.label.split("（")[0]}）
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  以下为近年官方基准参考值，每年 3 月初教委公布最新分数线请以研招网为准。
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                    <div className="text-xs font-bold text-indigo-800">A 区参考线</div>
                    <div className="mt-1 text-xl font-extrabold text-indigo-900">
                      {selectedLine.areaATotal} 分
                    </div>
                    <div className="mt-1 text-[11px] text-indigo-700">
                      单科：100分制 {selectedLine.areaASingle100} / 150分制{" "}
                      {selectedLine.areaASingle150}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                    <div className="text-xs font-bold text-emerald-800">B 区参考线</div>
                    <div className="mt-1 text-xl font-extrabold text-emerald-900">
                      {selectedLine.areaBTotal} 分
                    </div>
                    <div className="mt-1 text-[11px] text-emerald-700">
                      单科：100分制 {selectedLine.areaBSingle100} / 150分制{" "}
                      {selectedLine.areaBSingle150}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-[11px] text-slate-500">{selectedLine.note}</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h3 className="text-sm font-bold text-slate-900">主目标复试考情速览</h3>
                {goalPair ? (
                  <div className="mt-3 space-y-2 text-xs text-slate-700">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">目标院校与专业</span>
                      <span className="font-bold text-slate-900">
                        {goalPair.univ.shortName} · {goalPair.major.name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">参考复试线</span>
                      <span className="font-bold text-indigo-700">
                        {scoreEval.targetLine ? `${scoreEval.targetLine} 分` : "待补充"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">差额复试比例</span>
                      <span className="font-semibold">
                        {goalPair.univ.policy?.retestRatio || "常见 1:1.2 ~ 1:1.5"}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="font-semibold text-slate-800">复试考查内容</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                        {goalPair.major.retestSubjects || "暂未录入学系复试科目，建议点击右上角进入院校详情补充"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    尚未设定主目标院校，前往「我的信息」或「院校总览」设定后，可自动对照目标复试线与复试比例。
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 页签 2：复试材料与导师沟通 */}
      {subTab === "materials" && (
        <div className="mt-5 space-y-5">
          {/* 材料勾选清单 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  复试资料与实战准备清单（已完成 {checklistDoneCount} /{" "}
                  {retestPrep.checklist.length}）
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  每完成一项即可打勾保存，防止复试资格审查或面试临时缺材料
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {onPushRetestChecklistToSchedule &&
                  checklistDoneCount < retestPrep.checklist.length && (
                    <button
                      type="button"
                      onClick={() =>
                        onPushRetestChecklistToSchedule(
                          retestPrep.checklist.filter((c) => !c.done),
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      将未完成项推入日程
                    </button>
                  )}
                <div className="h-2.5 w-32 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{ width: `${checklistPct}%` }}
                  />
                </div>
                <span className="text-xs font-bold text-emerald-700">{checklistPct}%</span>
              </div>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {CHECKLIST_CATEGORIES.map((cat) => {
                const items = retestPrep.checklist.filter((c) => c.category === cat);
                if (items.length === 0) return null;
                return (
                  <div
                    key={cat}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="mb-2 text-xs font-bold text-slate-700">{cat}</div>
                    <div className="space-y-2">
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleToggleChecklist(item.id)}
                          className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                            item.done
                              ? "border-emerald-200 bg-emerald-50"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              item.done
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {item.done && <Check className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-xs font-semibold ${
                                item.done
                                  ? "text-emerald-900 line-through"
                                  : "text-slate-900"
                              }`}
                            >
                              {item.title}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {item.tip}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 联系导师邮件 + 英文自我介绍 */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Mail className="h-4 w-4 text-indigo-600" />
                  联系导师自荐信模板
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleGenerateEmail}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    一键生成模板
                  </button>
                  <button
                    type="button"
                    disabled={polishingTarget !== null}
                    onClick={() => void handleAiPolish("email")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {polishingTarget === "email" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Bot className="h-3 w-3 text-indigo-600" />
                    )}
                    AI 润色
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText("email", retestPrep.mentorEmailDraft)
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                  >
                    {copiedKey === "email" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "email" ? "已复制" : "复制"}
                  </button>
                </div>
              </div>
              <textarea
                rows={11}
                value={retestPrep.mentorEmailDraft}
                onChange={(e) =>
                  onChangeRetestPrep({
                    ...retestPrep,
                    mentorEmailDraft: e.target.value,
                  })
                }
                placeholder="点击右上角「一键生成模板」，会自动代入你的目标院校、专业、本科背景与成绩，再修改方括号内容即可发送。"
                className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <MessageSquareText className="h-4 w-4 text-emerald-600" />
                  复试英文自我介绍模板（1.5–2 分钟）
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleGenerateEnglishIntro}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    一键生成英文稿
                  </button>
                  <button
                    type="button"
                    disabled={polishingTarget !== null}
                    onClick={() => void handleAiPolish("intro")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {polishingTarget === "intro" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Bot className="h-3 w-3 text-indigo-600" />
                    )}
                    AI 润色
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText("intro", retestPrep.selfIntroEnDraft)
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    {copiedKey === "intro" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "intro" ? "已复制" : "复制"}
                  </button>
                </div>
              </div>
              <textarea
                rows={11}
                value={retestPrep.selfIntroEnDraft}
                onChange={(e) =>
                  onChangeRetestPrep({
                    ...retestPrep,
                    selfIntroEnDraft: e.target.value,
                  })
                }
                placeholder="点击右上角「一键生成英文稿」，自动生成 4 段式英文面试自我介绍，可在文本框内修改并自动持久化保存。"
                className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* 面试高频 6 问 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">
              复试面试高频 6 问与高分回答框架
            </h3>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {RETEST_INTERVIEW_FAQS.map((faq) => (
                <div
                  key={faq.question}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
                >
                  <div className="text-xs font-bold text-slate-900">{faq.question}</div>
                  <div className="mt-1 text-[11px] font-medium text-indigo-700">
                    考察点：{faq.intent}
                  </div>
                  <div className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    回答结构：{faq.framework}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 页签 3：调剂选校与规则防坑 */}
      {subTab === "adjustment" && (
        <div className="mt-5 space-y-5">
          {/* 规则防坑条 */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              研招网调剂 4 条核心铁律（切忌误点“待录取”）
            </div>
            <div className="mt-3 grid gap-2.5 md:grid-cols-2">
              {ADJUSTMENT_RULES.map((rule) => (
                <div
                  key={rule.title}
                  className="rounded-xl border border-amber-200 bg-white p-3"
                >
                  <div className="text-xs font-bold text-slate-900">{rule.title}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    {rule.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* 调剂候选院校筛选器 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  调剂备选院校快速筛选（基于内置全国高校库）
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  默认按调剂缺额概率排序（B 区及双非/211 优先），找到意向后可一键加入「院校总览」或搜近年调剂公告
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                当前匹配 {adjustmentCandidates.length} 所
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={adjKeyword}
                  onChange={(e) => setAdjKeyword(e.target.value)}
                  placeholder="搜索省份、城市或高校名称（如 广西 / 昆明 / 理工）"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <select
                value={adjRegion}
                onChange={(e) => setAdjRegion(e.target.value as "all" | RegionZone)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="all">全部区域（A/B区）</option>
                <option value="B区">仅看 B 区（降分调剂主力）</option>
                <option value="A区">仅看 A 区</option>
              </select>
              <select
                value={adjTier}
                onChange={(e) =>
                  setAdjTier(e.target.value as "all" | "985_211" | "ordinary")
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="all">全部层次</option>
                <option value="ordinary">非 985（调剂缺额较多）</option>
                <option value="985_211">985 / 211 / 双一流</option>
              </select>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {adjustmentCandidates.map((entry) => {
                const alreadyAdded = existingUnivNameSet.has(entry.name.trim());
                return (
                  <div
                    key={entry.name}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <UniversityLogo
                            name={entry.name}
                            shortName={entry.shortName}
                            logoUrl={entry.logoUrl}
                            badgeColor={entry.badgeColor}
                            size="sm"
                          />
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {entry.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {entry.province} · {entry.city} ·{" "}
                              <span
                                className={
                                  entry.regionZone === "B区"
                                    ? "font-semibold text-emerald-700"
                                    : ""
                                }
                              >
                                {entry.regionZone}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {entry.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2.5">
                      <button
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => onAddCatalogUniversity(entry)}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                          alreadyAdded
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-indigo-600 text-white hover:bg-indigo-700"
                        }`}
                      >
                        {alreadyAdded ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            已在院校库
                          </>
                        ) : (
                          <>
                            <FolderPlus className="h-3 w-3" />
                            加入备选库
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSearchResources(
                            `${entry.name} 硕士研究生 调剂公告`,
                            entry.name,
                            "all",
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Globe className="h-3 w-3 text-indigo-600" />
                        搜调剂公告
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

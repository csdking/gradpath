import { getLatestValidRetestScore } from "../db/studySeed";
import { searchAdjustmentCandidates } from "../utils/retestAdjustment";
import { errorMessage, redactCredentialText } from "../utils/errorMessage";
import { getConfirmedRetestScoreRows, getRetestScoreRows, latestRetestExamScores, saveRetestScoreSource, summarizeRetestScores, type ExamScoreRecord } from "../utils/examScoreLedger";
import { examSubjectKey, examSubjectName } from "../utils/examScheme";
import {
  AlertTriangle,
  Award,
  Bot,
  Building2,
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
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CatalogUniversityEntry } from "../db/chinaUniversityCatalog";
import { generateId, openExternalUrl } from "../db/storage";
import type {
  ActiveGoalLink,
  AiConfig,
  RetestChecklistItem,
  RetestPrepState,
  SearchResourceCategory,
  UserProfile,
  SubjectItem,
} from "../types/study";
import type { RegionZone, University } from "../types/university";
import { callAiJson } from "../utils/aiClient";
import { isAiReady } from "../utils/aiConfig";
import {
  ADJUSTMENT_RULES,
  evaluatePreliminaryScore,
  generateEnglishIntroTemplate,
  generateMentorEmailTemplate,
  NATIONAL_SCORE_LINES,
  NATIONAL_SCORE_LINE_SOURCE,
  NATIONAL_SCORE_LINE_YEAR,
  getSingleSubjectThreshold,
  getNationalScoreLine,
  HOSPITAL_MANAGEMENT_LINE_NOTE,
  resolveRetestContext,
  resolveAdjustmentRegion,
  RETEST_INTERVIEW_FAQS,
} from "../utils/retestAdvisor";
import { RetestChecklistPanel } from "./RetestChecklistPanel";
import { UniversityLogo } from "./UniversityLogo";
import { examCohortFromDate } from "../utils/examMilestones";
import { DEFAULT_LOCK_HOURS, SLOT_INDICES } from "../utils/retestTracking";

const MentorCrmPanel = lazy(() => import("./MentorCrmPanel").then((module) => ({ default: module.MentorCrmPanel })));
const AdjustmentSlotsPanel = lazy(() => import("./AdjustmentSlotsPanel").then((module) => ({ default: module.AdjustmentSlotsPanel })));

interface RetestPrepViewProps {
  examDate?: string;
  retestPrep: RetestPrepState;
  milestoneIds: ReadonlySet<string>;
  activeGoal: ActiveGoalLink | null;
  universities: University[];
  examScores: ExamScoreRecord[];
  subjects: SubjectItem[];
  userProfile: UserProfile;
  aiConfig: AiConfig;
  onChangeRetestPrep: (update: (current: RetestPrepState) => RetestPrepState) => void;
  onAddCatalogUniversity: (entry: CatalogUniversityEntry) => void;
  onSearchResources: (
    query: string,
    schoolName?: string,
    category?: SearchResourceCategory,
  ) => void;
  onOpenGoalUniversity: (universityId: string) => void;
  onUpdateChecklist: (update: (items: RetestChecklistItem[]) => RetestChecklistItem[]) => void;
  onPushRetestChecklistToSchedule: (ids: string[]) => void;
  onNotify: (msg: string) => void;
}

type RetestSubTab = "score" | "materials" | "adjustment";

export function RetestPrepView({
  examDate,
  retestPrep,
  milestoneIds,
  activeGoal,
  universities,
  examScores,
  subjects,
  userProfile,
  aiConfig,
  onChangeRetestPrep,
  onAddCatalogUniversity,
  onSearchResources,
  onOpenGoalUniversity,
  onUpdateChecklist,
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
  const [adjTier, setAdjTier] = useState<"all" | "985_211" | "ordinary">("all");

  const aiReady = useMemo(() => isAiReady(aiConfig), [aiConfig]);

  const goalPair = useMemo(() => {
    if (!activeGoal) return null;
    const univ = universities.find((u) => u.id === activeGoal.universityId);
    const major = univ?.majors.find((m) => m.id === activeGoal.majorId);
    if (!univ || !major) return null;
    return { univ, major, lineYear: getLatestValidRetestScore(major.stats)?.year };
  }, [activeGoal, universities]);

  const { scheme, profile, effectiveDisciplineKey, inferredDisciplineKey } = useMemo(
    () => resolveRetestContext(subjects, userProfile.targetMajorQuery, retestPrep.disciplineKey, goalPair?.major),
    [subjects, goalPair, userProfile.targetMajorQuery, retestPrep.disciplineKey],
  );
  const selectedLine = getNationalScoreLine(effectiveDisciplineKey);
  const inferredLine = getNationalScoreLine(inferredDisciplineKey);
  const managementOnly = goalPair
    ? scheme.some((paper) => paper.fullScore === 200)
    : !retestPrep.disciplineKey && subjects.length === 2 && subjects.some((paper) => paper.fullScore === 200);
  const hospitalManagement = effectiveDisciplineKey === "1258";
  const scoreRows = getRetestScoreRows(retestPrep, scheme);
  const confirmedScoreRows = getConfirmedRetestScoreRows(retestPrep, scheme);
  const confirmedScore = summarizeRetestScores(confirmedScoreRows);
  const fullScores = [...new Set(scheme.map((paper) => paper.fullScore))];
  const singleLineText = (zone: "A" | "B") => selectedLine
    ? fullScores.map((full) => {
      const threshold = getSingleSubjectThreshold(selectedLine, full, zone);
      return `${full} 分科目 ${threshold.score}${threshold.official ? "" : "（折算参考）"}`;
    }).join(" / ") : "";
  const hasScaledThreshold = selectedLine && fullScores.some((full) =>
    !getSingleSubjectThreshold(selectedLine, full, "A").official);
  const scoreEval = evaluatePreliminaryScore({
    disciplineKey: effectiveDisciplineKey,
    scores: scoreRows,
    targetUniv: goalPair?.univ,
    targetMajor: goalPair?.major,
  });
  const adjRegion = resolveAdjustmentRegion(scoreEval.level, retestPrep.adjustmentRegion);
  const cohort = examDate ? examCohortFromDate(examDate) : undefined;
  const adjustmentSlots = retestPrep.adjustmentSlots ?? [];
  const availableSlot = (rows: typeof adjustmentSlots) =>
    SLOT_INDICES.find((index) => !rows.some((slot) => slot.slotIndex === index && slot.status !== "empty"));
  const addAdjustmentCandidate = (schoolName: string, majorName: string) => {
    if (!availableSlot(adjustmentSlots)) { onNotify("三个志愿均已占用，请先清空一个志愿"); return; }
    const id = generateId("adjust");
    const updatedAt = new Date().toISOString();
    onChangeRetestPrep((state) => {
      const rows = state.adjustmentSlots ?? [];
      const slotIndex = availableSlot(rows);
      if (!slotIndex || rows.some((row) => row.status !== "empty" && row.schoolName === schoolName && row.majorName === majorName)) return state;
      return { ...state, adjustmentSlots: [...rows.filter((row) => row.slotIndex !== slotIndex), {
        id: rows.find((row) => row.slotIndex === slotIndex)?.id ?? id, slotIndex, schoolName, majorName,
        lockHours: DEFAULT_LOCK_HOURS, status: "unlocked" as const, updatedAt,
      }].sort((a, b) => a.slotIndex - b.slotIndex) };
    });
  };
  const latestMockBySubject = useMemo(() => latestRetestExamScores(examScores, scheme), [examScores, scheme]);

  const checklistDoneCount = retestPrep.checklist.filter((c) => c.done).length;


  const existingUnivNameSet = useMemo(
    () => new Set(universities.map((u) => u.name.trim())),
    [universities],
  );

  const adjustmentParams = useMemo(() => ({
    keyword: adjKeyword,
    regionFilter: adjRegion,
    tierFilter: adjTier,
    excludeNames: goalPair ? [goalPair.univ.name] : [],
    target: { code: goalPair?.major.code ?? profile.code, name: goalPair?.major.name ?? profile.name },
    limit: 24,
  }), [adjKeyword, adjRegion, adjTier, goalPair, profile]);
  const [directoryResult, setDirectoryResult] = useState<{
    params: typeof adjustmentParams;
    candidates: ReturnType<typeof searchAdjustmentCandidates>;
    failed?: boolean;
  } | null>(null);
  useEffect(() => {
    if (subTab !== "adjustment") return;
    let cancelled = false;
    async function verify() {
      try {
        const { getUniversityMajorRecords } = await import("../db/universityMajorDb");
        if (cancelled) return;
        const candidates = searchAdjustmentCandidates({ ...adjustmentParams, getDirectory: getUniversityMajorRecords });
        if (!cancelled) setDirectoryResult({ params: adjustmentParams, candidates });
      } catch {
        if (!cancelled) setDirectoryResult({
          params: adjustmentParams,
          candidates: searchAdjustmentCandidates(adjustmentParams),
          failed: true,
        });
      }
    }
    void verify();
    return () => { cancelled = true; };
  }, [subTab, adjustmentParams]);
  const matchingDirectoryResult = directoryResult?.params === adjustmentParams ? directoryResult : null;
  const adjustmentCandidates = matchingDirectoryResult?.candidates ?? [];

  const patchRetest = (patch: Partial<RetestPrepState>) =>
    onChangeRetestPrep((current) => ({ ...current, ...patch }));

  const polishRequest = useRef<AbortController | null>(null);
  const latestDrafts = useRef(retestPrep);
  useLayoutEffect(() => { latestDrafts.current = retestPrep; }, [retestPrep]);
  useLayoutEffect(() => {
    setPolishingTarget(null);
    return () => {
      polishRequest.current?.abort();
      polishRequest.current = null;
    };
  }, [aiConfig, activeGoal?.majorId, activeGoal?.universityId]);

  const handleScoreField = (paper: (typeof scheme)[number], raw: string) => {
    const number = raw.trim() === "" ? null : Number(raw);
    if (number !== null && !Number.isFinite(number)) return;
    const score = number === null ? null : Math.max(0, Math.min(paper.fullScore, Math.round(number)));
    onChangeRetestPrep((current) => saveRetestScoreSource(current, scheme, { [examSubjectKey(paper)]: score }, false));
  };

  const handleImportFromMock = () => {
    if (!latestMockBySubject) return;
    onChangeRetestPrep((current) => saveRetestScoreSource(current, scheme, latestMockBySubject.scores, true));
    onNotify("已按各科满分折算带入最近的真题／模考分数");
  };

  const handleGenerateEmail = () => {
    const text = generateMentorEmailTemplate({
          examDate,
      universityName: goalPair?.univ.name,
      majorName: goalPair ? `${goalPair.major.code} ${goalPair.major.name}` : undefined,
      totalScore: scoreEval.allEntered ? scoreEval.totalScore : null,
      scores: scoreRows,
      profile: userProfile,
    });
    patchRetest({ mentorEmailDraft: text });
    onNotify("已生成联系导师自荐信模板");
  };

  const handleGenerateEnglishIntro = () => {
    const text = generateEnglishIntroTemplate({
      universityName: goalPair?.univ.name,
      majorName: goalPair?.major.name,
      profile: userProfile,
    });
    patchRetest({ selfIntroEnDraft: text });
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
    if (polishRequest.current) return;
    if (!aiReady) {
      onNotify("请在顶栏「设置 → AI 服务」配置模型后使用 AI 润色");
      return;
    }
    const source =
      target === "email"
        ? retestPrep.mentorEmailDraft ||
          generateMentorEmailTemplate({
          examDate,
            universityName: goalPair?.univ.name,
            majorName: goalPair?.major.name,
            totalScore: scoreEval.allEntered ? scoreEval.totalScore : null,
            scores: scoreRows,
            profile: userProfile,
          })
        : retestPrep.selfIntroEnDraft ||
          generateEnglishIntroTemplate({
            universityName: goalPair?.univ.name,
            majorName: goalPair?.major.name,
            profile: userProfile,
          });

    const controller = new AbortController();
    polishRequest.current = controller;
    const field = target === "email" ? "mentorEmailDraft" : "selfIntroEnDraft";
    const original = retestPrep[field];
    setPolishingTarget(target);
    try {
      const res = await callAiJson<{ polished: string }>(
        aiConfig,
        '你是资深考研复试指导老师。请润色用户的文本，使其更加真诚、专业、简洁且有学术潜力，保留占位符供用户补充真实信息。严格返回 JSON：{"polished": "..."}',
        target === "email"
          ? `请润色这封联系考研导师的自荐信（中文）：\n${source}`
          : `Please polish this graduate interview self-introduction in fluent, natural academic English:\n${source}`,
        undefined,
        controller.signal,
      );
      if (polishRequest.current !== controller || controller.signal.aborted || latestDrafts.current[field] !== original) return;
      if (typeof res.polished === "string" && res.polished) {
        const polished = redactCredentialText(res.polished, [aiConfig.apiKey]);
        onChangeRetestPrep((current) => current[field] === original ? { ...current, [field]: polished } : current);
        onNotify("AI 润色完成");
      }
    } catch (err) {
      if (!controller.signal.aborted) onNotify(errorMessage("AI 润色失败", err));
    } finally {
      if (polishRequest.current === controller) {
        polishRequest.current = null;
        setPolishingTarget(null);
      }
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
            label: `2. 资料与套磁 (${checklistDoneCount}/${retestPrep.checklist.length})`,
            icon: ClipboardCheck,
          },
          { key: "adjustment" as const, label: "3. 调剂检索", icon: Building2 },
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
                    从模考/真题带入 {latestMockBySubject.count} 科成绩
                  </button>
                )}
              </div>

              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-600">
                    报考门类或专业学位类别
                  </label>
                  {goalPair && inferredLine && retestPrep.disciplineKey === "" && (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      已按主目标（{goalPair.major.code}）自动匹配
                    </span>
                  )}
                  {goalPair && retestPrep.disciplineKey && selectedLine && inferredLine && effectiveDisciplineKey !== inferredDisciplineKey && (
                    <button
                      type="button"
                      onClick={() =>
                        patchRetest({ disciplineKey: "" })
                      }
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      跟随主目标（{inferredLine.label}）
                    </button>
                  )}
                </div>
                <select
                  value={effectiveDisciplineKey}
                  disabled={Boolean(goalPair?.major.code.startsWith("1258"))}
                  onChange={(e) =>
                    patchRetest({ disciplineKey: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                >
                  {!selectedLine && <option value="">请选择适用的门类／专业学位</option>}
                  {(!goalPair || managementOnly) && <option value="1258">1258 医院管理（国家线待核查）</option>}
                  {NATIONAL_SCORE_LINES.filter((line) => !managementOnly || /^125[1-7]$/.test(line.disciplineKey)).map((line) => (
                    <option key={line.disciplineKey} value={line.disciplineKey}>
                      {line.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
                {scoreRows.map((paper) => {
                  const key = examSubjectKey(paper);
                  const threshold = selectedLine && getSingleSubjectThreshold(selectedLine, paper.fullScore, "A");
                  return (
                    <div key={key}>
                      <label htmlFor={`retest-${key}`} className="block text-[11px] font-medium text-slate-600">
                        {examSubjectName(paper)}（满分 {paper.fullScore}）
                      </label>
                      <input
                        id={`retest-${key}`}
                        type="number"
                        min={0}
                        max={paper.fullScore}
                        placeholder={threshold ? `A 区${threshold.official ? "线" : "折算参考"} ${threshold.score}` : undefined}
                        value={paper.score ?? ""}
                        onChange={(event) => handleScoreField(paper, event.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>

              {/* 诊断结论 */}
              <div className={`mt-5 rounded-2xl border p-4 ${verdictStyle}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold">{scoreEval.headline}</span>
                  {scoreEval.allEntered && (
                    <span className="rounded-lg bg-white px-2.5 py-1 text-xs font-extrabold text-slate-900">
                      总分 {scoreEval.totalScore}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed opacity-90">
                  {scoreEval.advice}
                </p>
                {scoreEval.singleIssuesB.length > 0 && (
                  <div className="mt-2.5 text-[11px] font-medium">
                    B 区单科差距：{scoreEval.singleIssuesB.join("；")}
                  </div>
                )}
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
                  参考国家线{selectedLine && `（${selectedLine.label}）`}
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  <button type="button" onClick={() => void openExternalUrl(NATIONAL_SCORE_LINE_SOURCE)} className="text-indigo-700 hover:underline">
                    {NATIONAL_SCORE_LINE_YEAR} 年参考 · 教育部原表
                  </button>
                  <span> · 普通计划 · 本方案满分 {scheme.reduce((sum, paper) => sum + paper.fullScore, 0)} 分</span>
                </p>
                {selectedLine ? <>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                      <div className="text-xs font-bold text-indigo-800">A 区参考线</div>
                      <div className="mt-1 text-xl font-extrabold text-indigo-900">
                        {selectedLine.areaATotal} 分
                      </div>
                      <div className="mt-1 text-[11px] text-indigo-700">
                        单科：{singleLineText("A")}
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <div className="text-xs font-bold text-emerald-800">B 区参考线</div>
                      <div className="mt-1 text-xl font-extrabold text-emerald-900">
                        {selectedLine.areaBTotal} 分
                      </div>
                      <div className="mt-1 text-[11px] text-emerald-700">
                        单科：{singleLineText("B")}
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] text-slate-500">{selectedLine.note}</p>
                  {hasScaledThreshold && <p className="mt-1 text-[11px] text-slate-500">折算参考按本门类 100 分单科线 × 实考满分 ÷ 100 四舍五入，具体门槛请核查当年官方公告。</p>}
                </> : <p className="mt-3 text-xs text-slate-600">{hospitalManagement ? HOSPITAL_MANAGEMENT_LINE_NOTE : "请先选择报考门类或管理类联考专业学位。"}</p>}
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
                      <span className="text-slate-500">{goalPair.lineYear && `${goalPair.lineYear} 年`}参考复试线</span>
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
                    尚未设定主目标院校。前往「我的信息」或「院校与择校」设定后，可自动对照目标复试线与复试比例。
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
          <RetestChecklistPanel items={retestPrep.checklist} milestoneIds={milestoneIds} onUpdate={onUpdateChecklist}
            onSchedule={onPushRetestChecklistToSchedule} />
          <Suspense fallback={<p role="status" className="text-xs text-slate-500">正在加载导师跟进…</p>}>
            <MentorCrmPanel contacts={retestPrep.mentorContacts ?? []} cohort={cohort ? `${cohort} 届` : ""}
              scores={confirmedScoreRows} total={confirmedScore.allEntered ? confirmedScore.totalScore : null} onUpdate={onChangeRetestPrep} />
          </Suspense>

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
                  patchRetest({ mentorEmailDraft: e.target.value })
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
                  patchRetest({ selfIntroEnDraft: e.target.value })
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
          <Suspense fallback={<p role="status" className="text-xs text-slate-500">正在加载调剂志愿…</p>}>
            <AdjustmentSlotsPanel slots={adjustmentSlots} onUpdate={onChangeRetestPrep} />
          </Suspense>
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
                  按内置专业目录的匹配级别排序。招生专业、调剂条件和缺额请核对当年招简及调剂公告。
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                当前匹配 {adjustmentCandidates.length} 所
              </span>
            </div>

            {retestPrep.adjustmentRegion === undefined && scoreEval.level === "adjust_b" && (
              <p className="mt-3 text-xs text-amber-800">按初试诊断已筛选 B 区，可手动更改区域。</p>
            )}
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
                onChange={(e) => patchRetest({ adjustmentRegion: e.target.value as "all" | RegionZone })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="all">全部区域（A/B区）</option>
                <option value="B区">仅看 B 区</option>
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
                <option value="ordinary">非 985</option>
                <option value="985_211">985 / 211 / 双一流</option>
              </select>
            </div>

            {!matchingDirectoryResult && <p className="mt-4 text-xs text-slate-500">正在核查高校专业目录…</p>}
            {matchingDirectoryResult?.failed && <p className="mt-4 text-xs text-amber-700">专业目录暂不可用，以下院校需逐校核查招简。</p>}
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {adjustmentCandidates.map((entry) => {
                const alreadyAdded = existingUnivNameSet.has(entry.name.trim());
                const majorName = entry.verification.major?.majorName?.trim();
                const alreadyTracked = adjustmentSlots.some((slot) => slot.status !== "empty" && slot.schoolName === entry.name && slot.majorName === majorName);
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
                      <p className="mt-2 text-xs font-medium text-indigo-800">
                        {entry.verification.label}
                      </p>
                      {entry.verification.major && (
                        <p className="mt-1 text-[11px] text-slate-600">
                          {entry.verification.major.majorCode} {entry.verification.major.majorName}
                        </p>
                      )}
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
                      {majorName && <button type="button" disabled={alreadyTracked}
                        onClick={() => addAdjustmentCandidate(entry.name, majorName)}
                        className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 disabled:opacity-50">
                        {alreadyTracked ? "已加入志愿" : "加入空志愿槽"}
                      </button>}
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
                            "硕士研究生 调剂公告",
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

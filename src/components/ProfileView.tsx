import {
  AlertTriangle,
  Award,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  FolderPlus,
  GitBranch,
  GraduationCap,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  searchCatalogUniversities,
  type CatalogUniversityEntry,
} from "../db/chinaUniversityCatalog";
import {
  getMajorDirectoryStats,
  searchMajorDirectory,
  type FlatMajorDirectoryItem,
} from "../db/majorDirectory";
import {
  mergeSchoolUndergradMajors,
  resolveCatalogUniversity,
  type SchoolUndergradMajorOption,
} from "../db/universityMajorDb";
import {
  expandOfflineSchoolMajors,
  getLiveCachedSchoolMajors,
  getLoadedOfflineCatalog,
  loadOfflineUndergradMajorCatalog,
  syncSchoolUndergradMajorsOnline,
} from "../utils/schoolMajorLiveSync";
import type {
  ActiveGoalLink,
  AiConfig,
  PastPaperRecord,
  RecommendationTier,
  SchoolRecommendation,
  SkillRating,
  StudyStage,
  SubjectItem,
  UndergradTier,
  UserProfile,
} from "../types/study";
import { STUDY_STAGES } from "../types/study";
import type { University } from "../types/university";
import { isAiReady } from "../utils/aiClient";
import {
  CANDIDATE_STATUS_OPTIONS,
  CAREER_GOAL_OPTIONS,
  COMMON_UNDERGRAD_MAJORS,
  CROSS_MAJOR_OPTIONS,
  DAILY_HOURS_OPTIONS,
  DEGREE_PREF_OPTIONS,
  ENGLISH_LEVEL_OPTIONS,
  GPA_RANK_OPTIONS,
  HIGHLIGHT_OPTIONS,
  JOINT_PROGRAM_PREF_OPTIONS,
  MATH_PREF_OPTIONS,
  RECOMMENDATION_TIER_META,
  REGION_GROUPS,
  REGION_ZONE_OPTIONS,
  RISK_PREF_OPTIONS,
  STUDY_MODE_PREF_OPTIONS,
  TRANSFER_PREF_OPTIONS,
  TUITION_BUDGET_OPTIONS,
  UNDERGRAD_TIER_OPTIONS,
  deriveStep2FromProfile,
  evaluateCandidateProfile,
  generateSchoolRecommendations,
  type SuggestedMajorGroup,
} from "../utils/schoolRecommender";
import { UniversityLogo } from "./UniversityLogo";

interface ProfileViewProps {
  profile: UserProfile;
  recommendations: SchoolRecommendation[];
  recommendationsUpdatedAt: string;
  universities: University[];
  subjects: SubjectItem[];
  pastPapers: PastPaperRecord[];
  aiConfig: AiConfig;
  activeGoal: ActiveGoalLink | null;
  onSaveProfile: (next: UserProfile, silent?: boolean) => void;
  onSaveRecommendations: (
    nextRecs: SchoolRecommendation[],
    updatedAt: string,
    message?: string,
  ) => void;
  onBatchImportRecommendations: (recs: SchoolRecommendation[]) => Promise<void>;
  onApplySingleRecommendation: (
    rec: SchoolRecommendation,
    setAsPrimaryGoal: boolean,
  ) => Promise<void>;
  onOpenAiConfig: () => void;
  onSkipOnboarding?: () => void;
  onLoadDemoData?: () => void;
  onNotify: (msg: string) => void;
}

const STEP_TITLES = [
  { step: 1, title: "本科背景与资历", desc: "学校层次、绩点、外语与加分项" },
  { step: 2, title: "目标方向与科目", desc: "跨考情况、意向专业、数专倾向" },
  { step: 3, title: "意向区域与条件", desc: "城市群、调剂态度、联培/异地院" },
  { step: 4, title: "备考能力与偏好", desc: "复习时长、四科自评、风险策略" },
];

const C9_NAMES = new Set([
  "清华大学",
  "北京大学",
  "复旦大学",
  "上海交通大学",
  "浙江大学",
  "南京大学",
  "中国科学技术大学",
  "哈尔滨工业大学",
  "西安交通大学",
]);

function inferTierFromCatalog(entry: CatalogUniversityEntry): UndergradTier {
  if (C9_NAMES.has(entry.name)) return "c9";
  if (entry.tags.includes("985")) return "985";
  if (entry.tags.includes("211") || entry.tags.includes("双一流")) return "211";
  return "public_first";
}

export function ProfileView({
  profile,
  recommendations,
  recommendationsUpdatedAt,
  universities,
  subjects,
  pastPapers,
  aiConfig,
  activeGoal,
  onSaveProfile,
  onSaveRecommendations,
  onBatchImportRecommendations,
  onApplySingleRecommendation,
  onOpenAiConfig,
  onSkipOnboarding,
  onLoadDemoData,
  onNotify,
}: ProfileViewProps) {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [activeStep, setActiveStep] = useState<number>(1);
  const [wizardExpanded, setWizardExpanded] = useState<boolean>(
    recommendations.length === 0 || profile.completedSteps < 4,
  );

  useEffect(() => {
    setDraft(profile);
    if (profile.completedSteps === 0 && !profile.updatedAt) {
      setActiveStep(1);
      setWizardExpanded(true);
    }
  }, [profile]);
  const [schoolSuggestOpen, setSchoolSuggestOpen] = useState(false);
  const [undergradMajorSuggestOpen, setUndergradMajorSuggestOpen] = useState(false);
  const [targetMajorSuggestOpen, setTargetMajorSuggestOpen] = useState(false);
  const [showAllSchoolMajors, setShowAllSchoolMajors] = useState(false);
  const [useCommonMajorFallback, setUseCommonMajorFallback] = useState(false);
  const [selectedDisciplineFilter, setSelectedDisciplineFilter] = useState<string>("all");
  const [offlineCatalogReady, setOfflineCatalogReady] = useState<boolean>(
    () => Boolean(getLoadedOfflineCatalog()),
  );
  const [liveSyncing, setLiveSyncing] = useState(false);
  const [liveCacheVersion, setLiveCacheVersion] = useState(0);

  useEffect(() => {
    if (offlineCatalogReady) return;
    let cancelled = false;
    void loadOfflineUndergradMajorCatalog().then((cat) => {
      if (!cancelled && cat) {
        setOfflineCatalogReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [offlineCatalogReady]);

  const [generatingMode, setGeneratingMode] = useState<"offline" | "ai" | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [tierFilter, setTierFilter] = useState<"all" | RecommendationTier>("all");
  const [onlyPreferredRegion, setOnlyPreferredRegion] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [importingBatch, setImportingBatch] = useState(false);

  const aiReady = isAiReady(aiConfig);
  const evaluation = useMemo(
    () => evaluateCandidateProfile(draft, subjects, pastPapers),
    [draft, subjects, pastPapers],
  );
  const step2Suggestion = useMemo(
    () => deriveStep2FromProfile(draft),
    [
      draft.undergradSchool,
      draft.undergradTier,
      draft.undergradMajor,
      draft.gpaRank,
      draft.englishLevel,
      draft.highlights,
      draft.crossMajorMode,
    ],
  );

  const schoolSuggestions = useMemo(() => {
    const q = draft.undergradSchool.trim();
    if (!q) return [];
    return searchCatalogUniversities(q, 6);
  }, [draft.undergradSchool]);

  const matchedUndergradSchool = useMemo(
    () => resolveCatalogUniversity(draft.undergradSchool),
    [draft.undergradSchool],
  );

  const effectiveSchoolName =
    matchedUndergradSchool?.name ?? draft.undergradSchool.trim();

  const liveSchoolMajorEntry = useMemo(
    () => (effectiveSchoolName ? getLiveCachedSchoolMajors(effectiveSchoolName) : null),
    [effectiveSchoolName, liveCacheVersion],
  );

  const offlineSchoolMajors = useMemo(() => {
    if (!offlineCatalogReady || !effectiveSchoolName) return [];
    const cat = getLoadedOfflineCatalog();
    return expandOfflineSchoolMajors(cat, effectiveSchoolName)?.majors ?? [];
  }, [offlineCatalogReady, effectiveSchoolName]);

  const schoolUndergradMajors = useMemo<SchoolUndergradMajorOption[]>(() => {
    if (!effectiveSchoolName) return [];
    return mergeSchoolUndergradMajors(effectiveSchoolName, {
      liveMajors: liveSchoolMajorEntry?.majors,
      offlineMajors: offlineSchoolMajors,
    });
  }, [effectiveSchoolName, liveSchoolMajorEntry, offlineSchoolMajors]);

  const disciplineBuckets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of schoolUndergradMajors) {
      const d = item.disciplineName || "其他";
      counts.set(d, (counts.get(d) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [schoolUndergradMajors]);

  const visibleQuickSchoolMajors = useMemo(() => {
    const byDisc =
      selectedDisciplineFilter === "all"
        ? schoolUndergradMajors
        : schoolUndergradMajors.filter((x) => x.disciplineName === selectedDisciplineFilter);
    return showAllSchoolMajors || selectedDisciplineFilter !== "all"
      ? byDisc
      : byDisc.slice(0, 16);
  }, [schoolUndergradMajors, selectedDisciplineFilter, showAllSchoolMajors]);

  const handleSyncSchoolMajors = async () => {
    if (!effectiveSchoolName || liveSyncing) return;
    setLiveSyncing(true);
    try {
      const entry = await syncSchoolUndergradMajorsOnline(effectiveSchoolName);
      setLiveCacheVersion((v) => v + 1);
      setSelectedDisciplineFilter("all");
      setUseCommonMajorFallback(false);
      onNotify(
        `已联网核验并缓存「${entry.schoolName}」最新官方本科专业共 ${entry.majors.length} 个`,
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : "联网核验高校专业失败，当前仍可继续使用内置全量库与搜索",
      );
    } finally {
      setLiveSyncing(false);
    }
  };

  const filteredSchoolUndergradMajors = useMemo<SchoolUndergradMajorOption[]>(() => {
    if (schoolUndergradMajors.length === 0) return [];
    const q = draft.undergradMajor.trim().toLowerCase();
    if (!q) return schoolUndergradMajors.slice(0, 12);
    return schoolUndergradMajors
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.postgradName.toLowerCase().includes(q) ||
          item.majorCode.toLowerCase().includes(q) ||
          item.college.toLowerCase().includes(q) ||
          item.aliases.some((a) => a.toLowerCase().includes(q)),
      )
      .slice(0, 10);
  }, [schoolUndergradMajors, draft.undergradMajor]);

  const undergradMajorSuggestions = useMemo<FlatMajorDirectoryItem[]>(() => {
    const q = draft.undergradMajor.trim();
    if (!q) return [];
    const schoolNames = new Set(filteredSchoolUndergradMajors.map((x) => x.name));
    return searchMajorDirectory(q, 10).filter((item) => !schoolNames.has(item.name)).slice(0, 8);
  }, [draft.undergradMajor, filteredSchoolUndergradMajors]);

  const majorStats = useMemo(() => getMajorDirectoryStats(), []);

  const targetMajorSuggestions = useMemo<FlatMajorDirectoryItem[]>(() => {
    const q = draft.targetMajorQuery.trim();
    return searchMajorDirectory(q, 10);
  }, [draft.targetMajorQuery]);

  const existingUnivNames = useMemo(
    () => new Set(universities.map((u) => u.name.trim())),
    [universities],
  );

  const activeGoalUnivName = useMemo(() => {
    if (!activeGoal) return null;
    return universities.find((u) => u.id === activeGoal.universityId)?.name ?? null;
  }, [activeGoal, universities]);

  const updateDraft = (patch: Partial<UserProfile>, autoSave = false) => {
    setDraft((prev) => {
      const next = {
        ...prev,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      if (autoSave) onSaveProfile(next, true);
      return next;
    });
  };

  /** 第一步背景字段或跨考模式变更时，仅在已填写本科专业后自动联动刷新第 2 步专业组与考纲偏好 */
  const applyStep1Change = (patch: Partial<UserProfile>, autoSave = false) => {
    setDraft((prev) => {
      const merged: UserProfile = {
        ...prev,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      if (!merged.undergradMajor.trim()) {
        if (autoSave) onSaveProfile(merged, true);
        return merged;
      }
      const nextStep2 = deriveStep2FromProfile(merged);
      const synced: UserProfile = {
        ...merged,
        targetMajorQuery: nextStep2.defaultMajorQuery,
        degreePreference: nextStep2.defaultDegreePreference,
        mathPreference: nextStep2.defaultMathPreference,
      };
      if (autoSave) onSaveProfile(synced, true);
      return synced;
    });
  };

  const applySuggestedGroup = (group: SuggestedMajorGroup) => {
    updateDraft({
      targetMajorQuery: group.query,
      degreePreference:
        group.recommendedDegree !== "either"
          ? group.recommendedDegree
          : draft.degreePreference,
      mathPreference: group.recommendedMath,
    });
  };

  const toggleHighlight = (item: string) => {
    const exists = draft.highlights.includes(item);
    applyStep1Change({
      highlights: exists
        ? draft.highlights.filter((x) => x !== item)
        : [...draft.highlights, item],
    });
  };

  const toggleRegion = (regionId: string) => {
    if (regionId === "any") {
      updateDraft({ preferredRegions: ["any"] });
      return;
    }
    const withoutAny = draft.preferredRegions.filter((id) => id !== "any");
    const exists = withoutAny.includes(regionId);
    const next = exists
      ? withoutAny.filter((id) => id !== regionId)
      : [...withoutAny, regionId];
    updateDraft({ preferredRegions: next.length > 0 ? next : ["any"] });
  };

  const handleGoStep = (targetStep: number) => {
    const completedSteps = Math.max(draft.completedSteps, activeStep);
    const next = {
      ...draft,
      completedSteps,
      updatedAt: new Date().toISOString(),
    };
    setDraft(next);
    onSaveProfile(next, true);
    setActiveStep(targetStep);
  };

  const handleRunRecommend = async (preferAi: boolean) => {
    if (!draft.targetMajorQuery.trim()) {
      setWizardExpanded(true);
      setActiveStep(2);
      onNotify("请先在第 2 步填写您的意向考研专业或学科方向（如：金融、法律、计算机技术、教育）");
      return;
    }

    if (preferAi && !aiReady) {
      onNotify("尚未配置可用大模型服务，请先填写 API Key 或使用本地智能推荐");
      onOpenAiConfig();
      return;
    }

    const savedProfile: UserProfile = {
      ...draft,
      completedSteps: 4,
      updatedAt: new Date().toISOString(),
    };
    setDraft(savedProfile);
    onSaveProfile(savedProfile, true);

    setGeneratingMode(preferAi ? "ai" : "offline");
    setWarnings([]);
    try {
      const res = await generateSchoolRecommendations({
        profile: savedProfile,
        aiConfig,
        subjects,
        pastPapers,
        preferAi,
      });
      setWarnings(res.warnings);
      const ts = new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      onSaveRecommendations(
        res.recommendations,
        ts,
        res.engine === "ai"
          ? `已由 ${aiConfig.providerLabel} 生成 ${res.recommendations.length} 个梯队择校方案`
          : `已通过本地智能择校引擎生成 ${res.recommendations.length} 个梯队推荐`,
      );
      setSelectedIds(res.recommendations.slice(0, 6).map((r) => r.id));
      setWizardExpanded(false);
    } finally {
      setGeneratingMode(null);
    }
  };

  const filteredRecommendations = useMemo(() => {
    return recommendations.filter((rec) => {
      if (tierFilter !== "all" && rec.tier !== tierFilter) return false;
      if (onlyPreferredRegion && !rec.inPreferredRegion) return false;
      return true;
    });
  }, [recommendations, tierFilter, onlyPreferredRegion]);

  const tierCounts = useMemo(() => {
    return {
      all: recommendations.length,
      reach: recommendations.filter((r) => r.tier === "reach").length,
      target: recommendations.filter((r) => r.tier === "target").length,
      safety: recommendations.filter((r) => r.tier === "safety").length,
    };
  }, [recommendations]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSelectAllFiltered = () => {
    const ids = filteredRecommendations.map((r) => r.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleBatchImport = async () => {
    const chosen = recommendations.filter((r) => selectedIds.includes(r.id));
    if (chosen.length === 0) {
      onNotify("请先勾选至少 1 个推荐院校专业组");
      return;
    }
    setImportingBatch(true);
    try {
      await onBatchImportRecommendations(chosen);
    } finally {
      setImportingBatch(false);
    }
  };

  const currentTierLabel =
    UNDERGRAD_TIER_OPTIONS.find((o) => o.value === draft.undergradTier)?.label ?? "";
  const currentTransferLabel =
    TRANSFER_PREF_OPTIONS.find((o) => o.value === draft.acceptTransfer)?.label ?? "";
  const currentJointLabel =
    JOINT_PROGRAM_PREF_OPTIONS.find((o) => o.value === draft.acceptJointProgram)?.label ?? "";
  const currentRegionSummary =
    draft.preferredRegions.length === 0
      ? "待选择（默认全国可匹配）"
      : draft.preferredRegions.includes("any")
        ? "全国不限"
        : draft.preferredRegions
            .map((id) => REGION_GROUPS.find((g) => g.id === id)?.label ?? id)
            .join(" / ");

  const renderTierGroup = (tier: RecommendationTier) => {
    const items = filteredRecommendations.filter((r) => r.tier === tier);
    if (items.length === 0) return null;
    const meta = RECOMMENDATION_TIER_META[tier];

    return (
      <div key={tier} className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-bold ${meta.badgeClass}`}
            >
              {meta.label}
            </span>
            <span className="text-xs text-slate-500">共 {items.length} 组候选方案</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {items.map((rec) => {
            const isSelected = selectedIds.includes(rec.id);
            const alreadyInLib = existingUnivNames.has(rec.universityName.trim());
            const isCurrentGoal = activeGoalUnivName === rec.universityName.trim();

            return (
              <div
                key={rec.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-xs transition ${
                  isSelected ? "border-indigo-400 ring-2 ring-indigo-500/15" : meta.borderClass
                }`}
              >
                <div>
                  {/* 顶部校徽、校名、匹配分、勾选 */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <UniversityLogo
                        name={rec.universityName}
                        shortName={rec.shortName}
                        logoUrl={rec.logoUrl}
                        badgeColor={rec.badgeColor}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="truncate text-base font-bold text-slate-900">
                            {rec.universityName}
                          </h4>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {rec.province}·{rec.city} · {rec.regionZone}
                          </span>
                          {alreadyInLib && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              已入库
                            </span>
                          )}
                          {isCurrentGoal && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              <Target className="h-3 w-3" />
                              当前主目标
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {rec.tags.map((t) => (
                            <span
                              key={t}
                              className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              {t}
                            </span>
                          ))}
                          <span className="text-[11px] text-slate-400">· {rec.difficultyLabel}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400">匹配度</div>
                        <div className="text-base font-extrabold text-indigo-600">
                          {rec.matchScore}%
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleSelectId(rec.id)}
                        className={`flex h-6 w-6 items-center justify-center rounded-lg border transition ${
                          isSelected
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-300 bg-white text-transparent hover:border-indigo-400"
                        }`}
                        title="勾选加入批量导入"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 专业组与初试科目信息 */}
                  <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900">
                        {rec.majorCode} {rec.majorName}
                        <span className="ml-1.5 font-normal text-slate-500">
                          （{rec.degreeType} · {rec.studyMode}）
                        </span>
                      </div>
                      <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                        预估线 {rec.estimatedScoreRange} 分
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      招生学院：{rec.college}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/80">
                        {rec.examPolitics.split(" ")[0]}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/80">
                        {rec.examEnglish}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/80">
                        {rec.examMath}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200/80">
                        {rec.examMajor}
                      </span>
                    </div>
                    {rec.referenceBooks && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600 ring-1 ring-slate-200/70">
                        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                        <span className="line-clamp-2">
                          <span className="font-semibold text-slate-700">核心参考书：</span>
                          {rec.referenceBooks}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 特色徽章 */}
                  {rec.specialBadges.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {rec.specialBadges.map((b) => (
                        <span
                          key={b}
                          className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* 个性化推荐理由与风险提示 */}
                  <div className="mt-3 space-y-1.5 text-xs">
                    {rec.reasons.map((reason, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{reason}</span>
                      </div>
                    ))}
                    {rec.risks.map((risk, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-amber-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{risk}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 底部单校行动按钮 */}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => void onApplySingleRecommendation(rec, false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition hover:bg-slate-50"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-slate-500" />
                    {alreadyInLib ? "合并更新至院校库" : "加入院校库"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onApplySingleRecommendation(rec, true)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition hover:bg-indigo-700"
                  >
                    <Target className="h-3.5 w-3.5" />
                    设为目标一志愿并更新规划
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const showOnboardingBanner =
    draft.completedSteps === 0 && !draft.updatedAt && recommendations.length === 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-6 py-5 lg:px-8">
      {/* 首次启动个性化引导横幅 */}
      {showOnboardingBanner && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-white to-violet-50/70 p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                <Sparkles className="h-3 w-3" />
                首次启用引导 · 个性化个人备考工作台
              </div>
              <h2 className="mt-2 text-lg font-bold text-slate-900">
                欢迎使用研路 GradPath —— 请先定制属于你的考研画像
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                我们没有为你预填任何假的目标院校、默认专业或虚假复习进度。完成下方 4 步填写（约 1 分钟），系统将按你的本科背景与真实需求生成多梯队择校推荐，并在设为主目标后按实际考纲创建专属科目与计划。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onSkipOnboarding && (
                <button
                  type="button"
                  onClick={onSkipOnboarding}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
                >
                  先去备考总览逛逛
                </button>
              )}
              {onLoadDemoData && (
                <button
                  type="button"
                  onClick={onLoadDemoData}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 whitespace-nowrap hover:bg-indigo-100"
                >
                  加载 408 示范数据体验
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 顶部页头 */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <UserRound className="h-6 w-6 text-indigo-600" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              我的信息 · 个人画像与智能择校
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            完善本科资历、意向区域与调剂/联培态度后，系统将为你推荐多梯队「院校 + 专业组」并一键同步学习规划。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWizardExpanded((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
          >
            {wizardExpanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                收起信息问卷
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                修改我的信息
              </>
            )}
          </button>

          <button
            type="button"
            disabled={generatingMode !== null}
            onClick={() => void handleRunRecommend(false)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 whitespace-nowrap hover:bg-indigo-100 disabled:opacity-60"
          >
            {generatingMode === "offline" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            本地智能推荐
          </button>

          <button
            type="button"
            disabled={generatingMode !== null}
            onClick={() => void handleRunRecommend(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shadow-xs hover:bg-indigo-700 disabled:opacity-60"
          >
            {generatingMode === "ai" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {aiReady ? "AI 深度择校推荐" : "配置并启用 AI 推荐"}
          </button>
        </div>
      </div>

      {/* 竞争力画像总览卡 */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-indigo-600 text-white">
              <span className="text-lg leading-none font-extrabold">
                {evaluation.overallScore}
              </span>
              <span className="mt-0.5 text-[10px] text-indigo-100">综合分</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-900">
                {evaluation.positionTitle}
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {evaluation.diagnosis}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
              {draft.undergradSchool || "未填本科"} · {currentTierLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              <Compass className="h-3.5 w-3.5 text-indigo-600" />
              意向：{draft.targetMajorQuery || "未填专业"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              <MapPin className="h-3.5 w-3.5 text-indigo-600" />
              区域：{currentRegionSummary}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700">
              <GitBranch className="h-3.5 w-3.5" />
              调剂：{currentTransferLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 font-medium text-sky-700">
              <Layers className="h-3.5 w-3.5" />
              联培：{currentJointLabel}
            </span>
          </div>

          {evaluation.localTestSummary && (
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              <Award className="h-3.5 w-3.5" />
              {evaluation.localTestSummary}
            </div>
          )}
        </div>

        {/* 4 维分项进度条 */}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 lg:col-span-5">
          {evaluation.dimensions.map((dim) => (
            <div key={dim.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">{dim.label}</span>
                <span className="font-bold text-slate-900">{dim.score}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all"
                  style={{ width: `${dim.score}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4 步交互式问卷向导 */}
      {wizardExpanded && (
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          {/* 步骤导航条 */}
          <div className="grid grid-cols-2 gap-2 border-b border-slate-100 p-4 md:grid-cols-4">
            {STEP_TITLES.map((item) => {
              const active = activeStep === item.step;
              const passed = draft.completedSteps >= item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => handleGoStep(item.step)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-indigo-500 bg-indigo-50/80"
                      : "border-slate-200/80 bg-slate-50/60 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      active
                        ? "bg-indigo-600 text-white"
                        : passed
                          ? "bg-emerald-500 text-white"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {passed && !active ? <Check className="h-3.5 w-3.5" /> : item.step}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`truncate text-xs font-bold ${
                        active ? "text-indigo-900" : "text-slate-800"
                      }`}
                    >
                      {item.title}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 问卷步骤内容区 */}
          <div className="p-6">
            {activeStep === 1 && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {/* 本科院校 + 自动联想 */}
                  <div className="relative">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      本科毕业 / 就读院校
                    </label>
                    <input
                      value={draft.undergradSchool}
                      onFocus={() => setSchoolSuggestOpen(true)}
                      onBlur={() => setTimeout(() => setSchoolSuggestOpen(false), 180)}
                      onChange={(e) => {
                        applyStep1Change({ undergradSchool: e.target.value });
                        setSchoolSuggestOpen(true);
                        setShowAllSchoolMajors(false);
                        setUseCommonMajorFallback(false);
                        setSelectedDisciplineFilter("all");
                      }}
                      placeholder="输入院校名自动识别层次与本校专业，如 南京师范大学"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                    {schoolSuggestOpen && schoolSuggestions.length > 0 && (
                      <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                        {schoolSuggestions.map((entry) => (
                          <button
                            key={entry.name}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyStep1Change({
                                undergradSchool: entry.name,
                                undergradTier: inferTierFromCatalog(entry),
                              });
                              setSchoolSuggestOpen(false);
                              setShowAllSchoolMajors(false);
                              setUseCommonMajorFallback(false);
                              setSelectedDisciplineFilter("all");
                            }}
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-indigo-50"
                          >
                            <span className="font-semibold text-slate-900">
                              {entry.name}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {entry.province} · {entry.tags.slice(0, 2).join("/")}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      本科专业名称
                      <span className="ml-1.5 font-normal text-indigo-600">
                        {schoolUndergradMajors.length > 0
                          ? `（已联动「${matchedUndergradSchool?.shortName || effectiveSchoolName}」共 ${schoolUndergradMajors.length} 个专业，点选同步第 2 步）`
                          : "（支持输入/搜索定位，点选后自动更新第 2 步专业组）"}
                      </span>
                    </label>
                    <input
                      value={draft.undergradMajor}
                      onFocus={() => setUndergradMajorSuggestOpen(true)}
                      onBlur={() =>
                        setTimeout(() => setUndergradMajorSuggestOpen(false), 180)
                      }
                      onChange={(e) => {
                        applyStep1Change({ undergradMajor: e.target.value });
                        setUndergradMajorSuggestOpen(true);
                      }}
                      placeholder={
                        schoolUndergradMajors.length > 0
                          ? `搜「${matchedUndergradSchool?.shortName || effectiveSchoolName}」本校专业或直接输入，如 能源与动力工程`
                          : "如 能源与动力工程 / 软件工程 / 金融学 / 法学 / 口腔医学"
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                    {undergradMajorSuggestOpen &&
                      (filteredSchoolUndergradMajors.length > 0 ||
                        undergradMajorSuggestions.length > 0) && (
                        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                          {filteredSchoolUndergradMajors.length > 0 && (
                            <>
                              <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/60 px-3 py-1.5 text-[10px] font-semibold text-indigo-700">
                                <span>
                                  「{effectiveSchoolName}」本校开设专业（点选关联第 2 步）
                                </span>
                                <span>
                                  {liveSchoolMajorEntry
                                    ? "联网实时核验"
                                    : offlineSchoolMajors.length > 0
                                      ? "官方全量目录"
                                      : "学科画像目录"}{" "}
                                  · 匹配 {filteredSchoolUndergradMajors.length} 项
                                </span>
                              </div>
                              {filteredSchoolUndergradMajors.map((item) => (
                                <button
                                  key={`school-${item.majorCode}-${item.name}`}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    applyStep1Change({ undergradMajor: item.name });
                                    setUndergradMajorSuggestOpen(false);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-indigo-50"
                                >
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <span className="truncate font-semibold text-slate-900">
                                      {item.name}
                                    </span>
                                    {item.isFeatured && (
                                      <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                                        国家一流
                                      </span>
                                    )}
                                    {item.isExact && (
                                      <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                        本校收录
                                      </span>
                                    )}
                                  </span>
                                  <span className="max-w-[52%] shrink-0 truncate text-[10px] text-slate-500">
                                    {item.college} · {item.majorCode} {item.postgradName}
                                  </span>
                                </button>
                              ))}
                            </>
                          )}
                          {undergradMajorSuggestions.length > 0 && (
                            <>
                              <div className="border-y border-slate-100 bg-slate-50 px-3 py-1.5 text-[10px] font-semibold text-slate-400">
                                全国 {majorStats.majorCount} 专业目录补充（如本校未收录或交叉方向）
                              </div>
                              {undergradMajorSuggestions.map((item) => (
                                <button
                                  key={`dir-${item.code}-${item.name}`}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    applyStep1Change({ undergradMajor: item.name });
                                    setUndergradMajorSuggestOpen(false);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-indigo-50"
                                >
                                  <span className="font-semibold text-slate-900">
                                    {item.name}
                                  </span>
                                  <span className="shrink-0 text-[10px] text-slate-500">
                                    {item.disciplineName} · {item.groupName}
                                  </span>
                                </button>
                              ))}
                            </>
                          )}
                        </div>
                      )}
                  </div>
                </div>

                {/* 本校专业快选 / 通用专业快速点选 */}
                {schoolUndergradMajors.length > 0 && !useCommonMajorFallback ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="text-[11px] font-semibold text-indigo-700">
                          {effectiveSchoolName} 本校专业快选（共 {schoolUndergradMajors.length} 个）
                        </label>
                        {liveSchoolMajorEntry ? (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            已联网核验 {liveSchoolMajorEntry.syncedAt.slice(5, 10)}
                          </span>
                        ) : offlineSchoolMajors.length > 0 ? (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            官方全量 {offlineSchoolMajors.length} 个
                          </span>
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            学科画像 {schoolUndergradMajors.length} 个
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {effectiveSchoolName.length >= 2 && (
                          <button
                            type="button"
                            disabled={liveSyncing}
                            onClick={() => void handleSyncSchoolMajors()}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
                            title="在线核验并缓存该校当年官方全部本科专业（支持全国近 3000 所高校）"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${liveSyncing ? "animate-spin" : ""}`}
                            />
                            {liveSyncing ? "核验同步中..." : "联网核验最新专业"}
                          </button>
                        )}
                        {schoolUndergradMajors.length > 16 &&
                          selectedDisciplineFilter === "all" && (
                            <button
                              type="button"
                              onClick={() => setShowAllSchoolMajors((v) => !v)}
                              className="font-medium text-indigo-600 hover:underline"
                            >
                              {showAllSchoolMajors
                                ? "收起精简"
                                : `展开全部 (${schoolUndergradMajors.length})`}
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => setUseCommonMajorFallback(true)}
                          className="text-slate-500 hover:text-indigo-600 hover:underline"
                        >
                          切看全国通用专业
                        </button>
                      </div>
                    </div>

                    {schoolUndergradMajors.length > 16 && disciplineBuckets.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedDisciplineFilter("all")}
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                            selectedDisciplineFilter === "all"
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          全部 ({schoolUndergradMajors.length})
                        </button>
                        {disciplineBuckets.map((b) => (
                          <button
                            key={b.name}
                            type="button"
                            onClick={() => setSelectedDisciplineFilter(b.name)}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                              selectedDisciplineFilter === b.name
                                ? "bg-indigo-600 text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                          >
                            {b.name} ({b.count})
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {visibleQuickSchoolMajors.map((item) => {
                        const active = draft.undergradMajor.trim() === item.name;
                        return (
                          <button
                            key={`${item.majorCode}-${item.name}`}
                            type="button"
                            title={`${item.college} · 对应考研 ${item.majorCode} ${item.postgradName}${item.isFeatured ? " · 国家一流/特色专业" : ""}`}
                            onClick={() => applyStep1Change({ undergradMajor: item.name })}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition ${
                              active
                                ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/50"
                            }`}
                          >
                            {(item.isExact || item.isFeatured) && (
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  item.isExact ? "bg-emerald-500" : "bg-amber-500"
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            <span>{item.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-medium text-slate-500">
                        常见本科专业快选（点击自动同步第 2 步目标专业组与考纲偏好）
                      </label>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {effectiveSchoolName.length >= 2 && (
                          <button
                            type="button"
                            disabled={liveSyncing}
                            onClick={() => void handleSyncSchoolMajors()}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${liveSyncing ? "animate-spin" : ""}`}
                            />
                            {liveSyncing
                              ? "核验同步中..."
                              : `联网核验「${effectiveSchoolName}」本校专业`}
                          </button>
                        )}
                        {schoolUndergradMajors.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setUseCommonMajorFallback(false)}
                            className="font-medium text-indigo-600 hover:underline"
                          >
                            返回 {effectiveSchoolName} 本校专业
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {COMMON_UNDERGRAD_MAJORS.map((m) => {
                        const active = draft.undergradMajor.trim() === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => applyStep1Change({ undergradMajor: m })}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition ${
                              active
                                ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                                : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {m}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 本科院校梯队 */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    本科院校层次（资历评估参考）
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
                    {UNDERGRAD_TIER_OPTIONS.map((opt) => {
                      const active = draft.undergradTier === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => applyStep1Change({ undergradTier: opt.value })}
                          className={`rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50/70"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 绩点与英语水平 */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      GPA / 本科均分（选填）
                    </label>
                    <input
                      value={draft.gpaText}
                      onChange={(e) => updateDraft({ gpaText: e.target.value })}
                      placeholder="如 3.45/4.0 或 85分"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      本科专业排名区间
                    </label>
                    <select
                      value={draft.gpaRank}
                      onChange={(e) =>
                        applyStep1Change({ gpaRank: e.target.value as UserProfile["gpaRank"] })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {GPA_RANK_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      四六级 / 外语资历
                    </label>
                    <select
                      value={draft.englishLevel}
                      onChange={(e) =>
                        applyStep1Change({
                          englishLevel: e.target.value as UserProfile["englishLevel"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {ENGLISH_LEVEL_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 个人加分项 */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    复试与背景加分项（可多选）
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {HIGHLIGHT_OPTIONS.map((item) => {
                      const active = draft.highlights.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleHighlight(item)}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeStep === 2 && (
              <div className="space-y-5">
                {/* 第一步联动提示条 */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2 text-indigo-900">
                    <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" />
                    <span>
                      <strong className="font-bold">【{step2Suggestion.detectedTrackLabel}】</strong>
                      {step2Suggestion.summaryHint}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft({
                        targetMajorQuery: step2Suggestion.defaultMajorQuery,
                        degreePreference: step2Suggestion.defaultDegreePreference,
                        mathPreference: step2Suggestion.defaultMathPreference,
                      })
                    }
                    className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 whitespace-nowrap hover:bg-indigo-50"
                  >
                    重置为自动推荐
                  </button>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    与本科专业的关联程度
                    <span className="ml-1.5 font-normal text-slate-400">
                      （切换模式将实时刷新下方推荐专业组）
                    </span>
                  </label>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    {CROSS_MAJOR_OPTIONS.map((opt) => {
                      const active = draft.crossMajorMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => applyStep1Change({ crossMajorMode: opt.value })}
                          className={`rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50/70"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="relative">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      意向考研专业（精准检索 {majorStats.majorCount} 个标准 6 位专业代码或名称）
                    </label>
                    <input
                      value={draft.targetMajorQuery}
                      onFocus={() => setTargetMajorSuggestOpen(true)}
                      onBlur={() =>
                        setTimeout(() => setTargetMajorSuggestOpen(false), 180)
                      }
                      onChange={(e) => {
                        updateDraft({ targetMajorQuery: e.target.value });
                        setTargetMajorSuggestOpen(true);
                      }}
                      placeholder="输入代码或关键词精准定位，如 085404 计算机技术、085801 电气工程、025100 金融"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                    {targetMajorSuggestOpen && targetMajorSuggestions.length > 0 && (
                      <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                        <div className="border-b border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[10px] font-semibold text-slate-500">
                          从 {majorStats.majorCount} 个考研标准专业代码库精准定位（自动切换学硕/专硕偏好）
                        </div>
                        {targetMajorSuggestions.map((item) => (
                          <button
                            key={item.code}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              updateDraft({
                                targetMajorQuery: `${item.code} ${item.name}`,
                                degreePreference:
                                  item.degreeType === "专硕"
                                    ? "professional"
                                    : "academic",
                              });
                              setTargetMajorSuggestOpen(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-indigo-50"
                          >
                            <div className="min-w-0 truncate">
                              <span className="mr-1.5 font-mono font-bold text-indigo-600">
                                {item.code}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {item.name}
                              </span>
                            </div>
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {item.disciplineName} · {item.degreeType}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-3">
                    <div className="mb-2 text-[11px] font-semibold text-slate-600">
                      根据你的本科背景推荐以下考研专业（点击选中并同步考纲偏好，已附推荐理由与核心书目）：
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                      {step2Suggestion.suggestedGroups.map((group) => {
                        const active = draft.targetMajorQuery.trim() === group.query.trim();
                        return (
                          <button
                            key={group.query}
                            type="button"
                            onClick={() => applySuggestedGroup(group)}
                            className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                              active
                                ? "border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-500/20"
                                : "border-slate-200 bg-slate-50/60 hover:bg-white"
                            }`}
                          >
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">
                                  {group.label}
                                </span>
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                    active
                                      ? "bg-indigo-600 text-white"
                                      : "bg-indigo-50 text-indigo-700"
                                  }`}
                                >
                                  {group.tag}
                                </span>
                              </div>
                              <div className="mt-1 text-[11px] font-medium text-indigo-700">
                                {group.examBrief}
                              </div>
                              {group.recommendReason && (
                                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                                  <span className="font-semibold text-slate-700">推荐理由：</span>
                                  {group.recommendReason}
                                </p>
                              )}
                            </div>
                            <div className="mt-2 space-y-1 border-t border-slate-200/70 pt-2">
                              {group.recommendedBooksBrief && (
                                <div className="line-clamp-2 text-[10px] leading-snug text-slate-500">
                                  <span className="font-semibold text-slate-600">核心书目：</span>
                                  {group.recommendedBooksBrief}
                                </div>
                              )}
                              {typeof group.offeringSchoolCount === "number" && (
                                <div className="text-[10px] font-medium text-emerald-700">
                                  内置院校库匹配开设：{group.offeringSchoolCount} 所高校
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      学位类型偏好
                    </label>
                    <select
                      value={draft.degreePreference}
                      onChange={(e) =>
                        updateDraft({
                          degreePreference: e.target.value as UserProfile["degreePreference"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {DEGREE_PREF_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      学习方式偏好
                    </label>
                    <select
                      value={draft.studyModePreference}
                      onChange={(e) =>
                        updateDraft({
                          studyModePreference: e.target.value as UserProfile["studyModePreference"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {STUDY_MODE_PREF_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    数学与专业课考纲接受度
                  </label>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    {MATH_PREF_OPTIONS.map((opt) => {
                      const active = draft.mathPreference === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateDraft({ mathPreference: opt.value })}
                          className={`rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50/70"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeStep === 3 && (
              <div className="space-y-5">
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    意向城市群与区域（可多选，影响推荐院校区位权重与就业环境）
                  </label>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                    {REGION_GROUPS.map((g) => {
                      const active = draft.preferredRegions.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => toggleRegion(g.id)}
                          className={`rounded-xl border p-2.5 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50/80"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{g.label}</div>
                          <div className="mt-0.5 truncate text-[10px] text-slate-500">
                            {g.subLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 调剂与联合培养核心决策 */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-slate-700">
                      是否接受校内 / 校外调剂？
                    </label>
                    <div className="space-y-2">
                      {TRANSFER_PREF_OPTIONS.map((opt) => {
                        const active = draft.acceptTransfer === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateDraft({ acceptTransfer: opt.value })}
                            className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition ${
                              active
                                ? "border-indigo-500 bg-indigo-50/70"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div>
                              <div className="text-xs font-bold text-slate-900">
                                {opt.label}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {opt.desc}
                              </div>
                            </div>
                            {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-semibold text-slate-700">
                      是否接受联合培养 / 异地研究院？
                    </label>
                    <div className="space-y-2">
                      {JOINT_PROGRAM_PREF_OPTIONS.map((opt) => {
                        const active = draft.acceptJointProgram === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateDraft({ acceptJointProgram: opt.value })}
                            className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition ${
                              active
                                ? "border-indigo-500 bg-indigo-50/70"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}
                          >
                            <div>
                              <div className="text-xs font-bold text-slate-900">
                                {opt.label}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {opt.desc}
                              </div>
                            </div>
                            {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 分区策略、学费、发展导向、宿舍 */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      国家线 A/B 区策略
                    </label>
                    <select
                      value={draft.regionZonePreference}
                      onChange={(e) =>
                        updateDraft({
                          regionZonePreference: e.target
                            .value as UserProfile["regionZonePreference"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {REGION_ZONE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      学费承受范围
                    </label>
                    <select
                      value={draft.tuitionBudget}
                      onChange={(e) =>
                        updateDraft({
                          tuitionBudget: e.target.value as UserProfile["tuitionBudget"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {TUITION_BUDGET_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      毕业主要发展方向
                    </label>
                    <select
                      value={draft.careerGoal}
                      onChange={(e) =>
                        updateDraft({
                          careerGoal: e.target.value as UserProfile["careerGoal"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {CAREER_GOAL_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={draft.requireDormitory}
                    onChange={(e) => updateDraft({ requireDormitory: e.target.checked })}
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>对校内宿舍敏感（选中后将对不保证专硕宿舍的院校做风险标注）</span>
                </label>
              </div>
            )}

            {activeStep === 4 && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      当前考生身份
                    </label>
                    <select
                      value={draft.candidateStatus}
                      onChange={(e) =>
                        updateDraft({
                          candidateStatus: e.target.value as UserProfile["candidateStatus"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {CANDIDATE_STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      日均有效复习时长
                    </label>
                    <select
                      value={draft.dailyHours}
                      onChange={(e) =>
                        updateDraft({
                          dailyHours: e.target.value as UserProfile["dailyHours"],
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {DAILY_HOURS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      当前复习进度阶段
                    </label>
                    <select
                      value={draft.prepStage}
                      onChange={(e) =>
                        updateDraft({ prepStage: e.target.value as StudyStage })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    >
                      {STUDY_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}阶段
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 四科能力自评 */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    各科基础与应试能力自评（1分偏弱 · 5分优势）
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        { key: "politics", label: "思想政治理论" },
                        { key: "english", label: "考研英语" },
                        { key: "math", label: "考研数学 / 逻辑" },
                        { key: "major", label: "专业课基础" },
                      ] as const
                    ).map((sub) => {
                      const val = draft.selfRatings[sub.key];
                      return (
                        <div
                          key={sub.key}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                            <span>{sub.label}</span>
                            <span className="text-indigo-600">{val} / 5</span>
                          </div>
                          <div className="mt-2 flex items-center gap-1">
                            {([1, 2, 3, 4, 5] as SkillRating[]).map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() =>
                                  updateDraft({
                                    selfRatings: {
                                      ...draft.selfRatings,
                                      [sub.key]: star,
                                    },
                                  })
                                }
                                className="rounded p-0.5 transition hover:scale-110"
                                title={`${star} 分`}
                              >
                                <Star
                                  className={`h-4 w-4 ${
                                    star <= val
                                      ? "fill-amber-400 text-amber-400"
                                      : "text-slate-300"
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 风险偏好 */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    择校风险策略偏好
                  </label>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    {RISK_PREF_OPTIONS.map((opt) => {
                      const active = draft.riskPreference === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateDraft({ riskPreference: opt.value })}
                          className={`rounded-xl border p-3 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50/70"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    补充诉求 / 避坑偏好（AI 深度推荐重点参考）
                  </label>
                  <textarea
                    rows={2}
                    value={draft.extraNotes}
                    onChange={(e) => updateDraft({ extraNotes: e.target.value })}
                    placeholder="例如：希望保护一志愿、不歧视双非本科、尽量避开专业课压分严重地区、希望有大厂合作导师..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* 向导底部操作栏 */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                disabled={activeStep === 1}
                onClick={() => handleGoStep(Math.max(1, activeStep - 1))}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                上一步
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSaveProfile({
                      ...draft,
                      completedSteps: Math.max(draft.completedSteps, activeStep),
                      updatedAt: new Date().toISOString(),
                    });
                    onNotify("已保存当前个人信息");
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
                >
                  仅保存信息
                </button>

                {activeStep < 4 ? (
                  <button
                    type="button"
                    onClick={() => handleGoStep(activeStep + 1)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
                  >
                    保存并下一步
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={generatingMode !== null}
                      onClick={() => void handleRunRecommend(false)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 whitespace-nowrap hover:bg-indigo-100"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      生成多梯队推荐（离线引擎）
                    </button>
                    {aiReady && (
                      <button
                        type="button"
                        disabled={generatingMode !== null}
                        onClick={() => void handleRunRecommend(true)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
                      >
                        <Bot className="h-3.5 w-3.5" />
                        生成 AI 深度推荐
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 警告提示（如 AI 降级通知） */}
      {warnings.map((w, i) => (
        <div
          key={i}
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>{w}</span>
        </div>
      ))}

      {/* 多梯队院校+专业组推荐列表 */}
      {recommendations.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Sparkles className="h-8 w-8 text-indigo-500" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            完成上方 4 步画像，一键获取冲/稳/保三梯队院校专业组
          </h3>
          <p className="mt-1 max-w-lg text-xs text-slate-500">
            系统会综合你的本科资历、GPA、英语四六级、意向区域、是否接受调剂与联培等条件，一次性输出 9~12 个候选院校专业组供你对比勾选。
          </p>
          <button
            type="button"
            onClick={() => void handleRunRecommend(false)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Sparkles className="h-4 w-4" />
            立即按当前信息生成择校推荐
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* 推荐控制栏 */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: `全部候选 (${tierCounts.all})` },
                  { id: "reach", label: `冲刺 (${tierCounts.reach})` },
                  { id: "target", label: `稳妥目标 (${tierCounts.target})` },
                  { id: "safety", label: `保底 (${tierCounts.safety})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTierFilter(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    tierFilter === tab.id
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}

              <label className="ml-2 flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={onlyPreferredRegion}
                  onChange={(e) => setOnlyPreferredRegion(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                仅看意向区域内
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {recommendationsUpdatedAt && (
                <span className="text-[11px] text-slate-400">
                  生成于 {recommendationsUpdatedAt}
                </span>
              )}
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
              >
                全选 / 取消当前
              </button>
              <button
                type="button"
                disabled={importingBatch || selectedIds.length === 0}
                onClick={() => void handleBatchImport()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700 disabled:opacity-50"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                {importingBatch
                  ? "正在导入..."
                  : `批量加入院校库（已选 ${selectedIds.length}）`}
              </button>
            </div>
          </div>

          {/* 分梯队渲染 */}
          {filteredRecommendations.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              当前筛选条件下暂无候选院校，可取消「仅看意向区域内」查看跨区拓展建议。
            </div>
          ) : (
            <div className="space-y-6">
              {(["reach", "target", "safety"] as RecommendationTier[]).map((tier) =>
                renderTierGroup(tier),
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

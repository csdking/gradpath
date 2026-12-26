import { StudyBanner } from "./StudyBanner";
import { runExclusive } from "../utils/exclusiveAction";
import { errorMessage } from "../utils/errorMessage";
import {
  Award,
  CheckCircle2,
  Compass,
  GitBranch,
  GraduationCap,
  Layers,
  MapPin,
  RefreshCw,
  Sparkles,
  Star,
  Timer,
  Target,
  ArrowRight,
  Database,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FlatMajorDirectoryItem } from "../db/majorDirectory";
import type { SchoolUndergradMajorOption } from "../db/universityMajorDb";
import type { SuggestedMajorGroup } from "../utils/schoolRecommender";
import {
  expandOfflineSchoolMajors,
  getLiveCachedSchoolMajors,
  getLoadedOfflineCatalog,
  loadOfflineUndergradMajorCatalog,
  syncSchoolUndergradMajorsOnline,
} from "../utils/schoolMajorLiveSync";
import type {
  SkillRating,
  StudyStage,
  UndergradTier,
  UserProfile,
} from "../types/study";
import { STUDY_STAGES } from "../types/study";
import { isAiReady } from "../utils/aiConfig";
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
  REGION_GROUPS,
  REGION_ZONE_OPTIONS,
  RISK_PREF_OPTIONS,
  STUDY_MODE_PREF_OPTIONS,
  TRANSFER_PREF_OPTIONS,
  TUITION_BUDGET_OPTIONS,
  UNDERGRAD_TIER_OPTIONS,
  applyManualProfileChange,
  evaluateCandidateProfile,
  isComputingMajor,
} from "../utils/profileOptions";

async function loadSchoolDirectory() {
  const [schools, schoolMajors] = await Promise.all([
    import("../db/chinaUniversityCatalog"), import("../db/universityMajorDb"),
  ]);
  return {
    exactSchool: schools.findExactCatalogUniversity,
    inferTier: schools.inferTierFromCatalog,
    searchSchools: schools.searchCatalogUniversities,
    resolveSchool: schoolMajors.resolveCatalogUniversity,
    mergeUndergradMajors: schoolMajors.mergeSchoolUndergradMajors,
  };
}

import { ProfileRecommendationsPanel } from "./profile/ProfileRecommendationsPanel";
import type { ActiveGoalLink, AiConfig, PastPaperRecord, SchoolRecommendation, SubjectItem } from "../types/study";
import type { University } from "../types/university";

async function loadProfileRecommender() {
  const [module] = await Promise.all([import("../utils/schoolRecommender"), loadOfflineUndergradMajorCatalog()]);
  return module;
}

export type ProfileDraft = { profile: UserProfile; draft: UserProfile; pendingMajor: boolean; typedSchool: string };

interface ProfileViewProps {
  onShowAdmissions: (query: string) => void;
  profile: UserProfile;
  draftCache: React.RefObject<ProfileDraft | null>;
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
  replacingWorkspace: boolean;
  planBusy: boolean;
  canUseWorkspace: () => boolean;
  onNotify: (msg: string) => void;
}

export function ProfileView({
  onShowAdmissions,
  profile,
  draftCache,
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
  replacingWorkspace,
  planBusy,
  canUseWorkspace,
  onNotify,
}: ProfileViewProps) {
  const [cached] = useState(() => draftCache.current?.profile === profile ? draftCache.current : null);
  const [draft, setDraft] = useState<UserProfile>(cached?.draft ?? profile);
  const previousProfile = useRef(profile);
  const typedSchool = useRef(cached?.typedSchool ?? "");
  const targetMajorRef = useRef<HTMLInputElement>(null);
  const [browseDirections, setBrowseDirections] = useState(false);
  const [showDirectionDetails, setShowDirectionDetails] = useState(false);
  const hasMajor = Boolean(draft.undergradMajor.trim());
  const showDirectionSuggestions = hasMajor || browseDirections;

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



  const [generatingMode, setGeneratingMode] = useState<"offline" | "ai" | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const results = useRef<HTMLDivElement>(null);
  const revealResults = useRef(false);
  useLayoutEffect(() => {
    if (!revealResults.current) return;
    revealResults.current = false;
    results.current?.scrollIntoView({ block: "start" });
  }, [recommendations]);

  const generating = useRef(false);
  const applying = useRef(false);

  const [applyingNow, setApplyingNow] = useState(false);
  const applicationBusy = applyingNow || replacingWorkspace;

  const aiReady = isAiReady(aiConfig);
  const evaluation = useMemo(
    () => evaluateCandidateProfile(draft, subjects, pastPapers),
    [draft, subjects, pastPapers],
  );
  const [schoolDirectory, setSchoolDirectory] = useState<Awaited<ReturnType<typeof loadSchoolDirectory>>>();
  const [majorDirectory, setMajorDirectory] = useState<typeof import("../db/majorDirectory")>();
  const [recommender, setRecommender] = useState<typeof import("../utils/schoolRecommender")>();
  const [step2Failed, setStep2Failed] = useState(false);
  const mounted = useRef(false);
  const backgroundRequest = useRef(0);
  const requestedMajor = useRef(draft.undergradMajor);
  const pendingBackground = useRef(cached?.pendingMajor ?? false);
  const [backgroundLoading, setBackgroundLoading] = useState(false);
  useLayoutEffect(() => {
    draftCache.current = { profile, draft, pendingMajor: pendingBackground.current, typedSchool: typedSchool.current };
  }, [profile, draft, backgroundLoading, draftCache]);
  useEffect(() => {
    if (previousProfile.current === profile) return;
    previousProfile.current = profile;
    typedSchool.current = "";
    backgroundRequest.current++;
    requestedMajor.current = profile.undergradMajor;
    pendingBackground.current = false;
    setBackgroundLoading(false);
    setDraft(profile);
  }, [profile]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const needsSchoolDirectory = Boolean(draft.undergradSchool.trim());
  const needsMajorDirectory = Boolean(draft.undergradMajor.trim()) || (targetMajorSuggestOpen && Boolean(draft.targetMajorQuery.trim()));
  useEffect(() => {
    if (!needsSchoolDirectory || schoolDirectory) return;
    let cancelled = false;
    void loadSchoolDirectory().then((directory) => {
      if (!cancelled) setSchoolDirectory(directory);
    }).catch((error) => {
      if (!cancelled) onNotify(errorMessage("读取本科院校目录失败", error));
    });
    return () => { cancelled = true; };
  }, [needsSchoolDirectory, onNotify, schoolDirectory]);

  useEffect(() => {
    if (!needsMajorDirectory || majorDirectory) return;
    let cancelled = false;
    void import("../db/majorDirectory").then((directory) => {
      if (!cancelled) setMajorDirectory(directory);
    }).catch((error) => {
      if (!cancelled) onNotify(errorMessage("读取专业目录失败", error));
    });
    return () => { cancelled = true; };
  }, [majorDirectory, needsMajorDirectory, onNotify]);

  useEffect(() => {
    if (!showDirectionSuggestions || recommender || backgroundLoading || step2Failed) return;
    let cancelled = false;
    void loadProfileRecommender().then((module) => {
      if (cancelled) return;
      setRecommender(module);
      if (pendingBackground.current) {
        pendingBackground.current = false;
        setDraft(current => module.resetProfileGoalToAutomatic(current));
      }
    }).catch(() => {
      if (!cancelled) setStep2Failed(true);
    });
    return () => { cancelled = true; };
  }, [showDirectionSuggestions, recommender, backgroundLoading, step2Failed]);

  const step2Suggestion = useMemo(
    () => showDirectionSuggestions ? recommender?.deriveStep2FromProfile(draft, showDirectionDetails) : undefined,
    [showDirectionSuggestions, draft, recommender, showDirectionDetails],
  );
  const schoolSuggestions = useMemo(
    () => needsSchoolDirectory ? schoolDirectory?.searchSchools(draft.undergradSchool, 6) ?? [] : [],
    [draft.undergradSchool, needsSchoolDirectory, schoolDirectory],
  );
  const matchedUndergradSchool = useMemo(
    () => schoolDirectory?.resolveSchool(draft.undergradSchool),
    [draft.undergradSchool, schoolDirectory],
  );

  // 粘贴完整校名和点击下拉项使用同一层次。手动更改层次后不重复覆盖。
  useEffect(() => {
    if (!schoolDirectory || typedSchool.current !== draft.undergradSchool) return;
    typedSchool.current = "";
    const school = schoolDirectory.exactSchool(draft.undergradSchool);
    if (school) setDraft(prev => ({ ...prev, undergradTier: schoolDirectory.inferTier(school) }));
  }, [draft.undergradSchool, schoolDirectory]);

  const effectiveSchoolName =
    matchedUndergradSchool?.name ?? draft.undergradSchool.trim();

  useEffect(() => {
    if (offlineCatalogReady || (!effectiveSchoolName && !hasMajor)) return;
    let cancelled = false;
    void loadOfflineUndergradMajorCatalog().then((cat) => {
      if (!cancelled && cat) {
        setOfflineCatalogReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveSchoolName, hasMajor, offlineCatalogReady]);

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
    return schoolDirectory?.mergeUndergradMajors(effectiveSchoolName, {
      liveMajors: liveSchoolMajorEntry?.majors,
      offlineMajors: offlineSchoolMajors,
    }) ?? [];
  }, [effectiveSchoolName, liveSchoolMajorEntry, offlineSchoolMajors, schoolDirectory]);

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
          item.categoryName?.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [schoolUndergradMajors, draft.undergradMajor]);

  const undergradMajorSuggestions = useMemo(() => {
    const q = draft.undergradMajor.trim().toLowerCase();
    if (!q || !offlineCatalogReady) return [];
    const seen = new Set(schoolUndergradMajors.map(item => item.name));
    if (seen.has(draft.undergradMajor.trim())) return [];
    return (getLoadedOfflineCatalog()?.majors ?? []).filter(([name]) => {
      if (!name.toLowerCase().includes(q) || seen.has(name)) return false;
      seen.add(name);
      return true;
    }).slice(0, 8);
  }, [draft.undergradMajor, schoolUndergradMajors, offlineCatalogReady]);

  const majorCount = useMemo(() => majorDirectory?.getMajorDirectoryStats().majorCount, [majorDirectory]);

  const targetQuery = draft.targetMajorQuery.trim();
  const targetCode = useMemo(() => {
    const code = targetQuery.match(/\b(\d{4}[a-z0-9]{2})\b/i)?.[1];
    if (code) return code.toUpperCase();
    const match = majorDirectory?.findMajorDirectoryEntry(targetQuery);
    return match?.name === targetQuery ? match.code : undefined;
  }, [targetQuery, majorDirectory]);
  const previousRecommendation = recommendations[0];
  const outdated = previousRecommendation && targetCode && previousRecommendation.majorCode !== targetCode;

  const targetMajorSuggestions = useMemo<FlatMajorDirectoryItem[]>(() => {
    const q = draft.targetMajorQuery.trim();
    return majorDirectory?.searchMajorDirectory(q, 10) ?? [];
  }, [draft.targetMajorQuery, majorDirectory]);


  const updateDraft = (patch: Partial<UserProfile>) => {
    const updatedAt = new Date().toISOString();
    if (pendingBackground.current && ("targetMajorQuery" in patch || "degreePreference" in patch || "mathPreference" in patch)) {
      // 加载期间用户又手选了目标，避免迟到的请求覆盖最新输入。
      backgroundRequest.current++;
      pendingBackground.current = false;
      setBackgroundLoading(false);
    }
    setDraft((prev) => applyManualProfileChange(prev, { ...patch, updatedAt }));
  };

  const applyStep1Change = (patch: Partial<UserProfile>) => {
    const updatedAt = new Date().toISOString();
    const nextPatch = { ...patch, updatedAt };
    if (patch.crossMajorMode !== undefined && recommender) {
      setDraft((prev) => recommender.applyBackgroundProfileChange(prev, nextPatch));
      return;
    }
    if (patch.undergradMajor === undefined) {
      setDraft((prev) => ({ ...prev, ...nextPatch }));
      return;
    }
    const previousMajor = requestedMajor.current;
    requestedMajor.current = patch.undergradMajor;
    if (patch.undergradMajor.trim() === previousMajor.trim()) {
      setDraft((prev) => ({ ...prev, ...nextPatch }));
      return;
    }
    const request = ++backgroundRequest.current;
    pendingBackground.current = false;
    setBackgroundLoading(false);
    if (recommender) {
      setDraft((prev) => recommender.applyBackgroundProfileChange(prev, nextPatch));
      return;
    }
    setDraft((prev) => ({
      ...prev, ...nextPatch,
      ...(prev.automaticGoal?.targetMajorQuery === prev.targetMajorQuery ? { targetMajorQuery: "", automaticGoal: undefined } : {}),
    }));
    const nextMajor = patch.undergradMajor.trim();
    if (!nextMajor) return;
    setStep2Failed(false);
    pendingBackground.current = true;
    setBackgroundLoading(true);
    void loadProfileRecommender().then((module) => {
      if (!mounted.current || request !== backgroundRequest.current) return;
      setRecommender(module);
      setDraft((current) => current.undergradMajor.trim() === nextMajor
        ? module.resetProfileGoalToAutomatic(current)
        : current);
    }).catch((error) => {
      if (mounted.current && request === backgroundRequest.current) {
        setStep2Failed(true);
        onNotify(errorMessage("生成专业方向建议失败", error));
      }
    }).finally(() => {
      if (mounted.current && request === backgroundRequest.current) {
        pendingBackground.current = false;
        setBackgroundLoading(false);
      }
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

  const handleRunRecommend = async (preferAi: boolean) => {
    if (generating.current || applying.current || pendingBackground.current || !canUseWorkspace()) return;
    if (!draft.targetMajorQuery.trim()) {
      targetMajorRef.current?.focus();
      onNotify("请填写意向考研专业或学科方向");
      return;
    }

    if (preferAi && !aiReady) {
      onNotify("尚未配置可用大模型服务，请先填写 API Key 或使用本地智能推荐");
      onOpenAiConfig();
      return;
    }

    await runExclusive(generating, async () => {
      const savedProfile: UserProfile = {
        ...draft,
        completedSteps: 4,
        updatedAt: new Date().toISOString(),
      };
      setGeneratingMode(preferAi ? "ai" : "offline");
      try {
        setDraft(savedProfile);
        onSaveProfile(savedProfile, true);
        setWarnings([]);
        const { generateSchoolRecommendations } = await import("../utils/schoolRecommender");
        if (!mounted.current || !canUseWorkspace()) return;
        const res = await generateSchoolRecommendations({
          profile: savedProfile,
          aiConfig,
          subjects,
          pastPapers,
          preferAi,
        });
        if (!mounted.current || !canUseWorkspace()) return;
        setWarnings(res.warnings);
        const ts = new Date().toLocaleTimeString("zh-CN", {
          hour: "2-digit",
          minute: "2-digit",
        });
        revealResults.current = true;
        onSaveRecommendations(
          res.recommendations,
          ts,
          res.recommendations.length === 0 ? "未匹配到相近院校，请核对专业或筛选条件" : res.engine === "ai"
            ? `已结合 ${aiConfig.providerLabel} 建议排序，共 ${res.recommendations.length} 所候选院校`
            : `已通过本地智能择校引擎生成 ${res.recommendations.length} 个候选院校`,
        );
        const defaults = res.recommendations.filter(r => r.inPreferredRegion && r.tier !== "reference" && (r.schoolMatch === "home" || r.tier === "target"));
        defaults.sort((a, b) => Number(b.schoolMatch === "home") - Number(a.schoolMatch === "home"));
        setSelectedIds(defaults.slice(0, 6).map(r => r.id));
      } catch (error) {
        if (mounted.current && canUseWorkspace()) onNotify(errorMessage("生成择校推荐失败", error));
      } finally {
        if (mounted.current) setGeneratingMode(null);
      }
    });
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

  const showOnboardingBanner =
    profile.completedSteps === 0 && !profile.updatedAt && recommendations.length === 0;

  return (
    <div className="mx-auto max-w-7xl space-y-3 px-4 py-4 lg:px-7">
      {showOnboardingBanner ? (
        <StudyBanner title="建立你的备考档案" subtitle="先在顶栏确认考研年份，再填本科学校和专业。还没想好考什么？可以从推荐方向开始。">
            {onSkipOnboarding && <button type="button" onClick={onSkipOnboarding}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">
              先看备考总览 <ArrowRight size={15} />
            </button>}
            {onLoadDemoData && <button type="button" disabled={replacingWorkspace} onClick={onLoadDemoData}
              className="glass-action inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50">
              <Database size={14} />{replacingWorkspace ? "正在加载示范数据…" : "体验示范档案（计算机 408）"}
            </button>}
        </StudyBanner>
      ) : <h1 className="text-2xl font-bold">我的备考档案</h1>}

      <div className="profile-form">
        <div className="grid gap-3 lg:grid-cols-2">
          <section className="study-panel space-y-2.5 px-4 py-3.5">
            <h2><GraduationCap />本科院校与专业</h2>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
                        typedSchool.current = e.target.value;
                        applyStep1Change({ undergradSchool: e.target.value });
                        setSchoolSuggestOpen(true);
                        setShowAllSchoolMajors(false);
                        setUseCommonMajorFallback(false);
                        setSelectedDisciplineFilter("all");
                      }}
                      placeholder="如 南京师范大学"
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
                                undergradTier: schoolDirectory!.inferTier(entry),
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
                      placeholder={schoolUndergradMajors.length ? "搜索本校专业" : "如 软件工程"}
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
                                  「{effectiveSchoolName}」本校开设专业（点选关联目标专业）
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
                                    {item.categoryName || item.disciplineName}
                                  </span>
                                </button>
                              ))}
                            </>
                          )}
                          {undergradMajorSuggestions.length > 0 && (
                            <>
                              <div className="border-y border-slate-100 bg-slate-50 px-3 py-1.5 text-[10px] font-semibold text-slate-400">
                                全国本科专业参考 · 不代表本校开设
                              </div>
                              {undergradMajorSuggestions.map(([name, discipline, category]) => (
                                <button
                                  key={`dir-${discipline}-${name}`}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    applyStep1Change({ undergradMajor: name });
                                    setUndergradMajorSuggestOpen(false);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-indigo-50"
                                >
                                  <span className="font-semibold text-slate-900">
                                    {name}
                                  </span>
                                  <span className="shrink-0 text-[10px] text-slate-500">
                                    {discipline} · {category}
                                  </span>
                                </button>
                              ))}
                            </>
                          )}
                        </div>
                      )}
                  </div>
                </div>

            <p className="text-xs leading-5 text-slate-500">
              {schoolUndergradMajors.length
                ? `已匹配${matchedUndergradSchool?.shortName || effectiveSchoolName}的 ${schoolUndergradMajors.length} 个专业，点选后查看考研方向和初试科目。`
                : "填写本科专业后，自动推荐考研方向和初试科目。"}
            </p>
            <div className="flex flex-wrap items-start justify-between gap-2">
            {effectiveSchoolName.length >= 2 && (
              <button type="button" disabled={liveSyncing} onClick={() => void handleSyncSchoolMajors()}
                className="order-last inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 disabled:opacity-60"
                title={`联网核验「${effectiveSchoolName}」本校专业`}>
                <RefreshCw className={`h-3 w-3 ${liveSyncing ? "animate-spin" : ""}`} />
                {liveSyncing ? "核验同步中…" : "联网核验最新专业"}
              </button>
            )}
            <details className="min-w-0 text-xs font-semibold text-indigo-700 open:w-full">
              <summary className="cursor-pointer">查看本科专业快选</summary>
              <div className="mt-3">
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
                            title={`${item.college} ${item.majorCode ? `· 参考方向 ${item.majorCode} ${item.postgradName}` : ""}${item.isFeatured ? " · 国家一流/特色专业" : ""}`}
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
                        常见本科专业快选（点击查看推荐方向与初试科目）
                      </label>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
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

              </div>
            </details>
            </div>
          </section>

          <section className="study-panel space-y-2.5 px-4 py-3.5">
            <h2><Target />目标专业与考试偏好</h2>
                <div>
                  <div className="relative">
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      意向考研专业（{majorCount ? `精准检索 ${majorCount} 个标准 6 位专业代码或名称` : "输入标准 6 位专业代码或名称"}）
                    </label>
                    <input
                      ref={targetMajorRef}
                      value={draft.targetMajorQuery}
                      onFocus={() => setTargetMajorSuggestOpen(true)}
                      onBlur={() =>
                        setTimeout(() => setTargetMajorSuggestOpen(false), 180)
                      }
                      onChange={(e) => {
                        updateDraft({ targetMajorQuery: e.target.value });
                        setTargetMajorSuggestOpen(true);
                      }}
                      placeholder="输入专业代码或名称"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                    {targetMajorSuggestOpen && targetMajorSuggestions.length > 0 && (
                      <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                        <div className="border-b border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[10px] font-semibold text-slate-500">
                          从 {majorCount} 个考研标准专业代码库精准定位（自动切换学硕/专硕偏好）
                        </div>
                        {targetMajorSuggestions.map((item) => (
                          <button
                            key={item.code}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              updateDraft({
                                targetMajorQuery: `${item.code} ${item.name}`,
                                mathPreference: item.mathTag === "数一" ? "hardcore_math1_408"
                                  : item.mathTag === "不考数学" ? "avoid_math"
                                  : item.mathTag === "视方向而定" ? draft.mathPreference : "balanced_math2_self",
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

                </div>
            <div className="grid gap-3 sm:grid-cols-2">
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
                {targetCode && /^125[1-8]/.test(targetCode) ? (
                  <div className="text-xs font-semibold text-slate-700">
                    初试科目
                    <p className="mt-1 rounded-lg bg-indigo-50 px-3 py-2 text-indigo-700">
                      199 管理类综合能力（数学基础、逻辑、写作）与外国语
                    </p>
                  </div>
                ) : (
                  <label className="block text-xs font-semibold text-slate-700">
                    数学与专业课考纲偏好
                    <select value={draft.mathPreference}
                      onChange={(event) => updateDraft({ mathPreference: event.target.value as UserProfile["mathPreference"] })}
                      className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                      {MATH_PREF_OPTIONS.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {value === "hardcore_math1_408" && !isComputingMajor(draft.targetMajorQuery) ? "可接受数学（一）" : label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
            </div>
            {!hasMajor && (
              <button type="button" className="text-xs font-semibold text-indigo-700"
                aria-expanded={browseDirections} onClick={() => setBrowseDirections(!browseDirections)}>
                {browseDirections ? "收起专业方向建议" : "查看专业方向建议与跨考选项"}
              </button>
            )}
          </section>

          {/* 专业方向建议 */}
          {showDirectionSuggestions && (
            <div role="region" aria-label="推荐专业与初试科目" className="study-panel min-w-0 space-y-2.5 px-4 py-3.5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-[15px] font-bold">
                  <Sparkles size={17} className="text-indigo-600" />推荐专业与初试科目
                </h2>
                <div role="group" aria-label="与本科专业的关联程度" className="flex rounded-xl bg-slate-100 p-1">
                  {CROSS_MAJOR_OPTIONS.map(({ value, label, desc }) => (
                    <button key={value} type="button" title={desc} disabled={!recommender}
                      aria-pressed={draft.crossMajorMode === value}
                      onClick={() => applyStep1Change({ crossMajorMode: value })}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${draft.crossMajorMode === value
                        ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-indigo-700"}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {!step2Suggestion || !recommender ? (
                <div role="status" className="text-xs text-slate-500">
                  {step2Failed ? (
                    <button type="button" onClick={() => setStep2Failed(false)}>专业方向建议加载失败，点击重试</button>
                  ) : "正在匹配专业方向…"}
                </div>
              ) : !step2Suggestion.suggestedGroups.length ? (
                <p role="status" className="text-xs leading-5 text-amber-700">{step2Suggestion.summaryHint}</p>
              ) : (
                <>
                  <p role="status" className="text-xs leading-5 text-slate-600">
                    {hasMajor ? `根据「${draft.undergradMajor.trim()}」推荐。更换本科专业或跨考方向时，目标、学位与考纲自动更新。` : "热门方向参考。"}
                    也可点选其他专业。
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {step2Suggestion.suggestedGroups.map((group) => {
                      const active = draft.targetMajorQuery.trim() === group.query.trim()
                        || draft.targetMajorQuery.match(/^\d{6}/)?.[0] === group.query.slice(0, 6);
                      return (
                        <button key={group.query} type="button" aria-pressed={active}
                          onClick={() => applySuggestedGroup(group)}
                          className={`flex min-w-0 flex-col gap-1 rounded-xl border px-3 py-2.5 text-left text-xs transition ${active
                            ? "border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-500/20"
                            : "border-slate-200 bg-slate-50/60 hover:border-indigo-300 hover:bg-white"}`}>
                          <span className="flex w-full items-start justify-between gap-1 font-bold text-slate-900">
                            {group.label}
                            {active && <CheckCircle2 size={15} className="shrink-0 text-indigo-600" aria-label="当前目标" />}
                          </span>
                          <span className="font-medium leading-5 text-indigo-700">{group.examBrief}</span>
                          {showDirectionDetails && (
                            <span className="mt-1 space-y-1 border-t border-slate-200/70 pt-2 text-[11px] leading-relaxed text-slate-600">
                              <strong className="text-indigo-700">{group.tag}</strong>
                              <span className="block">{group.recommendReason}</span>
                              {group.recommendedBooksBrief && <span className="block">核心书目 · {group.recommendedBooksBrief}</span>}
                              <span className="block text-emerald-700">内置院校库匹配 {group.offeringSchoolCount} 所高校</span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap justify-between gap-1 text-xs">
                    <button type="button" aria-expanded={showDirectionDetails}
                      onClick={() => setShowDirectionDetails(!showDirectionDetails)} className="font-semibold text-indigo-700">
                      {showDirectionDetails ? "收起推荐理由与书目" : "查看推荐理由与书目"}
                    </button>
                    <span className="text-slate-500">科目仅供参考，以报考院校当年招生目录为准。</span>
                  </div>
                </>
              )}
            </div>
          )}

          <section className="study-panel space-y-2.5 px-4 py-3.5">
            <h2><MapPin />地区与院校层级</h2>
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    意向地区（可多选）
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {REGION_GROUPS.map((g) => {
                      const active = draft.preferredRegions.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => toggleRegion(g.id)}
                          className={`rounded-lg border px-2 py-1 text-left transition ${
                            active
                              ? "border-indigo-500 bg-indigo-50/80"
                              : "border-slate-200 bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900">{g.label}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block text-xs font-semibold text-slate-700">
                  本科院校层级
                  <select value={draft.undergradTier} onChange={(event) => applyStep1Change({
                    undergradTier: event.target.value as UndergradTier,
                  })} className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                    {UNDERGRAD_TIER_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
          </section>

          <section className="study-panel space-y-2.5 px-4 py-3.5">
            <h2><Timer />英语、数学与日均时长</h2>
            <div className="grid gap-3 sm:grid-cols-2">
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
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      日均有效复习时长
                    </label>
                    <select
                      value={draft.dailyHours === "5to8" || draft.dailyHours === "gt8" ? "6to9" : draft.dailyHours}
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

                {([{ key: "english", label: "英语自评" }, { key: "math", label: "数学或逻辑自评" }] as const).map(({ key, label }) => (
                  <label key={key} className="block text-xs font-semibold text-slate-700">
                    {label}（1弱–5强）
                    <select value={draft.selfRatings[key]} onChange={(event) => updateDraft({
                      selfRatings: { ...draft.selfRatings, [key]: Number(event.target.value) as SkillRating },
                    })} className="mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                      {[1, 2, 3, 4, 5].map((value) => <option key={value}>{value}</option>)}
                    </select>
                  </label>
                ))}
            </div>
          </section>
        </div>

        <details className="study-panel mt-3">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">更多择校偏好
            <span className="ml-2 text-xs font-normal leading-6 text-slate-500">GPA 与排名 · 考生身份 · 调剂与联培 · A/B 区 · 学费与宿舍 · 能力自评</span>
          </summary>
          <div className="space-y-5 border-t border-slate-100 p-4">
                {/* 绩点与排名 */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
            <div className="grid gap-4 md:grid-cols-3">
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
                {/* 四科能力自评 */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-700">
                    政治与专业课基础自评（1分偏弱 · 5分优势）
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        { key: "politics", label: "思想政治理论" },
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
        </details>

        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={backgroundLoading || generatingMode !== null || applicationBusy}
            onClick={() => {
              if (pendingBackground.current || generating.current || applying.current || !canUseWorkspace()) return;
              onSaveProfile({ ...draft, completedSteps: 4, updatedAt: new Date().toISOString() });
            }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50">
            保存信息
          </button>
          <button type="button" disabled={backgroundLoading || generatingMode !== null || applicationBusy}
            onClick={() => void handleRunRecommend(false)}
            className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 disabled:opacity-50">
            {generatingMode === "offline" ? "正在生成本地推荐…" : "本地智能推荐"}
          </button>
          <button type="button" disabled={backgroundLoading || generatingMode !== null || applicationBusy}
            onClick={() => void handleRunRecommend(true)}
            className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {generatingMode === "ai" ? "正在生成 AI 推荐…" : aiReady ? "AI 深度择校推荐" : "配置并启用 AI 推荐"}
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

      <div ref={results} className="scroll-mt-4 space-y-3">
      {outdated ? (
        <div className="study-panel space-y-3 p-4 text-sm">
          <p role="status">上次推荐的是 {previousRecommendation.majorCode} {previousRecommendation.majorName}，当前意向是 {targetQuery}。</p>
          <button type="button" disabled={generatingMode !== null || backgroundLoading || applicationBusy}
            onClick={() => void handleRunRecommend(false)}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {generatingMode ? "正在生成推荐…" : "按当前专业重新推荐"}
          </button>
        </div>
      ) : (
        <ProfileRecommendationsPanel onShowAdmissions={onShowAdmissions} key={recommendations[0]?.id} activeGoal={activeGoal} universities={universities} recommendations={recommendations}
          recommendationsUpdatedAt={recommendationsUpdatedAt} onBatchImportRecommendations={onBatchImportRecommendations}
          onApplySingleRecommendation={onApplySingleRecommendation} planBusy={planBusy} canUseWorkspace={canUseWorkspace}
          onNotify={onNotify} generating={generating} applying={applying} mounted={mounted} generatingMode={generatingMode}
          backgroundLoading={backgroundLoading} applicationBusy={applicationBusy} setApplyingNow={setApplyingNow}
          handleRunRecommend={handleRunRecommend} selectedIds={selectedIds} setSelectedIds={setSelectedIds} warnings={warnings} />
      )}
      </div>
    </div>
  );
}

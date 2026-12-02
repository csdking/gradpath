import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiConfigModal } from "./components/AiConfigModal";
import { ConfirmModal } from "./components/ConfirmModal";
import { DashboardView } from "./components/DashboardView";
import { MajorModal } from "./components/MajorModal";
import { type BankSubTab } from "./components/QuestionBankView";
import { type IncomingBankDraft } from "./components/ResourceSearchView";
import { SearchConfigModal } from "./components/SearchConfigModal";
import { Sidebar, type ActiveGoalSummary, type NavTab } from "./components/Sidebar";
import { StatModal } from "./components/StatModal";
import { type TargetApplyOptions } from "./components/TargetAcquireModal";
import { TopBar } from "./components/TopBar";
import { UniversityModal } from "./components/UniversityModal";

const AiCopilotDrawer = lazy(() =>
  import("./components/AiCopilotDrawer").then((m) => ({ default: m.AiCopilotDrawer })),
);
const BackupModal = lazy(() =>
  import("./components/BackupModal").then((m) => ({ default: m.BackupModal })),
);
const BasicDirectoryView = lazy(() =>
  import("./components/BasicDirectoryView").then((m) => ({
    default: m.BasicDirectoryView,
  })),
);
const BeginnerGuideModal = lazy(() =>
  import("./components/BeginnerGuideModal").then((m) => ({
    default: m.BeginnerGuideModal,
  })),
);
const CommandPaletteModal = lazy(() =>
  import("./components/CommandPaletteModal").then((m) => ({
    default: m.CommandPaletteModal,
  })),
);
const MaterialsView = lazy(() =>
  import("./components/MaterialsView").then((m) => ({ default: m.MaterialsView })),
);
const MistakesView = lazy(() =>
  import("./components/MistakesView").then((m) => ({ default: m.MistakesView })),
);
const ProfileView = lazy(() =>
  import("./components/ProfileView").then((m) => ({ default: m.ProfileView })),
);
const QuestionBankView = lazy(() =>
  import("./components/QuestionBankView").then((m) => ({
    default: m.QuestionBankView,
  })),
);
const ResourceSearchView = lazy(() =>
  import("./components/ResourceSearchView").then((m) => ({
    default: m.ResourceSearchView,
  })),
);
const RetestPrepView = lazy(() =>
  import("./components/RetestPrepView").then((m) => ({ default: m.RetestPrepView })),
);
const ScheduleView = lazy(() =>
  import("./components/ScheduleView").then((m) => ({ default: m.ScheduleView })),
);
const SubjectsView = lazy(() =>
  import("./components/SubjectsView").then((m) => ({ default: m.SubjectsView })),
);
const TargetAcquireModal = lazy(() =>
  import("./components/TargetAcquireModal").then((m) => ({
    default: m.TargetAcquireModal,
  })),
);
const UniversityDetail = lazy(() =>
  import("./components/UniversityDetail").then((m) => ({
    default: m.UniversityDetail,
  })),
);
const UniversityOverview = lazy(() =>
  import("./components/UniversityOverview").then((m) => ({
    default: m.UniversityOverview,
  })),
);
const UpdateModal = lazy(() =>
  import("./components/UpdateModal").then((m) => ({
    default: m.UpdateModal,
  })),
);
import type { CatalogUniversityEntry } from "./db/chinaUniversityCatalog";
import type { SchoolMajorRecord } from "./db/universityMajorDb";
import { SEED_UNIVERSITIES } from "./db/seed";
import {
  generateId,
  isTauriRuntime,
  loadDemoWorkspaceData,
  loadStudyState,
  loadUniversities,
  normalizeStudyState,
  resetAllWorkspaceData,
  saveStudyState,
  saveUniversities,
} from "./db/storage";
import { addDaysStr, createEmptyStudyState, getTodayStr } from "./db/studySeed";
import { usePomodoro } from "./hooks/usePomodoro";
import type { BankQuestion, QuestionBankPack } from "./types/questionBank";
import type {
  DailyTimeBlock,
  ExamMilestone,
  ExamTarget,
  MistakeItem,
  PastPaperRecord,
  RetestChecklistItem,
  ScheduleTask,
  SchoolRecommendation,
  SearchHistoryItem,
  SearchResourceCategory,
  StudyMaterial,
  StudyState,
  SubjectCategory,
  SubjectItem,
  SyncConfig,
  ThemeMode,
  UserProfile,
  WorkspaceData,
} from "./types/study";
import type { AdmissionStat, Major, TargetLevel, University } from "./types/university";
import { isAiReady } from "./utils/aiClient";
import {
  checkAppUpdate,
  getAutoCheckUpdate,
  getBuildAppVersion,
  getCurrentAppVersion,
  getIgnoredUpdateVersion,
  type AppUpdateCheckResult,
} from "./utils/appUpdater";
import {
  clearRollbackSnapshot,
  inspectRemoteSync,
  loadRollbackSnapshot,
  parseSyncPayload,
  pushWorkspaceToSync,
  sanitizeWorkspaceForSync,
  saveRollbackSnapshot,
  type RollbackSnapshot,
} from "./utils/cloudSync";
import {
  buildStudyMaterialsFromMajor,
  buildSyncedPlanForGoal,
} from "./utils/planSync";
import { getSearchPreset } from "./utils/resourceSearch";
import { buildUniversityFromRecommendation } from "./utils/schoolRecommender";

interface ConfirmState {
  title: string;
  description: string;
  confirmText?: string;
  danger?: boolean;
  onConfirm: () => void;
}

export function App() {
  const [universities, setUniversities] = useState<University[]>([]);
  const [studyState, setStudyState] = useState<StudyState>(() => createEmptyStudyState());
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [selectedUnivId, setSelectedUnivId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [targetAcquireModalOpen, setTargetAcquireModalOpen] = useState(false);
  const [beginnerGuideOpen, setBeginnerGuideOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("gradpath_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("gradpath_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // 忽略存储限制
      }
      return next;
    });
  }, []);
  const [aiConfigModalOpen, setAiConfigModalOpen] = useState(false);
  const [searchConfigModalOpen, setSearchConfigModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [appVersion, setAppVersion] = useState(() => getBuildAppVersion());
  const [updateCheckResult, setUpdateCheckResult] = useState<AppUpdateCheckResult | null>(
    null,
  );
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [ignoredUpdateVersion, setIgnoredUpdateVersionState] = useState(() =>
    getIgnoredUpdateVersion(),
  );
  const updateResultRef = useRef<AppUpdateCheckResult | null>(null);
  const startupUpdateCheckedRef = useRef(false);
  const [hasRemoteSyncUpdate, setHasRemoteSyncUpdate] = useState(false);
  const [rollbackSnapshot, setRollbackSnapshot] =
    useState<RollbackSnapshot | null>(() => loadRollbackSnapshot());
  const skipNextAutoPushRef = useRef(true);
  const startupSyncCheckedRef = useRef(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [pendingSearchQuery, setPendingSearchQuery] = useState<{
    id: string;
    subject: string;
    schoolName?: string;
    category?: SearchResourceCategory;
  } | null>(null);
  const [pendingBankDraft, setPendingBankDraft] = useState<IncomingBankDraft | null>(
    null,
  );
  const [pendingFlashcardToken, setPendingFlashcardToken] = useState<
    string | null
  >(null);
  const [pendingBankSubTabToken, setPendingBankSubTabToken] = useState<{
    id: string;
    tab: BankSubTab;
    localPdfPath?: string;
    materialTitle?: string;
  } | null>(null);

  const [univModalState, setUnivModalState] = useState<{
    open: boolean;
    editing?: University;
  }>({ open: false });
  const [majorModalState, setMajorModalState] = useState<{
    open: boolean;
    universityId: string;
    editing?: Major;
  } | null>(null);
  const [statModalState, setStatModalState] = useState<{
    open: boolean;
    universityId: string;
    majorId: string;
    editing?: AdmissionStat;
  } | null>(null);

  const inTauri = useMemo(() => isTauriRuntime(), []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadUniversities(), loadStudyState()]).then(([univs, study]) => {
      if (!cancelled) {
        setUniversities(univs);
        setStudyState(study);
        const isBrandNewUser =
          !study.userProfile.updatedAt &&
          study.userProfile.completedSteps === 0 &&
          !study.activeGoal &&
          study.subjects.length === 0;
        if (isBrandNewUser) {
          setActiveTab("profile");
        }
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 全局主题同步到 html.dark
  useEffect(() => {
    const mode = studyState.themeMode;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const isDark = mode === "dark" || (mode === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", isDark);
    };
    apply();
    try {
      localStorage.setItem("gradpath_theme", mode);
    } catch {
      // 忽略存储限制
    }
    if (mode === "system") {
      mq.addEventListener("change", apply);
      return () => mq.removeEventListener("change", apply);
    }
  }, [studyState.themeMode]);

  // 全局快捷键 ⌘K / Ctrl+K 打开命令面板
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setCopilotOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // 启动时读取应用真实版本号，并在桌面端延迟 3 秒静默检查更新
  useEffect(() => {
    let cancelled = false;
    void getCurrentAppVersion().then((ver) => {
      if (!cancelled && ver) setAppVersion(ver);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCheckForUpdates = useCallback(
    async (options?: { silent?: boolean; proxyUrl?: string }) => {
      setCheckingUpdate(true);
      try {
        const res = await checkAppUpdate({ proxyUrl: options?.proxyUrl });
        const prevUpdate = updateResultRef.current?.rawUpdate;
        if (prevUpdate && prevUpdate !== res.rawUpdate) {
          void prevUpdate.close().catch(() => undefined);
        }
        updateResultRef.current = res;
        setUpdateCheckResult(res);

        if (
          options?.silent &&
          res.status === "available" &&
          res.latestVersion &&
          res.latestVersion !== getIgnoredUpdateVersion()
        ) {
          showToast(
            `发现新版本 v${res.latestVersion}，点击顶栏「更新」可一键下载并重启覆盖`,
          );
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [showToast],
  );

  const handleOpenUpdateModal = useCallback(() => {
    setUpdateModalOpen(true);
    if (!updateResultRef.current && !checkingUpdate) {
      void handleCheckForUpdates({ silent: false });
    }
  }, [checkingUpdate, handleCheckForUpdates]);

  useEffect(() => {
    if (loading || !inTauri || startupUpdateCheckedRef.current) return;
    startupUpdateCheckedRef.current = true;
    if (!getAutoCheckUpdate()) return;

    const timer = window.setTimeout(() => {
      void handleCheckForUpdates({ silent: true });
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [loading, inTauri, handleCheckForUpdates]);

  // 启动时静默检查云端是否有更新版本（仅提示，不静默覆盖本地）
  useEffect(() => {
    if (loading || !inTauri || startupSyncCheckedRef.current) return;
    startupSyncCheckedRef.current = true;
    const cfg = studyState.syncConfig;
    if (cfg.mode === "off" || !cfg.checkOnStartup) return;

    let cancelled = false;
    void inspectRemoteSync(cfg).then((res) => {
      if (cancelled || !res.ok || !res.remote?.exists) return;
      if (res.remote.revision && res.remote.revision !== cfg.lastSyncedRev) {
        setHasRemoteSyncUpdate(true);
        showToast("检测到云端有较新学习记录，点击左侧「云同步与备份」可拉取");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loading, inTauri, studyState.syncConfig, showToast]);

  // 剔除密钥与本机 syncConfig 的内容摘要，防止刷新同步元数据引起自动推送循环
  const syncContentDigest = useMemo(() => {
    if (loading) return "";
    return JSON.stringify(sanitizeWorkspaceForSync(universities, studyState));
  }, [loading, universities, studyState]);

  // 开启自动推送时，本地学习数据变更 15 秒后防抖同步
  useEffect(() => {
    if (loading || !syncContentDigest) return;
    if (skipNextAutoPushRef.current) {
      skipNextAutoPushRef.current = false;
      return;
    }
    const cfg = studyState.syncConfig;
    if (!inTauri || cfg.mode === "off" || !cfg.autoPushOnChange) return;

    const timer = window.setTimeout(() => {
      void pushWorkspaceToSync(cfg, universities, studyState, {
        force: false,
      }).then((res) => {
        if (res.ok && res.revision) {
          setHasRemoteSyncUpdate(false);
          setStudyState((prev) => {
            const next: StudyState = {
              ...prev,
              syncConfig: {
                ...prev.syncConfig,
                lastSyncedAt: res.syncedAt || new Date().toISOString(),
                lastSyncedRev: res.revision || prev.syncConfig.lastSyncedRev,
                lastSyncedDirection: "push",
              },
            };
            void saveStudyState(next);
            return next;
          });
        } else if (res.conflict) {
          setHasRemoteSyncUpdate(true);
          showToast("自动推送暂停：云端有更新版本，请打开「云同步与备份」确认");
        }
      });
    }, 15_000);

    return () => window.clearTimeout(timer);
    // 仅追踪有效同步内容变更与同步开关状态
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    syncContentDigest,
    loading,
    inTauri,
    studyState.syncConfig.mode,
    studyState.syncConfig.autoPushOnChange,
  ]);

  const persistUniversities = async (next: University[], message?: string) => {
    setUniversities(next);
    await saveUniversities(next);
    if (message) showToast(message);
  };

  const persistStudy = useCallback(
    async (updater: (prev: StudyState) => StudyState, message?: string) => {
      setStudyState((prev) => {
        const next = updater(prev);
        void saveStudyState(next);
        return next;
      });
      if (message) showToast(message);
    },
    [showToast],
  );

  const handleAddFocusSession = useCallback(
    (minutes: number) => {
      const today = getTodayStr();
      void persistStudy((prev) => {
        const prevFocus = prev.focusStats;
        const baseToday = prevFocus.todayDate === today ? prevFocus.todayMinutes : 0;
        const prevDayHist = prev.focusHistory[today] ?? 0;
        return {
          ...prev,
          focusStats: {
            todayDate: today,
            todayMinutes: baseToday + minutes,
            totalSessions: prevFocus.totalSessions + 1,
            totalMinutes: prevFocus.totalMinutes + minutes,
          },
          focusHistory: {
            ...prev.focusHistory,
            [today]: Math.max(prevDayHist, baseToday) + minutes,
          },
        };
      }, `已完成一次 ${minutes} 分钟专注，计入今日时长`);
    },
    [persistStudy],
  );

  const pomodoro = usePomodoro(handleAddFocusSession);

  const handleStartBlockFocus = useCallback(
    (category: SubjectCategory, durationMinutes: number) => {
      pomodoro.startForSubject(category, durationMinutes);
      showToast(`已开启「${category}」番茄专注，计时已在左侧栏同步`);
    },
    [pomodoro, showToast],
  );

  const selectedUniversity = useMemo(
    () => universities.find((u) => u.id === selectedUnivId) ?? null,
    [universities, selectedUnivId],
  );

  const pendingTaskCount = useMemo(
    () => studyState.tasks.filter((t) => !t.completed).length,
    [studyState.tasks],
  );

  const dueMistakeCount = useMemo(() => {
    const today = getTodayStr();
    return studyState.mistakes.filter(
      (m) => m.mastery !== "mastered" && m.nextReviewDate <= today,
    ).length;
  }, [studyState.mistakes]);

  const missingSeedUniversities = useMemo(
    () =>
      SEED_UNIVERSITIES.filter(
        (su) => !universities.some((u) => u.id === su.id || u.name === su.name),
      ),
    [universities],
  );

  const handleMergeSeedUniversities = async () => {
    if (missingSeedUniversities.length === 0) return;
    const merged = [...universities, ...structuredClone(missingSeedUniversities)];
    await persistUniversities(
      merged,
      `已导入 ${missingSeedUniversities.length} 所新增内置高校（保留您现有数据）`,
    );
  };

  const activeGoalPair = useMemo(() => {
    if (!studyState.activeGoal) return null;
    const u = universities.find((item) => item.id === studyState.activeGoal?.universityId);
    const m = u?.majors.find((item) => item.id === studyState.activeGoal?.majorId);
    return u && m ? { univ: u, major: m } : null;
  }, [studyState.activeGoal, universities]);

  const activeGoalSummary: ActiveGoalSummary | null = useMemo(() => {
    if (!activeGoalPair) return null;
    return {
      universityId: activeGoalPair.univ.id,
      name: activeGoalPair.univ.name,
      shortName: activeGoalPair.univ.shortName,
      logoUrl: activeGoalPair.univ.logoUrl,
      badgeColor: activeGoalPair.univ.badgeColor,
      majorLabel: `${activeGoalPair.major.code} ${activeGoalPair.major.name}`,
    };
  }, [activeGoalPair]);

  const activeGoalInfo = activeGoalSummary
    ? `${activeGoalSummary.shortName} · ${activeGoalSummary.majorLabel}`
    : undefined;

  const handleSyncGoalToPlan = useCallback(
    (
      university: University,
      major: Major,
      safetyMargin = studyState.activeGoal?.safetyMargin ?? 15,
      regenerateTodayBlocks = false,
    ) => {
      let summaryMsg = "";
      void persistStudy((prev) => {
        const res = buildSyncedPlanForGoal({
          university,
          major,
          currentStudyState: prev,
          safetyMargin,
          regenerateTodayBlocks,
        });
        summaryMsg = res.summaryMessage;
        return res.nextStudyState;
      });
      if (summaryMsg) showToast(summaryMsg);
    },
    [persistStudy, showToast, studyState.activeGoal?.safetyMargin],
  );

  const upsertUniversityWithMajor = (
    list: University[],
    incoming: University,
    options?: {
      forceTargetLevel?: TargetLevel;
      overwritePolicy?: boolean;
      appendToEnd?: boolean;
    },
  ): { nextList: University[]; savedUniv: University; savedMajor: Major } => {
    const incomingMajor = incoming.majors[0];
    const existing = list.find(
      (u) => u.name.trim() === incoming.name.trim(),
    );

    if (existing) {
      const matchedMajor = existing.majors.find(
        (m) =>
          m.code.trim() === incomingMajor.code.trim() ||
          m.name.trim() === incomingMajor.name.trim(),
      );
      const savedMajor: Major = matchedMajor
        ? {
            ...incomingMajor,
            id: matchedMajor.id,
            universityId: existing.id,
            stats:
              matchedMajor.stats.length > 0
                ? matchedMajor.stats
                : incomingMajor.stats.map((s) => ({ ...s, majorId: matchedMajor.id })),
          }
        : {
            ...incomingMajor,
            universityId: existing.id,
          };

      const nextMajors = matchedMajor
        ? existing.majors.map((m) => (m.id === matchedMajor.id ? savedMajor : m))
        : [...existing.majors, savedMajor];

      const savedUniv: University = {
        ...existing,
        targetLevel: options?.forceTargetLevel ?? existing.targetLevel,
        officialUrl: existing.officialUrl || incoming.officialUrl,
        admissionGuideUrl: existing.admissionGuideUrl || incoming.admissionGuideUrl,
        policy: options?.overwritePolicy ? incoming.policy : existing.policy,
        majors: nextMajors,
        updatedAt: incoming.updatedAt,
      };
      return {
        nextList: list.map((u) => (u.id === existing.id ? savedUniv : u)),
        savedUniv,
        savedMajor,
      };
    }

    const savedUniv: University = {
      ...incoming,
      targetLevel: options?.forceTargetLevel ?? incoming.targetLevel,
    };
    return {
      nextList: options?.appendToEnd ? [...list, savedUniv] : [savedUniv, ...list],
      savedUniv,
      savedMajor: savedUniv.majors[0],
    };
  };

  const handleApplyAcquiredTarget = async ({
    university,
    setAsPrimaryGoal,
    safetyMargin,
    regenerateTodayBlocks,
  }: TargetApplyOptions) => {
    const incomingMajor = university.majors[0];
    if (!incomingMajor) return;

    const { nextList, savedUniv, savedMajor } = upsertUniversityWithMajor(
      universities,
      university,
      {
        forceTargetLevel: setAsPrimaryGoal ? "target" : undefined,
        overwritePolicy: true,
      },
    );

    await persistUniversities(nextList);

    if (setAsPrimaryGoal) {
      handleSyncGoalToPlan(savedUniv, savedMajor, safetyMargin, regenerateTodayBlocks);
      setSelectedUnivId(null);
      setActiveTab("dashboard");
    } else {
      setActiveTab("overview");
      setSelectedUnivId(savedUniv.id);
      showToast(`已将 ${savedUniv.name} · ${savedMajor.name} 加入院校库`);
    }
  };

  const handleBatchImportRecommendations = async (recs: SchoolRecommendation[]) => {
    let workingList = [...universities];
    for (const rec of recs) {
      const candidateUniv = buildUniversityFromRecommendation(rec);
      const res = upsertUniversityWithMajor(workingList, candidateUniv, {
        forceTargetLevel: rec.tier,
        overwritePolicy: false,
        appendToEnd: true,
      });
      workingList = res.nextList;
    }
    await persistUniversities(
      workingList,
      `已将 ${recs.length} 个推荐院校专业组批量加入院校库（自动标注冲刺/目标/保底）`,
    );
  };

  const handleApplySingleRecommendation = async (
    rec: SchoolRecommendation,
    setAsPrimaryGoal: boolean,
  ) => {
    const candidateUniv = buildUniversityFromRecommendation(rec);
    const { nextList, savedUniv, savedMajor } = upsertUniversityWithMajor(
      universities,
      candidateUniv,
      {
        forceTargetLevel: setAsPrimaryGoal ? "target" : rec.tier,
        overwritePolicy: false,
      },
    );
    await persistUniversities(nextList);

    if (setAsPrimaryGoal) {
      handleSyncGoalToPlan(
        savedUniv,
        savedMajor,
        studyState.activeGoal?.safetyMargin ?? 15,
        false,
      );
      setSelectedUnivId(null);
      setActiveTab("dashboard");
    } else {
      showToast(`已将 ${savedUniv.name} · ${savedMajor.name} 加入院校库`);
    }
  };

  const handleAddCatalogUniversity = async (
    entry: CatalogUniversityEntry,
    options?: {
      stayOnPage?: boolean;
      defaultTargetLevel?: University["targetLevel"];
    },
  ) => {
    const existing = universities.find((u) => u.name.trim() === entry.name.trim());
    if (existing) {
      if (!options?.stayOnPage) {
        setActiveTab("overview");
        setSelectedUnivId(existing.id);
      }
      showToast(`「${existing.name}」已在您的院校库中`);
      return;
    }
    const newUniv: University = {
      id: generateId("univ"),
      name: entry.name,
      shortName: entry.shortName,
      province: entry.province,
      city: entry.city,
      regionZone: entry.regionZone,
      tags: entry.tags,
      targetLevel: options?.defaultTargetLevel ?? "none",
      badgeColor: entry.badgeColor,
      logoUrl: entry.logoUrl,
      officialUrl: entry.officialUrl,
      admissionGuideUrl: entry.admissionGuideUrl || entry.officialUrl,
      policy: {
        retestRatio: "以当年招生简章为准（常见 1:1.2~1:1.5）",
        scoreWeight: "以学院当年复试细则为准",
        tuitionPolicy: "学硕常见 8000 元/年，专硕以简章公布为准",
        scholarshipPolicy: "覆盖国家助学金与学业奖学金",
        dormitoryPolicy: "请核对研究生院当年全日制住宿安排",
        transferPolicy: "一志愿与调剂规则请查阅当年复试录取办法",
        crossMajorPolicy: "请核对具体招生专业目录备注栏要求",
        englishRequirement: "按当年招生简章规定执行",
        specialNotes: `院校国标代码：${entry.schoolCode} · 学校主官网：${entry.homepageUrl}`,
      },
      majors: [],
      updatedAt: getTodayStr(),
    };
    const nextList = [newUniv, ...universities];
    await persistUniversities(
      nextList,
      options?.stayOnPage
        ? `已将「${newUniv.name}（${entry.schoolCode}）」加入院校库并标记为保底备选`
        : `已将「${newUniv.name}（${entry.schoolCode}）」加入我的院校库，可继续添加专业数据`,
    );
    if (!options?.stayOnPage) {
      setActiveTab("overview");
      setSelectedUnivId(newUniv.id);
    }
  };

  const handleAddSchoolMajorToLocal = async (
    entry: CatalogUniversityEntry,
    record: SchoolMajorRecord,
  ) => {
    const univId = generateId("univ");
    const majorId = generateId("maj");
    const estScore = record.estimatedRetestScore;
    const defaultDuration = record.degreeType === "学硕" ? "3年" : "2-3年";
    const defaultTuition =
      record.degreeType === "学硕"
        ? "8000元/年（以简章为准）"
        : "10000-28000元/年（以简章为准）";

    const candidateUniv: University = {
      id: univId,
      name: entry.name,
      shortName: entry.shortName,
      province: entry.province,
      city: entry.city,
      regionZone: entry.regionZone,
      tags: entry.tags,
      targetLevel: "target",
      badgeColor: entry.badgeColor,
      logoUrl: entry.logoUrl,
      officialUrl: entry.officialUrl,
      admissionGuideUrl: entry.admissionGuideUrl || entry.officialUrl,
      policy: {
        retestRatio: "以当年招生简章为准（常见 1:1.2~1:1.5）",
        scoreWeight: "以学院当年复试细则为准",
        tuitionPolicy: defaultTuition,
        scholarshipPolicy: "覆盖国家助学金与学业奖学金",
        dormitoryPolicy: "请核对研究生院当年全日制住宿安排",
        transferPolicy: "一志愿与调剂规则请查阅当年复试录取办法",
        crossMajorPolicy: "请核对具体招生专业目录备注栏要求",
        englishRequirement: "按当年招生简章规定执行",
        specialNotes: `院校代码：${entry.schoolCode} · 数据来源：校×专业数据库（预估复试线约 ${estScore} 分）`,
      },
      majors: [
        {
          id: majorId,
          universityId: univId,
          college: record.college,
          code: record.majorCode,
          name: record.majorName,
          degreeType: record.degreeType,
          studyMode: "全日制",
          duration: defaultDuration,
          tuition: defaultTuition,
          examPolitics: record.examPolitics,
          examEnglish: record.examEnglish,
          examMath: record.examMath,
          examMajor: record.examMajor,
          retestSubjects: record.retestSubjects,
          referenceBooks: record.referenceBooks,
          notes: record.featureNote,
          stats:
            estScore > 0
              ? [
                  {
                    id: generateId("stat"),
                    majorId,
                    year: new Date().getFullYear() - 1,
                    applicants: null,
                    admitted: null,
                    exemptAdmitted: null,
                    applyAdmitRatio: "",
                    retestEnterCount: null,
                    retestScore: estScore,
                    minAdmitScore: estScore,
                    avgAdmitScore: estScore + 12,
                    singleSubjectLine: "按国家线/自划线执行",
                    notes: `校×专业库参考复试线约 ${estScore} 分（${record.strengthLevel}，具体请核对研招网公告）`,
                  },
                ]
              : [],
        },
      ],
      updatedAt: getTodayStr(),
    };

    const { nextList, savedUniv, savedMajor } = upsertUniversityWithMajor(
      universities,
      candidateUniv,
      { forceTargetLevel: "target", overwritePolicy: false },
    );
    await persistUniversities(
      nextList,
      `已将「${savedUniv.name} · ${savedMajor.code} ${savedMajor.name}」加入院校库`,
    );
  };

  const handleImportRecommendedMaterials = useCallback(
    (params: {
      majorQuery: string;
      degreeType?: "学硕" | "专硕";
      schoolName?: string;
      customReferenceBooks?: string;
      examMajor?: string;
    }) => {
      const previewCreated = buildStudyMaterialsFromMajor({
        majorQuery: params.majorQuery,
        degreeType: params.degreeType,
        schoolName: params.schoolName,
        customReferenceBooks: params.customReferenceBooks,
        examMajor: params.examMajor,
        existingMaterials: studyState.materials,
      });

      if (previewCreated.length === 0) {
        showToast(`「${params.majorQuery}」推荐书单已全部收录在学习资料库中`);
        return;
      }

      void persistStudy(
        (prev) => {
          const created = buildStudyMaterialsFromMajor({
            majorQuery: params.majorQuery,
            degreeType: params.degreeType,
            schoolName: params.schoolName,
            customReferenceBooks: params.customReferenceBooks,
            examMajor: params.examMajor,
            existingMaterials: prev.materials,
          });
          if (created.length === 0) return prev;
          return {
            ...prev,
            materials: [...created, ...prev.materials],
          };
        },
        `已导入 ${previewCreated.length} 份「${params.majorQuery}」推荐书目与资料（已自动去重）`,
      );
    },
    [persistStudy, showToast, studyState.materials],
  );

  const handleSaveUniversity = async (univ: University) => {
    const exists = universities.some((u) => u.id === univ.id);
    const next = exists
      ? universities.map((u) => (u.id === univ.id ? univ : u))
      : [univ, ...universities];
    setUnivModalState({ open: false });
    await persistUniversities(
      next,
      exists ? `已更新 ${univ.name} 信息` : `已添加 ${univ.name}`,
    );
    if (!exists) setSelectedUnivId(univ.id);
  };

  const handleDeleteUniversity = (univ: University) => {
    setConfirmState({
      title: `删除院校「${univ.name}」`,
      description: `确认移除 ${univ.name} 及其下全部专业与历年报录比记录吗？此操作无法撤销。`,
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        setSelectedUnivId(null);
        if (studyState.activeGoal?.universityId === univ.id) {
          void persistStudy((prev) => ({ ...prev, activeGoal: null }));
        }
        void persistUniversities(
          universities.filter((u) => u.id !== univ.id),
          `已移除 ${univ.name}`,
        );
      },
    });
  };

  const handleChangeTargetLevel = async (univId: string, level: TargetLevel) => {
    const today = getTodayStr();
    const next = universities.map((u) =>
      u.id === univId ? { ...u, targetLevel: level, updatedAt: today } : u,
    );
    await persistUniversities(next, "已更新志愿梯队标记");
  };

  const handleSaveMajor = async (universityId: string, major: Major) => {
    const today = getTodayStr();
    const next = universities.map((u) => {
      if (u.id !== universityId) return u;
      const exists = u.majors.some((m) => m.id === major.id);
      const majors = exists
        ? u.majors.map((m) => (m.id === major.id ? major : m))
        : [...u.majors, major];
      return { ...u, majors, updatedAt: today };
    });
    setMajorModalState(null);
    await persistUniversities(next, `已保存专业 ${major.code} ${major.name}`);
  };

  const handleDeleteMajor = (universityId: string, majorId: string) => {
    const univ = universities.find((u) => u.id === universityId);
    const major = univ?.majors.find((m) => m.id === majorId);
    setConfirmState({
      title: `删除专业「${major ? `${major.code} ${major.name}` : "目标专业"}」`,
      description: "删除后该专业的初复试科目及历年报录比数据将被永久清除。",
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        const today = getTodayStr();
        const next = universities.map((u) =>
          u.id === universityId
            ? { ...u, majors: u.majors.filter((m) => m.id !== majorId), updatedAt: today }
            : u,
        );
        if (
          studyState.activeGoal?.universityId === universityId &&
          studyState.activeGoal?.majorId === majorId
        ) {
          void persistStudy((prev) => ({ ...prev, activeGoal: null }));
        }
        void persistUniversities(next, "已删除专业记录");
      },
    });
  };

  const handleSaveStat = async (
    universityId: string,
    majorId: string,
    stat: AdmissionStat,
  ) => {
    const today = getTodayStr();
    const next = universities.map((u) => {
      if (u.id !== universityId) return u;
      return {
        ...u,
        updatedAt: today,
        majors: u.majors.map((m) => {
          if (m.id !== majorId) return m;
          const exists = m.stats.some((s) => s.id === stat.id);
          const stats = exists
            ? m.stats.map((s) => (s.id === stat.id ? stat : s))
            : [...m.stats, stat];
          return { ...m, stats };
        }),
      };
    });
    setStatModalState(null);
    await persistUniversities(next, `已保存 ${stat.year} 年报录比数据`);
  };

  const handleDeleteStat = async (
    universityId: string,
    majorId: string,
    statId: string,
  ) => {
    const today = getTodayStr();
    const next = universities.map((u) => {
      if (u.id !== universityId) return u;
      return {
        ...u,
        updatedAt: today,
        majors: u.majors.map((m) =>
          m.id === majorId ? { ...m, stats: m.stats.filter((s) => s.id !== statId) } : m,
        ),
      };
    });
    await persistUniversities(next, "已删除该年份招录记录");
  };

  const handleRequestDeleteSubject = (subject: SubjectItem) => {
    setConfirmState({
      title: `删除科目「${subject.code} ${subject.name}」`,
      description: "删除后该科目的章节知识树与全部模考成绩台账将被一并清除。",
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        void persistStudy(
          (prev) => ({
            ...prev,
            subjects: prev.subjects.filter((s) => s.id !== subject.id),
          }),
          `已删除科目「${subject.name}」`,
        );
      },
    });
  };

  const handleRequestDeleteMaterial = (material: StudyMaterial) => {
    setConfirmState({
      title: `删除资料「${material.title}」`,
      description: "确认从学习资料库移除该条目吗？（不会删除您电脑中的本地原文件）",
      confirmText: "确认移除",
      onConfirm: () => {
        setConfirmState(null);
        void persistStudy(
          (prev) => ({
            ...prev,
            materials: prev.materials.filter((m) => m.id !== material.id),
          }),
          "已删除学习资料",
        );
      },
    });
  };

  const handleRequestDeleteMistake = (item: MistakeItem) => {
    setConfirmState({
      title: `删除错题「${item.chapter}」`,
      description: "确认将该道错题及其解析备注从错题本中移除吗？",
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        void persistStudy(
          (prev) => ({
            ...prev,
            mistakes: prev.mistakes.filter((m) => m.id !== item.id),
          }),
          "已删除错题记录",
        );
      },
    });
  };

  const handleRequestDeleteBank = (pack: QuestionBankPack) => {
    setConfirmState({
      title: `删除题库包「${pack.title}」`,
      description: "删除后将移除该题库内的全部题目（已加入错题本的题目不受影响）。",
      confirmText: "确认删除",
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        void persistStudy(
          (prev) => ({
            ...prev,
            questionBanks: prev.questionBanks.filter((b) => b.id !== pack.id),
          }),
          `已删除题库「${pack.title}」`,
        );
      },
    });
  };

  const buildMistakeItemFromQuestion = (
    q: BankQuestion,
    bankTitle: string,
    today: string,
    customNote?: string,
  ): MistakeItem => {
    const stem = q.stem.trim();
    const optionsBlock =
      q.options && q.options.length > 0 ? `\n${q.options.join("\n")}` : "";
    const questionPrefix =
      q.imageDataUrl && q.preferImageDisplay ? "[见下方原题高清截图] " : "";
    const trimmedCustomNote = customNote?.trim();
    return {
      id: generateId("mis"),
      subjectCategory: q.subjectCategory,
      chapter: q.chapter || "刷题错题",
      source: `${bankTitle}（${q.sourceRef || "刷题练习"}）`,
      question: `${questionPrefix}${stem}${optionsBlock}`,
      analysis: `【标准答案】${q.answer}\n${q.analysis}`,
      note:
        trimmedCustomNote ||
        "由刷题/模考一键收入，建议按艾宾浩斯节奏巩固。",
      reasonTags: ["思路盲区"],
      imageDataUrl: q.imageDataUrl,
      mastery: "unmastered",
      reviewStage: 0,
      reviewCount: 0,
      nextReviewDate: addDaysStr(1),
      createdAt: today,
      updatedAt: today,
    };
  };

  const handleAddMistakeFromQuestion = (
    q: BankQuestion,
    bankTitle: string,
    customNote?: string,
  ) => {
    const stem = q.stem.trim();
    if (studyState.mistakes.some((m) => m.question.trim().includes(stem))) {
      showToast("该题已在错题本中，无需重复添加");
      return;
    }
    const newMistake = buildMistakeItemFromQuestion(
      q,
      bankTitle,
      getTodayStr(),
      customNote,
    );
    void persistStudy(
      (prev) => ({
        ...prev,
        mistakes: [newMistake, ...prev.mistakes],
      }),
      "已加入错题本并安排明日首次艾宾浩斯复习",
    );
  };

  const handleBatchAddMistakesFromQuestions = (
    questions: BankQuestion[],
    bankTitle: string,
    notesByQuestionId?: Record<string, string>,
  ): number => {
    const today = getTodayStr();
    const existingTexts = new Set(
      studyState.mistakes.map((m) => m.question.trim()),
    );
    const toAdd: MistakeItem[] = [];
    for (const q of questions) {
      const stem = q.stem.trim();
      if (!stem) continue;
      const duplicated = Array.from(existingTexts).some((txt) => txt.includes(stem));
      if (duplicated) continue;
      const item = buildMistakeItemFromQuestion(
        q,
        bankTitle,
        today,
        notesByQuestionId?.[q.id],
      );
      existingTexts.add(item.question.trim());
      toAdd.push(item);
    }
    if (toAdd.length === 0) return 0;
    void persistStudy((prev) => ({
      ...prev,
      mistakes: [...toAdd, ...prev.mistakes],
    }));
    return toAdd.length;
  };

  const handleRecordMockExamPaper = (record: Omit<PastPaperRecord, "id">) => {
    const nextRecord: PastPaperRecord = {
      id: generateId("paper"),
      ...record,
    };
    void persistStudy(
      (prev) => ({
        ...prev,
        pastPapers: [nextRecord, ...prev.pastPapers],
      }),
      `已计入真题/模考台账（${record.score}/${record.fullScore} 分）`,
    );
  };

  const handleRequestDeletePastPaper = (item: PastPaperRecord) => {
    setConfirmState({
      title: `删除真题记录「${item.year} ${item.paperName}」`,
      description: "确认从历年真题刷题台账中移除该条记录吗？",
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        void persistStudy(
          (prev) => ({
            ...prev,
            pastPapers: prev.pastPapers.filter((p) => p.id !== item.id),
          }),
          "已删除真题记录",
        );
      },
    });
  };

  const exportJsonText = useMemo(() => {
    const payload: WorkspaceData = {
      version: 1,
      universities,
      ...studyState,
      aiConfig: {
        ...studyState.aiConfig,
        apiKey: "",
      },
      searchConfig: {
        ...studyState.searchConfig,
        apiKey: "",
      },
      syncConfig: {
        ...studyState.syncConfig,
        webdavUsername: "",
        webdavPassword: "",
      },
    };
    return JSON.stringify(payload, null, 2);
  }, [universities, studyState]);

  const handleDownloadBackupFile = () => {
    const blob = new Blob([exportJsonText], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gradpath-backup-${getTodayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("已导出全量工作台备份 JSON（已自动移除 API Key 与同步密码）");
  };

  const applySyncedWorkspace = async (
    workspace: WorkspaceData,
    options?: {
      revision?: string;
      syncedAt?: string;
      direction?: "pull";
      saveRollback?: boolean;
      reason?: string;
      message?: string;
    },
  ) => {
    if (options?.saveRollback !== false) {
      saveRollbackSnapshot(
        universities,
        studyState,
        options?.reason || "同步或恢复前自动备份",
      );
      setRollbackSnapshot(loadRollbackSnapshot());
    }

    skipNextAutoPushRef.current = true;
    await persistUniversities(workspace.universities);

    const normalized = normalizeStudyState(workspace);
    const nextStudy: StudyState = {
      ...normalized,
      aiConfig: {
        ...normalized.aiConfig,
        apiKey: normalized.aiConfig.apiKey || studyState.aiConfig.apiKey,
      },
      searchConfig: {
        ...normalized.searchConfig,
        apiKey: normalized.searchConfig.apiKey || studyState.searchConfig.apiKey,
      },
      syncConfig: {
        ...studyState.syncConfig,
        lastSyncedAt:
          options?.syncedAt || studyState.syncConfig.lastSyncedAt,
        lastSyncedRev:
          options?.revision || studyState.syncConfig.lastSyncedRev,
        lastSyncedDirection:
          options?.direction || studyState.syncConfig.lastSyncedDirection,
      },
    };

    skipNextAutoPushRef.current = true;
    setStudyState(nextStudy);
    await saveStudyState(nextStudy);
    setSelectedUnivId(null);
    if (options?.message) showToast(options.message);
  };

  const handleRestoreRollback = async () => {
    const snap = loadRollbackSnapshot();
    if (!snap) return;
    await applySyncedWorkspace(snap.workspace, {
      saveRollback: false,
      message: "已回滚至拉取云端前的本地数据快照",
    });
    clearRollbackSnapshot();
    setRollbackSnapshot(null);
  };

  const handleImportBackupText = async (rawText: string): Promise<boolean> => {
    try {
      const parsedArray = JSON.parse(rawText) as unknown;
      if (Array.isArray(parsedArray)) {
        skipNextAutoPushRef.current = true;
        await persistUniversities(
          parsedArray as University[],
          `成功导入 ${parsedArray.length} 所院校数据`,
        );
        setSelectedUnivId(null);
        setActiveTab("overview");
        return true;
      }

      const envelopeOrWorkspace = parseSyncPayload(rawText);
      if (envelopeOrWorkspace) {
        await applySyncedWorkspace(envelopeOrWorkspace.workspace, {
          revision: envelopeOrWorkspace.envelope?.syncMeta.revision,
          syncedAt: envelopeOrWorkspace.envelope?.syncMeta.exportedAt,
          reason: "手动导入 JSON 恢复前自动留档",
          message: `已恢复工作台备份（含 ${envelopeOrWorkspace.workspace.universities.length} 所院校）`,
        });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const applyWorkspaceSnapshot = (fresh: WorkspaceData, targetTab?: NavTab, msg?: string) => {
    skipNextAutoPushRef.current = true;
    setUniversities(fresh.universities);
    setStudyState({
      subjects: fresh.subjects,
      materials: fresh.materials,
      tasks: fresh.tasks,
      milestones: fresh.milestones,
      focusStats: fresh.focusStats,
      examTarget: fresh.examTarget,
      dailyBlocks: fresh.dailyBlocks,
      focusHistory: fresh.focusHistory,
      aiConfig: fresh.aiConfig,
      activeGoal: fresh.activeGoal,
      mistakes: fresh.mistakes,
      pastPapers: fresh.pastPapers,
      themeMode: fresh.themeMode,
      userProfile: fresh.userProfile,
      recommendations: fresh.recommendations,
      recommendationsUpdatedAt: fresh.recommendationsUpdatedAt,
      questionBanks: fresh.questionBanks,
      questionAttempts: fresh.questionAttempts,
      remoteBankSources: fresh.remoteBankSources,
      searchConfig: fresh.searchConfig,
      searchHistory: fresh.searchHistory,
      syncConfig: fresh.syncConfig,
      retestPrep: fresh.retestPrep,
    });
    setSelectedUnivId(null);
    if (targetTab) setActiveTab(targetTab);
    if (msg) showToast(msg);
  };

  const handleRequestResetSeed = () => {
    setConfirmState({
      title: "清空个人数据并重新引导",
      description:
        "该操作将清空当前保存的个人画像、目标设定、考试科目、学习资料、错题与复习日程，恢复为全新的空白个人引导态（29 所参考院校库与示范题包会保留）。建议先备份后再操作。",
      confirmText: "确认清空重置",
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        setHasRemoteSyncUpdate(false);
        void import("./components/ResourceSearchView").then((m) =>
          m.clearResourceSearchCache(),
        );
        void import("./components/BasicDirectoryView").then((m) =>
          m.clearBasicDirectoryCache(),
        );
        void resetAllWorkspaceData().then((fresh) =>
          applyWorkspaceSnapshot(fresh, "profile", "已清空个人数据，可重新填写你的备考信息"),
        );
      },
    });
  };

  const handleLoadDemoData = (askConfirm: boolean) => {
    const run = () => {
      void loadDemoWorkspaceData().then((demo) =>
        applyWorkspaceSnapshot(demo, "dashboard", "已加载 408 完整示范数据，随时可在左下角重新清空"),
      );
    };
    if (!askConfirm) {
      run();
      return;
    }
    setConfirmState({
      title: "加载 408 完整示范体验数据",
      description:
        "该操作将加载一套虚拟的计算机 408 备考示例（含模拟成绩、科目与日程），用于体验完整功能；会覆盖您当前的工作台记录。",
      confirmText: "确认加载示范数据",
      onConfirm: () => {
        setConfirmState(null);
        run();
      },
    });
  };

  const searchProviderLabel =
    studyState.searchConfig.providerLabel ||
    getSearchPreset(studyState.searchConfig.provider).providerLabel;
  const aiReady = isAiReady(studyState.aiConfig);
  const availableUpdateVersion =
    updateCheckResult?.status === "available" &&
    updateCheckResult.latestVersion &&
    updateCheckResult.latestVersion !== ignoredUpdateVersion
      ? updateCheckResult.latestVersion
      : null;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-900">
      <Sidebar
        collapsed={sidebarCollapsed}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== "overview") setSelectedUnivId(null);
        }}
        recommendationCount={studyState.recommendations.length}
        universityCount={universities.length}
        subjectCount={studyState.subjects.length}
        materialCount={studyState.materials.length}
        questionBankCount={studyState.questionBanks.length}
        dueMistakeCount={dueMistakeCount}
        pendingTaskCount={pendingTaskCount}
        pomodoro={pomodoro}
        isTauri={inTauri}
        appVersion={appVersion}
        hasAppUpdate={Boolean(availableUpdateVersion)}
        onOpenUpdateModal={handleOpenUpdateModal}
        onRequestResetSeed={handleRequestResetSeed}
        onRequestLoadDemo={() => handleLoadDemoData(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          activeTab={activeTab}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          examTarget={studyState.examTarget}
          onChangeExamTarget={(examTarget: ExamTarget) =>
            void persistStudy(
              (prev) => ({ ...prev, examTarget }),
              `目标初试已更新为「${examTarget.label}」`,
            )
          }
          activeGoalSummary={activeGoalSummary}
          themeMode={studyState.themeMode}
          onChangeThemeMode={(themeMode: ThemeMode) =>
            void persistStudy((prev) => ({ ...prev, themeMode }))
          }
          aiEnabled={aiReady}
          searchProviderLabel={searchProviderLabel}
          syncMode={studyState.syncConfig.mode}
          syncLastAt={studyState.syncConfig.lastSyncedAt}
          hasRemoteSyncUpdate={hasRemoteSyncUpdate}
          availableUpdateVersion={availableUpdateVersion}
          copilotOpen={copilotOpen}
          onToggleCopilot={() => setCopilotOpen((v) => !v)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenBeginnerGuide={() => setBeginnerGuideOpen(true)}
          onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
          onOpenGoalUniversity={(id) => {
            setActiveTab("overview");
            setSelectedUnivId(id);
          }}
          onNavigateProfile={() => {
            setActiveTab("profile");
            setSelectedUnivId(null);
          }}
          onOpenAiConfig={() => setAiConfigModalOpen(true)}
          onOpenSearchConfig={() => setSearchConfigModalOpen(true)}
          onOpenBackupModal={() => setBackupModalOpen(true)}
          onOpenUpdateModal={handleOpenUpdateModal}
        />

        <main className="flex-1 overflow-y-auto pb-10">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              正在加载功能模块...
            </div>
          }
        >
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            正在加载本地考研数据工作台...
          </div>
        ) : activeTab === "dashboard" ? (
          <DashboardView
            universities={universities}
            subjects={studyState.subjects}
            dailyBlocks={studyState.dailyBlocks}
            mistakes={studyState.mistakes}
            questionBanks={studyState.questionBanks}
            questionAttempts={studyState.questionAttempts}
            tasks={studyState.tasks}
            focusStats={studyState.focusStats}
            focusHistory={studyState.focusHistory}
            examTarget={studyState.examTarget}
            activeGoal={studyState.activeGoal}
            milestones={studyState.milestones}
            retestPrep={studyState.retestPrep}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              if (tab !== "overview") setSelectedUnivId(null);
            }}
            onOpenBeginnerGuide={() => setBeginnerGuideOpen(true)}
            onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
            onOpenGoalUniversity={(id) => {
              setActiveTab("overview");
              setSelectedUnivId(id);
            }}
            onSyncGoalPlan={(u, m) =>
              handleSyncGoalToPlan(u, m, studyState.activeGoal?.safetyMargin ?? 15, false)
            }
            onToggleDailyBlock={(blockId) =>
              void persistStudy((prev) => ({
                ...prev,
                dailyBlocks: prev.dailyBlocks.map((b) =>
                  b.id === blockId ? { ...b, completed: !b.completed } : b,
                ),
              }))
            }
            onToggleTask={(taskId) =>
              void persistStudy((prev) => ({
                ...prev,
                tasks: prev.tasks.map((t) =>
                  t.id === taskId ? { ...t, completed: !t.completed } : t,
                ),
              }))
            }
            onQuickStartDueFlashcards={() => {
              setPendingFlashcardToken(generateId("fc"));
              setActiveTab("mistakes");
            }}
            onQuickOpenMockExam={() => setActiveTab("bank")}
            onStartBlockFocus={handleStartBlockFocus}
          />
        ) : activeTab === "profile" ? (
          <ProfileView
            profile={studyState.userProfile}
            recommendations={studyState.recommendations}
            recommendationsUpdatedAt={studyState.recommendationsUpdatedAt}
            universities={universities}
            subjects={studyState.subjects}
            pastPapers={studyState.pastPapers}
            aiConfig={studyState.aiConfig}
            activeGoal={studyState.activeGoal}
            onSaveProfile={(userProfile: UserProfile, silent?: boolean) =>
              void persistStudy(
                (prev) => ({ ...prev, userProfile }),
                silent ? undefined : "已保存个人信息档案",
              )
            }
            onSaveRecommendations={(
              recommendations: SchoolRecommendation[],
              recommendationsUpdatedAt: string,
              message?: string,
            ) =>
              void persistStudy(
                (prev) => ({ ...prev, recommendations, recommendationsUpdatedAt }),
                message,
              )
            }
            onBatchImportRecommendations={handleBatchImportRecommendations}
            onApplySingleRecommendation={handleApplySingleRecommendation}
            onOpenAiConfig={() => setAiConfigModalOpen(true)}
            onSkipOnboarding={() => setActiveTab("dashboard")}
            onLoadDemoData={() => handleLoadDemoData(false)}
            onNotify={showToast}
          />
        ) : activeTab === "overview" ? (
          selectedUniversity ? (
            <UniversityDetail
              university={selectedUniversity}
              activeGoal={studyState.activeGoal}
              onSetPrimaryGoal={(u, m) =>
                handleSyncGoalToPlan(u, m, studyState.activeGoal?.safetyMargin ?? 15, false)
              }
              onBack={() => setSelectedUnivId(null)}
              onChangeTargetLevel={(level) =>
                handleChangeTargetLevel(selectedUniversity.id, level)
              }
              onEditUniversity={() =>
                setUnivModalState({ open: true, editing: selectedUniversity })
              }
              onDeleteUniversity={() => handleDeleteUniversity(selectedUniversity)}
              onAddMajor={() =>
                setMajorModalState({ open: true, universityId: selectedUniversity.id })
              }
              onEditMajor={(major) =>
                setMajorModalState({
                  open: true,
                  universityId: selectedUniversity.id,
                  editing: major,
                })
              }
              onDeleteMajor={(majorId) =>
                handleDeleteMajor(selectedUniversity.id, majorId)
              }
              onAddStat={(majorId) =>
                setStatModalState({
                  open: true,
                  universityId: selectedUniversity.id,
                  majorId,
                })
              }
              onEditStat={(majorId, stat) =>
                setStatModalState({
                  open: true,
                  universityId: selectedUniversity.id,
                  majorId,
                  editing: stat,
                })
              }
              onDeleteStat={(majorId, statId) =>
                handleDeleteStat(selectedUniversity.id, majorId, statId)
              }
            />
          ) : (
            <UniversityOverview
              universities={universities}
              activeGoalUniversityId={studyState.activeGoal?.universityId ?? null}
              missingSeedCount={missingSeedUniversities.length}
              onSelectUniversity={(id) => setSelectedUnivId(id)}
              onAddUniversity={() => setUnivModalState({ open: true })}
              onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
              onMergeSeedUniversities={() => void handleMergeSeedUniversities()}
            />
          )
        ) : activeTab === "directory" ? (
          <BasicDirectoryView
            universities={universities}
            onSelectLocalUniversity={(id) => {
              setActiveTab("overview");
              setSelectedUnivId(id);
            }}
            onAddCatalogUniversity={(entry) =>
              void handleAddCatalogUniversity(entry, {
                stayOnPage: true,
                defaultTargetLevel: "safety",
              })
            }
            onAddSchoolMajorToLocal={(entry, record) =>
              void handleAddSchoolMajorToLocal(entry, record)
            }
            onImportRecommendedMaterials={handleImportRecommendedMaterials}
            onSearchResources={(query, schoolName, category) => {
              setPendingSearchQuery({
                id: generateId("sq"),
                subject: query,
                schoolName,
                category: category ?? "past_paper",
              });
              setActiveTab("search");
            }}
            onUseMajorForProfile={(majorLabel) => {
              void persistStudy(
                (prev) => ({
                  ...prev,
                  userProfile: {
                    ...prev.userProfile,
                    targetMajorQuery: majorLabel,
                    updatedAt: new Date().toISOString(),
                  },
                }),
                `已将「${majorLabel}」设为意向专业，可直接查看冲稳保推荐`,
              );
              setActiveTab("profile");
            }}
            onNotify={showToast}
          />
        ) : activeTab === "subjects" ? (
          <SubjectsView
            subjects={studyState.subjects}
            universities={universities}
            activeGoal={studyState.activeGoal}
            onChangeSubjects={(subjects: SubjectItem[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, subjects }), msg)
            }
            onRequestDeleteSubject={handleRequestDeleteSubject}
            onSearchSubjectResources={(subjectQuery, schoolName) => {
              setPendingSearchQuery({
                id: generateId("sq"),
                subject: subjectQuery,
                schoolName,
                category: "past_paper",
              });
              setActiveTab("search");
            }}
          />
        ) : activeTab === "materials" ? (
          <MaterialsView
            materials={studyState.materials}
            onChangeMaterials={(materials: StudyMaterial[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, materials }), msg)
            }
            onRequestDeleteMaterial={handleRequestDeleteMaterial}
            onOpenResourceSearch={() => setActiveTab("search")}
            onOpenSmartComposer={(localPdfPath, materialTitle) => {
              setPendingBankSubTabToken({
                id: generateId("bt"),
                tab: "compose",
                localPdfPath,
                materialTitle,
              });
              setActiveTab("bank");
            }}
            activeGoalLabel={
              activeGoalPair
                ? `${activeGoalPair.univ.shortName} · ${activeGoalPair.major.name}`
                : undefined
            }
            activeGoalMajorQuery={
              activeGoalPair
                ? `${activeGoalPair.major.code} ${activeGoalPair.major.name}`
                : studyState.userProfile.targetMajorQuery || undefined
            }
            activeGoalSchoolName={activeGoalPair?.univ.name}
            activeGoalReferenceBooks={activeGoalPair?.major.referenceBooks}
            activeGoalExamMajor={activeGoalPair?.major.examMajor}
            onImportRecommendedMaterials={handleImportRecommendedMaterials}
            onNotify={showToast}
          />
        ) : activeTab === "search" ? (
          <ResourceSearchView
            subjects={studyState.subjects}
            materials={studyState.materials}
            searchConfig={studyState.searchConfig}
            searchHistory={studyState.searchHistory}
            aiConfig={studyState.aiConfig}
            activeGoalInfo={
              activeGoalPair
                ? {
                    universityName: activeGoalPair.univ.name,
                    majorName: activeGoalPair.major.name,
                  }
                : null
            }
            pendingQuery={pendingSearchQuery}
            onConsumePendingQuery={() => setPendingSearchQuery(null)}
            onOpenSearchConfig={() => setSearchConfigModalOpen(true)}
            onOpenAiConfig={() => setAiConfigModalOpen(true)}
            onAddMaterialFromSearch={(mat) => {
              const targetLoc = mat.location.trim().toLowerCase();
              if (
                studyState.materials.some(
                  (m) => m.location.trim().toLowerCase() === targetLoc,
                )
              ) {
                return false;
              }
              void persistStudy(
                (prev) => ({ ...prev, materials: [mat, ...prev.materials] }),
                `已收入资料库：「${mat.title}」`,
              );
              return true;
            }}
            onSendToQuestionBank={(draft) => {
              setPendingBankDraft(draft);
              setActiveTab("bank");
            }}
            onRecordHistory={(entry: SearchHistoryItem) =>
              void persistStudy((prev) => {
                const deduped = prev.searchHistory.filter(
                  (h) => h.query !== entry.query || h.provider !== entry.provider,
                );
                return {
                  ...prev,
                  searchHistory: [entry, ...deduped].slice(0, 15),
                };
              })
            }
            onClearHistory={() =>
              void persistStudy(
                (prev) => ({ ...prev, searchHistory: [] }),
                "已清空最近搜索记录",
              )
            }
            onNotify={showToast}
          />
        ) : activeTab === "bank" ? (
          <QuestionBankView
            questionBanks={studyState.questionBanks}
            questionAttempts={studyState.questionAttempts}
            remoteBankSources={studyState.remoteBankSources}
            materials={studyState.materials}
            mistakes={studyState.mistakes}
            aiConfig={studyState.aiConfig}
            incomingDraft={pendingBankDraft}
            onConsumeIncomingDraft={() => setPendingBankDraft(null)}
            pendingSubTabToken={pendingBankSubTabToken}
            onConsumeSubTabToken={() => setPendingBankSubTabToken(null)}
            onChangeQuestionBanks={(questionBanks, msg) =>
              void persistStudy((prev) => ({ ...prev, questionBanks }), msg)
            }
            onChangeQuestionAttempts={(questionAttempts) =>
              void persistStudy((prev) => ({ ...prev, questionAttempts }))
            }
            onChangeRemoteSources={(remoteBankSources, msg) =>
              void persistStudy((prev) => ({ ...prev, remoteBankSources }), msg)
            }
            onRequestDeleteBank={handleRequestDeleteBank}
            onAddMistakeFromQuestion={handleAddMistakeFromQuestion}
            onBatchAddMistakes={handleBatchAddMistakesFromQuestions}
            onRecordMockExamPaper={handleRecordMockExamPaper}
            onOpenAiConfig={() => setAiConfigModalOpen(true)}
            onNotify={showToast}
          />
        ) : activeTab === "mistakes" ? (
          <MistakesView
            mistakes={studyState.mistakes}
            pastPapers={studyState.pastPapers}
            autoStartFlashcardToken={pendingFlashcardToken}
            onConsumeFlashcardToken={() => setPendingFlashcardToken(null)}
            onChangeMistakes={(mistakes: MistakeItem[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, mistakes }), msg)
            }
            onChangePastPapers={(pastPapers: PastPaperRecord[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, pastPapers }), msg)
            }
            onRequestDeleteMistake={handleRequestDeleteMistake}
            onRequestDeletePastPaper={handleRequestDeletePastPaper}
            onImportMistakeReviewBank={(pack) => {
              void persistStudy((prev) => ({
                ...prev,
                questionBanks: [pack, ...prev.questionBanks],
              }));
            }}
            onPushDueMistakesToSchedule={(dueCount, summary) => {
              const today = getTodayStr();
              const title = `错题翻卡复盘：今日到期 ${dueCount} 道`;
              if (
                studyState.tasks.some(
                  (t) => t.date === today && t.title === title,
                )
              ) {
                showToast("今日日程中已存在该错题复盘待办");
                return;
              }
              const newTask: ScheduleTask = {
                id: generateId("task"),
                title,
                subjectCategory: "通用",
                date: today,
                estimatedMinutes: Math.min(60, Math.max(20, dueCount * 5)),
                priority: "high",
                completed: false,
                note: summary ? `重点章节：${summary}` : "源自错题本一键推送",
              };
              void persistStudy(
                (prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }),
                `已将「${title}」加入今日复习日程`,
              );
            }}
            onNotify={showToast}
          />
        ) : activeTab === "retest" ? (
          <RetestPrepView
            retestPrep={studyState.retestPrep}
            activeGoal={studyState.activeGoal}
            universities={universities}
            pastPapers={studyState.pastPapers}
            userProfile={studyState.userProfile}
            aiConfig={studyState.aiConfig}
            onChangeRetestPrep={(retestPrep) =>
              void persistStudy((prev) => ({ ...prev, retestPrep }))
            }
            onAddCatalogUniversity={(entry) =>
              void handleAddCatalogUniversity(entry, {
                stayOnPage: true,
                defaultTargetLevel: "safety",
              })
            }
            onSearchResources={(query, schoolName, category) => {
              setPendingSearchQuery({
                id: generateId("sq"),
                subject: query,
                schoolName,
                category: category ?? "all",
              });
              setActiveTab("search");
            }}
            onOpenGoalUniversity={(id) => {
              setActiveTab("overview");
              setSelectedUnivId(id);
            }}
            onPushRetestChecklistToSchedule={(items: RetestChecklistItem[]) => {
              const today = getTodayStr();
              const existingKeys = new Set(
                studyState.tasks.map((t) => `${t.date}::${t.title}`),
              );
              const fresh: ScheduleTask[] = items
                .filter((c) => !existingKeys.has(`${today}::[复试] ${c.title}`))
                .map((c) => ({
                  id: generateId("task"),
                  title: `[复试] ${c.title}`,
                  subjectCategory: "专业课",
                  date: today,
                  estimatedMinutes: 35,
                  priority: "high",
                  completed: false,
                  note: `${c.category}：${c.tip}`,
                }));
              if (fresh.length === 0) {
                showToast("未完成复试清单已全部在今日日程中");
                return;
              }
              void persistStudy(
                (prev) => ({ ...prev, tasks: [...fresh, ...prev.tasks] }),
                `已推送 ${fresh.length} 项未完成复试准备到「复习日程」`,
              );
            }}
            onNotify={showToast}
          />
        ) : (
          <ScheduleView
            tasks={studyState.tasks}
            dailyBlocks={studyState.dailyBlocks}
            subjects={studyState.subjects}
            aiConfig={studyState.aiConfig}
            activeGoalInfo={activeGoalInfo}
            examTarget={studyState.examTarget}
            milestones={studyState.milestones}
            focusStats={studyState.focusStats}
            pomodoro={pomodoro}
            onChangeTasks={(tasks: ScheduleTask[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, tasks }), msg)
            }
            onChangeDailyBlocks={(dailyBlocks: DailyTimeBlock[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, dailyBlocks }), msg)
            }
            onChangeMilestones={(milestones: ExamMilestone[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, milestones }), msg)
            }
            onOpenAiConfig={() => setAiConfigModalOpen(true)}
            onStartBlockFocus={handleStartBlockFocus}
          />
        )}
        </Suspense>
      </main>
      </div>

      {univModalState.open && (
        <UniversityModal
          initial={univModalState.editing}
          onClose={() => setUnivModalState({ open: false })}
          onSave={handleSaveUniversity}
        />
      )}

      {majorModalState?.open && (
        <MajorModal
          universityId={majorModalState.universityId}
          initial={majorModalState.editing}
          onClose={() => setMajorModalState(null)}
          onSave={(major) => handleSaveMajor(majorModalState.universityId, major)}
        />
      )}

      {statModalState?.open && (
        <StatModal
          majorId={statModalState.majorId}
          initial={statModalState.editing}
          onClose={() => setStatModalState(null)}
          onSave={(stat) =>
            handleSaveStat(statModalState.universityId, statModalState.majorId, stat)
          }
        />
      )}

      <Suspense fallback={null}>
      {targetAcquireModalOpen && (
        <TargetAcquireModal
          aiConfig={studyState.aiConfig}
          onOpenAiConfig={() => setAiConfigModalOpen(true)}
          onApply={handleApplyAcquiredTarget}
          onClose={() => setTargetAcquireModalOpen(false)}
        />
      )}

      {aiConfigModalOpen && (
        <AiConfigModal
          initial={studyState.aiConfig}
          onSave={(aiConfig) => {
            setAiConfigModalOpen(false);
            void persistStudy(
              (prev) => ({ ...prev, aiConfig }),
              aiConfig.enabled
                ? `已保存 AI 服务配置（${aiConfig.providerLabel}）`
                : "已切换为离线智能引擎",
            );
          }}
          onClose={() => setAiConfigModalOpen(false)}
        />
      )}

      {searchConfigModalOpen && (
        <SearchConfigModal
          initial={studyState.searchConfig}
          onSave={(searchConfig) => {
            setSearchConfigModalOpen(false);
            void persistStudy(
              (prev) => ({ ...prev, searchConfig }),
              `已切换搜索引擎为「${searchConfig.providerLabel}」`,
            );
          }}
          onClose={() => setSearchConfigModalOpen(false)}
        />
      )}

      {backupModalOpen && (
        <BackupModal
          isTauri={inTauri}
          syncConfig={studyState.syncConfig}
          universities={universities}
          studyState={studyState}
          hasRemoteUpdate={hasRemoteSyncUpdate}
          rollbackSnapshot={rollbackSnapshot}
          exportJsonText={exportJsonText}
          onSaveSyncConfig={(syncConfig: SyncConfig, message?: string) => {
            void persistStudy((prev) => ({ ...prev, syncConfig }), message);
          }}
          onApplyPulledWorkspace={(workspace, meta) =>
            applySyncedWorkspace(workspace, {
              revision: meta?.revision,
              syncedAt: meta?.syncedAt,
              direction: meta?.direction,
              reason: "拉取云端备份前本地自动留档",
              message: meta?.message,
            })
          }
          onRestoreRollback={handleRestoreRollback}
          onClearRemoteUpdateFlag={() => setHasRemoteSyncUpdate(false)}
          onDownloadFile={handleDownloadBackupFile}
          onImportText={handleImportBackupText}
          onClose={() => setBackupModalOpen(false)}
        />
      )}

      {commandPaletteOpen && (
        <CommandPaletteModal
          universities={universities}
          studyState={studyState}
          onSelectUniversity={(id) => {
            setActiveTab("overview");
            setSelectedUnivId(id);
          }}
          onNavigateTab={(tab) => {
            setActiveTab(tab);
            if (tab !== "overview") setSelectedUnivId(null);
          }}
          onOpenBeginnerGuide={() => setBeginnerGuideOpen(true)}
          onOpenCopilot={() => setCopilotOpen(true)}
          onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
          onOpenAiConfig={() => setAiConfigModalOpen(true)}
          onOpenSearchConfig={() => setSearchConfigModalOpen(true)}
          onOpenBackupModal={() => setBackupModalOpen(true)}
          onOpenUpdateModal={handleOpenUpdateModal}
          onChangeThemeMode={(themeMode) =>
            void persistStudy((prev) => ({ ...prev, themeMode }))
          }
          onClose={() => setCommandPaletteOpen(false)}
        />
      )}

      {updateModalOpen && (
        <UpdateModal
          currentVersion={appVersion}
          checkResult={updateCheckResult}
          checking={checkingUpdate}
          onRecheck={(proxyUrl) => handleCheckForUpdates({ silent: false, proxyUrl })}
          onIgnoreVersion={(ver) => {
            setIgnoredUpdateVersionState(ver);
            showToast(`已暂时忽略 v${ver} 更新提醒`);
          }}
          onNotify={showToast}
          onClose={() => setUpdateModalOpen(false)}
        />
      )}

      {beginnerGuideOpen && (
        <BeginnerGuideModal
          examTarget={studyState.examTarget}
          existingMilestones={studyState.milestones}
          hasGoal={Boolean(studyState.activeGoal)}
          subjectCount={studyState.subjects.length}
          materialCount={studyState.materials.length}
          bankCount={studyState.questionBanks.length}
          taskCount={studyState.tasks.length}
          onImportMilestones={(items) => {
            const existingTitles = new Set(
              studyState.milestones.map((m) => m.title.trim()),
            );
            const toAdd = items.filter((item) => !existingTitles.has(item.title.trim()));
            if (toAdd.length === 0) {
              showToast("官方关键节点均已在日程里程碑中");
              return 0;
            }
            void persistStudy((prev) => {
              const prevTitles = new Set(prev.milestones.map((m) => m.title.trim()));
              const fresh = items.filter((item) => !prevTitles.has(item.title.trim()));
              if (fresh.length === 0) return prev;
              const merged = [...prev.milestones, ...fresh].sort((a, b) =>
                a.date.localeCompare(b.date),
              );
              return { ...prev, milestones: merged };
            });
            showToast(`已导入 ${toAdd.length} 个考研官方节点到日程里程碑`);
            return toAdd.length;
          }}
          onNavigateTab={(tab) => {
            setActiveTab(tab);
            if (tab !== "overview") setSelectedUnivId(null);
          }}
          onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
          onClose={() => setBeginnerGuideOpen(false)}
        />
      )}

      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          description={confirmState.description}
          confirmText={confirmState.confirmText}
          danger={confirmState.danger}
          onCancel={() => setConfirmState(null)}
          onConfirm={confirmState.onConfirm}
        />
      )}

      <AiCopilotDrawer
        open={copilotOpen}
        onToggleOpen={setCopilotOpen}
        studyState={studyState}
        aiConfig={studyState.aiConfig}
        searchConfig={studyState.searchConfig}
        onExecuteAction={(action) => {
          if (action.kind === "tab") {
            setActiveTab(action.tab);
            if (action.tab !== "overview") setSelectedUnivId(null);
            return;
          }
          if (action.kind === "bank_compose") {
            setPendingBankSubTabToken({ id: generateId("bt"), tab: "compose" });
            setActiveTab("bank");
            return;
          }
          if (action.kind === "add_task") {
            const today = getTodayStr();
            const exists = studyState.tasks.some(
              (t) => t.date === today && t.title === action.title,
            );
            if (exists) {
              showToast(`今日日程中已有「${action.title}」`);
              return;
            }
            const newTask: ScheduleTask = {
              id: generateId("task"),
              title: action.title,
              subjectCategory: action.subjectCategory,
              date: today,
              estimatedMinutes: action.estimatedMinutes,
              priority: "high",
              completed: false,
              note: "由研路 AI 副驾一键生成",
            };
            void persistStudy(
              (prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }),
              `已加入今日日程：「${action.title}」`,
            );
            return;
          }
          if (action.modal === "guide") setBeginnerGuideOpen(true);
          else if (action.modal === "target") setTargetAcquireModalOpen(true);
          else if (action.modal === "ai_config") setAiConfigModalOpen(true);
          else if (action.modal === "search_config") setSearchConfigModalOpen(true);
          else if (action.modal === "backup") setBackupModalOpen(true);
        }}
        onImportBankPack={(pack, detailMsg) => {
          void persistStudy(
            (prev) => ({
              ...prev,
              questionBanks: [pack, ...prev.questionBanks],
            }),
            detailMsg ?? `已导入题库「${pack.title}」`,
          );
        }}
        onNotify={showToast}
      />
      </Suspense>

      {toast && (
        <div className="fixed right-6 bottom-6 z-[60] rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;

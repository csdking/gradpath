import { sameProgram, supplementProgram } from "./utils/universityComparison";
import type { CommandTarget } from "./hooks/useCommandTarget";
import { useTransientEscape } from "./hooks/useModalEscape";
import type { RestoreWorkspaceOptions } from "./utils/workspaceReplacement";
import { useAppUpdaterLifecycle } from "./hooks/useAppUpdaterLifecycle";
import { useCloudAutoSync, type CloudBaseline } from "./hooks/useCloudAutoSync";
import { useWorkspaceBoot } from "./hooks/useWorkspaceBoot";
import { MiniPomodoroBar } from "./components/MiniPomodoroBar";
import { isSearchConfigReady } from "./utils/searchRequirements";
import type { LedgerDraft, LedgerRequest } from "./utils/examLedgerEditing";
import { universitySubTabForRoute } from "./utils/universityNavigation";
import { getDefaultSettingsTab, settingsTabForAction, type SettingsTab } from "./utils/settingsNavigation";
import { runExclusive } from "./utils/exclusiveAction";
import { clearResourceSearchCache } from "./utils/resourceSearchCache";
import { clearBasicDirectoryCache } from "./utils/basicDirectoryCache";
import { reconcileActiveGoal } from "./utils/goalLifecycle";
import { computeGoalSubjectSignature } from "./db/studySeed";
import type { DirectorySearchRequest } from "./utils/commandPaletteDirectory";
import { saveCredentialSetting, stripCredentials } from "./utils/credentialStore";
import { redactCredentialText } from "./utils/errorMessage";
import {
  applyMilestoneEdit,
  countMissingOfficialMilestones,
  officialMilestoneKey,
  syncExamMilestones,
} from "./utils/examMilestones";
import { formatBankMistakeQuestion, matchesBankMistake } from "./utils/bankMistakeIdentity";
import { aggregateExamScores, type ExamScoreRecord } from "./utils/examScoreRecords";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBoundary, LazyOverlay } from "./components/ErrorBoundary";
import { type BankSubTab } from "./components/QuestionBankView";
import { type IncomingBankDraft } from "./components/ResourceSearchView";
import { Sidebar, type ActiveGoalSummary, type NavTab } from "./components/Sidebar";
import { type TargetApplyOptions } from "./components/TargetAcquireModal";
import { TopBar } from "./components/TopBar";
import { useDesktopPomodoro } from "./hooks/useDesktopPomodoro";
import { hasModalLayer } from "./hooks/useModalEscape";
import { captureSubject, isEditableShortcutTarget, isQuickCaptureShortcut } from "./utils/quickCapture";
import type { CatalogUniversityEntry } from "./db/chinaUniversityCatalog";
import type { SchoolMajorRecord } from "./db/universityMajorDb";
import {
  flushPendingStudyStateSave,
  generateId,
  isTauriRuntime,
  createDemoWorkspaceData,
  createResetWorkspaceData,
  saveStudyState,
  saveUniversities,
} from "./db/storage";
import { addDaysStr, createEmptyStudyState, getTodayStr } from "./db/studySeed";
import { usePomodoro } from "./hooks/usePomodoro";
import { usePomodoroNoise } from "./hooks/usePomodoroNoise";
import type { BankQuestion, QuestionBankPack } from "./types/questionBank";
import type {
  DailyTimeBlock,
  ExamMilestone,
  ExamTarget,
  MistakeItem,
  PastPaperRecord,
  ScheduleTask,
  SchoolRecommendation,
  SearchHistoryItem,
  SearchResourceCategory,
  StudyMaterial,
  StudyState,
  SubjectCategory,
  SubjectItem,
  SyncConfig,
  UserProfile,
  WorkspaceData,
} from "./types/study";
import type { AdmissionStat, Major, TargetLevel, University } from "./types/university";
import { isAiReady } from "./utils/aiConfig";
import type { ProfileDraft } from "./components/ProfileView";
import type { buildStudyMaterialsFromMajor } from "./utils/planSync";
import { classifyMaterialLocation, getGoalMaterialParameters } from "./utils/materialLocation";
import { finishFocusSession, type FocusBlockBinding } from "./utils/focusSession";
import {
  blockMinutes,
  earliestStudyMinute,
  scheduleTaskInFirstSlot,
  setBlockCompleted,
  setTaskCompleted,
} from "./utils/scheduleTimeline";
import type { PlanningUpdate } from "./utils/schedulePlanning";
import { errorMessage } from "./utils/errorMessage";

const SettingsCenterModal = lazy(() => import("./components/SettingsCenterModal").then((m) => ({ default: m.SettingsCenterModal })));
const WeeklyReportModal = lazy(() => import("./components/WeeklyReportModal").then((m) => ({ default: m.WeeklyReportModal })));
const QuickCaptureModal = lazy(() => import("./components/QuickCaptureModal").then((m) => ({ default: m.QuickCaptureModal })));
const ConfirmModal = lazy(() => import("./components/ConfirmModal").then((m) => ({ default: m.ConfirmModal })));
const MajorModal = lazy(() =>
  import("./components/MajorModal").then((m) => ({ default: m.MajorModal })),
);
const StatModal = lazy(() =>
  import("./components/StatModal").then((m) => ({ default: m.StatModal })),
);
const UniversityModal = lazy(() =>
  import("./components/UniversityModal").then((m) => ({ default: m.UniversityModal })),
);
const DashboardView = lazy(() =>
  import("./components/DashboardView").then((m) => ({ default: m.DashboardView })),
);
const AiCopilotDrawer = lazy(() =>
  import("./components/AiCopilotDrawer").then((m) => ({ default: m.AiCopilotDrawer })),
);
const AdmissionExplorer = lazy(() => import("./components/AdmissionExplorer"));
const BasicDirectoryView = lazy(() =>
  import("./components/BasicDirectoryView").then((m) => ({
    default: m.BasicDirectoryView,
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

interface ConfirmState {
  title: string;
  description: string;
  confirmText?: string;
  danger?: boolean;
  onConfirm: () => void;
}

export function App() {
  const [universities, setUniversities] = useState<University[]>([]);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const workspaceRevisionRef = useRef(0);
  const workspaceReplacing = useRef(false);
  const [replacingWorkspace, setReplacingWorkspace] = useState(false);
  const workspaceReady = useRef(false);
  const workspaceOperationEpoch = useRef(0);
  const [searchGoalRevision, setSearchGoalRevision] = useState(0);
  const [studyState, setStudyState] = useState<StudyState>(() => createEmptyStudyState([]));
  const examScores = useMemo(
    () => aggregateExamScores([...studyState.subjects, ...(studyState.archivedExamSubjects ?? [])], studyState.pastPapers),
    [studyState.subjects, studyState.archivedExamSubjects, studyState.pastPapers],
  );
  const studyRef = useRef(studyState);
  const profileDraft = useRef<ProfileDraft | null>(null);
  const universityRef = useRef(universities);
  const savedUniversitiesRef = useRef(universities);
  const universityWriteRef = useRef<Promise<void>>(Promise.resolve());
  const [commandTarget, setCommandTarget] = useState<CommandTarget>();
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [scheduleNavigation, setScheduleNavigation] = useState<{ date: string; focusTimer?: boolean }>();
  const [pomodoroCardVisible, setPomodoroCardVisible] = useState(false);
  const [admissionQuery, setAdmissionQuery] = useState<string | null>(null);
  const [selectedUnivId, setSelectedUnivId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [ledgerRequest, setLedgerRequest] = useState<LedgerRequest>();
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const closeSettings = useCallback(() => setSettingsTab(null), []);
  const backupModalOpen = settingsTab === "sync";
  const [targetAcquireModalOpen, setTargetAcquireModalOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotLoaded, setCopilotLoaded] = useState(false);
  const markCopilotLoaded = useCallback(() => {
    if (workspaceRevision === workspaceRevisionRef.current && !workspaceReplacing.current) setCopilotLoaded(true);
  }, [workspaceRevision]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("gradpath_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  const [menuOpen, setMenuOpen] = useState(false);
  useTransientEscape(() => setMenuOpen(false), menuOpen);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const resize = () => {
      setNarrow(query.matches);
      setMenuOpen(false);
    };
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);
  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => !prev);
  }, []);
  useEffect(() => {
    if (commandTarget && commandTarget.tab !== activeTab) setCommandTarget(undefined);
  }, [activeTab, commandTarget]);

  const previousSidebarCollapsed = useRef(sidebarCollapsed);
  useEffect(() => {
    if (previousSidebarCollapsed.current === sidebarCollapsed) return;
    previousSidebarCollapsed.current = sidebarCollapsed;
    try {
      localStorage.setItem("gradpath_sidebar_collapsed", sidebarCollapsed ? "1" : "0");
    } catch {
      // 忽略存储限制
    }
  }, [sidebarCollapsed]);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [weeklyReportOpen, setWeeklyReportOpen] = useState(false);
  const [quickCaptureEpoch, setQuickCaptureEpoch] = useState<number | null>(null);
  const quickCaptureWrite = useRef<Promise<void> | null>(null);
  const closeQuickCapture = useCallback(() => setQuickCaptureEpoch(null), []);
  const openQuickCapture = useCallback(() => {
    if (workspaceReady.current && !workspaceReplacing.current) setQuickCaptureEpoch(workspaceOperationEpoch.current);
  }, []);
  const [directorySearch, setDirectorySearch] = useState<DirectorySearchRequest | null>(null);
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
    material?: StudyMaterial;
    startPracticeBankId?: string;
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

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showToast = useCallback((msg: string) => {
    clearTimeout(toastTimerRef.current);
    setToast(redactCredentialText(msg));
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
  }, []);

  const setCurrentStudy = useCallback((next: StudyState) => {
    const from = studyRef.current.activeGoal;
    const to = next.activeGoal;
    if (from?.universityId !== to?.universityId || from?.majorId !== to?.majorId) {
      clearResourceSearchCache();
      setSearchGoalRevision((revision) => revision + 1);
      setPendingSearchQuery(null);
    }
    studyRef.current = next;
    setStudyState(next);
  }, []);

  const setCurrentUniversities = useCallback((next: University[]) => {
    universityRef.current = next;
    setUniversities(next);
  }, []);

  const persistStudy = useCallback(
    (updater: (prev: StudyState) => StudyState, message?: string) => {
      if (!workspaceReady.current || workspaceReplacing.current || workspaceRevision !== workspaceRevisionRef.current) return Promise.resolve();
      const previous = studyRef.current;
      const next = updater(previous);
      if (next !== previous) {
        setCurrentStudy(next);
        const saved = saveStudyState(next, true);
        void saved.then(() => {
          if (message && studyRef.current === next) showToast(message);
        }, (error) => {
          if (studyRef.current === next) showToast(errorMessage("学习记录保存失败", error));
        });
        return saved;
      }
      if (message) showToast(message);
      return Promise.resolve();
    },
    [setCurrentStudy, showToast, workspaceRevision],
  );

  const flushWorkspace = useCallback(async () => {
    await Promise.all([flushPendingStudyStateSave(), universityWriteRef.current]);
  }, []);

  const openProfile = useCallback(() => setActiveTab("profile"), []);
  const autoSyncBaselineRef = useRef<CloudBaseline | null>(null);
  const { loading, loadError, retryWorkspaceLoad, startupFallback, runWorkspaceReplacement } = useWorkspaceBoot({
    workspaceReady, workspaceReplacing, savedUniversitiesRef, studyRef, setCurrentStudy, setCurrentUniversities,
    openProfile, closeSettings, showToast, autoSyncBaselineRef,
  });
  const { hasRemoteSyncUpdate, setHasRemoteSyncUpdate, syncCheckFailed, setSyncCheckFailed, rollbackSnapshot, setRollbackSnapshot } =
    useCloudAutoSync({ loading, loadError, inTauri, backupModalOpen, workspaceRevision, workspaceOperationEpoch,
      workspaceReplacing, universities, universityRef, studyState, studyRef, autoSyncBaselineRef, flushWorkspace, persistStudy, showToast });
  const { appVersion, updateCheckResult, availableUpdateVersion, checkIfNeeded, appearance } =
    useAppUpdaterLifecycle({ loading, loadError, inTauri, showToast });
  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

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
      if (!workspaceReady.current || workspaceReplacing.current || settingsTab || weeklyReportOpen || quickCaptureEpoch !== null) return;
      if (isQuickCaptureShortcut(e, isEditableShortcutTarget(e.target), commandPaletteOpen || hasModalLayer())) {
        e.preventDefault();
        openQuickCapture();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (commandPaletteOpen || !hasModalLayer()) setCommandPaletteOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setCopilotOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandPaletteOpen, openQuickCapture, quickCaptureEpoch, settingsTab, weeklyReportOpen]);

  const openSettings = setSettingsTab;
  const openLedger = (request: LedgerRequest) => {
    setLedgerRequest(request);
    setActiveTab("subjects");
  };
  const openAllExamScores = () => openLedger({});
  const openExamComposer = () => {
    setPendingBankSubTabToken({ id: generateId("bt"), tab: "compose" });
    setActiveTab("bank");
  };
  const handleOpenUpdateModal = () => {
    openSettings("appearance");
    checkIfNeeded();
  };

  const persistUniversities = async (next: University[], message?: string) => {
    if (!workspaceReady.current || workspaceReplacing.current || workspaceRevision !== workspaceRevisionRef.current) {
      throw new Error("工作区尚未就绪或已更新，请重新操作");
    }
    setCurrentUniversities(next);
    const write = saveUniversities(next);
    universityWriteRef.current = write;
    try {
      await write;
      savedUniversitiesRef.current = next;
      if (message) showToast(message);
    } catch (error) {
      if (universityRef.current === next) setCurrentUniversities(savedUniversitiesRef.current);
      throw error;
    } finally {
      if (universityWriteRef.current === write) universityWriteRef.current = Promise.resolve();
    }
  };

  const reportWrite = (action: Promise<unknown>, failure = "院校数据保存失败") => {
    void action.catch((error) => showToast(errorMessage(failure, error)));
  };

  const updatePlanning = useCallback((update: PlanningUpdate) => {
    if (!workspaceReady.current || workspaceReplacing.current || workspaceRevision !== workspaceRevisionRef.current) return;
    const next = update(studyRef.current);
    void persistStudy(() => next.state, next.message);
  }, [persistStudy, workspaceRevision]);

  const handleAddFocusSession = useCallback((minutes: number, subject: SubjectCategory, binding?: FocusBlockBinding) => {
    updatePlanning((current) => {
      const result = finishFocusSession(current, minutes, subject, getTodayStr(), binding);
      const checked = result.checked.map((title, index) => (index ? "待办" : "时间块") + "「" + title + "」");
      return {
        state: result.state,
        message: `已记录 ${minutes} 分钟专注${checked.length ? `，已自动打卡${checked.join("和")}` : ""}`,
      };
    });
  }, [updatePlanning]);

  const pomodoro = usePomodoro(handleAddFocusSession);
  const ambientNoise = usePomodoroNoise(pomodoro.running);
  const widgetSnapshot = useMemo(() => ({
    title: pomodoro.binding?.title ?? "", seconds: pomodoro.secondsLeft, mode: pomodoro.presetKey,
    subject: pomodoro.focusSubject, phase: pomodoro.running ? "running" : pomodoro.isDirty ? "paused" : "ready",
    noise: ambientNoise.noiseState.playing,
  } as const), [ambientNoise.noiseState.playing, pomodoro.binding?.title, pomodoro.focusSubject,
    pomodoro.isDirty, pomodoro.presetKey, pomodoro.running, pomodoro.secondsLeft]);
  const desktopPomodoro = useDesktopPomodoro(inTauri && !loading && !loadError && !replacingWorkspace, widgetSnapshot, (action) => {
    if (!workspaceReady.current || workspaceReplacing.current || workspaceRevision !== workspaceRevisionRef.current) return;
    if (action === "toggle") pomodoro.toggleRunning();
    if (action === "reset") pomodoro.reset();
    if (action === "quick_capture" && !hasModalLayer()) openQuickCapture();
  }, showToast);

  useEffect(() => {
    const binding = pomodoro.binding;
    if (!binding) return;
    const block = studyState.dailyBlocks.find((item) => item.id === binding.blockId);
    if (!block || block.completed || (binding.subjectId && !studyState.subjects.some((subject) => subject.id === binding.subjectId))) pomodoro.clearBinding();
    else if (block.title !== binding.title) pomodoro.updateBinding({ ...binding, title: block.title });
  }, [pomodoro.binding, pomodoro.clearBinding, pomodoro.updateBinding, studyState.dailyBlocks, studyState.subjects]);

  const openScheduleDate = (date: string, focusTimer = false) => {
    setScheduleNavigation({ date, focusTimer });
    setActiveTab("schedule");
    setAdmissionQuery(null);
    setSelectedUnivId(null);
  };
  const consumeScheduleNavigation = useCallback((request: { date: string; focusTimer?: boolean }) => {
    setScheduleNavigation((current) => current === request ? undefined : current);
  }, []);

  const handleScheduleTask = (taskId: string) => {
    const now = new Date();
    const today = getTodayStr(now);
    const result = scheduleTaskInFirstSlot(studyRef.current, taskId, today, () => generateId("blk"), earliestStudyMinute(today, now));
    if (result.kind === "existing") openScheduleDate(result.block.date);
    if (result.kind === "full") showToast(`${result.date} 剩余时间不足，请调整任务日期或时长`);
    if (result.kind === "created") {
      const { block } = result;
      void persistStudy((state) => ({ ...state, dailyBlocks: [...state.dailyBlocks, block] }),
        `已排入 ${block.date} ${block.startTime}–${block.endTime}`);
    }
  };

  const handleToggleBlock = (id: string) => void persistStudy((state) => setBlockCompleted(state, id));
  const handleToggleTask = (id: string) => void persistStudy((state) => setTaskCompleted(state, id));

  const handleStartBlockFocus = (reference: Pick<DailyTimeBlock, "id" | "title">) => {
    const block = studyRef.current.dailyBlocks.find((item) => item.id === reference.id);
    if (!block || block.completed || block.subjectCategory === "休息") return;
    const category = block.subjectCategory === "通用" ? "专业课" : block.subjectCategory;
    pomodoro.startForSubject(category, blockMinutes(block), { blockId: block.id, title: block.title, subjectId: block.subjectId });
    showToast(`已开启「${block.title}」番茄专注，计时已在左侧栏同步`);
  };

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

  const isCurrentWorkspace = useCallback(
    () => !workspaceReplacing.current && workspaceRevision === workspaceRevisionRef.current,
    [workspaceRevision],
  );
  const assertCurrentWorkspace = useCallback(() => {
    if (!isCurrentWorkspace()) throw new Error("工作区正在替换或已更新，请重新操作");
  }, [isCurrentWorkspace]);
  const isCurrentCapture = () => quickCaptureEpoch === workspaceOperationEpoch.current && workspaceReady.current && isCurrentWorkspace();
  const handleQuickCapture = (card: MistakeItem) => {
    const operation = (async () => {
      const { updateMistakes } = await import("./utils/questionReview");
      if (!isCurrentCapture()) throw new Error("快记所属的工作区已更新");
      if (card.imageDataUrl) {
        const { retainImage } = await import("./utils/mediaStore");
        if (!isCurrentCapture()) throw new Error("快记所属的工作区已更新");
        card = { ...card, imageDataUrl: await retainImage(card.imageDataUrl) };
        if (!isCurrentCapture()) throw new Error("快记所属的工作区已更新");
      }
      await persistStudy((state) => updateMistakes(
        state, [card, ...state.mistakes.filter(({ id }) => id !== card.id)], card.updatedAt,
      ));
      if (isCurrentCapture()) showToast(card.cardType === "memorize" ? "已收录背诵卡" : "已收录错题卡");
    })();
    quickCaptureWrite.current = operation;
    const clear = () => { if (quickCaptureWrite.current === operation) quickCaptureWrite.current = null; };
    void operation.then(clear, clear);
    return operation;
  };
  const planGate = useRef(false);
  const [planBusy, setPlanBusy] = useState(false);
  const runPlanAction = useCallback((action: (isCurrent: () => boolean) => Promise<boolean>) => {
    if (!workspaceReady.current || !isCurrentWorkspace()) return Promise.resolve(false);
    const epoch = workspaceOperationEpoch.current;
    const isCurrent = () => isCurrentWorkspace() && epoch === workspaceOperationEpoch.current;
    return runExclusive(planGate, async () => {
      setPlanBusy(true);
      try {
        return await action(isCurrent);
      } catch (error) {
        if (isCurrent()) throw error;
        return false;
      } finally {
        setPlanBusy(false);
      }
    });
  }, [isCurrentWorkspace]);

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

  const syncGoalToPlan = async (
    isCurrent: () => boolean,
    universityId: string,
    majorId: string,
    safetyMargin?: number,
    regenerateTodayBlocks = false,
  ) => {
    const { buildSyncedPlanForGoal } = await import("./utils/planSync");
    if (!isCurrent()) return false;
    const university = universityRef.current.find((item) => item.id === universityId);
    const major = university?.majors.find((item) => item.id === majorId);
    if (!university || !major) throw new Error("目标院校或专业已变更，请重新选择");
    const currentStudyState = studyRef.current;
    const goal = currentStudyState.activeGoal;
    const previousGoalMajorCode = universityRef.current.find((item) => item.id === goal?.universityId)
      ?.majors.find((item) => item.id === goal?.majorId)?.code;
    const { nextStudyState, summaryMessage } = buildSyncedPlanForGoal({
      university, major, currentStudyState, regenerateTodayBlocks, previousGoalMajorCode,
      safetyMargin: safetyMargin ?? goal?.safetyMargin ?? 15,
    });
    await persistStudy(() => nextStudyState, summaryMessage);
    return isCurrent();
  };

  const handleMergeSeedUniversities = () => runPlanAction(async (isCurrent) => {
    const { SEED_UNIVERSITIES } = await import("./db/seed");
    if (!isCurrent()) return false;
    const current = universityRef.current;
    const missing = SEED_UNIVERSITIES.filter((seed) => !current.some((item) => item.id === seed.id || item.name === seed.name));
    if (!missing.length) {
      showToast("内置参考院校已全部收录");
      return true;
    }
    await persistUniversities([...current, ...structuredClone(missing)], `已补充 ${missing.length} 所内置参考院校`);
    return isCurrent();
  });

  const handleSyncGoalToPlan = (university: University, major: Major) =>
    runPlanAction((isCurrent) => syncGoalToPlan(isCurrent, university.id, major.id));

  const handleSyncTargetSubjects = (major: Major, university: University) => {
    const originalGoal = studyRef.current.activeGoal;
    reportWrite(runPlanAction(async (isCurrent) => {
      const [{ syncSubjectsForMajor }, { applySubjectChanges }] = await Promise.all([
        import("./utils/planSync"), import("./utils/subjectLifecycle"),
      ]);
      if (!isCurrent()) return false;
      const current = studyRef.current;
      const goal = current.activeGoal;
      if (goal?.universityId !== originalGoal?.universityId || goal?.majorId !== originalGoal?.majorId) return false;
      const liveMajor = universityRef.current.find((item) => item.id === university.id)
        ?.majors.find((item) => item.id === major.id);
      if (!liveMajor) throw new Error("目标专业已变更，请重新选择");
      const { subjects, archivedExamSubjects } = syncSubjectsForMajor(
        liveMajor, current.subjects, current.archivedExamSubjects, goal?.safetyMargin, current.examTarget.date,
      );
      await persistStudy((prev) => ({
        ...applySubjectChanges(prev, subjects, archivedExamSubjects),
        activeGoal: prev.activeGoal?.universityId === university.id && prev.activeGoal.majorId === major.id
          ? { ...prev.activeGoal, syncedSubjectSignature: computeGoalSubjectSignature(liveMajor) } : prev.activeGoal,
      }), `已同步「${university.name} · ${liveMajor.name}」的初试科目`);
      return isCurrent();
    }), "同步初试科目失败");
  };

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
      const matchedMajor = existing.majors.find(m => sameProgram(m, incomingMajor));
      const savedMajor: Major = matchedMajor
        ? options?.overwritePolicy
          ? { ...incomingMajor, id: matchedMajor.id, universityId: existing.id, stats: supplementProgram(matchedMajor, incomingMajor).stats }
          : supplementProgram(matchedMajor, incomingMajor)
        : { ...incomingMajor, universityId: existing.id };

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
    const apply = async (isCurrent: () => boolean) => {
      if (!university.majors[0]) return false;
      if (setAsPrimaryGoal) await import("./utils/planSync");
      if (!isCurrent()) return false;
      const { nextList, savedUniv, savedMajor } = upsertUniversityWithMajor(
        universityRef.current,
        university,
        { forceTargetLevel: setAsPrimaryGoal ? "target" : undefined, overwritePolicy: true },
      );
      await persistUniversities(nextList);
      if (!isCurrent()) return false;
      if (setAsPrimaryGoal) {
        if (!await syncGoalToPlan(isCurrent, savedUniv.id, savedMajor.id, safetyMargin, regenerateTodayBlocks)) return false;
        setSelectedUnivId(null);
        setActiveTab("dashboard");
      } else {
        setActiveTab("overview");
        setSelectedUnivId(savedUniv.id);
        showToast(`已将 ${savedUniv.name} · ${savedMajor.name} 加入院校库`);
      }
      return true;
    };
    if (setAsPrimaryGoal) {
      if (await runPlanAction(apply) === undefined) throw new Error("正在同步计划，请稍后重试");
    } else {
      await apply(isCurrentWorkspace);
    }
  };

  const handleBatchImportRecommendations = async (recs: SchoolRecommendation[]) => {
    const { buildUniversityFromRecommendation } = await import("./utils/schoolRecommender");
    assertCurrentWorkspace();
    let workingList = [...universityRef.current];
    for (const rec of recs) {
      const candidateUniv = buildUniversityFromRecommendation(rec);
      const res = upsertUniversityWithMajor(workingList, candidateUniv, {
        forceTargetLevel: rec.tier === "reference" ? undefined : rec.tier,
        overwritePolicy: false,
        appendToEnd: true,
      });
      workingList = res.nextList;
    }
    await persistUniversities(
      workingList,
      `已将 ${recs.length} 个推荐院校专业组批量加入院校库（待核项目不自动分档）`,
    );
  };

  const handleApplySingleRecommendation = async (
    rec: SchoolRecommendation,
    setAsPrimaryGoal: boolean,
  ) => {
    const epoch = workspaceOperationEpoch.current;
    const apply = async (isCurrent: () => boolean) => {
      const [{ buildUniversityFromRecommendation }] = await Promise.all([
        import("./utils/schoolRecommender"), setAsPrimaryGoal ? import("./utils/planSync") : undefined,
      ]);
      if (!isCurrent()) return false;
      const current = studyRef.current.recommendations.find((item) => item.id === rec.id);
      if (!current) return false;
      const candidateUniv = buildUniversityFromRecommendation(current);
      const { nextList, savedUniv, savedMajor } = upsertUniversityWithMajor(
        universityRef.current, candidateUniv,
        { forceTargetLevel: setAsPrimaryGoal ? "target" : current.tier === "reference" ? undefined : current.tier, overwritePolicy: false },
      );
      await persistUniversities(nextList);
      if (!isCurrent()) return false;
      if (setAsPrimaryGoal) {
        if (!await syncGoalToPlan(isCurrent, savedUniv.id, savedMajor.id)) return false;
        setSelectedUnivId(null);
        setActiveTab("dashboard");
      } else {
        showToast(`已将 ${savedUniv.name} · ${savedMajor.name} 加入院校库`);
      }
      return true;
    };
    if (setAsPrimaryGoal) {
      if (await runPlanAction(apply) === undefined) throw new Error("正在同步计划，请稍后重试");
    } else {
      await apply(() => isCurrentWorkspace() && epoch === workspaceOperationEpoch.current);
    }
  };

  const handleAddCatalogUniversity = async (
    entry: CatalogUniversityEntry,
    options?: {
      stayOnPage?: boolean;
    },
  ) => {
    const existing = universityRef.current.find((u) => u.name.trim() === entry.name.trim());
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
      targetLevel: "none",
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
    const nextList = [newUniv, ...universityRef.current];
    await persistUniversities(
      nextList,
      options?.stayOnPage
        ? `已将「${newUniv.name}（${entry.schoolCode}）」加入院校库`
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
    const epoch = workspaceOperationEpoch.current;
    const univId = generateId("univ");
    const majorId = generateId("maj");
    const { projectStats } = await import("./db/admissionHistory");
    if (!isCurrentWorkspace() || epoch !== workspaceOperationEpoch.current) return;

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
      targetLevel: "none",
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
        specialNotes: `院校代码：${entry.schoolCode} · ${record.project ? "招录原文见历年记录" : "招生数据待核实"}`,
      },
      majors: [
        {
          id: majorId,
          universityId: univId,
          college: record.college,
          code: record.majorCode,
          name: record.majorName,
          degreeType: record.degreeType,
          studyMode: record.project?.mode ?? "待核实",
          duration: defaultDuration,
          tuition: defaultTuition,
          examPolitics: record.examPolitics,
          examEnglish: record.examEnglish,
          examMath: record.examMath,
          examMajor: record.examMajor,
          retestSubjects: record.retestSubjects,
          referenceBooks: record.referenceBooks,
          notes: record.featureNote,
          stats: projectStats(record.project, majorId, () => generateId("stat")),
        },
      ],
      updatedAt: getTodayStr(),
    };

    const { nextList, savedUniv, savedMajor } = upsertUniversityWithMajor(
      universityRef.current,
      candidateUniv,
      { overwritePolicy: false },
    );
    await persistUniversities(
      nextList,
      `已将「${savedUniv.name} · ${savedMajor.code} ${savedMajor.name}」加入院校库`,
    );
  };

  const handleImportRecommendedMaterials = (
    params: Omit<Parameters<typeof buildStudyMaterialsFromMajor>[0], "existingMaterials">,
  ) => runPlanAction(async (isCurrent) => {
    const { buildStudyMaterialsFromMajor } = await import("./utils/planSync");
    if (!isCurrent()) return false;
    const created = buildStudyMaterialsFromMajor({ ...params, existingMaterials: studyRef.current.materials });
    if (created.length === 0) {
      showToast(`「${params.majorQuery}」推荐书单已全部收录在学习资料库中`);
      return true;
    }
    await persistStudy(
      (prev) => ({ ...prev, materials: [...created, ...prev.materials] }),
      `已导入 ${created.length} 份「${params.majorQuery}」推荐书目与资料（已自动去重）`,
    );
    return isCurrent();
  });

  const handleSaveUniversity = async (univ: University) => {
    const exists = universityRef.current.some((u) => u.id === univ.id);
    const next = exists
      ? universityRef.current.map((u) => (u.id === univ.id ? univ : u))
      : [univ, ...universityRef.current];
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
        reportWrite(persistUniversities(
          universityRef.current.filter((u) => u.id !== univ.id),
          `已移除 ${univ.name}`,
        ).then(() => persistStudy((prev) => reconcileActiveGoal(prev, universityRef.current))));
      },
    });
  };

  const handleChangeTargetLevel = async (univId: string, level: TargetLevel) => {
    const today = getTodayStr();
    const next = universityRef.current.map((u) =>
      u.id === univId ? { ...u, targetLevel: level, updatedAt: today } : u,
    );
    await persistUniversities(next, "已更新志愿梯队标记");
  };

  const handleSaveMajor = async (universityId: string, major: Major) => {
    const today = getTodayStr();
    const next = universityRef.current.map((u) => {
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
    const univ = universityRef.current.find((u) => u.id === universityId);
    const major = univ?.majors.find((m) => m.id === majorId);
    setConfirmState({
      title: `删除专业「${major ? `${major.code} ${major.name}` : "目标专业"}」`,
      description: "删除后该专业的初复试科目及历年报录比数据将被永久清除。",
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        const today = getTodayStr();
        const next = universityRef.current.map((u) =>
          u.id === universityId
            ? { ...u, majors: u.majors.filter((m) => m.id !== majorId), updatedAt: today }
            : u,
        );
        reportWrite(persistUniversities(next, "已删除专业记录")
          .then(() => persistStudy((prev) => reconcileActiveGoal(prev, universityRef.current))));
      },
    });
  };

  const handleSaveStat = async (
    universityId: string,
    majorId: string,
    stat: AdmissionStat,
  ) => {
    const today = getTodayStr();
    const next = universityRef.current.map((u) => {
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
    const next = universityRef.current.map((u) => {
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

  const updateSubjects = async (change: (state: StudyState) => SubjectItem[], message?: string) => {
    const { applySubjectChanges } = await import("./utils/subjectLifecycle");
    assertCurrentWorkspace();
    await persistStudy((prev) => applySubjectChanges(prev, change(prev)), message);
  };

  const handleRequestDeleteSubject = (subject: SubjectItem) => {
    setConfirmState({
      title: `删除科目「${subject.code} ${subject.name}」`,
      description: "该科目及其章节进度和模考成绩将归档，相关学习记录会解除科目绑定。",
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        reportWrite(updateSubjects((prev) => prev.subjects.filter((s) => s.id !== subject.id),
          `已删除科目「${subject.name}」`), "删除科目失败");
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
    const typeLabel = item.cardType === "memorize" ? "背诵卡" : "错题卡";
    setConfirmState({
      title: `删除${typeLabel}「${item.chapter}」`,
      description: "确认移除这张卡片及其备注吗？",
      confirmText: "确认删除",
      onConfirm: async () => {
        setConfirmState(null);
        const updatedAt = new Date().toISOString();
        try {
          const { updateMistakes } = await import("./utils/questionReview");
          if (!isCurrentWorkspace()) return;
          if (!studyRef.current.mistakes.includes(item)) {
            showToast("这张卡片已更新，请重新确认删除");
            return;
          }
          await persistStudy(
            (prev) => prev.mistakes.includes(item) ? updateMistakes(prev, prev.mistakes.filter((m) => m !== item), updatedAt) : prev,
            `已删除${typeLabel}`,
          );
        } catch (error) {
          if (isCurrentWorkspace()) showToast(errorMessage("删除卡片失败", error));
        }
      },
    });
  };

  const handleStartTopicPractice = async (subjectId: string, topicId: string) => {
    try {
      const [{ buildTopicPracticePack }, { updateQuestionBanks }, { PRACTICE_DRAFT_KEY, readPracticeDraft }] = await Promise.all([
        import("./utils/multiRoundPractice"), import("./utils/questionReview"), import("./utils/questionPractice"),
      ]);
      if (!workspaceReady.current || !isCurrentWorkspace()) return;
      const current = studyRef.current;
      const draft = window.localStorage.getItem(PRACTICE_DRAFT_KEY);
      if (draft && readPracticeDraft(draft, current.questionBanks)) {
        setActiveTab("bank");
        showToast("已有进行中的刷题草稿，请先继续或放弃");
        return;
      }
      const pack = buildTopicPracticePack(current, subjectId, topicId, generateId("topic"), new Date().toISOString());
      if (!pack) {
        showToast("当前章节没有可组卷的题目，请到制题中心先添加题目");
        setPendingBankSubTabToken({ id: generateId("bt"), tab: "generate" });
      } else {
        const existing = current.questionBanks.some((item) => item.id === pack.id);
        void persistStudy((previous) => updateQuestionBanks(previous, existing
          ? previous.questionBanks.map((item) => item.id === pack.id ? pack : item) : [pack, ...previous.questionBanks]));
        setPendingBankSubTabToken({ id: generateId("bt"), tab: "practice", startPracticeBankId: pack.id });
      }
      setActiveTab("bank");
    } catch (error) {
      if (isCurrentWorkspace()) showToast(errorMessage("准备章节补漏小卷失败", error));
    }
  };

  const handleRequestDeleteBank = (pack: QuestionBankPack) => {
    setConfirmState({
      title: `删除题库包「${pack.title}」`,
      description: "删除后将移除该题库内的全部题目（已加入错题本的题目不受影响）。",
      confirmText: "确认删除",
      danger: true,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const [{ updateQuestionBanks }, { clearPracticeDraftForBank }] = await Promise.all([
            import("./utils/questionReview"), import("./utils/questionPractice"),
          ]);
          if (!isCurrentWorkspace()) return;
          await persistStudy(
            (prev) => updateQuestionBanks(prev, prev.questionBanks.filter((b) => b.id !== pack.id)),
            `已删除题库「${pack.title}」`,
          );
          if (!isCurrentWorkspace()) return;
          clearPracticeDraftForBank(window.localStorage, pack.id);
        } catch (error) {
          if (isCurrentWorkspace()) showToast(errorMessage("删除题库或清除本机草稿失败", error));
        }
      },
    });
  };

  const buildMistakeItemFromQuestion = (
    q: BankQuestion,
    bankTitle: string,
    today: string,
    customNote?: string,
    bankId?: string,
  ): MistakeItem => {
    return {
      id: generateId("mis"),
      subjectCategory: q.subjectCategory,
      chapter: q.chapter || "刷题错题",
      source: `${bankTitle}（${q.sourceRef || "刷题练习"}）`,
      sourceBankId: bankId,
      sourceQuestionId: q.id,
      sourceQuestionSnapshot: { ...q, imageDataUrl: undefined },
      question: formatBankMistakeQuestion(q),
      analysis: `【标准答案】${q.answer}\n${q.analysis}`,
      note: customNote?.trim() || "由刷题/模考一键收入，建议按艾宾浩斯节奏巩固。",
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

  const collectBankMistakes = (
    questions: BankQuestion[],
    bankTitle: string,
    notesByQuestionId?: Record<string, string>,
    bankId?: string,
    message?: string,
  ): number => {
    const today = getTodayStr();
    const bank = { id: bankId ?? "", title: bankTitle };
    const existing = studyRef.current.mistakes;
    const toAdd: MistakeItem[] = [];
    for (const question of questions) {
      const originalBank = question.practiceSource && studyRef.current.questionBanks.find((item) => item.id === question.practiceSource?.bankId);
      const original = originalBank?.questions.find((item) => item.id === question.practiceSource?.questionId);
      const source = original && originalBank ? originalBank : bank;
      const item = original ?? question;
      if (!item.stem.trim()
        || existing.some((mistake) => matchesBankMistake(mistake, item, source))
        || toAdd.some((mistake) => matchesBankMistake(mistake, item, source))) continue;
      toAdd.push(buildMistakeItemFromQuestion(item, source.title, today, notesByQuestionId?.[question.id], source.id || undefined));
    }
    if (toAdd.length > 0) {
      void persistStudy((prev) => ({ ...prev, mistakes: [...toAdd, ...prev.mistakes] }), message);
    }
    return toAdd.length;
  };

  const handleAddMistakeFromQuestion = (
    q: BankQuestion,
    bankTitle: string,
    customNote?: string,
    bankId?: string,
  ) => {
    if (!collectBankMistakes(
      [q], bankTitle, customNote ? { [q.id]: customNote } : undefined, bankId,
      "已加入错题本并安排明日首次艾宾浩斯复习",
    )) showToast("该题已在错题本中，无需重复添加");
  };

  const handleRecordMockExamPaper = (record: Omit<PastPaperRecord, "id">) => {
    const { subjects, archivedExamSubjects = [], pastPapers } = studyRef.current;
    const sessionId = record.sourceSessionId;
    if (sessionId && (pastPapers.some((paper) => paper.sourceSessionId === sessionId) ||
      [...subjects, ...archivedExamSubjects].some((subject) => subject.mockExams?.some((mock) => mock.sourceSessionId === sessionId)))) {
      showToast("本次成绩已计入套卷与模考台账");
      return;
    }
    const nextRecord: PastPaperRecord = {
      id: generateId("paper"),
      ...record,
      recordType: "bank_exam",
    };
    void persistStudy(
      (prev) => ({
        ...prev,
        pastPapers: [nextRecord, ...prev.pastPapers],
      }),
      `已计入套卷与模考台账（${record.score}/${record.fullScore} 分）`,
    );
  };

  const handleSaveLedgerEntry = async (draft: LedgerDraft, key?: string) => {
    const epoch = workspaceOperationEpoch.current;
    const { saveLedgerEntry } = await import("./utils/examLedgerEditing");
    assertCurrentWorkspace();
    if (epoch !== workspaceOperationEpoch.current) throw new Error("工作区已变更");
    const identity = { key, id: generateId(draft.type === "mock" ? "mock" : "paper"), recordedAt: new Date().toISOString() };
    await persistStudy((previous) => saveLedgerEntry(previous, draft, identity), key ? "已更新套卷成绩" : "已登记套卷成绩");
  };

  const handleRequestDeleteLedgerEntry = (record: ExamScoreRecord) => {
    const epoch = workspaceOperationEpoch.current;
    setConfirmState({
      title: `删除「${record.title}」的成绩`,
      description: "确认从套卷与模考台账中删除这条成绩吗？",
      confirmText: "确认删除",
      onConfirm: () => {
        setConfirmState(null);
        reportWrite(import("./utils/examLedgerEditing").then(({ deleteLedgerEntry }) => {
          assertCurrentWorkspace();
          if (epoch !== workspaceOperationEpoch.current) throw new Error("工作区已变更");
          return persistStudy((previous) => deleteLedgerEntry(previous, record.id), "已删除套卷成绩");
        }), "删除套卷成绩失败");
      },
    });
  };

  const getPersistedWorkspace = async () => {
    const epoch = workspaceOperationEpoch.current;
    for (;;) {
      if (!workspaceReady.current || !isCurrentWorkspace() || epoch !== workspaceOperationEpoch.current) {
        throw new Error("工作区尚未就绪或已更新，请重新导出或同步");
      }
      const universities = universityRef.current;
      const studyState = studyRef.current;
      await flushWorkspace();
      if (isCurrentWorkspace() && epoch === workspaceOperationEpoch.current &&
        universities === universityRef.current && studyState === studyRef.current) {
        return { universities, studyState };
      }
    }
  };

  const getExportJsonText = async () => {
    const epoch = workspaceOperationEpoch.current;
    const [{ sanitizeWorkspaceForSync }, { makeWorkspaceMediaPortable }] = await Promise.all([
      import("./utils/cloudSync"), import("./utils/workspaceMedia"),
    ]);
    assertCurrentWorkspace();
    const { universities, studyState } = await getPersistedWorkspace();
    const payload = await makeWorkspaceMediaPortable(stripCredentials({
      ...sanitizeWorkspaceForSync(universities, studyState),
      syncConfig: { ...studyState.syncConfig, webdavUsername: "" },
    }));
    if (!isCurrentWorkspace() || epoch !== workspaceOperationEpoch.current) throw new Error("工作区已变更，请重新导出");
    return JSON.stringify(payload, null, 2);
  };

  const handleDownloadBackupFile = async () => {
    const { nativeSaveFile } = await import("./utils/nativeSaveFile");
    const result = await nativeSaveFile(`gradpath-backup-${getTodayStr()}.json`, await getExportJsonText());
    showToast(result.status === "cancelled"
      ? "已取消保存工作区备份"
      : "已导出全量工作台备份 JSON（已自动移除 API Key 与同步密码）");
  };

  const applySyncedWorkspace = async (
    workspace: WorkspaceData,
    options?: RestoreWorkspaceOptions & { targetTab?: NavTab; message?: string },
  ) => {
    let revertRollback: (() => Promise<void>) | undefined;
    return await replaceWorkspace(async () => {
      const { prepareWorkspaceRestore } = await import("./utils/workspaceReplacement");
      const current = workspaceReady.current ? studyRef.current : startupFallback.current.study ?? studyRef.current;
      return prepareWorkspaceRestore(workspace, current, universityRef.current, workspaceReady.current, options,
        (restore) => { revertRollback = restore; });
    }, options?.targetTab, options?.message, Boolean(options?.syncConfig && !options.merge),
    options?.merge ? { universities: workspace.universities, study: workspace } : undefined, async (error) => {
      try {
        await revertRollback?.();
      } catch (restoreError) {
        throw new AggregateError([error, restoreError], "工作区替换失败，且无法恢复之前的回滚快照。");
      }
    });
  };

  const handleRestoreRollback = async () => {
    const { loadRollbackSnapshot, clearRollbackSnapshot } = await import("./utils/cloudSync");
    assertCurrentWorkspace();
    const epoch = workspaceOperationEpoch.current;
    const snap = await loadRollbackSnapshot();
    if (!isCurrentWorkspace() || epoch !== workspaceOperationEpoch.current) throw new Error("工作区已变更，请重新回滚");
    if (!snap) throw new Error("找不到回滚快照");
    const replaced = await applySyncedWorkspace(snap.workspace, {
      saveRollback: false,
      portableMedia: true,
      message: "已回滚至替换前的本地数据快照",
    });
    if (replaced) {
      const cleared = await clearRollbackSnapshot(snap);
      if (cleared && epoch + 1 === workspaceOperationEpoch.current) setRollbackSnapshot(null);
    }
  };

  const handleImportBackupText = async (rawText: string): Promise<boolean> => {
    const { parseBackupImport, sanitizeWorkspaceForSync } = await import("./utils/cloudSync");
    assertCurrentWorkspace();
    const parsed = parseBackupImport(rawText);
    if (!parsed) return false;
    if (parsed.kind === "universities") {
      if (!workspaceReady.current) throw new Error("请使用包含学习记录的完整工作台备份恢复");
      const { studyState } = await getPersistedWorkspace();
      return applySyncedWorkspace(sanitizeWorkspaceForSync(parsed.universities, studyState), {
        targetTab: "overview",
        reason: "手动导入院校数据前自动留档",
        message: '成功导入 ' + parsed.universities.length + ' 所院校数据',
      });
    }
    return applySyncedWorkspace(parsed.workspace, {
      portableMedia: true,
      revision: parsed.envelope?.syncMeta.revision,
      syncedAt: parsed.envelope?.syncMeta.exportedAt,
      reason: "手动导入 JSON 恢复前自动留档",
      message: '已恢复工作台备份（含 ' + parsed.workspace.universities.length + ' 所院校）',
    });
  };

  const replaceWorkspace = async (
    load: () => Promise<WorkspaceData>,
    targetTab?: NavTab,
    message?: string,
    savePulledCredential = false,
    syncBaseline?: { universities: University[]; study: StudyState },
    onFailure?: (error: unknown) => Promise<void>,
  ) => {
    return runWorkspaceReplacement({
      load, workspaceRevision, workspaceRevisionRef, workspaceOperationEpoch, setReplacingWorkspace,
      flushWorkspace, universityRef, savePulledCredential, onFailure,
      beforeReplace: async () => {
        closeQuickCapture();
        await Promise.all([desktopPomodoro.close(), quickCaptureWrite.current?.catch(() => undefined)]);
      },
      onApplied: (workspace, clearError) => {
        const { version: _version, universities: nextUniversities, ...nextStudy } = workspace;
        pomodoro.reset();
        clearResourceSearchCache();
        clearBasicDirectoryCache();
        profileDraft.current = null;
        setWorkspaceRevision(++workspaceRevisionRef.current);
        setPendingSearchQuery(null);
        setDirectorySearch(null);
        setPendingBankDraft(null);
        setPendingBankSubTabToken(null);
        setPendingFlashcardToken(null);
        setScheduleNavigation(undefined);
        setLedgerRequest(undefined);
        setCommandTarget(undefined);
        setCommandPaletteOpen(false);
        setWeeklyReportOpen(false);
        setTargetAcquireModalOpen(false);
        setCopilotOpen(false);
        setCopilotLoaded(false);
        setUnivModalState({ open: false });
        setMajorModalState(null);
        setStatModalState(null);
        setConfirmState(null);
        setHasRemoteSyncUpdate(false);
        setSyncCheckFailed(false);
        autoSyncBaselineRef.current = syncBaseline ?? { universities: nextUniversities, study: nextStudy };
        savedUniversitiesRef.current = nextUniversities;
        setCurrentUniversities(nextUniversities);
        setCurrentStudy(nextStudy);
        setSelectedUnivId(null);
        if (targetTab || loadError) setActiveTab(targetTab ?? "dashboard");
        if (clearError) showToast(errorMessage("工作区已替换，清除本机草稿失败", clearError));
        else if (message) showToast(message);
      },
    });
  };

  const handleRequestResetSeed = () => {
    if (!workspaceReady.current || workspaceReplacing.current) return;
    setConfirmState({
      title: "清空个人数据并重新引导",
      description:
        "该操作将清空当前保存的个人画像、目标设定、考试科目、学习资料、错题与复习日程，恢复为全新的空白个人引导态（29 所参考院校库与示范题包会保留）。建议先备份后再操作。",
      confirmText: "确认清空重置",
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        void replaceWorkspace(() => createResetWorkspaceData(studyRef.current), "profile",
          "已清空个人数据，可重新填写你的备考信息")
          .then((replaced) => { if (replaced) closeSettings(); })
          .catch((error) => showToast(errorMessage("重置工作台失败", error)));
      },
    });
  };

  const handleLoadDemoData = (askConfirm: boolean) => {
    if (!workspaceReady.current || workspaceReplacing.current) return;
    const run = () => {
      void replaceWorkspace(() => createDemoWorkspaceData(studyRef.current), "dashboard",
        "已加载 408 完整示范数据")
        .then((replaced) => { if (replaced) closeSettings(); })
        .catch((error) => showToast(errorMessage("加载示范数据失败", error)));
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
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        run();
      },
    });
  };

  const aiReady = isAiReady(studyState.aiConfig);
  const guideIncomplete = !studyState.activeGoal || !studyState.subjects.length
    || countMissingOfficialMilestones(studyState.milestones) > 0
    || !studyState.materials.length || !studyState.questionBanks.length || !studyState.tasks.length;
  const settingsRoute = getDefaultSettingsTab({
    syncPending: hasRemoteSyncUpdate,
    syncError: studyState.syncConfig.mode !== "off" && syncCheckFailed,
    updateVersion: availableUpdateVersion,
    updateError: updateCheckResult?.status === "error",
    aiError: studyState.aiConfig.enabled && !aiReady,
    searchError: !isSearchConfigReady(studyState.searchConfig),
  });

  return (
    <div className="workspace flex h-dvh w-screen overflow-hidden text-slate-900">
      {(copilotOpen || copilotLoaded) && (
        <LazyOverlay key={workspaceRevision} title="AI 副驾" onClose={() => setCopilotOpen(false)} onErrorClose={() => setCopilotLoaded(false)}>
          <AiCopilotDrawer
            key={workspaceRevision}
            workspaceRevision={workspaceRevision}
            activeTab={activeTab}
            onLoaded={markCopilotLoaded}
            canWriteWorkspace={isCurrentWorkspace}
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
                openExamComposer();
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
              const tab = settingsTabForAction(action.modal);
              if (tab) openSettings(tab);
              else if (action.modal === "target") setTargetAcquireModalOpen(true);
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
        </LazyOverlay>
      )}

      <div className="contents" inert={loading || loadError !== null || replacingWorkspace}>
      {narrow && menuOpen && (
        <button aria-label="关闭导航" className="fixed inset-0 z-40 bg-slate-950/30 backdrop-blur-sm"
          onClick={() => setMenuOpen(false)} />
      )}
      {(!narrow || menuOpen) && <Sidebar
        collapsed={!narrow && sidebarCollapsed}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setMenuOpen(false);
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
        isTauri={inTauri}
        appVersion={appVersion}
      />}
      </div>

      <div inert={narrow && menuOpen} className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="relative z-30 shrink-0" inert={loading || loadError !== null || replacingWorkspace}>
        <TopBar
          activeTab={activeTab}
          sidebarCollapsed={narrow ? !menuOpen : sidebarCollapsed}
          onToggleSidebar={narrow ? () => setMenuOpen(true) : handleToggleSidebar}
          examTarget={studyState.examTarget}
          onChangeExamTarget={(examTarget: ExamTarget) =>
            void persistStudy(
              (prev) => ({
                ...prev,
                examTarget,
                examMilestoneDate: examTarget.date,
                milestones: syncExamMilestones(examTarget, prev.milestones),
              }),
              `目标初试已更新为「${examTarget.label}」`,
            )
          }
          activeGoalSummary={activeGoalSummary}
          aiEnabled={aiReady}
          guideIncomplete={guideIncomplete}
          settingsNotice={settingsRoute.notice}
          onOpenSettings={() => openSettings(settingsRoute.tab)}
          copilotOpen={copilotOpen}
          onToggleCopilot={() => setCopilotOpen((v) => !v)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenQuickCapture={openQuickCapture}
          onOpenBeginnerGuide={() => openSettings("guide")}
          onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
          onOpenGoalUniversity={(id) => {
            setActiveTab("overview");
            setSelectedUnivId(id);
          }}
          onNavigateProfile={() => {
            setActiveTab("profile");
            setSelectedUnivId(null);
          }}
        />
        {pomodoro.isDirty && (activeTab !== "schedule" || !pomodoroCardVisible) &&
          <MiniPomodoroBar pomodoro={pomodoro} ambientNoise={ambientNoise}
            desktopOpen={desktopPomodoro.isOpen} onToggleDesktop={inTauri ? desktopPomodoro.toggle : undefined}
            onOpenSchedule={() => openScheduleDate(getTodayStr(), true)} />}
        </div>

        <main key={workspaceRevision} aria-busy={loading || replacingWorkspace} className="flex-1 overflow-y-auto pb-10">
        {!loading && !loadError && universitySubTabForRoute(activeTab) && (
          <nav aria-label="院校与择校" className="mx-auto flex max-w-7xl gap-2 px-6 pt-4 lg:px-8">
            {([{ route: "overview", label: "我的志愿池" }, { route: "directory", label: "全国院校与专业库" }] as const).map(({ route, label }) => (
              <button key={route} type="button" aria-current={activeTab === route ? "page" : undefined}
                onClick={() => { setSelectedUnivId(null); setActiveTab(route); }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 aria-[current=page]:border-indigo-200 aria-[current=page]:bg-indigo-50 aria-[current=page]:text-indigo-700">
                {label}
              </button>
            ))}
          </nav>
        )}
        <ErrorBoundary
          key={`${activeTab}:${selectedUnivId ?? ""}`}
          onReturnToOverview={() => {
            setSelectedUnivId(null);
            setActiveTab("overview");
          }}
        >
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
        ) : loadError ? (
          <section role="alert" className="mx-auto mt-12 max-w-lg rounded-2xl border border-rose-200 bg-white p-6">
            <h1 className="font-bold text-rose-700">无法打开本地工作台</h1>
            <p className="mt-2 break-words text-sm text-slate-700">{loadError}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" disabled={replacingWorkspace || backupModalOpen} onClick={retryWorkspaceLoad}
                className="rounded-lg bg-indigo-600 px-3 py-2 text-sm text-white disabled:opacity-50">
                重试加载
              </button>
              <button type="button" disabled={replacingWorkspace} onClick={() => openSettings("sync")}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-50">
                从备份恢复
              </button>
            </div>
          </section>
        ) : activeTab === "dashboard" ? (
          <DashboardView
            archivedSubjects={studyState.archivedExamSubjects}
            onOpenWeeklyReport={() => setWeeklyReportOpen(true)}
            examScores={examScores}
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
            profileTargetQuery={studyState.userProfile.targetMajorQuery}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              if (tab !== "overview") setSelectedUnivId(null);
            }}
            onOpenBeginnerGuide={() => openSettings("guide")}
            onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
            onOpenGoalUniversity={(id) => {
              setActiveTab("overview");
              setSelectedUnivId(id);
            }}
            planBusy={planBusy || replacingWorkspace}
            onSyncGoalPlan={(u, m) =>
              reportWrite(handleSyncGoalToPlan(u, m), "同步主目标计划失败")
            }
            onToggleDailyBlock={handleToggleBlock}
            onToggleTask={handleToggleTask}
            onScheduleTask={handleScheduleTask}
            onOpenScheduleDate={openScheduleDate}
            onQuickStartDueFlashcards={() => {
              setPendingFlashcardToken(generateId("fc"));
              setActiveTab("mistakes");
            }}
            onQuickOpenMockExam={() => setActiveTab("bank")}
            onOpenExamLedger={openAllExamScores}
            onStartBlockFocus={handleStartBlockFocus}
          />
        ) : activeTab === "profile" ? (
          <ProfileView
            draftCache={profileDraft}
            onShowAdmissions={setAdmissionQuery}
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
            onOpenAiConfig={() => openSettings("ai")}
            onSkipOnboarding={() => setActiveTab("dashboard")}
            onLoadDemoData={() => handleLoadDemoData(false)}
            replacingWorkspace={replacingWorkspace}
            planBusy={planBusy}
            canUseWorkspace={isCurrentWorkspace}
            onNotify={showToast}
          />
        ) : activeTab === "overview" ? (
          selectedUniversity ? (
            <UniversityDetail
            onShowAdmissions={setAdmissionQuery}
              key={selectedUniversity.id}
              onNotify={showToast}
              university={selectedUniversity}
              activeGoal={studyState.activeGoal}
              planBusy={planBusy || replacingWorkspace}
              onSetPrimaryGoal={(u, m) =>
                reportWrite(handleSyncGoalToPlan(u, m), "同步主目标计划失败")
              }
              onBack={() => setSelectedUnivId(null)}
              onChangeTargetLevel={(level) =>
                reportWrite(handleChangeTargetLevel(selectedUniversity.id, level))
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
                reportWrite(handleDeleteStat(selectedUniversity.id, majorId, statId))
              }
            />
          ) : (
            <UniversityOverview
            onShowAdmissions={setAdmissionQuery}
              universities={universities}
              activeGoalUniversityId={studyState.activeGoal?.universityId ?? null}
              onSelectUniversity={(id) => setSelectedUnivId(id)}
              onAddUniversity={() => setUnivModalState({ open: true })}
              onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
              planBusy={planBusy || replacingWorkspace}
              onMergeSeedUniversities={() => reportWrite(handleMergeSeedUniversities())}
              onOpenDirectory={() => setActiveTab("directory")}
              onLoadDemo={() => handleLoadDemoData(true)}
            />
          )
        ) : activeTab === "directory" ? (
          <BasicDirectoryView
            onShowAdmissions={setAdmissionQuery}
            universities={universities}
            searchRequest={directorySearch}
            onSearchRequestApplied={() => setDirectorySearch(null)}
            onSelectLocalUniversity={(id) => {
              setActiveTab("overview");
              setSelectedUnivId(id);
            }}
            onAddCatalogUniversity={(entry) =>
              reportWrite(handleAddCatalogUniversity(entry, {
                stayOnPage: true,
              }))
            }
            onAddSchoolMajorToLocal={(entry, record) =>
              reportWrite(handleAddSchoolMajorToLocal(entry, record))
            }
            planBusy={planBusy || replacingWorkspace}
            onImportRecommendedMaterials={(params) => reportWrite(handleImportRecommendedMaterials(params), "导入推荐学习资料失败")}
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
            commandTarget={commandTarget?.tab === "subjects" ? commandTarget : undefined}
            practiceData={studyState}
            onStartTopicPractice={(subjectId, topicId) => void handleStartTopicPractice(subjectId, topicId)}
            examScores={examScores}
            archivedSubjects={studyState.archivedExamSubjects}
            ledgerRequest={ledgerRequest}
            onOpenLedger={openLedger}
            onLedgerOpened={() => setLedgerRequest(undefined)}
            subjects={studyState.subjects}
            universities={universities}
            activeGoal={studyState.activeGoal}
            planBusy={planBusy || replacingWorkspace}
            onSyncTargetSubjects={handleSyncTargetSubjects}
            onChangeSubjects={(subjects: SubjectItem[], msg?: string) =>
              reportWrite(updateSubjects(() => subjects, msg), "保存初试科目失败")
            }
            onRequestDeleteSubject={handleRequestDeleteSubject}
            onSaveLedgerEntry={handleSaveLedgerEntry}
            onDeleteLedgerEntry={handleRequestDeleteLedgerEntry}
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
            commandTarget={commandTarget?.tab === "materials" ? commandTarget : undefined}
            materials={studyState.materials}
            onChangeMaterials={(materials: StudyMaterial[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, materials }), msg)
            }
            onRequestDeleteMaterial={handleRequestDeleteMaterial}
            onOpenResourceSearch={() => setActiveTab("search")}
            onOpenComposer={(material) => {
              const source = classifyMaterialLocation(material?.location ?? "");
              const localPdfPath = source.kind === "path" && !source.value.startsWith("~") && /\.pdf$/i.test(source.value) ? source.value : undefined;
              setPendingBankSubTabToken({ id: generateId("bt"), tab: "compose", material, localPdfPath });
              setActiveTab("bank");
              if (material && !localPdfPath) showToast("请选择题库或上传本地真题 PDF 组卷");
            }}
            onOpenPdfMaterial={(material) => {
              setPendingBankSubTabToken({ id: generateId("bt"), tab: "generate", material });
              setActiveTab("bank");
            }}
            activeGoalLabel={
              activeGoalPair
                ? `${activeGoalPair.univ.shortName} · ${activeGoalPair.major.name}`
                : undefined
            }
            recommendedMaterialTarget={activeGoalPair
              ? getGoalMaterialParameters(activeGoalPair.univ.name, activeGoalPair.major)
              : studyState.userProfile.targetMajorQuery
                ? { majorQuery: studyState.userProfile.targetMajorQuery }
                : undefined}
            planBusy={planBusy || replacingWorkspace}
            onImportRecommendedMaterials={handleImportRecommendedMaterials}
            onNotify={showToast}
          />
        ) : activeTab === "search" ? (
          <ResourceSearchView
            key={searchGoalRevision}
            goalRevision={searchGoalRevision}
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
            onOpenSearchConfig={() => openSettings("search")}
            onOpenAiConfig={() => openSettings("ai")}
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
            commandTarget={commandTarget?.tab === "bank" ? commandTarget : undefined}
            shortcutsBlocked={Boolean(copilotOpen || commandPaletteOpen || weeklyReportOpen || targetAcquireModalOpen || confirmState || settingsTab)}
            subjects={studyState.subjects}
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
            onUpdateStudy={(update, msg) => void persistStudy(update, msg)}
            onChangeRemoteSources={(update, msg) =>
              void persistStudy((prev) => ({ ...prev, remoteBankSources: typeof update === "function" ? update(prev.remoteBankSources) : update }), msg)
            }
            onRequestDeleteBank={handleRequestDeleteBank}
            onAddMistakeFromQuestion={handleAddMistakeFromQuestion}
            onBatchAddMistakes={collectBankMistakes}
            onRecordMockExamPaper={handleRecordMockExamPaper}
            onOpenAiConfig={() => openSettings("ai")}
            onNotify={showToast}
          />
        ) : activeTab === "mistakes" ? (
          <MistakesView
            commandTarget={commandTarget?.tab === "mistakes" ? commandTarget : undefined}
            onOpenExamLedger={openAllExamScores}
            aiConfig={studyState.aiConfig}
            shortcutsBlocked={Boolean(copilotOpen || commandPaletteOpen || weeklyReportOpen || targetAcquireModalOpen || confirmState || settingsTab)}
            questionBanks={studyState.questionBanks}
            mistakes={studyState.mistakes}
            autoStartFlashcardToken={pendingFlashcardToken}
            onConsumeFlashcardToken={() => setPendingFlashcardToken(null)}
            onUpdateStudy={(update, msg) => void persistStudy(update, msg)}
            onRateFlashcard={(apply, message) => {
              if (!workspaceReady.current || !isCurrentWorkspace()) return;
              const result = apply(studyRef.current);
              if (!result) return;
              void persistStudy(() => result.state, message);
              return result.undo;
            }}
            onUndoFlashcard={(undo) => {
              if (!workspaceReady.current || !isCurrentWorkspace()) return false;
              const current = studyRef.current;
              const next = undo(current);
              if (next === current) {
                showToast("该错题已另行更新，无法撤回本次评分");
                return false;
              }
              void persistStudy(() => next, "已撤回翻卡评分");
              return true;
            }}
            onRequestDeleteMistake={handleRequestDeleteMistake}
            onPushDueMistakesToSchedule={(dueCount, summary) => {
              const today = getTodayStr();
              const title = `翻卡复盘：今日到期 ${dueCount} 张`;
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
            milestoneIds={new Set(studyState.milestones.map(({ id }) => id))}
            examDate={studyState.examTarget.date}
            examScores={examScores}
            subjects={studyState.subjects}
            retestPrep={studyState.retestPrep}
            activeGoal={studyState.activeGoal}
            universities={universities}
            userProfile={studyState.userProfile}
            aiConfig={studyState.aiConfig}
            onChangeRetestPrep={(update) => void persistStudy((prev) => {
              const retestPrep = update(prev.retestPrep);
              return retestPrep === prev.retestPrep ? prev : { ...prev, retestPrep };
            })}
            onAddCatalogUniversity={(entry) =>
              reportWrite(handleAddCatalogUniversity(entry, {
                stayOnPage: true,
              }))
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
            onUpdateChecklist={(update) => {
              void persistStudy((current) => {
                const checklist = update(current.retestPrep.checklist);
                return checklist === current.retestPrep.checklist ? current :
                  { ...current, retestPrep: { ...current.retestPrep, checklist } };
              });
            }}
            onPushRetestChecklistToSchedule={(ids) => {
              const today = getTodayStr();
              const updatedAt = new Date().toISOString();
              const selected = new Set(ids);
              void import("./utils/retestChecklist").then(({ scheduleRetestChecklist }) =>
                persistStudy((current) => scheduleRetestChecklist(current, selected, today, updatedAt), "已排入复试里程碑"),
              ).catch((error) => showToast(errorMessage("复试清单排程失败", error)));
            }}
            onNotify={showToast}
          />
        ) : (
          <ScheduleView
            tasks={studyState.tasks}
            dailyBlocks={studyState.dailyBlocks}
            aiConfig={studyState.aiConfig}
            activeGoalInfo={activeGoalInfo}
            milestones={studyState.milestones}
            focusStats={studyState.focusStats}
            pomodoro={pomodoro}
            ambientNoise={ambientNoise}
            desktopOpen={desktopPomodoro.isOpen}
            onToggleDesktop={inTauri ? desktopPomodoro.toggle : undefined}
            planningData={studyState}
            scheduleNavigation={scheduleNavigation}
            onConsumeScheduleNavigation={consumeScheduleNavigation}
            onPomodoroCardVisible={setPomodoroCardVisible}
            onUpdatePlanning={updatePlanning}
            onToggleBlock={handleToggleBlock}
            onToggleTask={handleToggleTask}
            onScheduleTask={handleScheduleTask}
            onOpenScheduleDate={openScheduleDate}
            onChangeMilestones={(milestones: ExamMilestone[], msg?: string, editedId?: string) =>
              void persistStudy((prev) => applyMilestoneEdit(prev, milestones, editedId), msg)
            }
            onOpenAiConfig={() => openSettings("ai")}
            onStartBlockFocus={handleStartBlockFocus}
          />
        )}
        </Suspense>
        </ErrorBoundary>
      </main>
      </div>

      {admissionQuery !== null && (
        <LazyOverlay title="高校招录数据" onClose={() => setAdmissionQuery(null)}>
          <AdmissionExplorer query={admissionQuery} universities={universities}
            onClose={() => setAdmissionQuery(null)} onAdd={handleAddSchoolMajorToLocal} />
        </LazyOverlay>
      )}

      {univModalState.open && (
        <LazyOverlay title="院校编辑" onClose={() => setUnivModalState({ open: false })}>
          <UniversityModal
            initial={univModalState.editing}
            onClose={() => setUnivModalState({ open: false })}
            onSave={(university) => reportWrite(handleSaveUniversity(university))}
          />
        </LazyOverlay>
      )}

      {majorModalState?.open && (
        <LazyOverlay title="专业编辑" onClose={() => setMajorModalState(null)}>
          <MajorModal
            universityId={majorModalState.universityId}
            initial={majorModalState.editing}
            onClose={() => setMajorModalState(null)}
            onSave={(major) => reportWrite(handleSaveMajor(majorModalState.universityId, major))}
          />
        </LazyOverlay>
      )}

      {statModalState?.open && (
        <LazyOverlay title="录取统计编辑" onClose={() => setStatModalState(null)}>
          <StatModal
            majorId={statModalState.majorId}
            initial={statModalState.editing}
            existingStats={universities.find(u => u.id === statModalState.universityId)?.majors
              .find(m => m.id === statModalState.majorId)?.stats ?? []}
            onClose={() => setStatModalState(null)}
            onSave={(stat) =>
              reportWrite(handleSaveStat(statModalState.universityId, statModalState.majorId, stat))
            }
          />
        </LazyOverlay>
      )}

      {targetAcquireModalOpen && (
        <LazyOverlay title="目标院校专业" onClose={() => setTargetAcquireModalOpen(false)}>
          <TargetAcquireModal
            aiConfig={studyState.aiConfig}
            onOpenAiConfig={() => openSettings("ai")}
            onApply={handleApplyAcquiredTarget}
            onClose={() => setTargetAcquireModalOpen(false)}
          />
        </LazyOverlay>
      )}

      {commandPaletteOpen && (
        <LazyOverlay title="命令面板" onClose={() => setCommandPaletteOpen(false)}>
          <CommandPaletteModal
            examScores={examScores}
            onOpenLedger={openLedger}
            onOpenScheduleDate={openScheduleDate}
            onLocate={(destination) => {
              setCommandTarget({ ...destination, done: () => setCommandTarget(undefined) });
              setActiveTab(destination.tab);
              setSelectedUnivId(null);
            }}
            universities={universities}
            onSearchDirectory={(request) => {
              setDirectorySearch(request);
              setSelectedUnivId(null);
              setActiveTab("directory");
            }}
            studyState={studyState}
            onSelectUniversity={(id) => {
              setActiveTab("overview");
              setSelectedUnivId(id);
            }}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              setSelectedUnivId(null);
            }}
            onOpenBeginnerGuide={() => openSettings("guide")}
            onOpenCopilot={() => setCopilotOpen(true)}
            onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
            onOpenAiConfig={() => openSettings("ai")}
            onOpenSearchConfig={() => openSettings("search")}
            onOpenBackupModal={() => openSettings("sync")}
            onOpenAppearance={() => openSettings("appearance")}
            onOpenUpdateModal={handleOpenUpdateModal}
            onOpenExamComposer={openExamComposer}
            onOpenWeeklyReport={() => setWeeklyReportOpen(true)}
            onOpenQuickCapture={openQuickCapture}
            onClose={() => setCommandPaletteOpen(false)}
          />
        </LazyOverlay>
      )}

      {weeklyReportOpen && <LazyOverlay title="备考周报" onClose={() => setWeeklyReportOpen(false)}>
        <WeeklyReportModal key={workspaceRevision} state={studyState} examScores={examScores} universities={universities}
          onClose={() => setWeeklyReportOpen(false)} />
      </LazyOverlay>}

      {quickCaptureEpoch !== null && <LazyOverlay title="快速记录" onClose={closeQuickCapture} captureEscape>
        <QuickCaptureModal key={workspaceRevision} defaultSubject={captureSubject(studyState.subjects,
          pomodoro.isDirty ? { category: pomodoro.focusSubject, subjectId: pomodoro.binding?.subjectId } : undefined)}
          isCurrent={isCurrentCapture} onAddMistake={handleQuickCapture} onClose={closeQuickCapture} />
      </LazyOverlay>}

      {settingsTab && (
        <LazyOverlay title="设置中心" onClose={closeSettings} captureEscape={!confirmState}>
          <SettingsCenterModal
            tab={settingsTab}
            onSelect={openSettings}
            onClose={closeSettings}
            blocked={Boolean(confirmState) || replacingWorkspace}
            confirmationOpen={Boolean(confirmState)}
            recoveryOnly={loadError !== null}
            themeMode={studyState.themeMode}
            onChangeTheme={(themeMode) => void persistStudy((prev) => ({ ...prev, themeMode }))}
            ai={{
              initial: studyState.aiConfig,
              onSave: async (aiConfig) => {
                  assertCurrentWorkspace();
                  await saveCredentialSetting("ai", aiConfig.apiKey);
                  assertCurrentWorkspace();
                  const saved = persistStudy((prev) => ({ ...prev, aiConfig }),
                    aiConfig.enabled ? `已保存 AI 服务配置（${aiConfig.providerLabel}）` : "已切换为离线智能引擎");
                  await Promise.all([saved, flushPendingStudyStateSave()]);
                  closeSettings();
                },
            }}
            search={{
              initial: studyState.searchConfig,
              onSave: async (searchConfig) => {
                  assertCurrentWorkspace();
                  await saveCredentialSetting("search", searchConfig.apiKey);
                  assertCurrentWorkspace();
                  const saved = persistStudy((prev) => ({ ...prev, searchConfig }),
                    `已切换搜索引擎为「${searchConfig.providerLabel}」`);
                  await Promise.all([saved, flushPendingStudyStateSave()]);
                  closeSettings();
                },
            }}
            sync={{
              isTauri: inTauri,
              syncConfig: studyState.syncConfig,
              getPersistedWorkspace: getPersistedWorkspace,
              hasRemoteUpdate: hasRemoteSyncUpdate,
              rollbackSnapshot: rollbackSnapshot,
              getExportJsonText: getExportJsonText,
              onSaveSyncConfig: async (syncConfig: SyncConfig, message?: string) => {
                  if (!workspaceReady.current) throw new Error("工作区尚未就绪");
                  assertCurrentWorkspace();
                  const epoch = workspaceOperationEpoch.current;
                  await saveCredentialSetting("webdav", syncConfig.webdavPassword);
                  assertCurrentWorkspace();
                  if (epoch !== workspaceOperationEpoch.current) throw new Error("工作区已变更");
                  setSyncCheckFailed(false);
                  const saved = persistStudy((prev) => ({ ...prev, syncConfig }));
                  await Promise.all([saved, flushPendingStudyStateSave()]);
                  if (message) showToast(message);
                },
              onApplyPulledWorkspace: (workspace, syncConfig, message, merge) =>
                  applySyncedWorkspace(workspace, {
                    syncConfig,
                    merge,
                    reason: merge ? "合并双端变更前本地自动留档" : "拉取云端备份前本地自动留档",
                    message,
                  }),
              onRestoreRollback: handleRestoreRollback,
              onClearRemoteUpdateFlag: () => setHasRemoteSyncUpdate(false),
              onDownloadFile: handleDownloadBackupFile,
              onImportText: handleImportBackupText,
              onRequestLoadDemo: () => handleLoadDemoData(true),
              onRequestReset: handleRequestResetSeed,
              confirmationOpen: Boolean(confirmState),
              replacingWorkspace: replacingWorkspace,
              recoveryOnly: loadError !== null,
            }}
            appearance={{ ...appearance, onNotify: showToast }}
            guide={{
              examTarget: studyState.examTarget,
              existingMilestones: studyState.milestones,
              hasGoal: Boolean(studyState.activeGoal),
              subjectCount: studyState.subjects.length,
              materialCount: studyState.materials.length,
              bankCount: studyState.questionBanks.length,
              taskCount: studyState.tasks.length,
              onImportMilestones: (items) => {
                  const current = studyRef.current;
                  const keys = new Set(current.milestones.map(officialMilestoneKey));
                  const added = items.filter((item) => !keys.has(officialMilestoneKey(item))).length;
                  void persistStudy((prev) => ({
                    ...prev, milestones: syncExamMilestones(prev.examTarget, prev.milestones),
                  }), added ? `已导入 ${added} 个考研官方节点` : "已同步官方关键节点");
                  return added;
                },
              onNavigateTab: (tab) => {
                  setActiveTab(tab);
                  if (tab !== "overview") setSelectedUnivId(null);
                },
              onOpenTargetAcquire: () => setTargetAcquireModalOpen(true),
            }}
          />
        </LazyOverlay>
      )}

      {confirmState && (
        <LazyOverlay title="确认操作" captureEscape onClose={() => {
          if (!workspaceReplacing.current) setConfirmState(null);
        }}>
          <ConfirmModal
            blocked={replacingWorkspace}
            title={confirmState.title}
            description={confirmState.description}
            confirmText={confirmState.confirmText}
            danger={confirmState.danger}
            onCancel={() => setConfirmState(null)}
            onConfirm={confirmState.onConfirm}
          />
        </LazyOverlay>
      )}

      {toast && (
        <div className="fixed right-6 bottom-6 z-[60] rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;

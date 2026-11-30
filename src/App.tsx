import { useCallback, useEffect, useMemo, useState } from "react";
import { AiConfigModal } from "./components/AiConfigModal";
import { BackupModal } from "./components/BackupModal";
import { CommandPaletteModal } from "./components/CommandPaletteModal";
import { ConfirmModal } from "./components/ConfirmModal";
import { DashboardView } from "./components/DashboardView";
import { MajorModal } from "./components/MajorModal";
import { MaterialsView } from "./components/MaterialsView";
import { MistakesView } from "./components/MistakesView";
import { ProfileView } from "./components/ProfileView";
import { QuestionBankView } from "./components/QuestionBankView";
import { ScheduleView } from "./components/ScheduleView";
import { Sidebar, type ActiveGoalSummary, type NavTab } from "./components/Sidebar";
import { StatModal } from "./components/StatModal";
import { SubjectsView } from "./components/SubjectsView";
import {
  TargetAcquireModal,
  type TargetApplyOptions,
} from "./components/TargetAcquireModal";
import { UniversityDetail } from "./components/UniversityDetail";
import { UniversityModal } from "./components/UniversityModal";
import { UniversityOverview } from "./components/UniversityOverview";
import { SEED_UNIVERSITIES } from "./db/seed";
import {
  generateId,
  isTauriRuntime,
  loadStudyState,
  loadUniversities,
  resetAllWorkspaceData,
  saveStudyState,
  saveUniversities,
} from "./db/storage";
import { addDaysStr, createSeedStudyState, getTodayStr } from "./db/studySeed";
import { usePomodoro } from "./hooks/usePomodoro";
import type { BankQuestion, QuestionBankPack } from "./types/questionBank";
import type {
  AiConfig,
  DailyTimeBlock,
  ExamMilestone,
  ExamTarget,
  MistakeItem,
  PastPaperRecord,
  ScheduleTask,
  SchoolRecommendation,
  StudyMaterial,
  StudyState,
  SubjectCategory,
  SubjectItem,
  ThemeMode,
  UserProfile,
  WorkspaceData,
} from "./types/study";
import type { AdmissionStat, Major, TargetLevel, University } from "./types/university";
import { isAiReady } from "./utils/aiClient";
import { buildSyncedPlanForGoal } from "./utils/planSync";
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
  const [studyState, setStudyState] = useState<StudyState>(() => createSeedStudyState());
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [selectedUnivId, setSelectedUnivId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [targetAcquireModalOpen, setTargetAcquireModalOpen] = useState(false);
  const [aiConfigModalOpen, setAiConfigModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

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
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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
    if (studyState.activeGoal) {
      const u = universities.find((item) => item.id === studyState.activeGoal?.universityId);
      const m = u?.majors.find((item) => item.id === studyState.activeGoal?.majorId);
      if (u && m) return { univ: u, major: m };
    }
    const fallbackU = universities.find((u) => u.targetLevel === "target") ?? universities[0];
    const fallbackM = fallbackU?.majors[0];
    return fallbackU && fallbackM ? { univ: fallbackU, major: fallbackM } : null;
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

  const handleAddMistakeFromQuestion = (q: BankQuestion, bankTitle: string) => {
    const stem = q.stem.trim();
    if (studyState.mistakes.some((m) => m.question.trim().includes(stem))) {
      showToast("该题已在错题本中，无需重复添加");
      return;
    }
    const today = getTodayStr();
    const optionsBlock =
      q.options && q.options.length > 0 ? `\n${q.options.join("\n")}` : "";
    const questionPrefix =
      q.imageDataUrl && q.preferImageDisplay ? "[见下方原题高清截图] " : "";
    const newMistake: MistakeItem = {
      id: generateId("mis"),
      subjectCategory: q.subjectCategory,
      chapter: q.chapter || "刷题错题",
      source: `${bankTitle}（${q.sourceRef || "刷题练习"}）`,
      question: `${questionPrefix}${stem}${optionsBlock}`,
      analysis: `【标准答案】${q.answer}\n${q.analysis}`,
      note: "由刷题题库一键收入，建议按艾宾浩斯节奏巩固。",
      reasonTags: ["思路盲区"],
      imageDataUrl: q.imageDataUrl,
      mastery: "unmastered",
      reviewStage: 0,
      reviewCount: 0,
      nextReviewDate: addDaysStr(1),
      createdAt: today,
      updatedAt: today,
    };
    void persistStudy(
      (prev) => ({
        ...prev,
        mistakes: [newMistake, ...prev.mistakes],
      }),
      "已加入错题本并安排明日首次艾宾浩斯复习",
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
    showToast("已导出全量工作台备份 JSON（已自动移除 API Key）");
  };

  const handleImportBackupText = async (rawText: string): Promise<boolean> => {
    try {
      const parsed = JSON.parse(rawText) as Partial<WorkspaceData> | University[];
      if (Array.isArray(parsed)) {
        await persistUniversities(parsed, `成功导入 ${parsed.length} 所院校数据`);
        setSelectedUnivId(null);
        setActiveTab("overview");
        return true;
      }
      if (parsed && Array.isArray(parsed.universities)) {
        await persistUniversities(parsed.universities);
        const nextAiConfig: AiConfig = parsed.aiConfig
          ? {
              ...studyState.aiConfig,
              ...parsed.aiConfig,
              apiKey: parsed.aiConfig.apiKey || studyState.aiConfig.apiKey,
            }
          : studyState.aiConfig;
        const nextStudy: StudyState = {
          subjects: Array.isArray(parsed.subjects) ? parsed.subjects : studyState.subjects,
          materials: Array.isArray(parsed.materials) ? parsed.materials : studyState.materials,
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : studyState.tasks,
          milestones: Array.isArray(parsed.milestones)
            ? parsed.milestones
            : studyState.milestones,
          focusStats: parsed.focusStats ?? studyState.focusStats,
          examTarget: parsed.examTarget ?? studyState.examTarget,
          dailyBlocks: Array.isArray(parsed.dailyBlocks)
            ? parsed.dailyBlocks
            : studyState.dailyBlocks,
          focusHistory:
            parsed.focusHistory && typeof parsed.focusHistory === "object"
              ? parsed.focusHistory
              : studyState.focusHistory,
          aiConfig: nextAiConfig,
          activeGoal:
            parsed.activeGoal !== undefined ? parsed.activeGoal : studyState.activeGoal,
          mistakes: Array.isArray(parsed.mistakes)
            ? parsed.mistakes
            : studyState.mistakes,
          pastPapers: Array.isArray(parsed.pastPapers)
            ? parsed.pastPapers
            : studyState.pastPapers,
          themeMode:
            parsed.themeMode === "dark" ||
            parsed.themeMode === "light" ||
            parsed.themeMode === "system"
              ? parsed.themeMode
              : studyState.themeMode,
          userProfile:
            parsed.userProfile && typeof parsed.userProfile === "object"
              ? { ...studyState.userProfile, ...parsed.userProfile }
              : studyState.userProfile,
          recommendations: Array.isArray(parsed.recommendations)
            ? parsed.recommendations
            : studyState.recommendations,
          recommendationsUpdatedAt:
            typeof parsed.recommendationsUpdatedAt === "string"
              ? parsed.recommendationsUpdatedAt
              : studyState.recommendationsUpdatedAt,
          questionBanks: Array.isArray(parsed.questionBanks)
            ? parsed.questionBanks
            : studyState.questionBanks,
          questionAttempts:
            parsed.questionAttempts && typeof parsed.questionAttempts === "object"
              ? parsed.questionAttempts
              : studyState.questionAttempts,
          remoteBankSources: Array.isArray(parsed.remoteBankSources)
            ? parsed.remoteBankSources
            : studyState.remoteBankSources,
        };
        setStudyState(nextStudy);
        await saveStudyState(nextStudy);
        setSelectedUnivId(null);
        showToast(`已恢复工作台备份（含 ${parsed.universities.length} 所院校）`);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const handleRequestResetSeed = () => {
    setConfirmState({
      title: "恢复全部默认示范数据",
      description:
        "该操作将覆盖您当前保存的所有院校、政策、考试科目、学习资料和复习日程，恢复为初始示范样例。建议先备份后再操作。",
      confirmText: "确认恢复",
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        void resetAllWorkspaceData().then((fresh) => {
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
          });
          setSelectedUnivId(null);
          showToast("已恢复全部默认示范数据");
        });
      },
    });
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-900">
      <Sidebar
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
        examTarget={studyState.examTarget}
        onChangeExamTarget={(examTarget: ExamTarget) =>
          void persistStudy(
            (prev) => ({ ...prev, examTarget }),
            `目标初试已更新为「${examTarget.label}」`,
          )
        }
        activeGoalSummary={activeGoalSummary}
        aiEnabled={isAiReady(studyState.aiConfig)}
        themeMode={studyState.themeMode}
        pomodoro={pomodoro}
        isTauri={inTauri}
        onChangeThemeMode={(themeMode: ThemeMode) =>
          void persistStudy((prev) => ({ ...prev, themeMode }))
        }
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
        onOpenGoalUniversity={(id) => {
          setActiveTab("overview");
          setSelectedUnivId(id);
        }}
        onOpenAiConfig={() => setAiConfigModalOpen(true)}
        onOpenBackupModal={() => setBackupModalOpen(true)}
        onRequestResetSeed={handleRequestResetSeed}
      />

      <main className="flex-1 overflow-y-auto">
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
            focusStats={studyState.focusStats}
            focusHistory={studyState.focusHistory}
            examTarget={studyState.examTarget}
            activeGoal={studyState.activeGoal}
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              if (tab !== "overview") setSelectedUnivId(null);
            }}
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
        ) : activeTab === "subjects" ? (
          <SubjectsView
            subjects={studyState.subjects}
            universities={universities}
            activeGoal={studyState.activeGoal}
            onChangeSubjects={(subjects: SubjectItem[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, subjects }), msg)
            }
            onRequestDeleteSubject={handleRequestDeleteSubject}
          />
        ) : activeTab === "materials" ? (
          <MaterialsView
            materials={studyState.materials}
            onChangeMaterials={(materials: StudyMaterial[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, materials }), msg)
            }
            onRequestDeleteMaterial={handleRequestDeleteMaterial}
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
            onOpenAiConfig={() => setAiConfigModalOpen(true)}
            onNotify={showToast}
          />
        ) : activeTab === "mistakes" ? (
          <MistakesView
            mistakes={studyState.mistakes}
            pastPapers={studyState.pastPapers}
            onChangeMistakes={(mistakes: MistakeItem[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, mistakes }), msg)
            }
            onChangePastPapers={(pastPapers: PastPaperRecord[], msg?: string) =>
              void persistStudy((prev) => ({ ...prev, pastPapers }), msg)
            }
            onRequestDeleteMistake={handleRequestDeleteMistake}
            onRequestDeletePastPaper={handleRequestDeletePastPaper}
          />
        ) : (
          <ScheduleView
            tasks={studyState.tasks}
            dailyBlocks={studyState.dailyBlocks}
            subjects={studyState.subjects}
            aiConfig={studyState.aiConfig}
            activeGoalInfo={activeGoalInfo}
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
      </main>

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

      {backupModalOpen && (
        <BackupModal
          exportJsonText={exportJsonText}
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
          onOpenTargetAcquire={() => setTargetAcquireModalOpen(true)}
          onOpenAiConfig={() => setAiConfigModalOpen(true)}
          onOpenBackupModal={() => setBackupModalOpen(true)}
          onChangeThemeMode={(themeMode) =>
            void persistStudy((prev) => ({ ...prev, themeMode }))
          }
          onClose={() => setCommandPaletteOpen(false)}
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

      {toast && (
        <div className="fixed right-6 bottom-6 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;

import {
  ArrowRight,
  Award,
  BookMarked,
  BookOpen,
  Brain,
  CalendarClock,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Flame,
  HelpCircle,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
} from "lucide-react";
import { useMemo } from "react";
import { addDaysStr, computeGoalSignature, getTodayStr } from "../db/studySeed";
import type { QuestionAttempt, QuestionBankPack } from "../types/questionBank";
import {
  MISTAKE_REASON_TAGS,
  type ActiveGoalLink,
  type DailyTimeBlock,
  type ExamMilestone,
  type ExamTarget,
  type FocusStats,
  type MistakeItem,
  type RetestPrepState,
  type ScheduleTask,
  type SubjectCategory,
  type SubjectItem,
} from "../types/study";
import type { Major, University } from "../types/university";
import { timeToMinutes } from "../utils/aiClient";
import type { NavTab } from "./Sidebar";
import { UniversityLogo } from "./UniversityLogo";

interface DashboardViewProps {
  universities: University[];
  subjects: SubjectItem[];
  dailyBlocks: DailyTimeBlock[];
  mistakes: MistakeItem[];
  questionBanks: QuestionBankPack[];
  questionAttempts: Record<string, QuestionAttempt>;
  tasks: ScheduleTask[];
  focusStats: FocusStats;
  focusHistory: Record<string, number>;
  examTarget: ExamTarget;
  activeGoal: ActiveGoalLink | null;
  milestones?: ExamMilestone[];
  retestPrep?: RetestPrepState;
  onNavigateTab: (tab: NavTab) => void;
  onOpenBeginnerGuide?: () => void;
  onOpenTargetAcquire: () => void;
  onOpenGoalUniversity: (universityId: string) => void;
  onSyncGoalPlan: (univ: University, major: Major) => void;
  onToggleDailyBlock: (blockId: string) => void;
  onToggleTask: (taskId: string) => void;
  onQuickStartDueFlashcards: () => void;
  onQuickOpenMockExam: () => void;
  onStartBlockFocus: (category: SubjectCategory, minutes: number) => void;
}

function calcDaysLeft(dateStr: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - today) / (1000 * 60 * 60 * 24)));
}

function getHeatmapColor(minutes: number): string {
  if (minutes <= 0) return "bg-slate-100";
  if (minutes < 45) return "bg-indigo-100";
  if (minutes < 90) return "bg-indigo-300";
  if (minutes < 150) return "bg-indigo-500";
  return "bg-indigo-700";
}

export function DashboardView({
  universities,
  subjects,
  dailyBlocks,
  mistakes,
  questionBanks,
  questionAttempts,
  tasks,
  focusStats,
  focusHistory,
  examTarget,
  activeGoal,
  milestones = [],
  retestPrep,
  onNavigateTab,
  onOpenBeginnerGuide,
  onOpenTargetAcquire,
  onOpenGoalUniversity,
  onSyncGoalPlan,
  onToggleDailyBlock,
  onToggleTask,
  onQuickStartDueFlashcards,
  onQuickOpenMockExam,
  onStartBlockFocus,
}: DashboardViewProps) {
  const today = getTodayStr();

  const dueMistakes = useMemo(
    () =>
      mistakes.filter((m) => m.mastery !== "mastered" && m.nextReviewDate <= today),
    [mistakes, today],
  );

  const nextMilestone = useMemo(() => {
    const upcoming = milestones
      .filter((m) => !m.completed && m.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));
    return upcoming[0] ?? null;
  }, [milestones, today]);

  const retestSummary = useMemo(() => {
    if (!retestPrep) return null;
    const total = retestPrep.checklist.length;
    const done = retestPrep.checklist.filter((c) => c.done).length;
    const hasAllScores =
      retestPrep.politicsScore !== null &&
      retestPrep.englishScore !== null &&
      retestPrep.pro1Score !== null &&
      retestPrep.pro2Score !== null;
    const totalScore = hasAllScores
      ? (retestPrep.politicsScore ?? 0) +
        (retestPrep.englishScore ?? 0) +
        (retestPrep.pro1Score ?? 0) +
        (retestPrep.pro2Score ?? 0)
      : null;
    return { total, done, totalScore };
  }, [retestPrep]);

  // 错题归因诊断统计
  const mistakeReasonStats = useMemo(() => {
    const counts = MISTAKE_REASON_TAGS.map((tag) => {
      const count = mistakes.filter((m) => m.reasonTags.includes(tag)).length;
      return { tag, count };
    }).sort((a, b) => b.count - a.count);
    const maxCount = Math.max(1, ...counts.map((c) => c.count));
    const topTag = counts[0]?.count > 0 ? counts[0] : null;
    return { counts, maxCount, topTag };
  }, [mistakes]);

  // 各科题库覆盖与正确率对比
  const subjectBankMetrics = useMemo(() => {
    const categories: SubjectCategory[] = ["政治", "英语", "数学", "专业课"];
    return categories.map((cat) => {
      const packs = questionBanks.filter((b) => b.subjectCategory === cat);
      let totalQuestions = 0;
      let attempted = 0;
      let correct = 0;
      for (const pack of packs) {
        totalQuestions += pack.questions.length;
        for (const q of pack.questions) {
          const att = questionAttempts[q.id];
          if (att && att.attemptCount > 0) {
            attempted += 1;
            if (att.isCorrect) correct += 1;
          }
        }
      }
      const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : null;
      const coveragePct =
        totalQuestions > 0 ? Math.round((attempted / totalQuestions) * 100) : 0;
      return { cat, totalQuestions, attempted, correct, accuracy, coveragePct };
    });
  }, [questionBanks, questionAttempts]);

  // 今日/近期待办打卡队列
  const quickCheckTasks = useMemo(() => {
    const todayList = tasks.filter((t) => t.date === today);
    const list = todayList.length > 0 ? todayList : tasks.filter((t) => !t.completed);
    return {
      isTodayScope: todayList.length > 0,
      items: [...list]
        .sort((a, b) => Number(a.completed) - Number(b.completed))
        .slice(0, 6),
    };
  }, [tasks, today]);

  // 当前主目标院校与专业（无主目标时不强行预填默认高校）
  const goalPair = useMemo(() => {
    if (!activeGoal) return null;
    const u = universities.find((item) => item.id === activeGoal.universityId);
    const m = u?.majors.find((item) => item.id === activeGoal.majorId);
    return u && m ? { univ: u, major: m } : null;
  }, [activeGoal, universities]);

  const latestRetestScore = useMemo(() => {
    if (!goalPair) return null;
    const sorted = [...goalPair.major.stats].sort((a, b) => b.year - a.year);
    return sorted[0]?.retestScore ?? null;
  }, [goalPair]);

  const goalNeedsSync = useMemo(() => {
    if (!goalPair || !activeGoal) return false;
    if (activeGoal.universityId !== goalPair.univ.id || activeGoal.majorId !== goalPair.major.id) {
      return false;
    }
    const currSig = computeGoalSignature(goalPair.univ.id, goalPair.major);
    return currSig !== activeGoal.syncedSignature;
  }, [activeGoal, goalPair]);

  const safetyTargetScore = useMemo(() => {
    if (latestRetestScore === null) return null;
    return latestRetestScore + (activeGoal?.safetyMargin ?? 15);
  }, [latestRetestScore, activeGoal]);

  // 今日时间块数据
  const todayBlocks = useMemo(
    () =>
      dailyBlocks
        .filter((b) => b.date === today)
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)),
    [dailyBlocks, today],
  );
  const completedTodayCount = useMemo(
    () => todayBlocks.filter((b) => b.completed).length,
    [todayBlocks],
  );
  const nextPendingBlock = useMemo(
    () => todayBlocks.find((b) => !b.completed) ?? null,
    [todayBlocks],
  );

  // 最新模考折算总分（按各科最新模考，缺考科目按目标分 85% 折算或仅已考科目加总）
  const mockTrendPoints = useMemo(() => {
    // 收集所有模考事件按日期升序，按「截至该日期各科最近一次模考得分之和」生成多轮走势
    const allDates = Array.from(
      new Set(subjects.flatMap((s) => s.mockExams.map((m) => m.date))),
    ).sort((a, b) => a.localeCompare(b));

    if (allDates.length === 0) return [];

    // 合并日期为最多 7 个节点，确保折线简洁可读
    const sampledDates =
      allDates.length > 7
        ? allDates.filter((_, idx) => idx === 0 || idx === allDates.length - 1 || idx % Math.ceil(allDates.length / 6) === 0)
        : allDates;

    return sampledDates.map((d) => {
      let total = 0;
      let coveredSubjects = 0;
      for (const s of subjects) {
        const upToDate = s.mockExams
          .filter((m) => m.date <= d)
          .sort((a, b) => b.date.localeCompare(a.date));
        if (upToDate[0]) {
          total += upToDate[0].score;
          coveredSubjects += 1;
        } else {
          total += Math.round(s.targetScore * 0.9);
        }
      }
      return {
        date: d,
        label: d.slice(5),
        total,
        coveredSubjects,
      };
    });
  }, [subjects]);

  const latestMockTotal = useMemo(() => {
    if (mockTrendPoints.length === 0) return null;
    return mockTrendPoints[mockTrendPoints.length - 1].total;
  }, [mockTrendPoints]);

  const totalFullScore = useMemo(
    () => subjects.reduce((acc, s) => acc + s.fullScore, 0) || 500,
    [subjects],
  );

  // 12 周（84天）热力图矩阵：12列 × 7行
  const heatmapData = useMemo(() => {
    const weeks: Array<Array<{ date: string; minutes: number }>> = [];
    let last7DaysMin = 0;
    let streak = 0;

    for (let i = 0; i < 30; i++) {
      const d = addDaysStr(-i);
      const val = d === today ? Math.max(focusStats.todayMinutes, focusHistory[d] ?? 0) : (focusHistory[d] ?? 0);
      if (val > 0) streak += 1;
      else if (i > 0) break;
    }

    for (let i = 0; i < 7; i++) {
      const d = addDaysStr(-i);
      const val = d === today ? Math.max(focusStats.todayMinutes, focusHistory[d] ?? 0) : (focusHistory[d] ?? 0);
      last7DaysMin += val;
    }

    for (let col = 0; col < 12; col++) {
      const weekCol: Array<{ date: string; minutes: number }> = [];
      for (let row = 0; row < 7; row++) {
        const offset = (11 - col) * 7 + (6 - row);
        const d = addDaysStr(-offset);
        const minutes =
          d === today
            ? Math.max(focusStats.todayMinutes, focusHistory[d] ?? 0)
            : (focusHistory[d] ?? 0);
        weekCol.push({ date: d, minutes });
      }
      weeks.push(weekCol);
    }

    return { weeks, last7DaysMin, streak };
  }, [focusHistory, focusStats.todayMinutes, today]);

  // SVG 模考折线图几何计算
  const chartGeometry = useMemo(() => {
    const W = 560;
    const H = 190;
    const padL = 42;
    const padR = 22;
    const padT = 22;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allYValues = [
      ...mockTrendPoints.map((p) => p.total),
      latestRetestScore ?? totalFullScore * 0.7,
      safetyTargetScore ?? totalFullScore * 0.74,
    ];
    const minVal = Math.max(0, Math.floor((Math.min(...allYValues) - 25) / 10) * 10);
    const maxVal = Math.min(totalFullScore, Math.ceil((Math.max(...allYValues) + 20) / 10) * 10);
    const range = Math.max(40, maxVal - minVal);

    const toY = (val: number) =>
      padT + plotH - ((val - minVal) / range) * plotH;

    const coords = mockTrendPoints.map((p, idx) => {
      const x =
        mockTrendPoints.length === 1
          ? padL + plotW / 2
          : padL + (idx / (mockTrendPoints.length - 1)) * plotW;
      return { ...p, x, y: toY(p.total) };
    });

    const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");
    const areaPoints =
      coords.length > 0
        ? `${coords[0].x},${padT + plotH} ${polylinePoints} ${coords[coords.length - 1].x},${padT + plotH}`
        : "";

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      minVal,
      maxVal,
      toY,
      coords,
      polylinePoints,
      areaPoints,
    };
  }, [mockTrendPoints, latestRetestScore, safetyTargetScore, totalFullScore]);

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">备考总览</h1>
          <p className="mt-1 text-sm text-slate-500">
            聚焦「{examTarget.label}」（{examTarget.date}）· 实时追踪今日执行、目标院校差距与各科掌握度
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab("schedule")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700"
        >
          <Sparkles className="h-3.5 w-3.5" />
          每日安排表与 AI 排程
        </button>
      </div>

      {/* 主目标横幅 / 空态引导 */}
      {goalPair ? (
        <div className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <UniversityLogo
                name={goalPair.univ.name}
                shortName={goalPair.univ.shortName}
                logoUrl={goalPair.univ.logoUrl}
                badgeColor={goalPair.univ.badgeColor}
                size="md"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                    当前主目标
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenGoalUniversity(goalPair.univ.id)}
                    className="text-base font-bold text-slate-900 hover:text-indigo-600"
                  >
                    {goalPair.univ.name} · {goalPair.major.code} {goalPair.major.name}
                  </button>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    {goalPair.major.degreeType} · {goalPair.univ.regionZone}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span>
                    初试科目：{goalPair.major.examMath} / {goalPair.major.examMajor}
                  </span>
                  {latestRetestScore !== null && (
                    <span>
                      最新参考复试线：<strong className="text-slate-800">{latestRetestScore} 分</strong>
                      {safetyTargetScore !== null && (
                        <>
                          {" "}
                          · 建议冲刺目标：<strong className="text-indigo-600">{safetyTargetScore} 分</strong>
                        </>
                      )}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nextPendingBlock && (
                <button
                  type="button"
                  onClick={() => {
                    const cat =
                      nextPendingBlock.subjectCategory === "通用" ||
                      nextPendingBlock.subjectCategory === "休息"
                        ? "专业课"
                        : nextPendingBlock.subjectCategory;
                    const dur = Math.max(
                      25,
                      timeToMinutes(nextPendingBlock.endTime) -
                        timeToMinutes(nextPendingBlock.startTime),
                    );
                    onStartBlockFocus(cat, dur);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <Play className="h-3.5 w-3.5" />
                  立即专注：{nextPendingBlock.startTime} {nextPendingBlock.subjectCategory}
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenGoalUniversity(goalPair.univ.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                院校详情
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {goalNeedsSync && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              <span>
                检测到主目标「{goalPair.univ.shortName} {goalPair.major.code}」的初复试科目或复试线已更新，当前学习规划尚未同步。
              </span>
              <button
                type="button"
                onClick={() => onSyncGoalPlan(goalPair.univ, goalPair.major)}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                一键同步学习规划
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-indigo-300 bg-indigo-50 p-4">
          <div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-indigo-600" />
              <span className="text-sm font-bold text-slate-900">
                尚未设定你的个人目标院校与专业
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              研路不会替你预设默认专业。先填写「我的信息」定制多梯队择校方案，或直接选取目标院校，系统将按你的实际考纲生成科目与每日复习计划。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenBeginnerGuide && (
              <button
                type="button"
                onClick={onOpenBeginnerGuide}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                零基础先看新手村
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab("profile")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              去填写我的信息（推荐）
            </button>
            <button
              type="button"
              onClick={onOpenTargetAcquire}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              直接选择意向院校
            </button>
          </div>
        </div>
      )}

      {/* 4 个核心 KPI 卡片（错题复盘替代重复倒计时，减少横幅堆叠） */}
      <div className="mt-4 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div
          className={`rounded-2xl border p-4 shadow-xs ${
            dueMistakes.length > 0
              ? "border-rose-200 bg-rose-50"
              : "border-slate-200/80 bg-white"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>到期错题复盘</span>
            <BookMarked
              className={`h-4 w-4 ${
                dueMistakes.length > 0 ? "text-rose-600" : "text-emerald-600"
              }`}
            />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1">
              <span
                className={`text-2xl font-bold ${
                  dueMistakes.length > 0 ? "text-rose-700" : "text-slate-900"
                }`}
              >
                {dueMistakes.length}
              </span>
              <span className="text-xs text-slate-500">道</span>
            </div>
            <button
              type="button"
              onClick={() =>
                dueMistakes.length > 0
                  ? onQuickStartDueFlashcards()
                  : onNavigateTab("mistakes")
              }
              className={`inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                dueMistakes.length > 0
                  ? "bg-rose-600 text-white hover:bg-rose-700"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {dueMistakes.length > 0 ? "立即复盘" : "看错题库"}
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="mt-1 truncate text-[11px] text-slate-400">
            {dueMistakes.length > 0
              ? `优先：${dueMistakes[0].subjectCategory} · ${dueMistakes[0].chapter}`
              : `今日已清零（累计收录 ${mistakes.length} 题）`}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>今日安排表执行</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900">
              {completedTodayCount}/{todayBlocks.length}
            </span>
            <span className="text-xs text-slate-500">时段</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {todayBlocks.length > 0
              ? `完成率 ${Math.round((completedTodayCount / todayBlocks.length) * 100)}%`
              : "今日待排程"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>累计专注（连续 {heatmapData.streak} 天）</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900">
              {(focusStats.totalMinutes / 60).toFixed(1)}
            </span>
            <span className="text-xs text-slate-500">小时</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            今日已专注 {focusStats.todayMinutes} 分钟 · {focusStats.totalSessions} 次番茄
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>模考折算 vs 复试线</span>
            <TrendingUp className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900">
              {latestMockTotal ?? "—"}
            </span>
            {latestRetestScore !== null && latestMockTotal !== null && (
              <span
                className={`text-xs font-semibold ${
                  latestMockTotal >= latestRetestScore ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {latestMockTotal >= latestRetestScore
                  ? `+${latestMockTotal - latestRetestScore}`
                  : `${latestMockTotal - latestRetestScore}`}{" "}
                分
              </span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {latestRetestScore !== null
              ? `对标复试线 ${latestRetestScore} 分（满分 ${totalFullScore}）`
              : "登记模考成绩后自动对标"}
          </div>
        </div>
      </div>

      {/* 下一官方时间节点 & 复试冲刺联动横条 */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <CalendarClock className="h-4 w-4 shrink-0 text-indigo-600" />
            {nextMilestone ? (
              <span className="truncate text-slate-700">
                下一关键节点：<strong className="text-slate-900">{nextMilestone.title}</strong>
                <span className="ml-1.5 text-slate-500">
                  （{nextMilestone.date} · 还有{" "}
                  <strong className="text-indigo-600">{calcDaysLeft(nextMilestone.date)}</strong> 天）
                </span>
              </span>
            ) : (
              <span className="text-slate-600">
                尚未导入全年考研官方时间轴（预报名 / 网报 / 网上确认 / 复试）
              </span>
            )}
          </div>
          {nextMilestone ? (
            <button
              type="button"
              onClick={() => onNavigateTab("schedule")}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              看时间轴
              <ArrowRight className="h-3 w-3" />
            </button>
          ) : (
            onOpenBeginnerGuide && (
              <button
                type="button"
                onClick={onOpenBeginnerGuide}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
              >
                去导入 9 大节点
                <ArrowRight className="h-3 w-3" />
              </button>
            )
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-xs">
          <div className="flex items-center gap-2.5">
            <Award className="h-4 w-4 shrink-0 text-emerald-600" />
            <span className="text-slate-700">
              复试与调剂冲刺：
              <strong className="ml-1 text-slate-900">
                清单 {retestSummary ? `${retestSummary.done}/${retestSummary.total}` : "0/8"} 项
              </strong>
              {retestSummary?.totalScore !== null && retestSummary?.totalScore !== undefined && (
                <span className="ml-2 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  已录初试 {retestSummary.totalScore} 分
                </span>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab("retest")}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            进入复试与调剂
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* 首屏优先区：左今日安排速览 + 右今日待办快捷打卡 */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 今日安排表速览 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">今日安排速览</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("schedule")}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              编辑时间轴 / AI 排程 →
            </button>
          </div>

          <div className="mt-3.5 space-y-2">
            {todayBlocks.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-8 text-center">
                <p className="text-xs text-slate-500">今天还没有安排时间块</p>
                <button
                  type="button"
                  onClick={() => onNavigateTab("schedule")}
                  className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  去生成今日安排表
                </button>
              </div>
            ) : (
              todayBlocks.slice(0, 6).map((blk) => (
                <div
                  key={blk.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                    blk.completed
                      ? "border-slate-100 bg-slate-50/70 opacity-70"
                      : "border-slate-200/80 bg-white"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onToggleDailyBlock(blk.id)}
                      className="shrink-0"
                    >
                      {blk.completed ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <Circle className="h-4 w-4 text-slate-300 hover:text-indigo-500" />
                      )}
                    </button>
                    <span className="shrink-0 font-mono font-semibold text-slate-600">
                      {blk.startTime}–{blk.endTime}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {blk.subjectCategory}
                    </span>
                    <span
                      className={`truncate font-medium ${
                        blk.completed ? "text-slate-400 line-through" : "text-slate-900"
                      }`}
                    >
                      {blk.title}
                    </span>
                  </div>
                  {!blk.completed && blk.subjectCategory !== "休息" && (
                    <button
                      type="button"
                      onClick={() => {
                        const cat: SubjectCategory =
                          blk.subjectCategory === "通用" ||
                          blk.subjectCategory === "休息"
                            ? "专业课"
                            : blk.subjectCategory;
                        const dur = Math.max(
                          25,
                          timeToMinutes(blk.endTime) - timeToMinutes(blk.startTime),
                        );
                        onStartBlockFocus(cat, dur);
                      }}
                      className="shrink-0 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      专注
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* 今日待办快捷打卡 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                {quickCheckTasks.isTodayScope ? "今日待办快捷打卡" : "近期未完成待办打卡"}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("schedule")}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              管理日程 / 白噪音自习 →
            </button>
          </div>

          <div className="mt-3.5 space-y-2">
            {quickCheckTasks.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                <span>今日暂无待办任务，可使用阶段倒推一键生成本周计划。</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab("schedule")}
                  className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                >
                  去生成本周阶段任务
                </button>
              </div>
            ) : (
              quickCheckTasks.items.slice(0, 6).map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onToggleTask(task.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                    task.completed
                      ? "border-slate-100 bg-slate-50/70 opacity-70"
                      : "border-slate-200/80 bg-white hover:border-indigo-200"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {task.completed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                    )}
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {task.subjectCategory}
                    </span>
                    <span
                      className={`truncate font-medium ${
                        task.completed ? "text-slate-400 line-through" : "text-slate-900"
                      }`}
                    >
                      {task.title}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {task.estimatedMinutes} 分钟
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 第二区：模考走势与专注热力图 */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左：模考总分趋势折线图 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">模考总分走势与目标线</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                汇总各科最近一次模考得分（未模考科目按目标分90%估算）
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              {latestRetestScore !== null && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-rose-500" />
                  复试线 {latestRetestScore}
                </span>
              )}
              {safetyTargetScore !== null && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-emerald-500" />
                  冲刺线 {safetyTargetScore}
                </span>
              )}
            </div>
          </div>

          {mockTrendPoints.length === 0 ? (
            <div className="mt-6 flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
              暂无模考记录，前往「考试科目」登记一次模考即可生成走势图
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                className="h-48 w-full min-w-[420px]"
              >
                <defs>
                  <linearGradient id="gradMockFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* 水平参考网格 */}
                {[0, 0.5, 1].map((ratio) => {
                  const val = Math.round(
                    chartGeometry.minVal +
                      (chartGeometry.maxVal - chartGeometry.minVal) * ratio,
                  );
                  const y = chartGeometry.toY(val);
                  return (
                    <g key={ratio}>
                      <line
                        x1={chartGeometry.padL}
                        x2={chartGeometry.W - chartGeometry.padR}
                        y1={y}
                        y2={y}
                        stroke="#e2e8f0"
                        strokeWidth="1"
                      />
                      <text
                        x={chartGeometry.padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="10"
                        fill="#94a3b8"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* 复试线 */}
                {latestRetestScore !== null && (
                  <line
                    x1={chartGeometry.padL}
                    x2={chartGeometry.W - chartGeometry.padR}
                    y1={chartGeometry.toY(latestRetestScore)}
                    y2={chartGeometry.toY(latestRetestScore)}
                    stroke="#f43f5e"
                    strokeWidth="1.5"
                    strokeDasharray="5 4"
                  />
                )}

                {/* 安全目标线 */}
                {safetyTargetScore !== null && (
                  <line
                    x1={chartGeometry.padL}
                    x2={chartGeometry.W - chartGeometry.padR}
                    y1={chartGeometry.toY(safetyTargetScore)}
                    y2={chartGeometry.toY(safetyTargetScore)}
                    stroke="#10b981"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                )}

                {/* 填充与折线 */}
                {chartGeometry.coords.length > 1 && (
                  <polygon points={chartGeometry.areaPoints} fill="url(#gradMockFill)" />
                )}
                {chartGeometry.coords.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#4f46e5"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={chartGeometry.polylinePoints}
                  />
                )}

                {/* 节点与分数标注 */}
                {chartGeometry.coords.map((pt) => (
                  <g key={pt.date}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4.5"
                      fill="#ffffff"
                      stroke="#4f46e5"
                      strokeWidth="2.5"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill="#312e81"
                    >
                      {pt.total}
                    </text>
                    <text
                      x={pt.x}
                      y={chartGeometry.H - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#64748b"
                    >
                      {pt.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          )}
        </div>

        {/* 右：近 12 周专注学习热力图 */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">近 12 周专注热力图</h2>
              <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                近 7 天 {heatmapData.last7DaysMin} 分钟
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              每格代表一天，完成番茄专注自动点亮并累计当日学习时长
            </p>
          </div>

          <div className="my-4 flex items-center justify-center overflow-x-auto">
            <div className="grid grid-flow-col gap-1.5">
              {heatmapData.weeks.map((week, colIdx) => (
                <div key={colIdx} className="grid grid-rows-7 gap-1.5">
                  {week.map((cell) => (
                    <div
                      key={cell.date}
                      title={`${cell.date}：专注 ${cell.minutes} 分钟`}
                      className={`h-4 w-4 rounded-xs transition hover:ring-2 hover:ring-indigo-400 ${getHeatmapColor(cell.minutes)} ${
                        cell.date === today ? "ring-1 ring-slate-900" : ""
                      }`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>12 周前</span>
            <div className="flex items-center gap-1">
              <span>少</span>
              <span className="h-3 w-3 rounded-xs bg-slate-100" />
              <span className="h-3 w-3 rounded-xs bg-indigo-100" />
              <span className="h-3 w-3 rounded-xs bg-indigo-300" />
              <span className="h-3 w-3 rounded-xs bg-indigo-500" />
              <span className="h-3 w-3 rounded-xs bg-indigo-700" />
              <span>多</span>
            </div>
            <span>今天 ({today.slice(5)})</span>
          </div>
        </div>
      </div>

      {/* 第三区：各科进度与刷题正确率双栏 */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 各科进度 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">各科复习进度总览</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("subjects")}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              管理章节与模考 →
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {subjects.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
                <p className="text-xs text-slate-500">
                  尚未生成个人考试科目（设定目标院校后按真实考纲自动生成）
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab("profile")}
                  className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  完善个人信息并匹配科目
                </button>
              </div>
            ) : (
              subjects.map((sub) => {
                const mastered = sub.topics.filter((t) => t.status === "mastered").length;
                const pct =
                  sub.topics.length > 0
                    ? Math.round((mastered / sub.topics.length) * 100)
                    : 0;
                const latestMock =
                  sub.mockExams.length > 0
                    ? [...sub.mockExams].sort((a, b) => b.date.localeCompare(a.date))[0]
                    : null;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onNavigateTab("subjects")}
                    className="block w-full rounded-xl border border-slate-200/80 p-3.5 text-left transition hover:border-indigo-200 hover:bg-slate-50/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: sub.color }}
                        />
                        <span className="text-xs font-bold text-slate-900">
                          {sub.code} {sub.name}
                        </span>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                          {sub.stage}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-slate-700">
                        目标 {sub.targetScore}/{sub.fullScore}
                        {latestMock && (
                          <span className="ml-2 text-slate-400">
                            · 最新模考 {latestMock.score}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: sub.color,
                          }}
                        />
                      </div>
                      <span className="w-20 text-right text-[11px] font-medium text-slate-500">
                        {mastered}/{sub.topics.length} 章 ({pct}%)
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* 各科题库覆盖与正确率对比 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                各科刷题覆盖与正确率
              </h2>
            </div>
            <button
              type="button"
              onClick={onQuickOpenMockExam}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Timer className="h-3.5 w-3.5" />
              进入限时模考
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {subjectBankMetrics.map((m) => (
              <div
                key={m.cat}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{m.cat}</span>
                    <span className="text-[11px] text-slate-500">
                      已刷 {m.attempted} / {m.totalQuestions} 题（覆盖 {m.coveragePct}%）
                    </span>
                  </div>
                  <span
                    className={`font-bold ${
                      m.accuracy === null
                        ? "text-slate-400"
                        : m.accuracy >= 80
                          ? "text-emerald-600"
                          : m.accuracy >= 60
                            ? "text-indigo-600"
                            : "text-rose-600"
                    }`}
                  >
                    {m.accuracy !== null ? `正确率 ${m.accuracy}%` : "未开始刷题"}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className={`h-full rounded-full transition-all ${
                      m.accuracy === null
                        ? "bg-slate-300"
                        : m.accuracy >= 80
                          ? "bg-emerald-500"
                          : m.accuracy >= 60
                            ? "bg-indigo-500"
                            : "bg-rose-500"
                    }`}
                    style={{
                      width: `${m.accuracy !== null ? m.accuracy : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 第四区：错题归因分布诊断（桌面端双列紧凑展示） */}
      <div className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-rose-600" />
            <h2 className="text-base font-bold text-slate-900">错题归因分布诊断</h2>
            {mistakeReasonStats.topTag && (
              <span className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-800">
                头号丢分：{mistakeReasonStats.topTag.tag}（{mistakeReasonStats.topTag.count} 题）
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onQuickStartDueFlashcards}
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Brain className="h-3.5 w-3.5" />
            {dueMistakes.length > 0
              ? `沉浸刷到期卡 (${dueMistakes.length})`
              : "沉浸翻卡背诵"}
          </button>
        </div>

        {mistakes.length === 0 ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-8 text-center">
            <p className="text-xs text-slate-500">
              暂无收录错题，完成刷题或模考后可一键批量导入错题本
            </p>
            <button
              type="button"
              onClick={onQuickOpenMockExam}
              className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              去做一套题检验薄弱点
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {mistakeReasonStats.counts.map((item) => {
              const barWidth =
                item.count > 0
                  ? Math.max(8, Math.round((item.count / mistakeReasonStats.maxCount) * 100))
                  : 0;
              return (
                <div key={item.tag} className="flex items-center gap-3 text-xs">
                  <span className="w-16 shrink-0 font-medium text-slate-600">
                    {item.tag}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-rose-500 transition-all"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono text-[11px] font-semibold text-slate-600">
                    {item.count} 题
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

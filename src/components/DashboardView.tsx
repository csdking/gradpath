import { StudyBanner } from "./StudyBanner";
import { calcDaysUntilExam, milestoneCountdown } from "../utils/examMilestones";
import { ErrorBoundary } from "./ErrorBoundary";
import { examSubjectLabel, examGoalScore, examSubjectKey, resolveRetestExamScheme, type ExamSubject } from "../utils/examScheme";
import { getRetestScoreRows, summarizeRetestScores, type ExamScoreRecord } from "../utils/examScoreLedger";
import {
  ArrowRight,
  ChartNoAxesCombined,
  LayoutDashboard,
  FileText,
  Award,
  BookMarked,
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
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { getLatestValidRetestScore, goalNeedsPlanSync, getTodayStr } from "../db/studySeed";
import type { QuestionAttempt, QuestionBankPack } from "../types/questionBank";
import {
  type ActiveGoalLink,
  type DailyTimeBlock,
  type ExamMilestone,
  type ExamTarget,
  type FocusStats,
  type MistakeItem,
  type RetestPrepState,
  type ScheduleTask,
  type SubjectItem,
} from "../types/study";
import type { Major, University } from "../types/university";
import { isArchivedPlan, timeToMinutes } from "../utils/scheduleTimeline";
import type { NavTab } from "./Sidebar";
import { UniversityLogo } from "./UniversityLogo";

import { LinkedTaskBadge, TaskScheduleAction } from "./TaskScheduleAction";

const DashboardAnalysis = lazy(() => import("./DashboardAnalysis"));

export interface DashboardViewProps {
  universities: University[];
  subjects: SubjectItem[];
  archivedSubjects?: SubjectItem[];
  examScores: ExamScoreRecord[];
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
  profileTargetQuery: string;
  onNavigateTab: (tab: NavTab) => void;
  onOpenBeginnerGuide?: () => void;
  onOpenTargetAcquire: () => void;
  onOpenGoalUniversity: (universityId: string) => void;
  planBusy: boolean;
  onSyncGoalPlan: (univ: University, major: Major) => void;
  onToggleDailyBlock: (blockId: string) => void;
  onToggleTask: (taskId: string) => void;
  onQuickStartDueFlashcards: () => void;
  onQuickOpenMockExam: () => void;
  onOpenExamLedger: () => void;
  onOpenWeeklyReport: () => void;
  onStartBlockFocus: (block: DailyTimeBlock) => void;
  onScheduleTask: (id: string) => void;
  onOpenScheduleDate: (date: string) => void;
}

export function DashboardView({
  universities,
  subjects,
  archivedSubjects,
  examScores,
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
  profileTargetQuery,
  onNavigateTab,
  onOpenBeginnerGuide,
  onOpenTargetAcquire,
  onOpenGoalUniversity,
  planBusy,
  onSyncGoalPlan,
  onToggleDailyBlock,
  onToggleTask,
  onQuickStartDueFlashcards,
  onQuickOpenMockExam,
  onOpenExamLedger,
  onOpenWeeklyReport,
  onStartBlockFocus,
  onScheduleTask,
  onOpenScheduleDate,
}: DashboardViewProps) {
  const today = getTodayStr();
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const todayPendingTasks = tasks.filter((task) => task.date === today && !task.completed).length;

  const dueMistakes = useMemo(
    () =>
      mistakes.filter((m) => m.mastery !== "mastered" && m.nextReviewDate <= today),
    [mistakes, today],
  );
  const dueMemorize = dueMistakes.filter((card) => card.cardType === "memorize").length;

  const nextMilestone = useMemo(() => {
    const upcoming = milestones
      .filter((m) => !m.completed && m.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date));
    return upcoming[0] ?? null;
  }, [milestones, today]);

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

  const disciplineKey = retestPrep?.disciplineKey ?? "";
  const localRetestScheme = useMemo(() => {
    if (goalPair) return resolveRetestExamScheme(subjects, goalPair.major);
    if (!disciplineKey && subjects.length > 0 && new Set(subjects.map(examSubjectKey)).size === subjects.length) {
      return subjects;
    }
    return !disciplineKey && !profileTargetQuery.trim() ? resolveRetestExamScheme(subjects) : null;
  }, [disciplineKey, goalPair, profileTargetQuery, subjects]);

  const [retestLookup, setRetestLookup] = useState<{
    subjects: SubjectItem[];
    query: string;
    disciplineKey: string;
    scheme?: ExamSubject[];
  }>();
  const hasRetestScores = Boolean(retestPrep && (
    [retestPrep.politicsScore, retestPrep.englishScore, retestPrep.pro1Score, retestPrep.pro2Score].some((score) => score !== null) ||
    Object.values(retestPrep.scoresByScheme ?? {}).some((scores) => Object.values(scores).some((score) => score !== null))
  ));
  const retestCardRef = useRef<HTMLDivElement>(null);
  const [retestCardVisible, setRetestCardVisible] = useState(false);
  useEffect(() => {
    const card = retestCardRef.current;
    if (localRetestScheme || !hasRetestScores || retestCardVisible || !card) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setRetestCardVisible(true);
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, [hasRetestScores, localRetestScheme, retestCardVisible]);
  useEffect(() => {
    if (localRetestScheme || !hasRetestScores || !retestCardVisible) return;
    let cancelled = false;
    void import("../utils/retestAdvisor").then(({ resolveRetestContext }) => {
      if (cancelled) return;
      const { scheme } = resolveRetestContext(subjects, profileTargetQuery, disciplineKey);
      setRetestLookup({ subjects, query: profileTargetQuery, disciplineKey, scheme });
    }).catch(() => {
      if (!cancelled) setRetestLookup({ subjects, query: profileTargetQuery, disciplineKey });
    });
    return () => { cancelled = true; };
  }, [disciplineKey, hasRetestScores, localRetestScheme, profileTargetQuery, retestCardVisible, subjects]);

  const currentLookup = retestLookup?.subjects === subjects && retestLookup.query === profileTargetQuery &&
    retestLookup.disciplineKey === disciplineKey ? retestLookup : undefined;
  const summaryScheme = localRetestScheme ?? currentLookup?.scheme;
  const retestSummary = useMemo(() => {
    if (!retestPrep) return null;
    const score = summaryScheme ? summarizeRetestScores(getRetestScoreRows(retestPrep, summaryScheme)) : null;
    return {
      total: retestPrep.checklist.length,
      done: retestPrep.checklist.filter((item) => item.done).length,
      totalScore: score?.allEntered ? score.totalScore : null,
    };
  }, [retestPrep, summaryScheme]);

  const latestStat = goalPair ? getLatestValidRetestScore(goalPair.major.stats) : null;
  const latestRetestScore = latestStat?.retestScore ?? null;

  const goalNeedsSync = useMemo(() => {
    if (!goalPair || !activeGoal) return false;
    if (activeGoal.universityId !== goalPair.univ.id || activeGoal.majorId !== goalPair.major.id) {
      return false;
    }
    return goalNeedsPlanSync(activeGoal, goalPair.univ, goalPair.major);
  }, [activeGoal, goalPair]);

  const safetyTargetScore = useMemo(() => {
    if (!localRetestScheme || latestRetestScore === null) return null;
    const fullScore = localRetestScheme.reduce((sum, paper) => sum + paper.fullScore, 0);
    return examGoalScore(fullScore, latestRetestScore, activeGoal?.safetyMargin ?? 15);
  }, [latestRetestScore, activeGoal, localRetestScheme]);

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
  const showRetestCard = (calcDaysUntilExam(examTarget.date) ?? 0) <= 180 || hasRetestScores || Boolean(retestSummary?.done);
  const now = new Date();
  const currentMinute = now.getHours() * 60 + now.getMinutes();
  const nextPendingBlock = todayBlocks.find(b => !b.completed && b.subjectCategory !== "休息"
    && timeToMinutes(b.endTime) > currentMinute && !isArchivedPlan(b, archivedSubjects));
  const archivedToday = todayBlocks.filter(b => !b.completed && isArchivedPlan(b, archivedSubjects)).length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 lg:px-7">
      <StudyBanner title="备考总览" subtitle={`${examTarget.label}  ·  初试日期 ${examTarget.date}`}>
        <button type="button" onClick={() => onNavigateTab("schedule")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">
          <Sparkles size={15} /> 每日安排表与 AI 排程
        </button>
        <button type="button" onClick={onOpenWeeklyReport}
          className="glass-action inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold">
          <FileText size={15} />备考周报
        </button>
        <div className="view-switch" role="group" aria-label="备考总览视图">
          {["今日驾驶舱", "学情分析看板"].map((label, index) => (
            <button key={label} type="button" aria-pressed={analysisOpen === Boolean(index)}
              className="flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold"
              onClick={() => setAnalysisOpen(Boolean(index))}>
              {index ? <ChartNoAxesCombined size={15} /> : <LayoutDashboard size={15} />}{label}
            </button>
          ))}
        </div>
      </StudyBanner>

      {/* 主目标横幅 / 空态引导 */}
      {goalPair ? (
        <div className="study-panel mt-4 p-4">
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
                    初试科目：{localRetestScheme?.map(examSubjectLabel).join(" / ")}
                  </span>
                  {latestRetestScore !== null && (
                    <span>
                      {latestStat?.year} 年参考复试线：<strong className="text-slate-800">{latestRetestScore} 分</strong>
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
                  onClick={() => onStartBlockFocus(nextPendingBlock)}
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

          {archivedToday > 0 && (
            <button type="button" onClick={() => onOpenScheduleDate(today)}
              className="mt-3 text-left text-xs font-semibold text-indigo-700 hover:underline">
              今天保留了 {archivedToday} 个旧科目时段，点击查看或重新排程
            </button>
          )}
          {goalNeedsSync && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              <span>
                检测到主目标「{goalPair.univ.shortName} {goalPair.major.code}」的初复试科目或复试线已更新，当前学习规划尚未同步。
              </span>
              <button
                type="button"
                disabled={planBusy}
                onClick={() => onSyncGoalPlan(goalPair.univ, goalPair.major)}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {planBusy ? "正在同步规划…" : "一键同步学习规划"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="study-panel mt-4 flex flex-wrap items-center justify-between gap-4 p-4">
          <div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-indigo-600" />
              <span className="text-sm font-bold text-slate-900">
                尚未设定你的个人目标院校与专业
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              填写信息获取择校推荐，或直接选择院校，按考纲生成科目与复习计划。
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
                新手村
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab("profile")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              填写我的信息
            </button>
            <button
              type="button"
              onClick={onOpenTargetAcquire}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              选择意向院校
            </button>
          </div>
        </div>
      )}

      {!analysisOpen ? <>
      {/* 4 个核心 KPI 卡片（错题复盘替代重复倒计时，减少横幅堆叠） */}
      <div className="study-stats mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          className={`rounded-2xl border p-4 shadow-xs ${
            dueMistakes.length > 0
              ? "border-rose-200 bg-rose-50"
              : "border-slate-200/80 bg-white"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>到期卡片复盘</span>
            <BookMarked
              className={`h-4 w-4 ${
                dueMistakes.length > 0 ? "text-rose-600" : "text-emerald-600"
              }`}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-1">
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
              {dueMistakes.length > 0 ? "立即复盘" : "查看卡片"}
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="mt-1 truncate text-[11px] text-slate-400">
            {dueMistakes.length > 0
              ? `错题 ${dueMistakes.length - dueMemorize} · 背诵 ${dueMemorize}`
              : `今日已清零（累计收录 ${mistakes.length} 张）`}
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
            <span>今日专注</span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900">
              {focusStats.todayDate === today ? focusStats.todayMinutes : (focusHistory[today] ?? 0)}
            </span>
            <span className="text-xs text-slate-500">分钟</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            累计 {focusStats.totalMinutes} 分钟 · {focusStats.totalSessions} 次番茄
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>今日待办</span><ClipboardCheck className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold">{todayPendingTasks}</p>
          <p className="mt-1 text-[11px] text-slate-500">项待完成</p>
        </div>
      </div>

      {/* 下一官方时间节点 & 复试冲刺联动横条 */}
      <div className={`study-row mt-3 grid grid-cols-1 gap-3 ${showRetestCard ? "lg:grid-cols-2" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-xs">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <CalendarClock className="h-4 w-4 shrink-0 text-indigo-600" />
            {nextMilestone ? (
              <span className="leading-5 text-slate-700">
                下一节点 · <strong className="text-slate-900">{nextMilestone.title}</strong>
                <span className="block text-slate-500">
                  {nextMilestone.date} · <strong className="text-indigo-600">{milestoneCountdown(calcDaysUntilExam(nextMilestone.date))}</strong>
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

        {showRetestCard && <div ref={retestCardRef} className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-xs">
          <div className="flex items-center gap-2.5">
            <Award className="h-4 w-4 shrink-0 text-emerald-600" />
            <span className="text-slate-700">
              复试与调剂冲刺：
              <strong className="ml-1 text-slate-900">
                清单 {retestSummary ? `${retestSummary.done}/${retestSummary.total}` : "0/8"} 项
              </strong>
              {!summaryScheme && currentLookup && <span className="text-xs text-rose-600">初试成绩加载失败</span>}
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
        </div>}
      </div>

      {/* 首屏优先区：左今日安排速览 + 右今日待办快捷打卡 */}
      <div className="study-row mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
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
                      title={blk.completed ? "时间块标为未完成" : "时间块标为已完成"}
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
                    <LinkedTaskBadge block={blk} tasks={tasks} />
                  </div>
                  {!blk.completed && blk.subjectCategory !== "休息" && (
                    <button
                      type="button"
                      onClick={() => onStartBlockFocus(blk)}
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
                <div
                  key={task.id}
                  className={`rounded-xl border px-3 py-2 text-xs transition ${
                    task.completed
                      ? "border-slate-100 bg-slate-50/70 opacity-70"
                      : "border-slate-200/80 bg-white hover:border-indigo-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    title={task.completed ? "标为未完成" : "标为已完成"}
                    className="flex w-full items-center gap-2.5 text-left"
                  >
                    {task.completed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                    )}
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {task.subjectCategory}
                    </span>
                    <span className={`min-w-0 flex-1 truncate font-medium ${
                      task.completed ? "text-slate-400 line-through" : "text-slate-900"
                    }`}>{task.title}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{task.estimatedMinutes} 分钟</span>
                  </button>
                  <div className="mt-1 pl-6">
                    <TaskScheduleAction task={task} blocks={dailyBlocks} referenceDate={today}
                      onSchedule={onScheduleTask} onOpen={onOpenScheduleDate} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      </> : (
        <ErrorBoundary onReturnToOverview={() => setAnalysisOpen(false)} fallback={
          <section role="alert" className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <p>学情分析暂时无法显示。</p>
            <button type="button" className="mt-2 text-indigo-700 underline"
              onClick={() => setAnalysisOpen(false)}>返回今日驾驶舱</button>
          </section>
        }>
          <Suspense fallback={<div role="status" className="py-8 text-sm text-slate-500">正在加载学情分析…</div>}>
            <DashboardAnalysis subjects={subjects} examScores={examScores} mistakes={mistakes}
              questionBanks={questionBanks} questionAttempts={questionAttempts} focusStats={focusStats}
              focusHistory={focusHistory} today={today} latestRetestScore={latestRetestScore} safetyTargetScore={safetyTargetScore}
              onNavigateTab={onNavigateTab} onOpenExamLedger={onOpenExamLedger}
              onQuickOpenMockExam={onQuickOpenMockExam} onQuickStartDueFlashcards={onQuickStartDueFlashcards} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}

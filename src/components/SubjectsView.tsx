import {
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  FileCheck2,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import { useModalEscape } from "../hooks/useModalEscape";
import {
  STUDY_STAGES,
  SUBJECT_CATEGORIES,
  type ActiveGoalLink,
  type MockExamRecord,
  type StudyStage,
  type SubjectCategory,
  type SubjectItem,
  type TopicStatus,
} from "../types/study";
import type { University } from "../types/university";

interface SubjectsViewProps {
  subjects: SubjectItem[];
  universities: University[];
  activeGoal?: ActiveGoalLink | null;
  onChangeSubjects: (next: SubjectItem[], toastMsg?: string) => void;
  onRequestDeleteSubject: (subject: SubjectItem) => void;
  onSearchSubjectResources?: (subjectQuery: string, schoolName?: string) => void;
}

const TOPIC_STATUS_META: Record<
  TopicStatus,
  { label: string; badgeClass: string; icon: typeof Circle }
> = {
  todo: {
    label: "未开始",
    badgeClass: "bg-slate-100 text-slate-600",
    icon: Circle,
  },
  in_progress: {
    label: "复习中",
    badgeClass: "bg-amber-50 text-amber-700 border border-amber-200",
    icon: Clock,
  },
  mastered: {
    label: "已掌握",
    badgeClass: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    icon: CheckCircle2,
  },
};

const NEXT_TOPIC_STATUS: Record<TopicStatus, TopicStatus> = {
  todo: "in_progress",
  in_progress: "mastered",
  mastered: "todo",
};

const SUBJECT_COLORS = ["#4f46e5", "#0284c7", "#059669", "#e11d48", "#7c3aed", "#d97706"];

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

function calcMasteryPct(subject: SubjectItem): number {
  if (subject.topics.length === 0) return 0;
  const mastered = subject.topics.filter((t) => t.status === "mastered").length;
  return Math.round((mastered / subject.topics.length) * 100);
}

function splitSubjectCodeAndName(raw: string, fallbackCode: string): { code: string; name: string } {
  const trimmed = raw.trim();
  const match = trimmed.match(/^([A-Za-z0-9]{3,5})\s+(.+)$/);
  if (match) {
    return { code: match[1], name: match[2].trim() };
  }
  return { code: fallbackCode, name: trimmed || "未命名科目" };
}

export function SubjectsView({
  subjects,
  universities,
  activeGoal,
  onChangeSubjects,
  onRequestDeleteSubject,
  onSearchSubjectResources,
}: SubjectsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(subjects[0]?.id ?? "");
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [newTopicNote, setNewTopicNote] = useState("");
  const [subjectModal, setSubjectModal] = useState<{
    open: boolean;
    editing?: SubjectItem;
  }>({ open: false });
  const [mockModalOpen, setMockModalOpen] = useState(false);

  useEffect(() => {
    if (!subjects.some((s) => s.id === selectedId)) {
      setSelectedId(subjects[0]?.id ?? "");
    }
  }, [subjects, selectedId]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === selectedId) ?? subjects[0] ?? null,
    [subjects, selectedId],
  );

  const benchmarkOptions = useMemo(() => {
    const list: Array<{
      key: string;
      label: string;
      univ: University;
      major: University["majors"][number];
      latestStat: University["majors"][number]["stats"][number] | null;
    }> = [];
    for (const univ of universities) {
      for (const major of univ.majors) {
        const latestStat =
          major.stats.length > 0
            ? [...major.stats].sort((a, b) => b.year - a.year)[0] ?? null
            : null;
        list.push({
          key: `${univ.id}::${major.id}`,
          label: `${univ.shortName} · ${major.code} ${major.name}`,
          univ,
          major,
          latestStat,
        });
      }
    }
    return list;
  }, [universities]);

  const [selectedBenchmarkKey, setSelectedBenchmarkKey] = useState<string>("");

  useEffect(() => {
    if (!activeGoal) return;
    const targetKey = `${activeGoal.universityId}::${activeGoal.majorId}`;
    if (benchmarkOptions.some((b) => b.key === targetKey)) {
      setSelectedBenchmarkKey(targetKey);
    }
  }, [activeGoal, benchmarkOptions]);

  useEffect(() => {
    if (benchmarkOptions.length === 0) {
      setSelectedBenchmarkKey("");
      return;
    }
    if (benchmarkOptions.some((b) => b.key === selectedBenchmarkKey)) return;
    const goalKey = activeGoal
      ? `${activeGoal.universityId}::${activeGoal.majorId}`
      : "";
    const preferred =
      benchmarkOptions.find((b) => b.key === goalKey) ??
      benchmarkOptions.find((b) => b.univ.targetLevel === "target") ??
      benchmarkOptions[0];
    setSelectedBenchmarkKey(preferred.key);
  }, [benchmarkOptions, selectedBenchmarkKey, activeGoal]);

  const primaryTargetInfo = useMemo(
    () => benchmarkOptions.find((b) => b.key === selectedBenchmarkKey) ?? benchmarkOptions[0] ?? null,
    [benchmarkOptions, selectedBenchmarkKey],
  );

  const summary = useMemo(() => {
    const totalTarget = subjects.reduce((acc, s) => acc + s.targetScore, 0);
    const totalFull = subjects.reduce((acc, s) => acc + s.fullScore, 0);
    const allTopics = subjects.flatMap((s) => s.topics);
    const masteredCount = allTopics.filter((t) => t.status === "mastered").length;
    const overallProgress =
      allTopics.length > 0 ? Math.round((masteredCount / allTopics.length) * 100) : 0;
    const totalMocks = subjects.reduce((acc, s) => acc + s.mockExams.length, 0);
    return {
      totalTarget,
      totalFull,
      masteredCount,
      totalTopics: allTopics.length,
      overallProgress,
      totalMocks,
    };
  }, [subjects]);

  const handleSyncFromTarget = () => {
    const major = primaryTargetInfo?.major;
    if (!primaryTargetInfo || !major) {
      onChangeSubjects(subjects, "请先在院校总览中为目标院校添加至少一个专业");
      return;
    }

    const candidates: Array<{ category: SubjectCategory; raw: string; full: number; defaultTarget: number; color: string }> = [
      { category: "政治", raw: major.examPolitics, full: 100, defaultTarget: 72, color: "#e11d48" },
      { category: "英语", raw: major.examEnglish, full: 100, defaultTarget: 78, color: "#0284c7" },
      { category: "数学", raw: major.examMath, full: 150, defaultTarget: 125, color: "#4f46e5" },
      { category: "专业课", raw: major.examMajor, full: 150, defaultTarget: 115, color: "#059669" },
    ];

    const updated = [...subjects];
    candidates.forEach((cand, idx) => {
      const parsed = splitSubjectCodeAndName(cand.raw, `0${idx + 1}`);
      const existIdx = updated.findIndex((s) => s.category === cand.category);
      if (existIdx >= 0) {
        updated[existIdx] = {
          ...updated[existIdx],
          code: parsed.code,
          name: parsed.name,
        };
      } else {
        updated.push({
          id: generateId("sub"),
          code: parsed.code,
          name: parsed.name,
          category: cand.category,
          fullScore: cand.full,
          targetScore: cand.defaultTarget,
          stage: "基础",
          color: cand.color,
          topics: [],
          mockExams: [],
        });
      }
    });
    onChangeSubjects(
      updated,
      `已同步「${primaryTargetInfo.univ.name} · ${major.name}」的初试科目`,
    );
  };

  const handleChangeStage = (subjectId: string, stage: StudyStage) => {
    const next = subjects.map((s) => (s.id === subjectId ? { ...s, stage } : s));
    onChangeSubjects(next, `已切换阶段为「${stage}」`);
  };

  const handleCycleTopicStatus = (subjectId: string, topicId: string) => {
    const next = subjects.map((s) => {
      if (s.id !== subjectId) return s;
      return {
        ...s,
        topics: s.topics.map((t) =>
          t.id === topicId ? { ...t, status: NEXT_TOPIC_STATUS[t.status] } : t,
        ),
      };
    });
    onChangeSubjects(next);
  };

  const handleAddTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubject || !newTopicTitle.trim()) return;
    const next = subjects.map((s) =>
      s.id === activeSubject.id
        ? {
            ...s,
            topics: [
              ...s.topics,
              {
                id: generateId("top"),
                title: newTopicTitle.trim(),
                status: "todo" as TopicStatus,
                note: newTopicNote.trim(),
              },
            ],
          }
        : s,
    );
    setNewTopicTitle("");
    setNewTopicNote("");
    onChangeSubjects(next, "已添加章节知识点");
  };

  const handleDeleteTopic = (subjectId: string, topicId: string) => {
    const next = subjects.map((s) =>
      s.id === subjectId
        ? { ...s, topics: s.topics.filter((t) => t.id !== topicId) }
        : s,
    );
    onChangeSubjects(next, "已删除知识点");
  };

  const sortedMockExams = useMemo(() => {
    if (!activeSubject) return [];
    return [...activeSubject.mockExams].sort((a, b) => b.date.localeCompare(a.date));
  }, [activeSubject]);

  const handleAddMockExam = (record: MockExamRecord) => {
    if (!activeSubject) return;
    const next = subjects.map((s) =>
      s.id === activeSubject.id
        ? { ...s, mockExams: [record, ...s.mockExams] }
        : s,
    );
    setMockModalOpen(false);
    onChangeSubjects(next, `已记录模考成绩：${record.score} 分`);
  };

  const handleDeleteMockExam = (subjectId: string, mockId: string) => {
    const next = subjects.map((s) =>
      s.id === subjectId
        ? { ...s, mockExams: s.mockExams.filter((m) => m.id !== mockId) }
        : s,
    );
    onChangeSubjects(next, "已删除模考记录");
  };

  const lineDiff =
    primaryTargetInfo?.latestStat?.retestScore !== null &&
    primaryTargetInfo?.latestStat?.retestScore !== undefined
      ? summary.totalTarget - primaryTargetInfo.latestStat.retestScore
      : null;

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题与联动操作 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">考试科目与刷题台账</h1>
          <p className="mt-1 text-sm text-slate-500">
            拆解各科核心章节进度、目标分数分配，并持续追踪历年真题与模考得分走势
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {primaryTargetInfo?.major && (
            <button
              type="button"
              onClick={handleSyncFromTarget}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              同步「{primaryTargetInfo.univ.shortName}」初试科目
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubjectModal({ open: true })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            新增科目
          </button>
        </div>
      </div>

      {/* 顶部联动目标总分 KPI */}
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/80 to-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-indigo-700">个人目标总分</span>
            <Target className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900">{summary.totalTarget}</span>
            <span className="text-xs text-slate-500">/ {summary.totalFull} 分</span>
          </div>
          {benchmarkOptions.length > 0 && (
            <div className="mt-2 space-y-1">
              <div className="flex items-center gap-1">
                <Link2 className="h-3 w-3 shrink-0 text-indigo-600" />
                <select
                  aria-label="选择对标院校专业"
                  value={primaryTargetInfo?.key ?? ""}
                  onChange={(e) => setSelectedBenchmarkKey(e.target.value)}
                  className="w-full truncate rounded-lg border border-indigo-100 bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 focus:border-indigo-400 focus:outline-none"
                >
                  {benchmarkOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      对标：{opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {primaryTargetInfo?.latestStat && lineDiff !== null && (
                <div className="text-[11px] font-medium text-indigo-700">
                  {primaryTargetInfo.latestStat.year} 复试线{" "}
                  {primaryTargetInfo.latestStat.retestScore} 分（
                  <strong className={lineDiff >= 0 ? "text-emerald-700" : "text-rose-600"}>
                    {lineDiff >= 0 ? `+${lineDiff}` : lineDiff} 分
                  </strong>
                  ）
                </div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">核心章节掌握率</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900">{summary.overallProgress}%</span>
            <span className="text-xs text-slate-400">
              {summary.masteredCount} / {summary.totalTopics} 章节
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${summary.overallProgress}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">已录真题 / 模考套数</span>
            <FileCheck2 className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {summary.totalMocks}
            <span className="ml-1 text-xs font-normal text-slate-400">套成绩记录</span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400">保持限时整卷实战训练</div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">当前备考科目</span>
            <BookOpen className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {subjects.length}
            <span className="ml-1 text-xs font-normal text-slate-400">门科目</span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-400">点击左侧科目可细化章节与真题</div>
        </div>
      </div>

      {/* 主体双栏：左侧科目卡片列表 + 右侧科目详情工作台 */}
      {subjects.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">尚未添加任何考试科目</p>
          <button
            type="button"
            onClick={() => setSubjectModal({ open: true })}
            className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            新增第一门科目
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 左侧科目列 */}
          <div className="space-y-3 lg:col-span-4">
            {subjects.map((sub) => {
              const active = activeSubject?.id === sub.id;
              const pct = calcMasteryPct(sub);
              const latestMock = sub.mockExams[0];
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedId(sub.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    active
                      ? "border-indigo-500 bg-white shadow-sm ring-2 ring-indigo-100"
                      : "border-slate-200/90 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold text-white"
                        style={{ backgroundColor: sub.color }}
                      >
                        {sub.code}
                      </span>
                      <div>
                        <div className="text-sm font-bold text-slate-900">{sub.name}</div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {sub.category} · 目标 {sub.targetScore}/{sub.fullScore} 分
                        </div>
                      </div>
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {sub.stage}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                    <span>章节掌握度 {pct}%</span>
                    <span>
                      {latestMock
                        ? `最近模考 ${latestMock.score}/${latestMock.fullScore}`
                        : "暂无模考"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: sub.color }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* 右侧科目工作区 */}
          {activeSubject && (
            <div className="space-y-5 lg:col-span-8">
              {/* 科目头卡片 */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-xl font-mono text-sm font-bold text-white"
                      style={{ backgroundColor: activeSubject.color }}
                    >
                      {activeSubject.code}
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{activeSubject.name}</h2>
                      <p className="text-xs text-slate-500">
                        科目分类：{activeSubject.category} · 满分 {activeSubject.fullScore} 分 ·
                        个人目标 <strong className="text-indigo-700">{activeSubject.targetScore} 分</strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
                      {STUDY_STAGES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleChangeStage(activeSubject.id, st)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                            activeSubject.stage === st
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-white"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>

                    {onSearchSubjectResources && (
                      <button
                        type="button"
                        onClick={() => {
                          const query = `${activeSubject.code ? `${activeSubject.code} ` : ""}${activeSubject.name}`.trim();
                          const school =
                            activeSubject.category === "专业课"
                              ? primaryTargetInfo?.univ.name
                              : undefined;
                          onSearchSubjectResources(query, school);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                        title="去全网搜索本科目近年真题与学习资料"
                      >
                        <Search className="h-3.5 w-3.5" />
                        搜真题 / 资料
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSubjectModal({ open: true, editing: activeSubject })}
                      className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                      title="编辑科目"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteSubject(activeSubject)}
                      className="rounded-xl border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                      title="删除科目"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* 章节知识点清单 */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      核心章节与知识树（{calcMasteryPct(activeSubject)}%）
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      点击左侧状态徽章可快速循环切换：未开始 → 复习中 → 已掌握
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {activeSubject.topics.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                      暂无章节记录，请在下方快速添加核心复习章节。
                    </div>
                  ) : (
                    activeSubject.topics.map((topic) => {
                      const meta = TOPIC_STATUS_META[topic.status];
                      const StatusIcon = meta.icon;
                      return (
                        <div
                          key={topic.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleCycleTopicStatus(activeSubject.id, topic.id)}
                              className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-85 ${meta.badgeClass}`}
                            >
                              <StatusIcon className="h-3.5 w-3.5" />
                              {meta.label}
                            </button>
                            <div className="min-w-0">
                              <div
                                className={`truncate text-sm font-medium ${
                                  topic.status === "mastered"
                                    ? "text-slate-500 line-through"
                                    : "text-slate-800"
                                }`}
                              >
                                {topic.title}
                              </div>
                              {topic.note && (
                                <div className="truncate text-xs text-slate-400">{topic.note}</div>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteTopic(activeSubject.id, topic.id)}
                            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="删除章节"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleAddTopic}
                  className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5"
                >
                  <input
                    value={newTopicTitle}
                    onChange={(e) => setNewTopicTitle(e.target.value)}
                    placeholder="添加新章节 / 考点（如：无穷级数收敛判别法）"
                    className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                  <input
                    value={newTopicNote}
                    onChange={(e) => setNewTopicNote(e.target.value)}
                    placeholder="备注（可选）"
                    className="w-44 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    添加章节
                  </button>
                </form>
              </div>

              {/* 真题与模考成绩记录 */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-indigo-600" />
                    <h3 className="text-base font-bold text-slate-900">真题与模拟考成绩台账</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMockModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    记录模考成绩
                  </button>
                </div>

                {activeSubject.mockExams.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                    暂无真题或模拟考记录，点击右上角「记录模考成绩」开始跟踪成绩曲线。
                  </div>
                ) : (
                  <>
                    {/* 平均分/最高分汇总 */}
                    <div className="mt-3 grid grid-cols-3 gap-3">
                      {(() => {
                        const scores = activeSubject.mockExams.map((m) => m.score);
                        const avg = Math.round(
                          scores.reduce((a, b) => a + b, 0) / scores.length,
                        );
                        const max = Math.max(...scores);
                        return (
                          <>
                            <div className="rounded-xl bg-slate-50 p-3">
                              <div className="text-[11px] text-slate-500">模考平均分</div>
                              <div className="mt-0.5 text-lg font-bold text-slate-900">
                                {avg} 分
                              </div>
                            </div>
                            <div className="rounded-xl bg-slate-50 p-3">
                              <div className="text-[11px] text-slate-500">历史最高分</div>
                              <div className="mt-0.5 text-lg font-bold text-emerald-700">
                                {max} 分
                              </div>
                            </div>
                            <div className="rounded-xl bg-slate-50 p-3">
                              <div className="text-[11px] text-slate-500">距目标分差值</div>
                              <div className="mt-0.5 flex items-center gap-1 text-lg font-bold text-indigo-700">
                                <Award className="h-4 w-4" />
                                {avg - activeSubject.targetScore >= 0
                                  ? `+${avg - activeSubject.targetScore}`
                                  : avg - activeSubject.targetScore}{" "}
                                分
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="mt-4 space-y-2.5">
                      {sortedMockExams.map((m) => {
                        const pct = Math.min(100, Math.round((m.score / m.fullScore) * 100));
                        const reached = m.score >= activeSubject.targetScore;
                        return (
                          <div
                            key={m.id}
                            className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-slate-900">
                                  {m.title}
                                </span>
                                <span className="rounded bg-white px-2 py-0.5 text-[11px] text-slate-500">
                                  {m.date} · 用时 {m.durationMin} 分钟
                                </span>
                              </div>
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
                                    reached
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-indigo-50 text-indigo-700"
                                  }`}
                                >
                                  {m.score} / {m.fullScore} 分
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMockExam(activeSubject.id, m.id)}
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full ${
                                  reached ? "bg-emerald-500" : "bg-indigo-500"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            {m.note && (
                              <div className="mt-2 text-xs text-slate-500">复盘：{m.note}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 新增/编辑科目弹窗 */}
      {subjectModal.open && (
        <SubjectFormModal
          initial={subjectModal.editing}
          onClose={() => setSubjectModal({ open: false })}
          onSave={(item) => {
            const exists = subjects.some((s) => s.id === item.id);
            const next = exists
              ? subjects.map((s) => (s.id === item.id ? item : s))
              : [...subjects, item];
            setSubjectModal({ open: false });
            setSelectedId(item.id);
            onChangeSubjects(next, exists ? `已更新科目 ${item.name}` : `已新增科目 ${item.name}`);
          }}
        />
      )}

      {/* 新增真题模考成绩弹窗 */}
      {mockModalOpen && activeSubject && (
        <MockExamFormModal
          subjectName={activeSubject.name}
          defaultFullScore={activeSubject.fullScore}
          onClose={() => setMockModalOpen(false)}
          onSave={handleAddMockExam}
        />
      )}
    </div>
  );
}

function SubjectFormModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: SubjectItem;
  onClose: () => void;
  onSave: (item: SubjectItem) => void;
}) {
  useModalEscape(onClose);
  const [code, setCode] = useState(initial?.code ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<SubjectCategory>(initial?.category ?? "专业课");
  const [fullScore, setFullScore] = useState(String(initial?.fullScore ?? 150));
  const [targetScore, setTargetScore] = useState(String(initial?.targetScore ?? 115));
  const [stage, setStage] = useState<StudyStage>(initial?.stage ?? "基础");
  const [color, setColor] = useState(initial?.color ?? SUBJECT_COLORS[0]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      id: initial?.id ?? generateId("sub"),
      code: code.trim() || "000",
      name: name.trim(),
      category,
      fullScore: Math.max(10, Number.parseInt(fullScore, 10) || 100),
      targetScore: Math.max(0, Number.parseInt(targetScore, 10) || 70),
      stage,
      color,
      topics: initial?.topics ?? [],
      mockExams: initial?.mockExams ?? [],
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-bold text-slate-900">
            {initial ? `编辑科目 · ${initial.name}` : "新增考试科目"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3.5 px-6 py-5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">科目代码</label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="如 408"
                className={inputCls}
              />
            </div>
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-700">科目名称 *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如 计算机学科专业基础"
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">科目分类</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SubjectCategory)}
                className={inputCls}
              >
                {SUBJECT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">当前阶段</label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as StudyStage)}
                className={inputCls}
              >
                {STUDY_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">满分</label>
              <input
                type="number"
                value={fullScore}
                onChange={(e) => setFullScore(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">目标分数</label>
              <input
                type="number"
                value={targetScore}
                onChange={(e) => setTargetScore(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">标识色</label>
            <div className="mt-1.5 flex items-center gap-2">
              {SUBJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-6 w-6 rounded-full ${
                    color === c ? "ring-2 ring-slate-900 ring-offset-2" : ""
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存科目
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function MockExamFormModal({
  subjectName,
  defaultFullScore,
  onClose,
  onSave,
}: {
  subjectName: string;
  defaultFullScore: number;
  onClose: () => void;
  onSave: (record: MockExamRecord) => void;
}) {
  useModalEscape(onClose);
  const [title, setTitle] = useState("");
  const [score, setScore] = useState("");
  const [fullScore, setFullScore] = useState(String(defaultFullScore));
  const [durationMin, setDurationMin] = useState("170");
  const [date, setDate] = useState(getTodayStr());
  const [note, setNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim() || !score.trim()) return;
    const parsedFull = Math.max(10, Number.parseFloat(fullScore) || defaultFullScore);
    const parsedScore = Number.parseFloat(score);
    if (Number.isNaN(parsedScore) || parsedScore < 0 || parsedScore > parsedFull) {
      setErrorMsg(`实得分数必须在 0 ～ ${parsedFull} 分之间`);
      return;
    }
    onSave({
      id: generateId("mock"),
      title: title.trim(),
      score: parsedScore,
      fullScore: parsedFull,
      durationMin: Math.max(1, Number.parseInt(durationMin, 10) || 120),
      date: date || getTodayStr(),
      note: note.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-bold text-slate-900">记录模考成绩 · {subjectName}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3.5 px-6 py-5">
          <div>
            <label className="text-xs font-medium text-slate-700">试卷名称 *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：2025年真题自测 / 张宇四套卷第1套"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">实得分数 *</label>
              <input
                type="number"
                step="0.5"
                required
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder="120"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">满分</label>
              <input
                type="number"
                value={fullScore}
                onChange={(e) => setFullScore(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">用时(分)</label>
              <input
                type="number"
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">模考日期</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-700">复盘总结</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="记录丢分知识点或时间分配问题..."
              className={inputCls}
            />
          </div>
          {errorMsg && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
              {errorMsg}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存成绩
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

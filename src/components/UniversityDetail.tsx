import { admissionSummary } from "../utils/universityComparison";
import {
  ArrowLeft,
  Award,
  BedDouble,
  BookOpen,
  Coins,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Languages,
  MapPin,
  Percent,
  Plus,
  RefreshCw,
  Repeat,
  Scale,
  ShieldCheck,
  Target,
  Trash2,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { admissionFacts, findProject } from "../db/admissionHistory";
import { openExternalUrl } from "../db/storage";
import { goalNeedsPlanSync } from "../db/studySeed";
import type { ActiveGoalLink } from "../types/study";
import {
  TARGET_LEVEL_META,
  type AdmissionStat,
  type Major,
  type TargetLevel,
  type University,
} from "../types/university";
import { UniversityLogo } from "./UniversityLogo";

interface UniversityDetailProps {
  onShowAdmissions: (query: string) => void;
  university: University;
  activeGoal?: ActiveGoalLink | null;
  planBusy: boolean;
  onSetPrimaryGoal?: (university: University, major: Major) => void;
  onBack: () => void;
  onNotify: (message: string) => void;
  onChangeTargetLevel: (level: TargetLevel) => void;
  onEditUniversity: () => void;
  onDeleteUniversity: () => void;
  onAddMajor: () => void;
  onEditMajor: (major: Major) => void;
  onDeleteMajor: (majorId: string) => void;
  onAddStat: (majorId: string) => void;
  onEditStat: (majorId: string, stat: AdmissionStat) => void;
  onDeleteStat: (majorId: string, statId: string) => void;
}

function getRatioBadgeClass(ratioStr: string): string {
  const num = parseFloat(ratioStr.split(":")[0]);
  if (Number.isNaN(num)) return "bg-slate-100 text-slate-700";
  if (num >= 12) return "bg-rose-50 text-rose-700 border border-rose-200";
  if (num >= 8) return "bg-amber-50 text-amber-700 border border-amber-200";
  return "bg-emerald-50 text-emerald-700 border border-emerald-200";
}

export function UniversityDetail({
  onShowAdmissions,
  university,
  activeGoal,
  planBusy,
  onSetPrimaryGoal,
  onBack,
  onNotify,
  onChangeTargetLevel,
  onEditUniversity,
  onDeleteUniversity,
  onAddMajor,
  onEditMajor,
  onDeleteMajor,
  onAddStat,
  onEditStat,
  onDeleteStat,
}: UniversityDetailProps) {
  const [policiesOpen, setPoliciesOpen] = useState(university.majors.length === 0);
  const goalId = activeGoal?.universityId === university.id ? activeGoal.majorId : undefined;
  const [selectedMajorId, setSelectedMajorId] = useState(goalId);
  useEffect(() => setSelectedMajorId(goalId), [goalId]);
  const activeMajor = university.majors.find((major) => major.id === selectedMajorId)
    ?? university.majors.find((major) => major.id === goalId) ?? university.majors[0];

  const project = activeMajor && findProject(university.name, activeMajor);
  const isCurrentGoalMajor = Boolean(
    activeMajor &&
      activeGoal &&
      activeGoal.universityId === university.id &&
      activeGoal.majorId === activeMajor.id,
  );

  const needsGoalResync = useMemo(() => {
    if (!isCurrentGoalMajor || !activeMajor || !activeGoal) return false;
    return goalNeedsPlanSync(activeGoal, university, activeMajor);
  }, [isCurrentGoalMajor, activeMajor, activeGoal, university]);

  const sortedStats = useMemo(() => {
    if (!activeMajor) return [];
    return [...activeMajor.stats].sort((a, b) => b.year - a.year);
  }, [activeMajor]);

  const latestStat = sortedStats[0];

  const copyMajor = async () => {
    if (!activeMajor) return;
    const exams = [activeMajor.examPolitics, activeMajor.examEnglish, activeMajor.examMath, activeMajor.examMajor];
    const lines = [
      `${university.name} · ${activeMajor.code} ${activeMajor.name}`,
      [activeMajor.college, activeMajor.degreeType, activeMajor.studyMode].filter(Boolean).join(" · "),
      `初试科目：${exams.filter(Boolean).join(" / ") || "未记录"}`,
      activeMajor.retestSubjects && `复试科目：${activeMajor.retestSubjects}`,
      activeMajor.referenceBooks && `参考书目：${activeMajor.referenceBooks}`,
      latestStat && `${latestStat.year} 年复试线：${latestStat.retestScore ?? "未记录"} · ${admissionSummary(latestStat)}`,
      university.admissionGuideUrl || university.officialUrl,
      "以院校最新招生简章为准。",
    ];
    try {
      await navigator.clipboard.writeText(lines.filter(Boolean).join("\n"));
      onNotify("已复制专业信息");
    } catch {
      onNotify("无法复制，请检查剪贴板权限");
    }
  };

  const policyCards = [
    {
      label: "差额复试比例",
      value: university.policy.retestRatio,
      icon: Scale,
      color: "text-indigo-600 bg-indigo-50",
    },
    {
      label: "初复试成绩占比",
      value: university.policy.scoreWeight,
      icon: Percent,
      color: "text-violet-600 bg-violet-50",
    },
    {
      label: "学制与学费政策",
      value: university.policy.tuitionPolicy,
      icon: Coins,
      color: "text-amber-600 bg-amber-50",
    },
    {
      label: "奖助学金体系",
      value: university.policy.scholarshipPolicy,
      icon: Award,
      color: "text-emerald-600 bg-emerald-50",
    },
    {
      label: "研究生住宿政策",
      value: university.policy.dormitoryPolicy,
      icon: BedDouble,
      color: "text-sky-600 bg-sky-50",
    },
    {
      label: "调剂与一志愿保护",
      value: university.policy.transferPolicy,
      icon: ShieldCheck,
      color: "text-teal-600 bg-teal-50",
    },
    {
      label: "跨考与同等学力要求",
      value: university.policy.crossMajorPolicy,
      icon: Repeat,
      color: "text-orange-600 bg-orange-50",
    },
    {
      label: "外语 / 四六级要求",
      value: university.policy.englishRequirement,
      icon: Languages,
      color: "text-rose-600 bg-rose-50",
    },
  ];

  const maxScoreForBar = useMemo(() => {
    const scores = sortedStats.map((s) => s.retestScore ?? 0);
    return Math.max(420, ...scores);
  }, [sortedStats]);

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部返回与快捷操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          返回院校总览
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {/* 志愿梯队快捷切换 */}
          <div className="flex flex-wrap items-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            {(["target", "reach", "safety", "none"] as TargetLevel[]).map((level) => {
              const meta = TARGET_LEVEL_META[level];
              const active = university.targetLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => onChangeTargetLevel(level)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onEditUniversity}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <Edit3 className="h-4 w-4 text-slate-500" />
            编辑院校与政策
          </button>

          <button
            type="button"
            onClick={onDeleteUniversity}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-600 shadow-xs transition hover:bg-rose-50"
            title="删除该院校"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 院校头部概览卡片 */}
      <div className="study-panel mt-4 p-5">
        {needsGoalResync && activeMajor && onSetPrimaryGoal && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900">
            <span>
              检测到当前主目标「{activeMajor.code} {activeMajor.name}」的考试科目或复试线信息已变动，建议同步更新学习规划。
            </span>
            <button
              type="button"
              disabled={planBusy}
              onClick={() => onSetPrimaryGoal(university, activeMajor)}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {planBusy ? "正在同步规划…" : "同步学习规划"}
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <UniversityLogo
              name={university.name}
              shortName={university.shortName}
              logoUrl={university.logoUrl}
              badgeColor={university.badgeColor}
              size="lg"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold text-slate-900">{university.name}</h1>
                {university.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  {university.province} · {university.city}（{university.regionZone}）
                </span>
                <span className="text-slate-300">|</span>
                <span>更新于 {university.updatedAt}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {university.officialUrl && (
              <button
                type="button"
                onClick={() => openExternalUrl(university.officialUrl)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <Globe className="h-3.5 w-3.5 text-indigo-600" />
                研招网官网
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </button>
            )}
            {university.admissionGuideUrl && (
              <button
                type="button"
                onClick={() => openExternalUrl(university.admissionGuideUrl)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                <FileText className="h-3.5 w-3.5" />
                招生简章入口
                <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="view-switch school-switch mt-4" role="group" aria-label="院校详情视图">
        <button type="button" className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold"
          aria-pressed={!policiesOpen} onClick={() => setPoliciesOpen(false)}>
          <BookOpen size={15} />专业与报录比
        </button>
        <button type="button" className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold"
          aria-pressed={policiesOpen} onClick={() => setPoliciesOpen(true)}>
          <Scale size={15} />院校政策
        </button>
      </div>

      {/* 区块一：院校考研政策全景 */}
      <section hidden={!policiesOpen} className="mt-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">院校考研政策全景</h2>
            <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500 sm:block">
              复试规则 · 学费奖助 · 住宿与保护
            </span>
          </div>
          <button
            type="button"
            onClick={onEditUniversity}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            <Edit3 className="h-3.5 w-3.5" />
            编辑政策明细
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-4">
          {policyCards.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="study-panel p-4"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${item.color}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-500">{item.label}</span>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-800">
                  {item.value || "暂未录入"}
                </p>
              </div>
            );
          })}
        </div>

        {university.policy.specialNotes && (
          <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-xs leading-relaxed text-indigo-900">
            <span className="font-semibold">补充政策与个人调研备注：</span>
            {university.policy.specialNotes}
          </div>
        )}
      </section>

      {/* 区块二：目标专业、考试科目与历年报录比 */}
      <section hidden={policiesOpen} className="mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">招生专业</h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
              共 {university.majors.length} 个专业
            </span>
          </div>
          <button
            type="button"
            onClick={() => onShowAdmissions(university.name)}
            className="rounded-xl border border-indigo-200 px-3 py-2 text-sm font-semibold text-indigo-600"
          >查本校招录数据</button>
          <button type="button"
            onClick={onAddMajor}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            新增目标专业
          </button>
        </div>

        {/* 专业切换 Tab */}
        {university.majors.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center">
            <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">尚未添加任何专业</p>
            <button
              type="button"
              onClick={onAddMajor}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              添加第一个考研专业
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {university.majors.map((m) => {
                const active = activeMajor?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedMajorId(m.id)}
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                      active
                        ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-mono text-xs opacity-80">{m.code}</span>
                    <span>{m.name}{university.majors.some(v => v.id !== m.id && v.code === m.code) && ` · ${m.college} · ${m.studyMode}`}</span>
                    {m.id === goalId && <Target aria-label="主目标" size={14} />}
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {m.degreeType}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeMajor && (
              <div className="study-panel p-4 sm:p-5">
                {/* 专业头部与编辑操作 */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-semibold text-white">
                        {activeMajor.code}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900">{activeMajor.name}</h3>
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                        {activeMajor.degreeType} · {activeMajor.studyMode}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>招生学院：{activeMajor.college}</span>
                      <span>·</span>
                      <span>学制：{activeMajor.duration}</span>
                      <span>·</span>
                      <span>学费：{activeMajor.tuition}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => void copyMajor()}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100">
                      <Copy size={14} />复制专业信息
                    </button>
                    {onSetPrimaryGoal && (
                      <button
                        type="button"
                        disabled={planBusy}
                        onClick={() => onSetPrimaryGoal(university, activeMajor)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          isCurrentGoalMajor
                            ? "border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                            : "bg-indigo-600 text-white shadow-xs hover:bg-indigo-700"
                        }`}
                      >
                        {planBusy ? "正在同步规划…" : isCurrentGoalMajor ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5" />
                            当前主目标 · 重新同步规划
                          </>
                        ) : (
                          <>
                            <Target className="h-3.5 w-3.5" />
                            设为主目标并同步规划
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditMajor(activeMajor)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      编辑专业
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMajor(activeMajor.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 初试四门科目 + 复试与参考书 */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { title: "思想政治理论", val: activeMajor.examPolitics },
                    { title: "外国语", val: activeMajor.examEnglish },
                    { title: "业务课一（数学/联考）", val: activeMajor.examMath },
                    { title: "业务课二（专业课）", val: activeMajor.examMajor },
                  ].map((sub) => (
                    <div
                      key={sub.title}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
                    >
                      <div className="text-[11px] font-semibold text-slate-400">{sub.title}</div>
                      <div className="mt-1 text-sm font-semibold text-slate-800">
                        {sub.val || "未填写"}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                    <span className="font-semibold text-slate-900">复试考核科目：</span>
                    {activeMajor.retestSubjects || "暂未记录"}
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                    <span className="font-semibold text-slate-900">参考书目与复习提示：</span>
                    {activeMajor.referenceBooks || activeMajor.notes || "暂未记录"}
                  </div>
                </div>

                {/* 历年招录与报录比板块 */}
                <div className="mt-6 border-t border-slate-100 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-indigo-600" />
                      <h4 className="text-base font-bold text-slate-900">历年招录数据与报录比</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddStat(activeMajor.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新增年份数据
                    </button>
                  </div>

                  {project && <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 text-xs">
                    {project.years.map(row => (
                      <div key={row.source.year} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                        <b>{row.source.year} 校方公示</b>
                        {admissionFacts(row).map(([k,v]) => <span key={k}>{k} {v} 人</span>)}
                        <button type="button" className="text-indigo-600" onClick={() => void openExternalUrl(row.source.url)}>{row.source.label} ↗</button>
                        {row.source.planUrl && <button type="button" className="text-indigo-600" onClick={() => void openExternalUrl(row.source.planUrl!)}>招生计划 ↗</button>}
                      </div>
                    ))}
                  </div>}

                  {/* 最新年份速览条 */}
                  {latestStat && (
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                        <div className="text-[11px] text-indigo-600">
                          {latestStat.year} 报考与录取
                        </div>
                        <div className="mt-0.5 text-xl font-bold text-indigo-900">
                          {admissionSummary(latestStat)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="text-[11px] text-slate-500">
                          {latestStat.year} 复试分数线
                        </div>
                        <div className="mt-0.5 text-xl font-bold text-slate-900">
                          {latestStat.retestScore ?? "—"}
                          <span className="ml-1 text-xs font-normal text-slate-400">分</span>
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="text-[11px] text-slate-500">统考录取 / 推免</div>
                        <div className="mt-0.5 text-xl font-bold text-slate-900">
                          {latestStat.admitted ?? "—"}
                          <span className="mx-1 text-sm font-normal text-slate-400">/</span>
                          <span className="text-base font-semibold text-slate-600">
                            {latestStat.exemptAdmitted ?? "—"}
                          </span>
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <UserCheck className="h-3 w-3" />
                          拟录均分 / 最低分
                        </div>
                        <div className="mt-0.5 text-xl font-bold text-slate-900">
                          {latestStat.avgAdmitScore ?? "—"}
                          <span className="mx-1 text-sm font-normal text-slate-400">/</span>
                          <span className="text-base font-semibold text-slate-600">
                            {latestStat.minAdmitScore ?? "—"}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 历年报录比数据表格 */}
                  {sortedStats.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                      暂无该专业的历年招录与报录比数据，点击右上角「新增年份数据」即可录入。
                    </div>
                  ) : (
                    <>
                      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                              <th className="px-3.5 py-2.5 font-semibold">年份</th>
                              <th className="px-3.5 py-2.5 font-semibold">报考人数</th>
                              <th className="px-3.5 py-2.5 font-semibold">统考录取</th>
                              <th className="px-3.5 py-2.5 font-semibold">推免人数</th>
                              <th className="px-3.5 py-2.5 font-semibold">报录比</th>
                              <th className="px-3.5 py-2.5 font-semibold">进复试</th>
                              <th className="px-3.5 py-2.5 font-semibold">复试线</th>
                              <th className="px-3.5 py-2.5 font-semibold">最低 / 均分</th>
                              <th className="px-3.5 py-2.5 font-semibold">单科线</th>
                              <th className="px-3.5 py-2.5 font-semibold">备注</th>
                              <th className="px-3.5 py-2.5 text-right font-semibold">操作</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {sortedStats.map((s) => (
                              <tr key={s.id} className="hover:bg-slate-50/70">
                                <td className="px-3.5 py-2.5 font-bold text-slate-900">
                                  {s.year}
                                </td>
                                <td className="px-3.5 py-2.5 text-slate-700">
                                  {s.applicants ?? "—"}
                                </td>
                                <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                                  {s.admitted ?? "—"}
                                </td>
                                <td className="px-3.5 py-2.5 text-slate-600">
                                  {s.exemptAdmitted ?? "—"}
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <span
                                    className={`inline-block rounded-md px-2 py-0.5 font-semibold ${getRatioBadgeClass(
                                      s.applyAdmitRatio,
                                    )}`}
                                  >
                                    {s.applyAdmitRatio || "—"}
                                  </span>
                                </td>
                                <td className="px-3.5 py-2.5 text-slate-700">
                                  {s.retestEnterCount ?? "—"}
                                </td>
                                <td className="px-3.5 py-2.5 font-semibold text-indigo-700">
                                  {s.retestScore ?? "—"}
                                </td>
                                <td className="px-3.5 py-2.5 text-slate-700">
                                  {s.minAdmitScore ?? "—"} / {s.avgAdmitScore ?? "—"}
                                </td>
                                <td className="px-3.5 py-2.5 text-slate-600">
                                  {s.singleSubjectLine || "—"}
                                </td>
                                <td className="max-w-[200px] truncate px-3.5 py-2.5 text-slate-500" title={s.notes}>
                                  {s.notes || "—"}
                                </td>
                                <td className="px-3.5 py-2.5 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => onEditStat(activeMajor.id, s)}
                                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                                      title="编辑该年份记录"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteStat(activeMajor.id, s.id)}
                                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                      title="删除该年份记录"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* 轻量级复试线趋势对比条 */}
                      <div className="mt-4 rounded-xl bg-slate-50 p-4">
                        <div className="mb-2.5 text-xs font-semibold text-slate-600">
                          历年复试总分线对比趋势
                        </div>
                        <div className="space-y-2">
                          {sortedStats.map((s) => {
                            const score = s.retestScore ?? 0;
                            const pct = score > 0 ? Math.min(100, Math.round((score / maxScoreForBar) * 100)) : 0;
                            return (
                              <div key={s.id} className="flex items-center gap-3 text-xs">
                                <span className="w-12 shrink-0 font-semibold text-slate-700">
                                  {s.year}年
                                </span>
                                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="w-28 shrink-0 text-right font-medium text-slate-700">
                                  {score > 0 ? `${score}分` : "未填"} · {s.applyAdmitRatio || "—"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

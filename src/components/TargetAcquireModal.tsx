import { errorMessage } from "../utils/errorMessage";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Loader2,
  Search,
  Settings2,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  POPULAR_MAJOR_SUGGESTIONS,
  searchCatalogUniversities,
} from "../db/chinaUniversityCatalog";
import { getUniversityMajorRecords } from "../db/universityMajorDb";
import { projectStats, schoolProjects } from "../db/admissionHistory";
import { generateId, openExternalUrl } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import type { AiConfig } from "../types/study";
import type { DegreeType, RegionZone, University } from "../types/university";
import { acquireTargetUniversityInfo, type AcquireSourceMode } from "../utils/aiClient";
import { isAiReady } from "../utils/aiConfig";
import { UniversityLogo } from "./UniversityLogo";

export interface TargetApplyOptions {
  university: University;
  setAsPrimaryGoal: boolean;
  safetyMargin: number;
  regenerateTodayBlocks: boolean;
}

interface TargetAcquireModalProps {
  aiConfig: AiConfig;
  onOpenAiConfig: () => void;
  onApply: (options: TargetApplyOptions) => Promise<void> | void;
  onClose: () => void;
}

const SOURCE_BADGE: Record<
  AcquireSourceMode,
  { label: string; cls: string; tip: string }
> = {
  offline_rule: {
    label: "离线高校库 + 专业规则库组装",
    cls: "bg-sky-50 text-sky-700 border-sky-200",
    tip: "基础校情来自内置全国高校索引，初复试科目按学科门类匹配。可选择校方公示项目导入历年数据，未收录的分数留空。",
  },
  ai_knowledge: {
    label: "AI 智能补全（建议对照官网核准）",
    cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
    tip: "已结合大模型补全自命题科目、复试细节与政策框架；请务必对照研招网最新专业目录确认。",
  },
  guide_ai: {
    label: "官网简章 AI 提取 · 待核对",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    tip: "基于你粘贴的官网简章原文自动抽取结构化字段，可微调后保存。",
  },
};

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

export function TargetAcquireModal({
  aiConfig,
  onOpenAiConfig,
  onApply,
  onClose,
}: TargetAcquireModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);

  const [step, setStep] = useState<1 | 2>(1);
  const [universityName, setUniversityName] = useState("");
  const [majorQuery, setMajorQuery] = useState("");
  const [degreePref, setDegreePref] = useState<"auto" | DegreeType>("auto");
  const [showGuideBox, setShowGuideBox] = useState(false);
  const [rawGuideText, setRawGuideText] = useState("");
  const [acquiring, setAcquiring] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [draftUniv, setDraftUniv] = useState<University | null>(null);
  const [projectKey, setProjectKey] = useState("");
  const [lineYear, setLineYear] = useState(String(new Date().getFullYear()));
  const [line, setLine] = useState("");
  const [sourceMode, setSourceMode] = useState<AcquireSourceMode>("offline_rule");
  const [warnings, setWarnings] = useState<string[]>([]);

  const [setAsPrimaryGoal, setSetAsPrimaryGoal] = useState(true);
  const [safetyMargin, setSafetyMargin] = useState(15);
  const [regenerateTodayBlocks, setRegenerateTodayBlocks] = useState(true);

  const aiReady = useMemo(() => isAiReady(aiConfig), [aiConfig]);
  const suggestions = useMemo(
    () => searchCatalogUniversities(universityName, 8),
    [universityName],
  );

  const handleAcquire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!universityName.trim() || !majorQuery.trim()) {
      setErrorMsg("请输入你的意向院校名称和目标专业（或专业代码）。");
      return;
    }
    setErrorMsg(null);
    setAcquiring(true);
    try {
      const result = await acquireTargetUniversityInfo(
        {
          universityName: universityName.trim(),
          majorQuery: majorQuery.trim(),
          degreeType: degreePref === "auto" ? undefined : degreePref,
          rawGuideText: rawGuideText.trim() || undefined,
        },
        aiConfig,
      );
      setDraftUniv(result.university);
      setProjectKey("");
      setLine("");
      setSourceMode(result.sourceMode);
      setWarnings(result.warnings);
      setStep(2);
    } catch (error) {
      setErrorMsg(errorMessage("获取目标院校信息失败", error));
    } finally {
      setAcquiring(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!draftUniv || !draftMajor) return;
    if (!project && line && (!/^\d{4}$/.test(lineYear) || Number(lineYear) < 1900 || !Number.isInteger(Number(line)) || Number(line) < 1 || Number(line) > 500)) {
      setErrorMsg("请填写四位年份和 1 至 500 的复试线。");
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      const major = { ...draftMajor };
      if (project) {
        const record = getUniversityMajorRecords(project.school).find(r => r.majorCode === project.code);
        major.code = project.code;
        major.name = project.name;
        major.college = project.college;
        major.studyMode = project.mode;
        major.degreeType = record?.degreeType ?? major.degreeType;
        major.stats = projectStats(project, major.id, () => generateId("stat"));
      } else if (!latestStat && line) {
        major.stats = [{
          id: generateId("stat"), majorId: major.id, year: Number(lineYear), retestScore: Number(line),
          applicants: null, admitted: null, exemptAdmitted: null, applyAdmitRatio: "", retestEnterCount: null,
          minAdmitScore: null, avgAdmitScore: null, singleSubjectLine: "", notes: "手动填写",
        }];
      }
      await onApply({
        university: { ...draftUniv, majors: [major] },
        setAsPrimaryGoal,
        safetyMargin: Math.max(0, safetyMargin),
        regenerateTodayBlocks: setAsPrimaryGoal && regenerateTodayBlocks,
      });
      onClose();
    } catch (error) {
      setErrorMsg(errorMessage("保存目标院校失败", error));
    } finally {
      setSaving(false);
    }
  };

  const draftMajor = draftUniv?.majors[0];
  const projectCode = draftMajor?.code.trim().toUpperCase();
  const projects = draftUniv && projectCode ? schoolProjects(draftUniv.name, projectCode) : [];
  const project = projects.find(item => item.key === projectKey);
  const latestStat = draftMajor?.stats[0];

  const updateMajorField = <K extends keyof NonNullable<typeof draftMajor>>(
    field: K,
    value: NonNullable<typeof draftMajor>[K],
  ) => {
    const changedProgram = field === "code" || field === "name";
    if (changedProgram) {
      setProjectKey("");
      setLine("");
    }
    setDraftUniv((prev) => {
      if (!prev || !prev.majors[0]) return prev;
      return {
        ...prev,
        majors: [{ ...prev.majors[0], [field]: value, stats: changedProgram ? [] : prev.majors[0].stats }, ...prev.majors.slice(1)],
      };
    });
  };

  const updateLatestStat = (
    patch: Partial<{ retestScore: number | null; applyAdmitRatio: string }>,
  ) => {
    setDraftUniv((prev) => {
      if (!prev || !prev.majors[0]) return prev;
      const major = prev.majors[0];
      if (major.stats.length === 0) return prev;
      const updatedStats = [{ ...major.stats[0], ...patch }, ...major.stats.slice(1)];
      return {
        ...prev,
        majors: [{ ...major, stats: updatedStats }, ...prev.majors.slice(1)],
      };
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-label="目标院校专业"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                设定意向院校与专业 · 自动获取信息并更新学习规划
              </h3>
              <p className="text-xs text-slate-500">
                {step === 1
                  ? "输入目标学校与专业，自动拉取政策、初复试科目与参考分数线"
                  : "核对获取的院校与科目信息，一键设为当前主目标并同步备考规划"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 主体 */}
        {step === 1 ? (
          <form onSubmit={handleAcquire} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {/* 引擎状态提示条 */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <Bot className={`h-4 w-4 ${aiReady ? "text-indigo-600" : "text-slate-400"}`} />
                <span>
                  当前引擎：
                  {aiReady ? (
                    <strong className="text-indigo-700">
                      {aiConfig.providerLabel} ({aiConfig.model}) + 离线全国高校库
                    </strong>
                  ) : (
                    <strong>离线全国高校索引库（573 所） + 专业规则匹配</strong>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenAiConfig}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Settings2 className="h-3 w-3 text-indigo-600" />
                {aiReady ? "调整 AI 配置" : "接入大模型 API"}
              </button>
            </div>

            {/* 意向院校 */}
            <div>
              <label className="text-xs font-semibold text-slate-700">
                1. 意向院校名称 *
              </label>
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={universityName}
                  onChange={(e) => setUniversityName(e.target.value)}
                  placeholder="输入任意院校全称或简称，如：北京邮电大学 / 上交 / 电子科大"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {suggestions.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setUniversityName(item.name)}
                    className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                      universityName === item.name
                        ? "border-indigo-400 bg-indigo-50 font-semibold text-indigo-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {item.name}
                    <span className="ml-1 text-[10px] text-slate-400">{item.province}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 意向专业 + 学位类型 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-slate-700">
                  2. 意向专业名称或 6 位专业代码 *
                </label>
                <input
                  value={majorQuery}
                  onChange={(e) => setMajorQuery(e.target.value)}
                  placeholder="如：081200 计算机科学与技术 / 金融专硕 / 法律非法学"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">学位类型</label>
                <select
                  value={degreePref}
                  onChange={(e) => setDegreePref(e.target.value as "auto" | DegreeType)}
                  className={inputCls}
                >
                  <option value="auto">自动识别</option>
                  <option value="专硕">专业学位（专硕）</option>
                  <option value="学硕">学术学位（学硕）</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {POPULAR_MAJOR_SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setMajorQuery(item)}
                  className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700"
                >
                  {item}
                </button>
              ))}
            </div>

            {/* 可选：粘贴官网简章文本 */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/50">
              <button
                type="button"
                onClick={() => setShowGuideBox((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-slate-700"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-indigo-600" />
                  粘贴目标院校招生简章 / 复试细则原文（可选，AI 模式下精准抽取）
                </span>
                {showGuideBox ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>
              {showGuideBox && (
                <div className="border-t border-slate-200/80 px-4 py-3">
                  <textarea
                    rows={4}
                    value={rawGuideText}
                    onChange={(e) => setRawGuideText(e.target.value)}
                    placeholder="从目标院校研招网复制专业目录、初复试科目、学费学制或复试成绩权重文本粘到这里，AI 会严格依据原文提取字段..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {errorMsg && (
              <p className="text-xs font-medium text-rose-600">{errorMsg}</p>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={acquiring}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
              >
                {acquiring ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {acquiring ? "正在获取并匹配规则..." : "自动获取院校数据并生成规划"}
              </button>
            </div>
          </form>
        ) : (
          draftUniv &&
          draftMajor && (
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {/* 顶部来源说明 + 官网核对直达 */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${SOURCE_BADGE[sourceMode].cls}`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {SOURCE_BADGE[sourceMode].label}
                </span>
                {draftUniv.officialUrl && (
                  <button
                    type="button"
                    onClick={() => void openExternalUrl(draftUniv.officialUrl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    打开研招官网核对
                    <ExternalLink className="h-3 w-3 text-indigo-600" />
                  </button>
                )}
              </div>

              <p className="text-xs leading-relaxed text-slate-500">
                {SOURCE_BADGE[sourceMode].tip}
              </p>

              {warnings.length > 0 && (
                <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
                  {warnings.map((w) => (
                    <div key={w} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* 院校卡片头 + 基础可编辑字段 */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex items-center gap-3">
                  <UniversityLogo
                    name={draftUniv.name}
                    shortName={draftUniv.shortName}
                    logoUrl={draftUniv.logoUrl}
                    badgeColor={draftUniv.badgeColor}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-slate-900">{draftUniv.name}</span>
                      {draftUniv.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {draftUniv.province} · {draftUniv.city}（{draftUniv.regionZone}）
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">所在省份</label>
                    <input
                      value={draftUniv.province}
                      onChange={(e) =>
                        setDraftUniv({ ...draftUniv, province: e.target.value })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">所在城市</label>
                    <input
                      value={draftUniv.city}
                      onChange={(e) =>
                        setDraftUniv({ ...draftUniv, city: e.target.value })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">考研分区</label>
                    <select
                      value={draftUniv.regionZone}
                      onChange={(e) =>
                        setDraftUniv({
                          ...draftUniv,
                          regionZone: e.target.value as RegionZone,
                        })
                      }
                      className={inputCls}
                    >
                      <option value="A区">A区</option>
                      <option value="B区">B区</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 专业与科目可编辑字段 */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="text-xs font-bold text-slate-900">
                  目标专业与初复试科目（可直接修改）
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">专业代码</label>
                    <input
                      value={draftMajor.code}
                      onChange={(e) => updateMajorField("code", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-600">专业名称</label>
                    <input
                      value={project?.name ?? draftMajor.name}
                      readOnly={!!project}
                      onChange={(e) => updateMajorField("name", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  {projects.length > 0 && <div className="sm:col-span-3">
                    <label className="text-[11px] font-semibold text-slate-600">校方公示项目 · 选择后按院系导入历年数据</label>
                    <select className={inputCls} aria-label="校方公示项目" value={projectKey}
                      onChange={e => setProjectKey(e.target.value)}>
                      <option value="">{latestStat ? "保留简章提取结果" : "暂不导入公示数据"}</option>
                      {projects.map(p => <option key={p.key} value={p.key}>
                        {p.college} · {p.mode} · {p.name} · {p.years.length} 年
                      </option>)}
                    </select>
                  </div>}
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">初试政治</label>
                    <input
                      value={draftMajor.examPolitics}
                      onChange={(e) => updateMajorField("examPolitics", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">初试外语</label>
                    <input
                      value={draftMajor.examEnglish}
                      onChange={(e) => updateMajorField("examEnglish", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">初试业务课一</label>
                    <input
                      value={draftMajor.examMath}
                      onChange={(e) => updateMajorField("examMath", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-semibold text-slate-600">
                      初试业务课二（专业课）
                    </label>
                    <input
                      value={draftMajor.examMajor}
                      onChange={(e) => updateMajorField("examMajor", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">
                      {project ? `${project.years[0].source.year} 年公示复试线` : latestStat ? `${latestStat.year} 年简章复试线` : "手填复试线（可选）"}
                    </label>
                    <div className="flex gap-1">
                      {!project && !latestStat && <input type="number" aria-label="手填复试线年份"
                        value={lineYear} onChange={e => setLineYear(e.target.value)} className={inputCls + " min-w-0"} />}
                      <input type="number" aria-label="复试线" readOnly={!!project}
                        placeholder={project ? "未公布" : "分数"}
                        value={project ? project.years[0].line ?? "" : latestStat ? latestStat.retestScore ?? "" : line}
                        onChange={e => latestStat ? updateLatestStat({ retestScore: e.target.value ? Number(e.target.value) : null })
                          : setLine(e.target.value)}
                        className={inputCls + " min-w-0"} />
                    </div>
                  </div>
                </div>
                <div className="mt-3">
                  <label className="text-[11px] font-semibold text-slate-600">复试考核形式</label>
                  <input
                    value={draftMajor.retestSubjects}
                    onChange={(e) => updateMajorField("retestSubjects", e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              {/* 实时联动规划选项 */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4">
                <div className="text-xs font-bold text-indigo-950">学习规划实时联动设置</div>
                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={setAsPrimaryGoal}
                    onChange={(e) => setSetAsPrimaryGoal(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  <span>
                    设为当前<strong>主目标院校</strong>，并自动同步考试科目、各科目标分与考研里程碑
                  </span>
                </label>

                {setAsPrimaryGoal && (
                  <div className="mt-3 flex flex-wrap items-center gap-4 pl-6 text-xs text-slate-700">
                    <label className="flex items-center gap-1.5">
                      <span>复试线安全余量：</span>
                      <input
                        type="number"
                        min={0}
                        max={80}
                        value={safetyMargin}
                        onChange={(e) =>
                          setSafetyMargin(Number.parseInt(e.target.value, 10) || 0)
                        }
                        className="w-16 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-center font-semibold text-indigo-700"
                      />
                      <span>分</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={regenerateTodayBlocks}
                        onChange={(e) => setRegenerateTodayBlocks(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <span>按新科目权重重排今日时间表（保留已完成时段）</span>
                    </label>
                  </div>
                )}
              </div>

              {errorMsg && <p role="alert" className="text-xs font-medium text-rose-600">{errorMsg}</p>}

              <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setErrorMsg(null);
                    setStep(1);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  重新输入
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleConfirmSave()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {setAsPrimaryGoal ? "保存并实时更新学习规划" : "仅保存到院校库"}
                  </button>
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

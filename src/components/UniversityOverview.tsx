import { admissionSummary } from "../utils/universityComparison";
import {
  ArrowRight,
  BarChart3,
  BookMarked,
  Building2,
  Check,
  Info,
  MapPin,
  Plus,
  Scale,
  Search,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  TARGET_LEVEL_META,
  UNIVERSITY_TAGS,
  type AdmissionStat,
  type University,
  type UniversityTag,
} from "../types/university";
import { UniversityCompareModal } from "./UniversityCompareModal";
import { UniversityLogo } from "./UniversityLogo";

interface UniversityOverviewProps {
  onShowAdmissions: (query: string) => void;
  universities: University[];
  activeGoalUniversityId?: string | null;
  planBusy: boolean;
  onSelectUniversity: (id: string) => void;
  onAddUniversity: () => void;
  onOpenTargetAcquire: () => void;
  onOpenDirectory: () => void;
  onLoadDemo: () => void;
  onMergeSeedUniversities?: () => void;
}

type FilterKey = "all" | "targetGroup" | "A区" | "B区" | UniversityTag;

function getLatestHighlight(university: University): {
  majorLabel: string;
  stat: AdmissionStat;
} | null {
  for (const major of university.majors) {
    if (major.stats.length > 0) {
      const sorted = [...major.stats].sort((a, b) => b.year - a.year);
      return {
        majorLabel: `${major.code} ${major.name}`,
        stat: sorted[0],
      };
    }
  }
  return null;
}

export function UniversityOverview({
  onShowAdmissions,
  universities,
  activeGoalUniversityId,
  planBusy,
  onSelectUniversity,
  onAddUniversity,
  onOpenTargetAcquire,
  onOpenDirectory,
  onLoadDemo,
  onMergeSeedUniversities,
}: UniversityOverviewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);

  const selectedCompareUniversities = useMemo(
    () =>
      compareIds
        .map((id) => universities.find((u) => u.id === id))
        .filter((u): u is University => Boolean(u)),
    [compareIds, universities],
  );

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const statsSummary = useMemo(() => {
    const targetCount = universities.filter(
      (u) => u.targetLevel === "target" || u.targetLevel === "reach",
    ).length;
    const majorCount = universities.reduce((acc, u) => acc + u.majors.length, 0);
    const statRecordCount = universities.reduce(
      (acc, u) => acc + u.majors.reduce((mAcc, m) => mAcc + m.stats.length, 0),
      0,
    );
    return {
      totalUniversities: universities.length,
      targetCount,
      majorCount,
      statRecordCount,
    };
  }, [universities]);

  const filteredUniversities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return universities.filter((u) => {
      if (activeFilter === "targetGroup") {
        if (u.targetLevel === "none") return false;
      } else if (activeFilter === "A区" || activeFilter === "B区") {
        if (u.regionZone !== activeFilter) return false;
      } else if (activeFilter !== "all") {
        if (!u.tags.includes(activeFilter)) return false;
      }

      if (!q) return true;
      const inBasic =
        u.name.toLowerCase().includes(q) ||
        u.shortName.toLowerCase().includes(q) ||
        u.city.toLowerCase().includes(q) ||
        u.province.toLowerCase().includes(q);
      const inMajors = u.majors.some(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.code.toLowerCase().includes(q) ||
          m.college.toLowerCase().includes(q),
      );
      return inBasic || inMajors;
    });
  }, [universities, searchQuery, activeFilter]);

  const filterChips: Array<{ key: FilterKey; label: string }> = [
    { key: "all", label: "全部院校" },
    { key: "targetGroup", label: "我的志愿梯队" },
    ...UNIVERSITY_TAGS.map((t) => ({ key: t as FilterKey, label: t })),
    { key: "A区", label: "A区" },
    { key: "B区", label: "B区" },
  ];

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题与主操作 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">我的志愿池</h1>
          <p className="mt-1 text-sm text-slate-500">
            集中管理目标院校的层次定位、考研政策全景、考试科目及历年报录比
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={() => onShowAdmissions("")}
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-600">
            <BarChart3 size={16}/>查招录数据
          </button>
          <button
            type="button"
            onClick={onOpenTargetAcquire}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:opacity-95 active:scale-[0.99]"
          >
            <Sparkles className="h-4 w-4" />
            AI 获取意向院校简章
          </button>
          <button
            type="button"
            onClick={onAddUniversity}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-[0.99]"
          >
            <Plus className="h-4 w-4" />
            手动新增院校
          </button>
          <button type="button" onClick={onOpenDirectory}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
            去全国库选校
          </button>
        </div>
      </div>

      {!universities.length ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-base font-bold">志愿池还没有院校</h2>
          <p className="my-3 text-sm text-slate-600">可以单独补充内置参考院校，保留当前档案和学习记录。</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={onOpenDirectory} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">挑选院校</button>
            {onMergeSeedUniversities && (
              <button type="button" disabled={planBusy} onClick={onMergeSeedUniversities}
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-50">
                补充内置参考院校
              </button>
            )}
            <button type="button" onClick={onLoadDemo} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">加载示范数据</button>
          </div>
        </div>
      ) : <>
      {/* 示范数据提示条 */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-800">
        <div className="flex items-center gap-2.5">
          <Info className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            已收录 {universities.length} 所院校。内置参考信息可用于初筛，报考要求以各院校当年发布的招生公告为准。
          </span>
        </div>
        {onMergeSeedUniversities && (
          <button
            type="button"
            disabled={planBusy}
            onClick={onMergeSeedUniversities}
            className="shrink-0 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-amber-700"
          >
            补充内置参考院校
          </button>
        )}
      </div>

      {/* 4 个核心 KPI 卡片 */}
      <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">已收录院校</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Building2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {statsSummary.totalUniversities}
            <span className="ml-1 text-xs font-normal text-slate-400">所</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">目标 / 冲刺志愿</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <Target className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {statsSummary.targetCount}
            <span className="ml-1 text-xs font-normal text-slate-400">所</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">已建档专业</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <BookMarked className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {statsSummary.majorCount}
            <span className="ml-1 text-xs font-normal text-slate-400">个</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">历年报录比记录</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <BarChart3 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {statsSummary.statRecordCount}
            <span className="ml-1 text-xs font-normal text-slate-400">条年份数据</span>
          </div>
        </div>
      </div>

      {/* 搜索与多维筛选 */}
      <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索院校名称、城市、专业名称或专业代码（如 085404 / 计算机 / 杭州）..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filterChips.map((chip) => {
            const active = activeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setActiveFilter(chip.key)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 院校卡片网格 */}
      {filteredUniversities.length === 0 ? (
        <div className="mt-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <Sparkles className="h-8 w-8 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-700">没有找到符合条件的院校</p>
          <p className="mt-1 text-xs text-slate-400">可尝试清空搜索词或切换上方筛选标签</p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredUniversities.map((u) => {
            const targetMeta = TARGET_LEVEL_META[u.targetLevel];
            const highlight = getLatestHighlight(u);
            const isPrimaryGoal = activeGoalUniversityId === u.id;
            return (
              <div
                key={u.id}
                onClick={() => onSelectUniversity(u.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectUniversity(u.id);
                  }
                }}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
              >
                <div>
                  {/* 头部：徽标 + 校名 + 志愿梯队 */}
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <UniversityLogo
                        name={u.name}
                        shortName={u.shortName}
                        logoUrl={u.logoUrl}
                        badgeColor={u.badgeColor}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-base font-bold text-slate-900 group-hover:text-indigo-700">
                          {u.name}
                        </h2>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate">
                            {u.province} · {u.city}
                          </span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-medium text-slate-600">
                            {u.regionZone}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${targetMeta.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${targetMeta.dotClass}`} />
                        {targetMeta.label}
                      </span>
                      {isPrimaryGoal && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                          <Target className="h-2.5 w-2.5" />
                          当前主目标
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 层次标签 */}
                  <div className="mt-3.5 flex flex-wrap gap-1.5">
                    {u.tags.filter(tag => tag !== "双非强势" || !u.tags.includes("双一流")).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {/* 关键政策速览 */}
                  <div className="mt-3.5 space-y-1.5 rounded-xl bg-slate-50/90 p-3 text-xs text-slate-600">
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 font-medium text-slate-400">初复试比</span>
                      <span className="line-clamp-1 text-slate-700">{u.policy.scoreWeight}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 font-medium text-slate-400">差额比例</span>
                      <span className="line-clamp-1 text-slate-700">{u.policy.retestRatio}</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="shrink-0 font-medium text-slate-400">住宿政策</span>
                      <span className="line-clamp-1 text-slate-700">{u.policy.dormitoryPolicy}</span>
                    </div>
                  </div>
                </div>

                {/* 底部：专业数量、加入对比与最新报录比高亮 */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                  {highlight ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                        {highlight.stat.year} {admissionSummary(highlight.stat)}
                      </span>
                      {highlight.stat.retestScore && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                          线 {highlight.stat.retestScore}分
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">暂未录入专业数据</span>
                  )}

                  <div className="flex items-center gap-2">
                    {(() => {
                      const inCompare = compareIds.includes(u.id);
                      const full = !inCompare && selectedCompareUniversities.length >= 3;
                      return (
                        <button
                          type="button"
                          disabled={full}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCompare(u.id);
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                            inCompare
                              ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                              : full
                                ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300"
                                : "border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-600"
                          }`}
                          aria-pressed={inCompare}
                          title={inCompare ? "移出横向对比" : full ? "最多支持同时对比 3 所院校" : "加入横向对比"}
                        >
                          {inCompare ? (
                            <>
                              <Check className="h-3 w-3" />
                              已选对比
                            </>
                          ) : (
                            <>
                              <Scale className="h-3 w-3" />
                              对比
                            </>
                          )}
                        </button>
                      );
                    })()}

                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition group-hover:text-indigo-600">
                      {u.majors.length} 个专业
                      <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 底部悬浮院校对比托盘 */}
      {selectedCompareUniversities.length > 0 && (
        <div className="sticky bottom-4 z-30 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-white/95 px-5 py-3 shadow-xl backdrop-blur-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700">
              <Scale className="h-4 w-4" />
              已选对比 ({selectedCompareUniversities.length}/3)：
            </span>
            {selectedCompareUniversities.map((u) => (
              <span
                key={u.id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700"
              >
                {u.logoUrl ? (
                  <img
                    src={u.logoUrl}
                    alt={u.shortName}
                    className="h-4 w-4 rounded object-contain bg-white"
                  />
                ) : (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: u.badgeColor }}
                  />
                )}
                {u.name}
                <button
                  type="button"
                  onClick={() => toggleCompare(u.id)}
                  className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                  title="移出"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            {selectedCompareUniversities.length === 1 && (
              <span className="text-xs text-slate-400">再勾选 1～2 所即可并排对比</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              清空
            </button>
            <button
              type="button"
              disabled={selectedCompareUniversities.length < 2}
              onClick={() => setCompareModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold text-white transition ${
                selectedCompareUniversities.length >= 2
                  ? "bg-indigo-600 hover:bg-indigo-700"
                  : "cursor-not-allowed bg-slate-300"
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              开始横向对比 ({selectedCompareUniversities.length}/3)
            </button>
          </div>
        </div>
      )}

      </>}
      {compareModalOpen && selectedCompareUniversities.length >= 2 && (
        <UniversityCompareModal
          universities={selectedCompareUniversities}
          onRemove={(id) => toggleCompare(id)}
          onClose={() => setCompareModalOpen(false)}
        />
      )}
    </div>
  );
}

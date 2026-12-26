import { openExternalUrl } from "../../db/storage";
import { runExclusive } from "../../utils/exclusiveAction";
import { errorMessage } from "../../utils/errorMessage";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  FolderPlus,
  Loader2,
  Sparkles,
  Target,
} from "lucide-react";
import { useMemo, useState } from "react";
import type {
  ActiveGoalLink,
  RecommendationTier,
  SchoolRecommendation,
} from "../../types/study";
import type { University } from "../../types/university";
import {
  RECOMMENDATION_TIER_META,
} from "../../utils/profileOptions";
import { UniversityLogo } from "../UniversityLogo";


interface Props {
  onShowAdmissions: (query: string) => void;
  activeGoal: ActiveGoalLink | null;
  universities: University[];
  recommendations: SchoolRecommendation[];
  recommendationsUpdatedAt: string;
  onBatchImportRecommendations: (recommendations: SchoolRecommendation[]) => Promise<void>;
  onApplySingleRecommendation: (recommendation: SchoolRecommendation, setAsPrimaryGoal: boolean) => Promise<void>;
  planBusy: boolean;
  canUseWorkspace: () => boolean;
  onNotify: (message: string) => void;
  generating: React.RefObject<boolean>;
  applying: React.RefObject<boolean>;
  mounted: React.RefObject<boolean>;
  generatingMode: "offline" | "ai" | null;
  backgroundLoading: boolean;
  applicationBusy: boolean;
  setApplyingNow: (busy: boolean) => void;
  handleRunRecommend: (preferAi: boolean) => Promise<void>;
  selectedIds: string[];
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  warnings: string[];
};

export function ProfileRecommendationsPanel({ onShowAdmissions, activeGoal, universities, recommendations, recommendationsUpdatedAt,
  onBatchImportRecommendations, onApplySingleRecommendation, planBusy, canUseWorkspace, onNotify, generating, applying,
  mounted, generatingMode, backgroundLoading, applicationBusy, setApplyingNow, handleRunRecommend, selectedIds,
  setSelectedIds, warnings }: Props) {
  const [tierFilter, setTierFilter] = useState<"all" | "peer" | "home" | RecommendationTier>("all");
  const hasRegionPreference = recommendations.some(r => r.inPreferredRegion === false);
  const [onlyPreferredRegion, setOnlyPreferredRegion] = useState(hasRegionPreference);
  const regionPool = useMemo(() => onlyPreferredRegion ? recommendations.filter(r => r.inPreferredRegion) : recommendations,
    [recommendations, onlyPreferredRegion]);
  const [importingBatch, setImportingBatch] = useState(false);
  const [applyingRecKey, setApplyingRecKey] = useState<string | null>(null);

  const home = recommendations.find(r => r.schoolMatch === "home");
  const sameLevel = (rec: SchoolRecommendation) => rec.schoolMatch === "peer" || rec.schoolMatch === "home" && rec.specialBadges.includes("本科同档");
  const filteredRecommendations = useMemo(() => {
    return regionPool.filter((rec) => {
      if (tierFilter === "peer" ? !sameLevel(rec)
        : tierFilter === "home" ? rec.schoolMatch !== "home"
        : tierFilter !== "all" && rec.tier !== tierFilter) return false;
      return true;
    });
  }, [regionPool, tierFilter]);

  const tierCounts = useMemo(() => {
    return {
      all: regionPool.length,
      reference: regionPool.filter(r => r.tier === "reference").length,
      peer: regionPool.filter(sameLevel).length,
      reach: regionPool.filter((r) => r.tier === "reach").length,
      target: regionPool.filter((r) => r.tier === "target").length,
      safety: regionPool.filter((r) => r.tier === "safety").length,
    };
  }, [regionPool]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSelectAllFiltered = () => {
    const ids = filteredRecommendations.map((r) => r.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const chosen = filteredRecommendations.filter(r => selectedIds.includes(r.id));
  const handleBatchImport = async () => {
    if (applying.current || generating.current || !canUseWorkspace()) return;
    if (chosen.length === 0) {
      onNotify("请先勾选至少 1 个推荐院校专业组");
      return;
    }
    await runExclusive(applying, async () => {
      setApplyingNow(true);
      setImportingBatch(true);
      try {
        await onBatchImportRecommendations(chosen);
      } catch (error) {
        if (mounted.current && canUseWorkspace()) onNotify(errorMessage("批量导入推荐院校失败", error));
      } finally {
        if (mounted.current) { setImportingBatch(false); setApplyingNow(false); }
      }
    });
  };

  const handleApplySingleRecommendation = async (rec: SchoolRecommendation, setAsPrimaryGoal: boolean) => {
    if (generating.current || !canUseWorkspace()) return;
    await runExclusive(applying, async () => {
      setApplyingNow(true);
      setApplyingRecKey(`${rec.id}:${setAsPrimaryGoal ? "goal" : "library"}`);
      try {
        await onApplySingleRecommendation(rec, setAsPrimaryGoal);
      } catch (error) {
        if (mounted.current && canUseWorkspace()) onNotify(errorMessage("添加推荐院校失败", error));
      } finally {
        if (mounted.current) { setApplyingRecKey(null); setApplyingNow(false); }
      }
    });
  };

  const renderTierGroup = (tier: RecommendationTier) => {
    const items = filteredRecommendations.filter((r) => r.tier === tier);
    if (items.length === 0) return null;
    const meta = RECOMMENDATION_TIER_META[tier];

    return (
      <div key={tier} className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-bold ${meta.badgeClass}`}
            >
              {meta.label}
            </span>
            <span className="text-xs text-slate-500">共 {items.length} 组候选方案</span>
          </div>
        </div>

        {items.length > 2 && (
          <div className="flex flex-wrap gap-1.5" aria-label={`${meta.label}快速定位`}>
            {items.map(rec => (
              <button key={rec.id} type="button" className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-indigo-400 hover:text-indigo-600"
                onClick={() => {
                  const card = document.getElementById(`choice-${rec.id}`);
                  card?.focus({ preventScroll: true });
                  card?.scrollIntoView({ block: "start" });
                }}>
                {rec.schoolMatch === "home" && <span className="mr-1 text-indigo-600">本校</span>}
                {rec.universityName}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {items.map((rec) => {
            const isSelected = selectedIds.includes(rec.id);
            const saved = universities.find(u => u.name.trim() === rec.universityName.trim())?.majors.find(m =>
              m.code === rec.majorCode && m.name === rec.majorName && m.college === rec.college && m.studyMode === rec.studyMode);
            const alreadyInLib = Boolean(saved);
            const isCurrentGoal = saved && saved.id === activeGoal?.majorId;

            return (
              <div
                key={rec.id}
                id={`choice-${rec.id}`}
                tabIndex={-1}
                data-school-match={rec.schoolMatch}
                className={`min-w-0 scroll-mt-4 focus:outline-indigo-400 flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-xs transition ${
                  isSelected ? "border-indigo-400 ring-2 ring-indigo-500/15" : meta.borderClass
                }`}
              >
                <div>
                  {/* 顶部校徽、校名、匹配分、勾选 */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <UniversityLogo
                        name={rec.universityName}
                        shortName={rec.shortName}
                        logoUrl={rec.logoUrl}
                        badgeColor={rec.badgeColor}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="text-base font-bold text-slate-900">
                            {rec.universityName}
                          </h4>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {rec.province}·{rec.city} · {rec.regionZone}
                          </span>
                          {alreadyInLib && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              已入库
                            </span>
                          )}
                          {isCurrentGoal && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              <Target className="h-3 w-3" />
                              当前主目标
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {rec.tags.filter(tag => tag !== "双非强势" || !rec.tags.includes("双一流")).map((t) => (
                            <span
                              key={t}
                              className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              {t}
                            </span>
                          ))}
                          <span className="text-[11px] text-slate-400">· {rec.difficultyLabel}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400">匹配度</div>
                        <div className="text-base font-extrabold text-indigo-600">
                          {rec.tier === "reference" ? "待核" : `${rec.matchScore} 分`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleSelectId(rec.id)}
                        className={`flex h-6 w-6 items-center justify-center rounded-lg border transition ${
                          isSelected
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-300 bg-white text-transparent hover:border-indigo-400"
                        }`}
                        title="勾选加入批量导入"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 专业组与初试科目信息 */}
                  <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900">
                        {rec.majorCode} {rec.majorName}
                        <span className="ml-1.5 font-normal text-slate-500">
                          （{rec.degreeType} · {rec.studyMode}）
                        </span>
                      </div>
                      <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                        {rec.publishedLine != null ? `${rec.publishedYear} 复试线 ${rec.publishedLine} 分` : rec.estimatedScoreRange ? `旧版预估 ${rec.estimatedScoreRange} 分` : rec.publishedYear ? `${rec.publishedYear} 年未收录数字复试线` : "复试线待核"}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {rec.college}
                      {rec.publishedYear && <button type="button" className="ml-2 font-semibold text-indigo-600"
                        onClick={() => onShowAdmissions(`${rec.universityName} ${rec.majorCode}`)}>查院系与历年数据</button>}
                      {(rec.directorySource || rec.admissionGuideUrl) && (
                        <button type="button" className="ml-2 font-medium text-indigo-600 underline underline-offset-2"
                          onClick={() => void openExternalUrl(rec.directorySource?.url ?? rec.admissionGuideUrl)}>
                          {rec.directorySource?.label ?? "查招生简章"}
                        </button>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500">科目参考 · 请核对当年目录</span>
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/80">
                        {rec.examPolitics.split(" ")[0]}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/80">
                        {rec.examEnglish}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/80">
                        {rec.examMath}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200/80">
                        {rec.examMajor}
                      </span>
                    </div>
                    {rec.referenceBooks && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600 ring-1 ring-slate-200/70">
                        <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                        <span className="line-clamp-2">
                          <span className="font-semibold text-slate-700">核心参考书：</span>
                          {rec.referenceBooks}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 特色徽章 */}
                  {rec.specialBadges.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {rec.specialBadges.map((b) => (
                        <span
                          key={b}
                          className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* 个性化推荐理由与风险提示 */}
                  <div className="mt-3 space-y-1.5 text-xs">
                    {rec.reasons.map((reason, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-slate-700">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{reason}</span>
                      </div>
                    ))}
                    {rec.risks.map((risk, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 text-amber-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{risk}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 底部单校行动按钮 */}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={applicationBusy || generatingMode !== null}
                    onClick={() => void handleApplySingleRecommendation(rec, false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition hover:bg-slate-50"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-slate-500" />
                    {applyingRecKey === `${rec.id}:library` ? "正在加入院校库…" : alreadyInLib ? "合并更新至院校库" : "加入院校库"}
                  </button>
                  <button
                    type="button"
                    disabled={applicationBusy || generatingMode !== null || planBusy}
                    onClick={() => void handleApplySingleRecommendation(rec, true)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition hover:bg-indigo-700"
                  >
                    <Target className="h-3.5 w-3.5" />
                    {applyingRecKey === `${rec.id}:goal` ? "正在更新规划…" : "设为目标一志愿并更新规划"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };


  return <>
      {/* 警告提示（如 AI 降级通知） */}
      {warnings.map((w, i) => (
        <div
          key={i}
          className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>{w}</span>
        </div>
      ))}

      {/* 多梯队院校+专业组推荐列表 */}
      {recommendations.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Sparkles className="h-8 w-8 text-indigo-500" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            {warnings.length ? "当前条件没有匹配的院校" : "填好个人信息后，生成冲 / 稳 / 保三梯队推荐"}
          </h3>
          <p className="mt-1 max-w-lg text-xs text-slate-500">
            优先推荐本校和同档院校，结合专业实力、个人成绩和地区偏好，最多推荐 20 所。候选不足时保留空档。
          </p>
          <button
            type="button"
            disabled={generatingMode !== null || backgroundLoading || applicationBusy}
            onClick={() => void handleRunRecommend(false)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {generatingMode !== null ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generatingMode !== null ? "正在生成择校推荐…" : "立即按当前信息生成择校推荐"}
          </button>
          <button type="button" onClick={() => onShowAdmissions("")}
            className="ml-3 mt-4 rounded-xl border border-indigo-200 px-4 py-2.5 text-xs font-semibold text-indigo-600">查招录数据 · 跨校对比</button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="study-panel px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {recommendations[0].majorCode} {recommendations[0].majorName} · {recommendations.length} 所候选{onlyPreferredRegion && `，区内 ${tierCounts.all} 所`}
              </h3>
              <button type="button" onClick={() => onShowAdmissions(recommendations[0].majorCode)}
                className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white">查招录数据 · 跨校对比</button>
              {home && <button type="button" aria-pressed={tierFilter === "home"}
                className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700"
                onClick={() => {
                  if (!home.inPreferredRegion) setOnlyPreferredRegion(false);
                  setTierFilter(tierFilter === "home" ? "all" : "home");
                }}>
                {tierFilter === "home" ? "返回全部" : `本校 · ${home.universityName} · ${RECOMMENDATION_TIER_META[home.tier].shortLabel}`}
              </button>}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {recommendations[0].schoolMatch && !recommendations[0].estimatedScoreRange
                ? "本校与同档院校优先。分档结合往年公示、名额和备考情况，匹配分不代表录取概率。待核线索未参与分档。"
                : "这是旧版推荐。点「本地智能推荐」可按本科层次重新匹配。"}
            </p>
          </div>
          {/* 推荐控制栏 */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: `全部候选 (${tierCounts.all})` },
                  { id: "peer", label: `本科同档 (${tierCounts.peer})` },
                  { id: "target", label: `主力目标 (${tierCounts.target})` },
                  { id: "reach", label: `冲刺 (${tierCounts.reach})` },
                  { id: "safety", label: `相对稳妥 (${tierCounts.safety})` },
                  { id: "reference", label: `待核线索 (${tierCounts.reference})` },
                ] as const
              ).filter(tab => tab.id !== "peer" || tierCounts.peer > 0).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={tierFilter === tab.id}
                  onClick={() => setTierFilter(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    tierFilter === tab.id
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}

              {hasRegionPreference && <label className="ml-2 flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={onlyPreferredRegion}
                  onChange={(e) => setOnlyPreferredRegion(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                仅看意向区域内
              </label>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {recommendationsUpdatedAt && (
                <span className="text-[11px] text-slate-400">
                  生成于 {recommendationsUpdatedAt}
                </span>
              )}
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
              >
                全选 / 取消当前
              </button>
              <button
                type="button"
                disabled={applicationBusy || generatingMode !== null || chosen.length === 0}
                onClick={() => void handleBatchImport()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700 disabled:opacity-50"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                {importingBatch
                  ? "正在导入..."
                  : `批量加入院校库（当前已选 ${chosen.length}）`}
              </button>
            </div>
          </div>

          {!tierCounts.safety && tierFilter === "all" && regionPool.length > 0 && (
            <p className="text-xs text-slate-500">当前范围内暂无招录依据充分的稳妥院校。可查看待核线索{onlyPreferredRegion && "或取消区域限制"}。</p>
          )}
          {/* 分梯队渲染 */}
          {filteredRecommendations.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              {tierFilter === "safety" ? "当前范围内没有招录依据充分、难度较低的院校，建议查看待核线索。" : "当前筛选下没有候选院校，可切换梯队。"}
              {onlyPreferredRegion && <button type="button" className="ml-2 font-semibold text-indigo-700" onClick={() => setOnlyPreferredRegion(false)}>查看全部区域</button>}
            </div>
          ) : (
            <div className="space-y-6">
              {(["target", "reach", "safety", "reference"] as RecommendationTier[]).map((tier) =>
                renderTierGroup(tier),
              )}
            </div>
          )}
        </div>
      )}
  </>;
}

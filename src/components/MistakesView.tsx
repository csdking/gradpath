import {
  AlertCircle,
  BookMarked,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FileCheck2,
  ImagePlus,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { generateId } from "../db/storage";
import {
  calcNextReviewDate,
  EBBINGHAUS_INTERVALS,
  getTodayStr,
} from "../db/studySeed";
import { useModalEscape } from "../hooks/useModalEscape";
import {
  MISTAKE_REASON_TAGS,
  PAST_PAPER_ROUNDS,
  SUBJECT_CATEGORIES,
  type MistakeItem,
  type MistakeMastery,
  type MistakeReasonTag,
  type PastPaperRecord,
  type PastPaperRound,
  type SubjectCategory,
} from "../types/study";

interface MistakesViewProps {
  mistakes: MistakeItem[];
  pastPapers: PastPaperRecord[];
  onChangeMistakes: (next: MistakeItem[], toastMsg?: string) => void;
  onChangePastPapers: (next: PastPaperRecord[], toastMsg?: string) => void;
  onRequestDeleteMistake: (item: MistakeItem) => void;
  onRequestDeletePastPaper: (item: PastPaperRecord) => void;
}

const MASTERY_META: Record<MistakeMastery, { label: string; cls: string }> = {
  unmastered: { label: "待消化", cls: "bg-rose-50 text-rose-700 border border-rose-200" },
  reviewing: { label: "巩固中", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  mastered: { label: "已攻克", cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
};

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

function compressImageToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 900;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas 初始化失败"));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("图片读取失败"));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsDataURL(file);
  });
}

export function MistakesView({
  mistakes,
  pastPapers,
  onChangeMistakes,
  onChangePastPapers,
  onRequestDeleteMistake,
  onRequestDeletePastPaper,
}: MistakesViewProps) {
  const today = getTodayStr();
  const [subTab, setSubTab] = useState<"mistakes" | "papers">("mistakes");

  // 错题筛选状态
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyDue, setOnlyDue] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState<SubjectCategory | "全部">("全部");
  const [reasonFilter, setReasonFilter] = useState<MistakeReasonTag | "全部">("全部");
  const [masteryFilter, setMasteryFilter] = useState<MistakeMastery | "全部">("全部");

  const [mistakeModal, setMistakeModal] = useState<{
    open: boolean;
    editing?: MistakeItem;
  }>({ open: false });
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);

  // 真题筛选与弹窗状态
  const [paperSubjectFilter, setPaperSubjectFilter] = useState<SubjectCategory | "全部">(
    "全部",
  );
  const [paperModal, setPaperModal] = useState<{
    open: boolean;
    editing?: PastPaperRecord;
  }>({ open: false });

  const mistakeStats = useMemo(() => {
    const total = mistakes.length;
    const dueCount = mistakes.filter(
      (m) => m.mastery !== "mastered" && m.nextReviewDate <= today,
    ).length;
    const reviewingCount = mistakes.filter((m) => m.mastery === "reviewing").length;
    const masteredCount = mistakes.filter((m) => m.mastery === "mastered").length;
    const masteryPct = total > 0 ? Math.round((masteredCount / total) * 100) : 0;
    return { total, dueCount, reviewingCount, masteredCount, masteryPct };
  }, [mistakes, today]);

  const filteredMistakes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mistakes
      .filter((m) => {
        if (onlyDue && (m.mastery === "mastered" || m.nextReviewDate > today)) {
          return false;
        }
        if (subjectFilter !== "全部" && m.subjectCategory !== subjectFilter) return false;
        if (reasonFilter !== "全部" && !m.reasonTags.includes(reasonFilter)) return false;
        if (masteryFilter !== "全部" && m.mastery !== masteryFilter) return false;
        if (!q) return true;
        return (
          m.chapter.toLowerCase().includes(q) ||
          m.source.toLowerCase().includes(q) ||
          m.question.toLowerCase().includes(q) ||
          m.analysis.toLowerCase().includes(q) ||
          m.note.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aDue = a.mastery !== "mastered" && a.nextReviewDate <= today ? 0 : 1;
        const bDue = b.mastery !== "mastered" && b.nextReviewDate <= today ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [
    mistakes,
    onlyDue,
    today,
    subjectFilter,
    reasonFilter,
    masteryFilter,
    searchQuery,
  ]);

  const handleReviewCheckIn = (item: MistakeItem) => {
    const nextStage = Math.min(EBBINGHAUS_INTERVALS.length - 1, item.reviewStage + 1);
    const nextDate = calcNextReviewDate(nextStage, today);
    const nextMastery: MistakeMastery = nextStage >= 4 ? "mastered" : "reviewing";
    const updated: MistakeItem = {
      ...item,
      reviewStage: nextStage,
      reviewCount: item.reviewCount + 1,
      nextReviewDate: nextDate,
      mastery: nextMastery,
      updatedAt: today,
    };
    onChangeMistakes(
      mistakes.map((m) => (m.id === item.id ? updated : m)),
      nextMastery === "mastered"
        ? `已完成第 ${updated.reviewCount} 次巩固，该错题已标记为「已攻克」`
        : `已打卡回顾，下次复习日推算至 ${nextDate}`,
    );
  };

  const handleToggleMastered = (item: MistakeItem) => {
    const toMastered = item.mastery !== "mastered";
    const updated: MistakeItem = {
      ...item,
      mastery: toMastered ? "mastered" : "reviewing",
      nextReviewDate: toMastered ? calcNextReviewDate(5, today) : today,
      updatedAt: today,
    };
    onChangeMistakes(
      mistakes.map((m) => (m.id === item.id ? updated : m)),
      toMastered ? "已标为攻克归档" : "已重开巩固计划",
    );
  };

  const handleSaveMistake = (saved: MistakeItem) => {
    setMistakeModal({ open: false });
    const exists = mistakes.some((m) => m.id === saved.id);
    const next = exists
      ? mistakes.map((m) => (m.id === saved.id ? saved : m))
      : [saved, ...mistakes];
    onChangeMistakes(next, exists ? "已更新错题记录" : "已收录到错题本");
  };

  // 真题列表与趋势数据
  const visiblePapers = useMemo(() => {
    return pastPapers
      .filter(
        (p) => paperSubjectFilter === "全部" || p.subjectCategory === paperSubjectFilter,
      )
      .sort((a, b) => {
        if (b.year !== a.year) return b.year - a.year;
        return b.date.localeCompare(a.date);
      });
  }, [pastPapers, paperSubjectFilter]);

  const trendChartSubject: SubjectCategory = useMemo(() => {
    if (paperSubjectFilter !== "全部") return paperSubjectFilter;
    const counts = new Map<SubjectCategory, number>();
    for (const p of pastPapers) {
      counts.set(p.subjectCategory, (counts.get(p.subjectCategory) ?? 0) + 1);
    }
    let best: SubjectCategory = "数学";
    let bestCount = -1;
    for (const [cat, cnt] of counts.entries()) {
      if (cnt > bestCount) {
        best = cat;
        bestCount = cnt;
      }
    }
    return best;
  }, [paperSubjectFilter, pastPapers]);

  const trendPoints = useMemo(() => {
    const list = pastPapers
      .filter((p) => p.subjectCategory === trendChartSubject)
      .sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.date.localeCompare(b.date);
      });
    return list.map((p) => ({
      ...p,
      pct: p.fullScore > 0 ? Math.round((p.score / p.fullScore) * 100) : 0,
    }));
  }, [pastPapers, trendChartSubject]);

  const paperStatsSummary = useMemo(() => {
    if (visiblePapers.length === 0) {
      return { count: 0, avgPct: 0, latestPct: null as number | null };
    }
    const pcts = visiblePapers.map((p) =>
      p.fullScore > 0 ? Math.round((p.score / p.fullScore) * 100) : 0,
    );
    const avgPct = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
    const latest = [...visiblePapers].sort((a, b) => b.date.localeCompare(a.date))[0];
    const latestPct =
      latest && latest.fullScore > 0
        ? Math.round((latest.score / latest.fullScore) * 100)
        : null;
    return { count: visiblePapers.length, avgPct, latestPct };
  }, [visiblePapers]);

  const handleSavePaper = (saved: PastPaperRecord) => {
    setPaperModal({ open: false });
    const exists = pastPapers.some((p) => p.id === saved.id);
    const next = exists
      ? pastPapers.map((p) => (p.id === saved.id ? saved : p))
      : [saved, ...pastPapers];
    onChangePastPapers(next, exists ? "已更新真题记录" : "已登记历年真题刷题记录");
  };

  return (
    <div className="mx-auto max-w-7xl px-7 py-6">
      {/* 顶部标题与双 Tab 切换 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            错题本与历年真题库
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            基于艾宾浩斯遗忘曲线（1/2/4/7/15/30 天）精准安排错题复盘，并追踪历年真题各轮刷题得分率
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setSubTab("mistakes")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                subTab === "mistakes"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <BookMarked className="h-3.5 w-3.5" />
              错题本 ({mistakes.length})
              {mistakeStats.dueCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    subTab === "mistakes"
                      ? "bg-white/20 text-white"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {mistakeStats.dueCount} 待复习
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubTab("papers")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                subTab === "papers"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              历年真题台账 ({pastPapers.length})
            </button>
          </div>

          {subTab === "mistakes" ? (
            <button
              type="button"
              onClick={() => setMistakeModal({ open: true })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              录入错题
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPaperModal({ open: true })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              登记真题套卷
            </button>
          )}
        </div>
      </div>

      {subTab === "mistakes" ? (
        <>
          {/* 错题 4 项统计卡片 */}
          <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>收录错题总数</span>
                <BookMarked className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {mistakeStats.total} 题
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>今日待复习</span>
                <CalendarClock className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-rose-600">
                  {mistakeStats.dueCount}
                </span>
                <span className="text-xs text-slate-400">题到期需回顾</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>巩固进行中</span>
                <Sparkles className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {mistakeStats.reviewingCount} 题
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>错题已攻克率</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-bold text-emerald-600">
                  {mistakeStats.masteryPct}%
                </span>
                <span className="text-xs text-slate-400">
                  ({mistakeStats.masteredCount}/{mistakeStats.total})
                </span>
              </div>
            </div>
          </div>

          {/* 筛选栏 */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索章节、题干、来源..."
                  className="w-56 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setOnlyDue((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  onlyDue
                    ? "border-rose-300 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                仅看今日待复习 ({mistakeStats.dueCount})
              </button>

              <div className="flex flex-wrap items-center gap-1">
                {(["全部", ...SUBJECT_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSubjectFilter(cat)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      subjectFilter === cat
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={reasonFilter}
                onChange={(e) =>
                  setReasonFilter(e.target.value as MistakeReasonTag | "全部")
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="全部">全部错因</option>
                {MISTAKE_REASON_TAGS.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>

              <select
                value={masteryFilter}
                onChange={(e) =>
                  setMasteryFilter(e.target.value as MistakeMastery | "全部")
                }
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="全部">全部掌握度</option>
                <option value="unmastered">待消化</option>
                <option value="reviewing">巩固中</option>
                <option value="mastered">已攻克</option>
              </select>
            </div>
          </div>

          {/* 错题列表 */}
          <div className="mt-5 space-y-3.5">
            {filteredMistakes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center">
                <BookMarked className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-600">
                  当前筛选条件下暂无错题
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  可切换筛选条件或点击右上角「录入错题」添加（支持直接 Ctrl/⌘+V 粘贴截图）
                </p>
              </div>
            ) : (
              filteredMistakes.map((item) => {
                const isDue =
                  item.mastery !== "mastered" && item.nextReviewDate <= today;
                const mMeta = MASTERY_META[item.mastery];
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border bg-white p-5 shadow-xs transition ${
                      isDue
                        ? "border-rose-200 bg-rose-50/15"
                        : "border-slate-200/90 hover:border-indigo-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                          {item.subjectCategory}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {item.chapter}
                        </span>
                        {item.source && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                            {item.source}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${mMeta.cls}`}
                        >
                          {mMeta.label}
                        </span>
                        {isDue ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                            <AlertCircle className="h-3 w-3" />
                            今日待复习（第 {item.reviewCount + 1} 轮）
                          </span>
                        ) : (
                          item.mastery !== "mastered" && (
                            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] text-indigo-700">
                              下次复习：{item.nextReviewDate}
                            </span>
                          )
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.mastery !== "mastered" && (
                          <button
                            type="button"
                            onClick={() => handleReviewCheckIn(item)}
                            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" />
                            打卡已回顾
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleMastered(item)}
                          className={`rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                            item.mastery === "mastered"
                              ? "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          }`}
                        >
                          {item.mastery === "mastered" ? "重开复习" : "标为已攻克"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMistakeModal({ open: true, editing: item })}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          title="编辑错题"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteMistake(item)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="删除错题"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="rounded-xl bg-slate-50/90 p-3 text-xs leading-relaxed text-slate-800">
                          <span className="font-semibold text-slate-500">题目摘要：</span>
                          {item.question}
                        </div>
                        {item.analysis && (
                          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs leading-relaxed text-slate-700">
                            <span className="font-semibold text-indigo-700">解题思路 / 复盘：</span>
                            {item.analysis}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {item.reasonTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                            >
                              #{tag}
                            </span>
                          ))}
                          {item.note && (
                            <span className="text-xs text-slate-500">· {item.note}</span>
                          )}
                        </div>
                      </div>

                      {item.imageDataUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewImgUrl(item.imageDataUrl ?? null)}
                          className="h-28 w-40 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 transition hover:opacity-90"
                          title="点击放大查看错题图片"
                        >
                          <img
                            src={item.imageDataUrl}
                            alt="错题截图"
                            className="h-full w-full object-cover"
                          />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : (
        /* 历年真题刷题台账 */
        <>
          {/* 科目筛选与概览条 */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["全部", ...SUBJECT_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPaperSubjectFilter(cat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    paperSubjectFilter === cat
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span>
                已刷套卷：<strong className="text-slate-900">{paperStatsSummary.count}</strong> 套
              </span>
              <span>
                平均得分率：<strong className="text-indigo-600">{paperStatsSummary.avgPct}%</strong>
              </span>
              {paperStatsSummary.latestPct !== null && (
                <span>
                  最近一次得分率：
                  <strong className="text-emerald-600">{paperStatsSummary.latestPct}%</strong>
                </span>
              )}
            </div>
          </div>

          {/* 纯 SVG 历年真题得分率折线图 */}
          <div className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  {trendChartSubject} · 历年真题得分率趋势
                </h2>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-emerald-500" />
                  80% 冲刺线
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-amber-500" />
                  70% 稳妥线
                </span>
              </div>
            </div>

            {trendPoints.length === 0 ? (
              <div className="mt-4 flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                「{trendChartSubject}」暂无真题刷题记录，点击右上角「登记真题套卷」即可绘制得分率曲线
              </div>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <PastPaperRateChart points={trendPoints} />
              </div>
            )}
          </div>

          {/* 真题套卷列表 */}
          <div className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900">历年真题刷题记录台账</h2>
            {visiblePapers.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
                当前科目暂无真题记录
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {visiblePapers.map((p) => {
                  const pct =
                    p.fullScore > 0 ? Math.round((p.score / p.fullScore) * 100) : 0;
                  const pctCls =
                    pct >= 80
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : pct >= 68
                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                        : "bg-amber-50 text-amber-700 border-amber-200";
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 px-4 py-3 transition hover:border-indigo-200"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                            {p.year}年
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {p.subjectCategory}
                          </span>
                          <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                            {p.round}
                          </span>
                          <span className="text-sm font-bold text-slate-900">
                            {p.paperName}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span>刷题日：{p.date}</span>
                          <span>用时：{p.durationMin} 分钟</span>
                          <span>错题：{p.mistakeCount} 道</span>
                          {p.note && <span className="text-slate-600">· {p.note}</span>}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <div className="text-right">
                          <div className="text-base font-bold text-slate-900">
                            {p.score}
                            <span className="text-xs font-normal text-slate-400">
                              /{p.fullScore}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${pctCls}`}
                        >
                          {pct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => setPaperModal({ open: true, editing: p })}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          title="编辑记录"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeletePastPaper(p)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="删除记录"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {mistakeModal.open && (
        <MistakeFormModal
          initial={mistakeModal.editing}
          onClose={() => setMistakeModal({ open: false })}
          onSave={handleSaveMistake}
        />
      )}

      {paperModal.open && (
        <PastPaperFormModal
          initial={paperModal.editing}
          onClose={() => setPaperModal({ open: false })}
          onSave={handleSavePaper}
        />
      )}

      {previewImgUrl && (
        <ImageLightboxModal
          src={previewImgUrl}
          onClose={() => setPreviewImgUrl(null)}
        />
      )}
    </div>
  );
}

function PastPaperRateChart({
  points,
}: {
  points: Array<PastPaperRecord & { pct: number }>;
}) {
  const W = 720;
  const H = 185;
  const padL = 42;
  const padR = 26;
  const padT = 22;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const minY = 40;
  const maxY = 100;

  const toY = (pct: number) =>
    padT + plotH - ((Math.max(minY, Math.min(maxY, pct)) - minY) / (maxY - minY)) * plotH;

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padL + plotW / 2
        : padL + (idx / (points.length - 1)) * plotW;
    return { ...pt, x, y: toY(pt.pct) };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const area =
    coords.length > 0
      ? `${coords[0].x},${padT + plotH} ${polyline} ${coords[coords.length - 1].x},${padT + plotH}`
      : "";

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto max-h-52 w-full">
      <defs>
        <linearGradient id="gradPaperPct" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {[40, 60, 80, 100].map((v) => (
        <g key={v}>
          <line
            x1={padL}
            x2={W - padR}
            y1={toY(v)}
            y2={toY(v)}
            stroke="#e2e8f0"
            strokeWidth="1"
          />
          <text
            x={padL - 6}
            y={toY(v) + 3}
            textAnchor="end"
            fontSize="10"
            fill="#94a3b8"
          >
            {v}%
          </text>
        </g>
      ))}

      <line
        x1={padL}
        x2={W - padR}
        y1={toY(80)}
        y2={toY(80)}
        stroke="#10b981"
        strokeWidth="1.5"
        strokeDasharray="5 4"
      />
      <line
        x1={padL}
        x2={W - padR}
        y1={toY(70)}
        y2={toY(70)}
        stroke="#f59e0b"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />

      {coords.length > 1 && <polygon points={area} fill="url(#gradPaperPct)" />}
      {coords.length > 1 && (
        <polyline
          fill="none"
          stroke="#4f46e5"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
      )}

      {coords.map((pt) => (
        <g key={pt.id}>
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
            {pt.pct}% ({pt.score})
          </text>
          <text
            x={pt.x}
            y={H - 8}
            textAnchor="middle"
            fontSize="10"
            fill="#64748b"
          >
            {pt.year}·{pt.round}
          </text>
        </g>
      ))}
    </svg>
  );
}

function ImageLightboxModal({ src, onClose }: { src: string; onClose: () => void }) {
  useModalEscape(onClose);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white p-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 rounded-full bg-slate-900/70 p-1.5 text-white hover:bg-slate-900"
        >
          <X className="h-4 w-4" />
        </button>
        <img src={src} alt="错题原图预览" className="max-h-[82vh] rounded-xl object-contain" />
      </div>
    </div>
  );
}

interface MistakeFormModalProps {
  initial?: MistakeItem;
  onClose: () => void;
  onSave: (item: MistakeItem) => void;
}

function MistakeFormModal({ initial, onClose, onSave }: MistakeFormModalProps) {
  useModalEscape(onClose);
  const today = getTodayStr();

  const [subjectCategory, setSubjectCategory] = useState<SubjectCategory>(
    initial?.subjectCategory ?? "数学",
  );
  const [chapter, setChapter] = useState(initial?.chapter ?? "");
  const [source, setSource] = useState(initial?.source ?? "");
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [analysis, setAnalysis] = useState(initial?.analysis ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [reasonTags, setReasonTags] = useState<MistakeReasonTag[]>(
    initial?.reasonTags ?? ["概念不清"],
  );
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(
    initial?.imageDataUrl,
  );
  const [nextReviewDate, setNextReviewDate] = useState(
    initial?.nextReviewDate ?? calcNextReviewDate(0, today),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleReason = (tag: MistakeReasonTag) => {
    setReasonTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleImageBlob = async (blob: Blob) => {
    try {
      const dataUrl = await compressImageToDataUrl(blob);
      setImageDataUrl(dataUrl);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "图片处理失败");
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          void handleImageBlob(blob);
          break;
        }
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chapter.trim() || !question.trim()) {
      setErrorMsg("请填写所属章节和错题题干摘要。");
      return;
    }
    onSave({
      id: initial?.id ?? generateId("mis"),
      subjectCategory,
      chapter: chapter.trim(),
      source: source.trim(),
      question: question.trim(),
      analysis: analysis.trim(),
      note: note.trim(),
      reasonTags: reasonTags.length > 0 ? reasonTags : ["概念不清"],
      imageDataUrl,
      mastery: initial?.mastery ?? "unmastered",
      reviewStage: initial?.reviewStage ?? 0,
      reviewCount: initial?.reviewCount ?? 0,
      nextReviewDate: nextReviewDate || today,
      createdAt: initial?.createdAt ?? today,
      updatedAt: today,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onPaste={handlePaste}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-bold text-slate-900">
            {initial ? "编辑错题卡片" : "录入新错题（支持粘贴截图）"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-3.5 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">所属科目</label>
              <select
                value={subjectCategory}
                onChange={(e) => setSubjectCategory(e.target.value as SubjectCategory)}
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
              <label className="text-xs font-semibold text-slate-700">章节知识点 *</label>
              <input
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="如：中值定理 / 计组 Cache"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">题目来源</label>
              <input
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="如：2023真题 第18题"
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">题目摘要 / 考点 *</label>
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="简述题目条件与设问..."
              className={inputCls}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              解题关键思路与正答步骤
            </label>
            <textarea
              rows={2}
              value={analysis}
              onChange={(e) => setAnalysis(e.target.value)}
              placeholder="记录突破口、公式推导或干扰项排雷方法..."
              className={inputCls}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">错因标签（多选）</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {MISTAKE_REASON_TAGS.map((tag) => {
                const selected = reasonTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleReason(tag)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 错题截图上传/粘贴 */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                题目截图（可直接按 Ctrl+V / ⌘+V 粘贴或选择本地图片，自动压缩）
              </label>
              {imageDataUrl && (
                <button
                  type="button"
                  onClick={() => setImageDataUrl(undefined)}
                  className="text-xs text-rose-600 hover:underline"
                >
                  清除图片
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
                <ImagePlus className="h-4 w-4 text-indigo-600" />
                上传题目截图
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageBlob(f);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
              {imageDataUrl && (
                <img
                  src={imageDataUrl}
                  alt="错题图片预览"
                  className="h-14 rounded-lg border border-slate-200 object-contain"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">
                下次复习日（默认明日，艾宾浩斯第 1 轮）
              </label>
              <input
                type="date"
                value={nextReviewDate}
                onChange={(e) => setNextReviewDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">补充备注</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如：需对照王道第3章重做"
                className={inputCls}
              />
            </div>
          </div>

          {errorMsg && <p className="text-xs font-medium text-rose-600">{errorMsg}</p>}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存错题
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface PastPaperFormModalProps {
  initial?: PastPaperRecord;
  onClose: () => void;
  onSave: (record: PastPaperRecord) => void;
}

function PastPaperFormModal({ initial, onClose, onSave }: PastPaperFormModalProps) {
  useModalEscape(onClose);
  const today = getTodayStr();

  const [subjectCategory, setSubjectCategory] = useState<SubjectCategory>(
    initial?.subjectCategory ?? "数学",
  );
  const [paperName, setPaperName] = useState(
    initial?.paperName ?? "全国统考 数学（二）真题",
  );
  const [year, setYear] = useState(String(initial?.year ?? 2025));
  const [round, setRound] = useState<PastPaperRound>(initial?.round ?? "一刷");
  const [score, setScore] = useState(initial ? String(initial.score) : "");
  const [fullScore, setFullScore] = useState(String(initial?.fullScore ?? 150));
  const [durationMin, setDurationMin] = useState(String(initial?.durationMin ?? 170));
  const [mistakeCount, setMistakeCount] = useState(String(initial?.mistakeCount ?? 4));
  const [date, setDate] = useState(initial?.date ?? today);
  const [note, setNote] = useState(initial?.note ?? "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const yr = Number.parseInt(year, 10);
    const sc = Number.parseFloat(score);
    const fs = Number.parseFloat(fullScore);
    if (!paperName.trim()) {
      setErrorMsg("请填写套卷名称。");
      return;
    }
    if (Number.isNaN(yr) || yr < 2000 || yr > 2030) {
      setErrorMsg("真题年份请在 2000～2030 之间。");
      return;
    }
    if (Number.isNaN(fs) || fs <= 0) {
      setErrorMsg("满分必须大于 0。");
      return;
    }
    if (Number.isNaN(sc) || sc < 0 || sc > fs) {
      setErrorMsg(`得分必须在 0～${fs} 之间。`);
      return;
    }
    setErrorMsg(null);
    onSave({
      id: initial?.id ?? generateId("pp"),
      subjectCategory,
      paperName: paperName.trim(),
      year: yr,
      round,
      score: Math.round(sc * 10) / 10,
      fullScore: Math.round(fs),
      durationMin: Math.max(10, Number.parseInt(durationMin, 10) || 150),
      date: date || today,
      mistakeCount: Math.max(0, Number.parseInt(mistakeCount, 10) || 0),
      note: note.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900">
              {initial ? "编辑真题记录" : "登记历年真题刷题记录"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 px-6 py-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">所属科目</label>
              <select
                value={subjectCategory}
                onChange={(e) => {
                  const cat = e.target.value as SubjectCategory;
                  setSubjectCategory(cat);
                  if (!initial) {
                    setFullScore(cat === "政治" || cat === "英语" ? "100" : "150");
                  }
                }}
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
              <label className="text-xs font-semibold text-slate-700">刷题轮次</label>
              <select
                value={round}
                onChange={(e) => setRound(e.target.value as PastPaperRound)}
                className={inputCls}
              >
                {PAST_PAPER_ROUNDS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">真题年份 *</label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="col-span-2">
              <label className="text-xs font-semibold text-slate-700">套卷名称 *</label>
              <input
                value={paperName}
                onChange={(e) => setPaperName(e.target.value)}
                placeholder="如：全国统考 408 计算机真题"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2.5">
            <div>
              <label className="text-xs font-semibold text-slate-700">得分 *</label>
              <input
                type="number"
                step="0.5"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder="128"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">满分</label>
              <input
                type="number"
                value={fullScore}
                onChange={(e) => setFullScore(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">用时(分)</label>
              <input
                type="number"
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">错题数</label>
              <input
                type="number"
                min={0}
                value={mistakeCount}
                onChange={(e) => setMistakeCount(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-700">刷题日期</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="col-span-2">
              <label className="text-xs font-semibold text-slate-700">复盘总结</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="如：选择错2个，大题时间分配较好"
                className={inputCls}
              />
            </div>
          </div>

          {errorMsg && <p className="text-xs font-medium text-rose-600">{errorMsg}</p>}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存记录
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

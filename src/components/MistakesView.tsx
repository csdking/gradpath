import { useCommandTarget, type CommandTarget } from "../hooks/useCommandTarget";
import {
  applyMistakeReview,
  editMistakeBatch,
  getMistakeMasteredAt,
  updateMistakes,
  updateQuestionBanks,
  type MistakeReviewUndo,
} from "../utils/questionReview";
import { ConfirmModal } from "./ConfirmModal";
import {
  AlertCircle,
  BookMarked,
  Brain,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { lazy, useMemo, useRef, useState } from "react";
import { generateId } from "../db/storage";
import {
  calcNextReviewDate,
  EBBINGHAUS_INTERVALS,
  getTodayStr,
} from "../db/studySeed";
import type { QuestionBankPack } from "../types/questionBank";
import {
  MISTAKE_REASON_TAGS,
  SUBJECT_CATEGORIES,
  type AiConfig,
  type MistakeItem,
  type MistakeMastery,
  type MistakeReasonTag,
  type StudyState,
  type SubjectCategory,
} from "../types/study";
import {
  buildMistakeReviewQuestions,
  mistakeReviewScope,
  upsertMistakeReviewBank,
} from "../utils/mistakeReviewBank";
import { MathText } from "./MathText";
import { MediaImage } from "./MediaImage";
import { ExamExportButtons } from "./ExamExportButtons";
import { exportExamPaper, type ExamExportFormat } from "../utils/examPaperPdfExport";
import { LazyOverlay } from "./ErrorBoundary";
import { errorMessage } from "../utils/errorMessage";
import { validateMemorizeCandidates } from "../utils/memorizeCards";

const MemorizeImportModal = lazy(() => import("./MemorizeImportModal").then((module) => ({ default: module.MemorizeImportModal })));

import { useMistakeFlashcards } from "./mistakes/MistakeFlashcardOverlay";
import { MistakeFormModal } from "./mistakes/MistakeFormModal";
import { ImageLightboxModal } from "./mistakes/ImageLightboxModal";
import { MASTERY_META } from "./mistakes/mistakePresentation";

interface MistakesViewProps {
  commandTarget?: CommandTarget;
  onOpenExamLedger: () => void;
  mistakes: MistakeItem[];
  aiConfig: AiConfig;
  questionBanks: QuestionBankPack[];
  autoStartFlashcardToken?: string | null;
  onConsumeFlashcardToken?: () => void;
  shortcutsBlocked?: boolean;
  onUpdateStudy: (update: (state: StudyState) => StudyState, toastMsg?: string) => void;
  onRateFlashcard: (apply: (state: StudyState) => ReturnType<typeof applyMistakeReview>, message: string) => MistakeReviewUndo | undefined;
  onUndoFlashcard: (undo: (state: StudyState) => StudyState) => boolean;
  onRequestDeleteMistake: (item: MistakeItem) => void;
  onPushDueMistakesToSchedule?: (dueCount: number, summary: string) => void;
  onNotify?: (msg: string) => void;
}

export function MistakesView({
  commandTarget,
  onOpenExamLedger,
  mistakes,
  aiConfig,
  questionBanks,
  autoStartFlashcardToken,
  onConsumeFlashcardToken,
  shortcutsBlocked,
  onUpdateStudy,
  onRateFlashcard,
  onUndoFlashcard,
  onRequestDeleteMistake,
  onPushDueMistakesToSchedule,
  onNotify,
}: MistakesViewProps) {
  const today = getTodayStr();
  const onChangeMistakes = (update: (items: MistakeItem[]) => MistakeItem[], toast?: string) => {
    const updatedAt = new Date().toISOString();
    onUpdateStudy((state) => updateMistakes(state, update(state.mistakes), updatedAt), toast);
  };
  const onImportMistakeReviewBank = (review: Parameters<typeof upsertMistakeReviewBank>[1], pdfMessage?: string) => {
    onUpdateStudy((state) => {
      const result = upsertMistakeReviewBank(state.questionBanks, review);
      return result.superseded ? state : updateQuestionBanks(state, result.banks);
    }, [pdfMessage, `错题重练包已就绪（${review.questions.length} 题）`].filter(Boolean).join(" · "));
  };
  const [exportingPdf, setExportingPdf] = useState(false);
  const pdfExportInProgress = useRef(false);
  const [batch, setBatch] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [batchReason, setBatchReason] = useState<MistakeReasonTag>(MISTAKE_REASON_TAGS[0]);
  const [batchPoint, setBatchPoint] = useState("");
  const [batchDelete, setBatchDelete] = useState<Set<string> | null>(null);

  // 错题筛选状态
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyDue, setOnlyDue] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState<SubjectCategory | "全部">("全部");
  const [reasonFilter, setReasonFilter] = useState<MistakeReasonTag | "全部">("全部");
  const [masteryFilter, setMasteryFilter] = useState<MistakeMastery | "全部">("全部");
  const [cardFilter, setCardFilter] = useState<"all" | "mistake" | "memorize">("all");
  const targetRow = useCommandTarget<HTMLDivElement>(commandTarget, () => {
    setSearchQuery("");
    setSubjectFilter("全部");
    setCardFilter("all");
    setMasteryFilter("全部");
    setReasonFilter("全部");
    setOnlyDue(false);
  });
  const [importOpen, setImportOpen] = useState(false);

  const [mistakeModal, setMistakeModal] = useState<{
    open: boolean;
    editing?: MistakeItem;
  }>({ open: false });

  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);
  const { startFlashcardSession, overlay: flashcardOverlay } = useMistakeFlashcards({
    mistakes, today, autoStartFlashcardToken, onConsumeFlashcardToken, onRateFlashcard, onUndoFlashcard,
    previewImgUrl, setPreviewImgUrl, shortcutsBlocked: shortcutsBlocked || mistakeModal.open || importOpen || Boolean(batchDelete),
  });

  const mistakeStats = useMemo(() => {
    const total = mistakes.length;
    const dueCount = mistakes.filter(
      (m) => m.mastery !== "mastered" && m.nextReviewDate <= today,
    ).length;
    const reviewingCount = mistakes.filter((m) => m.mastery === "reviewing").length;
    const masteredCount = mistakes.filter((m) => m.mastery === "mastered").length;
    const masteryPct = total > 0 ? Math.round((masteredCount / total) * 100) : 0;
    const memorizeCount = mistakes.filter((m) => m.cardType === "memorize").length;
    const dueMemorize = mistakes.filter((m) => m.cardType === "memorize" && m.mastery !== "mastered" && m.nextReviewDate <= today).length;
    return { total, dueCount, reviewingCount, masteredCount, masteryPct, memorizeCount, dueMemorize };
  }, [mistakes, today]);

  const filteredMistakes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mistakes
      .filter((m) => {
        if (onlyDue && (m.mastery === "mastered" || m.nextReviewDate > today)) {
          return false;
        }
        if (cardFilter !== "all" && (m.cardType ?? "mistake") !== cardFilter) return false;
        if (subjectFilter !== "全部" && m.subjectCategory !== subjectFilter) return false;
        if (reasonFilter !== "全部" && !m.reasonTags.includes(reasonFilter)) return false;
        if (masteryFilter !== "全部" && m.mastery !== masteryFilter) return false;
        if (!q) return true;
        return (
          m.chapter.toLowerCase().includes(q) ||
          m.source.toLowerCase().includes(q) ||
          m.question.toLowerCase().includes(q) ||
          m.analysis.toLowerCase().includes(q) ||
          m.clozeHint?.toLowerCase().includes(q) ||
          m.knowledgePoints?.some((point) => point.toLowerCase().includes(q)) ||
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
    mistakes, cardFilter,
    onlyDue,
    today,
    subjectFilter,
    reasonFilter,
    masteryFilter,
    searchQuery,
  ]);
  const filteredQuestionCards = filteredMistakes.filter((card) => card.cardType !== "memorize");

  const handleReviewCheckIn = (item: MistakeItem) => {
    const nextStage = Math.min(EBBINGHAUS_INTERVALS.length - 1, item.reviewStage + 1);
    const nextDate = calcNextReviewDate(nextStage, today);
    const nextMastery: MistakeMastery = nextStage >= 4 ? "mastered" : "reviewing";
    const updatedAt = new Date().toISOString();
    const updated: MistakeItem = {
      ...item,
      reviewStage: nextStage,
      lastReviewedAt: today,
      reviewCount: item.reviewCount + 1,
      nextReviewDate: nextDate,
      mastery: nextMastery,
      updatedAt,
      masteredAt: getMistakeMasteredAt(item, nextMastery, updatedAt),
      lastProgressAt: item.cardType === "memorize" ? updatedAt : item.lastProgressAt,
    };
    onChangeMistakes(
      (items) => items.map((m) => (m === item ? updated : m)),
      nextMastery === "mastered"
        ? `已完成第 ${updated.reviewCount} 次巩固，该卡片已标记为「已攻克」`
        : `已打卡回顾，下次复习日推算至 ${nextDate}`,
    );
  };

  const handleToggleMastered = (item: MistakeItem) => {
    const toMastered = item.mastery !== "mastered";
    const mastery = toMastered ? "mastered" : "reviewing";
    const updatedAt = new Date().toISOString();
    const updated: MistakeItem = {
      ...item,
      mastery,
      nextReviewDate: toMastered ? calcNextReviewDate(5, today) : today,
      updatedAt,
      masteredAt: getMistakeMasteredAt(item, mastery, updatedAt),
      lastProgressAt: toMastered && item.cardType === "memorize" ? updatedAt : item.lastProgressAt,
    };
    onChangeMistakes(
      (items) => items.map((m) => (m === item ? updated : m)),
      toMastered ? "已标为攻克归档" : "已重开巩固计划",
    );
  };

  const handleSaveMistake = (saved: MistakeItem) => {
    const editing = mistakeModal.editing;
    if (editing && !mistakes.includes(editing)) {
      onNotify?.("这张卡片已更新，请重新打开编辑");
      return false;
    }
    setMistakeModal({ open: false });
    onChangeMistakes((items) => editing ? items.map((m) => m === editing ? saved : m) :
      [saved, ...items], editing ? "已更新卡片" : "已收录卡片");
    return true;
  };

  const selectedVisible = new Set(filteredMistakes.filter(({ id }) => selected.has(id)).map(({ id }) => id));
  const updateBatch = (action: Parameters<typeof editMistakeBatch>[2], ids = selectedVisible) => {
    const updatedAt = new Date().toISOString();
    onChangeMistakes((items) => editMistakeBatch(items, ids, action, today, updatedAt), "已更新选中卡片");
    setSelected(new Set());
  };

  const prepareMistakeReview = () => {
    const active = filteredQuestionCards.filter((mistake) => mistake.mastery !== "mastered");
    const selected = (active.length > 0 ? active : filteredQuestionCards).slice(0, 20);
    if (selected.length === 0) {
      onNotify?.("当前筛选下没有可重练的错题");
      return null;
    }
    const scope = mistakeReviewScope({
      subject: subjectFilter, reason: reasonFilter, mastery: masteryFilter, onlyDue, search: searchQuery,
    });
    const scopeLabel = [
      subjectFilter === "全部" ? "全部科目" : subjectFilter,
      reasonFilter === "全部" ? "" : reasonFilter,
      masteryFilter === "全部" ? "" : MASTERY_META[masteryFilter].label,
      onlyDue ? "今日到期" : "",
      searchQuery.trim().toLowerCase(),
    ].filter(Boolean).join(" · ");
    return {
      id: generateId("bank"),
      title: `研路错题重练卷 · ${today} · ${scopeLabel}`,
      subjectCategory: subjectFilter === "全部" ? "通用" as const : subjectFilter,
      scope,
      updatedAt: new Date().toISOString(),
      questions: buildMistakeReviewQuestions(selected, questionBanks),
    };
  };

  const handleExportMistakeReviewPdf = async (format: ExamExportFormat) => {
    if (pdfExportInProgress.current) return;
    const review = prepareMistakeReview();
    if (!review) return;
    pdfExportInProgress.current = true;
    setExportingPdf(true);
    try {
      const result = await exportExamPaper(review.questions, {
        title: review.title,
        subjectLabel: subjectFilter === "全部" ? "多科高频错题" : subjectFilter,
        durationMinutes: Math.max(20, review.questions.length * 4),
        fullScore: review.questions.length * 10,
        includeAnswersSection: true,
        includeShortAnswerLines: true,
        subtitleNote: `共精选 ${review.questions.length} 道错题生成笔试重练卷（文末含参考复盘要点）`,
      }, format);
      if (!result.ok) {
        onNotify?.(result.message);
        return;
      }
      if (format === "canvas") onImportMistakeReviewBank(review, result.message);
      else onNotify?.(result.message);
    } catch (err) {
      onNotify?.(errorMessage("导出错题卷失败", err));
    } finally {
      pdfExportInProgress.current = false;
      setExportingPdf(false);
    }
  };

  const dueMistakeList = useMemo(
    () =>
      mistakes.filter((m) => m.mastery !== "mastered" && m.nextReviewDate <= today),
    [mistakes, today],
  );

  if (flashcardOverlay) return flashcardOverlay;

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题与错题操作 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            错题本与翻卡
          </h1>
          <button type="button" onClick={onOpenExamLedger}
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline">
            <ClipboardCheck size={14} />历年真题与模考台账
          </button>
          <p className="mt-1 text-sm text-slate-500">
            按艾宾浩斯间隔复习错题卡和背诵卡
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={filteredMistakes.length === 0}
                onClick={() => startFlashcardSession(filteredMistakes, "当前筛选卡片")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-600 bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Brain className="h-4 w-4" />
                { `沉浸翻卡 (${filteredMistakes.length})` }
              </button>
                <button
                  type="button"
                  disabled={exportingPdf || filteredQuestionCards.length === 0}
                  onClick={() => {
                    const review = prepareMistakeReview();
                    if (review) onImportMistakeReviewBank(review);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <BookMarked className="h-4 w-4" />
                  生成错题重练包
                </button>
              <details className="relative" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onKeyDown={event => { if (event.key === "Escape") event.currentTarget.open = false; }}>
                <summary className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold">
                  {exportingPdf ? "正在导出…" : "导出 / 打印"}
                </summary>
                <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <ExamExportButtons busy={exportingPdf} disabled={filteredQuestionCards.length === 0}
                    onExport={(format) => void handleExportMistakeReviewPdf(format)} />
                </div>
              </details>
              {onPushDueMistakesToSchedule && dueMistakeList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const topChapters = Array.from(
                      new Set(dueMistakeList.slice(0, 3).map((m) => m.chapter)),
                    ).join("、");
                    onPushDueMistakesToSchedule(dueMistakeList.length, topChapters);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <CalendarPlus className="h-4 w-4" />
                  推到期卡片至日程
                </button>
              )}
              <button
                type="button"
                onClick={() => setMistakeModal({ open: true })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                录入卡片
              </button>
              <button type="button" onClick={() => setImportOpen(true)}
                className="rounded-xl border border-indigo-200 px-4 py-2 text-xs font-semibold text-indigo-700">批量导入背诵卡</button>
            </div>
        </div>
      </div>

          {/* 错题 4 项统计卡片 */}
          <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>卡片总数</span>
                <BookMarked className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {mistakeStats.total} 张
              </div>
              <p className="mt-1 text-xs text-slate-500">错题 {mistakeStats.total - mistakeStats.memorizeCount} · 背诵 {mistakeStats.memorizeCount}</p>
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
                <span className="text-xs text-slate-500">错题 {mistakeStats.dueCount - mistakeStats.dueMemorize} · 背诵 {mistakeStats.dueMemorize}</span>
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
                <span>卡片已攻克率</span>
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
              <select aria-label="卡片类型筛选" value={cardFilter} onChange={(event) => {
                const next = event.target.value as typeof cardFilter;
                setCardFilter(next);
                if (next === "memorize") setReasonFilter("全部");
              }} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                <option value="all">全部卡片</option><option value="mistake">错题卡</option><option value="memorize">背诵卡</option>
              </select>
              <select
                value={reasonFilter}
                disabled={cardFilter === "memorize"}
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

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" aria-pressed={batch} onClick={() => {
              setBatch(!batch);
              setSelected(new Set());
            }} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
              {batch ? "退出批量模式" : "批量管理"}
            </button>
            {batch && <>
              <button type="button" className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                onClick={() => setSelected(new Set(filteredMistakes.map(({ id }) => id)))}>全选当前筛选</button>
              <button type="button" className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                onClick={() => setSelected(new Set())}>取消选择</button>
              <span className="text-xs text-slate-600">已选 {selectedVisible.size} 项</span>
              <button type="button" disabled={!selectedVisible.size} onClick={() => updateBatch({ kind: "master" })}
                className="rounded-lg border px-2 py-1 text-xs text-emerald-700 disabled:opacity-40">批量攻克</button>
              <select aria-label="要追加的错因" className="rounded-lg border px-2 py-1 text-xs" value={batchReason}
                onChange={(event) => setBatchReason(event.target.value as MistakeReasonTag)}>
                {MISTAKE_REASON_TAGS.map((reason) => <option key={reason}>{reason}</option>)}
              </select>
              <button type="button" disabled={!selectedVisible.size} onClick={() => updateBatch({ kind: "reason", reason: batchReason })}
                className="rounded-lg border px-2 py-1 text-xs disabled:opacity-40">追加错因</button>
              <input aria-label="要追加的知识点" placeholder="知识点" value={batchPoint} maxLength={100}
                onChange={(event) => setBatchPoint(event.target.value)} className="w-28 rounded-lg border px-2 py-1 text-xs" />
              <button type="button" disabled={!selectedVisible.size || !batchPoint.trim()}
                onClick={() => updateBatch({ kind: "knowledge", point: batchPoint })}
                className="rounded-lg border px-2 py-1 text-xs disabled:opacity-40">追加知识点</button>
              <button type="button" disabled={!selectedVisible.size} onClick={() => setBatchDelete(selectedVisible)}
                className="rounded-lg border px-2 py-1 text-xs text-rose-700 disabled:opacity-40">批量删除</button>
            </>}
          </div>
          {batchDelete && <ConfirmModal title="批量删除卡片" description={`确认删除选中的 ${batchDelete.size} 张卡片？`}
            confirmText="确认删除" onCancel={() => setBatchDelete(null)} onConfirm={() => {
              updateBatch({ kind: "delete" }, batchDelete);
              setBatchDelete(null);
            }} />}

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
                    ref={commandTarget?.id === item.id ? targetRow : undefined} tabIndex={-1}
                    className={`command-record rounded-2xl border bg-white p-5 shadow-xs transition ${
                      isDue
                        ? "border-rose-200 bg-rose-50/15"
                        : "border-slate-200/90 hover:border-indigo-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {batch && <input type="checkbox" checked={selectedVisible.has(item.id)}
                          aria-label={`选择错题 ${item.question.slice(0, 50)}`}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setSelected((previous) => {
                              const next = new Set(previous);
                              if (checked) next.add(item.id); else next.delete(item.id);
                              return next;
                            });
                          }} />}
                        {item.knowledgePoints?.map((point) => <span key={point}
                          className="rounded bg-indigo-50 px-1.5 text-xs text-indigo-700">{point}</span>)}
                        <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                          {item.subjectCategory}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {item.chapter}
                        </span>
                        <span className="text-xs text-slate-600">{item.cardType === "memorize" ? "背诵卡" : "错题卡"}</span>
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
                          <span className="font-semibold text-slate-500">{item.cardType === "memorize" ? "正面：" : "题目摘要："}</span>
                          <MathText text={item.question} />
                        </div>
                        {item.analysis && (
                          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs leading-relaxed text-slate-700">
                            <span className="font-semibold text-indigo-700">{item.cardType === "memorize" ? "背面：" : "解题思路 / 复盘："}</span>
                            <MathText text={item.analysis} />
                          </div>
                        )}
                        {item.cardType === "memorize" && item.clozeHint && <p className="text-xs text-slate-600">
                          口诀提示：<MathText text={item.clozeHint} />
                        </p>}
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
                            <span className="text-xs text-slate-500">· <MathText text={item.note} /></span>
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
                          <MediaImage
                            source={item.imageDataUrl}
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
      {mistakeModal.open && (
        <MistakeFormModal
          initial={mistakeModal.editing}
          defaultType={cardFilter === "memorize" ? "memorize" : "mistake"}
          onClose={() => setMistakeModal({ open: false })}
          onSave={handleSaveMistake}
        />
      )}
      {importOpen && <LazyOverlay title="批量导入背诵卡" onClose={() => setImportOpen(false)}>
        <MemorizeImportModal existing={mistakes} aiConfig={aiConfig} onClose={() => setImportOpen(false)} onImport={(subject, cards) => {
          const now = new Date().toISOString();
          const additions = cards.map((card): MistakeItem => ({
            id: generateId("mem"), cardType: "memorize", subjectCategory: subject, chapter: "背诵",
            source: "", question: card.front, analysis: card.back, clozeHint: card.hint || undefined, note: "",
            reasonTags: [], mastery: "unmastered", reviewStage: 0, reviewCount: 0,
            nextReviewDate: calcNextReviewDate(0, today), createdAt: now, updatedAt: now,
          }));
          onChangeMistakes((items) => [
            ...validateMemorizeCandidates(cards, items, subject).accepted.map((index) => additions[index]), ...items,
          ], "已导入背诵卡");
          setImportOpen(false);
        }} />
      </LazyOverlay>}

      {previewImgUrl && (
        <ImageLightboxModal
          src={previewImgUrl}
          onClose={() => setPreviewImgUrl(null)}
        />
      )}
    </div>
  );
}

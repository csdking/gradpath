import {
  applyMistakeReview,
  getMistakeMasteredAt,
  undoMistakeReview,
  type MistakeReviewUndo,
} from "../../utils/questionReview";
import { useStudyShortcut } from "../../hooks/useStudyShortcut";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  Eye,
  RotateCcw,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  calcNextReviewDate,
  EBBINGHAUS_INTERVALS,
} from "../../db/studySeed";
import {
  type MistakeItem,
  type MistakeMastery,
  type StudyState,
} from "../../types/study";
import { MathText } from "../MathText";
import { MediaImage } from "../MediaImage";
import { ImageLightboxModal } from "./ImageLightboxModal";
import { MASTERY_META } from "./mistakePresentation";

interface FlashcardSession {
  queue: MistakeItem[];
  index: number;
  flipped: boolean;
  scopeLabel: string;
  finished: boolean;
  forgotIds: string[];
  stats: { forgot: number; fuzzy: number; mastered: number };
  hintShown?: boolean;
}


function fuzzyStage(stage: number) {
  return Math.min(EBBINGHAUS_INTERVALS.length - 1, Math.max(1, stage + 1));
}

type Props = {
  mistakes: MistakeItem[];
  today: string;
  autoStartFlashcardToken?: string | null;
  onConsumeFlashcardToken?: () => void;
  shortcutsBlocked?: boolean;
  onRateFlashcard: (apply: (state: StudyState) => ReturnType<typeof applyMistakeReview>, message: string) => MistakeReviewUndo | undefined;
  onUndoFlashcard: (undo: (state: StudyState) => StudyState) => boolean;
  previewImgUrl: string | null;
  setPreviewImgUrl: (url: string | null) => void;
};

export function useMistakeFlashcards({ mistakes, today, autoStartFlashcardToken, onConsumeFlashcardToken, shortcutsBlocked,
  onRateFlashcard, onUndoFlashcard, previewImgUrl, setPreviewImgUrl }: Props) {
  const [flashcardSession, setRenderedFlashcardSession] = useState<FlashcardSession | null>(null);
  const sessionRef = useRef<FlashcardSession | null>(null);
  const undoStack = useRef<Array<{ undo: MistakeReviewUndo; index: number; stats: FlashcardSession["stats"]; forgotCount: number }>>([]);
  const flashcardRegion = useRef<HTMLDivElement>(null);
  const setFlashcardSession = (next: FlashcardSession | null) => {
    sessionRef.current = next;
    setRenderedFlashcardSession(next);
    if (!next) undoStack.current = [];
  };
  const startFlashcardSession = (queue: MistakeItem[], scopeLabel: string) => {
    if (queue.length === 0) return;
    undoStack.current = [];
    setFlashcardSession({
      queue,
      index: 0,
      flipped: false,
      scopeLabel,
      finished: false,
      forgotIds: [],
      stats: { forgot: 0, fuzzy: 0, mastered: 0 },
    });
  };

  useEffect(() => {
    if (!autoStartFlashcardToken) return;
    const dueQueue = mistakes.filter(
      (m) => m.mastery !== "mastered" && m.nextReviewDate <= today,
    );
    const unmasteredQueue = mistakes.filter((m) => m.mastery !== "mastered");
    const targetQueue =
      dueQueue.length > 0
        ? dueQueue
        : unmasteredQueue.length > 0
          ? unmasteredQueue
          : mistakes;
    const label =
      dueQueue.length > 0
        ? "今日到期艾宾浩斯卡片"
        : unmasteredQueue.length > 0
          ? "全部未攻克卡片"
          : "全部卡片回顾";
    if (targetQueue.length > 0) {
      startFlashcardSession(targetQueue, label);
    }
    onConsumeFlashcardToken?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartFlashcardToken]);

  const handleRateFlashcard = (rating: "forgot" | "fuzzy" | "mastered") => {
    const flashcardSession = sessionRef.current;
    if (!flashcardSession || flashcardSession.finished || !flashcardSession.flipped) return;
    const rawCurr = flashcardSession.queue[flashcardSession.index];
    if (!rawCurr) return;
    const curr = mistakes.find((m) => m.id === rawCurr.id);
    if (!curr) return;

    let nextStage = curr.reviewStage;
    let nextMastery: MistakeMastery = curr.mastery;
    if (rating === "forgot") {
      nextStage = 0;
      nextMastery = "unmastered";
    } else if (rating === "fuzzy") {
      nextStage = fuzzyStage(curr.reviewStage);
      nextMastery = "reviewing";
    } else {
      nextStage = Math.min(
        EBBINGHAUS_INTERVALS.length - 1,
        Math.max(4, curr.reviewStage + 2),
      );
      nextMastery = "mastered";
    }

    const nextDate = calcNextReviewDate(nextStage, today);
    const updatedAt = new Date().toISOString();
    const updated: MistakeItem = {
      ...curr,
      reviewStage: nextStage,
      lastReviewedAt: today,
      reviewCount: curr.reviewCount + 1,
      nextReviewDate: nextDate,
      mastery: nextMastery,
      updatedAt,
      masteredAt: getMistakeMasteredAt(curr, nextMastery, updatedAt),
      lastProgressAt: curr.cardType === "memorize" && rating !== "forgot" ? updatedAt : curr.lastProgressAt,
    };
    const ratingMsg =
      rating === "forgot"
        ? `已标「没记住」，安排明日（${nextDate}）重刷`
        : rating === "fuzzy"
          ? `已标「模糊」，推算至 ${nextDate} 再巩固`
          : "已标记「已掌握」攻克归档";
    const undo = onRateFlashcard((state) => applyMistakeReview(state, curr, updated, updatedAt), ratingMsg);
    if (!undo) return;
    undoStack.current.push({ undo, index: flashcardSession.index, stats: flashcardSession.stats,
      forgotCount: flashcardSession.forgotIds.length });

    const nextForgotIds =
      rating === "forgot" && !flashcardSession.forgotIds.includes(curr.id)
        ? [...flashcardSession.forgotIds, curr.id]
        : flashcardSession.forgotIds;
    const nextStats = {
      ...flashcardSession.stats,
      [rating]: flashcardSession.stats[rating] + 1,
    };
    const nextIdx = flashcardSession.index + 1;
    const isFinished = nextIdx >= flashcardSession.queue.length;

    setFlashcardSession({
      ...flashcardSession,
      index: isFinished ? flashcardSession.index : nextIdx,
      flipped: false,
      hintShown: false,
      finished: isFinished,
      forgotIds: nextForgotIds,
      stats: nextStats,
    });
  };

  const handleUndo = () => {
    const session = sessionRef.current;
    const step = undoStack.current[undoStack.current.length - 1];
    if (!session || !step || !onUndoFlashcard((state) => undoMistakeReview(state, step.undo))) return;
    undoStack.current.pop();
    setFlashcardSession({ ...session, index: step.index, finished: false, flipped: true, hintShown: false,
      forgotIds: session.forgotIds.slice(0, step.forgotCount), stats: step.stats });
  };

  const flashcardQueue = flashcardSession?.queue;
  useEffect(() => {
    if (flashcardQueue) {
      flashcardRegion.current?.focus({ preventScroll: true });
      flashcardRegion.current?.scrollIntoView({ block: "start" });
    }
  }, [flashcardQueue, flashcardSession?.index, flashcardSession?.finished]);

  useStudyShortcut(Boolean(flashcardSession), (event) => {
    if (shortcutsBlocked || previewImgUrl || event.repeat) return;
    const session = sessionRef.current;
    if (!session) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setFlashcardSession(null);
      return;
    }
    if (event.key.toLowerCase() === "z") {
      event.preventDefault();
      handleUndo();
      return;
    }
    if (session.finished) return;
    if (event.key === " ") {
      event.preventDefault();
      setFlashcardSession({ ...session, flipped: !session.flipped });
    } else if (session.flipped && /^[1-3]$/.test(event.key)) {
      event.preventDefault();
      const ratings = ["forgot", "fuzzy", "mastered"] as const;
      handleRateFlashcard(ratings[Number(event.key) - 1]);
    }
  });

  const overlay = flashcardSession && <MistakeFlashcardOverlay today={today} session={flashcardSession} mistakes={mistakes}
    region={flashcardRegion} setSession={setFlashcardSession} startFlashcardSession={startFlashcardSession}
    previewImgUrl={previewImgUrl} setPreviewImgUrl={setPreviewImgUrl} handleRateFlashcard={handleRateFlashcard}
    handleUndo={handleUndo} canUndo={undoStack.current.length > 0} />;
  return { overlay, startFlashcardSession };
}

function MistakeFlashcardOverlay({ today, session: flashcardSession, mistakes, region: flashcardRegion, setSession: setFlashcardSession,
  startFlashcardSession, previewImgUrl, setPreviewImgUrl, handleRateFlashcard, handleUndo, canUndo }: {
  today: string;
  session: FlashcardSession;
  mistakes: MistakeItem[];
  region: React.RefObject<HTMLDivElement | null>;
  setSession: (session: FlashcardSession | null) => void;
  startFlashcardSession: (queue: MistakeItem[], label: string) => void;
  previewImgUrl: string | null;
  setPreviewImgUrl: (url: string | null) => void;
  handleRateFlashcard: (rating: "forgot" | "fuzzy" | "mastered") => void;
  handleUndo: () => void;
  canUndo: boolean;
}) {
    const answer = useRef<HTMLDivElement>(null);
    useEffect(() => {
      if (flashcardSession.flipped) answer.current?.scrollIntoView({ block: "nearest" });
    }, [flashcardSession.flipped, flashcardSession.index]);
    const rawCard = flashcardSession.queue[flashcardSession.index];
    const currCard = rawCard
      ? mistakes.find((m) => m.id === rawCard.id) ?? rawCard
      : null;
    const progressCount = flashcardSession.finished
      ? flashcardSession.queue.length
      : flashcardSession.index;
    const progressPct = Math.round(
      (progressCount / Math.max(1, flashcardSession.queue.length)) * 100,
    );

    return (
      <div ref={flashcardRegion} tabIndex={0} aria-label="错题翻卡" className="flash-session mx-auto max-w-4xl space-y-4 px-3 py-5 outline-none sm:px-6">
        {/* 沉浸背诵顶栏 */}
        <div className="study-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setFlashcardSession(null)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回卡片列表
            </button>
            <button type="button" disabled={!canUndo} onClick={handleUndo}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 disabled:opacity-40">
              撤回评分（Z）
            </button>
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Brain className="h-4 w-4 text-indigo-600" />
                <span>沉浸式翻卡背诵 · {flashcardSession.scopeLabel}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                快捷键：Space 翻面 · 1 没记住 / 2 模糊 / 3 已掌握 · Z 撤回 · Esc 退出
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-xs font-bold text-indigo-700">
              已评 {progressCount} / {flashcardSession.queue.length}
            </span>
          </div>
        </div>

        {/* 进度条 */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div
            className="h-full rounded-full bg-linear-to-r from-indigo-500 to-violet-500 motion-safe:transition-[width]"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {flashcardSession.finished || !currCard ? (
          <div className="rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">
              本轮翻卡背诵已完成！
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              共回顾 {flashcardSession.queue.length} 张记忆卡片，系统已按艾宾浩斯遗忘曲线重排下次复习日
            </p>

            <div className="mx-auto mt-5 grid max-w-md grid-cols-3 gap-3 text-xs">
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3">
                <div className="text-slate-500">没记住</div>
                <div className="mt-1 text-lg font-extrabold text-rose-700">
                  {flashcardSession.stats.forgot}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
                <div className="text-slate-500">模糊巩固</div>
                <div className="mt-1 text-lg font-extrabold text-amber-700">
                  {flashcardSession.stats.fuzzy}
                </div>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="text-slate-500">已掌握</div>
                <div className="mt-1 text-lg font-extrabold text-emerald-700">
                  {flashcardSession.stats.mastered}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {flashcardSession.forgotIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const retryQueue = mistakes.filter((m) =>
                      flashcardSession.forgotIds.includes(m.id),
                    );
                    startFlashcardSession(retryQueue, "重点重刷没记住的卡片");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  立即重刷没记住的 {flashcardSession.forgotIds.length} 题
                </button>
              )}
              <button
                type="button"
                onClick={() => setFlashcardSession(null)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                返回卡片列表
              </button>
            </div>
          </div>
        ) : (
          <div key={currCard.id} className="study-panel flash-sheet p-4 sm:p-6">
            {/* 卡片元信息 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700">
                  {currCard.subjectCategory}
                </span>
                <span className="font-semibold text-slate-800">{currCard.chapter}</span>
                {currCard.source && (
                  <span className="text-slate-400">· {currCard.source}</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {currCard.reasonTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600"
                  >
                    #{tag}
                  </span>
                ))}
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ${MASTERY_META[currCard.mastery].cls}`}
                >
                  {MASTERY_META[currCard.mastery].label} · 已复习 {currCard.reviewCount} 次
                </span>
              </div>
            </div>

            {/* 正面：题干与题图 */}
            <div
              onClick={() => {
                if (!flashcardSession.flipped) {
                  setFlashcardSession({ ...flashcardSession, flipped: true });
                }
              }}
              className={`flash-front mt-4 min-h-[145px] rounded-2xl border border-indigo-100 p-5 ${
                !flashcardSession.flipped
                  ? "cursor-pointer transition hover:border-indigo-300"
                  : ""
              }`}
            >
              <div className="mb-2 text-[11px] font-bold tracking-wide text-indigo-600 uppercase">
                {currCard.cardType === "memorize" ? "背诵卡正面" : "卡片正面 · 先回忆解题思路与关键要点"}
              </div>
              <div className="whitespace-pre-wrap text-base leading-relaxed font-medium text-slate-900">
                <MathText text={currCard.question} />
              </div>

              {currCard.imageDataUrl && (
                <div className="mt-4">
                  <div className="logo-surface inline-block overflow-hidden rounded-xl border border-slate-200 p-1.5">
                    <MediaImage
                      source={currCard.imageDataUrl}
                      alt="错题原图"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewImgUrl(currCard.imageDataUrl!);
                      }}
                      className="max-h-60 cursor-zoom-in rounded-lg object-contain"
                    />
                  </div>
                </div>
              )}
            </div>
            {currCard.cardType === "memorize" && currCard.clozeHint && !flashcardSession.flipped &&
              <div className="mt-3 text-sm">
                <button type="button" className="text-indigo-700 underline" onClick={() => {
                  setFlashcardSession({ ...flashcardSession, hintShown: !flashcardSession.hintShown });
                  flashcardRegion.current?.focus({ preventScroll: true });
                }}>
                  {flashcardSession.hintShown ? "收起口诀" : "看口诀提示"}
                </button>
                {flashcardSession.hintShown && <div className="mt-2 whitespace-pre-wrap"><MathText text={currCard.clozeHint} /></div>}
              </div>}

            {/* 背面或翻面提示 */}
            {!flashcardSession.flipped ? (
              <div className="mt-5 flex flex-col items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFlashcardSession({ ...flashcardSession, flipped: true })
                  }
                  className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-7 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  <Eye className="h-4 w-4" />
                  翻看答案与解析（Space）
                </button>
                <span className="text-[11px] text-slate-400">
                  没记住 · 明天复习　模糊 · {calcNextReviewDate(fuzzyStage(currCard.reviewStage), today).slice(5)} 巩固　掌握 · 归档
                </span>
              </div>
            ) : (
              <div ref={answer} className="flash-back mt-4 space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-800">
                    <span>{currCard.cardType === "memorize" ? "背诵卡背面" : "卡片背面 · 标准解析与反思"}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFlashcardSession({ ...flashcardSession, flipped: false })
                      }
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-700"
                    >
                      翻回正面
                    </button>
                  </div>
                  <div className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                    <MathText text={currCard.analysis || "暂无解析，建议点击列表编辑补充。"} />
                  </div>
                  {currCard.note && (
                    <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900">
                      <span className="font-bold">我的反思：</span>
                      <MathText text={currCard.note} />
                    </div>
                  )}
                </div>

                {/* 艾宾浩斯三档自评 */}
                <div className="flash-ratings grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleRateFlashcard("forgot")}
                    className="flex flex-col items-center rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-center transition hover:bg-rose-100"
                  >
                    <span className="text-xs font-bold text-rose-700">
                      1 · 没记住
                    </span>
                    <span className="mt-0.5 text-[11px] text-rose-600">
                      {calcNextReviewDate(0, today).slice(5)} 重刷
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRateFlashcard("fuzzy")}
                    className="flex flex-col items-center rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-center transition hover:bg-amber-100"
                  >
                    <span className="text-xs font-bold text-amber-800">
                      2 · 模糊需巩固
                    </span>
                    <span className="mt-0.5 text-[11px] text-amber-700">
                      {calcNextReviewDate(fuzzyStage(currCard.reviewStage), today).slice(5)} 再巩固
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRateFlashcard("mastered")}
                    className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center transition hover:bg-emerald-100"
                  >
                    <span className="text-xs font-bold text-emerald-700">
                      3 · 完全掌握
                    </span>
                    <span className="mt-0.5 text-[11px] text-emerald-600">
                      攻克归档
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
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

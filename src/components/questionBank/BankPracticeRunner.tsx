import { getPracticeShortcut } from "../../utils/studyShortcuts";
import { useStudyShortcut } from "../../hooks/useStudyShortcut";
import { resolveBankExam } from "../../utils/examScheme";
import { matchesBankMistake } from "../../utils/mistakeReviewBank";
import { errorMessage } from "../../utils/errorMessage";
import {
  ArrowLeft,
  Award,
  BookMarked,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  Timer,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { generateId } from "../../db/storage";
import { getTodayStr } from "../../db/studySeed";
import { useModalEscape } from "../../hooks/useModalEscape";
import type {
  BankQuestion,
  QuestionAttempt,
  QuestionBankPack,
} from "../../types/questionBank";
import { MathText } from "../MathText";
import { MediaImage } from "../MediaImage";
import {
  applyPracticeEdit,
  extractChoiceLetters,
  getPracticeClock,
  hasPracticeAnswer,
  needsShortReview,
  PRACTICE_DRAFT_KEY,
  readPracticeDraft,
  selectPracticeQuestions,
  serializePracticeDraft,
  type PracticeDraft,
  type PracticeMode,
} from "../../utils/questionPractice";
import { ConfirmModal } from "../ConfirmModal";
import { applyQuestionAttempts } from "../../utils/questionReview";
import type { QuestionBankViewProps, StartBankPractice } from "./bankTypes";
import { formatDuration, TYPE_LABEL, DIFFICULTY_LABEL } from "./bankPresentation";

interface PracticeSession extends PracticeDraft {
  bank: QuestionBankPack;
  questions: BankQuestion[];
  submitted: boolean;
  batchImportedMistakes?: boolean;
  examLoggedToPastPaper?: boolean;
}

function isQuestionAnswerCorrect(
  q: BankQuestion,
  userAnswer: string,
  shortMastered?: boolean,
): boolean {
  if (q.type === "short") {
    return Boolean(shortMastered);
  }
  const selected = extractChoiceLetters(userAnswer);
  return Boolean(selected) && selected === extractChoiceLetters(q.answer);
}


type PracticeProps = Pick<QuestionBankViewProps, "shortcutsBlocked" | "subjects" | "questionBanks" |
  "questionAttempts" | "mistakes" | "onUpdateStudy" | "onNotify" | "onAddMistakeFromQuestion" |
  "onBatchAddMistakes" | "onRecordMockExamPaper"> & { instantFeedbackDefault: boolean; onStart: () => void };

export function useBankPractice({
  shortcutsBlocked, subjects, questionBanks, questionAttempts, mistakes, onUpdateStudy, onNotify,
  onAddMistakeFromQuestion, onBatchAddMistakes, onRecordMockExamPaper, instantFeedbackDefault, onStart,
}: PracticeProps) {
  const [session, setRenderedSession] = useState<PracticeSession | null>(null);
  const sessionRef = useRef<PracticeSession | null>(null);
  const [draftRaw, setDraftRaw] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const pendingDraftRaw = session ? null : draftRaw;
  const draft = useMemo(
    () => pendingDraftRaw ? readPracticeDraft(pendingDraftRaw, questionBanks) : null,
    [pendingDraftRaw, questionBanks],
  );
  const reviewDraft = draft?.draft.finishedAt !== undefined;
  const storageWarningShown = useRef(false);

  const writeDraft = useCallback((raw: string | null) => {
    if (raw === null) setDraftRaw(null);
    try {
      if (raw === null) window.localStorage.removeItem(PRACTICE_DRAFT_KEY);
      else window.localStorage.setItem(PRACTICE_DRAFT_KEY, raw);
      return true;
    } catch {
      if (!storageWarningShown.current) {
        storageWarningShown.current = true;
        onNotify("题库草稿无法写入本机，离开页面前请交卷");
      }
      return false;
    }
  }, [onNotify]);

  const setSession = (
    update: PracticeSession | null | ((previous: PracticeSession | null) => PracticeSession | null),
  ) => {
    const previous = sessionRef.current;
    const candidate = typeof update === "function" ? update(previous) : update;
    const next = previous && !previous.submitted && candidate && !candidate.submitted
      ? applyPracticeEdit(previous, candidate, Date.now())
      : candidate;
    if (previous === next) return false;
    sessionRef.current = next;
    setRenderedSession(next);
    const pendingReview = next?.submitted && next.questions.some((q) => needsShortReview(next, q));
    if (next && (!next.submitted || pendingReview)) {
      writeDraft(serializePracticeDraft(next));
    } else if (!previous?.submitted || previous.questions.some((q) => needsShortReview(previous, q))) {
      writeDraft(null);
    }
    return true;
  };

  useEffect(() => {
    try {
      setDraftRaw(window.localStorage.getItem(PRACTICE_DRAFT_KEY));
    } catch {
      // Practice remains available if browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!pendingDraftRaw || draft) return;
    setDraftRaw(null);
    try {
      if (window.localStorage.getItem(PRACTICE_DRAFT_KEY) === pendingDraftRaw) {
        writeDraft(null);
        onNotify("此前的刷题草稿已失效，请重新开始");
      }
    } catch (error) {
      onNotify(errorMessage("读取本机草稿失败", error));
    }
  }, [pendingDraftRaw, draft, onNotify, writeDraft]);
  useEffect(() => {
    if ((!session || session.submitted) && (!draft || reviewDraft || draft.draft.examEndAt === null)) return;
    const refresh = () => setNow(Date.now());
    refresh();
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [session?.id, session?.submitted, draft?.draft.id, reviewDraft]);

  const [previewQuestionImg, setPreviewQuestionImg] = useState<string | null>(null);

  const startSession: StartBankPractice = (
    pack: QuestionBankPack,
    mode: PracticeMode,
    minutes = 0,
    shuffle = mode === "random",
    settings: Pick<QuestionBankPack, "examSubjectId" | "examFullScore"> = pack,
  ) => {
    if (draft || (sessionRef.current && !sessionRef.current.submitted)) {
      onNotify("已有进行中的草稿，请先继续或放弃");
      return;
    }
    const questions = selectPracticeQuestions(pack, questionAttempts, mode, shuffle);
    if (questions.length === 0) {
      onNotify(mode === "unseen" ? "已完成本题库全部新题"
        : mode === "second_round" ? "当前题包没有曾答错的题目，完成首刷后再试"
        : mode === "wrong_only"
        ? "当前题库暂无错题，先刷几道题或切换其他模式"
        : "当前题库没有题目，请先添加题目");
      return;
    }

    const categories = new Set(questions.map((question) => question.subjectCategory));
    const category = pack.subjectCategory !== "通用" ? pack.subjectCategory
      : categories.size === 1 ? questions[0].subjectCategory : "其他";
    const scoring = resolveBankExam(subjects, category, pack.title, settings);
    const startedAt = Date.now();
    const timeLimitSec = mode === "mock_exam"
      ? Math.max(5, Math.min(240, Math.round(minutes) || 60)) * 60
      : null;
    setNow(startedAt);
    setSession({
      id: generateId("exam"),
      bankId: pack.id,
      examSubjectId: scoring.subject?.id ?? "",
      examFullScore: scoring.fullScore,
      bank: pack,
      mode,
      instantFeedback: mode !== "mock_exam" && instantFeedbackDefault,
      questions,
      questionIds: questions.map((question) => question.id),
      currentIndex: 0,
      answers: {},
      checkedIds: {},
      shortMastered: {},
      flaggedIds: {},
      notes: {},
      timeLimitSec,
      startedAt,
      examEndAt: timeLimitSec === null ? null : startedAt + timeLimitSec * 1000,
      submitted: false,
    });
    onStart();
  };

  const saveAndReturn = () => {
    const current = sessionRef.current;
    if (!current) return;
    const raw = serializePracticeDraft(current);
    storageWarningShown.current = false;
    if (!writeDraft(raw)) return;
    setDraftRaw(raw);
    sessionRef.current = null;
    setRenderedSession(null);
    onNotify(current.submitted ? "已保留自评进度" : current.mode === "mock_exam" ? "草稿已保存，模考继续计时" : "已保存，可从题库继续作答");
  };

  const resumeDraft = () => {
    if (!draft) return;
    setNow(Date.now());
    setSession({ ...draft.draft, bank: draft.bank, questions: draft.questions, submitted: reviewDraft });
    onStart();
  };

  const recordAttemptForQuestions = (
    sess: PracticeSession,
    targetQuestions: BankQuestion[],
  ) => {
    const now = new Date().toISOString();
    const next: QuestionAttempt[] = [];
    for (const q of targetQuestions) {
      const userAnswer = sess.answers[q.id] ?? "";
      if (!hasPracticeAnswer(sess, q.id)) continue;
      const correct = isQuestionAnswerCorrect(
        q,
        userAnswer,
        sess.shortMastered[q.id],
      );
      next.push({
        questionId: q.id,
        bankId: sess.bank.id,
        lastUserAnswer: userAnswer,
        isCorrect: correct,
        attemptCount: 1,
        wrongCount: Number(!correct),
        updatedAt: now,
      });
    }
    if (next.length) {
      const today = getTodayStr();
      onUpdateStudy((state) => applyQuestionAttempts(state, next, today));
    }
  };

  const handleSelectOption = (q: BankQuestion, optLetter: string) => {
    const session = sessionRef.current;
    if (!session || session.submitted || getPracticeClock(session, Date.now()).expired) return;
    if (session.checkedIds[q.id]) return;

    if (q.type === "single") {
      setSession({
        ...session,
        answers: { ...session.answers, [q.id]: optLetter },
      });
    } else if (q.type === "multiple") {
      const curr = (session.answers[q.id] ?? "").split("").filter(Boolean);
      const exists = curr.includes(optLetter);
      const nextCode = exists
        ? curr.filter((c) => c !== optLetter).sort().join("")
        : [...curr, optLetter].sort().join("");
      setSession({
        ...session,
        answers: { ...session.answers, [q.id]: nextCode },
      });
    }
  };

  const handleCheckSingleQuestion = (q: BankQuestion) => {
    const session = sessionRef.current;
    if (!session || session.checkedIds[q.id] || session.submitted || getPracticeClock(session, Date.now()).expired) return;
    const ans = session.answers[q.id] ?? "";
    if (q.type !== "short" && !ans.trim()) {
      onNotify("请先选择答案再核对");
      return;
    }
    const nextSession: PracticeSession = {
      ...session,
      checkedIds: { ...session.checkedIds, [q.id]: true },
    };
    if (setSession(nextSession) && q.type !== "short") {
      recordAttemptForQuestions(nextSession, [q]);
    }
  };

  const handleMarkShortSelf = (q: BankQuestion, mastered: boolean) => {
    const session = sessionRef.current;
    if (!session || q.type !== "short" || session.shortMastered[q.id] !== undefined) return;
    if (session.submitted && !needsShortReview(session, q)) return;
    const nextSession: PracticeSession = {
      ...session,
      checkedIds: { ...session.checkedIds, [q.id]: true },
      shortMastered: { ...session.shortMastered, [q.id]: mastered },
    };
    if (setSession(nextSession)) recordAttemptForQuestions(nextSession, [q]);
  };

  const handleSubmitFullSession = () => {
    const session = sessionRef.current;
    if (!session || session.submitted) return;
    const now = Date.now();
    const firstReview = session.questions.findIndex((q) => needsShortReview(session, q));
    const checkedAll: Record<string, boolean> = {};
    session.questions.forEach((q) => {
      checkedAll[q.id] = true;
    });
    const nextSession: PracticeSession = {
      ...session,
      currentIndex: firstReview < 0 ? session.currentIndex : firstReview,
      checkedIds: checkedAll,
      submitted: true,
      finishedAt: Math.min(now, session.examEndAt ?? now),
    };
    setSession(nextSession);
    recordAttemptForQuestions(nextSession, session.questions.filter((q) =>
      q.type !== "short" && !session.checkedIds[q.id],
    ));
  };

  const practiceRegion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (session?.id) {
      practiceRegion.current?.focus({ preventScroll: true });
      practiceRegion.current?.scrollIntoView({ block: "start" });
    }
  }, [session?.id]);

  const moveQuestion = (direction: number) => setSession((previous) => {
    if (!previous) return previous;
    const index = Math.max(0, Math.min(previous.questions.length - 1, previous.currentIndex + direction));
    return index === previous.currentIndex ? previous : { ...previous, currentIndex: index };
  });

  useStudyShortcut(Boolean(session), (event) => {
    if (shortcutsBlocked || confirmEnd || previewQuestionImg) return;
    const current = sessionRef.current;
    const question = current?.questions[current.currentIndex];
    if (!current || !question) return;
    const command = getPracticeShortcut(event.key, event.repeat, current, question, Date.now());
    if (!command) return;
    event.preventDefault();
    switch (command.kind) {
      case "move": moveQuestion(command.direction); break;
      case "check": handleCheckSingleQuestion(question); break;
      case "option": handleSelectOption(question, command.option); break;
      case "flag":
        setSession({ ...current, flaggedIds: { ...current.flaggedIds, [question.id]: !current.flaggedIds[question.id] } });
        break;
      case "mistake":
        if (!mistakes.some((mistake) => matchesBankMistake(mistake, question, current.bank))) {
          onAddMistakeFromQuestion(question, current.bank.title, current.notes[question.id], current.bankId);
        }
        break;
    }
  });

  const runner = session && <BankPracticeRunner key={session.id} session={session} now={now} subjects={subjects} mistakes={mistakes}
    practiceRegion={practiceRegion} saveAndReturn={saveAndReturn} setSession={setSession}
    handleSubmitFullSession={handleSubmitFullSession} handleCheckSingleQuestion={handleCheckSingleQuestion}
    handleMarkShortSelf={handleMarkShortSelf} handleSelectOption={handleSelectOption}
    onNotify={onNotify} onAddMistakeFromQuestion={onAddMistakeFromQuestion} onBatchAddMistakes={onBatchAddMistakes}
    onRecordMockExamPaper={onRecordMockExamPaper} previewQuestionImg={previewQuestionImg} setPreviewQuestionImg={setPreviewQuestionImg} />;
  const draftBanner = <>
      {draft && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm">
          <div>
            <p className="font-semibold text-indigo-900">{draft.bank.title} · {reviewDraft ? "已交卷，待自评" : draft.draft.mode === "unseen" ? "新题练习草稿" : draft.bank.topicPracticeScope ? "补漏小卷草稿"
              : draft.draft.mode === "mock_exam" ? "限时模考草稿"
                : draft.draft.mode === "second_round" ? "二刷提分草稿" : "刷题草稿"}</p>
            <p className="text-xs text-indigo-700">
              第 {draft.draft.currentIndex + 1}/{draft.questions.length} 题
              {!reviewDraft && draft.draft.examEndAt !== null && (getPracticeClock(draft.draft, now).expired
                ? " · 模考已到时，可交卷查看成绩"
                : ` · 剩余 ${formatDuration(getPracticeClock(draft.draft, now).remainingSec ?? 0)}`)}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={resumeDraft} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">
              {reviewDraft ? "继续自评" : getPracticeClock(draft.draft, now).expired ? "查看并交卷" : "继续作答"}
            </button>
            <button type="button" onClick={() => setConfirmEnd(true)} className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
              放弃草稿
            </button>
          </div>
        </div>
      )}
      {confirmEnd && (
        <ConfirmModal
          title="放弃刷题草稿"
          description="放弃后会清除这次作答、标记与练习进度。"
          confirmText="放弃草稿"
          onCancel={() => setConfirmEnd(false)}
          onConfirm={() => {
            setConfirmEnd(false);
            writeDraft(null);
            onNotify("已放弃刷题草稿");
          }}
        />
      )}
  </>;
  return { runner, draftBanner, draft, startSession };
}

type RunnerProps = Pick<PracticeProps, "subjects" | "mistakes" | "onNotify" | "onAddMistakeFromQuestion" |
  "onBatchAddMistakes" | "onRecordMockExamPaper"> & {
  session: PracticeSession;
  now: number;
  practiceRegion: React.RefObject<HTMLDivElement | null>;
  saveAndReturn: () => void;
  setSession: (update: PracticeSession | null | ((previous: PracticeSession | null) => PracticeSession | null)) => boolean;
  handleSubmitFullSession: () => void;
  handleCheckSingleQuestion: (question: BankQuestion) => void;
  handleSelectOption: (question: BankQuestion, option: string) => void;
  handleMarkShortSelf: (question: BankQuestion, mastered: boolean) => void;
  previewQuestionImg: string | null;
  setPreviewQuestionImg: (url: string | null) => void;
};

function BankPracticeRunner({ session, now, subjects, mistakes, practiceRegion, saveAndReturn,
  setSession, handleSubmitFullSession, handleCheckSingleQuestion, handleSelectOption, handleMarkShortSelf, onNotify,
  onRecordMockExamPaper, onAddMistakeFromQuestion, onBatchAddMistakes, previewQuestionImg, setPreviewQuestionImg }: RunnerProps) {
  const previewLayer = useModalEscape<HTMLDivElement>(() => setPreviewQuestionImg(null), Boolean(previewQuestionImg));
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [ledgerSubjectId, setLedgerSubjectId] = useState<string>();
  const currQ = session.questions[session.currentIndex];
  if (!currQ) {
    return (
      <div className="m-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        当前练习的题目已失效。
        <button type="button" className="ml-3 text-indigo-700 underline" onClick={() => setSession(null)}>
          结束并返回题库
        </button>
      </div>
    );
  }
  const currAns = session.answers[currQ.id] ?? "";
  const currChecked = session.submitted || Boolean(session.checkedIds[currQ.id]);
  const currCorrect = isQuestionAnswerCorrect(
    currQ,
    currAns,
    session.shortMastered[currQ.id],
  );
  const alreadyInMistakes = mistakes.some((mistake) => matchesBankMistake(mistake, currQ, session.bank));

  const unanswered = session.questions.filter((q) => !hasPracticeAnswer(session, q.id));
  const totalAnswered = session.questions.length - unanswered.length;
  const reviewCount = session.submitted ? session.questions.filter((q) => needsShortReview(session, q)).length : 0;
  const canReview = session.shortMastered[currQ.id] === undefined && (!session.submitted || needsShortReview(session, currQ));
  const jumpNext = (matches: (q: BankQuestion) => boolean) => {
    const next = session.questions.findIndex((q, index) => index > session.currentIndex && matches(q));
    const index = next < 0 ? session.questions.findIndex(matches) : next;
    if (index >= 0) setSession({ ...session, currentIndex: index });
    practiceRegion.current?.focus({ preventScroll: true });
  };
  const totalCorrectCount = session.questions.filter((q) => {
    const isDone = session.submitted || Boolean(session.checkedIds[q.id]);
    if (!isDone) return false;
    return isQuestionAnswerCorrect(
      q,
      session.answers[q.id] ?? "",
      session.shortMastered[q.id],
    );
  }).length;

  const isMockMode = session.mode === "mock_exam";
  const { elapsedSec, remainingSec, expired } = getPracticeClock(session, session.finishedAt ?? now);
  const isTimeWarning = remainingSec !== null && remainingSec <= 300 && !session.submitted;
  const flaggedCount = session.questions.filter((q) => session.flaggedIds[q.id]).length;
  const wrongQuestions = session.submitted
    ? session.questions.filter(
        (q) =>
          !isQuestionAnswerCorrect(
            q,
            session.answers[q.id] ?? "",
            session.shortMastered[q.id],
          ),
      )
    : [];
  const sessionAccuracyPct =
    session.questions.length > 0
      ? Math.round((totalCorrectCount / session.questions.length) * 100)
      : 0;
  const questionCategories = new Set(session.questions.map((question) => question.subjectCategory));
  const baseCategory = session.bank.subjectCategory !== "通用"
    ? session.bank.subjectCategory
    : questionCategories.size === 1 ? session.questions[0].subjectCategory : "其他";
  const { fullScore, subject } = resolveBankExam(subjects, baseCategory, session.bank.title, {
    examSubjectId: session.examSubjectId ?? session.bank.examSubjectId,
    examFullScore: session.examFullScore ?? session.bank.examFullScore,
  });
  const sessionCategory = subject?.category ?? baseCategory;
  const matchingSubjects = subjects.filter(item => item.category === sessionCategory);
  const ledgerSubject = ledgerSubjectId ?? subject?.id ?? "";
  const scaledScore = Math.round((totalCorrectCount / session.questions.length) * fullScore);
  const typeBreakdown = (["single", "multiple", "short"] as const)
    .map((t) => {
      const items = session.questions.filter((q) => q.type === t);
      if (items.length === 0) return null;
      const okCount = items.filter((q) =>
        isQuestionAnswerCorrect(
          q,
          session.answers[q.id] ?? "",
          session.shortMastered[q.id],
        ),
      ).length;
      return {
        type: t,
        label: TYPE_LABEL[t],
        total: items.length,
        correct: okCount,
        pct: Math.round((okCount / items.length) * 100),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const avgSecPerQuestion =
    session.questions.length > 0
      ? Math.max(1, Math.round(elapsedSec / session.questions.length))
      : 0;
  const currFlagged = Boolean(session.flaggedIds[currQ.id]);

  return (
    <div ref={practiceRegion} tabIndex={0} aria-label="刷题与模考工作台"
      className="mx-auto max-w-5xl space-y-4 p-3 outline-none md:p-6">
      <p className="rounded-xl bg-indigo-50/60 px-3 py-2 text-xs text-slate-600">
        快捷键：A–D / 1–4 选答案 · Enter 核对或下一题 · ← / → 翻题 · F 标记待查 · M 收入错题本
      </p>
      {/* 刷题 / 模考顶栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-3.5 shadow-xs">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => session.submitted && !reviewCount ? setSession(null) : saveAndReturn()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {reviewCount ? "保存自评进度" : session.submitted ? "返回题库列表" : isMockMode ? "保存返回（继续计时）" : "保存并返回"}
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-sm font-bold text-slate-900">
                {session.bank.title}
              </h2>
              {isMockMode && (
                <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-200">
                  {session.bank.topicPracticeScope ? "定向补漏" : "限时模考"}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500">
              {session.mode === "mock_exam"
                ? session.bank.topicPracticeScope ? "15 分钟定向补漏" : "全真计时模考（统一判分）"
                : session.mode === "random"
                  ? "随机抽题"
                  : session.mode === "wrong_only"
                    ? "错题重练"
                    : session.mode === "unseen" ? "只练新题" : session.mode === "second_round" ? "二刷提分" : "顺序刷题"}{" "}
              · 第 {session.currentIndex + 1} / {session.questions.length} 题
              {flaggedCount > 0 ? ` · 待查 ${flaggedCount} 题` : ""}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {remainingSec !== null ? (
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
                isTimeWarning
                  ? "animate-pulse bg-rose-100 text-rose-700"
                  : "bg-indigo-50 text-indigo-700"
              }`}
            >
              <Timer className="h-3.5 w-3.5" />
              {session.submitted
                ? `用时 ${formatDuration(elapsedSec)}`
                : `剩余 ${formatDuration(remainingSec)}`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
              <Clock className="h-3.5 w-3.5 text-indigo-600" />
              {formatDuration(elapsedSec)}
            </span>
          )}

          {reviewCount > 0 ? (
            <button type="button" className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
              onClick={() => jumpNext((q) => needsShortReview(session, q))}>定位待自评题 · {reviewCount}</button>
          ) : session.submitted ? (
            <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
              本次答对 {totalCorrectCount} / {session.questions.length} 题（
              {sessionAccuracyPct}%）
            </span>
          ) : (
            <button
              type="button"
              onClick={() => !expired && unanswered.length ? setConfirmSubmit(true) : handleSubmitFullSession()}
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
            >
              {expired ? "交卷并查看成绩" : `交卷并统一判分（已做 ${totalAnswered}/${session.questions.length}）`}
            </button>
          )}
        </div>
      </div>

      {expired && !session.submitted && (
        <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          模考时间已到，已锁定作答。交卷后可查看成绩并计入台账。
        </p>
      )}
      {confirmSubmit && (
        <ConfirmModal
          title={`还有 ${unanswered.length} 道题未答`}
          description="交卷后无法继续作答，未答题按零分计算。取消后可点「跳至未答题」定位漏题。"
          confirmText="仍然交卷"
          danger={false}
          onCancel={() => setConfirmSubmit(false)}
          onConfirm={() => {
            setConfirmSubmit(false);
            handleSubmitFullSession();
          }}
        />
      )}

      {reviewCount > 0 && (
        <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          已交卷，还有 {reviewCount} 道简答题待自评。请对照参考要点评分，全部评完后显示成绩。
        </p>
      )}
      {/* 交卷后的整卷成绩诊断报告卡 */}
      {session.submitted && !reviewCount && (
        <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/80 via-white to-violet-50/70 p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-indigo-600" />
                <h3 className="text-base font-bold text-slate-900">
                  {isMockMode ? "限时模考成绩诊断报告" : "本轮刷题整卷成绩单"}
                </h3>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                共 {session.questions.length} 题，答对 {totalCorrectCount} 题，未答 {unanswered.length} 题，总耗时{" "}
                {formatDuration(elapsedSec)}（均题 {avgSecPerQuestion} 秒）
                {wrongQuestions.length > 0
                  ? `；有 ${wrongQuestions.length} 道薄弱/错题可一键入错题本`
                  : "；全卷无错题"}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-center">
                <div className="text-[10px] font-medium text-slate-400">
                  折算{sessionCategory}分
                </div>
                <div className="text-lg font-extrabold text-indigo-700">
                  {scaledScore}
                  <span className="text-xs font-medium text-slate-400"> / {fullScore}</span>
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white px-4 py-2 text-center">
                <div className="text-[10px] font-medium text-slate-400">总正确率</div>
                <div className="text-lg font-extrabold text-emerald-700">
                  {sessionAccuracyPct}%
                </div>
              </div>
            </div>
          </div>

          {/* 题型得分明细 */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {typeBreakdown.map((item) => (
              <div
                key={item.type}
                className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span>{item.label}</span>
                  <span>
                    {item.correct}/{item.total}（{item.pct}%）
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      item.pct >= 80
                        ? "bg-emerald-500"
                        : item.pct >= 60
                          ? "bg-indigo-500"
                          : "bg-rose-500"
                    }`}
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {session.questions.length < 10 && onRecordMockExamPaper && !session.bank.topicPracticeScope && (
            <p className="mt-3 text-xs text-amber-800">本次仅练习 {session.questions.length} 道题，折算分仅供参考，不建议计入整卷模考台账。</p>
          )}
          {/* 闭环快捷操作：批量导错题 + 记入台账 */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-indigo-100 pt-3">
            {onBatchAddMistakes && wrongQuestions.length > 0 && (
              <button
                type="button"
                disabled={session.batchImportedMistakes}
                onClick={() => {
                  const added = onBatchAddMistakes(
                    wrongQuestions,
                    session.bank.title,
                    session.notes,
                    session.bankId,
                  );
                  setSession((prev) =>
                    prev ? { ...prev, batchImportedMistakes: true } : prev,
                  );
                  if (added > 0) {
                    onNotify(`已批量收录 ${added} 道错题到错题本并安排明日首次复习`);
                  } else {
                    onNotify("本卷错题均已在错题本中，无需重复收录");
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  session.batchImportedMistakes
                    ? "bg-slate-200 text-slate-500"
                    : "bg-amber-500 text-white hover:bg-amber-600"
                }`}
              >
                <BookMarked className="h-3.5 w-3.5" />
                {session.batchImportedMistakes
                  ? "已批量收入错题本"
                  : `一键导入本卷错题到错题本（${wrongQuestions.length} 题）`}
              </button>
            )}

            {onRecordMockExamPaper && !session.bank.topicPracticeScope && matchingSubjects.length > 1 && (
              <label className="flex min-w-0 max-w-full items-center gap-2 text-xs text-slate-700">
                <span className="shrink-0">计分科目</span>
                <select className="min-w-0 rounded-lg border border-slate-200 bg-white p-2"
                  value={ledgerSubject} disabled={session.examLoggedToPastPaper}
                  onChange={event => setLedgerSubjectId(event.target.value)}>
                  <option value="">暂不分科（仅记入台账）</option>
                  {matchingSubjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
            )}
            {onRecordMockExamPaper && !session.bank.topicPracticeScope && (
              <button
                type="button"
                disabled={session.examLoggedToPastPaper}
                onClick={() => {
                  const minutesUsed = Math.max(1, Math.round(elapsedSec / 60));
                  onRecordMockExamPaper({
                    subjectCategory: sessionCategory,
                    subjectId: ledgerSubject || undefined,
                    year: new Date(session.finishedAt ?? Date.now()).getFullYear(),
                    sourceBankId: session.bankId,
                    sourceSessionId: session.id,
                    recordedAt: new Date(session.finishedAt ?? Date.now()).toISOString(),
                    paperName: `${isMockMode ? "模考" : "整卷"} · ${session.bank.title}`,
                    round: "一刷",
                    score: scaledScore,
                    fullScore,
                    durationMin: minutesUsed,
                    date: getTodayStr(new Date(session.finishedAt ?? Date.now())),
                    mistakeCount: wrongQuestions.length,
                    note: `答对 ${totalCorrectCount}/${session.questions.length} 题（正确率 ${sessionAccuracyPct}%）`,
                  });
                  setSession((prev) =>
                    prev ? { ...prev, examLoggedToPastPaper: true } : prev,
                  );
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  session.examLoggedToPastPaper
                    ? "bg-slate-200 text-slate-500"
                    : "border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"
                }`}
              >
                <Award className="h-3.5 w-3.5" />
                {session.examLoggedToPastPaper
                  ? "已计入套卷与模考台账"
                  : `同步计入套卷与模考台账（${scaledScore}/${fullScore}）`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* 全卷答题卡矩阵 */}
      <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-3.5 shadow-xs">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-700">
            全卷答题卡（已做 {totalAnswered}/{session.questions.length}
            {flaggedCount > 0 ? ` · 待查 ${flaggedCount}` : ""}）
          </span>
          <div className="flex flex-wrap gap-2">
            {unanswered.length > 0 && <button type="button"
              onClick={() => jumpNext((q) => !hasPracticeAnswer(session, q.id))}
              className="rounded-lg bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700">
              跳至未答题（剩 {unanswered.length} 道）
            </button>}
            {flaggedCount > 0 && <button type="button"
              onClick={() => jumpNext((q) => Boolean(session.flaggedIds[q.id]))}
              className="rounded-lg bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-700">
              下一道待查 · {flaggedCount}
            </button>}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded border border-slate-300 bg-slate-50" />
              未答
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded border border-indigo-300 bg-indigo-50" />
              已答
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              待查标星
            </span>
            {session.submitted && (
              <>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded border border-emerald-300 bg-emerald-50" />
                  对
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded border border-rose-300 bg-rose-50" />
                  错
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {session.questions.map((q, idx) => {
            const isCurr = idx === session.currentIndex;
            const isDone = session.submitted || Boolean(session.checkedIds[q.id]);
            const ok = isQuestionAnswerCorrect(
              q,
              session.answers[q.id] ?? "",
              session.shortMastered[q.id],
            );
            const hasAns = hasPracticeAnswer(session, q.id);
            const flagged = Boolean(session.flaggedIds[q.id]);

            let cls = "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100";
            if (isDone && hasAns && !needsShortReview(session, q)) {
              cls = ok
                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                : "border-rose-300 bg-rose-50 text-rose-700";
            } else if (hasAns) {
              cls = "border-indigo-300 bg-indigo-50 text-indigo-700";
            }

            return (
              <button
                key={q.id}
                aria-current={isCurr ? "step" : undefined}
                type="button"
                onClick={() => setSession((previous) => previous && { ...previous, currentIndex: idx })}
                className={`relative flex h-7 w-7 items-center justify-center rounded-lg border text-xs font-bold transition ${cls} ${
                  isCurr ? "ring-2 ring-indigo-500" : ""
                }`}
              >
                {idx + 1}
                {flagged && (
                  <span
                    title="已标记待查"
                    className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-white bg-amber-500"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 当前题卡 */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700">
              {TYPE_LABEL[currQ.type]}
            </span>
            <span className="rounded-lg bg-slate-100 px-2 py-1 font-medium text-slate-700">
              {currQ.subjectCategory} · {currQ.chapter}
            </span>
            <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-500">
              难度：{DIFFICULTY_LABEL[currQ.difficulty]}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {currQ.sourceRef && (
              <span className="text-[11px] text-slate-400">来源：{currQ.sourceRef}</span>
            )}
            {!session.submitted && (
              <button
                type="button"
                disabled={expired}
                onClick={() =>
                  setSession({
                    ...session,
                    flaggedIds: {
                      ...session.flaggedIds,
                      [currQ.id]: !currFlagged,
                    },
                  })
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  currFlagged
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Flag className="h-3 w-3" />
                {currFlagged ? "已标待查" : "标记待查"}
              </button>
            )}
          </div>
        </div>

        {currQ.imageDataUrl && (
          <div className="mt-4 space-y-2">
            <div className="logo-surface overflow-hidden rounded-xl border border-slate-200 p-2">
              <MediaImage
                source={currQ.imageDataUrl}
                alt="PDF原题高清图"
                onClick={() => setPreviewQuestionImg(currQ.imageDataUrl!)}
                className="max-h-96 w-full cursor-zoom-in object-contain"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>已自动保留原版 PDF 数学公式与排版 · 点击图片可放大查看</span>
              <button
                type="button"
                onClick={() => setPreviewQuestionImg(currQ.imageDataUrl!)}
                className="shrink-0 font-medium text-indigo-600 whitespace-nowrap hover:underline"
              >
                放大原图
              </button>
            </div>
          </div>
        )}

        {currQ.imageDataUrl && currQ.preferImageDisplay ? (
          <details className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-500">
            <summary className="cursor-pointer font-medium">
              查看文字层提取文本（公式可能缺失）
            </summary>
            <div className="mt-2 whitespace-pre-wrap text-slate-700">
              <MathText text={currQ.stem} />
            </div>
          </details>
        ) : (
          <div className="mt-4 whitespace-pre-wrap text-base leading-relaxed font-medium text-slate-900">
            <MathText text={currQ.stem} />
          </div>
        )}

        {/* 答题区 */}
        {currQ.type === "short" ? (
          <div className="mt-5 space-y-3">
            <textarea
              rows={4}
              value={currAns}
              disabled={session.submitted || expired}
              onChange={(e) =>
                setSession({
                  ...session,
                  answers: { ...session.answers, [currQ.id]: e.target.value },
                })
              }
              placeholder="请先在此写出核心思路或答案要点，再展开参考要点自我核对..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            {!currChecked ? (
              session.mode !== "mock_exam" ? (
                <button
                  type="button"
                  onClick={() => handleCheckSingleQuestion(currQ)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <BookOpenCheck className="h-3.5 w-3.5" />
                  展开参考要点并核对
                </button>
              ) : (
                <div className="text-[11px] text-slate-400">
                  限时模考进行中：请先写下答案要点，交卷后统一展开参考要点并自评
                </div>
              )
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">
                  {session.submitted && !hasPracticeAnswer(session, currQ.id) ? "本题未答，计零分" : canReview ? "对照下方要点自评，提交后不可修改" : "已自评"}
                </span>
                <button
                  type="button"
                  disabled={!canReview}
                  onClick={() => handleMarkShortSelf(currQ, true)}
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    session.shortMastered[currQ.id] === true
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  要点已掌握
                </button>
                <button
                  type="button"
                  disabled={!canReview}
                  onClick={() => handleMarkShortSelf(currQ, false)}
                  className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    session.shortMastered[currQ.id] === false
                      ? "border-rose-500 bg-rose-50 text-rose-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  还需巩固（计为薄弱）
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-2.5">
            {(currQ.options ?? []).map((optText, idx) => {
              const letter = String.fromCharCode(65 + idx);
              const selected = currAns.includes(letter);
              const isAnswerOption = extractChoiceLetters(currQ.answer).includes(letter);

              let btnCls =
                "border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-indigo-50/50";
              if (currChecked) {
                if (isAnswerOption) {
                  btnCls =
                    "border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500/20";
                } else if (selected && !isAnswerOption) {
                  btnCls = "border-rose-400 bg-rose-50 text-rose-900";
                }
              } else if (selected) {
                btnCls =
                  "border-indigo-500 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-500/20";
              }

              return (
                <button
                  key={letter}
                  type="button"
                  disabled={session.submitted || expired || (session.instantFeedback && currChecked)}
                  onClick={() => handleSelectOption(currQ, letter)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${btnCls}`}
                >
                  <span><MathText text={optText} /></span>
                  {currChecked && isAnswerOption && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  )}
                  {currChecked && selected && !isAnswerOption && (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  )}
                </button>
              );
            })}

            {session.instantFeedback && !currChecked && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => handleCheckSingleQuestion(currQ)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Check className="h-3.5 w-3.5" />
                  确认并核对本题
                </button>
              </div>
            )}
          </div>
        )}

        {/* 核对后的答案与解析 */}
        {currChecked && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                {currQ.type !== "short" && (
                  <>
                    {currCorrect ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        回答正确
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-700">
                        <XCircle className="h-4 w-4" />
                        回答有误（你的选择：{currAns || "未选"}）
                      </span>
                    )}
                    <span className="text-slate-400">·</span>
                  </>
                )}
                <span className="text-slate-900">
                  参考答案：{currQ.type === "short" ? "见下方要点" : <MathText text={currQ.answer} />}
                </span>
              </div>

              <button
                type="button"
                disabled={alreadyInMistakes}
                onClick={() =>
                  onAddMistakeFromQuestion(
                    currQ,
                    session.bank.title,
                    session.notes[currQ.id],
                    session.bankId,
                  )
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                  alreadyInMistakes
                    ? "bg-slate-200 text-slate-500"
                    : "bg-amber-500 text-white hover:bg-amber-600"
                }`}
              >
                <BookMarked className="h-3.5 w-3.5" />
                {alreadyInMistakes ? "已在错题本" : "一键加入错题本"}
              </button>
            </div>

            {currQ.type === "short" && (
              <div className="mt-2.5 whitespace-pre-wrap rounded-xl bg-white p-3 text-xs leading-relaxed text-slate-800 ring-1 ring-slate-200">
                <MathText text={currQ.answer} />
              </div>
            )}

            <div className="mt-2.5 text-xs leading-relaxed text-slate-700">
              <span className="font-bold text-slate-900">解析与思路：</span>
              <MathText text={currQ.analysis} />
            </div>

            <div className="mt-3 border-t border-slate-200/80 pt-3">
              <label className="block text-[11px] font-semibold text-slate-600">
                随手思路笔记（点击「一键加入错题本」时将自动带入错题笔记）
              </label>
              <input
                type="text"
                value={session.notes[currQ.id] ?? ""}
                disabled={expired && !session.submitted}
                onChange={(e) => {
                  const note = e.target.value;
                  setSession((prev) =>
                    prev
                      ? {
                          ...prev,
                          notes: { ...prev.notes, [currQ.id]: note },
                        }
                      : prev,
                  );
                }}
                placeholder="记下自己的卡壳点、公式易错细节或秒杀口诀..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* 题目翻页 */}
        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={session.currentIndex === 0}
            onClick={() =>
              setSession((previous) => previous && { ...previous, currentIndex: previous.currentIndex - 1 })
            }
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            上一题
          </button>
          <button
            type="button"
            disabled={session.currentIndex >= session.questions.length - 1}
            onClick={() =>
              setSession((previous) => previous && { ...previous, currentIndex: previous.currentIndex + 1 })
            }
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            下一题
          </button>
        </div>
      </div>

      {previewQuestionImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={() => setPreviewQuestionImg(null)}
        >
          <div
            className="logo-surface relative max-h-[90vh] max-w-4xl overflow-auto rounded-2xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            ref={previewLayer} role="dialog" aria-modal="true" aria-label="原题图预览"
          >
            <button
              type="button"
              onClick={() => setPreviewQuestionImg(null)}
              className="sticky top-2 float-right rounded-full bg-slate-900/75 p-1.5 text-white hover:bg-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
            <MediaImage
              source={previewQuestionImg}
              alt="放大预览原题图"
              className="h-auto max-w-full rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}

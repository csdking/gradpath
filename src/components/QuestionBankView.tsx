import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookMarked,
  BookOpenCheck,
  Bot,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Cpu,
  Download,
  FileDown,
  FileText,
  Flag,
  FolderPlus,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  SAMPLE_BANK_TEMPLATE_JSON,
  SAMPLE_MANIFEST_SPEC_JSON,
} from "../db/questionBankSeed";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import { useModalEscape } from "../hooks/useModalEscape";
import type {
  BankQuestion,
  QuestionAttempt,
  QuestionBankOrigin,
  QuestionBankPack,
  QuestionDifficulty,
  QuestionType,
  RemoteBankManifest,
  RemoteBankManifestEntry,
  RemoteBankSource,
} from "../types/questionBank";
import {
  SUBJECT_CATEGORIES,
  type AiConfig,
  type MistakeItem,
  type PastPaperRecord,
  type StudyMaterial,
  type SubjectCategory,
} from "../types/study";
import { detectLocalOllama, isAiReady } from "../utils/aiClient";
import {
  compressMaterialImage,
  extractPdfMaterial,
  parseManualOutlineLines,
  type ExtractedOutlineItem,
  type ExtractedPdfQuestionSlice,
} from "../utils/materialExtractor";
import { exportExamPaperPdf } from "../utils/examPaperPdfExport";
import {
  downloadRemoteBankPack,
  fetchRemoteManifest,
  generateBankFromMaterial,
  parseImportedBankJson,
  serializeBankPack,
} from "../utils/questionBankGenerator";
import { ExamPaperComposerPanel } from "./ExamPaperComposerPanel";

interface QuestionBankViewProps {
  questionBanks: QuestionBankPack[];
  questionAttempts: Record<string, QuestionAttempt>;
  remoteBankSources: RemoteBankSource[];
  materials: StudyMaterial[];
  mistakes: MistakeItem[];
  aiConfig: AiConfig;
  incomingDraft?: {
    id: string;
    title: string;
    subjectCategory: SubjectCategory | "通用";
    referenceText: string;
    outlineText?: string;
  } | null;
  onConsumeIncomingDraft?: () => void;
  pendingSubTabToken?: {
    id: string;
    tab: BankSubTab;
    localPdfPath?: string;
    materialTitle?: string;
  } | null;
  onConsumeSubTabToken?: () => void;
  onChangeQuestionBanks: (next: QuestionBankPack[], toastMsg?: string) => void;
  onChangeQuestionAttempts: (next: Record<string, QuestionAttempt>) => void;
  onChangeRemoteSources: (next: RemoteBankSource[], toastMsg?: string) => void;
  onRequestDeleteBank: (pack: QuestionBankPack) => void;
  onAddMistakeFromQuestion: (
    q: BankQuestion,
    bankTitle: string,
    customNote?: string,
  ) => void;
  onBatchAddMistakes?: (
    questions: BankQuestion[],
    bankTitle: string,
    notesByQuestionId?: Record<string, string>,
  ) => number;
  onRecordMockExamPaper?: (record: Omit<PastPaperRecord, "id">) => void;
  onOpenAiConfig: () => void;
  onNotify: (msg: string) => void;
}

export type BankSubTab = "practice" | "compose" | "generate" | "sync";

interface PracticeSession {
  bank: QuestionBankPack;
  mode: "sequential" | "random" | "wrong_only" | "mock_exam";
  instantFeedback: boolean;
  questions: BankQuestion[];
  currentIndex: number;
  answers: Record<string, string>;
  checkedIds: Record<string, boolean>;
  shortMastered: Record<string, boolean>;
  flaggedIds: Record<string, boolean>;
  notes: Record<string, string>;
  timeLimitSec: number | null;
  submitted: boolean;
  elapsedSec: number;
  batchImportedMistakes?: boolean;
  examLoggedToPastPaper?: boolean;
}

function getRecommendedMockMinutes(qCount: number): number {
  if (qCount <= 10) return 15;
  if (qCount <= 25) return 45;
  if (qCount <= 45) return 90;
  return 120;
}

function getSubjectFullScore(category: SubjectCategory | "通用"): number {
  if (category === "政治" || category === "英语") return 100;
  return 150;
}

const ORIGIN_META: Record<QuestionBankOrigin, { label: string; cls: string }> = {
  seed: { label: "内置示范", cls: "bg-indigo-50 text-indigo-700 border border-indigo-200" },
  material_generated: {
    label: "个人资料生成",
    cls: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  },
  imported: { label: "本地导入", cls: "bg-sky-50 text-sky-700 border border-sky-200" },
  remote: { label: "在线订阅", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
};

const TYPE_LABEL: Record<QuestionType, string> = {
  single: "单选题",
  multiple: "多选题",
  short: "简答 / 回忆",
};

const DIFFICULTY_LABEL: Record<QuestionDifficulty, string> = {
  easy: "基础",
  medium: "中等",
  hard: "拔高",
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function normalizeChoiceCode(val: string): string {
  return val
    .toUpperCase()
    .replace(/[^A-F]/g, "")
    .split("")
    .filter((ch, i, arr) => arr.indexOf(ch) === i)
    .sort()
    .join("");
}

function isQuestionAnswerCorrect(
  q: BankQuestion,
  userAnswer: string,
  shortMastered?: boolean,
): boolean {
  if (q.type === "short") {
    return Boolean(shortMastered);
  }
  return normalizeChoiceCode(userAnswer) === normalizeChoiceCode(q.answer);
}

export function QuestionBankView({
  questionBanks,
  questionAttempts,
  remoteBankSources,
  materials,
  mistakes,
  aiConfig,
  incomingDraft,
  onConsumeIncomingDraft,
  pendingSubTabToken,
  onConsumeSubTabToken,
  onChangeQuestionBanks,
  onChangeQuestionAttempts,
  onChangeRemoteSources,
  onRequestDeleteBank,
  onAddMistakeFromQuestion,
  onBatchAddMistakes,
  onRecordMockExamPaper,
  onOpenAiConfig,
  onNotify,
}: QuestionBankViewProps) {
  const [subTab, setSubTab] = useState<BankSubTab>("practice");
  const [subjectFilter, setSubjectFilter] = useState<SubjectCategory | "通用" | "全部">(
    "全部",
  );
  const [originFilter, setOriginFilter] = useState<QuestionBankOrigin | "全部">("全部");
  const [instantFeedbackDefault, setInstantFeedbackDefault] = useState(true);

  // 刷题工作台与限时模考/PDF 导出弹窗
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [mockSetupModal, setMockSetupModal] = useState<{
    pack: QuestionBankPack;
    minutes: number;
    shuffle: boolean;
  } | null>(null);
  const [pdfExportModal, setPdfExportModal] = useState<{
    pack: QuestionBankPack;
    includeAnswers: boolean;
    durationMinutes: number;
  } | null>(null);
  const [exportingCardPdf, setExportingCardPdf] = useState(false);

  useEffect(() => {
    if (!session || session.submitted) return;
    const timer = window.setInterval(() => {
      setSession((prev) =>
        prev && !prev.submitted ? { ...prev, elapsedSec: prev.elapsedSec + 1 } : prev,
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session?.bank.id, session?.submitted]);

  // 个人资料出题状态
  const [sourceInputTab, setSourceInputTab] = useState<"pdf" | "images" | "outline">(
    "pdf",
  );
  const [pdfMode, setPdfMode] = useState<"outline_only" | "page_range" | "parse_existing">(
    "outline_only",
  );
  const [parseExistingTextMode, setParseExistingTextMode] = useState(false);
  const [pdfStartPage, setPdfStartPage] = useState("1");
  const [pdfEndPage, setPdfEndPage] = useState("15");
  const [parsingPdf, setParsingPdf] = useState(false);
  const [pdfMeta, setPdfMeta] = useState<{
    fileName: string;
    pageCount: number;
    hasOutline: boolean;
  } | null>(null);
  const [pdfWarnings, setPdfWarnings] = useState<string[]>([]);

  const [outlineItems, setOutlineItems] = useState<ExtractedOutlineItem[]>([]);
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);
  const [manualOutlineText, setManualOutlineText] = useState("");
  const [referenceText, setReferenceText] = useState("");
  const [referenceSourceKind, setReferenceSourceKind] = useState<
    "pdf" | "web" | "manual"
  >("manual");
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [pdfQuestionSlices, setPdfQuestionSlices] = useState<
    ExtractedPdfQuestionSlice[]
  >([]);
  const [previewQuestionImg, setPreviewQuestionImg] = useState<string | null>(null);

  useModalEscape(() => {
    if (previewQuestionImg) {
      setPreviewQuestionImg(null);
      return;
    }
    if (pdfExportModal) {
      setPdfExportModal(null);
      return;
    }
    if (mockSetupModal) {
      setMockSetupModal(null);
    }
  });

  const [genTitle, setGenTitle] = useState("");
  const [genSubject, setGenSubject] = useState<SubjectCategory>("专业课");

  useEffect(() => {
    if (!incomingDraft) return;
    setSubTab("generate");
    setSourceInputTab("outline");
    setPdfMeta(null);
    setGenTitle(incomingDraft.title);
    setGenSubject(
      incomingDraft.subjectCategory === "通用"
        ? "专业课"
        : incomingDraft.subjectCategory,
    );
    setReferenceText(incomingDraft.referenceText);
    setReferenceSourceKind("web");
    if (incomingDraft.outlineText) {
      setManualOutlineText(incomingDraft.outlineText);
    }
    onConsumeIncomingDraft?.();
  }, [incomingDraft?.id]);

  const [incomingComposerPdf, setIncomingComposerPdf] = useState<{
    id: string;
    filePath: string;
    title?: string;
  } | null>(null);

  useEffect(() => {
    if (!pendingSubTabToken) return;
    setSubTab(pendingSubTabToken.tab);
    if (pendingSubTabToken.localPdfPath) {
      setIncomingComposerPdf({
        id: pendingSubTabToken.id,
        filePath: pendingSubTabToken.localPdfPath,
        title: pendingSubTabToken.materialTitle,
      });
    }
    onConsumeSubTabToken?.();
  }, [pendingSubTabToken?.id]);
  const [genCount, setGenCount] = useState(8);
  const [genDifficulty, setGenDifficulty] = useState<QuestionDifficulty>("medium");
  const [genTypes, setGenTypes] = useState<QuestionType[]>([
    "single",
    "multiple",
    "short",
  ]);
  const [generatingBank, setGeneratingBank] = useState<
    "offline" | "ai" | "ollama" | null
  >(null);
  const [genWarnings, setGenWarnings] = useState<string[]>([]);
  const [lastGeneratedBank, setLastGeneratedBank] = useState<QuestionBankPack | null>(
    null,
  );
  const [lastGenStatsSummary, setLastGenStatsSummary] = useState<string>("");

  const [ollamaState, setOllamaState] = useState<{
    checked: boolean;
    checking: boolean;
    running: boolean;
    models: string[];
    selectedModel: string;
    baseUrl: string;
  }>({
    checked: false,
    checking: false,
    running: false,
    models: [],
    selectedModel: "",
    baseUrl: "http://127.0.0.1:11434/v1",
  });

  // 导入导出与远程订阅状态
  const [pasteBankJson, setPasteBankJson] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [showManifestSpec, setShowManifestSpec] = useState(false);

  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [loadingSourceId, setLoadingSourceId] = useState<string | null>(null);
  const [remoteManifests, setRemoteManifests] = useState<
    Record<string, RemoteBankManifest>
  >({});
  const [downloadingRemoteId, setDownloadingRemoteId] = useState<string | null>(null);

  const aiReady = isAiReady(aiConfig);

  const existingMistakeTexts = useMemo(
    () => mistakes.map((m) => m.question.trim()),
    [mistakes],
  );

  const filteredBanks = useMemo(() => {
    return questionBanks.filter((b) => {
      if (subjectFilter !== "全部" && b.subjectCategory !== subjectFilter) return false;
      if (originFilter !== "全部" && b.origin !== originFilter) return false;
      return true;
    });
  }, [questionBanks, subjectFilter, originFilter]);

  const getBankStats = (pack: QuestionBankPack) => {
    let attempted = 0;
    let correct = 0;
    let wrongOrTodo = 0;
    for (const q of pack.questions) {
      const att = questionAttempts[q.id];
      if (att && att.attemptCount > 0) {
        attempted += 1;
        if (att.isCorrect) correct += 1;
        else wrongOrTodo += 1;
      } else {
        wrongOrTodo += 1;
      }
    }
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : null;
    return { attempted, correct, wrongOrTodo, accuracy };
  };

  const startPractice = (
    pack: QuestionBankPack,
    mode: "sequential" | "random" | "wrong_only",
  ) => {
    let list = [...pack.questions];
    if (mode === "wrong_only") {
      list = list.filter((q) => {
        const att = questionAttempts[q.id];
        return !att || !att.isCorrect;
      });
      if (list.length === 0) {
        onNotify("该题库全部题目均已答对，已为你切换为完整重刷");
        list = [...pack.questions];
      }
    } else if (mode === "random") {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    }

    setSession({
      bank: pack,
      mode,
      instantFeedback: instantFeedbackDefault,
      questions: list,
      currentIndex: 0,
      answers: {},
      checkedIds: {},
      shortMastered: {},
      flaggedIds: {},
      notes: {},
      timeLimitSec: null,
      submitted: false,
      elapsedSec: 0,
    });
    setSubTab("practice");
  };

  const startMockExam = (
    pack: QuestionBankPack,
    minutes: number,
    shuffle: boolean,
  ) => {
    const list = [...pack.questions];
    if (shuffle) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    }
    const safeMinutes = Math.max(5, Math.min(240, Math.round(minutes) || 60));
    setMockSetupModal(null);
    setSession({
      bank: pack,
      mode: "mock_exam",
      instantFeedback: false,
      questions: list,
      currentIndex: 0,
      answers: {},
      checkedIds: {},
      shortMastered: {},
      flaggedIds: {},
      notes: {},
      timeLimitSec: safeMinutes * 60,
      submitted: false,
      elapsedSec: 0,
      batchImportedMistakes: false,
      examLoggedToPastPaper: false,
    });
    setSubTab("practice");
  };

  const recordAttemptForQuestions = (
    sess: PracticeSession,
    targetQuestions: BankQuestion[],
  ) => {
    const now = new Date().toISOString();
    const next = { ...questionAttempts };
    for (const q of targetQuestions) {
      const userAnswer = sess.answers[q.id] ?? "";
      if (!userAnswer.trim() && q.type !== "short") continue;
      const correct = isQuestionAnswerCorrect(
        q,
        userAnswer,
        sess.shortMastered[q.id],
      );
      const prev = next[q.id];
      next[q.id] = {
        questionId: q.id,
        bankId: sess.bank.id,
        lastUserAnswer: userAnswer,
        isCorrect: correct,
        attemptCount: (prev?.attemptCount ?? 0) + 1,
        wrongCount: (prev?.wrongCount ?? 0) + (correct ? 0 : 1),
        updatedAt: now,
      };
    }
    onChangeQuestionAttempts(next);
  };

  const handleSelectOption = (q: BankQuestion, optLetter: string) => {
    if (!session || session.submitted) return;
    if (session.instantFeedback && session.checkedIds[q.id]) return;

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
    if (!session) return;
    const ans = session.answers[q.id] ?? "";
    if (q.type !== "short" && !ans.trim()) {
      onNotify("请先选择答案再核对");
      return;
    }
    const nextSession: PracticeSession = {
      ...session,
      checkedIds: { ...session.checkedIds, [q.id]: true },
    };
    setSession(nextSession);
    if (q.type !== "short") {
      recordAttemptForQuestions(nextSession, [q]);
    }
  };

  const handleMarkShortSelf = (q: BankQuestion, mastered: boolean) => {
    if (!session) return;
    const nextSession: PracticeSession = {
      ...session,
      checkedIds: { ...session.checkedIds, [q.id]: true },
      shortMastered: { ...session.shortMastered, [q.id]: mastered },
    };
    setSession(nextSession);
    recordAttemptForQuestions(nextSession, [q]);
  };

  const handleSubmitFullSession = (autoTimeout = false) => {
    if (!session || session.submitted) return;
    const checkedAll: Record<string, boolean> = {};
    session.questions.forEach((q) => {
      checkedAll[q.id] = true;
    });
    const nextSession: PracticeSession = {
      ...session,
      checkedIds: checkedAll,
      submitted: true,
    };
    setSession(nextSession);
    recordAttemptForQuestions(nextSession, session.questions);
    if (autoTimeout) {
      onNotify("模考时间已到，系统已自动交卷并生成成绩报告");
    }
  };

  useEffect(() => {
    if (
      !session ||
      session.submitted ||
      session.timeLimitSec === null ||
      session.elapsedSec < session.timeLimitSec
    ) {
      return;
    }
    handleSubmitFullSession(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.elapsedSec, session?.submitted, session?.timeLimitSec]);

  const handleExportPackJson = (pack: QuestionBankPack) => {
    const jsonText = serializeBankPack(pack);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pack.title.replace(/[^\w\u4e00-\u9fa5-]+/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`已导出标准题库包「${pack.title}.json」`);
  };

  // 上传并解析本地 PDF
  const handlePdfUpload = async (file: File) => {
    setParsingPdf(true);
    setPdfWarnings([]);
    setPdfQuestionSlices([]);
    try {
      const actualPdfMode =
        pdfMode === "parse_existing" ? "page_range" : pdfMode;
      const result = await extractPdfMaterial(file, {
        mode: actualPdfMode,
        startPage: Number(pdfStartPage) || 1,
        endPage: Number(pdfEndPage) || 15,
        captureQuestionSlices: pdfMode === "parse_existing",
      });
      setPdfMeta({
        fileName: result.fileName,
        pageCount: result.pageCount,
        hasOutline: result.hasOutline,
      });
      setPdfWarnings(result.warnings);
      setPdfQuestionSlices(result.questionSlices);
      if (result.outlineItems.length > 0) {
        setOutlineItems(result.outlineItems);
        setSelectedChapterIds(result.outlineItems.slice(0, 10).map((i) => i.id));
      }
      if (result.extractedText) {
        setReferenceText(result.extractedText);
        setReferenceSourceKind("pdf");
      }
      if (pdfMode === "parse_existing") {
        setParseExistingTextMode(true);
      }
      if (result.scannedPageImages.length > 0) {
        setUploadedImages((prev) =>
          [...prev, ...result.scannedPageImages].slice(0, 4),
        );
      }
      if (!genTitle.trim()) {
        setGenTitle(file.name.replace(/\.pdf$/i, "") + " 专属自测");
      }
      onNotify(
        `已解析 ${result.fileName}（共 ${result.pageCount} 页${
          result.questionSlices.length > 0
            ? `，已裁剪 ${result.questionSlices.length} 道原题高清图`
            : result.outlineItems.length > 0
              ? `，提取 ${result.outlineItems.length} 条目录`
              : ""
        }）`,
      );
    } catch (err) {
      onNotify(
        `PDF 解析失败：${err instanceof Error ? err.message : "请确认文件未加密损坏"}`,
      );
    } finally {
      setParsingPdf(false);
    }
  };

  const handleAddImages = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (arr.length === 0) return;
    try {
      const urls = await Promise.all(
        arr.slice(0, 4).map((f) => compressMaterialImage(f)),
      );
      setUploadedImages((prev) => [...prev, ...urls].slice(0, 4));
      onNotify(`已添加 ${urls.length} 张资料图片`);
    } catch {
      onNotify("图片读取失败，请更换 JPG / PNG 图片");
    }
  };

  const handlePasteImage = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void handleAddImages(files);
    }
  };

  const handleSplitManualOutline = () => {
    const parsed = parseManualOutlineLines(manualOutlineText);
    if (parsed.length === 0) {
      onNotify("未能从文本中拆出有效章节，请确认每行至少 2 个字");
      return;
    }
    setOutlineItems(parsed);
    setSelectedChapterIds(parsed.slice(0, 12).map((i) => i.id));
    onNotify(`已识别 ${parsed.length} 个章节目录项`);
  };

  const handleImportStudyMaterial = (matId: string) => {
    const mat = materials.find((m) => m.id === matId);
    if (!mat) return;
    if (mat.subjectCategory !== "通用") {
      setGenSubject(mat.subjectCategory);
    }
    setGenTitle(`${mat.title.slice(0, 22)} 专项自测`);
    const combined = `${mat.title}\n${mat.tags.join("、")}\n${mat.note}`;
    setManualOutlineText((prev) => (prev.trim() ? `${prev}\n${combined}` : combined));
    const parsed = parseManualOutlineLines(combined);
    if (parsed.length > 0) {
      setOutlineItems((prev) => [...prev, ...parsed].slice(0, 40));
      setSelectedChapterIds((prev) =>
        Array.from(new Set([...prev, ...parsed.map((p) => p.id)])),
      );
    }
    onNotify(`已引用学习资料「${mat.title}」`);
  };

  const handleDetectOllama = async () => {
    setOllamaState((prev) => ({ ...prev, checking: true }));
    const res = await detectLocalOllama();
    setOllamaState({
      checked: true,
      checking: false,
      running: res.running,
      models: res.models,
      selectedModel: res.models[0] ?? "",
      baseUrl: res.baseUrl,
    });
    if (res.running && res.models.length > 0) {
      onNotify(`检测到本机 Ollama 服务（共 ${res.models.length} 个模型可用）`);
    } else if (res.running) {
      onNotify("Ollama 已启动，但尚未拉取模型（可运行 ollama pull qwen2.5:7b）");
    } else {
      onNotify("未检测到本机运行的 Ollama（默认端口 11434）");
    }
  };

  const handleRunGenerateBank = async (mode: "offline" | "ai" | "ollama") => {
    if (mode === "ai" && !aiReady) {
      onNotify("尚未配置大模型服务，请先填写 API Key 或使用离线智能出题");
      onOpenAiConfig();
      return;
    }
    if (mode === "ollama" && (!ollamaState.running || !ollamaState.selectedModel)) {
      onNotify("请先确认本机 Ollama 已启动并包含可用模型");
      return;
    }
    const chosenChapters = outlineItems
      .filter((item) => selectedChapterIds.includes(item.id))
      .map((item) => item.title);
    const mergedText = [manualOutlineText.trim(), referenceText.trim()]
      .filter(Boolean)
      .join("\n\n");

    if (
      chosenChapters.length === 0 &&
      mergedText.length === 0 &&
      uploadedImages.length === 0
    ) {
      onNotify("请先上传 PDF / 添加图片 / 粘贴或拆分资料目录，再生成题库");
      return;
    }

    const effectiveAiConfig: AiConfig =
      mode === "ollama"
        ? {
            enabled: true,
            providerLabel: `本机 Ollama (${ollamaState.selectedModel})`,
            baseUrl: ollamaState.baseUrl,
            model: ollamaState.selectedModel,
            apiKey: "",
          }
        : aiConfig;

    setGeneratingBank(mode);
    setGenWarnings([]);
    try {
      const res = await generateBankFromMaterial({
        title: genTitle || `${genSubject} 个人资料专属题库`,
        subjectCategory: genSubject,
        sourceSummary:
          pdfMeta?.fileName ||
          (uploadedImages.length > 0 ? `资料图片(${uploadedImages.length}张)` : "个人资料"),
        selectedChapters: chosenChapters,
        referenceText: mergedText,
        referenceImages: uploadedImages,
        questionCount: genCount,
        types: genTypes,
        difficulty: genDifficulty,
        aiConfig: effectiveAiConfig,
        preferAi: mode === "ai" || mode === "ollama",
        extractMode:
          parseExistingTextMode || pdfMode === "parse_existing"
            ? "parse_existing_questions"
            : "auto",
        pdfQuestionSlices,
      });
      setGenWarnings(res.warnings);
      setLastGeneratedBank(res.pack);
      setLastGenStatsSummary(res.statsSummary);
      onChangeQuestionBanks(
        [res.pack, ...questionBanks],
        res.engine === "ai"
          ? `已通过 ${effectiveAiConfig.providerLabel} 生成「${res.pack.title}」（${res.statsSummary}）`
          : `已离线生成「${res.pack.title}」（${res.statsSummary}）`,
      );
    } finally {
      setGeneratingBank(null);
    }
  };

  const handleImportJsonText = (raw: string) => {
    setImportError(null);
    const res = parseImportedBankJson(raw);
    if (res.packs.length === 0) {
      setImportError(res.error || "导入失败");
      return false;
    }
    onChangeQuestionBanks(
      [...res.packs, ...questionBanks],
      `已成功导入 ${res.packs.length} 套题库包（共 ${res.packs.reduce((a, p) => a + p.questions.length, 0)} 题）`,
    );
    setPasteBankJson("");
    return true;
  };

  const handleAddRemoteSource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceUrl.trim()) return;
    const item: RemoteBankSource = {
      id: generateId("src"),
      name: newSourceName.trim() || "自定义在线题库站",
      manifestUrl: newSourceUrl.trim(),
      enabled: true,
    };
    onChangeRemoteSources([item, ...remoteBankSources], "已添加在线题库订阅源");
    setNewSourceName("");
    setNewSourceUrl("");
  };

  const handleSyncRemoteSource = async (src: RemoteBankSource) => {
    setLoadingSourceId(src.id);
    try {
      const manifest = await fetchRemoteManifest(src.manifestUrl);
      setRemoteManifests((prev) => ({ ...prev, [src.id]: manifest }));
      onChangeRemoteSources(
        remoteBankSources.map((s) =>
          s.id === src.id ? { ...s, lastSyncedAt: getTodayStr() } : s,
        ),
      );
      onNotify(`已拉取「${manifest.siteName}」目录（共 ${manifest.banks.length} 套题库）`);
    } catch (err) {
      onNotify(
        `拉取订阅源失败：${err instanceof Error ? err.message : "请检查链接或跨域访问"}`,
      );
    } finally {
      setLoadingSourceId(null);
    }
  };

  const handleDownloadRemotePack = async (
    entry: RemoteBankManifestEntry,
    manifestUrl: string,
  ) => {
    setDownloadingRemoteId(entry.id);
    try {
      const pack = await downloadRemoteBankPack(entry, manifestUrl);
      const existsIdx = questionBanks.findIndex((b) => b.remoteId === entry.id);
      const next =
        existsIdx >= 0
          ? questionBanks.map((b, idx) => (idx === existsIdx ? pack : b))
          : [pack, ...questionBanks];
      onChangeQuestionBanks(next, `已下载并安装题库「${pack.title}」`);
    } catch (err) {
      onNotify(`下载失败：${err instanceof Error ? err.message : "请稍后再试"}`);
    } finally {
      setDownloadingRemoteId(null);
    }
  };

  // ================= 刷题工作台视图 =================
  if (session) {
    const currQ = session.questions[session.currentIndex];
    const currAns = session.answers[currQ.id] ?? "";
    const currChecked = session.submitted || Boolean(session.checkedIds[currQ.id]);
    const currCorrect = isQuestionAnswerCorrect(
      currQ,
      currAns,
      session.shortMastered[currQ.id],
    );
    const alreadyInMistakes = existingMistakeTexts.some((txt) =>
      txt.includes(currQ.stem.trim()),
    );

    const totalAnswered = session.questions.filter(
      (q) => (session.answers[q.id] ?? "").trim().length > 0 || session.checkedIds[q.id],
    ).length;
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
    const remainingSec =
      session.timeLimitSec !== null
        ? Math.max(0, session.timeLimitSec - session.elapsedSec)
        : null;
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
    const fullScore = getSubjectFullScore(session.bank.subjectCategory);
    const scaledScore = Math.round((sessionAccuracyPct / 100) * fullScore);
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
        ? Math.max(1, Math.round(session.elapsedSec / session.questions.length))
        : 0;
    const currFlagged = Boolean(session.flaggedIds[currQ.id]);

    return (
      <div className="mx-auto max-w-5xl space-y-5 p-6 md:p-8">
        {/* 刷题 / 模考顶栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-3.5 shadow-xs">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSession(null)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回题库列表
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-sm font-bold text-slate-900">
                  {session.bank.title}
                </h2>
                {isMockMode && (
                  <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 border border-rose-200">
                    限时模考
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500">
                {session.mode === "mock_exam"
                  ? "全真计时模考（统一判分）"
                  : session.mode === "random"
                    ? "随机抽题"
                    : session.mode === "wrong_only"
                      ? "错题重练"
                      : "顺序刷题"}{" "}
                · 第 {session.currentIndex + 1} / {session.questions.length} 题
                {flaggedCount > 0 ? ` · 待查 ${flaggedCount} 题` : ""}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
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
                  ? `用时 ${formatDuration(session.elapsedSec)}`
                  : `剩余 ${formatDuration(remainingSec)}`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
                <Clock className="h-3.5 w-3.5 text-indigo-600" />
                {formatDuration(session.elapsedSec)}
              </span>
            )}

            {session.submitted ? (
              <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                本次答对 {totalCorrectCount} / {session.questions.length} 题（
                {sessionAccuracyPct}%）
              </span>
            ) : (
              <button
                type="button"
                onClick={() => handleSubmitFullSession(false)}
                className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
              >
                交卷并统一判分（已做 {totalAnswered}/{session.questions.length}）
              </button>
            )}
          </div>
        </div>

        {/* 交卷后的整卷成绩诊断报告卡 */}
        {session.submitted && (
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
                  共 {session.questions.length} 题，答对 {totalCorrectCount} 题，总耗时{" "}
                  {formatDuration(session.elapsedSec)}（均题 {avgSecPerQuestion} 秒）
                  {wrongQuestions.length > 0
                    ? `；有 ${wrongQuestions.length} 道薄弱/错题可一键入错题本`
                    : "；全卷无错题"}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-center">
                  <div className="text-[10px] font-medium text-slate-400">
                    折算{session.bank.subjectCategory === "通用" ? "专业课" : session.bank.subjectCategory}分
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

              {onRecordMockExamPaper && (
                <button
                  type="button"
                  disabled={session.examLoggedToPastPaper}
                  onClick={() => {
                    const category: SubjectCategory =
                      session.bank.subjectCategory === "通用"
                        ? "专业课"
                        : session.bank.subjectCategory;
                    const minutesUsed = Math.max(1, Math.round(session.elapsedSec / 60));
                    onRecordMockExamPaper({
                      subjectCategory: category,
                      year: new Date().getFullYear(),
                      paperName: `${isMockMode ? "模考" : "整卷"} · ${session.bank.title}`,
                      round: "一刷",
                      score: scaledScore,
                      fullScore,
                      durationMin: minutesUsed,
                      date: getTodayStr(),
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
                    ? "已计入真题/模考台账"
                    : `同步计入真题/模考台账（${scaledScore}/${fullScore}）`}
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
              const hasAns = (session.answers[q.id] ?? "").trim().length > 0;
              const flagged = Boolean(session.flaggedIds[q.id]);

              let cls = "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100";
              if (isDone) {
                cls = ok
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                  : "border-rose-300 bg-rose-50 text-rose-700";
              } else if (hasAns) {
                cls = "border-indigo-300 bg-indigo-50 text-indigo-700";
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSession({ ...session, currentIndex: idx })}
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
                <img
                  src={currQ.imageDataUrl}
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
                {currQ.stem}
              </div>
            </details>
          ) : (
            <div className="mt-4 whitespace-pre-wrap text-base leading-relaxed font-medium text-slate-900">
              {currQ.stem}
            </div>
          )}

          {/* 答题区 */}
          {currQ.type === "short" ? (
            <div className="mt-5 space-y-3">
              <textarea
                rows={4}
                value={currAns}
                disabled={session.submitted}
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
                  <span className="text-xs font-medium text-slate-500">自评结果：</span>
                  <button
                    type="button"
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
                const isAnswerOption = normalizeChoiceCode(currQ.answer).includes(letter);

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
                    key={optText}
                    type="button"
                    onClick={() => handleSelectOption(currQ, letter)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${btnCls}`}
                  >
                    <span>{optText}</span>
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
                    参考答案：{currQ.type === "short" ? "见下方要点" : currQ.answer}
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
                  {currQ.answer}
                </div>
              )}

              <div className="mt-2.5 text-xs leading-relaxed text-slate-700">
                <span className="font-bold text-slate-900">解析与思路：</span>
                {currQ.analysis}
              </div>

              <div className="mt-3 border-t border-slate-200/80 pt-3">
                <label className="block text-[11px] font-semibold text-slate-600">
                  随手思路笔记（点击「一键加入错题本」时将自动带入错题笔记）
                </label>
                <input
                  type="text"
                  value={session.notes[currQ.id] ?? ""}
                  onChange={(e) =>
                    setSession((prev) =>
                      prev
                        ? {
                            ...prev,
                            notes: { ...prev.notes, [currQ.id]: e.target.value },
                          }
                        : prev,
                    )
                  }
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
                setSession({ ...session, currentIndex: session.currentIndex - 1 })
              }
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              上一题
            </button>
            <button
              type="button"
              disabled={session.currentIndex >= session.questions.length - 1}
              onClick={() =>
                setSession({ ...session, currentIndex: session.currentIndex + 1 })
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
            >
              <button
                type="button"
                onClick={() => setPreviewQuestionImg(null)}
                className="sticky top-2 float-right rounded-full bg-slate-900/75 p-1.5 text-white hover:bg-rose-600"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src={previewQuestionImg}
                alt="放大预览原题图"
                className="h-auto max-w-full rounded-xl"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= 主界面（3 个标签页） =================
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-6 py-5 lg:px-8">
      {/* 页头 */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-indigo-600" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              刷题题库中心
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            在线刷题与错题本闭环，支持以你自己的考研 PDF / 照片 / 目录单独生成专属题库，并支持导入或订阅远程题库网站。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1 shadow-xs">
          {(
            [
              { id: "practice", label: `我的题库 (${questionBanks.length})` },
              { id: "compose", label: "智能组卷（拼卷 / AI 仿写）" },
              { id: "generate", label: "从个人资料生成专属题库" },
              { id: "sync", label: "导入导出 & 在线题库订阅" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition ${
                subTab === t.id
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1：我的题库 & 刷题 */}
      {subTab === "practice" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(["全部", ...SUBJECT_CATEGORIES, "通用"] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSubjectFilter(sub)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition ${
                      subjectFilter === sub
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>

              <select
                value={originFilter}
                onChange={(e) =>
                  setOriginFilter(e.target.value as QuestionBankOrigin | "全部")
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 focus:outline-none"
              >
                <option value="全部">全部来源</option>
                <option value="seed">内置示范</option>
                <option value="material_generated">个人资料生成</option>
                <option value="imported">本地导入</option>
                <option value="remote">在线订阅</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={instantFeedbackDefault}
                onChange={(e) => setInstantFeedbackDefault(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
              <span>单题即时核对解析（不勾选则交卷后统一判分）</span>
            </label>
          </div>

          {filteredBanks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              当前筛选下暂无题库包，你可以切换筛选、点击「从个人资料生成专属题库」或去导入 JSON。
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredBanks.map((pack) => {
                const stats = getBankStats(pack);
                const originMeta = ORIGIN_META[pack.origin];
                const progressPct =
                  pack.questions.length > 0
                    ? Math.round((stats.attempted / pack.questions.length) * 100)
                    : 0;

                return (
                  <div
                    key={pack.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${originMeta.cls}`}
                            >
                              {originMeta.label}
                            </span>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              {pack.subjectCategory}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {pack.questions.length} 题
                            </span>
                          </div>
                          <h3 className="mt-2 text-base font-bold text-slate-900">
                            {pack.title}
                          </h3>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setPdfExportModal({
                                pack,
                                includeAnswers: true,
                                durationMinutes: getRecommendedMockMinutes(
                                  pack.questions.length,
                                ),
                              })
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                            title="导出 A4 笔试试卷（PDF）"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportPackJson(pack)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                            title="导出为标准 .json 题库包"
                          >
                            <Download className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteBank(pack)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="删除题库包"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                        {pack.description}
                      </p>

                      {pack.materialSourceNote && (
                        <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] text-slate-500">
                          参考资料：{pack.materialSourceNote}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {pack.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                          >
                            {t}
                          </span>
                        ))}
                      </div>

                      {/* 进度与正确率 */}
                      <div className="mt-4 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            已刷 {stats.attempted} / {pack.questions.length} 题（{progressPct}%）
                          </span>
                          <span>
                            {stats.accuracy !== null
                              ? `当前正确率 ${stats.accuracy}%`
                              : "尚未开始练习"}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-600 transition-all"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => startPractice(pack, "sequential")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        顺序刷题
                      </button>
                      <button
                        type="button"
                        onClick={() => startPractice(pack, "random")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        随机抽题
                      </button>
                      <button
                        type="button"
                        onClick={() => startPractice(pack, "wrong_only")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap hover:bg-amber-100"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        错题/未刷 ({stats.wrongOrTodo})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setMockSetupModal({
                            pack,
                            minutes: getRecommendedMockMinutes(pack.questions.length),
                            shuffle: false,
                          })
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap hover:bg-rose-100"
                      >
                        <Timer className="h-3.5 w-3.5" />
                        限时模考
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2：智能组卷（真题抽题拼卷 & AI 规律仿真模拟卷） */}
      {subTab === "compose" && (
        <ExamPaperComposerPanel
          questionBanks={questionBanks}
          questionAttempts={questionAttempts}
          aiConfig={aiConfig}
          incomingLocalPdf={incomingComposerPdf}
          onConsumeIncomingLocalPdf={() => setIncomingComposerPdf(null)}
          onSavePaperPack={(pack, toastMsg) => {
            onChangeQuestionBanks(
              [pack, ...questionBanks],
              toastMsg || `已保存模拟试卷「${pack.title}」`,
            );
          }}
          onSaveAndStartMock={(pack, minutes) => {
            onChangeQuestionBanks(
              [pack, ...questionBanks],
              `已保存模拟卷「${pack.title}」并开启 ${minutes} 分钟限时模考`,
            );
            startMockExam(pack, minutes, false);
          }}
          onOpenAiConfig={onOpenAiConfig}
          onNotify={onNotify}
        />
      )}

      {/* Tab 3：从个人资料生成专属题库 */}
      {subTab === "generate" && (
        <div
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
          onPaste={handlePasteImage}
        >
          {/* 左侧：资料输入与章节提取 */}
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                1. 选择或导入你自己的考研参考资料
              </h3>
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { id: "pdf", label: "PDF 资料", icon: FileText },
                    { id: "images", label: "资料图片/截图", icon: ImagePlus },
                    { id: "outline", label: "纯目录/资料库", icon: Layers },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSourceInputTab(item.id)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        sourceInputTab === item.id
                          ? "bg-white text-indigo-600 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {sourceInputTab === "pdf" && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-800">
                    <input
                      type="radio"
                      checked={pdfMode === "outline_only"}
                      onChange={() => setPdfMode("outline_only")}
                      className="accent-indigo-600"
                    />
                    仅读取目录大纲（匹配内置考点库）
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-800">
                    <input
                      type="radio"
                      checked={pdfMode === "page_range"}
                      onChange={() => setPdfMode("page_range")}
                      className="accent-indigo-600"
                    />
                    提取指定页码正文（支持正文抽题）
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-slate-800">
                    <input
                      type="radio"
                      checked={pdfMode === "parse_existing"}
                      onChange={() => setPdfMode("parse_existing")}
                      className="accent-indigo-600"
                    />
                    习题集 / 试卷 PDF 自动切题
                  </label>
                </div>

                {(pdfMode === "page_range" || pdfMode === "parse_existing") && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-600">读取页码范围：第</span>
                    <input
                      type="number"
                      min={1}
                      value={pdfStartPage}
                      onChange={(e) => setPdfStartPage(e.target.value)}
                      className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center"
                    />
                    <span>页 至 第</span>
                    <input
                      type="number"
                      min={1}
                      value={pdfEndPage}
                      onChange={(e) => setPdfEndPage(e.target.value)}
                      className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center"
                    />
                    <span className="text-slate-500">页（单次最多 25 页）</span>
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-white px-4 py-5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50/50">
                  {parsingPdf ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      正在本地解析 PDF（不上传原文件）...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      选择本地考研资料 PDF 文件（自动提取目录或正文）
                    </>
                  )}
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handlePdfUpload(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>

                {pdfMeta && (
                  <div className="space-y-1 text-xs font-medium text-emerald-700">
                    <div>
                      ✓ 已载入：{pdfMeta.fileName}（共 {pdfMeta.pageCount} 页 ·{" "}
                      {pdfMeta.hasOutline ? "检测到内置书签目录" : "已从前页扫描识别"}）
                    </div>
                    {pdfQuestionSlices.length > 0 && (
                      <div className="text-indigo-700">
                        ✓ 已按题号坐标自动裁剪出 {pdfQuestionSlices.length} 道原题高清图（完整保留数学公式与图表）
                      </div>
                    )}
                  </div>
                )}

                {pdfWarnings.map((w, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {sourceInputTab === "images" && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs leading-relaxed text-slate-600">
                  支持直接拍照上传书本目录/重点页，或在该区域按 <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] ring-1 ring-slate-200">Ctrl+V / ⌘V</kbd> 粘贴截图（最多 4 张）。
                  <span className="ml-1 text-amber-700">
                    注：若使用视觉大模型（如 Qwen-VL / GPT-4o-mini / GLM-4V）可直接识图出题；若为纯文本模型建议同步填写下方文字目录。
                  </span>
                </p>

                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-white px-4 py-4 text-xs font-semibold text-indigo-700 hover:bg-indigo-50/50">
                  <ImagePlus className="h-4 w-4" />
                  选择或粘贴资料照片 / 讲义截图（JPG / PNG）
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) void handleAddImages(e.target.files);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>

                {uploadedImages.length > 0 && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {uploadedImages.map((imgUrl, idx) => (
                      <div
                        key={idx}
                        className="relative overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        <img
                          src={imgUrl}
                          alt={`资料图 ${idx + 1}`}
                          className="h-24 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedImages((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          className="absolute top-1 right-1 rounded-full bg-slate-900/75 p-1 text-white hover:bg-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {sourceInputTab === "outline" && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    从「学习资料库」快速引用已有资料笔记：
                  </span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleImportStudyMaterial(e.target.value);
                      e.target.value = "";
                    }}
                    className="max-w-xs rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">-- 选择资料带入标题与笔记 --</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        [{m.subjectCategory}] {m.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* 通用目录/正文/习题文本输入与智能拆章 */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  输入 / 粘贴教材目录、重点笔记正文，或带 A/B/C/D 选项的习题文本
                </label>
                <button
                  type="button"
                  onClick={handleSplitManualOutline}
                  className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 whitespace-nowrap hover:bg-indigo-100"
                >
                  智能拆分为可勾选章节
                </button>
              </div>
              <textarea
                rows={5}
                value={manualOutlineText}
                onChange={(e) => setManualOutlineText(e.target.value)}
                placeholder={`支持三种内容（离线引擎自动识别）：\n1. 目录：如 第一章 排序算法 / 第二章 Cache 地址映射 / 第三章 死锁与PV同步\n2. 笔记正文：如 “虚拟存储器是指……”“死锁的四个必要条件包括……”（自动抽取概念与多选题）\n3. 现成习题：带 1. 题干 + A. B. C. D. 选项 + 参考答案（自动切分还原为交互刷题题库）`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={parseExistingTextMode}
                  onChange={(e) => setParseExistingTextMode(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>当前粘贴的是带 A/B/C/D 选项的习题文本（优先按题号自动切题入库）</span>
              </label>
            </div>

            {/* 提取出的章节勾选列表 */}
            {outlineItems.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    已提取章节目录（已选 {selectedChapterIds.length} / {outlineItems.length}）
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedChapterIds(outlineItems.map((i) => i.id))
                      }
                      className="text-indigo-600 hover:underline"
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedChapterIds([])}
                      className="text-slate-500 hover:underline"
                    >
                      清空
                    </button>
                  </div>
                </div>
                <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {outlineItems.map((ch) => {
                    const checked = selectedChapterIds.includes(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                          checked
                            ? "border-indigo-300 bg-indigo-50/70 text-indigo-900"
                            : "border-slate-200 bg-white text-slate-600"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedChapterIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== ch.id)
                                : [...prev, ch.id],
                            )
                          }
                          className="accent-indigo-600"
                        />
                        <span className="truncate">{ch.title}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {referenceText && (
              <details className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs">
                <summary className="flex cursor-pointer items-center justify-between gap-2 font-semibold text-slate-700">
                  <span>
                    {referenceSourceKind === "pdf"
                      ? `已提取 PDF 正文参考片段（共 ${referenceText.length} 字，点击预览）`
                      : referenceSourceKind === "web"
                        ? `已导入网页 / 开源资料参考正文（共 ${referenceText.length} 字，点击预览）`
                        : `已载入参考正文片段（共 ${referenceText.length} 字，点击预览）`}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setReferenceText("");
                    }}
                    className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-400 hover:bg-slate-200/70 hover:text-rose-600"
                  >
                    清空
                  </button>
                </summary>
                <pre className="mt-2 max-h-36 overflow-y-auto whitespace-pre-wrap text-[11px] text-slate-600">
                  {referenceText.slice(0, 2000)}
                </pre>
              </details>
            )}
          </div>

          {/* 右侧：出题配置与执行 */}
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-5">
            <h3 className="text-sm font-bold text-slate-900">
              2. 设置题库规格并生成专属题库
            </h3>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                新题库名称
              </label>
              <input
                value={genTitle}
                onChange={(e) => setGenTitle(e.target.value)}
                placeholder="如 王道数据结构前4章自测"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  所属科目
                </label>
                <select
                  value={genSubject}
                  onChange={(e) => setGenSubject(e.target.value as SubjectCategory)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:outline-none"
                >
                  {SUBJECT_CATEGORIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  生成题量
                </label>
                <select
                  value={genCount}
                  onChange={(e) => setGenCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:outline-none"
                >
                  {[5, 8, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} 题
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                题型配比（可多选）
              </label>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "single", label: "单选题" },
                    { id: "multiple", label: "多选题" },
                    { id: "short", label: "简答 / 主动回忆" },
                  ] as const
                ).map((t) => {
                  const active = genTypes.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setGenTypes((prev) =>
                          active && prev.length > 1
                            ? prev.filter((x) => x !== t.id)
                            : Array.from(new Set([...prev, t.id])),
                        )
                      }
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        active
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                目标难度
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "easy", label: "基础巩固" },
                    { id: "medium", label: "中等真题" },
                    { id: "hard", label: "综合拔高" },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setGenDifficulty(d.id)}
                    className={`rounded-xl border py-2 text-xs font-semibold ${
                      genDifficulty === d.id
                        ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={generatingBank !== null}
                onClick={() => void handleRunGenerateBank("ai")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {generatingBank === "ai" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {aiReady
                  ? "使用已配置的 AI 基于我的资料生成原创题库"
                  : "配置 AI 后生成任意冷门学科原创题目"}
              </button>

              <button
                type="button"
                disabled={generatingBank !== null}
                onClick={() => void handleRunGenerateBank("offline")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
              >
                {generatingBank === "offline" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Bot className="h-4 w-4" />
                )}
                离线智能出题（正文抽题 / 自动切题 / 考点库匹配）
              </button>

              {/* 本机 Ollama 免费离线大模型探测条 */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Cpu className="h-3.5 w-3.5 text-indigo-600" />
                    本机 Ollama 免费离线大模型
                  </span>
                  <button
                    type="button"
                    disabled={ollamaState.checking}
                    onClick={() => void handleDetectOllama()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                  >
                    {ollamaState.checking ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    探测本机 Ollama
                  </button>
                </div>

                {ollamaState.checked && ollamaState.running && ollamaState.models.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    <select
                      value={ollamaState.selectedModel}
                      onChange={(e) =>
                        setOllamaState((prev) => ({
                          ...prev,
                          selectedModel: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                    >
                      {ollamaState.models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={generatingBank !== null}
                      onClick={() => void handleRunGenerateBank("ollama")}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {generatingBank === "ollama" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Cpu className="h-3.5 w-3.5" />
                      )}
                      使用本机 {ollamaState.selectedModel} 免费离线出题
                    </button>
                  </div>
                )}

                {ollamaState.checked && (!ollamaState.running || ollamaState.models.length === 0) && (
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                    {ollamaState.running
                      ? "Ollama 服务已运行，但尚未下载模型。在终端执行 ollama pull qwen2.5:7b 即可免费离线使用。"
                      : "未检测到本机 Ollama（127.0.0.1:11434）。安装 Ollama 并运行 ollama run qwen2.5:7b 后，可零费用完全断网智能出题。"}
                  </p>
                )}
              </div>
            </div>

            {genWarnings.map((w, i) => (
              <div
                key={i}
                className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
              >
                {w}
              </div>
            ))}

            {lastGeneratedBank && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    已生成并入库：{lastGeneratedBank.title}（{lastGeneratedBank.questions.length} 题）
                  </span>
                </div>
                {lastGenStatsSummary && (
                  <div className="mt-1 text-[11px] font-medium text-emerald-700">
                    出题构成：{lastGenStatsSummary}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => startPractice(lastGeneratedBank, "sequential")}
                  className="mt-2.5 inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  立即进入刷题
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3：导入导出 & 在线题库订阅 */}
      {subTab === "sync" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* 本地 JSON 导入与模板 */}
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  本地导入标准题库包 (.json)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  兼容 <code className="font-mono">gradpath-bank-v1</code> 规范，可从题库网站下载后导入。
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                <Upload className="h-3.5 w-3.5" />
                选择 .json 文件
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void f.text().then((txt) => handleImportJsonText(txt));
                    }
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>

            <textarea
              rows={7}
              value={pasteBankJson}
              onChange={(e) => setPasteBankJson(e.target.value)}
              placeholder="或者直接在此粘贴从网站复制的 JSON 题库文本..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />

            {importError && (
              <p className="text-xs font-medium text-rose-600">{importError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPasteBankJson(SAMPLE_BANK_TEMPLATE_JSON)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  填充标准模板示例
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(SAMPLE_BANK_TEMPLATE_JSON)
                      .then(() => onNotify("已复制标准题库包模板 JSON"));
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制模板
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!pasteBankJson.trim()) {
                    setImportError("请先粘贴或填充题库 JSON 内容");
                    return;
                  }
                  handleImportJsonText(pasteBankJson);
                }}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                解析并导入题库
              </button>
            </div>
          </div>

          {/* 在线题库网站订阅源 */}
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <div>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  在线题库网站订阅源（直连 manifest.json）
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                接入托管于 GitHub Pages / Cloudflare Pages 的开放题库站点后，可一键同步下载新题包。
              </p>
            </div>

            <form onSubmit={handleAddRemoteSource} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                  placeholder="站点名称（如 研路开放题库）"
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:outline-none"
                />
                <input
                  value={newSourceUrl}
                  onChange={(e) => setNewSourceUrl(e.target.value)}
                  placeholder="https://.../manifest.json"
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 focus:outline-none sm:col-span-2"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加题库订阅源
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewSourceName("研路开放题库站（本地预览）");
                    setNewSourceUrl("http://localhost:4173/manifest.json");
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  <Globe className="h-3.5 w-3.5" />
                  填入本地题库站 (localhost:4173)
                </button>
              </div>
            </form>

            {remoteBankSources.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs text-slate-500">
                暂未添加远程订阅源。后续部署好静态题库网站后，把网站的{" "}
                <code className="font-mono">manifest.json</code> 地址填在上方即可。
              </div>
            ) : (
              <div className="space-y-3">
                {remoteBankSources.map((src) => {
                  const manifest = remoteManifests[src.id];
                  return (
                    <div
                      key={src.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900">{src.name}</div>
                          <div className="truncate text-[11px] text-slate-500">
                            {src.manifestUrl}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={loadingSourceId === src.id}
                            onClick={() => void handleSyncRemoteSource(src)}
                            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                          >
                            {loadingSourceId === src.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            拉取目录
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeRemoteSources(
                                remoteBankSources.filter((s) => s.id !== src.id),
                                "已移除该题库订阅源",
                              )
                            }
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {manifest && (
                        <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5">
                          {manifest.banks.map((entry) => {
                            const installed = questionBanks.some(
                              (b) => b.remoteId === entry.id,
                            );
                            return (
                              <div
                                key={entry.id}
                                className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-slate-900">
                                    {entry.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {entry.subjectCategory} · {entry.questionCount} 题 · v{entry.version}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={downloadingRemoteId === entry.id}
                                  onClick={() =>
                                    void handleDownloadRemotePack(entry, src.manifestUrl)
                                  }
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
                                >
                                  <FolderPlus className="h-3 w-3" />
                                  {installed ? "更新题包" : "下载安装"}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowManifestSpec((v) => !v)}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                {showManifestSpec
                  ? "收起静态网站 manifest.json 规范示例"
                  : "查看配套静态题库网站 manifest.json 格式规范"}
              </button>
              {showManifestSpec && (
                <pre className="mt-2 max-h-48 overflow-y-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                  {SAMPLE_MANIFEST_SPEC_JSON}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 限时模考配置弹窗 */}
      {mockSetupModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setMockSetupModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Timer className="h-5 w-5 text-rose-600" />
                  <h3 className="text-base font-bold text-slate-900">配置全真限时模考</h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {mockSetupModal.pack.title} · 共 {mockSetupModal.pack.questions.length} 题
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMockSetupModal(null)}
                aria-label="关闭模考配置"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-700">
                  选择模考限时（分钟）
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[15, 30, 60, 90, 120, 180].map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() =>
                        setMockSetupModal({ ...mockSetupModal, minutes: min })
                      }
                      className={`rounded-xl border py-2 text-xs font-semibold transition ${
                        mockSetupModal.minutes === min
                          ? "border-rose-500 bg-rose-50 text-rose-700"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {min} 分钟
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-600">
                  <span>自定义时长：</span>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={mockSetupModal.minutes}
                    onChange={(e) =>
                      setMockSetupModal({
                        ...mockSetupModal,
                        minutes: Math.max(
                          5,
                          Math.min(240, Number.parseInt(e.target.value, 10) || 15),
                        ),
                      })
                    }
                    className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                  <span className="text-slate-400">分钟（5–240）</span>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={mockSetupModal.shuffle}
                  onChange={(e) =>
                    setMockSetupModal({
                      ...mockSetupModal,
                      shuffle: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>随机打乱试题顺序（考前防背题序干扰）</span>
              </label>

              <div className="rounded-xl bg-amber-50/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800">
                模考期间将关闭单题即时对错提示；顶部倒计时归零自动交卷，交卷后生成折算分、题型拆解报告，并支持一键导错题 & 记入真题台账。
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMockSetupModal(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() =>
                  startMockExam(
                    mockSetupModal.pack,
                    mockSetupModal.minutes,
                    mockSetupModal.shuffle,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Timer className="h-3.5 w-3.5" />
                开始计时模考
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 导出 A4 笔试试卷（PDF）弹窗 */}
      {pdfExportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setPdfExportModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <FileDown className="h-5 w-5 text-indigo-600" />
                  <h3 className="text-base font-bold text-slate-900">
                    导出 A4 笔试试卷（PDF）
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {pdfExportModal.pack.title} · 共 {pdfExportModal.pack.questions.length} 题
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPdfExportModal(null)}
                aria-label="关闭导出弹窗"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={pdfExportModal.includeAnswers}
                  onChange={(e) =>
                    setPdfExportModal({
                      ...pdfExportModal,
                      includeAnswers: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>末尾独立分页附带参考答案与解析（不勾选则输出纯空白笔试卷）</span>
              </label>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700">
                <span>卷头标注建议时长（分钟）</span>
                <input
                  type="number"
                  min={10}
                  max={240}
                  value={pdfExportModal.durationMinutes}
                  onChange={(e) =>
                    setPdfExportModal({
                      ...pdfExportModal,
                      durationMinutes: Math.max(
                        10,
                        Math.min(240, Number.parseInt(e.target.value, 10) || 60),
                      ),
                    })
                  }
                  className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-center font-mono font-bold text-slate-900"
                />
              </div>

              <div className="rounded-xl bg-indigo-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-indigo-800">
                将直接生成标准 A4 排版 `.pdf` 试卷文件（自动保留公式图并预留简答题手写横线作答区），下载后即可用于线下笔试或平板批注。
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPdfExportModal(null)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={exportingCardPdf}
                onClick={() => {
                  const fullScore =
                    pdfExportModal.pack.subjectCategory === "政治" ||
                    pdfExportModal.pack.subjectCategory === "英语"
                      ? 100
                      : 150;
                  setExportingCardPdf(true);
                  void exportExamPaperPdf(pdfExportModal.pack.questions, {
                    title: pdfExportModal.pack.title,
                    subjectLabel: pdfExportModal.pack.subjectCategory,
                    durationMinutes: pdfExportModal.durationMinutes,
                    fullScore,
                    includeAnswersSection: pdfExportModal.includeAnswers,
                    subtitleNote: pdfExportModal.pack.description,
                  }).then((res) => {
                    setExportingCardPdf(false);
                    onNotify(res.message);
                    if (res.ok) setPdfExportModal(null);
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {exportingCardPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                {exportingCardPdf ? "正在生成 PDF..." : "导出 PDF 试卷"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

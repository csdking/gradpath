import { EXAM_FULL_SCORE_OPTIONS, resolveBankExam } from "../utils/examScheme";
import type { SubjectItem } from "../types/study";
import { errorMessage } from "../utils/errorMessage";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Scissors,
  Shuffle,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { generateId, isTauriRuntime, readLocalPdfAsFile } from "../db/storage";
import {
  type QuestionAttempt,
  type QuestionBankPack,
  type QuestionType,
} from "../types/questionBank";
import {
  SUBJECT_CATEGORIES,
  type AiConfig,
  type SubjectCategory,
} from "../types/study";
import { isAiReady } from "../utils/aiConfig";
import {
  analyzeExamPatterns,
  composeExtractedMockPaper,
  estimateRecommendedMinutes,
  generatePatternMockPaper,
  inferYearFromText,
  parseUploadedExamPdf,
  type DifficultyBias,
  type ExamPatternBlueprint,
  type ExamSourceInput,
  type TaggedExamQuestion,
  type UploadedPdfExamSource,
} from "../utils/examPaperComposer";
import { MathText } from "./MathText";
import { MediaImage } from "./MediaImage";
import { ExamExportButtons } from "./ExamExportButtons";
import { exportExamPaper, type ExamExportFormat } from "../utils/examPaperPdfExport";

interface ExamPaperComposerPanelProps {
  subjects: SubjectItem[];
  questionBanks: QuestionBankPack[];
  questionAttempts: Record<string, QuestionAttempt>;
  aiConfig: AiConfig;
  incomingLocalPdf?: { id: string; filePath: string; title?: string; subjectCategory?: SubjectCategory } | null;
  onConsumeIncomingLocalPdf?: () => void;
  onSavePaperPack: (pack: QuestionBankPack, toastMsg?: string) => void;
  onSaveAndStartMock: (pack: QuestionBankPack, minutes: number) => void;
  onOpenAiConfig: () => void;
  onNotify: (msg: string) => void;
}

const TYPE_LABEL: Record<QuestionType, string> = {
  single: "单选",
  multiple: "多选",
  short: "简答",
};



export function ExamPaperComposerPanel({
  questionBanks,
  questionAttempts,
  aiConfig,
  incomingLocalPdf,
  onConsumeIncomingLocalPdf,
  onSavePaperPack,
  onSaveAndStartMock,
  onOpenAiConfig,
  onNotify,
  subjects,
}: ExamPaperComposerPanelProps) {
  const [subjectCategory, setSubjectCategory] =
    useState<SubjectCategory>("专业课");
  const [paperTitle, setPaperTitle] = useState("");
  const [examSubjectId, setExamSubjectId] = useState<string>();
  const [showAllSubjectBanks, setShowAllSubjectBanks] = useState(false);

  // 来源池：上传的真题 PDF + 选中的本地题库包
  const [uploadedPdfs, setUploadedPdfs] = useState<UploadedPdfExamSource[]>(
    [],
  );
  const [parsingPdfs, setParsingPdfs] = useState(false);
  const [selectedBankIds, setSelectedBankIds] = useState<string[]>([]);

  // 组卷模式与参数
  const [composerMode, setComposerMode] = useState<"extract" | "pattern">(
    "extract",
  );
  const [targetCounts, setTargetCounts] = useState<Record<QuestionType, number>>({
    single: 6,
    multiple: 2,
    short: 2,
  });
  const [difficultyBias, setDifficultyBias] =
    useState<DifficultyBias>("balanced");
  const [preferWeak, setPreferWeak] = useState(true);

  // 模式 B：规律分析与 AI 仿写
  const [blueprint, setBlueprint] = useState<ExamPatternBlueprint | null>(null);
  const [analyzingPattern, setAnalyzingPattern] = useState<
    null | "offline" | "ai"
  >(null);
  const [focusChapters, setFocusChapters] = useState<string[]>([]);
  const [generatingPaper, setGeneratingPaper] = useState<
    null | "offline" | "ai"
  >(null);

  // 组卷成品与预览
  const [draftPack, setDraftPack] = useState<QuestionBankPack | null>(null);
  const [draftYearDist, setDraftYearDist] = useState<
    Array<{ year: string; count: number }>
  >([]);
  const [sparePoolByType, setSparePoolByType] = useState<Record<
    QuestionType,
    TaggedExamQuestion[]
  > | null>(null);
  const [composeWarnings, setComposeWarnings] = useState<string[]>([]);

  // PDF 导出选项
  const [includeAnswersInPdf, setIncludeAnswersInPdf] = useState(true);
  const [exportDurationMin, setExportDurationMin] = useState(60);
  const [exportingPdf, setExportingPdf] = useState(false);
  const pdfExportInProgress = useRef(false);

  const aiReady = isAiReady(aiConfig);

  useEffect(() => {
    if (!incomingLocalPdf) return;
    const payload = incomingLocalPdf;
    const category = payload.subjectCategory ?? subjectCategory;
    if (payload.subjectCategory) {
      setSubjectCategory(category);
      setExamSubjectId(undefined);
      setBlueprint(null);
    }
    const trimmed = payload.filePath.trim();
    if (!trimmed || /^https?:\/\//i.test(trimmed) || !/\.pdf$/i.test(trimmed)) {
      onConsumeIncomingLocalPdf?.();
      return;
    }
    if (!isTauriRuntime()) {
      onNotify(
        `已定位资料「${payload.title || trimmed}」，请点击下方上传该 PDF 文件（原生桌面版支持一键自动载入）`,
      );
      onConsumeIncomingLocalPdf?.();
      return;
    }

    let cancelled = false;
    setParsingPdfs(true);
    void readLocalPdfAsFile(trimmed)
      .then(async (file) => {
        if (!file || cancelled) return;
        const parsed = await parseUploadedExamPdf(file, category);
        if (cancelled) return;
        setUploadedPdfs((prev) => [parsed, ...prev]);
        onNotify(
          `已自动载入桌面本地 PDF「${parsed.fileName}」，提取 ${parsed.questions.length} 道题`,
        );
      })
      .catch((err) => {
        if (cancelled) return;
        onNotify(
          `自动读取本地 PDF 失败：${err instanceof Error ? err.message : String(err)}`,
        );
      })
      .finally(() => {
        if (!cancelled) {
          setParsingPdfs(false);
          onConsumeIncomingLocalPdf?.();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [incomingLocalPdf?.id]);

  const candidateLocalBanks = useMemo(() => {
    if (showAllSubjectBanks) return questionBanks;
    const matched = questionBanks.filter(
      (b) => b.subjectCategory === subjectCategory || b.subjectCategory === "通用",
    );
    return matched.length > 0 ? matched : questionBanks;
  }, [questionBanks, subjectCategory, showAllSubjectBanks]);

  const selectedLocalBanks = useMemo(
    () => questionBanks.filter((b) => selectedBankIds.includes(b.id)),
    [questionBanks, selectedBankIds],
  );

  // 统一合并为组卷来源列表
  const mergedSources = useMemo<ExamSourceInput[]>(() => {
    const pdfSources: ExamSourceInput[] = uploadedPdfs.map((u) => ({
      id: u.id,
      label: u.fileName,
      yearLabel: u.yearLabel,
      questions: u.questions,
      rawText: u.extractedText,
    }));
    const bankSources: ExamSourceInput[] = selectedLocalBanks.map((b) => ({
      id: b.id,
      bankId: b.id,
      label: b.title,
      yearLabel: inferYearFromText(
        `${b.title} ${b.description} ${b.tags.join(" ")}`,
      ),
      questions: b.questions,
    }));
    return [...pdfSources, ...bankSources];
  }, [uploadedPdfs, selectedLocalBanks]);

  const mergedPool = useMemo<TaggedExamQuestion[]>(() => {
    const out: TaggedExamQuestion[] = [];
    for (const src of mergedSources) {
      for (const q of src.questions) {
        out.push({
          ...q,
          yearLabel: src.yearLabel,
          sourceBankId: src.bankId,
          sourceRef:
            q.sourceRef ||
            `${src.yearLabel !== "未标年份" ? `${src.yearLabel}年 · ` : ""}${src.label}`,
        });
      }
    }
    return out;
  }, [mergedSources]);

  const poolSummary = useMemo(() => {
    const counts: Record<QuestionType, number> = {
      single: 0,
      multiple: 0,
      short: 0,
    };
    const years = new Set<string>();
    for (const q of mergedPool) {
      counts[q.type] += 1;
      if (q.yearLabel && q.yearLabel !== "未标年份") years.add(q.yearLabel);
    }
    return {
      total: mergedPool.length,
      counts,
      years: Array.from(years).sort((a, b) => b.localeCompare(a)),
    };
  }, [mergedPool]);

  const handleUploadExamPdfs = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setParsingPdfs(true);
    try {
      const targetFiles = Array.from(files).slice(0, 5);
      const parsed: UploadedPdfExamSource[] = [];
      for (const file of targetFiles) {
        const res = await parseUploadedExamPdf(file, subjectCategory);
        parsed.push(res);
      }
      setUploadedPdfs((prev) => [...parsed, ...prev]);
      const totalQ = parsed.reduce((acc, p) => acc + p.questions.length, 0);
      onNotify(`已解析 ${parsed.length} 份 PDF 真题，共提取 ${totalQ} 道样题`);
    } catch (err) {
      onNotify(
        `PDF 解析失败：${err instanceof Error ? err.message : "请确认文件格式有效"}`,
      );
    } finally {
      setParsingPdfs(false);
    }
  };

  const toggleSelectBank = (id: string) => {
    setSelectedBankIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const updateCount = (type: QuestionType, val: string) => {
    const num = Math.max(0, Math.min(50, Number.parseInt(val, 10) || 0));
    setTargetCounts((prev) => ({ ...prev, [type]: num }));
  };

  const handleComposeExtracted = () => {
    if (mergedPool.length === 0) {
      onNotify("请先上传至少 1 份真题 PDF 或勾选本地已有题库包");
      return;
    }
    const wantedTotal =
      targetCounts.single + targetCounts.multiple + targetCounts.short;
    if (wantedTotal <= 0) {
      onNotify("请至少设置 1 道目标题量");
      return;
    }
    const title =
      paperTitle.trim() || `${subjectCategory} · 真题抽题仿真模拟卷`;
    const res = composeExtractedMockPaper({
      title,
      subjectCategory,
      pool: mergedPool,
      targetCounts,
      difficultyBias,
      preferWeakOrUnattempted: preferWeak,
      questionAttempts,
    });
    const scoring = resolveBankExam(subjects, subjectCategory, res.pack.title, { examSubjectId });
    setDraftPack({ ...res.pack, examSubjectId: scoring.subject?.id || examSubjectId, examFullScore: scoring.fullScore });
    setDraftYearDist(res.yearDistribution);
    setSparePoolByType(res.poolByType);
    setComposeWarnings(res.warnings);
    setExportDurationMin(estimateRecommendedMinutes(targetCounts));
    onNotify(`已拼卷完成：共 ${res.pack.questions.length} 题，可直接预览、导出 PDF 或开考`);
  };

  const handleAnalyzePatterns = async (useAi: boolean) => {
    if (mergedSources.length === 0 || mergedPool.length === 0) {
      onNotify("请先上传 PDF 或勾选至少 1 套真题作为分析样本");
      return;
    }
    if (useAi && !aiReady) {
      onNotify("尚未配置可用 AI 接口，可点击“配置 AI”或先使用离线规律分析");
      onOpenAiConfig();
      return;
    }
    setAnalyzingPattern(useAi ? "ai" : "offline");
    try {
      const bp = await analyzeExamPatterns({
        sources: mergedSources,
        subjectCategory,
        aiConfig,
        useAi,
      });
      setBlueprint(bp);
      setTargetCounts({ ...bp.recommendedCounts });
      setExportDurationMin(bp.recommendedDurationMin);
      setFocusChapters(bp.chapterWeights.slice(0, 5).map((c) => c.chapter));
      onNotify(
        bp.analyzedBy === "ai"
          ? "已完成 AI 历年命题规律分析并生成组卷蓝图"
          : "已生成历年真题题型与高频考点规律蓝图",
      );
    } catch (error) {
      onNotify(errorMessage("分析命题规律失败", error));
    } finally {
      setAnalyzingPattern(null);
    }
  };

  const handleGeneratePatternPaper = async (preferAi: boolean) => {
    if (mergedSources.length === 0 || mergedPool.length === 0) {
      onNotify("请先上传 PDF 或勾选至少 1 套真题作为参考样本");
      return;
    }
    if (preferAi && !aiReady) {
      onNotify("请先配置 DeepSeek / 通义千问 / 本地 Ollama 等 AI 服务");
      onOpenAiConfig();
      return;
    }

    setGeneratingPaper(preferAi ? "ai" : "offline");
    try {
      let activeBlueprint = blueprint;
      if (!activeBlueprint) {
        activeBlueprint = await analyzeExamPatterns({
          sources: mergedSources,
          subjectCategory,
          aiConfig,
          useAi: preferAi,
        });
        setBlueprint(activeBlueprint);
      }

      const rawRefText = mergedSources
        .map((s) => s.rawText || "")
        .filter(Boolean)
        .join("\n\n");

      const res = await generatePatternMockPaper({
        title:
          paperTitle.trim() ||
          `${subjectCategory} · ${preferAi ? "AI规律仿写" : "规律仿真"}模拟卷`,
        subjectCategory,
        blueprint: activeBlueprint,
        targetCounts,
        focusChapters,
        sampleQuestions: mergedPool,
        rawReferenceText: rawRefText,
        aiConfig,
        preferAi,
      });

      const scoring = resolveBankExam(subjects, subjectCategory, res.pack.title, { examSubjectId });
      setDraftPack({ ...res.pack, examSubjectId: scoring.subject?.id || examSubjectId, examFullScore: scoring.fullScore });
      setDraftYearDist([]);
      setSparePoolByType(null);
      setComposeWarnings(res.warnings);
      setExportDurationMin(estimateRecommendedMinutes(targetCounts));
      onNotify(
        res.engine === "ai"
          ? `AI 已按历年命题规律生成 ${res.pack.questions.length} 题仿真试卷`
          : `已按规律蓝图离线仿真生成 ${res.pack.questions.length} 题试卷`,
      );
    } catch (error) {
      onNotify(errorMessage("生成仿真试卷失败", error));
    } finally {
      setGeneratingPaper(null);
    }
  };

  const recomputeYearDistribution = (questions: QuestionBankPack["questions"]) => {
    const counts = new Map<string, number>();
    for (const q of questions) {
      const y = inferYearFromText(`${q.sourceRef ?? ""} ${(q.tags ?? []).join(" ")}`);
      counts.set(y, (counts.get(y) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([year, count]) => ({ year, count }));
  };

  const handleSwapQuestion = (idx: number) => {
    if (!draftPack || !sparePoolByType) {
      onNotify("抽题拼卷模式支持从剩余真题池一键换题；AI 仿写题可直接移除后重新生成");
      return;
    }
    const curr = draftPack.questions[idx];
    const usedStems = new Set(
      draftPack.questions.map((q) => q.stem.replace(/\s+/g, "").slice(0, 80)),
    );
    const candidates = sparePoolByType[curr.type].filter(
      (c) => !usedStems.has(c.stem.replace(/\s+/g, "").slice(0, 80)),
    );
    if (candidates.length === 0) {
      onNotify(`同题型（${TYPE_LABEL[curr.type]}）题池已无更多未选替换题`);
      return;
    }
    const replacement =
      candidates[Math.floor(Math.random() * candidates.length)];
    const nextQuestions = draftPack.questions.map((q, i) =>
      i === idx
        ? {
            ...replacement,
            id: generateId("q"),
            sourceRef:
              replacement.sourceRef || `${replacement.yearLabel} 年真题`,
          }
        : q,
    );
    setDraftPack({ ...draftPack, questions: nextQuestions });
    if (draftYearDist.length > 0) {
      setDraftYearDist(recomputeYearDistribution(nextQuestions));
    }
    onNotify("已为你更换为另一道同题型真题");
  };

  const handleRemoveQuestion = (idx: number) => {
    if (!draftPack) return;
    if (draftPack.questions.length <= 1) {
      onNotify("试卷至少保留 1 道题");
      return;
    }
    const nextQuestions = draftPack.questions.filter((_, i) => i !== idx);
    setDraftPack({ ...draftPack, questions: nextQuestions });
    if (draftYearDist.length > 0) {
      setDraftYearDist(recomputeYearDistribution(nextQuestions));
    }
  };

  const handleExportPdf = async (format: ExamExportFormat) => {
    if (!draftPack || pdfExportInProgress.current) return;
    pdfExportInProgress.current = true;
    setExportingPdf(true);
    try {
      const res = await exportExamPaper(draftPack.questions, {
        title: draftPack.title,
        subjectLabel: subjects.find((subject) => subject.id === draftPack.examSubjectId)?.name ?? draftPack.subjectCategory,
        durationMinutes: exportDurationMin,
        fullScore: draftPack.examFullScore ?? 150,
        includeAnswersSection: includeAnswersInPdf,
        subtitleNote: draftPack.materialSourceNote || draftPack.description,
      }, format);
      onNotify(res.message);
    } catch (error) {
      onNotify(errorMessage("导出试卷失败", error));
    } finally {
      pdfExportInProgress.current = false;
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 第一步：选材与上传真题 */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              第一步：上传历年真题 PDF 或多选本地真题题库
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              可上传多份真题 PDF 自动抽取题目与公式截图，也可直接混选本地题库，支持抽题拼卷或由 AI 分析规律仿真出卷
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700">
              已汇聚 {poolSummary.total} 题（单选 {poolSummary.counts.single} / 多选{" "}
              {poolSummary.counts.multiple} / 简答 {poolSummary.counts.short}）
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              目标模拟科目
            </label>
            <select
              value={examSubjectId ? `subject:${examSubjectId}` : subjectCategory}
              onChange={(e) => {
                const value = e.target.value;
                const subject = subjects.find((item) => `subject:${item.id}` === value);
                setExamSubjectId(subject?.id);
                setSubjectCategory(subject?.category ?? value as SubjectCategory);
                setBlueprint(null);
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              {subjects.map((subject) => (
                <option key={subject.id} value={`subject:${subject.id}`}>{subject.name}（满分 {subject.fullScore}）</option>
              ))}
              {SUBJECT_CATEGORIES.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              模拟试卷标题
            </label>
            <input
              type="text"
              value={paperTitle}
              onChange={(e) => setPaperTitle(e.target.value)}
              placeholder={`例如：${subjectCategory} · 2027 考前跨年联合仿真模拟卷（一）`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* 双列来源选择：PDF 批量上传 + 本地题库勾选 */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* 左：多 PDF 上传 */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <FileText className="h-4 w-4 text-indigo-600" />
                上传历年真题 PDF（支持多选 1–5 份）
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
                {parsingPdfs ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    正在解析真题...
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    选择 PDF 文件
                  </>
                )}
                <input
                  type="file"
                  multiple
                  accept="application/pdf,.pdf"
                  disabled={parsingPdfs}
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadExamPdfs(e.target.files);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>

            {uploadedPdfs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-xs text-slate-500">
                可上传往年真题 PDF（自动识别文件名中的年份如 2023/2024，并保留公式原题切图）。也可直接从右侧勾选本地题库。
              </div>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {uploadedPdfs.map((pdf) => (
                  <div
                    key={pdf.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-slate-800">
                        {pdf.fileName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {pdf.pageCount} 页 · 提取 {pdf.questions.length} 题
                        {pdf.sliceCount > 0 ? ` · 含 ${pdf.sliceCount} 张公式切图` : ""}
                      </div>
                      {pdf.warnings.map((warning) => (
                        <p key={warning} className="mt-1 text-[11px] leading-relaxed text-amber-700">{warning}</p>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={pdf.yearLabel}
                      onChange={(e) =>
                        setUploadedPdfs((prev) =>
                          prev.map((p) =>
                            p.id === pdf.id
                              ? { ...p, yearLabel: e.target.value }
                              : p,
                          ),
                        )
                      }
                      title="年份标记"
                      className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center text-[11px] font-semibold text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setUploadedPdfs((prev) =>
                          prev.filter((p) => p.id !== pdf.id),
                        )
                      }
                      aria-label="移除该 PDF"
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 右：本地题库多选 */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Layers className="h-4 w-4 text-indigo-600" />
                勾选本地题库 / 历年真题包（已选 {selectedBankIds.length} 套）
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <label className="flex cursor-pointer items-center gap-1 text-slate-600">
                  <input
                    type="checkbox"
                    checked={showAllSubjectBanks}
                    onChange={(e) => setShowAllSubjectBanks(e.target.checked)}
                    className="h-3 w-3 rounded accent-indigo-600"
                  />
                  全部科目
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedBankIds(candidateLocalBanks.map((b) => b.id))
                  }
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  全选
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBankIds([])}
                  className="text-slate-500 hover:underline"
                >
                  清空
                </button>
              </div>
            </div>

            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {candidateLocalBanks.map((bank) => {
                const checked = selectedBankIds.includes(bank.id);
                const inferredYear = inferYearFromText(
                  `${bank.title} ${bank.description}`,
                );
                return (
                  <label
                    key={bank.id}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                      checked
                        ? "border-indigo-500 bg-indigo-50"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectBank(bank.id)}
                        className="h-3.5 w-3.5 rounded accent-indigo-600"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-800">
                          {bank.title}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {bank.subjectCategory} · {bank.questions.length} 题
                          {inferredYear !== "未标年份"
                            ? ` · ${inferredYear}年`
                            : ""}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 第二步：选择组卷策略（抽题拼卷 vs AI 规律仿写） */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
            第二步：选择组卷策略
          </h2>
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setComposerMode("extract")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                composerMode === "extract"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-white"
              }`}
            >
              <Scissors className="h-3.5 w-3.5" />
              真题抽题拼卷（离线秒出）
            </button>
            <button
              type="button"
              onClick={() => setComposerMode("pattern")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                composerMode === "pattern"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI 分析规律 → 仿真组卷
            </button>
          </div>
        </div>

        {/* 题型数量配置条（两种模式共用） */}
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-12">
          <div className="md:col-span-6">
            <div className="mb-1.5 text-xs font-semibold text-slate-700">
              目标试卷题型配比（题数）
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(["single", "multiple", "short"] as const).map((t) => (
                <label
                  key={t}
                  className="flex items-center justify-between gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <span className="font-semibold text-slate-700">
                    {TYPE_LABEL[t]}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={targetCounts[t]}
                    onChange={(e) => updateCount(t, e.target.value)}
                    className="w-12 rounded bg-slate-50 px-1.5 py-0.5 text-right font-mono font-bold text-slate-900 focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>

          {composerMode === "extract" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-6">
              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-700">
                  抽题策略与难度倾向
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={difficultyBias}
                    onChange={(e) =>
                      setDifficultyBias(e.target.value as DifficultyBias)
                    }
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value="balanced">跨年份均衡梯度</option>
                    <option value="easy_first">基础保分题优先</option>
                    <option value="hard_first">拔高压轴题优先</option>
                  </select>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={preferWeak}
                      onChange={(e) => setPreferWeak(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-indigo-600"
                    />
                    优先抽错题与未刷题
                  </label>
                </div>
              </div>
              <button
                type="button"
                onClick={handleComposeExtracted}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                <Shuffle className="h-4 w-4" />
                立即抽题拼凑模拟卷
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end justify-end gap-2 md:col-span-6">
              <button
                type="button"
                disabled={analyzingPattern !== null}
                onClick={() => void handleAnalyzePatterns(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {analyzingPattern === "offline" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Cpu className="h-3.5 w-3.5 text-indigo-600" />
                )}
                统计并分析命题规律
              </button>
              <button
                type="button"
                disabled={analyzingPattern !== null}
                onClick={() => void handleAnalyzePatterns(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                {analyzingPattern === "ai" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Bot className="h-3.5 w-3.5" />
                )}
                AI 深度洞察规律
              </button>
            </div>
          )}
        </div>

        {/* 模式 B：命题规律蓝图展示与仿真生成 */}
        {composerMode === "pattern" && (
          <div className="space-y-4">
            {blueprint ? (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-indigo-900">
                    <Sparkles className="h-4 w-4 text-indigo-600" />
                    《历年真题命题规律蓝图》
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      {blueprint.analyzedBy === "ai" ? "AI 深度规律洞察" : "统计规律蓝图"}
                    </span>
                  </div>
                  <span className="text-[11px] text-indigo-700">
                    已分析 {blueprint.sourceCount} 份来源 · {blueprint.totalSampleQuestions} 题样本 · 推荐限时{" "}
                    {blueprint.recommendedDurationMin} 分钟
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-indigo-900">
                  {blueprint.styleSummary}
                </p>

                <ul className="space-y-1 text-xs text-indigo-900 list-disc pl-4">
                  {blueprint.aiInsights.map((ins, i) => (
                    <li key={i}>{ins}</li>
                  ))}
                </ul>

                {blueprint.chapterWeights.length > 0 && (
                  <div className="pt-1">
                    <div className="mb-1.5 text-[11px] font-semibold text-indigo-800">
                      高频考点权重标签（勾选将用于加权生成仿真模拟卷）：
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {blueprint.chapterWeights.map((cw) => {
                        const active = focusChapters.includes(cw.chapter);
                        return (
                          <button
                            key={cw.chapter}
                            type="button"
                            onClick={() =>
                              setFocusChapters((prev) =>
                                prev.includes(cw.chapter)
                                  ? prev.filter((x) => x !== cw.chapter)
                                  : [...prev, cw.chapter],
                              )
                            }
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                              active
                                ? "border-indigo-500 bg-indigo-600 text-white"
                                : "border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-100"
                            }`}
                          >
                            {cw.chapter} · {cw.weightPct}%
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-xs text-slate-500">
                提示：可先点击上方「统计并分析命题规律」或「AI 深度洞察规律」提取题型分布与高频章节权重，再按规律生成全仿真模拟试卷（也可直接点击下方生成按钮自动分析并出卷）。
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500">
                {aiReady
                  ? `已就绪外部/本地 AI（${aiConfig.providerLabel}），支持按规律深度仿写原创题`
                  : "当前为离线智能模式；如需 AI 原创仿写，可点右侧配置 DeepSeek / Ollama"}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!aiReady && (
                  <button
                    type="button"
                    onClick={onOpenAiConfig}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    配置 AI 接口
                  </button>
                )}
                <button
                  type="button"
                  disabled={generatingPaper !== null}
                  onClick={() => void handleGeneratePatternPaper(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                >
                  {generatingPaper === "offline" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  离线按规律生成模拟卷
                </button>
                <button
                  type="button"
                  disabled={generatingPaper !== null}
                  onClick={() => void handleGeneratePatternPaper(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {generatingPaper === "ai" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Bot className="h-3.5 w-3.5" />
                  )}
                  AI 深度仿写生成模拟卷
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 第三步：组卷结果预览、换题、导出 A4 PDF 笔试与限时开考 */}
      {draftPack && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">
                  第三步：模拟试卷预览与输出（{draftPack.title}）
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                共 {draftPack.questions.length} 题 · 参考满分{" "}
                {draftPack.examFullScore ?? 150} 分 ·{" "}
                {draftYearDist.length > 0
                  ? `年份分布：${draftYearDist
                      .map((y) => `${y.year}(${y.count}题)`)
                      .join(" / ")}`
                  : draftPack.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="text-slate-500">
                满分
                <select value={draftPack.examFullScore ?? 150}
                  onChange={(event) => setDraftPack({ ...draftPack, examFullScore: Number(event.target.value) })}
                  className="ml-1 rounded-lg border border-slate-200 p-1">
                  {[...new Set([...EXAM_FULL_SCORE_OPTIONS, draftPack.examFullScore ?? 150])].map((score) => <option key={score}>{score}</option>)}
                </select>
              </label>
              <span className="text-slate-500">建议限时：</span>
              <input
                type="number"
                min={10}
                max={240}
                value={exportDurationMin}
                onChange={(e) =>
                  setExportDurationMin(
                    Math.max(
                      10,
                      Math.min(240, Number.parseInt(e.target.value, 10) || 60),
                    ),
                  )
                }
                className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono font-bold text-slate-900"
              />
              <span className="text-slate-500">分钟</span>
            </div>
          </div>

          {composeWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 space-y-1">
              {composeWarnings.map((w, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* 题目预览与单题替换/移除 */}
          <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
            {draftPack.questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      第 {idx + 1} 题 · {TYPE_LABEL[q.type]}
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                      {q.chapter}
                    </span>
                    {q.sourceRef && (
                      <span className="text-[11px] text-slate-500">
                        {q.sourceRef}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {sparePoolByType && (
                      <button
                        type="button"
                        onClick={() => handleSwapQuestion(idx)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <RefreshCw className="h-3 w-3 text-indigo-600" />
                        换一题
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(idx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      移除
                    </button>
                  </div>
                </div>

                <div className="mt-2 whitespace-pre-wrap text-[13px] font-medium text-slate-900">
                  <MathText text={q.stem} />
                </div>
                {q.imageDataUrl && (
                  <div className="logo-surface mt-2 inline-block rounded-lg border border-slate-200 p-1">
                    <MediaImage
                      source={q.imageDataUrl}
                      alt="试题配图"
                      className="max-h-32 object-contain"
                    />
                  </div>
                )}
                {q.options && q.options.length > 0 && (
                  <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] text-slate-600 sm:grid-cols-2">
                    {q.options.map((opt) => (
                      <div key={opt} className="truncate">
                        <MathText text={opt} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 底部双通道输出：导出 A4 PDF 笔试试卷 + 题库保存/立即模考 */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-indigo-900">
                <input
                  type="checkbox"
                  checked={includeAnswersInPdf}
                  onChange={(e) => setIncludeAnswersInPdf(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>附独立答案与解析页</span>
              </label>
              <ExamExportButtons busy={exportingPdf} onExport={(format) => void handleExportPdf(format)} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSavePaperPack(
                    draftPack,
                    `已将「${draftPack.title}」保存到我的题库`,
                  );
                }}
                className="rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                仅保存为题库包
              </button>
              <button
                type="button"
                onClick={() => onSaveAndStartMock(draftPack, exportDurationMin)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700"
              >
                <Timer className="h-3.5 w-3.5" />
                保存并立即开始限时模考
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

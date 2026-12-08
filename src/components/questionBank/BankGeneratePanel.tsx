import { errorMessage } from "../../utils/errorMessage";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  FileText,
  ImagePlus,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isTauriRuntime, openExternalUrl, readLocalPdfAsFile } from "../../db/storage";
import { classifyMaterialLocation } from "../../utils/materialLocation";
import type {
  QuestionBankPack,
  QuestionDifficulty,
  QuestionType,
} from "../../types/questionBank";
import {
  SUBJECT_CATEGORIES,
  type AiConfig,
  type StudyMaterial,
  type SubjectCategory,
} from "../../types/study";
import { detectLocalOllama } from "../../utils/aiClient";
import { isAiReady } from "../../utils/aiConfig";
import {
  compressMaterialImage,
  extractPdfMaterial,
  parseManualOutlineLines,
  type ExtractedOutlineItem,
  type ExtractedPdfQuestionSlice,
} from "../../utils/materialExtractor";
import { MediaImage } from "../MediaImage";
import {
  generateBankFromMaterial,
} from "../../utils/questionBankGenerator";
import type { ChangeQuestionBanks, QuestionBankViewProps, StartBankPractice } from "./bankTypes";

type Props = Pick<QuestionBankViewProps, "materials" | "aiConfig" | "incomingDraft" |
  "onConsumeIncomingDraft" | "onOpenAiConfig" | "onNotify"> & {
  visible: boolean;
  requestedMaterial: { id: string; material: StudyMaterial } | null;
  onChangeQuestionBanks: ChangeQuestionBanks;
  startSession: StartBankPractice;
};

export function BankGeneratePanel({
  visible, materials, aiConfig, incomingDraft, requestedMaterial, onConsumeIncomingDraft,
  onOpenAiConfig, onNotify, onChangeQuestionBanks, startSession,
}: Props) {
  const invalidateSource = useRef(0);
  const generation = useRef<AbortController | null>(null);
  const ollamaProbe = useRef<AbortController | null>(null);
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
  const [genTitle, setGenTitle] = useState("");
  const [genSubject, setGenSubject] = useState<SubjectCategory>("专业课");
  const [incomingMaterial, setIncomingMaterial] = useState<StudyMaterial | null>(null);
  const pdfAction = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const resetSource = () => {
    invalidateSource.current++;
    pdfAction.current?.abort();
    generation.current?.abort();
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      resetSource();
      ollamaProbe.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!incomingDraft) return;
    resetSource();
    setSourceInputTab("outline");
    setIncomingMaterial(null);
    setOutlineItems([]);
    setSelectedChapterIds([]);
    setPdfQuestionSlices([]);
    setUploadedImages([]);
    setParseExistingTextMode(false);
    setPdfMeta(null);
    setGenTitle(incomingDraft.title);
    setGenSubject(
      incomingDraft.subjectCategory === "通用"
        ? "专业课"
        : incomingDraft.subjectCategory,
    );
    setReferenceText(incomingDraft.referenceText);
    setReferenceSourceKind("web");
    setManualOutlineText(incomingDraft.outlineText ?? "");
    onConsumeIncomingDraft?.();
  }, [incomingDraft?.id]);

  useEffect(() => {
    if (!requestedMaterial) return;
    resetSource();
    const { material } = requestedMaterial;
      setIncomingMaterial(material);
      setSourceInputTab("pdf");
      setGenTitle(material.title);
      setGenSubject(material.subjectCategory === "通用" ? "专业课" : material.subjectCategory);
      setManualOutlineText(material.note ?? "");
      setReferenceText("");
      setReferenceSourceKind("manual");
      setOutlineItems([]);
      setSelectedChapterIds([]);
      setPdfQuestionSlices([]);
      setPdfMeta(null);
      setPdfWarnings([]);
      setUploadedImages([]);
      setParseExistingTextMode(false);
  }, [requestedMaterial?.id]);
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

  const aiReady = isAiReady(aiConfig);
  // 上传并解析本地 PDF
  const handlePdfUpload = async (source: File | string) => {
    if (pdfAction.current) return;
    const request = new AbortController();
    pdfAction.current = request;
    const currentSource = () => mounted.current && !request.signal.aborted;
    setParsingPdf(true);
    setPdfWarnings([]);
    setPdfQuestionSlices([]);
    try {
      const file = typeof source === "string" ? await readLocalPdfAsFile(source) : source;
      if (!file) throw new Error("无法读取该 PDF，请重新选择文件");
      if (!currentSource()) return;
      const actualPdfMode =
        pdfMode === "parse_existing" ? "page_range" : pdfMode;
      const result = await extractPdfMaterial(file, {
        mode: actualPdfMode,
        startPage: Number(pdfStartPage) || 1,
        endPage: Number(pdfEndPage) || 15,
        captureQuestionSlices: pdfMode === "parse_existing",
        signal: request.signal,
      });
      if (!currentSource()) return;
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
      const defaultTitle = file.name.replace(/\.pdf$/i, "") + " 专属自测";
      setGenTitle((current) => current.trim() ? current : defaultTitle);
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
      if (!currentSource()) return;
      onNotify(
        `PDF 解析失败：${err instanceof Error ? err.message : "请确认文件未加密损坏"}`,
      );
    } finally {
      if (pdfAction.current === request) {
        pdfAction.current = null;
        if (mounted.current) setParsingPdf(false);
      }
    }
  };

  const handleAddImages = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (arr.length === 0) return;
    const source = invalidateSource.current;
    const currentSource = () => mounted.current && source === invalidateSource.current;
    try {
      const urls = await Promise.all(
        arr.slice(0, 4).map((f) => compressMaterialImage(f)),
      );
      if (!currentSource()) return;
      setUploadedImages((prev) => [...prev, ...urls].slice(0, 4));
      onNotify(`已添加 ${urls.length} 张资料图片`);
    } catch {
      if (currentSource()) onNotify("图片读取失败，请更换 JPG / PNG 图片");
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
    if (ollamaProbe.current) return;
    const request = new AbortController();
    ollamaProbe.current = request;
    setOllamaState((prev) => ({ ...prev, checking: true }));
    try {
      const res = await detectLocalOllama(request.signal);
      if (request.signal.aborted) return;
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
    } catch (error) {
      if (!request.signal.aborted) {
        setOllamaState((prev) => ({ ...prev, checking: false }));
        onNotify(errorMessage("检测 Ollama 失败", error));
      }
    } finally {
      if (ollamaProbe.current === request) ollamaProbe.current = null;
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

    if (generation.current) return;
    const request = new AbortController();
    generation.current = request;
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
      }, request.signal);
      if (request.signal.aborted) return;
      setGenWarnings(res.warnings);
      setLastGeneratedBank(res.pack);
      setLastGenStatsSummary(res.statsSummary);
      onChangeQuestionBanks(
        (banks) => [res.pack, ...banks],
        res.engine === "ai"
          ? `已通过 ${effectiveAiConfig.providerLabel} 生成「${res.pack.title}」（${res.statsSummary}）`
          : `已离线生成「${res.pack.title}」（${res.statsSummary}）`,
      );
    } catch (error) {
      if (!request.signal.aborted) onNotify(errorMessage("生成题库失败", error));
    } finally {
      if (generation.current === request) {
        generation.current = null;
        if (mounted.current) setGeneratingBank(null);
      }
    }
  };


  if (!visible) return null;
  return (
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
                    { id: "outline", label: "资料库/文本", icon: Layers },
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
                {incomingMaterial && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-indigo-50 p-3 text-xs text-indigo-900">
                    <strong>{incomingMaterial.title}</strong>
                    {isTauriRuntime() && classifyMaterialLocation(incomingMaterial.location).kind === "path" ? (
                      <button type="button" disabled={parsingPdf} onClick={() => void handlePdfUpload(incomingMaterial.location.trim())}
                        className="rounded border border-indigo-200 bg-white px-2 py-1 font-semibold disabled:opacity-50">解析已选 PDF</button>
                    ) : <span>请选择对应的 PDF 文件上传。</span>}
                    {classifyMaterialLocation(incomingMaterial.location).kind === "url" && (
                      <button type="button" className="underline" onClick={() => {
                        void openExternalUrl(incomingMaterial.location).catch((error) =>
                          onNotify(errorMessage("打开原资料失败", error)));
                      }}>查看原资料</button>
                    )}
                  </div>
                )}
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
                        <MediaImage
                          source={imgUrl}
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
                  onClick={() => startSession(lastGeneratedBank, "sequential")}
                  className="mt-2.5 inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  立即进入刷题
                </button>
              </div>
            )}
          </div>
        </div>
  );
}

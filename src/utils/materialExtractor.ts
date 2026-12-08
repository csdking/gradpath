import { compressImageToDataUrl } from "./imageCompression";
import { retainImage } from "./mediaStore";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { generateId } from "../db/storage";

export interface ExtractedOutlineItem {
  id: string;
  title: string;
  level: number;
  pageHint?: number;
}

export interface ExtractedPdfQuestionSlice {
  questionNumber: number;
  pageNumber: number;
  rawBlockText: string;
  imageDataUrl: string;
  hasFormulaLoss: boolean;
}

export interface PdfExtractionResult {
  fileName: string;
  pageCount: number;
  hasOutline: boolean;
  outlineItems: ExtractedOutlineItem[];
  extractedText: string;
  scannedPageImages: string[];
  questionSlices: ExtractedPdfQuestionSlice[];
  formulaLossDetected: boolean;
  warnings: string[];
}

function detectFormulaLoss(text: string): boolean {
  const cleaned = text.replace(/\r\n/g, "\n");
  if (!cleaned.trim()) return false;
  const patterns = [
    /[,，]\s*[,，]/,
    /[（(]\s*[)）]/,
    /(?:已知|设|求|若|当|函数|极限|积分|矩阵|向量|级数|方程)\s*[,，。]/,
    /(?:等于|为|则)\s*[，。]/,
    /[=+\-×÷]\s*[,，。]/,
  ];
  let hitCount = 0;
  for (const p of patterns) {
    if (p.test(cleaned)) hitCount += 1;
  }
  return hitCount >= 1;
}

export function compressMaterialImage(file: Blob, maxWidth = 1080): Promise<string> {
  return compressImageToDataUrl(file, { maxWidth, quality: 0.84 });
}

export function parseManualOutlineLines(rawText: string): ExtractedOutlineItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\s#]+/, "").trim())
    .filter((line) => line.length >= 2 && line.length <= 120);

  const seen = new Set<string>();
  const items: ExtractedOutlineItem[] = [];
  for (const line of lines) {
    const cleaned = line
      .replace(/\.{2,}\s*\d+$/, "")
      .replace(/\s+\d+$/, "")
      .trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    const level = /^第[一二三四五六七八九十百0-9]+章/.test(cleaned)
      ? 1
      : /^\d+\.\d+/.test(cleaned)
        ? 2
        : 1;
    items.push({
      id: generateId("ch"),
      title: cleaned,
      level,
    });
    if (items.length >= 45) break;
  }
  return items;
}

function detectDirectoryLinesFromText(text: string): ExtractedOutlineItem[] {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && l.length <= 90);

  const dirPattern =
    /^(第[一二三四五六七八九十百0-9]+[章节讲篇单元]|Chapter\s*\d+|\d+(\.\d+){0,2}\s+\S|[一二三四五六七八九十]+、\s*\S|专题[一二三四五六七八九十0-9]+)/i;

  const seen = new Set<string>();
  const items: ExtractedOutlineItem[] = [];

  for (const line of rawLines) {
    if (dirPattern.test(line) || /\.{3,}\s*\d+$/.test(line)) {
      const cleaned = line.replace(/\.{2,}\s*\d+$/, "").trim();
      if (cleaned.length < 3 || seen.has(cleaned)) continue;
      seen.add(cleaned);
      items.push({
        id: generateId("ch"),
        title: cleaned,
        level: /^\d+\.\d+/.test(cleaned) ? 2 : 1,
      });
      if (items.length >= 40) break;
    }
  }
  return items;
}

function cropCanvasTrimBottom(
  sourceCanvas: HTMLCanvasElement,
  rawTopPx: number,
  rawBottomPx: number,
  maxWidth = 960,
): string | null {
  const topPx = Math.max(0, Math.floor(rawTopPx));
  const bottomPx = Math.min(sourceCanvas.height, Math.ceil(rawBottomPx));
  const rawH = bottomPx - topPx;
  if (rawH < 18 || sourceCanvas.width < 20) return null;

  const srcCtx = sourceCanvas.getContext("2d");
  if (!srcCtx) return null;

  const imgData = srcCtx.getImageData(0, topPx, sourceCanvas.width, rawH);
  const { data, width, height } = imgData;

  let firstContentY = 0;
  for (let y = 0; y < height; y++) {
    let hasDark = false;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (data[idx] < 245 || data[idx + 1] < 245 || data[idx + 2] < 245) {
        hasDark = true;
        break;
      }
    }
    if (hasDark) {
      firstContentY = y;
      break;
    }
  }

  let lastContentY = height - 1;
  for (let y = height - 1; y >= firstContentY; y--) {
    let hasDark = false;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (data[idx] < 245 || data[idx + 1] < 245 || data[idx + 2] < 245) {
        hasDark = true;
        break;
      }
    }
    if (hasDark) {
      lastContentY = y;
      break;
    }
  }

  const cropStartY = Math.max(0, firstContentY - 14);
  const cropEndY = Math.min(height, lastContentY + 26);
  const finalSrcH = Math.max(24, cropEndY - cropStartY);

  const scaleOut = width > maxWidth ? maxWidth / width : 1;
  const outW = Math.max(1, Math.round(width * scaleOut));
  const outH = Math.max(1, Math.round(finalSrcH * scaleOut));

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) return null;

  outCtx.fillStyle = "#ffffff";
  outCtx.fillRect(0, 0, outW, outH);
  outCtx.drawImage(
    sourceCanvas,
    0,
    topPx + cropStartY,
    width,
    finalSrcH,
    0,
    0,
    outW,
    outH,
  );

  return outCanvas.toDataURL("image/jpeg", 0.85);
}

interface PositionedLine {
  text: string;
  minX: number;
  yTop: number;
  yBottom: number;
  anchorVy: number;
}

const QUESTION_START_LINE_RE =
  /^(?:第\s*(\d{1,3})\s*题[：:\.\s]*|[（(](\d{1,3})[）)]\s*|(\d{1,3})\s*[\.、．]\s*)/;

const ANSWER_HEADER_LINE_RE =
  /^(?:【?(?:参考)?答案(?:与解析|及解析)?】?|答案速览|Answers?)\s*[:：]?$/i;

interface PdfExtractionOptions {
  mode: "outline_only" | "page_range";
  startPage?: number;
  endPage?: number;
  maxRenderScanPages?: number;
  captureQuestionSlices?: boolean;
  signal?: AbortSignal;
}

export async function extractPdfMaterial(file: File, options: PdfExtractionOptions): Promise<PdfExtractionResult> {
  options.signal?.throwIfAborted();
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const buffer = await file.arrayBuffer();
  options.signal?.throwIfAborted();
  const loadingTask = pdfjs.getDocument({ data: buffer });
  let disposal: Promise<void> | undefined;
  const dispose = () => { disposal ??= loadingTask.destroy().catch(() => {}); };
  options.signal?.addEventListener("abort", dispose, { once: true });
  try {
    return await extractLoadedPdf(await loadingTask.promise, file.name, options);
  } finally {
    options.signal?.removeEventListener("abort", dispose);
    dispose();
    await disposal;
  }
}

async function extractLoadedPdf(
  pdf: import("pdfjs-dist").PDFDocumentProxy, fileName: string, options: PdfExtractionOptions,
): Promise<PdfExtractionResult> {
  const { signal } = options;
  signal?.throwIfAborted();
  const pageCount = pdf.numPages;
  const warnings: string[] = [];

  // 1. 先尝试提取 PDF 内置书签目录（Outline）
  const outlineItems: ExtractedOutlineItem[] = [];
  let hasOutline = false;
  try {
    const rawOutline = await pdf.getOutline();
    if (Array.isArray(rawOutline) && rawOutline.length > 0) {
      hasOutline = true;
      const walk = (nodes: typeof rawOutline, level: number) => {
        for (const node of nodes) {
          if (outlineItems.length >= 50) return;
          const title = (node.title || "").trim();
          if (title) {
            outlineItems.push({
              id: generateId("ch"),
              title,
              level: Math.min(3, level),
            });
          }
          if (Array.isArray(node.items) && node.items.length > 0) {
            walk(node.items, level + 1);
          }
        }
      };
      walk(rawOutline, 1);
    }
  } catch {
    signal?.throwIfAborted();
    // 忽略部分 PDF 书签损坏，降级到前几页文本识别
  }

  const readPageRangeText = async (from: number, to: number): Promise<string> => {
    const chunks: string[] = [];
    for (let p = from; p <= to; p++) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let currLine = "";
      let lastY: number | null = null;

      for (const item of content.items) {
        if (!("str" in item)) continue;
        const y = Array.isArray(item.transform) ? item.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currLine.trim()) lines.push(currLine.trim());
          currLine = item.str;
        } else {
          currLine += (currLine && !currLine.endsWith(" ") ? " " : "") + item.str;
        }
        lastY = y;
      }
      if (currLine.trim()) lines.push(currLine.trim());
      const pageText = lines.join("\n").trim();
      if (pageText) {
        chunks.push(`--- 第 ${p} 页 ---\n${pageText}`);
      }
    }
    return chunks.join("\n\n");
  };

  const renderPagesToImages = async (
    from: number,
    to: number,
    limit: number,
  ): Promise<string[]> => {
    const images: string[] = [];
    const cappedTo = Math.min(to, from + limit - 1);
    for (let p = from; p <= cappedTo; p++) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(p);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetScale = Math.min(1.8, 1000 / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale: Math.max(1, targetScale) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      await page.render({ canvas, viewport }).promise;
      images.push(canvas.toDataURL("image/jpeg", 0.82));
    }
    return images;
  };

  let extractedText = "";
  let scannedPageImages: string[] = [];
  const questionSlices: ExtractedPdfQuestionSlice[] = [];
  let formulaLossDetected = false;

  if (options.mode === "outline_only") {
    if (!hasOutline) {
      const scanEnd = Math.min(pageCount, 12);
      const frontText = await readPageRangeText(1, scanEnd);
      const detected = detectDirectoryLinesFromText(frontText);
      if (detected.length > 0) {
        outlineItems.push(...detected);
      } else if (frontText.replace(/\s+/g, "").length < 60) {
        warnings.push(
          "该 PDF 无内置书签且前 12 页几乎没有可选中文字（可能是纯图片扫描版），建议改用「指定页码识别 / 图片模式」或直接粘贴目录文本。",
        );
        scannedPageImages = await renderPagesToImages(
          1,
          Math.min(pageCount, 3),
          options.maxRenderScanPages ?? 2,
        );
      } else {
        warnings.push(
          "未检测到标准格式目录标题，已为你提取前几页文本片段，可直接参考或手动整理章节名。",
        );
        extractedText = frontText.slice(0, 4500);
      }
    }
  } else {
    const safeStart = Math.max(1, Math.min(pageCount, options.startPage ?? 1));
    const safeEnd = Math.max(
      safeStart,
      Math.min(pageCount, options.endPage ?? Math.min(pageCount, safeStart + 14)),
    );
    if (safeEnd - safeStart > 24) {
      warnings.push("为避免超出文本长度与控制 Token 消耗，单次最多提取前 25 页正文。");
    }
    const cappedEnd = Math.min(safeEnd, safeStart + 24);
    extractedText = await readPageRangeText(safeStart, cappedEnd);
    formulaLossDetected = detectFormulaLoss(extractedText);

    if (options.captureQuestionSlices) {
      const MAX_SLICES = 30;
      let reachedSliceLimit = false;
      let enteredGlobalAnswerSection = false;

      for (let p = safeStart; p <= cappedEnd && !reachedSliceLimit; p++) {
        signal?.throwIfAborted();
        const page = await pdf.getPage(p);
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2.0, 1280 / Math.max(1, baseViewport.width));
        const viewport = page.getViewport({ scale });

        const content = await page.getTextContent();
        const items: Array<{ str: string; vx: number; vy: number; hPx: number }> = [];
        for (const item of content.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const tx = Array.isArray(item.transform) ? item.transform[4] : 0;
          const ty = Array.isArray(item.transform) ? item.transform[5] : 0;
          const [vx, vy] = viewport.convertToViewportPoint(tx, ty);
          const hPx = Math.max(10, (item.height || 12) * scale);
          items.push({ str: item.str, vx, vy, hPx });
        }
        if (items.length === 0) continue;

        // 按纵向 vy 聚合逻辑行
        items.sort((a, b) => a.vy - b.vy || a.vx - b.vx);
        const lineBuckets: Array<{
          anchorVy: number;
          minX: number;
          yTop: number;
          yBottom: number;
          parts: Array<{ str: string; vx: number }>;
        }> = [];

        for (const it of items) {
          const prev = lineBuckets[lineBuckets.length - 1];
          if (prev && Math.abs(it.vy - prev.anchorVy) <= 5.5 * scale) {
            prev.parts.push({ str: it.str, vx: it.vx });
            prev.minX = Math.min(prev.minX, it.vx);
            prev.yTop = Math.min(prev.yTop, it.vy - it.hPx);
            prev.yBottom = Math.max(prev.yBottom, it.vy + 4 * scale);
          } else {
            lineBuckets.push({
              anchorVy: it.vy,
              minX: it.vx,
              yTop: Math.max(0, it.vy - it.hPx),
              yBottom: it.vy + 4 * scale,
              parts: [{ str: it.str, vx: it.vx }],
            });
          }
        }

        const lines: PositionedLine[] = lineBuckets.map((b) => {
          b.parts.sort((a, c) => a.vx - c.vx);
          return {
            text: b.parts.map((pt) => pt.str).join(" ").replace(/\s+/g, " ").trim(),
            minX: b.minX,
            yTop: b.yTop,
            yBottom: b.yBottom,
            anchorVy: b.anchorVy,
          };
        });

        // 查找本页的参考答案标题行（其后的文本号不作为独立题目裁剪）
        let answerBoundaryY = enteredGlobalAnswerSection ? 0 : Number.POSITIVE_INFINITY;
        for (const line of lines) {
          if (ANSWER_HEADER_LINE_RE.test(line.text)) {
            answerBoundaryY = Math.min(answerBoundaryY, line.yTop);
            enteredGlobalAnswerSection = true;
            break;
          }
        }

        const qAnchors: Array<{ num: number; lineIdx: number; line: PositionedLine }> = [];
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (line.yTop >= answerBoundaryY) break;
          if (line.minX > viewport.width * 0.45) continue;
          if (/^\d+\.\d+/.test(line.text)) continue; // 排除 1.1 节号

          const match = line.text.match(QUESTION_START_LINE_RE);
          if (!match) continue;
          const num = Number(match[1] || match[2] || match[3]);
          if (num <= 0 || num > 150) continue;
          // 排除类似 "2024. 年" 等年份误匹配（>150 已排除），并避免同一题号重复
          if (qAnchors.some((a) => a.num === num)) continue;
          qAnchors.push({ num, lineIdx: i, line });
        }

        if (qAnchors.length === 0) continue;

        // 仅当本页确有题号时，才高清渲染该页 Canvas 并按题号坐标区间裁剪
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        await page.render({ canvas, viewport }).promise;

        for (let i = 0; i < qAnchors.length; i++) {
          signal?.throwIfAborted();
          if (questionSlices.length >= MAX_SLICES) {
            reachedSliceLimit = true;
            break;
          }
          const curr = qAnchors[i];
          const next = i + 1 < qAnchors.length ? qAnchors[i + 1] : null;
          const cropTop = Math.max(0, curr.line.yTop - 16 * scale);
          const baseCropBottom = next
            ? Math.max(cropTop + 30, next.line.yTop - 8 * scale)
            : Math.min(canvas.height, answerBoundaryY);

          const blockLines = lines.slice(
            curr.lineIdx,
            next ? next.lineIdx : lines.length,
          );
          const inlineAnswerLine = blockLines
            .slice(1)
            .find((l) =>
              /^(?:【?(?:参考|标准)?答案】?|正确答案|参考解析|答案解析|解析)\s*[:：]/i.test(
                l.text.trim(),
              ),
            );
          const cropBottom = inlineAnswerLine
            ? Math.min(
                baseCropBottom,
                Math.max(cropTop + 30, inlineAnswerLine.yTop - 6 * scale),
              )
            : baseCropBottom;

          const rawBlockLines = blockLines
            .filter((l) => l.yTop < answerBoundaryY)
            .map((l) => l.text);
          const rawBlockText = rawBlockLines.join("\n").trim();

          const croppedImg = cropCanvasTrimBottom(canvas, cropTop, cropBottom, 960);
          if (!croppedImg) continue;

          questionSlices.push({
            questionNumber: curr.num,
            pageNumber: p,
            rawBlockText,
            imageDataUrl: await retainImage(croppedImg).catch(() => croppedImg),
            hasFormulaLoss: detectFormulaLoss(rawBlockText),
          });
        }
      }

      if (reachedSliceLimit) {
        warnings.push(
          "单次最多自动裁剪保留前 30 道原题高清图；如需继续切后续题目，建议分批设置页码范围提取。",
        );
      }
    } else if (formulaLossDetected) {
      warnings.push(
        "检测到该 PDF 正文包含较多数学/专业公式，纯文字提取可能出现空白缺失；若是习题/试卷建议改选「习题集 / 试卷 PDF 自动切题」直接保留完整高清公式原图，或改用视觉模型识图。",
      );
    }

    if (extractedText.replace(/\s+/g, "").length < 60 && questionSlices.length === 0) {
      warnings.push(
        `第 ${safeStart}~${cappedEnd} 页文字层较少，疑似扫描图片版 PDF；已自动将前 ${Math.min(
          cappedEnd - safeStart + 1,
          options.maxRenderScanPages ?? 3,
        )} 页转为图片供视觉模型识别。`,
      );
      scannedPageImages = await renderPagesToImages(
        safeStart,
        cappedEnd,
        options.maxRenderScanPages ?? 3,
      );
    }
  }

  signal?.throwIfAborted();
  return {
    fileName,
    pageCount,
    hasOutline,
    outlineItems,
    extractedText,
    scannedPageImages,
    questionSlices,
    formulaLossDetected,
    warnings,
  };
}

import type { BankQuestion, QuestionType } from "../types/questionBank";

export interface ExamPaperPdfOptions {
  title: string;
  subjectLabel: string;
  durationMinutes: number;
  fullScore: number;
  includeAnswersSection: boolean;
  includeShortAnswerLines?: boolean;
  subtitleNote?: string;
}

export type ExamPaperPrintOptions = ExamPaperPdfOptions;

const A4_PX_W = 1240;
const A4_PX_H = 1754;
const A4_PT_W = 595.28;
const A4_PT_H = 841.89;
const MARGIN_X = 88;
const MARGIN_TOP = 82;
const MARGIN_BOTTOM = 96;
const CONTENT_W = A4_PX_W - MARGIN_X * 2;
const FONT_FAMILY =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

const SECTION_META: Array<{ type: QuestionType; label: string }> = [
  { type: "single", label: "单项选择题" },
  { type: "multiple", label: "多项选择题" },
  { type: "short", label: "简答与综合计算题" },
];

const CN_NUMERALS = ["一", "二", "三", "四"];

function isSafeImageDataUrl(url?: string): url is string {
  return Boolean(
    url && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(url),
  );
}

function loadSafeImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (val: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), 3000);
    img.onload = () => {
      window.clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    img.src = src;
  });
}

function distributeSectionPoints(
  groups: Array<{ type: QuestionType; items: BankQuestion[] }>,
  fullScore: number,
): Map<QuestionType, { perQuestion: number; sectionTotal: number }> {
  const weights: Record<QuestionType, number> = {
    single: 2,
    multiple: 3,
    short: 10,
  };
  const totalWeight = groups.reduce(
    (sum, g) => sum + weights[g.type] * g.items.length,
    0,
  );
  const result = new Map<
    QuestionType,
    { perQuestion: number; sectionTotal: number }
  >();
  if (totalWeight <= 0) return result;

  let assignedTotal = 0;
  groups.forEach((g, idx) => {
    const rawSection =
      idx === groups.length - 1
        ? Math.max(g.items.length, fullScore - assignedTotal)
        : Math.max(
            g.items.length,
            Math.round(
              ((weights[g.type] * g.items.length) / totalWeight) * fullScore,
            ),
          );
    assignedTotal += rawSection;
    const perQuestion =
      g.items.length > 0
        ? Math.round((rawSection / g.items.length) * 10) / 10
        : 0;
    result.set(g.type, { perQuestion, sectionTotal: rawSection });
  });
  return result;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
): string[] {
  ctx.font = font;
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const ch of para) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

interface PageCanvasState {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  y: number;
}

function createA4Canvas(): PageCanvasState {
  const canvas = document.createElement("canvas");
  canvas.width = A4_PX_W;
  canvas.height = A4_PX_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("无法创建画布上下文以生成 PDF");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, A4_PX_W, A4_PX_H);
  ctx.textBaseline = "top";
  return { canvas, ctx, y: MARGIN_TOP };
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  font: string,
  color: string,
): number {
  ctx.font = font;
  ctx.fillStyle = color;
  let y = startY;
  for (const line of lines) {
    if (line) ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function canvasToJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("生成 PDF 页面图像失败"));
          return;
        }
        blob
          .arrayBuffer()
          .then((buf) => resolve(new Uint8Array(buf)))
          .catch(reject);
      },
      "image/jpeg",
      0.9,
    );
  });
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function assembleJpegPagesToPdfBytes(
  pages: Array<{ bytes: Uint8Array; width: number; height: number }>,
): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let byteCursor = 0;

  const pushBytes = (arr: Uint8Array) => {
    chunks.push(arr);
    byteCursor += arr.byteLength;
  };
  const pushAscii = (text: string) => {
    pushBytes(enc.encode(text));
  };

  // PDF 1.4 标准文件头（带推荐二进制标识字节）
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageCount = pages.length;
  const totalObjs = 2 + pageCount * 3;
  const offsets = new Array<number>(totalObjs + 1).fill(0);

  const kidsRefs = pages
    .map((_, idx) => `${3 + idx * 3} 0 R`)
    .join(" ");

  // Obj 1: Catalog
  offsets[1] = byteCursor;
  pushAscii("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // Obj 2: Pages
  offsets[2] = byteCursor;
  pushAscii(
    `2 0 obj\n<< /Type /Pages /Kids [${kidsRefs}] /Count ${pageCount} >>\nendobj\n`,
  );

  pages.forEach((pg, idx) => {
    const pageObjId = 3 + idx * 3;
    const contentObjId = pageObjId + 1;
    const imgObjId = pageObjId + 2;

    offsets[pageObjId] = byteCursor;
    pushAscii(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_PT_W} ${A4_PT_H}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );

    const streamBody = `q\n${A4_PT_W} 0 0 ${A4_PT_H} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets[contentObjId] = byteCursor;
    pushAscii(
      `${contentObjId} 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}endstream\nendobj\n`,
    );

    offsets[imgObjId] = byteCursor;
    pushAscii(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.byteLength} >>\nstream\n`,
    );
    pushBytes(pg.bytes);
    pushAscii("\nendstream\nendobj\n");
  });

  const xrefOffset = byteCursor;
  pushAscii(`xref\n0 ${totalObjs + 1}\n`);
  pushAscii("0000000000 65535 f \n");
  for (let id = 1; id <= totalObjs; id += 1) {
    const off = String(offsets[id]).padStart(10, "0");
    pushAscii(`${off} 00000 n \n`);
  }

  pushAscii(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return concatChunks(chunks);
}

export async function exportExamPaperPdf(
  questions: BankQuestion[],
  options: ExamPaperPdfOptions,
): Promise<{
  ok: boolean;
  pageCount: number;
  fileName: string;
  message: string;
}> {
  if (questions.length === 0) {
    return {
      ok: false,
      pageCount: 0,
      fileName: "",
      message: "当前试卷没有可导出的题目。",
    };
  }
  if (typeof document === "undefined") {
    return {
      ok: false,
      pageCount: 0,
      fileName: "",
      message: "当前环境不支持导出 PDF。",
    };
  }

  try {
    const showShortLines = options.includeShortAnswerLines !== false;
    const groups = SECTION_META.map((meta) => ({
      ...meta,
      items: questions.filter((q) => q.type === meta.type),
    })).filter((g) => g.items.length > 0);
    const pointsMap = distributeSectionPoints(groups, options.fullScore);

    // 预加载原题公式配图
    const imageMap = new Map<string, HTMLImageElement>();
    await Promise.all(
      questions.map(async (q) => {
        if (isSafeImageDataUrl(q.imageDataUrl)) {
          const loaded = await loadSafeImage(q.imageDataUrl);
          if (loaded) imageMap.set(q.id, loaded);
        }
      }),
    );

    const pages: PageCanvasState[] = [createA4Canvas()];
    let page = pages[0];

    const ensureSpace = (neededHeight: number) => {
      if (page.y + neededHeight > A4_PX_H - MARGIN_BOTTOM) {
        page = createA4Canvas();
        pages.push(page);
      }
    };

    // 绘制首页抬头
    const ctx0 = page.ctx;
    ctx0.textAlign = "center";
    ctx0.font = `600 18px ${FONT_FAMILY}`;
    ctx0.fillStyle = "#64748b";
    ctx0.fillText("研路 GradPath · 考研笔试仿真试卷", A4_PX_W / 2, page.y);
    page.y += 30;

    const titleLines = wrapTextLines(
      ctx0,
      options.title || "考研仿真模拟试卷",
      CONTENT_W - 60,
      `700 32px ${FONT_FAMILY}`,
    );
    ctx0.font = `700 32px ${FONT_FAMILY}`;
    ctx0.fillStyle = "#0f172a";
    for (const tl of titleLines) {
      ctx0.fillText(tl, A4_PX_W / 2, page.y);
      page.y += 42;
    }

    if (options.subtitleNote) {
      const subLines = wrapTextLines(
        ctx0,
        options.subtitleNote,
        CONTENT_W - 80,
        `400 18px ${FONT_FAMILY}`,
      ).slice(0, 2);
      ctx0.font = `400 18px ${FONT_FAMILY}`;
      ctx0.fillStyle = "#475569";
      for (const sl of subLines) {
        ctx0.fillText(sl, A4_PX_W / 2, page.y);
        page.y += 26;
      }
    }

    page.y += 6;
    ctx0.font = `500 20px ${FONT_FAMILY}`;
    ctx0.fillStyle = "#1e293b";
    ctx0.fillText(
      `科目：${options.subjectLabel || "专业课"}    题量：${questions.length} 题    建议时长：${options.durationMinutes} 分钟    参考满分：${options.fullScore} 分`,
      A4_PX_W / 2,
      page.y,
    );
    page.y += 34;

    ctx0.font = `400 19px ${FONT_FAMILY}`;
    ctx0.fillStyle = "#334155";
    ctx0.fillText(
      `姓名：______________    练习日期：______________    自评得分：________ / ${options.fullScore}`,
      A4_PX_W / 2,
      page.y,
    );
    page.y += 34;

    ctx0.textAlign = "left";
    ctx0.strokeStyle = "#0f172a";
    ctx0.lineWidth = 2.5;
    ctx0.beginPath();
    ctx0.moveTo(MARGIN_X, page.y);
    ctx0.lineTo(A4_PX_W - MARGIN_X, page.y);
    ctx0.stroke();
    page.y += 26;

    // 逐大题、逐小题绘制试题
    const numberedQuestions: Array<{ no: number; q: BankQuestion }> = [];
    let globalNo = 1;

    const stemFont = `500 22px ${FONT_FAMILY}`;
    const optFont = `400 20px ${FONT_FAMILY}`;
    const metaFont = `400 17px ${FONT_FAMILY}`;

    groups.forEach((group, groupIdx) => {
      const cn = CN_NUMERALS[groupIdx] ?? String(groupIdx + 1);
      const pts = pointsMap.get(group.type);
      const sectionHeaderText = pts
        ? `${cn}、${group.label}（共 ${group.items.length} 小题，每题约 ${pts.perQuestion} 分，参考共 ${pts.sectionTotal} 分）`
        : `${cn}、${group.label}（共 ${group.items.length} 小题）`;

      ensureSpace(90);
      page.ctx.font = `700 24px ${FONT_FAMILY}`;
      page.ctx.fillStyle = "#0f172a";
      page.ctx.fillText(sectionHeaderText, MARGIN_X, page.y);
      page.y += 34;
      page.ctx.strokeStyle = "#cbd5e1";
      page.ctx.lineWidth = 1.5;
      page.ctx.beginPath();
      page.ctx.moveTo(MARGIN_X, page.y);
      page.ctx.lineTo(A4_PX_W - MARGIN_X, page.y);
      page.ctx.stroke();
      page.y += 18;

      for (const q of group.items) {
        const no = globalNo;
        globalNo += 1;
        numberedQuestions.push({ no, q });

        const stemText =
          q.imageDataUrl && q.preferImageDisplay
            ? `${no}. （原题见下方高清截图）`
            : `${no}. ${q.stem}`;
        const stemLines = wrapTextLines(
          page.ctx,
          stemText,
          CONTENT_W,
          stemFont,
        );

        const img = imageMap.get(q.id);
        let drawImgW = 0;
        let drawImgH = 0;
        if (img && img.width > 0 && img.height > 0) {
          const maxImgW = CONTENT_W - 32;
          const maxImgH = 420;
          const scale = Math.min(maxImgW / img.width, maxImgH / img.height, 1);
          drawImgW = Math.round(img.width * scale);
          drawImgH = Math.round(img.height * scale);
        }

        const hasImageQuestion = Boolean(img && q.preferImageDisplay);
        const optLinesList =
          !hasImageQuestion &&
          q.type !== "short" &&
          q.options &&
          q.options.length > 0
            ? q.options.map((opt) =>
                wrapTextLines(page.ctx, opt, CONTENT_W - 36, optFont),
              )
            : [];
        const optTotalH = optLinesList.reduce(
          (sum, ls) => sum + ls.length * 30 + 4,
          0,
        );
        const shortBlankH =
          q.type === "short" && showShortLines ? 5 * 44 + 14 : 0;
        const metaText = [q.chapter, q.sourceRef].filter(Boolean).join(" · ");
        const metaH = metaText ? 26 : 0;

        const blockHeight =
          stemLines.length * 33 +
          (drawImgH > 0 ? drawImgH + 18 : 0) +
          (optTotalH > 0 ? optTotalH + 8 : 0) +
          shortBlankH +
          metaH +
          26;

        ensureSpace(Math.min(blockHeight, A4_PX_H - MARGIN_TOP - MARGIN_BOTTOM - 20));

        // 绘题干
        page.y = drawLines(
          page.ctx,
          stemLines,
          MARGIN_X,
          page.y,
          33,
          stemFont,
          "#111827",
        );

        // 绘原题公式图
        if (img && drawImgH > 0) {
          page.y += 6;
          page.ctx.drawImage(img, MARGIN_X + 24, page.y, drawImgW, drawImgH);
          page.ctx.strokeStyle = "#e2e8f0";
          page.ctx.lineWidth = 1;
          page.ctx.strokeRect(MARGIN_X + 24, page.y, drawImgW, drawImgH);
          page.y += drawImgH + 12;
        }

        // 绘选项
        if (optLinesList.length > 0) {
          page.y += 4;
          for (const lines of optLinesList) {
            page.y = drawLines(
              page.ctx,
              lines,
              MARGIN_X + 28,
              page.y,
              30,
              optFont,
              "#1f2937",
            );
            page.y += 4;
          }
        }

        // 简答题手写作答线
        if (q.type === "short" && showShortLines) {
          page.y += 10;
          page.ctx.save();
          page.ctx.strokeStyle = "#94a3b8";
          page.ctx.lineWidth = 1;
          page.ctx.setLineDash([6, 6]);
          for (let lineIdx = 0; lineIdx < 5; lineIdx += 1) {
            page.y += 40;
            page.ctx.beginPath();
            page.ctx.moveTo(MARGIN_X + 24, page.y);
            page.ctx.lineTo(A4_PX_W - MARGIN_X, page.y);
            page.ctx.stroke();
          }
          page.ctx.restore();
          page.y += 8;
        }

        if (metaText) {
          page.ctx.font = metaFont;
          page.ctx.fillStyle = "#64748b";
          page.ctx.fillText(metaText, MARGIN_X + 24, page.y + 2);
          page.y += 26;
        }

        page.y += 18;
      }

      page.y += 10;
    });

    // 独立分页：参考答案与解析
    if (options.includeAnswersSection) {
      page = createA4Canvas();
      pages.push(page);

      page.ctx.font = `700 28px ${FONT_FAMILY}`;
      page.ctx.fillStyle = "#0f172a";
      page.ctx.fillText("参考答案与解析（独立对照页）", MARGIN_X, page.y);
      page.y += 38;

      page.ctx.font = `400 18px ${FONT_FAMILY}`;
      page.ctx.fillStyle = "#475569";
      page.ctx.fillText(
        `${options.title || "模拟试卷"} · 共 ${questions.length} 题`,
        MARGIN_X,
        page.y,
      );
      page.y += 30;

      page.ctx.strokeStyle = "#1e293b";
      page.ctx.lineWidth = 2;
      page.ctx.beginPath();
      page.ctx.moveTo(MARGIN_X, page.y);
      page.ctx.lineTo(A4_PX_W - MARGIN_X, page.y);
      page.ctx.stroke();
      page.y += 22;

      const ansHeadFont = `700 20px ${FONT_FAMILY}`;
      const ansBodyFont = `400 19px ${FONT_FAMILY}`;

      for (const { no, q } of numberedQuestions) {
        const typeBadge =
          q.type === "single" ? "单选" : q.type === "multiple" ? "多选" : "简答";
        const rawAns = (q.answer || "").trim();
        let rawExp = (q.analysis || "").trim();
        if (rawAns.length >= 12 && rawExp.includes(rawAns)) {
          rawExp = rawExp.replace(rawAns, "").replace(/^[\s。；;：:]+/, "").trim();
        }
        const headText = `第 ${no} 题（${typeBadge} · ${q.chapter || "综合"}）  参考答案：${rawAns}`;
        const expText = `解析：${rawExp || "请结合教材对应章节巩固。"}`;
        const headLines = wrapTextLines(
          page.ctx,
          headText,
          CONTENT_W - 28,
          ansHeadFont,
        );
        const expLines = wrapTextLines(
          page.ctx,
          expText,
          CONTENT_W - 28,
          ansBodyFont,
        );
        const boxH = headLines.length * 29 + expLines.length * 28 + 26;

        ensureSpace(Math.min(boxH + 14, A4_PX_H - MARGIN_TOP - MARGIN_BOTTOM - 20));

        page.ctx.fillStyle = "#f8fafc";
        page.ctx.fillRect(MARGIN_X, page.y, CONTENT_W, boxH);
        page.ctx.strokeStyle = "#e2e8f0";
        page.ctx.lineWidth = 1.2;
        page.ctx.strokeRect(MARGIN_X, page.y, CONTENT_W, boxH);

        let innerY = page.y + 12;
        innerY = drawLines(
          page.ctx,
          headLines,
          MARGIN_X + 14,
          innerY,
          29,
          ansHeadFont,
          "#1e3a8a",
        );
        drawLines(
          page.ctx,
          expLines,
          MARGIN_X + 14,
          innerY + 2,
          28,
          ansBodyFont,
          "#334155",
        );

        page.y += boxH + 14;
      }
    }

    // 统一在每页底部绘制页码
    const totalPages = pages.length;
    pages.forEach((pg, idx) => {
      pg.ctx.save();
      pg.ctx.textAlign = "center";
      pg.ctx.font = `400 17px ${FONT_FAMILY}`;
      pg.ctx.fillStyle = "#64748b";
      pg.ctx.fillText(
        `第 ${idx + 1} 页 / 共 ${totalPages} 页 · 研路 GradPath`,
        A4_PX_W / 2,
        A4_PX_H - 54,
      );
      pg.ctx.restore();
    });

    const jpegPages = await Promise.all(
      pages.map(async (pg) => ({
        bytes: await canvasToJpegBytes(pg.canvas),
        width: pg.canvas.width,
        height: pg.canvas.height,
      })),
    );

    const pdfBytes = assembleJpegPagesToPdfBytes(jpegPages);
    const safeCopy = new Uint8Array(pdfBytes);
    const blob = new Blob([safeCopy], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);

    const safeName = (options.title || "模拟试卷")
      .replace(/[^\w\u4e00-\u9fa5-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const fileName = `${safeName || "gradpath-exam"}.pdf`;

    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);

    return {
      ok: true,
      pageCount: totalPages,
      fileName,
      message: `已导出 A4 PDF 试卷「${fileName}」（共 ${totalPages} 页）`,
    };
  } catch (err) {
    return {
      ok: false,
      pageCount: 0,
      fileName: "",
      message: `导出 PDF 失败：${err instanceof Error ? err.message : "请重试"}`,
    };
  }
}

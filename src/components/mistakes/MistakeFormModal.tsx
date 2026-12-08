import { compressImageToDataUrl } from "../../utils/imageCompression";
import {
  ImagePlus,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { generateId } from "../../db/storage";
import {
  calcNextReviewDate,
  getTodayStr,
} from "../../db/studySeed";
import { isTopModal, useModalEscape } from "../../hooks/useModalEscape";
import {
  MISTAKE_REASON_TAGS,
  SUBJECT_CATEGORIES,
  type MistakeItem,
  type MistakeReasonTag,
  type SubjectCategory,
} from "../../types/study";
import { MathEditor } from "../MathText";
import { MediaImage } from "../MediaImage";
import { retainImage } from "../../utils/mediaStore";
import { errorMessage } from "../../utils/errorMessage";
const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

interface MistakeFormModalProps {
  initial?: MistakeItem;
  defaultType: NonNullable<MistakeItem["cardType"]>;
  onClose: () => void;
  onSave: (item: MistakeItem) => boolean;
}

export function MistakeFormModal({ initial, defaultType, onClose, onSave }: MistakeFormModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const submitted = useRef(false);
  const today = getTodayStr();

  const [subjectCategory, setSubjectCategory] = useState<SubjectCategory>(
    initial?.subjectCategory ?? "数学",
  );
  const [chapter, setChapter] = useState(initial?.chapter ?? "");
  const [cardType, setCardType] = useState(initial ? initial.cardType ?? "mistake" : defaultType);
  const [clozeHint, setClozeHint] = useState(initial?.clozeHint ?? "");
  const isMemorize = cardType === "memorize";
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

  const imageRequest = useRef(0);
  const [loadingImage, setLoadingImage] = useState(false);
  useEffect(() => () => { imageRequest.current++; }, []);

  const handleImageBlob = async (blob: Blob) => {
    const request = ++imageRequest.current;
    setLoadingImage(true);
    try {
      if (!/^image\/(?:png|jpeg|jpg|webp|gif|bmp|heic|heif|avif)$/i.test(blob.type)) {
        throw new Error("请上传 PNG、JPEG、WebP 或可转换的位图图片");
      }
      if (blob.size > 20 * 1024 * 1024) throw new Error("图片超过 20 MiB");
      const dataUrl = await compressImageToDataUrl(blob, { maxWidth: 900, quality: 0.82, decodeError: "图片读取失败" });
      if (request !== imageRequest.current) return;
      const stored = await retainImage(dataUrl);
      if (request !== imageRequest.current) return;
      setImageDataUrl(stored);
      setErrorMsg(null);
    } catch (err) {
      if (request === imageRequest.current) setErrorMsg(errorMessage("图片处理失败", err));
    } finally {
      if (request === imageRequest.current) setLoadingImage(false);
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
    if (loadingImage || submitted.current || !isTopModal(layer)) return;
    if (!question.trim() || (isMemorize ? !analysis.trim() : !chapter.trim())) {
      setErrorMsg(isMemorize ? "请填写背诵卡正面和背面。" : "请填写所属章节和错题题干摘要。");
      return;
    }
    const changedType = !!initial && (initial.cardType ?? "mistake") !== cardType;
    submitted.current = true;
    submitted.current = onSave({
      ...initial,
      id: initial?.id ?? generateId("mis"),
      cardType,
      clozeHint: isMemorize ? clozeHint.trim() || undefined : undefined,
      sourceBankId: changedType ? undefined : initial?.sourceBankId,
      sourceQuestionId: changedType ? undefined : initial?.sourceQuestionId,
      sourceQuestionSnapshot: changedType ? undefined : initial?.sourceQuestionSnapshot,
      masteredAt: changedType ? undefined : initial?.masteredAt,
      lastProgressAt: changedType ? undefined : initial?.lastProgressAt,
      subjectCategory,
      chapter: chapter.trim() || "背诵",
      source: source.trim(),
      question: question.trim(),
      analysis: analysis.trim(),
      note: note.trim(),
      reasonTags: isMemorize ? [] : reasonTags.length > 0 ? reasonTags : ["概念不清"],
      imageDataUrl,
      mastery: initial?.mastery ?? "unmastered",
      reviewStage: initial?.reviewStage ?? 0,
      reviewCount: initial?.reviewCount ?? 0,
      nextReviewDate: nextReviewDate || today,
      createdAt: initial?.createdAt ?? today,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-labelledby="mistake-form-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onPaste={handlePaste}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 id="mistake-form-title" className="text-base font-bold text-slate-900">
            {initial ? "编辑卡片" : "录入卡片"}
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
          <label className="block text-xs font-semibold">卡片类型
            <select value={cardType} className={inputCls} onChange={(event) => setCardType(event.target.value as typeof cardType)}>
              <option value="mistake">错题卡</option><option value="memorize">背诵卡</option>
            </select>
          </label>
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
              <label className="text-xs font-semibold text-slate-700">章节知识点{isMemorize ? "" : " *"}</label>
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
            <label className="text-xs font-semibold text-slate-700">{isMemorize ? "正面 *" : "题目摘要 / 考点 *"}</label>
            <MathEditor
              aria-label={isMemorize ? "正面" : "题目摘要 / 考点"}
              rows={2}
              value={question}
              onValue={setQuestion}
              placeholder={isMemorize ? "要回忆的问题或知识点" : "简述题目条件与设问..."}
              className={inputCls}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              {isMemorize ? "背面 *" : "解题关键思路与正答步骤"}
            </label>
            <MathEditor
              aria-label={isMemorize ? "背面" : "解题关键思路与正答步骤"}
              rows={2}
              value={analysis}
              onValue={setAnalysis}
              placeholder={isMemorize ? "应记住的答案" : "记录突破口、公式推导或干扰项排雷方法..."}
              className={inputCls}
            />
          </div>

          {isMemorize ? <label className="block text-xs font-semibold">口诀提示
            <MathEditor aria-label="口诀提示" rows={2} value={clozeHint} onValue={setClozeHint} className={inputCls} />
          </label> : <div>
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
          </div>}

          {/* 错题截图上传/粘贴 */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                题目截图（可直接按 Ctrl+V / ⌘+V 粘贴或选择本地图片，自动压缩）
              </label>
              {imageDataUrl && (
                <button
                  type="button"
                  onClick={() => { imageRequest.current++; setLoadingImage(false); setImageDataUrl(undefined); }}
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
              {loadingImage && <span role="status" className="text-xs">正在处理图片…</span>}
              {imageDataUrl && (
                <MediaImage
                  source={imageDataUrl}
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
              disabled={loadingImage}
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

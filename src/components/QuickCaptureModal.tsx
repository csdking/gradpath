import { Clipboard, X } from "lucide-react";
import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import { useModalEscape, isTopModal } from "../hooks/useModalEscape";
import { SUBJECT_CATEGORIES, type MistakeItem, type SubjectCategory } from "../types/study";
import { errorMessage } from "../utils/errorMessage";
import { compressImageToDataUrl } from "../utils/imageCompression";
import { buildQuickCaptureCard, isQuickCaptureSaveShortcut, type QuickCaptureDraft } from "../utils/quickCapture";
import { MathText } from "./MathText";

interface Props {
  defaultSubject: SubjectCategory;
  isCurrent: () => boolean;
  onAddMistake: (card: MistakeItem) => Promise<void>;
  onClose: () => void;
}

const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";

export function QuickCaptureModal({ defaultSubject, isCurrent, onAddMistake, onClose }: Props) {
  const [draft, setDraft] = useState<QuickCaptureDraft>({
    cardType: "mistake", subjectCategory: defaultSubject, question: "", analysis: "",
  });
  const [picture, setPicture] = useState<string>();
  const [busy, setBusy] = useState<"image" | "save">();
  const [error, setError] = useState<string>();
  const pending = useRef<"image" | "save" | undefined>(undefined);
  const lifetime = useRef(0);
  const id = useRef<string | undefined>(undefined);
  const prompt = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const close = () => { if (pending.current !== "save") onClose(); };
  const layer = useModalEscape(close);
  const memorize = draft.cardType === "memorize";

  useEffect(() => {
    const previous = document.activeElement;
    prompt.current?.focus();
    return () => {
      lifetime.current++;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  const loadPicture = async (read: () => Promise<Blob>) => {
    if (pending.current) return;
    pending.current = "image";
    setBusy("image");
    setError(undefined);
    const request = lifetime.current;
    const active = () => request === lifetime.current && isCurrent();
    try {
      const blob = await read();
      if (!active()) return;
      if (!/^image\/(?:png|jpeg|jpg|webp|gif|bmp|heic|heif|avif)$/i.test(blob.type) || blob.size > 20 * 1024 * 1024) {
        throw new Error("请使用不超过 20 MiB 的位图");
      }
      const data = await compressImageToDataUrl(blob, { maxWidth: 900, quality: 0.82 });
      if (active()) setPicture(data);
    } catch (err) {
      if (active()) setError(errorMessage("无法读取截图，可尝试直接粘贴", err));
    } finally {
      if (active()) {
        pending.current = undefined;
        setBusy(undefined);
      }
    }
  };

  const handlePaste = (event: ClipboardEvent) => {
    const file = Array.from(event.clipboardData.files).find((entry) => entry.type.startsWith("image/"))
      ?? Array.from(event.clipboardData.items).find((entry) => entry.type.startsWith("image/"))?.getAsFile();
    if (!file) return;
    event.preventDefault();
    void loadPicture(async () => file);
  };

  const readClipboard = () => void loadPicture(async () => {
    if (!navigator.clipboard?.read) throw new Error("当前环境不支持主动读取");
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find((value) => value.startsWith("image/"));
      if (type) return item.getType(type);
    }
    throw new Error("剪贴板中没有图片");
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (pending.current || !isCurrent() || !isTopModal(layer)) return;
    const request = lifetime.current;
    const active = () => request === lifetime.current && isCurrent();
    pending.current = "save";
    setBusy("save");
    setError(undefined);
    try {
      id.current ??= generateId("mis");
      const card = buildQuickCaptureCard(draft, id.current, getTodayStr(), new Date().toISOString(), picture);
      if (!active()) return;
      await onAddMistake(card);
      if (active()) onClose();
    } catch (err) {
      if (active()) setError(errorMessage("快速记录保存失败", err));
    } finally {
      if (active()) {
        pending.current = undefined;
        setBusy(undefined);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" onClick={close}>
      <section ref={layer} role="dialog" aria-modal="true" aria-labelledby="quick-capture-title"
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()} onPaste={handlePaste}
        onKeyDown={(event) => {
          if (!isTopModal(layer) || !isQuickCaptureSaveShortcut(event.nativeEvent)) return;
          event.preventDefault();
          event.stopPropagation();
          form.current?.requestSubmit();
        }}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="quick-capture-title" className="font-bold text-slate-900">快速记录错题或背诵卡</h2>
          <button type="button" aria-label="关闭快记" disabled={busy === "save"} onClick={close}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><X size={17} /></button>
        </div>
        <form ref={form} onSubmit={(event) => void submit(event)} className="space-y-3">
          <fieldset disabled={busy === "save"} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-sm font-medium text-slate-700">卡片类型
                <select className={fieldClass} value={draft.cardType} onChange={(e) =>
                  setDraft((previous) => ({ ...previous, cardType: e.target.value === "memorize" ? "memorize" : "mistake" }))}>
                  <option value="mistake">错题卡</option><option value="memorize">背诵卡</option>
                </select>
              </label>
              <label className="space-y-1 text-sm font-medium text-slate-700">科目
                <select className={fieldClass} value={draft.subjectCategory} onChange={(e) =>
                  setDraft((previous) => ({ ...previous, subjectCategory: e.target.value as SubjectCategory }))}>
                  {SUBJECT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-sm font-medium text-slate-700">{memorize ? "正面" : "简短题干"}
              <textarea ref={prompt} required rows={2} maxLength={1200} value={draft.question} className={fieldClass}
                onChange={(e) => setDraft((previous) => ({ ...previous, question: e.target.value }))} />
            </label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">{memorize ? "背面" : "答案／解析"}
              <textarea required rows={3} maxLength={2800} value={draft.analysis} className={fieldClass}
                onChange={(e) => setDraft((previous) => ({ ...previous, analysis: e.target.value }))} />
            </label>
            {(draft.question.trim() || draft.analysis.trim()) &&
              <div aria-label="公式预览" className="space-y-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <div><MathText text={draft.question} /></div>
                <div><MathText text={draft.analysis} /></div>
              </div>}
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <button type="button" onClick={readClipboard} disabled={Boolean(busy)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50">
                <Clipboard size={15} />{busy === "image" ? "读取中…" : "读取剪贴板截图"}
              </button>
              <span>也可直接粘贴图片</span>
            </div>
            {picture && <div className="flex items-start gap-3">
              <img src={picture} alt="待保存截图" className="max-h-32 max-w-[80%] rounded-lg border border-slate-200 object-contain" />
              <button type="button" onClick={() => setPicture(undefined)} disabled={Boolean(busy)}
                className="rounded-md px-2 py-1 text-sm text-rose-700 hover:bg-rose-50">移除</button>
            </div>}
          </fieldset>
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-700">{error}</p>}
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
            <kbd className="text-xs text-slate-500">Ctrl / ⌘ + Enter</kbd>
            <button type="submit" disabled={Boolean(busy)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy === "save" ? "保存中…" : "保存到复习队列"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

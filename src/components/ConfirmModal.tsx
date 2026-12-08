import { AlertTriangle, X } from "lucide-react";
import { useRef } from "react";
import { useCaptureEscape } from "../hooks/useModalEscape";

interface ConfirmModalProps {
  title: string;
  description: string;
  confirmText?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  blocked?: boolean;
}

export function ConfirmModal({
  title,
  description,
  confirmText = "确认执行",
  danger = true,
  onCancel,
  onConfirm,
  blocked = false,
}: ConfirmModalProps) {
  const layer = useRef<HTMLDivElement>(null);
  const cancel = () => { if (!blocked) onCancel(); };
  useCaptureEscape(cancel, layer);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={cancel}
    >
      <div
        ref={layer}
        data-capture-escape
        role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-2">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                danger ? "bg-rose-50 text-rose-600" : "bg-indigo-50 text-indigo-600"
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3 id="confirmation-title" className="text-base font-bold text-slate-900">{title}</h3>
          </div>
          <button
            type="button"
            disabled={blocked}
            onClick={cancel}
            aria-label="关闭确认"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="px-6 py-2 text-sm leading-relaxed text-slate-600">{description}</p>

        <div className="mt-3 flex justify-end gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            autoFocus
            disabled={blocked}
            onClick={cancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            取消
          </button>
          <button
            type="button"
            disabled={blocked}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition ${
              danger ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

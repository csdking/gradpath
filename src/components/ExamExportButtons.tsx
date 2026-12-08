import { FileDown, FileText, Printer } from "lucide-react";
import { EXAM_EXPORT_LABELS, type ExamExportFormat } from "../utils/examPaperPdfExport";

const buttons = [
  { format: "print", icon: Printer },
  { format: "html", icon: FileText },
  { format: "canvas", icon: FileDown },
] as const;

export function ExamExportButtons({ busy, disabled, onExport }: {
  busy: boolean;
  disabled?: boolean;
  onExport: (format: ExamExportFormat) => void;
}) {
  return <div className="flex flex-wrap items-center gap-2" aria-busy={busy}>
    {buttons.map(({ format, icon: Icon }) => (
      <button key={format} type="button" disabled={busy || disabled} onClick={() => onExport(format)}
        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-50 ${format === "print"
          ? "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"}`}>
        <Icon className="h-3.5 w-3.5" /> {EXAM_EXPORT_LABELS[format]}
      </button>
    ))}
    {busy && <span role="status" className="text-xs text-slate-600">正在准备试卷…</span>}
  </div>;
}

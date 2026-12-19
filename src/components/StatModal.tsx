import { X } from "lucide-react";
import { useState } from "react";
import { admissionRatio } from "../utils/universityComparison";
import { generateId } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import type { AdmissionStat } from "../types/university";

interface StatModalProps {
  majorId: string;
  initial?: AdmissionStat;
  existingStats: AdmissionStat[];
  onClose: () => void;
  onSave: (stat: AdmissionStat) => void;
}

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

function toNullableInt(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const n = Number.parseInt(trimmed, 10);
  return Number.isNaN(n) ? null : n;
}

export function StatModal({ majorId, initial, existingStats, onClose, onSave }: StatModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(() => initial ? String(initial.year)
    : existingStats.some(s => s.year === currentYear) ? "" : String(currentYear));
  const duplicate = existingStats.some(s => s.id !== initial?.id && s.year === Number(year));
  const [applicants, setApplicants] = useState(
    initial?.applicants !== null && initial?.applicants !== undefined
      ? String(initial.applicants)
      : "",
  );
  const [admitted, setAdmitted] = useState(
    initial?.admitted !== null && initial?.admitted !== undefined ? String(initial.admitted) : "",
  );
  const [exemptAdmitted, setExemptAdmitted] = useState(
    initial?.exemptAdmitted !== null && initial?.exemptAdmitted !== undefined
      ? String(initial.exemptAdmitted)
      : "",
  );
  // 旧记录没有来源标识。与人数计算结果不同的比值按手填保留。
  const [manualRatio, setManualRatio] = useState(() =>
    initial && initial.applyAdmitRatio !== admissionRatio(initial.applicants, initial.admitted)
      ? initial.applyAdmitRatio : null);
  const autoRatio = admissionRatio(toNullableInt(applicants), toNullableInt(admitted));
  const [retestEnterCount, setRetestEnterCount] = useState(
    initial?.retestEnterCount !== null && initial?.retestEnterCount !== undefined
      ? String(initial.retestEnterCount)
      : "",
  );
  const [retestScore, setRetestScore] = useState(
    initial?.retestScore !== null && initial?.retestScore !== undefined
      ? String(initial.retestScore)
      : "",
  );
  const [minAdmitScore, setMinAdmitScore] = useState(
    initial?.minAdmitScore !== null && initial?.minAdmitScore !== undefined
      ? String(initial.minAdmitScore)
      : "",
  );
  const [avgAdmitScore, setAvgAdmitScore] = useState(
    initial?.avgAdmitScore !== null && initial?.avgAdmitScore !== undefined
      ? String(initial.avgAdmitScore)
      : "",
  );
  const [singleSubjectLine, setSingleSubjectLine] = useState(initial?.singleSubjectLine ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYear = Number.parseInt(year, 10);
    if (Number.isNaN(parsedYear) || duplicate) return;
    onSave({
      id: initial?.id ?? generateId("stat"),
      majorId,
      year: parsedYear,
      applicants: toNullableInt(applicants),
      admitted: toNullableInt(admitted),
      exemptAdmitted: toNullableInt(exemptAdmitted),
      applyAdmitRatio: manualRatio?.trim() || autoRatio,
      retestEnterCount: toNullableInt(retestEnterCount),
      retestScore: toNullableInt(retestScore),
      minAdmitScore: toNullableInt(minAdmitScore),
      avgAdmitScore: toNullableInt(avgAdmitScore),
      singleSubjectLine: singleSubjectLine.trim(),
      notes: notes.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-label="录取统计编辑"
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-lg font-bold text-slate-900">
            {initial ? `编辑 ${initial.year} 年招录与报录比` : "新增年份招录与报录比数据"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-medium text-slate-700">招生年份 *</label>
              <input
                type="number"
                required
                min={1900}
                max={9999}
                aria-invalid={duplicate}
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className={inputCls}
              />
              {duplicate && <p role="alert" className="mt-1 text-xs text-rose-600">该专业已有 {year} 年记录，请编辑原记录或更换年份。</p>}
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">
                报录比（填报考/录取可自动计算）
              </label>
              <input
                value={manualRatio ?? autoRatio}
                onChange={(e) => setManualRatio(e.target.value)}
                onBlur={() => { if (!manualRatio?.trim()) setManualRatio(null); }}
                placeholder="例如：8.6:1"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">报考人数</label>
              <input
                type="number"
                min={0}
                value={applicants}
                onChange={(e) => setApplicants(e.target.value)}
                placeholder="例如：1200"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">统考录取人数</label>
              <input
                type="number"
                min={0}
                value={admitted}
                onChange={(e) => setAdmitted(e.target.value)}
                placeholder="例如：120"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">推免人数</label>
              <input
                type="number"
                value={exemptAdmitted}
                onChange={(e) => setExemptAdmitted(e.target.value)}
                placeholder="例如：50"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">进复试人数</label>
              <input
                type="number"
                value={retestEnterCount}
                onChange={(e) => setRetestEnterCount(e.target.value)}
                placeholder="例如：156"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">复试总分线</label>
              <input
                type="number"
                value={retestScore}
                onChange={(e) => setRetestScore(e.target.value)}
                placeholder="例如：365"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">单科线说明</label>
              <input
                value={singleSubjectLine}
                onChange={(e) => setSingleSubjectLine(e.target.value)}
                placeholder="例如：政/英 55 · 数/专 85"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">拟录取最低分</label>
              <input
                type="number"
                value={minAdmitScore}
                onChange={(e) => setMinAdmitScore(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">拟录取平均分</label>
              <input
                type="number"
                value={avgAdmitScore}
                onChange={(e) => setAvgAdmitScore(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="col-span-2">
              <label className="text-xs font-medium text-slate-700">当年招录备注</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="例如：扩招/缩招情况、专业课难度波动等"
                className={inputCls}
              />
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit" disabled={duplicate}
              className="disabled:opacity-50 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              保存年份数据
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

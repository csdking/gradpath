import { examSubjectLabel } from "../utils/examScheme";
import { useEffect, useRef, useState } from "react";
import { Edit3, Plus, Trash2, TrendingUp, X } from "lucide-react";
import { getTodayStr } from "../db/studySeed";
import { useModalEscape } from "../hooks/useModalEscape";
import { SUBJECT_CATEGORIES, type SubjectCategory, type SubjectItem } from "../types/study";
import type { ExamScoreRecord } from "../utils/examScoreLedger";
import { getLedgerDefaults, LEDGER_ENTRY_LABELS, ledgerType, type LedgerDraft, type LedgerEntryType, type LedgerRequest } from "../utils/examLedgerEditing";
import { errorMessage } from "../utils/errorMessage";

interface ExamLedgerPanelProps {
  subjects: SubjectItem[];
  archivedSubjects?: SubjectItem[];
  activeSubject: SubjectItem | null;
  request?: LedgerRequest;
  onOpened?: () => void;
  records: ExamScoreRecord[];
  blocked: boolean;
  onSave: (draft: LedgerDraft, editingKey?: string) => Promise<void>;
  onDelete: (entry: ExamScoreRecord) => void;
}

export function ExamLedgerPanel({ subjects, archivedSubjects, activeSubject, request, onOpened, records, blocked, onSave, onDelete }: ExamLedgerPanelProps) {
  const [all, setAll] = useState(Boolean(request && !request.create));
  const [form, setForm] = useState<{ entry?: ExamScoreRecord; create?: LedgerEntryType } | null>(null);
  const section = useRef<HTMLElement>(null);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!request) return;
    if (request.create && subjects.length) {
      setForm({ create: request.create });
    } else {
      if (!all) {
        setAll(true);
        return;
      }
      const target = row.current ?? section.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: row.current ? "center" : "start" });
    }
    onOpened?.();
  }, [request, all, onOpened, subjects.length]);
  const showAll = all || !activeSubject;
  const visible = showAll ? records : records.filter(({ subjectId }) => subjectId === activeSubject.id);
  const archivedSubject = archivedSubjects?.find(({ id }) => id === form?.entry?.subjectId);

  return (
    <section ref={section} tabIndex={-1} className="mt-6 scroll-mt-4 outline-none rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold"><TrendingUp className="h-4 w-4 text-indigo-600" />套卷与模考台账</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!activeSubject} aria-pressed={!showAll} onClick={() => setAll(false)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold aria-pressed:bg-indigo-50 disabled:opacity-50">当前科目</button>
          <button type="button" aria-pressed={showAll} onClick={() => setAll(true)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold aria-pressed:bg-indigo-50">全科总览</button>
          <button type="button" disabled={blocked || !subjects.length} onClick={() => setForm({})}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
            <Plus className="h-3.5 w-3.5" />登记成绩
          </button>
        </div>
      </div>
      {!visible.length && (
        <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">
          {subjects.length ? "暂无套卷与模考记录" : "新增实际考试科目后，即可登记成绩。"}
        </p>
      )}
      {!!visible.length && (
        <ul className="mt-3 divide-y divide-slate-100">
          {visible.map((entry) => (
            <li key={entry.id} ref={request?.recordId === entry.id ? row : undefined} tabIndex={-1} className="command-record flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <span>{entry.title}</span>
                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-xs text-indigo-700">{LEDGER_ENTRY_LABELS[ledgerType(entry)]}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {entry.subjectName}{!entry.subjectId && "（未匹配科目）"} · {entry.date} · {entry.durationMin} 分钟
                </p>
                {entry.note && <p className="mt-1 break-words text-xs text-slate-600">{entry.note}</p>}
              </div>
              <span className="text-sm font-bold">{entry.score} / {entry.fullScore}</span>
              <button type="button" disabled={blocked} aria-label={`编辑 ${entry.title}`} onClick={() => setForm({ entry })}
                className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"><Edit3 className="h-4 w-4" /></button>
              <button type="button" disabled={blocked} aria-label={`删除 ${entry.title}`} onClick={() => onDelete(entry)}
                className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {form && (
        <ExamLedgerForm entry={form.entry} create={form.create} subjects={archivedSubject ? [...subjects, archivedSubject] : subjects}
          archivedSubjectId={archivedSubject?.id} defaultSubject={showAll && !form.create ? null : activeSubject}
          blocked={blocked} onClose={() => setForm(null)} onSave={onSave} />
      )}
    </section>
  );
}

const inputCls = "mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm";

function ExamLedgerForm({ entry, create, subjects, archivedSubjectId, defaultSubject, blocked, onClose, onSave }: {
  entry?: ExamScoreRecord;
  create?: LedgerEntryType;
  subjects: SubjectItem[];
  archivedSubjectId?: string;
  defaultSubject: SubjectItem | null;
  blocked: boolean;
  onClose: () => void;
  onSave: ExamLedgerPanelProps["onSave"];
}) {
  const initialSubject = entry ? subjects.find(({ id }) => id === entry.subjectId) : defaultSubject ?? subjects[0];
  const initialType = entry ? ledgerType(entry) : create ?? "mock";
  const initialDefaults = initialSubject ? getLedgerDefaults(initialSubject, initialType) : undefined;
  const [type, setType] = useState<LedgerEntryType>(initialType);
  const [subjectId, setSubjectId] = useState(initialSubject?.id ?? "");
  const [category, setCategory] = useState<SubjectCategory>(entry?.subjectCategory ?? initialSubject?.category ?? "专业课");
  const [title, setTitle] = useState(entry?.title ?? initialDefaults?.title ?? "");
  const [date, setDate] = useState(entry?.date.slice(0, 10) ?? getTodayStr());
  const [score, setScore] = useState(entry?.score.toString() ?? "");
  const [fullScore, setFullScore] = useState(String(entry?.fullScore ?? initialDefaults?.fullScore ?? ""));
  const [durationMin, setDurationMin] = useState(String(entry?.durationMin ?? ""));
  const [note, setNote] = useState(entry?.note ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const closeIfIdle = () => { if (!savingRef.current && !blocked) onClose(); };
  const layer = useModalEscape(closeIfIdle);

  const updateDefaults = (nextSubjectId: string, nextType: LedgerEntryType) => {
    const current = subjects.find(({ id }) => id === subjectId);
    const next = subjects.find(({ id }) => id === nextSubjectId);
    if (!next) return;
    const defaults = getLedgerDefaults(next, nextType);
    if (!entry && (!title.trim() || (current && title === getLedgerDefaults(current, type).title))) setTitle(defaults.title);
    if (nextSubjectId !== subjectId) {
      setCategory(next.category);
      setFullScore(String(defaults.fullScore));
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (blocked || savingRef.current) return;
    if (!title.trim() || (type === "mock" && !subjectId) || !score.trim()
      || !Number.isFinite(Number(fullScore)) || Number(fullScore) <= 0
      || !Number.isFinite(Number(score)) || Number(score) < 0 || Number(score) > Number(fullScore)
      || !Number.isFinite(Number(durationMin)) || Number(durationMin) < 0) {
      setError("请检查科目、试卷名称、分数、满分与用时。");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave({
        type, subjectId: subjectId || null, category, title: title.trim(), date,
        score: Number(score), fullScore: Number(fullScore), durationMin: Number(durationMin), note: note.trim(),
      }, entry?.id);
      onClose();
    } catch (cause) {
      setError(errorMessage("保存成绩失败", cause));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" onClick={closeIfIdle}>
      <section ref={layer} role="dialog" aria-modal="true" aria-labelledby="ledger-form-title" onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <header className="flex items-center justify-between">
          <h3 id="ledger-form-title" className="font-bold">{entry ? "编辑套卷成绩" : "登记套卷成绩"}</h3>
          <button type="button" aria-label="关闭" disabled={saving || blocked} onClick={closeIfIdle}><X className="h-5 w-5" /></button>
        </header>
        <form onSubmit={(event) => void submit(event)} className="mt-4">
          <fieldset disabled={saving || blocked} className="grid grid-cols-2 gap-3 text-xs font-semibold text-slate-700">
            <label>类型
              <select value={type} className={inputCls}
                onChange={(event) => {
                  const next = event.target.value as LedgerEntryType;
                  updateDefaults(subjectId, next);
                  setType(next);
                }}>
                {(Object.keys(LEDGER_ENTRY_LABELS) as LedgerEntryType[]).map((key) => <option key={key} value={key}>{LEDGER_ENTRY_LABELS[key]}</option>)}
              </select>
            </label>
            <label>科目
              <select value={subjectId} required={type === "mock"} className={inputCls}
                onChange={(event) => { updateDefaults(event.target.value, type); setSubjectId(event.target.value); }}>
                {((entry && !entry.subjectId) || !subjects.length) && <option value="">未匹配科目</option>}
                {subjects.map((subject) => <option key={subject.id} value={subject.id}>
                  {examSubjectLabel(subject)}{subject.id === archivedSubjectId && "（历史科目）"}
                </option>)}
              </select>
            </label>
            {!subjectId && (
              <label className="col-span-2">科目类别
                <select value={category} onChange={(event) => setCategory(event.target.value as SubjectCategory)} className={inputCls}>
                  {SUBJECT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
            )}
            <label className="col-span-2">试卷名称<input required value={title} onChange={(event) => setTitle(event.target.value)} className={inputCls} /></label>
            <label>考试日期<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} className={inputCls} /></label>
            <label>用时（分钟）<input type="number" step="any" min="0" value={durationMin} onChange={(event) => setDurationMin(event.target.value)} className={inputCls} /></label>
            <label>实得分数<input required type="number" step="any" min="0" value={score} onChange={(event) => setScore(event.target.value)} className={inputCls} /></label>
            <label>满分<input required type="number" step="any" min="0.01" value={fullScore} onChange={(event) => setFullScore(event.target.value)} className={inputCls} /></label>
            <label className="col-span-2">备注<textarea value={note} onChange={(event) => setNote(event.target.value)} className={inputCls} /></label>
            {error && <p role="alert" className="col-span-2 text-rose-600">{error}</p>}
            <div className="col-span-2 flex justify-end gap-2">
              <button type="button" onClick={closeIfIdle} className="rounded-lg border border-slate-200 px-3 py-2">取消</button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-2 text-white">{saving ? "保存中…" : "保存成绩"}</button>
            </div>
          </fieldset>
        </form>
      </section>
    </div>
  );
}

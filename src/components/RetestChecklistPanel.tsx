import { ArrowDown, ArrowUp, CalendarPlus, Pencil, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { generateId } from "../db/storage";
import { useCaptureEscape } from "../hooks/useModalEscape";
import type { RetestChecklistItem } from "../types/study";
import { moveRetestChecklistItem, restoreRetestChecklist } from "../utils/retestChecklist";
import { ConfirmModal } from "./ConfirmModal";

interface Props {
  items: RetestChecklistItem[];
  milestoneIds: ReadonlySet<string>;
  onUpdate: (update: (items: RetestChecklistItem[]) => RetestChecklistItem[]) => void;
  onSchedule: (ids: string[]) => void;
}

const buttonClass = "rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs hover:bg-slate-50 disabled:opacity-40";
const fieldClass = "mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm";
const categories: RetestChecklistItem["category"][] = ["资格证件", "联系导师", "面试与专业课", "调剂预案"];
const newItem = (): RetestChecklistItem => ({
  id: generateId("rc"), title: "", done: false, category: "资格证件", tip: "",
});

export function RetestChecklistPanel({ items, milestoneIds, onUpdate, onSchedule }: Props) {
  const [draft, setDraft] = useState<RetestChecklistItem | null>(null);
  const [deleting, setDeleting] = useState<RetestChecklistItem | null>(null);
  const editor = useRef<HTMLFormElement>(null);
  useCaptureEscape(() => setDraft(null), editor, Boolean(draft));
  const isScheduled = (item: RetestChecklistItem) => Boolean(item.linkedMilestoneId && milestoneIds.has(item.linkedMilestoneId));
  const pending = items.filter((item) => !item.done && !isScheduled(item));
  const done = items.filter((item) => item.done).length;

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft?.title.trim()) return;
    const updated = {
      title: draft.title.trim(), category: draft.category, dueDate: draft.dueDate || undefined,
      note: draft.note?.trim() || undefined, updatedAt: new Date().toISOString(),
    };
    onUpdate((current) => current.some(({ id }) => id === draft.id)
      ? current.map((item) => item.id === draft.id ? { ...item, ...updated } : item)
      : [...current, { ...draft, ...updated }]);
    setDraft(null);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">复试资料与实战准备清单（已完成 {done} / {items.length}）</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} onClick={() => setDraft(newItem())}>新增清单项</button>
          <button type="button" className={buttonClass} onClick={() => onUpdate(restoreRetestChecklist)}>恢复默认项</button>
          <button type="button" className={buttonClass} disabled={!pending.length}
            onClick={() => onSchedule(pending.map(({ id }) => id))}>将未完成项推入日程</button>
        </div>
      </div>
      <ol className="mt-3 space-y-2">
        {items.map((item, index) => (
          <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2.5">
            <label className="flex min-w-52 flex-1 items-start gap-2">
              <input type="checkbox" checked={item.done} className="mt-0.5"
                onChange={() => {
                  const updatedAt = new Date().toISOString();
                  onUpdate((current) => current.map((row) => row.id === item.id ? { ...row, done: !row.done, updatedAt } : row));
                }} />
              <span className="min-w-0 text-xs">
                <span className={item.done ? "line-through" : "font-semibold"}>{item.title}</span>
                <span className="mt-1 block text-slate-500">{[item.category, item.dueDate, item.tip, item.note].filter(Boolean).join(" · ")}</span>
              </span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={buttonClass} aria-label={`将 ${item.title} 上移`} disabled={index === 0}
                onClick={() => onUpdate((current) => moveRetestChecklistItem(current, item.id, -1))}><ArrowUp size={14} /></button>
              <button type="button" className={buttonClass} aria-label={`将 ${item.title} 下移`} disabled={index === items.length - 1}
                onClick={() => onUpdate((current) => moveRetestChecklistItem(current, item.id, 1))}><ArrowDown size={14} /></button>
              <button type="button" className={buttonClass} aria-label={`编辑 ${item.title}`} onClick={() => setDraft(item)}><Pencil size={14} /></button>
              <button type="button" className={buttonClass} aria-label={`删除 ${item.title}`} onClick={() => setDeleting(item)}><Trash2 size={14} /></button>
              <button type="button" className={buttonClass} disabled={isScheduled(item)}
                onClick={() => onSchedule([item.id])}><CalendarPlus className="mr-1 inline" size={13} />{isScheduled(item) ? "已排入" : "排入日程"}</button>
            </div>
          </li>
        ))}
      </ol>
      {draft && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4">
          <form ref={editor} data-capture-escape role="dialog" aria-modal="true" aria-label="编辑复试清单项"
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5" onSubmit={save}>
            <label className="block text-xs font-medium">标题
              <input autoFocus required value={draft.title} className={fieldClass}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </label>
            <label className="block text-xs font-medium">分类
              <select value={draft.category} className={fieldClass}
                onChange={(event) => setDraft({ ...draft, category: event.target.value as RetestChecklistItem["category"] })}>
                {categories.map((category) => <option key={category}>{category}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium">截止日期
              <input type="date" value={draft.dueDate ?? ""} className={fieldClass}
                onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })} />
            </label>
            <label className="block text-xs font-medium">备注
              <textarea value={draft.note ?? ""} className={fieldClass}
                onChange={(event) => setDraft({ ...draft, note: event.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonClass} onClick={() => setDraft(null)}>取消</button>
              <button type="submit" className={buttonClass} disabled={!draft.title.trim()}>保存</button>
            </div>
          </form>
        </div>
      )}
      {deleting && <ConfirmModal title="删除复试清单项" description={`移除「${deleting.title}」？`}
        confirmText="删除" onCancel={() => setDeleting(null)} onConfirm={() => {
          onUpdate((current) => current.filter(({ id }) => id !== deleting.id));
          setDeleting(null);
        }} />}
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { generateId, openExternalUrl } from "../db/storage";
import type { MentorContact, MentorStatus, RetestPrepState } from "../types/study";
import { errorMessage } from "../utils/errorMessage";
import { generateMentorContactDraft, isMentorContact, MENTOR_STATUS, safeMentorHomepage } from "../utils/retestTracking";

type Props = {
  contacts: MentorContact[];
  cohort: string;
  scores: { name: string; score: number | null }[];
  total: number | null;
  onUpdate: (update: (current: RetestPrepState) => RetestPrepState) => void;
};

const fields = [
  ["name", "导师姓名"], ["schoolName", "院校"], ["department", "院系"], ["researchArea", "研究方向"],
  ["email", "邮箱"], ["homepageUrl", "主页"], ["lastContactDate", "上次联系日期"], ["note", "备注"],
] as const;
const statuses = Object.keys(MENTOR_STATUS) as MentorStatus[];
const input = "mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm";
const button = "rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-indigo-700";

export function MentorCrmPanel({ contacts, cohort, scores, total, onUpdate }: Props) {
  const [editing, setEditing] = useState<{ original?: MentorContact; draft: MentorContact } | null>(null);
  const [deleting, setDeleting] = useState<MentorContact | null>(null);
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null);
  const [feedback, setFeedback] = useState("");
  const action = useRef(0);
  useEffect(() => () => { action.current++; }, []);
  const counts = new Map<MentorStatus, number>();
  for (const row of contacts) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);

  const save = () => {
    if (!editing) return;
    const record = { ...editing.draft, updatedAt: new Date().toISOString() };
    for (const [field] of fields) {
      const value = record[field]?.trim() ?? "";
      if (field === "name" || field === "schoolName") record[field] = value;
      else record[field] = value || undefined;
    }
    if (!isMentorContact(record)) { setFeedback("请核对姓名、院校、邮箱、日期及 HTTP(S) 主页。"); return; }
    const original = editing.original;
    if (original && !contacts.includes(original)) { setFeedback("这条联系人已更新，请重新打开编辑。"); return; }
    onUpdate((state) => {
      const items = state.mentorContacts ?? [];
      if (original && !items.includes(original)) return state;
      return { ...state, mentorContacts: original ? items.map((item) => item === original ? record : item) : [...items, record] };
    });
    setEditing(null);
    setFeedback("已更新联系人");
  };

  const copy = async (text: string) => {
    const request = ++action.current;
    try {
      await navigator.clipboard.writeText(text);
      if (action.current === request) setFeedback("已复制草稿");
    } catch (error) {
      if (action.current === request) setFeedback(errorMessage("复制失败，可在草稿框手动复制", error));
    }
  };

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-bold">导师联系跟进</h2>
      <button type="button" className={button} onClick={() => {
        setFeedback(""); setEditing({ draft: { id: generateId("mentor"), name: "", schoolName: "", status: "pending" } });
      }}>新增导师</button>
    </header>
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {statuses.map((status) => <span key={status}>{MENTOR_STATUS[status]} {counts.get(status) ?? 0}</span>)}
    </p>
    {editing && <form className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2"
      onSubmit={(event) => { event.preventDefault(); save(); }}>
      {fields.map(([key, label]) => <label key={key} className="text-xs font-medium">
        {label}<input className={input} value={editing.draft[key] ?? ""} maxLength={key === "note" ? 2000 : 500}
          type={key === "lastContactDate" ? "date" : key === "email" ? "email" : "text"}
          required={key === "name" || key === "schoolName"}
          onChange={(event) => {
            const value = event.target.value;
            setEditing((current) => current && ({ ...current, draft: { ...current.draft, [key]: value } }));
          }} />
      </label>)}
      <label className="text-xs font-medium">联系状态 <select className={input} value={editing.draft.status} onChange={(event) => {
        const status = event.target.value as MentorStatus;
        setEditing((current) => current && ({ ...current, draft: { ...current.draft, status } }));
      }}>{statuses.map((status) => <option key={status} value={status}>{MENTOR_STATUS[status]}</option>)}</select></label>
      <div className="flex items-end gap-2"><button className={button} type="submit">保存导师</button>
        <button type="button" className={button} onClick={() => setEditing(null)}>取消编辑</button></div>
    </form>}
    {contacts.length === 0 && !editing && <p className="text-sm text-slate-500">还没有导师联系人。</p>}
    {contacts.map((contact) => {
      const homepage = contact.homepageUrl && safeMentorHomepage(contact.homepageUrl);
      return <article key={contact.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
        <p className="break-words text-sm font-semibold">{contact.name} · {contact.schoolName}{contact.department ? ` · ${contact.department}` : ""}</p>
        <p className="break-words text-xs text-slate-600">{[MENTOR_STATUS[contact.status], contact.researchArea, contact.email, contact.lastContactDate].filter(Boolean).join(" · ")}</p>
        {contact.note && <p className="whitespace-pre-wrap break-words text-xs text-slate-600">{contact.note}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => { setFeedback(""); setEditing({ original: contact, draft: contact }); }}>编辑导师</button>
          <button type="button" className={button} onClick={() => setDeleting(contact)}>删除导师</button>
          {homepage && <button type="button" className={button} onClick={() => {
            const request = ++action.current;
            void openExternalUrl(homepage).catch((error) => {
              if (action.current === request) setFeedback(errorMessage("打开导师主页失败", error));
            });
          }}>导师主页</button>}
          <button type="button" className={button} onClick={() => {
            action.current++;
            setFeedback(""); setDraft({ id: contact.id, text: generateMentorContactDraft(contact, cohort, scores, total) });
          }}>生成套磁草稿</button>
        </div>
        {deleting === contact && <div className="flex flex-wrap items-center gap-2 text-xs" role="alert">
          确认删除该导师？
          <button type="button" className={button} onClick={() => {
            const updatedAt = new Date().toISOString();
            onUpdate((state) => (state.mentorContacts ?? []).includes(contact) ? {
              ...state, mentorContacts: state.mentorContacts?.filter((item) => item !== contact),
              mentorContactDeletions: { ...state.mentorContactDeletions, [contact.id]: updatedAt },
            } : state);
            action.current++;
            setDeleting(null);
            if (draft?.id === contact.id) setDraft(null);
            if (editing?.original === contact) setEditing(null);
          }}>确认删除</button>
          <button type="button" className={button} onClick={() => setDeleting(null)}>取消</button>
        </div>}
      </article>;
    })}
    {draft && <div>
      <label className="text-xs font-semibold">导师邮件草稿
        <textarea value={draft.text} className={input} rows={9} onChange={(event) => {
          const text = event.target.value;
          setDraft((current) => current && ({ ...current, text }));
        }} />
      </label>
      <button type="button" className={button} onClick={() => void copy(draft.text)}>复制套磁草稿</button>
    </div>}
    {feedback && <p role="status" className="text-sm text-slate-700">{feedback}</p>}
  </section>;
}

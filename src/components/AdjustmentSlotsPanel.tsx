import { useEffect, useState } from "react";
import { generateId } from "../db/storage";
import type { AdjustmentSlot, AdjustmentSlotStatus, RetestPrepState } from "../types/study";
import { DEFAULT_LOCK_HOURS, getAdjustmentSlotClock, isAdjustmentSlot, SLOT_INDICES, SLOT_STATUS } from "../utils/retestTracking";

const button = "rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700";
const input = "mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm";

function localDateTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function formatRemaining(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
    .map((part) => String(part).padStart(2, "0")).join(":");
}

export function AdjustmentSlotsPanel({ slots, onUpdate }: {
  slots: AdjustmentSlot[];
  onUpdate: (update: (current: RetestPrepState) => RetestPrepState) => void;
}) {
  const [now, setNow] = useState(Date.now);
  const [editing, setEditing] = useState<{
    original?: AdjustmentSlot;
    slot: AdjustmentSlot;
    appliedLocal: string;
  } | null>(null);
  const [clearing, setClearing] = useState<AdjustmentSlot | null>(null);
  const [feedback, setFeedback] = useState("");
  const ticking = slots.some((slot) => getAdjustmentSlotClock(slot, now).status === "locked");
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  const replace = (slot: AdjustmentSlot, original?: AdjustmentSlot) => {
    onUpdate((state) => {
      const rows = state.adjustmentSlots ?? [];
      if (rows.find((item) => item.slotIndex === slot.slotIndex) !== original) return state;
      return { ...state, adjustmentSlots: [...rows.filter((item) => item.slotIndex !== slot.slotIndex), slot]
        .sort((a, b) => a.slotIndex - b.slotIndex) };
    });
    setNow(Date.now());
  };

  const edit = (index: AdjustmentSlot["slotIndex"], existing?: AdjustmentSlot) => {
    const clean: AdjustmentSlot = {
      id: existing?.id ?? generateId("adjust"), slotIndex: index, schoolName: "", majorName: "",
      lockHours: DEFAULT_LOCK_HOURS, status: "unlocked",
    };
    setFeedback("");
    setEditing({ original: existing, slot: existing && existing.status !== "empty" ? existing : clean, appliedLocal: localDateTime(existing?.appliedAt) });
  };

  const save = () => {
    if (!editing) return;
    const { original, appliedLocal, slot } = editing;
    if (slots.find((item) => item.slotIndex === slot.slotIndex) !== original) {
      setFeedback("该志愿已更新，请重新打开编辑。");
      return;
    }
    const at = new Date(appliedLocal);
    if (appliedLocal && (!Number.isFinite(at.getTime()) || localDateTime(at.toISOString()) !== appliedLocal)) {
      setFeedback("请录入有效的本地填报时间。");
      return;
    }
    const appliedAt = appliedLocal ? (original?.appliedAt && appliedLocal === localDateTime(original.appliedAt) ? original.appliedAt : at.toISOString()) : undefined;
    const updatedAt = new Date().toISOString();
    const next: AdjustmentSlot = {
      ...slot, schoolName: slot.schoolName.trim(), majorName: slot.majorName.trim(),
      note: slot.note?.trim() || undefined, appliedAt, updatedAt,
      status: appliedAt && appliedAt !== original?.appliedAt ? "locked" : getAdjustmentSlotClock(slot, Date.now()).status,
    };
    if (!isAdjustmentSlot(next)) {
      setFeedback("请填写院校、专业，并将锁定时长设为 1–72 小时。");
      return;
    }
    replace(next, original);
    setEditing(null);
    setFeedback("已保存志愿");
  };

  const changeStatus = (original: AdjustmentSlot, status: AdjustmentSlotStatus) => {
    replace({ ...original, status, updatedAt: new Date().toISOString() }, original);
    setFeedback(`状态已更新为「${SLOT_STATUS[status]}」`);
  };

  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
    <header>
      <h2 className="text-sm font-bold">调剂三志愿跟进</h2>
      <p className="mt-1 text-xs text-slate-500">用于本机记录。填报时间和锁定时长请以研招网显示为准。</p>
    </header>
    <div className="grid gap-3 lg:grid-cols-3">
      {SLOT_INDICES.map((index) => {
        const slot = slots.find((item) => item.slotIndex === index);
        const clock = slot ? getAdjustmentSlotClock(slot, now) : null;
        return <article key={index} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <h3 className="text-sm font-semibold">第 {index} 志愿 · {clock ? SLOT_STATUS[clock.status] : "空槽"}</h3>
          {!slot || slot.status === "empty" ? <button type="button" className={button} onClick={() => edit(index, slot)}>手填第 {index} 志愿</button> : <>
            <p className="break-words text-sm">{slot.schoolName} · {slot.majorName}</p>
            {slot.appliedAt && <p className="text-xs text-slate-600">填报 {localDateTime(slot.appliedAt).replace("T", " ")} · 锁定 {slot.lockHours} 小时</p>}
            {clock?.status === "locked" && <p className="text-sm font-semibold tabular-nums text-amber-800">剩余 {formatRemaining(clock.remainingMs)}</p>}
            {slot.note && <p className="break-words text-xs">{slot.note}</p>}
            <div className="flex flex-wrap gap-1.5">
              {clock?.status !== "locked" && <button type="button" className={button} onClick={() => edit(index, slot)}>编辑志愿</button>}
              {clock?.status === "locked" && <button type="button" className={button} onClick={() => changeStatus(slot, "unlocked")}>记录已解锁</button>}
              {clock?.status !== "admitted" && clock?.status !== "rejected" && <>
                {slot.status !== "retest_notice" && <button type="button" className={button} onClick={() => changeStatus(slot, "retest_notice")}>已收到复试通知</button>}
                <button type="button" className={button} onClick={() => changeStatus(slot, "admitted")}>拟录取</button>
                <button type="button" className={button} onClick={() => changeStatus(slot, "rejected")}>放弃 / 未通过</button>
              </>}
              <button type="button" className={button} onClick={() => setClearing(slot)}>清空志愿</button>
            </div>
            {clearing === slot && <div role="alert" className="flex flex-wrap items-center gap-2 text-xs">
              确认清空第 {index} 志愿？
              <button type="button" className={button} onClick={() => {
                replace({ id: slot.id, slotIndex: index, schoolName: "", majorName: "", lockHours: DEFAULT_LOCK_HOURS,
                  status: "empty", updatedAt: new Date().toISOString() }, slot);
                setClearing(null);
                if (editing?.original === slot) setEditing(null);
              }}>确认清空</button><button type="button" className={button} onClick={() => setClearing(null)}>取消</button>
            </div>}
          </>}
        </article>;
      })}
    </div>
    {editing && <form onSubmit={(event) => { event.preventDefault(); save(); }} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
      <h3 className="text-sm font-semibold sm:col-span-2">编辑第 {editing.slot.slotIndex} 志愿</h3>
      {([["schoolName", "院校"], ["majorName", "专业"], ["note", "备注"]] as const).map(([field, label]) => <label key={field} className="text-xs">
        {label}<input className={input} value={editing.slot[field] ?? ""} required={field !== "note"} onChange={(event) => {
          const value = event.target.value;
          setEditing((current) => current && ({ ...current, slot: { ...current.slot, [field]: value } }));
        }} />
      </label>)}
      <label className="text-xs">实际填报时间<input className={input} type="datetime-local" value={editing.appliedLocal} onChange={(event) => {
        const appliedLocal = event.target.value;
        setEditing((current) => current && ({ ...current, appliedLocal }));
      }} /></label>
      <div>
        <label className="text-xs">锁定时长（小时）<input className={input} type="number" min={1} max={72} step={1} required
          value={Number.isNaN(editing.slot.lockHours) ? "" : editing.slot.lockHours} onChange={(event) => {
            const lockHours = event.target.valueAsNumber;
            setEditing((current) => current && ({ ...current, slot: { ...current.slot, lockHours } }));
          }} /></label>
        <div className="mt-1 flex gap-1">{[12, 24, 36].map((lockHours) => <button type="button" key={lockHours} className={button}
          onClick={() => setEditing((current) => current && ({ ...current, slot: { ...current.slot, lockHours } }))}>{lockHours}h</button>)}</div>
      </div>
      <div className="flex items-end gap-2"><button type="submit" className={button}>保存志愿</button>
        <button type="button" className={button} onClick={() => setEditing(null)}>取消编辑</button></div>
    </form>}
    {feedback && <p role="status" className="text-sm text-slate-700">{feedback}</p>}
  </section>;
}

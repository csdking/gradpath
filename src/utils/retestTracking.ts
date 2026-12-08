import type { AdjustmentSlot, AdjustmentSlotStatus, MentorContact, MentorStatus } from "../types/study";
import { isDay, isInstant } from "./recordDates";

export const MENTOR_STATUS: Record<MentorStatus, string> = {
  pending: "待联系", sent: "已联系", replied_positive: "积极回复", full: "名额已满", interview: "约好面谈", rejected: "已婉拒",
};
export const SLOT_STATUS: Record<AdjustmentSlotStatus, string> = {
  empty: "空槽", locked: "锁定中", unlocked: "已解锁", retest_notice: "复试通知", admitted: "拟录取", rejected: "已放弃 / 未通过",
};
export const SLOT_INDICES = [1, 2, 3] as const;
export const DEFAULT_LOCK_HOURS = 24;

export function safeMentorHomepage(value: string): string | undefined {
  try {
    if (!/^https?:\/\//i.test(value) || /[\s\u0000-\u001f]/.test(value)) return;
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password && (url.protocol === "https:" || url.protocol === "http:")) return url.href;
  } catch {
    return;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const nonempty = (value: unknown) => typeof value === "string" && !!value.trim();
const optionalString = (value: unknown) => value === undefined || typeof value === "string";
const has = (map: object, value: unknown) => typeof value === "string" && Object.prototype.hasOwnProperty.call(map, value);
const mentorFields = new Set("id name schoolName department researchArea email homepageUrl status lastContactDate note updatedAt".split(" "));
const slotFields = new Set("id slotIndex schoolName majorName appliedAt lockHours status note updatedAt".split(" "));

export function isMentorContact(value: unknown): value is MentorContact {
  if (!isObject(value) || Object.keys(value).some((field) => !mentorFields.has(field))) return false;
  const { id, name, schoolName, department, researchArea, email, homepageUrl, status, lastContactDate, note, updatedAt } = value;
  return nonempty(id) && nonempty(name) && nonempty(schoolName) && has(MENTOR_STATUS, status)
    && [department, researchArea, note].every(optionalString)
    && (email === undefined || (typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
    && (homepageUrl === undefined || (typeof homepageUrl === "string" && !!safeMentorHomepage(homepageUrl)))
    && (lastContactDate === undefined || isDay(lastContactDate)) && (updatedAt === undefined || isInstant(updatedAt));
}

export function isAdjustmentSlot(value: unknown): value is AdjustmentSlot {
  if (!isObject(value) || Object.keys(value).some((field) => !slotFields.has(field))) return false;
  const { id, slotIndex, schoolName, majorName, appliedAt, lockHours, status, note, updatedAt } = value;
  return nonempty(id) && SLOT_INDICES.some((index) => index === slotIndex) && has(SLOT_STATUS, status)
    && (status === "empty" ? schoolName === "" && majorName === "" && appliedAt === undefined : nonempty(schoolName) && nonempty(majorName))
    && (typeof lockHours === "number" && Number.isInteger(lockHours) && lockHours >= 1 && lockHours <= 72)
    && optionalString(note) && (appliedAt === undefined ? status !== "locked" : isInstant(appliedAt))
    && (updatedAt === undefined || isInstant(updatedAt));
}

function newestBy<K, T extends { updatedAt?: string }>(rows: T[], keyFor: (row: T) => K): T[] {
  const byKey = new Map<K, T>();
  for (const row of rows) {
    const key = keyFor(row);
    const previous = byKey.get(key);
    if (!previous || time(row.updatedAt) > time(previous.updatedAt)) byKey.set(key, row);
  }
  return [...byKey.values()];
}

const time = (value?: string) => isInstant(value) ? Date.parse(value) : -Infinity;

export function normalizeMentorContacts(value: unknown): MentorContact[] {
  return Array.isArray(value) ? newestBy(value.filter(isMentorContact), (row) => row.id) : [];
}

export function normalizeAdjustmentSlots(value: unknown): AdjustmentSlot[] {
  return Array.isArray(value) ? newestBy(value.filter(isAdjustmentSlot), (row) => row.slotIndex)
    .sort((a, b) => a.slotIndex - b.slotIndex) : [];
}

export function mergeMentorTracking(local: { mentorContacts?: MentorContact[]; mentorContactDeletions?: Record<string, string> },
  remote?: typeof local) {
  const deleted = new Map<string, string>();
  for (const [id, date] of [...Object.entries(local.mentorContactDeletions ?? {}), ...Object.entries(remote?.mentorContactDeletions ?? {})]) {
    if (isInstant(date) && time(date) > time(deleted.get(id))) deleted.set(id, date);
  }
  const mentorContacts = normalizeMentorContacts([...normalizeMentorContacts(local.mentorContacts), ...normalizeMentorContacts(remote?.mentorContacts)])
    .filter((row) => !deleted.has(row.id) || time(row.updatedAt) > time(deleted.get(row.id)));
  return { mentorContacts, mentorContactDeletions: Object.fromEntries(deleted) };
}

export function getAdjustmentSlotClock(slot: AdjustmentSlot, now: number) {
  const remainingMs = slot.status === "locked" && slot.appliedAt
    ? Math.max(0, Date.parse(slot.appliedAt) + slot.lockHours * 3_600_000 - now) : 0;
  const status = slot.status === "locked" && remainingMs === 0 ? "unlocked" : slot.status;
  return { status, remainingMs };
}

export function generateMentorContactDraft(contact: MentorContact, cohort: string,
  rows: { name: string; score: number | null }[], total: number | null) {
  const addressee = /(?:老师|教授)$/.test(contact.name) ? contact.name : contact.name + "老师";
  const scores = rows.flatMap(({ name, score }) => score === null ? [] : [`${name} ${score} 分`]);
  const scoreText = scores.length ? `我的初试成绩为${total === null ? "（已录入科目）" : `总分 ${total} 分，`}${scores.join("、")}。` : "";
  const area = contact.researchArea?.trim();
  return [
    `主题：${cohort ? cohort + " 考研" : "硕士研究生"}报考咨询｜[姓名]`,
    `尊敬的${addressee}：`, "",
    `您好！我是[姓名]，${cohort ? `参加了 ${cohort} 的硕士研究生招生考试` : "正在准备硕士研究生复试"}，希望在${contact.schoolName}${contact.department ?? ""}继续学习。${scoreText}`, "",
    area ? `我关注您在「${area}」方向的研究，希望进一步了解课题组近期的工作和对研究生的培养安排。`
      : "我希望进一步了解您的研究方向和课题组对研究生的培养安排。", "",
    "我的相关经历：[填写一项与导师研究有关的课程、项目或科研经历]。如您方便，想请教今年的招生计划，以及复试前适合重点准备的内容。", "",
    "感谢您拨冗阅读，祝工作顺利！", "[姓名]", "[联系方式]",
  ].join("\n");
}

import type { SubjectCategory, SubjectItem } from "../types/study";
import type { Major } from "../types/university";

export interface ExamSubject {
  id?: string;
  code: string;
  name: string;
  category: SubjectCategory;
  fullScore: number;
}

export function displayExamCode(code: string) {
  return /^(?:biz[12]|foreign)$/i.test(code) ? "" : code.trim();
}

export function examSubjectLabel(subject: Pick<ExamSubject, "code" | "name">) {
  const code = displayExamCode(subject.code);
  const name = subject.name.trim();
  return code && !name.startsWith(code) ? `${code} ${name}` : name;
}

// 多选一的科目保留首个代码，存储名称和既有成绩键保持不变。
export function examSubjectName(subject: Pick<ExamSubject, "code" | "name">) {
  return /[/／或]\s*[1-9]\d{2}(?!\d)/.test(subject.name) ? examSubjectLabel(subject) : subject.name;
}

export function examGoalScore(fullScore: number, baseScore: number, safetyMargin: number) {
  return Math.min(fullScore - 10, Math.round(baseScore + Math.max(0, safetyMargin)));
}

const comprehensiveCodes = /^(306|307|308|311|312|313|346|347|348|349|350|352|353)$/;
const isManagementExam = (code: string) => /^125[1-8]/.test(code);

// Older built-in and saved catalogs concatenate three-digit codes with Chinese names.
export function normalizeCatalogExamText(raw: string) {
  return raw.normalize("NFKC").replace(/^([1-9]\d{2}|[36789]xx)(?=\p{Script=Han})/iu, "$1 ");
}

export function splitExamSubject(raw: string, fallbackCode: string) {
  const text = raw.normalize("NFKC").trim();
  const match = text.match(/^([1-9]\d{2}|[36789]xx)(?:[\s.、:：-]+(.*)|$)/i);
  return match ? { code: match[1].toUpperCase(), name: match[2]?.trim() || match[1] }
    : { code: fallbackCode, name: text };
}

function isSkipped(raw: string) {
  return !raw || /^(?:[-—]|无(?:$|[（(])|不考|不设)|(?:包含|合并)于/.test(raw.trim());
}

export function inferMajorFullScore(raw: string): number {
  const code = splitExamSubject(normalizeCatalogExamText(raw), "").code;
  if (code === "199" || /满分\s*[:：]?\s*200/.test(raw)) return 200;
  if (comprehensiveCodes.test(code) || /满分\s*[:：]?\s*300|(?:^|[（(，,\s])300\s*分/.test(raw)) return 300;
  return 150;
}

function splitPapers(raw: string) {
  let depth = 0;
  let start = 0;
  const parts: string[] = [];
  const text = raw.normalize("NFKC");
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    if (text[i] === ")") depth = Math.max(0, depth - 1);
    if (!depth && /[+;；\n]/.test(text[i])) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

type MajorExam = Pick<Major, "code" | "examPolitics" | "examEnglish" | "examMath" | "examMajor">;

export function buildMajorExamScheme(major: MajorExam): ExamSubject[] {
  const code = major.code.trim().toUpperCase();
  const politics = major.examPolitics.trim();
  const english = major.examEnglish.trim();
  const first = major.examMath.trim();
  const second = major.examMajor.trim();
  const subject = (raw: string, fallback: string, category: SubjectCategory, fullScore: number) =>
    ({ ...splitExamSubject(normalizeCatalogExamText(raw), fallback), category, fullScore });
  const language = subject(isSkipped(english) ? "外国语" : english, "204", "英语", 100);
  const management = [politics, first, second].find((raw) => splitExamSubject(normalizeCatalogExamText(raw), "").code === "199");
  if (management || isManagementExam(code)) {
    return [language.code === "199" ? subject("204 英语（二）", "204", "英语", 100) : language,
      subject(management || "199 管理类综合能力", "199", "专业课", 200)];
  }

  const publicPapers = [
    subject(isSkipped(politics) ? "101 思想政治理论" : politics, "101", "政治", 100),
    { ...language, code: isSkipped(english) ? "201" : language.code },
  ];
  if (publicPapers[0].code === publicPapers[1].code) {
    publicPapers[1] = subject("外国语", "foreign", "英语", 100);
  }
  const knownCodes = new Set(publicPapers.map((paper) => paper.code));
  const knownBusinessKeys = new Set<string>();
  const firstPapers = /^12(?:04|05)/.test(code) && /不考数学/.test(first) ? [] : splitPapers(first);
  let business = [...firstPapers, ...splitPapers(second)].filter((raw) => {
    if (isSkipped(raw)) return false;
    const parsed = splitExamSubject(normalizeCatalogExamText(raw), "");
    const identity = /^\d{3}$/.test(parsed.code) ? parsed.code : `${parsed.code}:${normalizeExamName(parsed.name)}`;
    if (knownCodes.has(identity) || knownBusinessKeys.has(identity)) return false;
    knownBusinessKeys.add(identity);
    return true;
  });
  const single = business.length === 1 ? business[0] : "";
  const singleComprehensive = single && !isMathPaper(single) && (
    inferMajorFullScore(single) === 300
    || (/^(040[1-3]|045[24]|06|10|1451)/.test(code) && /综合|专业基础/.test(single))
  );
  if (singleComprehensive) {
    return [...publicPapers, subject(single, "biz1", "专业课", 300)];
  }

  // Some broad catalog records describe just one paper for a four-paper major.
  if (business.length < 2) {
    if (business.length === 0 || isMathPaper(business[0])) {
      business = [business[0] || "业务课一（以招生目录为准）", "业务课二（以招生目录为准）"];
    } else {
      business = business[0] === first
        ? [business[0], "业务课二（以招生目录为准）"]
        : ["业务课一（以招生目录为准）", business[0]];
    }
  }

  return [...publicPapers, ...business.slice(0, 2).map((raw, i) =>
    subject(raw, `biz${i + 1}`, isMathPaper(raw) ? "数学" : "专业课", 150))];
}

function isMathPaper(raw: string) {
  return /^(?:30[1-3]|314)(?!\d)|^(?:数学[一二三（(]|数[一二三](?:$|\s))/.test(raw);
}

export const normalizeExamName = (name: string) =>
  name.normalize("NFKC").toLowerCase().replace(/\s/g, "");

export function sameExamSubject(a: ExamSubject, b: ExamSubject): boolean {
  if (a.id && a.id === b.id) return true;
  const codeA = a.code.trim().toUpperCase();
  const codeB = b.code.trim().toUpperCase();
  if (/^[1-4]\d{2}$/.test(codeA) && /^[1-4]\d{2}$/.test(codeB)) return codeA === codeB;
  if (/^\d{3}$/.test(codeA) && /^\d{3}$/.test(codeB) && codeA !== codeB) return false;
  const name = normalizeExamName(a.name);
  return name.length > 1 && name === normalizeExamName(b.name) && a.fullScore === b.fullScore;
}

export function examSubjectKey(subject: ExamSubject): string {
  const code = subject.code.trim().toUpperCase();
  return /^[1-4]\d{2}$/.test(code) ? code : `${code}:${normalizeExamName(subject.name)}`;
}

function isStandardExamScheme(subjects: ExamSubject[]) {
  const values = subjects.map((s) => s.fullScore).sort((a, b) => a - b).join(",");
  return ["100,200", "100,100,300", "100,100,150,150"].includes(values);
}

export function resolveRetestExamScheme(subjects: SubjectItem[], major?: MajorExam): ExamSubject[] {
  if (!major) return isStandardExamScheme(subjects) && new Set(subjects.map(examSubjectKey)).size === subjects.length ? subjects : legacyExamScheme;
  const planned = buildMajorExamScheme(major);
  if (isStandardExamScheme(subjects) && subjects.length === planned.length
    && planned.every((paper) => subjects.some((item) => sameExamSubject(paper, item) && paper.fullScore === item.fullScore))) {
    return planned.map((paper) => ({ ...paper, id: subjects.find((item) => sameExamSubject(paper, item))?.id }));
  }
  return planned;
}

export const legacyExamScheme: ExamSubject[] = [
  { code: "101", name: "政治", category: "政治", fullScore: 100 },
  { code: "foreign", name: "外国语", category: "英语", fullScore: 100 },
  { code: "biz1", name: "业务课一", category: "数学", fullScore: 150 },
  { code: "biz2", name: "业务课二", category: "专业课", fullScore: 150 },
];

export function matchExamSubjectFromTitle(
  subjects: SubjectItem[],
  category: SubjectCategory | "通用",
  title: string,
  legacyFullScore?: number,
) {
  const code: string[] = title.normalize("NFKC").match(/(?<![\da-z])\d{3}(?![\da-z])/gi) ?? [];
  const normalized = normalizeExamName(title);
  const byName = subjects.filter((paper) =>
    normalizeExamName(paper.name).length > 1 && normalized.includes(normalizeExamName(paper.name)));
  if (byName.length === 1) return byName[0];
  const byCode = subjects.filter((paper) => /^\d{3}$/.test(paper.code) && code.includes(paper.code));
  if (byCode.length || byName.length) return byCode.length === 1 ? byCode[0] : undefined;
  if (category === "通用") return undefined;
  const candidates = subjects.filter((paper) => paper.category === category);
  if (candidates.length !== 1) return undefined;
  const candidate = candidates[0];
  return legacyFullScore === undefined || candidate.fullScore <= 150 || legacyFullScore === candidate.fullScore
    ? candidate : undefined;
}

export const EXAM_FULL_SCORE_OPTIONS = [100, 150, 200, 300];

export function resolveBankExam(
  subjects: SubjectItem[],
  category: SubjectCategory | "通用",
  title: string,
  settings?: { examSubjectId?: string; examFullScore?: number },
) {
  const subject = subjects.find((item) => item.id === settings?.examSubjectId)
    ?? matchExamSubjectFromTitle(subjects, category, title);
  const inferredFullScore = inferMajorFullScore(title);
  const fullScore = settings?.examFullScore && Number.isFinite(settings.examFullScore) && settings.examFullScore > 0
    ? settings.examFullScore : subject?.fullScore
      ?? (category === "政治" || category === "英语" ? 100 : inferredFullScore);
  return { subject, fullScore };
}

import type { MistakeItem, SubjectCategory } from "../types/study";

export const MEMORIZE_INPUT_LIMIT = 40_000;
export const MEMORIZE_CARD_LIMIT = 100;
export const MEMORIZE_FIELD_LIMIT = 2_000;

export interface MemorizeCandidate {
  front: string;
  back: string;
  hint: string;
}

function readSeparated(row: string, separator = ","): string[] | "incomplete" | null {
  const fields: string[] = [];
  let value = "";
  let state: "plain" | "quoted" | "closed" = "plain";
  for (let index = 0; index < row.length; index++) {
    const char = row[index];
    if (state === "quoted") {
      if (char !== '"') value += char;
      else if (row[index + 1] === '"') { value += '"'; index++; }
      else state = "closed";
    } else if (char === separator) {
      fields.push(value.trim());
      value = "";
      state = "plain";
    } else if (state === "closed") {
      if (!/\s/.test(char)) return null;
    } else if (char === '"' && !value.trim()) {
      value = "";
      state = "quoted";
    } else {
      value += char;
    }
  }
  return state === "quoted" ? "incomplete" : [...fields, value.trim()];
}

const cardKey = (front: string, back: string) =>
  JSON.stringify([front, back].map((value) => value.trim().replace(/\s+/g, " ").toLowerCase()));

export function validateMemorizeCandidates(rows: readonly unknown[], existing: readonly MistakeItem[] = [], subject?: SubjectCategory) {
  const seen = new Set(existing.filter((card) => card.cardType === "memorize" && card.subjectCategory === subject)
    .map((card) => cardKey(card.question, card.analysis)));
  const cards: MemorizeCandidate[] = [];
  const accepted: number[] = [];
  let invalid = 0;
  let duplicates = 0;
  let limited = 0;
  rows.forEach((row, index) => {
    const candidate = row as Partial<Record<keyof MemorizeCandidate, unknown>> | null;
    if (!candidate || typeof candidate.front !== "string" || typeof candidate.back !== "string" ||
      (candidate.hint != null && typeof candidate.hint !== "string")) {
      invalid++;
      return;
    }
    const front = candidate.front.trim();
    const back = candidate.back.trim();
    const hint = candidate.hint?.trim() ?? "";
    if (!front || !back || [front, back, hint].some((field) => field.length > MEMORIZE_FIELD_LIMIT)) {
      invalid++;
      return;
    }
    const key = cardKey(front, back);
    if (seen.has(key)) { duplicates++; return; }
    if (cards.length >= MEMORIZE_CARD_LIMIT) { limited++; return; }
    seen.add(key);
    cards.push({ front, back, hint });
    accepted.push(index);
  });
  return { cards, accepted, invalid, duplicates, limited };
}

export function parseMemorizeCards(text: string) {
  if (text.length > MEMORIZE_INPUT_LIMIT) {
    return { ...validateMemorizeCandidates([]), overLimit: true };
  }
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n|\r/);
  const rows: unknown[] = [];
  let headerAllowed = true;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line) continue;
    const question = /^Q\s*[:：]\s*(.*)$/i.exec(line);
    if (question) {
      const match = /^A\s*[:：]\s*(.*)$/i.exec(lines[index + 1]?.trim() ?? "");
      if (match) index++;
      rows.push({ front: question[1], back: match?.[1] });
      headerAllowed = false;
      continue;
    }
    let fields: string[] | null;
    const tab = line.includes("\t") ? readSeparated(lines[index], "\t") : null;
    if (Array.isArray(tab) && tab.length >= 2) {
      fields = tab;
    } else if (line.startsWith('"') || !line.includes("::")) {
      let csv = readSeparated(line);
      let multiline = line;
      let end = index;
      while (csv === "incomplete" && end + 1 < lines.length && multiline.length <= MEMORIZE_FIELD_LIMIT * 3) {
        multiline += "\n" + lines[++end];
        csv = readSeparated(multiline);
      }
      fields = Array.isArray(csv) ? csv : null;
      if (fields && fields.length >= 2) index = end;
    } else {
      fields = lines[index].split("::");
    }
    if (headerAllowed && fields && /^(front|question|正面|问题)$/i.test(fields[0]?.trim()) &&
      /^(back|answer|背面|答案)$/i.test(fields[1]?.trim())) {
      headerAllowed = false;
      continue;
    }
    headerAllowed = false;
    rows.push(fields && fields.length >= 2 && fields.length <= 3
      ? { front: fields[0], back: fields[1], hint: fields[2] } : null);
  }
  return { ...validateMemorizeCandidates(rows), overLimit: false };
}

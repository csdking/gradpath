export type MathToken = { text: string } | { raw: string; formula: string; display: boolean };

const MAX_FORMULA_LENGTH = 1500;
const MAX_FORMULAS = 48;

function delimiterAt(text: string, start: number, includeTex = false):
  [index: number, width: number, closer?: ")" | "]"] | undefined {
  for (let index = start; index < text.length; index++) {
    if (text[index] === "\\") {
      if (includeTex && text[index + 1] === "(") return [index, 2, ")"];
      if (includeTex && text[index + 1] === "[") return [index, 2, "]"];
      index++;
      continue;
    }
    if (text[index] !== "$") continue;
    let end = index + 1;
    while (text[end] === "$") end++;
    return [index, end - index];
  }
}

function closingTexAt(text: string, start: number, closer: ")" | "]"): number {
  for (let index = start; index < text.length - 1; index++) {
    if (text[index] !== "\\") continue;
    if (text[index + 1] === closer) return index;
    index++;
  }
  return -1;
}

export function splitMathText(text: string): MathToken[] {
  const tokens: MathToken[] = [];
  const addText = (value: string) => {
    if (value) tokens.push({ text: value.replace(/\\([\\$])/g, (raw, next) => next === "$" ? next : raw) });
  };
  let cursor = 0;
  let search = 0;
  let count = 0;
  let open: ReturnType<typeof delimiterAt>;
  while (count < MAX_FORMULAS && (open = delimiterAt(text, search, true))) {
    const [start, width, closer] = open;
    search = start + width;
    if (width > 2 || (width === 1 && /\s/.test(text[search] ?? ""))) continue;
    const close = closer ? [closingTexAt(text, search, closer), width] : delimiterAt(text, search);
    if (!close || close[0] < 0 || close[1] !== width) continue;
    const end = close[0] + width;
    const formula = text.slice(search, close[0]);
    // A dollar followed by another price cannot close a formula. A number
    // followed by ordinary prose is a price unless the body is a number alone.
    const price = /^\d+(?:,\d{3})*(?:\.\d+)?/.exec(formula)?.[0];
    const afterPrice = price ? formula.slice(price.length) : "";
    if (width === 1 && (/\d/.test(text[end] ?? "") || /[\r\n]|\s$/.test(formula) ||
      /^(?:[，。；！？、：]|[,.]\s|\s+(?:[\p{Script=Han}￥¥]|[a-z]{2,}(?:\s|$)))/iu.test(afterPrice))) continue;
    search = end;
    if (!formula.trim() || formula.length > MAX_FORMULA_LENGTH) continue;
    let depth = 0;
    let maxDepth = 0;
    for (const char of formula.replace(/\\[{}]/g, "")) {
      if (char === "{") maxDepth = Math.max(maxDepth, ++depth);
      if (char === "}") depth--;
    }
    if (maxDepth > 24) continue;
    addText(text.slice(cursor, start));
    tokens.push({ raw: text.slice(start, end), formula, display: closer ? closer === "]" : width === 2 });
    cursor = end;
    count++;
  }
  addText(text.slice(cursor));
  return tokens;
}

export function escapeHtml(text: string): string {
  const chars: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return text.replace(/[&<>"']/g, (char) => chars[char]);
}

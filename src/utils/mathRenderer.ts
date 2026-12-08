import katex from "katex";
import "katex/dist/katex.min.css";
import type { MathToken } from "./mathText";

export function renderFormula(token: Exclude<MathToken, { text: string }>): string | null {
  try {
    const html = katex.renderToString(token.formula, {
      displayMode: token.display,
      throwOnError: false,
      trust: false,
      strict: "ignore",
      maxExpand: 120,
      maxSize: 12,
    });
    return html.startsWith('<span class="katex-error"') || html.includes('class="mord text" style="color:#cc0000;"')
      ? null : html;
  } catch {
    return null;
  }
}

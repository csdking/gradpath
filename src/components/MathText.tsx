import { Fragment, useEffect, useMemo, useRef, useState, type TextareaHTMLAttributes } from "react";
import { splitMathText } from "../utils/mathText";
import { loadMathRenderer } from "../utils/loadMathRenderer";

export function MathText({ text }: { text?: string }) {
  const tokens = useMemo(() => splitMathText(text ?? ""), [text]);
  const hasFormulas = tokens.some((token) => "formula" in token);
  const [renderer, setRenderer] = useState<Awaited<ReturnType<typeof loadMathRenderer>>>();
  useEffect(() => {
    if (!hasFormulas || renderer) return;
    let current = true;
    void loadMathRenderer().then((value) => { if (current) setRenderer(value); }, () => {});
    return () => { current = false; };
  }, [hasFormulas, renderer]);
  return useMemo(() => tokens.map((token, index) => {
    if ("text" in token) return <Fragment key={index}>{token.text}</Fragment>;
    const html = renderer?.renderFormula(token);
    return html ? <span key={index} dangerouslySetInnerHTML={{ __html: html }} /> : <Fragment key={index}>{token.raw}</Fragment>;
  }), [tokens, renderer]);
}

const templates = [
  ["分数", "\\frac{a}{b}"], ["积分", "\\int_{a}^{b} f(x)\\,dx"], ["极限", "\\lim_{x\\to0} f(x)"],
  ["求和", "\\sum_{i=1}^{n} a_i"], ["根号", "\\sqrt{x}"], ["上标", "x^{2}"], ["下标", "a_{i}"],
];

export function MathEditor({ value, onValue, ...props }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onValue: (value: string) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="space-y-2">
      <textarea {...props} ref={input} value={value} onChange={(event) => onValue(event.target.value)} />
      <div className="flex flex-wrap gap-1" aria-label="公式快捷输入">
        {templates.map(([label, formula]) => <button key={label} type="button"
          className="rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-100"
          onClick={() => {
            const field = input.current;
            if (!field) return;
            const { selectionStart, selectionEnd } = field;
            const inserted = `$${formula}$`;
            const next = `${value.slice(0, selectionStart)}${inserted}${value.slice(selectionEnd)}`;
            onValue(next);
            field.focus();
            requestAnimationFrame(() => {
              if (input.current === field && field.value === next) {
                field.setSelectionRange(selectionStart + inserted.length, selectionStart + inserted.length);
              }
            });
          }}>{label}</button>)}
      </div>
      {value && <div className="whitespace-pre-wrap break-words rounded border border-slate-200 p-2 text-sm" aria-label="公式预览"><MathText text={value} /></div>}
    </div>
  );
}

import { createElement, Fragment, type ReactNode } from "react";

import { MathText } from "./MathText";

function inline(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 1) {
      return <code key={index} className="rounded bg-slate-200 px-1">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={index}><MathText text={part.slice(2, -2)} /></strong>;
    }
    return <Fragment key={index}><MathText text={part} /></Fragment>;
  });
}

const listType = (line: string) => /^\s*[-*+]\s+/.test(line) ? "ul" : /^\s*\d+[.)]\s+/.test(line) ? "ol" : null;
const heading = /^(#{1,6})\s+(.+)$/;

export function CopilotMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const content: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const start = index;
    const line = lines[index++];
    if (!line.trim()) continue;
    if (line.startsWith("```")) {
      const code: string[] = [];
      while (index < lines.length && !lines[index].startsWith("```")) code.push(lines[index++]);
      if (index < lines.length) index++;
      content.push(<pre key={start} className="overflow-x-auto rounded bg-slate-200 p-2"><code>{code.join("\n")}</code></pre>);
      continue;
    }
    const title = heading.exec(line);
    if (title) {
      content.push(createElement(`h${title[1].length}`, { key: start, className: "font-bold" }, inline(title[2])));
      continue;
    }
    const list = listType(line);
    if (list) {
      const items = [line];
      while (index < lines.length && listType(lines[index]) === list) items.push(lines[index++]);
      const startAt = list === "ol" ? Number.parseInt(line.trimStart(), 10) : undefined;
      content.push(createElement(list, {
        key: start, start: startAt, className: list === "ol" ? "list-decimal pl-5" : "list-disc pl-5",
      }, items.map((item, offset) => <li key={offset}>{inline(item.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ""))}</li>)));
      continue;
    }
    const paragraph = [line];
    while (index < lines.length && lines[index].trim() && !heading.test(lines[index]) &&
      !listType(lines[index]) && !lines[index].startsWith("```")) paragraph.push(lines[index++]);
    content.push(<p key={start} className="whitespace-pre-line">{inline(paragraph.join("\n"))}</p>);
  }
  return <div className="space-y-2 break-words">{content}</div>;
}

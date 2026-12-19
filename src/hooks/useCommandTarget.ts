import { useLayoutEffect, useRef } from "react";

export type CommandDestination =
  | { tab: "subjects" | "materials" | "bank" | "mistakes"; id: string }
  | { tab: "materials"; openBooks: true; id?: never };

export type CommandTarget = CommandDestination & { done: () => void };

export function useCommandTarget<T extends HTMLElement>(target: CommandTarget | undefined, prepare: (id?: string) => void) {
  const row = useRef<T>(null);
  useLayoutEffect(() => {
    if (!target) return;
    prepare(target.id);
    // 等页面切换、筛选重置和命令面板的焦点恢复结束，再定位记录。
    const frame = requestAnimationFrame(() => {
      row.current?.focus({ preventScroll: true });
      row.current?.scrollIntoView({ block: "center" });
      target.done();
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return row;
}

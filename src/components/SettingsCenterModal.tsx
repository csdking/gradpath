import { lazy, Suspense, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { X } from "lucide-react";
import { useCaptureEscape } from "../hooks/useModalEscape";
import type { ThemeMode } from "../types/study";
import type { SettingsTab } from "../utils/settingsNavigation";
import { ErrorBoundary } from "./ErrorBoundary";

const Ai = lazy(() => import("./AiConfigModal").then((module) => ({ default: module.AiConfigModal })));
const Search = lazy(() => import("./SearchConfigModal").then((module) => ({ default: module.SearchConfigModal })));
const Sync = lazy(() => import("./BackupModal").then((module) => ({ default: module.BackupModal })));
const Update = lazy(() => import("./UpdateModal").then((module) => ({ default: module.UpdateModal })));
const Guide = lazy(() => import("./BeginnerGuideModal").then((module) => ({ default: module.BeginnerGuideModal })));

const tabs: { id: SettingsTab; label: string }[] = [
  { id: "ai", label: "AI 服务" },
  { id: "search", label: "搜索" },
  { id: "sync", label: "备份与同步" },
  { id: "appearance", label: "外观与更新" },
  { id: "guide", label: "新手指南" },
];

type PanelProps<T> = Omit<T, "embedded" | "onBusyChange" | "onClose">;

interface SettingsCenterProps {
  tab: SettingsTab;
  onSelect: (tab: SettingsTab) => void;
  onClose: () => void;
  blocked: boolean;
  confirmationOpen: boolean;
  recoveryOnly: boolean;
  themeMode: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  ai: PanelProps<ComponentProps<typeof Ai>>;
  search: PanelProps<ComponentProps<typeof Search>>;
  sync: PanelProps<ComponentProps<typeof Sync>>;
  appearance: PanelProps<ComponentProps<typeof Update>>;
  guide: PanelProps<ComponentProps<typeof Guide>>;
}

export function SettingsCenterModal(props: SettingsCenterProps) {
  const trigger = useRef<Element | null>(null);
  useLayoutEffect(() => {
    return () => {
      const origin = trigger.current;
      if (origin instanceof HTMLElement && origin.isConnected && origin !== document.body) origin.focus();
      else document.querySelector<HTMLElement>("[data-settings-trigger]")?.focus();
    };
  }, []);

  // Each tab owns its busy state, including any late cleanup from its panels.
  return <SettingsPage key={props.tab} {...props} trigger={trigger} />;
}

function SettingsPage({
  tab, onSelect, onClose, blocked, confirmationOpen, recoveryOnly, themeMode, onChangeTheme,
  ai, search, sync, appearance, guide, trigger,
}: SettingsCenterProps & { trigger: { current: Element | null } }) {
  const panel = useRef<HTMLElement>(null);
  const activeButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const locked = busy || blocked;
  const visibleTabs = recoveryOnly ? tabs.filter(({ id }) => id === "sync") : tabs;

  // The confirmation owns Escape for its entire lifetime, independent of listener order.
  useCaptureEscape(() => { if (!locked) onClose(); }, panel, !confirmationOpen);

  useLayoutEffect(() => {
    trigger.current ??= document.activeElement;
    if (!confirmationOpen) (activeButton.current ?? panel.current)?.focus();
  }, [confirmationOpen, trigger]);

  useLayoutEffect(() => {
    if (!confirmationOpen && !panel.current?.contains(document.activeElement)) {
      (locked ? panel.current : activeButton.current)?.focus();
    }
  }, [confirmationOpen, locked]);

  const panelProps = { embedded: true, onClose, onBusyChange: setBusy };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={(event) => { if (event.target === event.currentTarget && !locked) onClose(); }}>
      <section
        ref={panel}
        data-capture-escape
        inert={confirmationOpen}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary",
          )).filter((item) => item.getClientRects().length && item.tabIndex >= 0);
          const first = items[0];
          const last = items[items.length - 1];
          if (!first || !last) { event.preventDefault(); return; }
          if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <header className="border-b border-slate-200 px-5 pt-4">
          <div className="flex items-center justify-between">
            <h2 id="settings-title" className="text-lg font-bold">设置中心</h2>
            <button type="button" disabled={locked} onClick={onClose} aria-label="关闭设置中心"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40">
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav aria-label="设置分类" className="mt-2 flex flex-wrap gap-1">
            {visibleTabs.map(({ id, label }) => (
              <button key={id} type="button" disabled={locked} ref={tab === id ? activeButton : undefined}
                aria-current={tab === id ? "page" : undefined} onClick={() => onSelect(id)}
                className={`rounded-t-lg px-3 py-2 text-sm font-semibold ${tab === id ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}>
                {label}
              </button>
            ))}
          </nav>
        </header>
        <ErrorBoundary onReturnToOverview={onClose} onError={() => setBusy(false)}
          fallback={<p role="alert" className="p-6 text-sm text-rose-700">此设置页加载失败，请刷新后重试。</p>}>
          {tab === "appearance" && (
            <label className="flex items-center gap-3 border-b border-slate-100 px-6 py-3 text-sm font-semibold">
              界面主题
              <select value={themeMode} disabled={locked} onChange={(event) => onChangeTheme(event.target.value as ThemeMode)}
                className="rounded-lg border border-slate-200 px-2 py-1">
                <option value="light">浅色</option>
                <option value="dark">深色</option>
                <option value="system">跟随系统</option>
              </select>
            </label>
          )}
          <Suspense fallback={<p role="status" className="p-6 text-sm text-slate-500">正在加载设置…</p>}>
            {tab === "ai" && <Ai {...ai} {...panelProps} />}
            {tab === "search" && <Search {...search} {...panelProps} />}
            {tab === "sync" && <Sync {...sync} {...panelProps} />}
            {tab === "appearance" && <Update {...appearance} {...panelProps} />}
            {tab === "guide" && <Guide {...guide} embedded onClose={onClose} />}
          </Suspense>
        </ErrorBoundary>
      </section>
    </div>
  );
}

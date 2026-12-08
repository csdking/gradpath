import { AppWindow, Pause, Play, RotateCcw, Timer, Volume2, VolumeX } from "lucide-react";
import { formatClock, type PomodoroController } from "../hooks/usePomodoro";
import type { usePomodoroNoise } from "../hooks/usePomodoroNoise";

interface Props {
  pomodoro: PomodoroController;
  ambientNoise: ReturnType<typeof usePomodoroNoise>;
  onOpenSchedule: () => void;
  desktopOpen?: boolean;
  onToggleDesktop?: () => void;
}

export function MiniPomodoroBar({ pomodoro, ambientNoise, onOpenSchedule, desktopOpen, onToggleDesktop }: Props) {
  return (
    <section aria-label="迷你番茄钟"
      className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-indigo-200 bg-white px-3 py-1.5 text-xs shadow-sm sm:gap-3 sm:px-5">
      <Timer className="h-4 w-4 text-indigo-600" />
      <span className="min-w-0 max-w-48 flex-1 truncate text-slate-700" title={pomodoro.binding?.title}>
        {pomodoro.binding ? `${pomodoro.binding.title} · ` : ""}{pomodoro.currentPreset.key === "break5" ? "休息" : pomodoro.focusSubject}
      </span>
      <time dateTime={`PT${pomodoro.secondsLeft}S`} aria-label="剩余时间"
        className="font-mono text-sm font-bold tabular-nums">{formatClock(pomodoro.secondsLeft)}</time>
      <button type="button" aria-label={pomodoro.running ? "暂停专注" : "继续专注"} onClick={pomodoro.toggleRunning}
        className="rounded-lg p-2 text-indigo-700 hover:bg-indigo-50">
        {pomodoro.running ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button type="button" aria-label="重置番茄钟" onClick={pomodoro.reset} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
        <RotateCcw size={16} />
      </button>
      <button type="button" aria-label="白噪音" aria-pressed={ambientNoise.noiseState.playing}
        onClick={ambientNoise.handleToggleNoise} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
        {ambientNoise.noiseState.playing ? <Volume2 size={16} /> : <VolumeX size={16} />}
      </button>
      <button type="button" onClick={onOpenSchedule} className="rounded-lg px-2 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-50">
        返回日程
      </button>
      {onToggleDesktop && <button type="button" onClick={onToggleDesktop} aria-pressed={desktopOpen}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-50">
        <AppWindow size={15} />{desktopOpen ? "关闭悬浮窗" : "桌面悬浮"}
      </button>}
    </section>
  );
}

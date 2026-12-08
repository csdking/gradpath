import { Channel, invoke } from "@tauri-apps/api/core";
import type { PomodoroPresetKey } from "../hooks/usePomodoro";
import type { SubjectCategory } from "../types/study";

export interface MiniPomodoroSnapshot {
  title: string;
  seconds: number;
  mode: PomodoroPresetKey;
  subject: SubjectCategory;
  phase: "ready" | "running" | "paused";
  noise: boolean;
}

export type MiniPomodoroAction = "toggle" | "reset" | "focus_main" | "quick_capture" | "close";
interface WidgetEvent { generation: number; action: MiniPomodoroAction }
let generation = 0;

export function createDesktopPomodoro(onAction: (action: MiniPomodoroAction) => void) {
  const id = ++generation;
  let acknowledgeClose: () => void = () => {};
  const closed = new Promise<void>((resolve) => { acknowledgeClose = resolve; });
  const channel = new Channel<WidgetEvent>((event) => {
    if (event.generation !== id) return;
    if (event.action === "close") acknowledgeClose();
    onAction(event.action);
  });
  return {
    open: (snapshot: MiniPomodoroSnapshot) =>
      invoke<void>("open_mini_pomodoro", { generation: id, snapshot: normalizeSnapshot(snapshot), events: channel }),
    update: (snapshot: MiniPomodoroSnapshot) =>
      invoke<boolean>("update_mini_pomodoro", { generation: id, snapshot: normalizeSnapshot(snapshot) }),
    close: async () => {
      if (!await invoke<boolean>("close_mini_pomodoro", { generation: id })) return;
      // Some runtimes return from IPC before the native Destroyed event.
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([closed, new Promise<void>((resolve) => { timer = setTimeout(resolve, 750); })]);
      } finally {
        clearTimeout(timer);
      }
    },
    detach: () => { channel.onmessage = () => {}; },
  };
}

function normalizeSnapshot(snapshot: MiniPomodoroSnapshot): MiniPomodoroSnapshot {
  const title = Array.from(snapshot.title.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim()).slice(0, 120).join("");
  return { ...snapshot, title };
}

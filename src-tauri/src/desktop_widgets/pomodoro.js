const task = document.getElementById("task");
const status = document.getElementById("status");
const clock = document.getElementById("clock");
const ids = ["toggle", "reset", "focus_main", "quick_capture", "close"];
const buttons = ids.map((id) => document.getElementById(id));
const phaseLabels = { ready: "就绪", running: "运行中", paused: "已暂停" };

globalThis.renderPomodoro = (encoded) => {
  const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))));
  task.textContent = data.title || (data.mode === "break5" ? "休息" : data.subject);
  task.title = task.textContent;
  const seconds = String(data.seconds % 60).padStart(2, "0");
  clock.textContent = `${String(Math.floor(data.seconds / 60)).padStart(2, "0")}:${seconds}`;
  const nextStatus = phaseLabels[data.phase] + (data.noise ? " · 白噪音" : "");
  if (status.textContent !== nextStatus) status.textContent = nextStatus;
  buttons[0].textContent = data.phase === "running" ? "暂停" : data.phase === "paused" ? "继续" : "开始";
  for (const button of buttons) button.disabled = false;
};

let sending = false;
for (const [index, button] of buttons.entries()) {
  button.addEventListener("click", async () => {
    if (sending) return;
    sending = true;
    const request = { generation: globalThis.pomodoroWidgetGeneration, action: ids[index] };
    try {
      await globalThis.__TAURI_INTERNALS__.invoke("mini_pomodoro_action", { request });
    } catch {
      status.textContent = "操作失败，请重试";
    } finally {
      sending = false;
    }
  });
}

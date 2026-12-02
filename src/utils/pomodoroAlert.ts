const ALERT_PREFS_KEY = "gradpath_pomodoro_alert_prefs_v1";

export interface PomodoroAlertPrefs {
  soundEnabled: boolean;
  desktopNotifyEnabled: boolean;
}

export function loadPomodoroAlertPrefs(): PomodoroAlertPrefs {
  try {
    const raw = localStorage.getItem(ALERT_PREFS_KEY);
    if (!raw) return { soundEnabled: true, desktopNotifyEnabled: true };
    const parsed = JSON.parse(raw) as Partial<PomodoroAlertPrefs>;
    return {
      soundEnabled: parsed.soundEnabled !== false,
      desktopNotifyEnabled: parsed.desktopNotifyEnabled !== false,
    };
  } catch {
    return { soundEnabled: true, desktopNotifyEnabled: true };
  }
}

export function savePomodoroAlertPrefs(prefs: PomodoroAlertPrefs): void {
  try {
    localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 忽略无痕模式或存储受限错误
  }
}

/** 使用纯 Web Audio API 合成柔和的风铃提示音（零外部音频依赖） */
export function playPomodoroChime(isBreak = false): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = isBreak ? [587.33, 659.25] : [523.25, 659.25, 783.99];
    const baseTime = ctx.currentTime + 0.02;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, baseTime + idx * 0.18);

      const start = baseTime + idx * 0.18;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.75);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // 忽略音频环境受限
  }
}

export async function requestNotificationPermissionIfNeeded(): Promise<void> {
  try {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }
  } catch {
    // 忽略非安全上下文通知权限错误
  }
}

export function sendPomodoroNotification(title: string, body: string): void {
  try {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {
    // 忽略系统通知受限
  }
}

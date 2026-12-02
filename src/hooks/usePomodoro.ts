import { useCallback, useEffect, useMemo, useState } from "react";
import type { SubjectCategory } from "../types/study";
import {
  loadPomodoroAlertPrefs,
  playPomodoroChime,
  requestNotificationPermissionIfNeeded,
  savePomodoroAlertPrefs,
  sendPomodoroNotification,
} from "../utils/pomodoroAlert";

export const POMODORO_PRESETS = [
  { key: "focus25", label: "25分钟 番茄", minutes: 25 },
  { key: "deep50", label: "50分钟 深度", minutes: 50 },
  { key: "break5", label: "5分钟 休息", minutes: 5 },
] as const;

export type PomodoroPresetKey = (typeof POMODORO_PRESETS)[number]["key"];

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export interface PomodoroController {
  presetKey: PomodoroPresetKey;
  currentPreset: (typeof POMODORO_PRESETS)[number];
  secondsLeft: number;
  running: boolean;
  focusSubject: SubjectCategory;
  isDirty: boolean;
  elapsedPct: number;
  soundEnabled: boolean;
  desktopNotifyEnabled: boolean;
  toggleSound: () => void;
  toggleDesktopNotify: () => void;
  testChime: () => void;
  toggleRunning: () => void;
  reset: () => void;
  selectPreset: (key: PomodoroPresetKey) => void;
  setFocusSubject: (subject: SubjectCategory) => void;
  startForSubject: (subject: SubjectCategory, suggestedMinutes?: number) => void;
  recordNow: () => void;
}

export function usePomodoro(onCompleteFocus: (minutes: number) => void): PomodoroController {
  const [presetKey, setPresetKey] = useState<PomodoroPresetKey>("focus25");
  const currentPreset = useMemo(
    () => POMODORO_PRESETS.find((p) => p.key === presetKey) ?? POMODORO_PRESETS[0],
    [presetKey],
  );
  const [secondsLeft, setSecondsLeft] = useState(currentPreset.minutes * 60);
  const [running, setRunning] = useState(false);
  const [focusSubject, setFocusSubject] = useState<SubjectCategory>("专业课");
  const [alertPrefs, setAlertPrefs] = useState(() => loadPomodoroAlertPrefs());

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          const isBreak = currentPreset.key === "break5";
          if (!isBreak) {
            onCompleteFocus(currentPreset.minutes);
          }
          if (alertPrefs.soundEnabled) {
            playPomodoroChime(isBreak);
          }
          if (alertPrefs.desktopNotifyEnabled) {
            sendPomodoroNotification(
              isBreak ? "休息结束" : `番茄专注完成（${currentPreset.minutes} 分钟）`,
              isBreak
                ? "休息时间到，准备进入下一轮高效复习！"
                : `已完成「${focusSubject}」${currentPreset.minutes} 分钟专注，记得适度休息。`,
            );
          }
          return currentPreset.minutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, currentPreset, onCompleteFocus, alertPrefs, focusSubject]);

  const toggleRunning = useCallback(() => {
    setRunning((r) => {
      const next = !r;
      if (next && alertPrefs.desktopNotifyEnabled) {
        void requestNotificationPermissionIfNeeded();
      }
      return next;
    });
  }, [alertPrefs.desktopNotifyEnabled]);

  const toggleSound = useCallback(() => {
    setAlertPrefs((prev) => {
      const next = { ...prev, soundEnabled: !prev.soundEnabled };
      savePomodoroAlertPrefs(next);
      if (next.soundEnabled) playPomodoroChime(false);
      return next;
    });
  }, []);

  const toggleDesktopNotify = useCallback(() => {
    setAlertPrefs((prev) => {
      const next = { ...prev, desktopNotifyEnabled: !prev.desktopNotifyEnabled };
      savePomodoroAlertPrefs(next);
      if (next.desktopNotifyEnabled) {
        void requestNotificationPermissionIfNeeded();
      }
      return next;
    });
  }, []);

  const testChime = useCallback(() => {
    playPomodoroChime(false);
  }, []);

  const reset = useCallback(() => {
    setRunning(false);
    setSecondsLeft(currentPreset.minutes * 60);
  }, [currentPreset]);

  const selectPreset = useCallback((key: PomodoroPresetKey) => {
    const target = POMODORO_PRESETS.find((p) => p.key === key) ?? POMODORO_PRESETS[0];
    setRunning(false);
    setPresetKey(key);
    setSecondsLeft(target.minutes * 60);
  }, []);

  const recordNow = useCallback(() => {
    if (currentPreset.key !== "break5") {
      onCompleteFocus(currentPreset.minutes);
    }
  }, [currentPreset, onCompleteFocus]);

  const startForSubject = useCallback((subject: SubjectCategory, suggestedMinutes = 25) => {
    const key: PomodoroPresetKey = suggestedMinutes >= 45 ? "deep50" : "focus25";
    const target = POMODORO_PRESETS.find((p) => p.key === key) ?? POMODORO_PRESETS[0];
    setFocusSubject(subject);
    setPresetKey(key);
    setSecondsLeft(target.minutes * 60);
    setRunning(true);
  }, []);

  const totalPresetSeconds = currentPreset.minutes * 60;
  const isDirty = running || secondsLeft < totalPresetSeconds;
  const elapsedPct = Math.round(((totalPresetSeconds - secondsLeft) / totalPresetSeconds) * 100);

  return {
    presetKey,
    currentPreset,
    secondsLeft,
    running,
    focusSubject,
    isDirty,
    elapsedPct,
    soundEnabled: alertPrefs.soundEnabled,
    desktopNotifyEnabled: alertPrefs.desktopNotifyEnabled,
    toggleSound,
    toggleDesktopNotify,
    testChime,
    toggleRunning,
    reset,
    selectPreset,
    setFocusSubject,
    startForSubject,
    recordNow,
  };
}

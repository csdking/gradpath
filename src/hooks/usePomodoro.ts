import { useCallback, useEffect, useRef, useState } from "react";
import { claimCompletedPomodoro, getPomodoroSecondsLeft, type FocusBlockBinding } from "../utils/focusSession";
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

type FixedPreset = (typeof POMODORO_PRESETS)[number];
type FocusPreset = FixedPreset | { key: "scheduled"; label: string; minutes: number };
export type PomodoroPresetKey = FocusPreset["key"];

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export interface PomodoroController {
  presetKey: PomodoroPresetKey;
  currentPreset: FocusPreset;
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
  selectPreset: (key: FixedPreset["key"]) => void;
  setFocusSubject: (subject: SubjectCategory) => void;
  binding: FocusBlockBinding | undefined;
  clearBinding: () => void;
  updateBinding: (binding: FocusBlockBinding) => void;
  startForSubject: (subject: SubjectCategory, suggestedMinutes?: number, binding?: FocusBlockBinding) => void;
  recordNow: () => void;
}

export function usePomodoro(
  onCompleteFocus: (minutes: number, subject: SubjectCategory, binding?: FocusBlockBinding) => void,
): PomodoroController {
  const [currentPreset, setCurrentPreset] = useState<FocusPreset>(POMODORO_PRESETS[0]);
  const presetKey = currentPreset.key;
  const [secondsLeft, setSecondsLeft] = useState(currentPreset.minutes * 60);
  const [session, setSession] = useState<{ endAt: number } | null>(null);
  const activeSession = useRef(session);
  const pausedRemainingMs = useRef<number | null>(null);
  const [paused, setPaused] = useState(false);
  const running = session !== null;
  const [focusSubject, setSubject] = useState<SubjectCategory>("专业课");
  const [binding, setBinding] = useState<FocusBlockBinding>();
  const bindingRef = useRef<FocusBlockBinding | undefined>(undefined);
  const updateBinding = useCallback((next?: FocusBlockBinding) => {
    bindingRef.current = next;
    setBinding(next);
  }, []);
  const clearBinding = useCallback(() => updateBinding(), [updateBinding]);
  const [alertPrefs, setAlertPrefs] = useState(loadPomodoroAlertPrefs);

  const stop = useCallback((remaining: number, pausedMs: number | null = null) => {
    activeSession.current = null;
    pausedRemainingMs.current = pausedMs;
    setSession(null);
    setPaused(pausedMs !== null);
    setSecondsLeft(remaining);
  }, []);

  const start = (remainingMs: number) => {
    const next = { endAt: Date.now() + remainingMs };
    activeSession.current = next;
    pausedRemainingMs.current = null;
    setSession(next);
    setPaused(false);
    setSecondsLeft(Math.ceil(remainingMs / 1000));
    if (alertPrefs.desktopNotifyEnabled) void requestNotificationPermissionIfNeeded();
  };

  const reset = useCallback(() => {
    const preset = currentPreset.key === "scheduled" ? POMODORO_PRESETS[0] : currentPreset;
    setCurrentPreset(preset);
    stop(preset.minutes * 60);
    clearBinding();
  }, [currentPreset, stop, clearBinding]);

  const complete = useCallback((ending: { endAt: number }, now: number) => {
    if (!claimCompletedPomodoro(activeSession, ending, now)) return;
    const completedBinding = bindingRef.current;
    reset();
    const isBreak = currentPreset.key === "break5";
    if (!isBreak) onCompleteFocus(currentPreset.minutes, focusSubject, completedBinding);
    if (alertPrefs.soundEnabled) playPomodoroChime(isBreak);
    if (alertPrefs.desktopNotifyEnabled) {
      sendPomodoroNotification(
        isBreak ? "休息结束" : `番茄专注完成（${currentPreset.minutes} 分钟）`,
        isBreak
          ? "休息时间到，准备进入下一轮高效复习！"
          : `已完成「${focusSubject}」${currentPreset.minutes} 分钟专注，记得适度休息。`,
      );
    }
  }, [alertPrefs, currentPreset, focusSubject, onCompleteFocus, reset]);

  useEffect(() => {
    if (!session) return;
    const tick = () => {
      if (activeSession.current !== session) return;
      const now = Date.now();
      const remaining = getPomodoroSecondsLeft(session.endAt, now);
      if (remaining === 0) complete(session, now);
      else setSecondsLeft(remaining);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, [session, complete]);

  const toggleRunning = () => {
    if (!activeSession.current) {
      start(pausedRemainingMs.current ?? secondsLeft * 1000);
      return;
    }
    const ending = activeSession.current;
    const now = Date.now();
    const remaining = getPomodoroSecondsLeft(ending.endAt, now);
    if (remaining === 0) complete(ending, now);
    else stop(remaining, ending.endAt - now);
  };

  const toggleSound = () => {
    const next = { ...alertPrefs, soundEnabled: !alertPrefs.soundEnabled };
    setAlertPrefs(next);
    savePomodoroAlertPrefs(next);
    if (next.soundEnabled) playPomodoroChime(false);
  };

  const toggleDesktopNotify = () => {
    const next = { ...alertPrefs, desktopNotifyEnabled: !alertPrefs.desktopNotifyEnabled };
    setAlertPrefs(next);
    savePomodoroAlertPrefs(next);
    if (next.desktopNotifyEnabled) void requestNotificationPermissionIfNeeded();
  };

  const testChime = () => playPomodoroChime(false);
  const selectPreset = (key: FixedPreset["key"]) => {
    const target = POMODORO_PRESETS.find((p) => p.key === key) ?? POMODORO_PRESETS[0];
    setCurrentPreset(target);
    stop(target.minutes * 60);
    clearBinding();
  };

  const recordNow = () => {
    if (currentPreset.key !== "break5") onCompleteFocus(currentPreset.minutes, focusSubject);
  };

  const setFocusSubject = (subject: SubjectCategory) => {
    setSubject(subject);
    clearBinding();
  };

  const startForSubject = (subject: SubjectCategory, suggestedMinutes = 25, nextBinding?: FocusBlockBinding) => {
    const minutes = Math.round(suggestedMinutes);
    const target: FocusPreset = nextBinding && minutes > 0 && minutes <= 1440
      ? { key: "scheduled", minutes, label: `${minutes}分钟 日程` }
      : POMODORO_PRESETS[0];
    setSubject(subject);
    updateBinding(nextBinding);
    setCurrentPreset(target);
    start(target.minutes * 60_000);
  };

  const totalPresetSeconds = currentPreset.minutes * 60;
  const isDirty = running || paused;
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
    binding,
    clearBinding,
    updateBinding,
    startForSubject,
    recordNow,
  };
}

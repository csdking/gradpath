import type { SchedulePreferences } from "../types/study";
import { timeToMinutes } from "./scheduleTimeline";

export const DEFAULT_SCHEDULE_PREFERENCES: SchedulePreferences = {
  wakeTime: "07:30", sleepTime: "22:30", lunchStart: "12:15", lunchEnd: "13:45",
};

export function isSchedulePreferences(value: unknown): value is SchedulePreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const fields = value as Partial<SchedulePreferences>;
  const times = [fields.wakeTime, fields.sleepTime, fields.lunchStart, fields.lunchEnd];
  if (!times.every((time): time is string => typeof time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) return false;
  const [wake, sleep, lunchStart, lunchEnd] = times.map(timeToMinutes);
  return sleep - wake > 60 && lunchEnd > lunchStart &&
    (fields.intensity === undefined || ["light", "balanced", "intensive"].includes(fields.intensity));
}

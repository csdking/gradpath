import type { QuestionBankOrigin, QuestionType, QuestionDifficulty } from "../../types/questionBank";

export function getRecommendedMockMinutes(qCount: number): number {
  if (qCount <= 10) return 15;
  if (qCount <= 25) return 45;
  if (qCount <= 45) return 90;
  return 120;
}



export const ORIGIN_META: Record<QuestionBankOrigin, { label: string; cls: string }> = {
  seed: { label: "内置示范", cls: "bg-indigo-50 text-indigo-700 border border-indigo-200" },
  material_generated: {
    label: "个人资料生成",
    cls: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  },
  imported: { label: "本地导入", cls: "bg-sky-50 text-sky-700 border border-sky-200" },
  remote: { label: "在线订阅", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
};

export const TYPE_LABEL: Record<QuestionType, string> = {
  single: "单选题",
  multiple: "多选题",
  short: "简答 / 回忆",
};

export const DIFFICULTY_LABEL: Record<QuestionDifficulty, string> = {
  easy: "基础",
  medium: "中等",
  hard: "拔高",
};

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

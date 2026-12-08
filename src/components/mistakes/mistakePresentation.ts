import type { MistakeMastery } from "../../types/study";

export const MASTERY_META: Record<MistakeMastery, { label: string; cls: string }> = {
  unmastered: { label: "待消化", cls: "bg-rose-50 text-rose-700 border border-rose-200" },
  reviewing: { label: "巩固中", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  mastered: { label: "已攻克", cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
};

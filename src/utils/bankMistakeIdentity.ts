import type { BankQuestion, QuestionBankPack } from "../types/questionBank";
import type { MistakeItem } from "../types/study";

export function formatBankMistakeQuestion(question: BankQuestion) {
  const prefix = question.imageDataUrl && question.preferImageDisplay ? "[见下方原题高清截图] " : "";
  return [prefix + question.stem.trim(), ...(question.options ?? [])].join("\n");
}

export function matchesBankMistake(
  mistake: MistakeItem,
  question: BankQuestion,
  bank: Pick<QuestionBankPack, "id" | "title">,
) {
  if (mistake.cardType === "memorize") return false;
  if (question.sourceMistakeId === mistake.id) return true;
  if (mistake.sourceQuestionId) {
    return mistake.sourceQuestionId === question.id && (!mistake.sourceBankId || mistake.sourceBankId === bank.id);
  }
  return mistake.question.trim() === formatBankMistakeQuestion(question).trim()
    && mistake.source === `${bank.title}（${question.sourceRef || "刷题练习"}）`;
}

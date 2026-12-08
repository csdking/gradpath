import type { BankQuestion, QuestionBankPack } from "../types/questionBank";
import type { MistakeItem, MistakeMastery, MistakeReasonTag, SubjectCategory } from "../types/study";

import { matchesBankMistake } from "./bankMistakeIdentity";

export { formatBankMistakeQuestion, matchesBankMistake } from "./bankMistakeIdentity";

export function findOriginalBankQuestion(mistake: MistakeItem, banks: QuestionBankPack[]) {
  if (mistake.cardType === "memorize") return undefined;
  const candidates = banks
    .filter((bank) => !mistake.sourceBankId || bank.id === mistake.sourceBankId)
    .flatMap((bank) => bank.questions
      .filter((question) => !question.sourceMistakeId && matchesBankMistake(mistake, question, bank))
      .map((question) => ({ bankId: bank.id, question })));
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function buildMistakeReviewQuestions(mistakes: MistakeItem[], banks: QuestionBankPack[]): BankQuestion[] {
  return mistakes.filter((mistake) => mistake.cardType !== "memorize").map((mistake) => {
    const original = (mistake.sourceQuestionId ? findOriginalBankQuestion(mistake, banks)?.question : undefined)
      ?? mistake.sourceQuestionSnapshot ?? findOriginalBankQuestion(mistake, banks)?.question;
    const base = { id: mistake.id, sourceMistakeId: mistake.id };
    if (original) {
      return {
        ...original,
        ...base,
        imageDataUrl: original.imageDataUrl || mistake.imageDataUrl,
        options: original.options?.slice(),
        tags: [...new Set([...(original.tags ?? []), ...mistake.reasonTags, ...(mistake.knowledgePoints ?? []), "错题重练"])],
      };
    }
    const analysis = mistake.analysis.trim();
    const note = mistake.note.trim();
    const match = analysis.match(/^【?(?:标准答案|参考答案|答案)】?[ \t]*[:：]?[ \t]*([^\n]+)(?:\n([\s\S]*))?$/);
    const questionLines = mistake.question.trim().split("\n");
    const options: string[] = [];
    while (questionLines.length > 1 && /^[A-Z][.．、)）]\s*\S/.test(questionLines[questionLines.length - 1].trim())) {
      options.unshift(questionLines.pop()!.trim());
    }
    const choiceAnswer = match?.[1].trim().toUpperCase().replace(/[\s,，、]/g, "") ?? "";
    const hasStructuredChoices = options.length >= 2
      && options.every((option, index) => option[0] === String.fromCharCode(65 + index))
      && /^[A-Z]+$/.test(choiceAnswer)
      && [...choiceAnswer].every((code) => options.some((option) => option[0] === code));
    return {
      ...base,
      type: hasStructuredChoices ? choiceAnswer.length > 1 ? "multiple" : "single" : "short",
      subjectCategory: mistake.subjectCategory,
      chapter: mistake.chapter || "高频错题",
      stem: hasStructuredChoices ? questionLines.join("\n") : mistake.question,
      options: hasStructuredChoices ? options : undefined,
      answer: hasStructuredChoices ? choiceAnswer : match?.[1].trim() || note || "见下方错因与解析复盘",
      analysis: [`错因归类：${mistake.reasonTags.join(" / ") || "待复盘"}`, match ? match[2]?.trim() : analysis,
        match && note && !match[2]?.includes(note) ? `笔记：${note}` : ""].filter(Boolean).join("\n"),
      difficulty: "medium",
      tags: [...new Set([...mistake.reasonTags, ...(mistake.knowledgePoints ?? []), "错题重练"])],
      sourceRef: mistake.source || "错题本",
      imageDataUrl: mistake.imageDataUrl,
    };
  });
}

interface MistakeReviewFilters {
  subject: SubjectCategory | "全部";
  reason: MistakeReasonTag | "全部";
  mastery: MistakeMastery | "全部";
  onlyDue: boolean;
  search: string;
}

export function mistakeReviewScope(filters: MistakeReviewFilters): string {
  return JSON.stringify([filters.subject, filters.reason, filters.mastery, filters.onlyDue, filters.search.trim().toLowerCase()]);
}

export function mistakeReviewBankDescription(questionCount: number) {
  return `从错题本精选 ${questionCount} 道错题生成`;
}

export function upsertMistakeReviewBank(
  banks: QuestionBankPack[],
  review: {
    id: string;
    scope: string;
    title: string;
    subjectCategory: QuestionBankPack["subjectCategory"];
    updatedAt: string;
    questions: BankQuestion[];
  },
) {
  const existing = banks.find((bank) => bank.mistakeReviewScope === review.scope);
  if (existing && existing.updatedAt > review.updatedAt) {
    return { updated: false, superseded: true, banks };
  }
  const id = existing?.id ?? review.id;
  const previousIds = new Map(existing?.questions
    .filter((question) => Boolean(question.sourceMistakeId))
    .map((question) => [question.sourceMistakeId, question.id]));
  const pack: QuestionBankPack = {
    id,
    title: review.title,
    subjectCategory: review.subjectCategory,
    origin: "imported",
    description: mistakeReviewBankDescription(review.questions.length),
    author: "错题本生成",
    tags: ["错题重练"],
    version: "1.0.0",
    mistakeReviewScope: review.scope,
    createdAt: existing?.createdAt ?? review.updatedAt,
    updatedAt: review.updatedAt,
    questions: review.questions.map((question) => ({
      ...question,
      id: previousIds.get(question.sourceMistakeId) ?? `${id}:${question.sourceMistakeId ?? question.id}`,
    })),
  };
  return {
    updated: Boolean(existing),
    superseded: false,
    banks: existing ? banks.map((bank) => bank.id === existing.id ? pack : bank) : [pack, ...banks],
  };
}

import type { BankQuestion, QuestionAttempt, QuestionBankPack, QuestionRoundRecord } from "../types/questionBank";
import type { MistakeItem, StudyState, SubjectItem } from "../types/study";
import { buildMistakeReviewQuestions, findOriginalBankQuestion } from "./mistakeReviewBank";
import { attemptKey, findAttempt, visibleQuestionRounds, wasAnsweredWrong } from "./questionAttempts";

type PracticeData = Pick<StudyState, "subjects" | "questionBanks" | "questionAttempts" | "mistakes">;
type TopicLight = "red" | "yellow" | "green" | "none";
type TopicQuestion = { bank: QuestionBankPack; question: BankQuestion; attempt?: QuestionAttempt; correct?: boolean };

function appendTopicRow<T>(index: Map<string, T[]>, key: string, row: T) {
  const previous = index.get(key);
  if (previous) previous.push(row);
  else index.set(key, [row]);
}

export function questionRoundSummary(attempt?: QuestionAttempt) {
  const rows = visibleQuestionRounds(attempt);
  // A parallel device can have the same round number. Display the latest known result for that slot.
  const rounds = [1, 2, 3].map((round) => rows.filter((row) => row.round === round).slice(-1)[0]);
  let sawWrong = false;
  let improved = false;
  let wrongStreak = 0;
  let consecutiveWrong = false;
  let lastRound = 0;
  for (const row of rows) {
    if (row.isCorrect) {
      improved ||= sawWrong;
      wrongStreak = 0;
    } else {
      sawWrong = true;
      wrongStreak = row.round === lastRound + 1 ? wrongStreak + 1 : 1;
      consecutiveWrong ||= wrongStreak >= 2;
    }
    lastRound = row.round;
  }
  return { rounds, improved, consecutiveWrong, hasData: rows.length > 0, total: attempt?.attemptCount ?? 0 };
}

function topicKey(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[\s：:·、，,。()（）_-]+/g, "");
}

function chapterKey(value: string) {
  const normalized = value.normalize("NFKC");
  const body = normalized.replace(/^\s*第\s*[零〇一二三四五六七八九十百两0-9]+\s*(?:章节(?=[\s\p{P}]|$)|[章节])[\s\p{P}]*/u, "");
  return topicKey(body) || topicKey(normalized);
}

function topicMatches(title: string, terms: string[]) {
  const target = chapterKey(title);
  if (!target) return false;
  return terms.some((term) => {
    const key = chapterKey(term);
    return key === target || (key && target.length > 1 && key.includes(target));
  });
}

function subjectTopics(subjects: SubjectItem[], category: string, terms: string[], explicitId?: string, context = "") {
  let candidates = subjects.filter((subject) => explicitId ? subject.id === explicitId : subject.category === category);
  if (!explicitId && candidates.length > 1) {
    const caption = topicKey(context);
    const identified = candidates.filter((subject) => (subject.name !== subject.category && topicKey(subject.name).length > 1 &&
      caption.includes(topicKey(subject.name))) || (/^\d{3}$/.test(subject.code) && new RegExp(`(?<![0-9])${subject.code}(?![0-9])`).test(context)));
    if (identified.length === 1) candidates = identified;
  }
  const matching = candidates.flatMap((subject) => {
    const topics = subject.topics.filter((topic) => topicMatches(topic.title, terms));
    return topics.length ? [{ subject, topics }] : [];
  });
  return matching.length === 1 ? matching[0].topics.map((topic) => JSON.stringify([matching[0].subject.id, topic.id])) : [];
}

export function buildTopicPractice(data: PracticeData) {
  const questions = new Map<string, TopicQuestion[]>();
  const mistakes = new Map<string, MistakeItem[]>();
  const bankById = new Map(data.questionBanks.map((bank) => [bank.id, bank]));
  const cardsById = new Map(data.mistakes.filter((card) => card.cardType !== "memorize").map((card) => [card.id, card]));
  const originByCard = new Map<string, ReturnType<typeof findOriginalBankQuestion>>();
  const sourceResults = new Map<string, QuestionRoundRecord>();
  const standaloneResults = new Map<string, Map<string, QuestionRoundRecord>>();
  const recordNewest = (records: Map<string, QuestionRoundRecord>, key: string, result: QuestionRoundRecord) => {
    const previous = records.get(key);
    if (!previous || Date.parse(result.answeredAt) > Date.parse(previous.answeredAt)) records.set(key, result);
  };
  const lastRound = (attempt?: QuestionAttempt) => visibleQuestionRounds(attempt).slice(-1)[0];
  for (const bank of data.questionBanks) {
    for (const question of bank.questions) {
      const card = question.sourceMistakeId && cardsById.get(question.sourceMistakeId);
      if (!card) continue;
      const result = lastRound(findAttempt(data.questionAttempts, bank.id, question.id).item);
      if (!result) continue;
      if (!originByCard.has(card.id)) originByCard.set(card.id, findOriginalBankQuestion(card, data.questionBanks));
      const origin = originByCard.get(card.id);
      if (origin) {
        recordNewest(sourceResults, attemptKey(origin.bankId, origin.question.id), result);
      } else {
        const topics = subjectTopics(data.subjects, card.subjectCategory, [card.chapter, ...(card.knowledgePoints ?? [])],
          bank.examSubjectId, card.source);
        for (const key of topics) {
          const byCard = standaloneResults.get(key) ?? new Map<string, QuestionRoundRecord>();
          recordNewest(byCard, card.id, result);
          standaloneResults.set(key, byCard);
        }
      }
    }
  }
  for (const bank of data.questionBanks) {
    if (bank.topicPracticeScope) continue;
    for (const question of bank.questions) {
      if (question.sourceMistakeId) continue;
      const topics = subjectTopics(data.subjects, question.subjectCategory, [question.chapter, ...question.tags],
        bank.examSubjectId, [bank.title, question.chapter, ...bank.tags].join(" "));
      if (!topics.length) continue;
      const attempt = findAttempt(data.questionAttempts, bank.id, question.id).item;
      const direct = lastRound(attempt);
      const derived = sourceResults.get(attemptKey(bank.id, question.id));
      const correct = derived && (!direct || Date.parse(derived.answeredAt) > Date.parse(direct.answeredAt))
        ? derived.isCorrect : direct?.isCorrect;
      for (const key of topics) appendTopicRow(questions, key, { bank, question, attempt, correct });
    }
  }
  for (const card of data.mistakes) {
    if (card.cardType === "memorize" || card.mastery === "mastered") continue;
    const bank = card.sourceBankId ? bankById.get(card.sourceBankId) : undefined;
    const terms = [card.chapter, ...(card.knowledgePoints ?? []), ...(card.sourceQuestionSnapshot?.tags ?? [])];
    const topics = subjectTopics(data.subjects, card.subjectCategory, terms, bank?.examSubjectId, card.source);
    for (const key of topics) appendTopicRow(mistakes, key, card);
  }
  return data.subjects.flatMap((subject) => subject.topics.map((topic) => {
    const key = JSON.stringify([subject.id, topic.id]);
    const pool = questions.get(key) ?? [];
    const cards = mistakes.get(key) ?? [];
    const practiced = pool.filter(({ correct }) => correct !== undefined);
    const standalone = [...(standaloneResults.get(key)?.values() ?? [])];
    const attemptCount = practiced.length + standalone.length;
    const correctCount = practiced.filter(({ correct }) => correct).length + standalone.filter(({ isCorrect }) => isCorrect).length;
    const accuracy = attemptCount ? correctCount / attemptCount : null;
    const light: TopicLight = cards.length >= 2 || (accuracy !== null && accuracy < .6) ? "red"
      : cards.length > 0 || (accuracy !== null && accuracy < .8) ? "yellow"
        : accuracy !== null ? "green" : "none";
    return { key, subject, topic, light, accuracy, practiced: attemptCount, unmastered: cards.length, pool, cards };
  }));
}

function questionContent(question: BankQuestion) {
  return JSON.stringify([topicKey(question.stem), (question.options ?? []).map(topicKey), topicKey(question.answer)]);
}

export function buildTopicPracticePack(data: PracticeData, subjectId: string, topicId: string, id: string, now: string) {
  const scope = JSON.stringify([subjectId, topicId]);
  const row = buildTopicPractice(data).find((item) => item.key === scope);
  if (!row || (row.light !== "red" && row.light !== "yellow")) return null;
  const existing = data.questionBanks.find((bank) => bank.topicPracticeScope === scope);
  const bankId = existing?.id ?? id;
  const result: BankQuestion[] = [];
  const used = new Set<string>();
  const origins = new Set<string>();
  const add = (question: BankQuestion, key: string) => {
    const fingerprint = questionContent(question);
    if (!question.stem.trim() || result.length >= 10 || used.has(fingerprint) || origins.has(key)) return;
    used.add(fingerprint);
    origins.add(key);
    result.push({ ...question, id: `${bankId}:${key}` });
  };
  const priority = (attempt?: QuestionAttempt) => wasAnsweredWrong(attempt) ? 0 : attempt?.attemptCount ? 2 : 1;
  for (const { bank, question, attempt } of row.pool.slice().sort((a, b) => priority(a.attempt) - priority(b.attempt))) {
    if (priority(attempt) === 2) continue;
    add({ ...question, practiceSource: { bankId: bank.id, questionId: question.id } }, attemptKey(bank.id, question.id));
  }
  for (const card of row.cards) {
    const [question] = buildMistakeReviewQuestions([card], data.questionBanks);
    if (!question) continue;
    const original = findOriginalBankQuestion(card, data.questionBanks);
    add(question, original ? attemptKey(original.bankId, original.question.id) : JSON.stringify(["mistake", card.id]));
  }
  if (!result.length) return null;
  return {
    id: bankId, topicPracticeScope: scope, examSubjectId: row.subject.id,
    title: `${row.subject.name} · ${row.topic.title} · 15 分钟定向补漏小卷`,
    subjectCategory: row.subject.category, description: `围绕「${row.topic.title}」练习 ${result.length} 题`,
    origin: "imported", author: "研路", version: "1.0.0", tags: ["定向补漏"],
    createdAt: existing?.createdAt ?? now, updatedAt: now, questions: result,
  } satisfies QuestionBankPack;
}

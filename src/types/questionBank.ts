import type { SubjectCategory } from "./study";

export type QuestionType = "single" | "multiple" | "short";

export type QuestionDifficulty = "easy" | "medium" | "hard";

export type QuestionBankOrigin =
  | "seed"
  | "material_generated"
  | "imported"
  | "remote";

export interface BankQuestion {
  id: string;
  type: QuestionType;
  subjectCategory: SubjectCategory;
  chapter: string;
  stem: string;
  options?: string[];
  answer: string;
  analysis: string;
  difficulty: QuestionDifficulty;
  tags: string[];
  sourceRef?: string;
  imageDataUrl?: string;
  preferImageDisplay?: boolean;
  sourceMistakeId?: string;
  practiceSource?: { bankId: string; questionId: string };
}

export interface QuestionBankPack {
  examSubjectId?: string;
  examFullScore?: number;
  id: string;
  title: string;
  subjectCategory: SubjectCategory | "通用";
  description: string;
  origin: QuestionBankOrigin;
  author: string;
  version: string;
  tags: string[];
  materialSourceNote?: string;
  remoteId?: string;
  mistakeReviewScope?: string;
  topicPracticeScope?: string;
  createdAt: string;
  updatedAt: string;
  questions: BankQuestion[];
}

export interface QuestionRoundRecord {
  round: number;
  isCorrect: boolean;
  answeredAt: string;
}

export interface QuestionAttempt {
  questionId: string;
  bankId: string;
  lastUserAnswer: string;
  isCorrect: boolean;
  attemptCount: number;
  wrongCount: number;
  updatedAt: string;
  roundHistory?: QuestionRoundRecord[];
  lastAnsweredAt?: string;
}

export interface RemoteBankSource {
  id: string;
  name: string;
  manifestUrl: string;
  enabled: boolean;
  lastSyncedAt?: string;
}

export interface RemoteBankManifestEntry {
  id: string;
  title: string;
  subjectCategory: SubjectCategory | "通用";
  description: string;
  questionCount: number;
  version: string;
  updatedAt: string;
  tags?: string[];
  downloadUrl: string;
}

export interface RemoteBankManifest {
  siteName: string;
  description?: string;
  updatedAt: string;
  banks: RemoteBankManifestEntry[];
}

export interface QuestionBankExportSchema {
  schema: "gradpath-bank-v1";
  exportedAt: string;
  pack: QuestionBankPack;
}

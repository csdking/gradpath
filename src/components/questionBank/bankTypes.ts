import type { CommandTarget } from "../../hooks/useCommandTarget";
import type { BankQuestion, QuestionAttempt, QuestionBankPack, RemoteBankSource } from "../../types/questionBank";
import type { AiConfig, MistakeItem, PastPaperRecord, StudyMaterial, StudyState, SubjectCategory, SubjectItem } from "../../types/study";
import type { PracticeMode } from "../../utils/questionPractice";

export interface QuestionBankViewProps {
  commandTarget?: CommandTarget;
  shortcutsBlocked?: boolean;
  subjects: SubjectItem[];
  questionBanks: QuestionBankPack[];
  questionAttempts: Record<string, QuestionAttempt>;
  remoteBankSources: RemoteBankSource[];
  materials: StudyMaterial[];
  mistakes: MistakeItem[];
  aiConfig: AiConfig;
  incomingDraft?: {
    id: string;
    title: string;
    subjectCategory: SubjectCategory | "通用";
    referenceText: string;
    outlineText?: string;
  } | null;
  onConsumeIncomingDraft?: () => void;
  pendingSubTabToken?: {
    id: string;
    tab: BankSubTab;
    localPdfPath?: string;
    startPracticeBankId?: string;
    material?: StudyMaterial;
  } | null;
  onConsumeSubTabToken?: () => void;
  onUpdateStudy: (update: (state: StudyState) => StudyState, toastMsg?: string) => void;
  onChangeRemoteSources: (next: RemoteBankSource[] | ((current: RemoteBankSource[]) => RemoteBankSource[]), toastMsg?: string) => void;
  onRequestDeleteBank: (pack: QuestionBankPack) => void;
  onAddMistakeFromQuestion: (
    q: BankQuestion,
    bankTitle: string,
    customNote?: string,
    bankId?: string,
  ) => void;
  onBatchAddMistakes?: (
    questions: BankQuestion[],
    bankTitle: string,
    notesByQuestionId?: Record<string, string>,
    bankId?: string,
  ) => number;
  onRecordMockExamPaper?: (record: Omit<PastPaperRecord, "id">) => void;
  onOpenAiConfig: () => void;
  onNotify: (msg: string) => void;
}

export type BankSubTab = "practice" | "compose" | "generate" | "sync";

export type ChangeQuestionBanks = (update: QuestionBankPack[] | ((current: QuestionBankPack[]) => QuestionBankPack[]), message?: string) => void;
export type StartBankPractice = (pack: QuestionBankPack, mode: PracticeMode, minutes?: number, shuffle?: boolean,
  settings?: Pick<QuestionBankPack, "examSubjectId" | "examFullScore">) => void;

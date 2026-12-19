import type {
  BankQuestion,
  QuestionAttempt,
  QuestionBankPack,
  RemoteBankSource,
} from "./questionBank";
import type {
  DegreeType,
  RegionZone,
  StudyMode,
  University,
  UniversityTag,
} from "./university";

export type StudyStage = "基础" | "强化" | "真题" | "冲刺";

export type TopicStatus = "todo" | "in_progress" | "mastered";

export type SubjectCategory = "政治" | "英语" | "数学" | "专业课" | "其他";

export interface SubjectTopic {
  id: string;
  title: string;
  status: TopicStatus;
  note: string;
}

export interface MockExamRecord {
  id: string;
  title: string;
  score: number;
  fullScore: number;
  durationMin: number;
  date: string;
  note: string;
  sourcePastPaperId?: string;
  sourceBankId?: string;
  sourceSessionId?: string;
  recordedAt?: string;
}

export interface SubjectItem {
  id: string;
  code: string;
  name: string;
  category: SubjectCategory;
  fullScore: number;
  targetScore: number;
  stage: StudyStage;
  color: string;
  topics: SubjectTopic[];
  mockExams: MockExamRecord[];
}

export type MaterialType =
  | "教材讲义"
  | "历年真题"
  | "网课视频"
  | "错题笔记"
  | "在线资源"
  | "考试大纲";

export type MaterialStatus = "未开始" | "学习中" | "已完成";

export interface StudyMaterial {
  id: string;
  title: string;
  subjectCategory: SubjectCategory | "通用";
  type: MaterialType;
  status: MaterialStatus;
  progress: number;
  location: string;
  starred: boolean;
  tags: string[];
  note: string;
  updatedAt: string;
}

export type TaskPriority = "high" | "medium" | "low";

export interface ScheduleTask {
  id: string;
  subjectId?: string;
  title: string;
  subjectCategory: SubjectCategory | "通用";
  date: string;
  estimatedMinutes: number;
  priority: TaskPriority;
  completed: boolean;
  note: string;
}

export interface ExamMilestone {
  done?: boolean; // Legacy milestone backups
  id: string;
  title: string;
  date: string;
  category: "官方节点" | "复习里程碑";
  completed: boolean;
  note: string;
}

export interface FocusStats {
  todayDate: string;
  todayMinutes: number;
  totalSessions: number;
  totalMinutes: number;
}

export interface ExamTarget {
  label: string;
  date: string;
}

export type DailyBlockSource = "manual" | "ai" | "template";

export interface DailyTimeBlock {
  id: string;
  linkedTaskId?: string;
  subjectId?: string;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  subjectCategory: SubjectCategory | "通用" | "休息";
  completed: boolean;
  source: DailyBlockSource;
  note: string;
}

export interface AiConfig {
  enabled: boolean;
  providerLabel: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export type SearchProviderId =
  | "bocha"
  | "baidu_qianfan"
  | "tavily"
  | "serper"
  | "exa"
  | "brave"
  | "google_cse"
  | "searxng"
  | "github"
  | "custom";

export type SearchResourceCategory =
  | "all"
  | "past_paper"
  | "syllabus"
  | "notes"
  | "open_bank"
  | "video";

export type SearchYearRange = "3y" | "5y" | "all";

export interface SearchConfig {
  provider: SearchProviderId;
  providerLabel: string;
  endpoint: string;
  apiKey: string;
  extraParam: string;
  maxResults: number;
  onlyTrustedDefault: boolean;
  preferPdfDefault: boolean;
}

export interface SearchHistoryItem {
  schoolName?: string;
  id: string;
  query: string;
  subjectName: string;
  category: SearchResourceCategory;
  yearRange: SearchYearRange;
  provider: SearchProviderId;
  resultCount: number;
  createdAt: string;
}

export interface ActiveGoalLink {
  universityId: string;
  majorId: string;
  safetyMargin: number;
  autoSyncEnabled: boolean;
  lastSyncedAt: string;
  syncedSignature: string;
  syncedSubjectSignature?: string;
  syncedMajorDiscipline?: string;
}

export type MistakeReasonTag =
  | "概念不清"
  | "计算失误"
  | "审题偏差"
  | "思路盲区"
  | "记忆遗漏"
  | "时间不够";

export type MistakeMastery = "unmastered" | "reviewing" | "mastered";

export interface MistakeItem {
  id: string;
  cardType?: "mistake" | "memorize";
  clozeHint?: string;
  masteredAt?: string;
  lastProgressAt?: string;
  subjectCategory: SubjectCategory;
  chapter: string;
  source: string;
  question: string;
  analysis: string;
  note: string;
  reasonTags: MistakeReasonTag[];
  knowledgePoints?: string[];
  imageDataUrl?: string;
  mastery: MistakeMastery;
  reviewStage: number;
  reviewCount: number;
  lastReviewedAt?: string;
  nextReviewDate: string;
  createdAt: string;
  updatedAt: string;
  sourceBankId?: string;
  sourceQuestionId?: string;
  sourceQuestionSnapshot?: BankQuestion;
}

export type PastPaperRound = "一刷" | "二刷" | "三刷" | "冲刺重刷";

export interface PastPaperRecord {
  recordType?: "past_paper" | "bank_exam";
  id: string;
  subjectCategory: SubjectCategory;
  paperName: string;
  year: number;
  round: PastPaperRound;
  score: number;
  fullScore: number;
  durationMin: number;
  date: string;
  mistakeCount: number;
  note: string;
  subjectId?: string;
  sourceMockExamId?: string;
  sourceBankId?: string;
  sourceSessionId?: string;
  recordedAt?: string;
}

export type ThemeMode = "light" | "dark" | "system";

export type UndergradTier =
  | "c9"
  | "985"
  | "211"
  | "public_first"
  | "second_private"
  | "college_upgrade";

export type GpaRank = "top10" | "top30" | "top50" | "after50";

export type EnglishCertLevel =
  | "cet6_550"
  | "cet6_pass"
  | "cet4_500"
  | "cet4_pass"
  | "no_cet4";

export type CrossMajorMode = "same" | "related" | "cross";

export type DegreePreference = "academic" | "professional" | "either";

export type StudyModePreference = "full_time" | "part_time" | "either";

export type MathPreference =
  | "hardcore_math1_408"
  | "balanced_math2_self"
  | "avoid_math";

export type RegionZonePreference = "a_only" | "a_first_b_safety" | "b_preferred";

export type TuitionBudget = "low" | "medium" | "flexible";

export type CareerGoal = "employment" | "phd" | "civil_service";

export type TransferPreference = "no" | "if_needed" | "open";

export type JointProgramPreference = "no" | "yes" | "prefer_industry";

export type CandidateStatus = "fresh_first" | "second_fulltime" | "working";

export type DailyStudyHours = "lt3" | "3to5" | "5to8" | "gt8" | "6to9" | "gte10";

export type SkillRating = 1 | 2 | 3 | 4 | 5;

export type RiskPreference = "aggressive" | "balanced" | "conservative";

export type RecommendationTier = "reach" | "target" | "safety" | "reference";

export interface UserProfile {
  undergradSchool: string;
  undergradTier: UndergradTier;
  undergradMajor: string;
  gpaText: string;
  gpaRank: GpaRank;
  englishLevel: EnglishCertLevel;
  highlights: string[];
  crossMajorMode: CrossMajorMode;
  targetMajorQuery: string;
  automaticGoal?: Partial<Pick<UserProfile, "targetMajorQuery" | "degreePreference" | "mathPreference">>;
  manualGoalFields?: Array<"targetMajorQuery" | "degreePreference" | "mathPreference">;
  degreePreference: DegreePreference;
  studyModePreference: StudyModePreference;
  mathPreference: MathPreference;
  preferredRegions: string[];
  regionZonePreference: RegionZonePreference;
  tuitionBudget: TuitionBudget;
  requireDormitory: boolean;
  acceptTransfer: TransferPreference;
  acceptJointProgram: JointProgramPreference;
  careerGoal: CareerGoal;
  candidateStatus: CandidateStatus;
  dailyHours: DailyStudyHours;
  prepStage: StudyStage;
  selfRatings: {
    politics: SkillRating;
    english: SkillRating;
    math: SkillRating;
    major: SkillRating;
  };
  riskPreference: RiskPreference;
  extraNotes: string;
  completedSteps: number;
  updatedAt: string;
}

export interface SchoolRecommendation {
  id: string;
  tier: RecommendationTier;
  universityName: string;
  shortName: string;
  province: string;
  city: string;
  regionZone: RegionZone;
  tags: UniversityTag[];
  logoUrl?: string;
  badgeColor: string;
  officialUrl: string;
  admissionGuideUrl: string;
  majorCode: string;
  majorName: string;
  college: string;
  degreeType: DegreeType;
  studyMode: StudyMode;
  examPolitics: string;
  examEnglish: string;
  examMath: string;
  examMajor: string;
  examSummary: string;
  referenceBooks?: string;
  publishedLine?: number;
  publishedYear?: number;
  estimatedScoreRange: string;
  estimatedRetestScore: number | null;
  matchScore: number;
  difficultyLabel: string;
  reasons: string[];
  risks: string[];
  specialBadges: string[];
  schoolMatch?: "home" | "peer" | "higher" | "lower";
  directorySource?: { label: string; url: string };
  inPreferredRegion: boolean;
  source: "offline" | "ai";
}

export type SyncMode = "off" | "webdav" | "folder";

export type WebDavProviderId =
  | "jianguoyun"
  | "alist"
  | "nas"
  | "koofr"
  | "custom";

export interface SyncConfig {
  mode: SyncMode;
  provider: WebDavProviderId;
  webdavUrl: string;
  webdavDir: string;
  webdavUsername: string;
  webdavPassword: string;
  folderPath: string;
  deviceName: string;
  autoPushOnChange: boolean;
  checkOnStartup: boolean;
  lastSyncedAt: string;
  lastSyncedRev: string;
  lastSyncedDirection?: "push" | "pull" | "";
}

export interface SyncSummaryCounts {
  universities: number;
  subjects: number;
  materials: number;
  questionBanks: number;
  mistakes: number;
  tasks: number;
}

export interface SyncEnvelopeMeta {
  revision: string;
  exportedAt: string;
  deviceName: string;
  counts: SyncSummaryCounts;
}

export interface SyncEnvelope {
  format: "gradpath-sync-v1";
  syncMeta: SyncEnvelopeMeta;
  workspace: WorkspaceData;
}

export interface RetestChecklistItem {
  id: string;
  title: string;
  category: "资格证件" | "联系导师" | "面试与专业课" | "调剂预案";
  done: boolean;
  tip: string;
  dueDate?: string;
  note?: string;
  linkedMilestoneId?: string;
  updatedAt?: string;
}

export interface SchedulePreferences {
  wakeTime: string;
  sleepTime: string;
  lunchStart: string;
  lunchEnd: string;
  intensity?: "light" | "balanced" | "intensive";
}

export type MentorStatus = "pending" | "sent" | "replied_positive" | "full" | "interview" | "rejected";

export interface MentorContact {
  id: string;
  name: string;
  schoolName: string;
  department?: string;
  researchArea?: string;
  email?: string;
  homepageUrl?: string;
  status: MentorStatus;
  lastContactDate?: string;
  note?: string;
  updatedAt?: string;
}

export type AdjustmentSlotStatus = "empty" | "locked" | "unlocked" | "retest_notice" | "admitted" | "rejected";

export interface AdjustmentSlot {
  id: string;
  slotIndex: 1 | 2 | 3;
  schoolName: string;
  majorName: string;
  appliedAt?: string;
  lockHours: number;
  status: AdjustmentSlotStatus;
  note?: string;
  updatedAt?: string;
}

export interface RetestPrepState {
  mentorContacts?: MentorContact[];
  mentorContactDeletions?: Record<string, string>;
  adjustmentSlots?: AdjustmentSlot[];
  scoresByScheme?: Record<string, Record<string, number | null>>;
  estimatedScoresByScheme?: Record<string, string[]>;
  disciplineKey: string;
  adjustmentRegion?: "all" | RegionZone;
  politicsScore: number | null;
  englishScore: number | null;
  pro1Score: number | null;
  pro2Score: number | null;
  mentorEmailDraft: string;
  selfIntroEnDraft: string;
  checklist: RetestChecklistItem[];
}

export interface StudyState {
  subjects: SubjectItem[];
  archivedExamSubjects?: SubjectItem[];
  materials: StudyMaterial[];
  tasks: ScheduleTask[];
  milestones: ExamMilestone[];
  examMilestoneDate?: string;
  focusStats: FocusStats;
  examTarget: ExamTarget;
  dailyBlocks: DailyTimeBlock[];
  schedulePreferences?: SchedulePreferences;
  focusHistory: Record<string, number>;
  focusMinutesBySubject?: Partial<Record<SubjectCategory, number>>;
  aiConfig: AiConfig;
  activeGoal: ActiveGoalLink | null;
  mistakes: MistakeItem[];
  pastPapers: PastPaperRecord[];
  themeMode: ThemeMode;
  userProfile: UserProfile;
  recommendations: SchoolRecommendation[];
  recommendationsUpdatedAt: string;
  questionBanks: QuestionBankPack[];
  questionAttempts: Record<string, QuestionAttempt>;
  remoteBankSources: RemoteBankSource[];
  searchConfig: SearchConfig;
  searchHistory: SearchHistoryItem[];
  syncConfig: SyncConfig;
  retestPrep: RetestPrepState;
}

export interface WorkspaceData extends StudyState {
  version: 1;
  universities: University[];
}

export const STUDY_STAGES: StudyStage[] = ["基础", "强化", "真题", "冲刺"];

export const SUBJECT_CATEGORIES: SubjectCategory[] = [
  "政治",
  "英语",
  "数学",
  "专业课",
  "其他",
];

export const MATERIAL_TYPES: MaterialType[] = [
  "教材讲义",
  "历年真题",
  "网课视频",
  "错题笔记",
  "在线资源",
  "考试大纲",
];

export const MATERIAL_STATUSES: MaterialStatus[] = [
  "未开始",
  "学习中",
  "已完成",
];

export const MISTAKE_REASON_TAGS: MistakeReasonTag[] = [
  "概念不清",
  "计算失误",
  "审题偏差",
  "思路盲区",
  "记忆遗漏",
  "时间不够",
];

export const PAST_PAPER_ROUNDS: PastPaperRound[] = [
  "一刷",
  "二刷",
  "三刷",
  "冲刺重刷",
];

import { createSeedQuestionBanks } from "../db/questionBankSeed";
import { normalizeStudyState } from "../db/storage";
import { createEmptyStudyState } from "../db/studySeed";
import type { StudyState, WorkspaceData } from "../types/study";
import type { AdmissionStat, Major, University, UniversityPolicy } from "../types/university";
import { stripCredentials } from "./credentialStore";
import { isSchedulePreferences } from "./studyPreferences";
import { isDay, isInstant } from "./recordDates";
import { ROUND_HISTORY_LIMIT } from "./questionAttempts";
import { isAdjustmentSlot, isMentorContact } from "./retestTracking";

type RecordValue = Record<string, unknown>;
type Check = (value: unknown) => boolean;
export function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export const textValue = (value: unknown): value is string => typeof value === "string";
const nonempty = (value: unknown): value is string => textValue(value) && value.trim().length > 0;
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const boolean = (value: unknown): value is boolean => typeof value === "boolean";
const score = (value: unknown) => value === null || number(value);
const each = (check: Check): Check => (value) => Array.isArray(value) && value.every(check);
const dictionary = (check: Check): Check => (value) => isRecord(value) && Object.values(value).every(check);
const strings = each(textValue);
const oneOf = (...options: string[]): Check => (value) => textValue(value) && options.includes(value);
const optional = (object: RecordValue, checks: Record<string, Check>) =>
  Object.entries(checks).every(([key, check]) => object[key] === undefined || check(object[key]));
const shape = (checks: Record<string, Check>, required: Record<string, Check> = {}): Check =>
  (value) => isRecord(value) && optional(value, checks) &&
    Object.entries(required).every(([key, check]) => check(value[key]));
const item = (required: Record<string, Check>, fields: Record<string, Check> = {}) =>
  shape(fields, { id: nonempty, ...required });
const stringFields = (keys: string, check: Check = textValue) =>
  Object.fromEntries(keys.split(" ").map((key) => [key, check]));
const policyDefaults: UniversityPolicy = {
  retestRatio: "", scoreWeight: "", tuitionPolicy: "", scholarshipPolicy: "", dormitoryPolicy: "",
  transferPolicy: "", crossMajorPolicy: "", englishRequirement: "", specialNotes: "",
};
const statText = "applyAdmitRatio singleSubjectLine notes";
const statNumbers = "applicants admitted exemptAdmitted retestEnterCount retestScore minAdmitScore avgAdmitScore";
const majorText = "college code duration tuition examPolitics examEnglish examMath examMajor retestSubjects referenceBooks notes";
const validStat = item({ year: number }, { ...stringFields(statText), ...stringFields(statNumbers, score), majorId: nonempty });
const validMajor = item({ name: nonempty }, {
  ...stringFields(majorText), universityId: nonempty, stats: each(validStat),
  degreeType: oneOf("学硕", "专硕"), studyMode: oneOf("全日制", "非全日制", "待核实"),
});
const validUniversity = item({ name: nonempty, majors: each(validMajor) }, {
  ...stringFields("shortName province city badgeColor logoUrl officialUrl admissionGuideUrl updatedAt"),
  tags: strings, policy: shape(stringFields(Object.keys(policyDefaults).join(" "))),
  regionZone: oneOf("A区", "B区"), targetLevel: oneOf("none", "reach", "target", "safety"),
});

export function validateBackupUniversities(value: unknown): University[] | null {
  if (!Array.isArray(value) || !value.every(validUniversity)) return null;
  const records = value as Array<Pick<University, "id" | "name" | "majors"> & Partial<University>>;
  const universityIds = new Set<string>();
  const majorIds = new Set<string>();
  const statIds = new Set<string>();
  const unique = (ids: Set<string>, id: string) => !ids.has(id) && Boolean(ids.add(id));
  const result: University[] = [];
  for (const university of records) {
    if (!unique(universityIds, university.id)) return null;
    const majors: Major[] = [];
    for (const major of university.majors) {
      if (!unique(majorIds, major.id) || (major.universityId && major.universityId !== university.id)) return null;
      const stats: AdmissionStat[] = [];
      for (const stat of major.stats ?? []) {
        if (!unique(statIds, stat.id) || (stat.majorId && stat.majorId !== major.id)) return null;
        const defaults: Omit<AdmissionStat, "id" | "majorId" | "year"> = {
          applicants: null, admitted: null, exemptAdmitted: null, retestEnterCount: null, retestScore: null,
          minAdmitScore: null, avgAdmitScore: null, applyAdmitRatio: "", singleSubjectLine: "", notes: "",
        };
        stats.push({ ...defaults, ...stat, majorId: major.id });
      }
      const defaults: Omit<Major, "id" | "name" | "universityId" | "stats"> = {
        college: "", code: "", degreeType: "学硕", studyMode: "全日制", duration: "", tuition: "",
        examPolitics: "", examEnglish: "", examMath: "", examMajor: "", retestSubjects: "",
        referenceBooks: "", notes: "",
      };
      majors.push({ ...defaults, ...major, universityId: university.id, stats });
    }
    const defaults: Omit<University, "id" | "name" | "majors" | "policy"> = {
      shortName: university.name, province: "", city: "", regionZone: "A区", tags: [],
      targetLevel: "none", badgeColor: "", officialUrl: "", admissionGuideUrl: "", updatedAt: "",
    };
    result.push({ ...defaults, ...university, policy: { ...policyDefaults, ...university.policy }, majors });
  }
  return result;
}

const topic = item({ title: nonempty, status: oneOf("todo", "in_progress", "mastered") }, { note: textValue });
const subject = item({
  name: nonempty, category: nonempty, topics: each(topic), mockExams: each(item({ title: nonempty })),
}, { ...stringFields("code stage color"), fullScore: number, targetScore: number });
const question = item({
  type: oneOf("single", "multiple", "short"), stem: nonempty, answer: textValue, tags: strings,
}, { options: strings, ...stringFields("subjectCategory chapter analysis difficulty sourceRef imageDataUrl sourceMistakeId"), preferImageDisplay: boolean,
  practiceSource: shape({}, { bankId: nonempty, questionId: nonempty }) });
const uniqueRows = (check: Check, key: string, limit = Infinity): Check =>
  (value) => Array.isArray(value) && value.length <= limit && value.every(check)
    && new Set(value.map((entry) => entry[key])).size === value.length;
const positiveInteger = (value: unknown) => number(value) && Number.isInteger(value) && value > 0;
const validRound = shape({}, { round: positiveInteger, isCorrect: boolean, answeredAt: isInstant });
const validRoundHistory: Check = (value) => Array.isArray(value) && value.length <= ROUND_HISTORY_LIMIT &&
  value.every(validRound) && new Set(value.map((row) => Date.parse(row.answeredAt))).size === value.length;
const studyDefaults = createEmptyStudyState([]);
const sameTypes = (defaults: object) => Object.fromEntries(Object.entries(defaults).map(([key, value]) => [
  key, typeof value === "string" ? textValue : typeof value === "number" ? number : typeof value === "boolean" ? boolean :
    value === null ? score : Array.isArray(value) ? each(isRecord) : isRecord,
]));

const studyShape = shape({
  subjects: each(subject), archivedExamSubjects: each(subject),
  materials: each(item({ title: nonempty, tags: strings }, { ...stringFields("location note updatedAt type status subjectCategory"), progress: number, starred: boolean })),
  tasks: each(item({ title: nonempty, date: nonempty }, { ...stringFields("note priority subjectCategory"), subjectId: nonempty, estimatedMinutes: number, completed: boolean })),
  milestones: each(item({ title: nonempty, date: nonempty }, { category: textValue, note: textValue, completed: boolean, done: boolean })),
  examMilestoneDate: textValue,
  focusStats: shape(sameTypes(studyDefaults.focusStats)),
  examTarget: shape({}, { label: nonempty, date: nonempty }),
  dailyBlocks: each(item({ title: nonempty, date: nonempty, startTime: nonempty, endTime: nonempty },
    { completed: boolean, linkedTaskId: nonempty, subjectId: nonempty, ...stringFields("source note subjectCategory") })),
  schedulePreferences: isSchedulePreferences,
  focusHistory: dictionary(number),
  focusMinutesBySubject: dictionary(number),
  aiConfig: shape(sameTypes(studyDefaults.aiConfig)),
  searchConfig: shape({
    ...sameTypes(studyDefaults.searchConfig),
    provider: oneOf("bocha", "baidu_qianfan", "tavily", "serper", "exa", "brave", "google_cse", "searxng", "github", "custom"),
  }),
  syncConfig: shape({ ...sameTypes(studyDefaults.syncConfig), mode: oneOf("off", "folder", "webdav") }),
  activeGoal: (value) => value === null || shape({
    safetyMargin: number, autoSyncEnabled: boolean, lastSyncedAt: textValue, syncedSignature: textValue,
    syncedSubjectSignature: textValue, syncedMajorDiscipline: textValue,
  }, { universityId: nonempty, majorId: nonempty })(value),
  mistakes: each(item({ question: textValue, subjectCategory: nonempty, reasonTags: strings },
    { ...stringFields("chapter source analysis note mastery nextReviewDate createdAt updatedAt lastReviewedAt sourceBankId sourceQuestionId imageDataUrl"),
      reviewStage: number, reviewCount: number, knowledgePoints: strings, sourceQuestionSnapshot: question,
      cardType: oneOf("mistake", "memorize"), clozeHint: textValue, masteredAt: isInstant, lastProgressAt: isInstant })),
  pastPapers: each(item({ paperName: nonempty }, { ...stringFields("subjectCategory round date note"), ...stringFields("year score fullScore durationMin mistakeCount", number) })),
  themeMode: oneOf("light", "dark", "system"),
  userProfile: shape({
    ...sameTypes(studyDefaults.userProfile), highlights: strings, preferredRegions: strings,
    selfRatings: shape(stringFields("politics english math major", number)), manualGoalFields: strings,
    automaticGoal: shape(stringFields("targetMajorQuery degreePreference mathPreference")),
  }),
  recommendations: each(item({ universityName: nonempty, majorName: nonempty }, {
    ...stringFields("shortName province city tier degreeType studyMode majorCode"),
    ...stringFields("tags reasons risks specialBadges", strings),
    publishedLine: number, publishedYear: number,
    schoolMatch: oneOf("home", "peer", "higher", "lower"),
    directorySource: shape({}, { label: nonempty, url: nonempty }),
  })),
  recommendationsUpdatedAt: textValue,
  questionBanks: each(item({ title: nonempty, tags: strings, questions: each(question) }, {
    ...stringFields("description origin author version createdAt updatedAt topicPracticeScope"), examFullScore: number,
  })),
  questionAttempts: dictionary(shape({
    lastUserAnswer: textValue, isCorrect: boolean, attemptCount: number, wrongCount: number, updatedAt: textValue,
    roundHistory: validRoundHistory,
    lastAnsweredAt: (value) => isDay(value) || isInstant(value),
  }, { questionId: nonempty, bankId: nonempty })),
  remoteBankSources: each(item({ name: nonempty, manifestUrl: nonempty, enabled: boolean }, { lastSyncedAt: textValue })),
  searchHistory: each(item({ query: nonempty }, { ...stringFields("subjectName category yearRange provider createdAt schoolName"), resultCount: number })),
  retestPrep: shape({
    ...sameTypes(studyDefaults.retestPrep), scoresByScheme: dictionary(dictionary(score)),
    estimatedScoresByScheme: dictionary(strings),
    mentorContacts: uniqueRows(isMentorContact, "id"),
    mentorContactDeletions: dictionary(isInstant),
    adjustmentSlots: uniqueRows(isAdjustmentSlot, "slotIndex", 3),
    adjustmentRegion: oneOf("all", "A区", "B区"),
    checklist: each(item({ title: nonempty }, { category: textValue, done: boolean, tip: textValue,
      ...stringFields("dueDate note linkedMilestoneId updatedAt") })),
  }),
});

export function validateBackupWorkspace(value: unknown): WorkspaceData | null {
  if (!isRecord(value) || (value.version !== undefined && value.version !== 1) ||
    value.format !== undefined || !studyShape(value)) return null;
  const universities = validateBackupUniversities(value.universities);
  if (!universities) return null;
  const study = value as Partial<StudyState>;
  const seedBanks = study.questionBanks === undefined ? createSeedQuestionBanks() : [];
  return { ...stripCredentials(normalizeStudyState(study, seedBanks)), version: 1, universities };
}

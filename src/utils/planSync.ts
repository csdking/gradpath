import { DEFAULT_SCHEDULE_PREFERENCES } from "./studyPreferences";
import { applySubjectChanges } from "./subjectLifecycle";
import { matchMajorRule } from "../db/chinaUniversityCatalog";
import {
  buildRecommendedMaterialsForMajor,
  type ResourceItemType,
} from "../db/majorKnowledgeBase";
import { findSchoolMajorRecord } from "../db/universityMajorDb";
import { generateId } from "../db/storage";
import { computeGoalSignature, getLatestValidRetestScore, getTodayStr } from "../db/studySeed";
import type {
  ActiveGoalLink,
  ExamMilestone,
  MaterialType,
  StudyMaterial,
  StudyState,
  SubjectItem,
  SubjectTopic,
} from "../types/study";
import type { Major, University } from "../types/university";
import { applyDailySchedulePreview, buildLocalDailySchedule, type DailyScheduleRequest } from "./aiClient";
import { getNewSubjectStage, recommendScheduleIntensity, updateScheduleBlocks } from "./schedulePlanning";
import { buildMajorExamScheme, sameExamSubject } from "./examScheme";
import { officialMilestoneKey, syncExamMilestones } from "./examMilestones";
import { recommendedMaterialSource } from "./materialLocation";

function mapResourceItemTypeToMaterialType(type: ResourceItemType): MaterialType {
  switch (type) {
    case "教材":
    case "辅导书":
      return "教材讲义";
    case "真题集":
      return "历年真题";
    case "视频课":
      return "网课视频";
    case "官方大纲":
      return "考试大纲";
    default:
      return "教材讲义";
  }
}

export interface SyncGoalPlanOptions {
  previousGoalMajorCode?: string;
  university: University;
  major: Major;
  currentStudyState: StudyState;
  safetyMargin: number;
  regenerateTodayBlocks: boolean;
}

export interface SyncGoalPlanResult {
  nextStudyState: StudyState;
  summaryMessage: string;
}

function mergeTopics(
  existingTopics: SubjectTopic[] | undefined,
  templateTitles: string[],
): SubjectTopic[] {
  const base = existingTopics ? [...existingTopics] : [];
  const existingTitles = new Set(base.map((t) => t.title.trim()));
  for (const title of templateTitles) {
    if (!existingTitles.has(title.trim())) {
      base.push({
        id: generateId("top"),
        title,
        status: "todo",
        note: "按目标专业规则自动补充",
      });
    }
  }
  return base;
}

const SUBJECT_COLORS = {
  政治: "#e11d48", 英语: "#0284c7", 数学: "#4f46e5", 专业课: "#059669", 其他: "#64748b",
};

export function syncSubjectsForMajor(
  major: Major,
  subjects: SubjectItem[],
  archivedExamSubjects: SubjectItem[] = [],
  safetyMargin = 15,
  examDate?: string,
  today = getTodayStr(),
) {
  const rule = matchMajorRule(`${major.code} ${major.name}`, major.degreeType);
  const specs = buildMajorExamScheme(major);
  const totalFull = specs.reduce((sum, spec) => sum + spec.fullScore, 0);
  const prior = [...subjects, ...archivedExamSubjects];
  const used = new Set<string>();
  const latestStat = getLatestValidRetestScore(major.stats);
  const baseScore = latestStat?.retestScore ?? rule.baseRetestScore;
  const targetTotal = Math.min(totalFull - 10, baseScore + Math.max(0, safetyMargin));
  const nextSubjects = specs.map((spec): SubjectItem => {
    const existing = prior.find((item) => !used.has(item.id) && sameExamSubject(spec, item));
    if (existing) used.add(existing.id);
    const target = Math.round(targetTotal * spec.fullScore / totalFull);
    const targetScore = Math.max(Math.round(spec.fullScore * 0.58), Math.min(Math.round(spec.fullScore * 0.92), target));
    return {
      ...spec,
      id: existing?.id ?? generateId("sub"),
      targetScore,
      stage: existing?.stage ?? getNewSubjectStage(examDate, today),
      color: existing?.color ?? SUBJECT_COLORS[spec.category],
      topics: mergeTopics(existing?.topics, rule.topicsByCategory[spec.code === "199" ? "数学" : spec.category] ?? []),
      mockExams: existing?.mockExams ?? [],
    };
  });
  return {
    subjects: nextSubjects,
    archivedExamSubjects: prior.filter((item) => !used.has(item.id)),
    targetTotal,
  };
}

export function buildSyncedPlanForGoal({
  university,
  major,
  currentStudyState,
  safetyMargin,
  regenerateTodayBlocks,
  previousGoalMajorCode,
}: SyncGoalPlanOptions): SyncGoalPlanResult {
  const today = getTodayStr();
  const schoolMajorRecord = findSchoolMajorRecord(
    university.name,
    `${major.code} ${major.name}`,
    major.degreeType,
  );
  const schoolRecordBooks =
    schoolMajorRecord && !major.referenceBooks.includes("请以目标")
      ? major.referenceBooks
      : schoolMajorRecord?.referenceBooks || major.referenceBooks;

  const { subjects: nextSubjects, archivedExamSubjects, targetTotal } = syncSubjectsForMajor(
    major, currentStudyState.subjects, currentStudyState.archivedExamSubjects, safetyMargin,
    currentStudyState.examTarget.date, today,
  );

  // 同步更新与目标院校绑定的里程碑（保留用户已完成与自定义节点）
  const goalPrefix = "【目标同步】";
  const previous = currentStudyState.milestones;
  const syncedMilestones = syncExamMilestones(currentStudyState.examTarget, previous);
  const retainedMilestones = syncedMilestones.filter((m) =>
    m.id !== "goal-syllabus" && m.id !== "goal-retest" && !m.title.startsWith(goalPrefix));
  const oldSyllabus = previous.find((m) => m.id === "goal-syllabus" || m.title.startsWith(`${goalPrefix}核对`));
  const oldRetest = previous.find((m) => m.id === "goal-retest" || m.title.startsWith(`${goalPrefix}准备`));
  const syllabusMilestone: ExamMilestone = {
    id: "goal-syllabus",
    title: `${goalPrefix}核对 ${university.shortName} ${major.code} ${major.name} 最新招生简章与参考书`,
    date: currentStudyState.examTarget.date > today ? today : currentStudyState.examTarget.date,
    category: "复习里程碑",
    completed: Boolean(oldSyllabus?.completed || oldSyllabus?.done),
    note: `参考书/科目：${(schoolRecordBooks || major.referenceBooks).slice(0, 120)}`,
  };
  const retestMilestone: ExamMilestone = {
    id: "goal-retest",
    title: `${goalPrefix}准备 ${university.shortName} 复试专项（${major.retestSubjects.slice(0, 28)}）`,
    date: syncedMilestones.find((m) => officialMilestoneKey(m) === "retest-line")!.date,
    category: "复习里程碑",
    completed: Boolean(oldRetest?.completed || oldRetest?.done),
    note: `复试占比：${university.policy.scoreWeight}；差额比：${university.policy.retestRatio}`,
  };
  const nextMilestones = [...retainedMilestones, syllabusMilestone, retestMilestone];

  // 同步补充主目标专业课与公共课核心推荐书目资料（按标题去重，绝不覆盖已有资料）
  const recommendedItems = buildRecommendedMaterialsForMajor({
    majorQuery: `${major.code} ${major.name}`,
    degreeType: major.degreeType,
    schoolName: university.shortName,
    examPolitics: major.examPolitics,
    examEnglish: major.examEnglish,
    examMath: major.examMath,
    examMajor: major.examMajor,
    customReferenceBooks: schoolRecordBooks || major.referenceBooks,
  });
  const existingMaterialTitles = new Set(
    currentStudyState.materials.map((m) => m.title.trim().toLowerCase()),
  );
  const autoMaterials: StudyMaterial[] = [];
  for (const item of recommendedItems) {
    if (autoMaterials.length >= 6) break;
    const key = item.title.trim().toLowerCase();
    if (existingMaterialTitles.has(key)) continue;
    existingMaterialTitles.add(key);
    const source = recommendedMaterialSource(item.sourceHint);
    autoMaterials.push({
      id: generateId("mat"),
      title: item.title,
      subjectCategory: item.category,
      type: mapResourceItemTypeToMaterialType(item.type),
      status: "未开始",
      progress: 0,
      location: source.location,
      note: `【${item.stage}阶段 · 自动推荐】${item.reason}${source.sourceNote}`,
      tags: [item.stage, item.type],
      starred: item.category === "专业课",
      updatedAt: today,
    });
  }
  const nextMaterials = [...currentStudyState.materials, ...autoMaterials];

  // 如开启自动重排今日时间块，保留已完成时段，其余按新科目权重重新生成
  let nextDailyBlocks = currentStudyState.dailyBlocks;
  if (regenerateTodayBlocks) {
    const preferences = currentStudyState.schedulePreferences ?? DEFAULT_SCHEDULE_PREFERENCES;
    const request: DailyScheduleRequest = {
      ...currentStudyState,
      date: today,
      wakeTime: preferences.wakeTime,
      sleepTime: preferences.sleepTime,
      lunchBreakStart: preferences.lunchStart,
      lunchBreakEnd: preferences.lunchEnd,
      intensity: preferences.intensity ?? recommendScheduleIntensity(currentStudyState.userProfile.dailyHours),
      userNote: `目标 ${university.name} ${major.name}`,
      subjects: nextSubjects,
      materials: nextMaterials,
      milestones: nextMilestones,
      applyMode: "replace_uncompleted",
      activeGoalInfo: `${university.shortName} · ${major.code} ${major.name}`,
    };
    const generated = buildLocalDailySchedule(request);
    nextDailyBlocks = applyDailySchedulePreview({
      ...currentStudyState, subjects: nextSubjects, materials: nextMaterials, milestones: nextMilestones,
    }, generated.blocks, request).blocks;
  }

  const discipline = major.code.slice(0, 2);
  const previousDiscipline = previousGoalMajorCode?.slice(0, 2) ?? currentStudyState.activeGoal?.syncedMajorDiscipline;
  const retestPrep = previousDiscipline && previousDiscipline !== discipline
    ? { ...currentStudyState.retestPrep, disciplineKey: "" } : currentStudyState.retestPrep;
  const nextGoal: ActiveGoalLink = {
    syncedMajorDiscipline: discipline,
    universityId: university.id,
    majorId: major.id,
    safetyMargin,
    autoSyncEnabled: true,
    lastSyncedAt: today,
    syncedSignature: computeGoalSignature(university, major),
  };

  return {
    nextStudyState: {
      ...applySubjectChanges(
        { ...updateScheduleBlocks(currentStudyState, nextDailyBlocks), retestPrep },
        nextSubjects,
        archivedExamSubjects,
      ),
      materials: nextMaterials,
      milestones: nextMilestones,
      examMilestoneDate: currentStudyState.examTarget.date,
      activeGoal: nextGoal,
    },
    summaryMessage: `已联动「${university.shortName} · ${major.code} ${major.name}」更新 ${nextSubjects.length} 门科目目标分（目标总分 ${targetTotal}）${autoMaterials.length > 0 ? `并补充 ${autoMaterials.length} 份推荐书目` : ""}`,
  };
}

/** 按专业与可选院校一键生成待导入的学习资料条目列表（自动去重） */
export function buildStudyMaterialsFromMajor(params: {
  majorQuery: string;
  degreeType?: Major["degreeType"];
  schoolName?: string;
  examPolitics?: string;
  examEnglish?: string;
  examMath?: string;
  examMajor?: string;
  customReferenceBooks?: string;
  existingMaterials: StudyMaterial[];
}): StudyMaterial[] {
  const today = getTodayStr();
  const items = buildRecommendedMaterialsForMajor(params);
  const existingTitles = new Set(
    params.existingMaterials.map((m) => m.title.trim().toLowerCase()),
  );
  const created: StudyMaterial[] = [];

  for (const item of items) {
    const key = item.title.trim().toLowerCase();
    if (existingTitles.has(key)) continue;
    existingTitles.add(key);
    const source = recommendedMaterialSource(item.sourceHint);
    created.push({
      id: generateId("mat"),
      title: item.title,
      subjectCategory: item.category,
      type: mapResourceItemTypeToMaterialType(item.type),
      status: "未开始",
      progress: 0,
      location: source.location,
      note: `【${item.stage}阶段 · 推荐书单】${item.reason}${source.sourceNote}`,
      tags: [item.stage, item.type],
      starred: item.category === "专业课",
      updatedAt: today,
    });
  }
  return created;
}

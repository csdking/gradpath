import { matchMajorRule } from "../db/chinaUniversityCatalog";
import { generateId } from "../db/storage";
import { computeGoalSignature, getTodayStr } from "../db/studySeed";
import type {
  ActiveGoalLink,
  ExamMilestone,
  StudyState,
  SubjectCategory,
  SubjectItem,
  SubjectTopic,
} from "../types/study";
import type { Major, University } from "../types/university";
import { buildLocalDailySchedule } from "./aiClient";

export interface SyncGoalPlanOptions {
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

function splitExamText(raw: string, fallbackCode: string): { code: string; name: string } {
  const cleaned = raw.trim();
  const match = cleaned.match(/^([A-Za-z0-9]{2,5})\s+(.+)$/);
  if (match) {
    return { code: match[1], name: match[2].trim() };
  }
  return { code: fallbackCode, name: cleaned || "未命名科目" };
}

function isSubjectSkipped(raw: string): boolean {
  const t = raw.trim();
  return !t || t === "—" || t === "-" || t.includes("不考") || t.includes("无") || t.includes("包含于");
}

function inferMathFullScore(raw: string): number {
  const t = raw.trim();
  if (t.includes("200") || t.startsWith("199")) return 200;
  return 150;
}

function inferMajorFullScore(raw: string): number {
  const t = raw.trim();
  if (t.includes("300") || t.startsWith("306")) return 300;
  return 150;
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

export function buildSyncedPlanForGoal({
  university,
  major,
  currentStudyState,
  safetyMargin,
  regenerateTodayBlocks,
}: SyncGoalPlanOptions): SyncGoalPlanResult {
  const today = getTodayStr();
  const rule = matchMajorRule(`${major.code} ${major.name}`, major.degreeType);

  const latestStat =
    major.stats.length > 0
      ? [...major.stats].sort((a, b) => b.year - a.year)[0]
      : null;
  const baseRetestScore = latestStat?.retestScore ?? rule.baseRetestScore;
  const targetTotal = baseRetestScore + Math.max(0, safetyMargin);

  // 解析初试各科目
  interface PlannedSpec {
    category: SubjectCategory;
    rawText: string;
    fallbackCode: string;
    fullScore: number;
    color: string;
  }

  const specs: PlannedSpec[] = [];
  if (!isSubjectSkipped(major.examPolitics)) {
    specs.push({
      category: "政治",
      rawText: major.examPolitics,
      fallbackCode: "101",
      fullScore: 100,
      color: "#e11d48",
    });
  }
  if (!isSubjectSkipped(major.examEnglish)) {
    specs.push({
      category: "英语",
      rawText: major.examEnglish,
      fallbackCode: "204",
      fullScore: 100,
      color: "#0284c7",
    });
  }
  if (!isSubjectSkipped(major.examMath)) {
    specs.push({
      category: "数学",
      rawText: major.examMath,
      fallbackCode: "302",
      fullScore: inferMathFullScore(major.examMath),
      color: "#4f46e5",
    });
  }
  if (!isSubjectSkipped(major.examMajor)) {
    specs.push({
      category: "专业课",
      rawText: major.examMajor,
      fallbackCode: "800",
      fullScore: inferMajorFullScore(major.examMajor),
      color: "#059669",
    });
  }

  const totalFull = specs.reduce((acc, s) => acc + s.fullScore, 0) || 500;
  const cappedGoalTotal = Math.min(totalFull - 10, targetTotal);

  const nextSubjects: SubjectItem[] = specs.map((spec) => {
    const parsed = splitExamText(spec.rawText, spec.fallbackCode);
    const existing =
      currentStudyState.subjects.find(
        (s) => s.code === parsed.code || s.category === spec.category,
      ) ?? null;

    // 按满分占比分配目标分，并向上下限钳制在合理区间
    const proportionalTarget = Math.round((cappedGoalTotal * spec.fullScore) / totalFull);
    const clampedTarget = Math.max(
      Math.round(spec.fullScore * 0.58),
      Math.min(Math.round(spec.fullScore * 0.92), proportionalTarget),
    );

    const templateTopics = rule.topicsByCategory[spec.category] ?? [];
    const mergedTopics = mergeTopics(existing?.topics, templateTopics);

    return {
      id: existing?.id ?? generateId("sub"),
      code: parsed.code,
      name: parsed.name,
      category: spec.category,
      fullScore: spec.fullScore,
      targetScore: clampedTarget,
      stage: existing?.stage ?? "强化",
      color: existing?.color ?? spec.color,
      topics: mergedTopics,
      mockExams: existing?.mockExams ?? [],
    };
  });

  // 同步更新与目标院校绑定的里程碑（保留用户已完成与自定义节点）
  const goalPrefix = "【目标同步】";
  const retainedMilestones = currentStudyState.milestones.filter(
    (m) => !m.title.startsWith(goalPrefix),
  );
  const syllabusMilestone: ExamMilestone = {
    id: generateId("ms"),
    title: `${goalPrefix}核对 ${university.shortName} ${major.code} ${major.name} 最新招生简章与参考书`,
    date: currentStudyState.examTarget.date > today ? today : currentStudyState.examTarget.date,
    category: "复习里程碑",
    completed: false,
    note: `参考书/科目：${major.referenceBooks.slice(0, 120)}`,
  };
  const retestMilestone: ExamMilestone = {
    id: generateId("ms"),
    title: `${goalPrefix}准备 ${university.shortName} 复试专项（${major.retestSubjects.slice(0, 28)}）`,
    date: "2027-03-05",
    category: "复习里程碑",
    completed: false,
    note: `复试占比：${university.policy.scoreWeight}；差额比：${university.policy.retestRatio}`,
  };

  const nextMilestones = [...retainedMilestones, syllabusMilestone, retestMilestone];

  // 如开启自动重排今日时间块，保留已完成时段，其余按新科目权重重新生成
  let nextDailyBlocks = currentStudyState.dailyBlocks;
  if (regenerateTodayBlocks) {
    const completedToday = currentStudyState.dailyBlocks.filter(
      (b) => b.date === today && b.completed,
    );
    const otherDays = currentStudyState.dailyBlocks.filter((b) => b.date !== today);
    const generated = buildLocalDailySchedule({
      date: today,
      wakeTime: "07:30",
      sleepTime: "22:30",
      lunchBreakStart: "12:15",
      lunchBreakEnd: "13:45",
      intensity: "balanced",
      userNote: `目标 ${university.name} ${major.name}`,
      subjects: nextSubjects,
      tasks: currentStudyState.tasks,
      existingCompletedBlocks: completedToday,
      activeGoalInfo: `${university.shortName} · ${major.code} ${major.name}`,
    });
    nextDailyBlocks = [...otherDays, ...completedToday, ...generated.blocks];
  }

  const nextGoal: ActiveGoalLink = {
    universityId: university.id,
    majorId: major.id,
    safetyMargin,
    autoSyncEnabled: true,
    lastSyncedAt: today,
    syncedSignature: computeGoalSignature(university.id, major),
  };

  return {
    nextStudyState: {
      ...currentStudyState,
      subjects: nextSubjects,
      milestones: nextMilestones,
      dailyBlocks: nextDailyBlocks,
      activeGoal: nextGoal,
    },
    summaryMessage: `已联动「${university.shortName} · ${major.code} ${major.name}」更新 ${nextSubjects.length} 门科目目标分（目标总分 ${cappedGoalTotal}）与学习规划`,
  };
}

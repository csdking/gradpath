import type { Major, University } from "../types/university";
import type { QuestionBankPack, RemoteBankSource } from "../types/questionBank";

export const OFFICIAL_BANK_MANIFEST_URL = "https://csdking.github.io/gradpath/manifest.json";

export function resolveRemoteBankSources(sources?: RemoteBankSource[]): RemoteBankSource[] {
  if (sources !== undefined) return Array.isArray(sources) ? sources : [];
  return [{
    id: "gradpath-official",
    name: "研路官方开放题库",
    manifestUrl: OFFICIAL_BANK_MANIFEST_URL,
    enabled: true,
  }];
}

import { DEFAULT_INITIAL_EXAM_DATE, recentExamTargets, syncExamMilestones } from "../utils/examMilestones";
import type {
  ActiveGoalLink,
  AiConfig,
  ExamMilestone,
  ExamTarget,
  RetestPrepState,
  SearchConfig,
  StudyState,
  SyncConfig,
  UserProfile,
} from "../types/study";

export function getTodayStr(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysStr(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function createSeedExamTarget(): ExamTarget {
  return {
    label: "2027 考研",
    date: DEFAULT_INITIAL_EXAM_DATE,
  };
}

export function getLatestValidRetestScore<T extends { year: number; retestScore: number | null }>(stats: readonly T[]): T | null {
  return stats.reduce<T | null>((latest, stat) =>
    stat.retestScore != null && Number.isFinite(stat.retestScore) && (!latest || stat.year > latest.year) ? stat : latest, null);
}

type GoalSignatureMajor = Pick<Major, "id" | "examPolitics" | "examEnglish" | "examMath" | "examMajor" | "retestSubjects"> &
  Partial<Pick<Major, "code" | "name" | "referenceBooks" | "degreeType">> & {
    stats: Array<{ year: number; retestScore: number | null }>;
  };

type GoalSignatureUniversity = string | Pick<University, "id" | "name" | "shortName" | "policy">;

export function computeGoalSignature(university: GoalSignatureUniversity, major: GoalSignatureMajor, subjectSignature?: string): string {
  const subject = subjectSignature ?? computeGoalSubjectSignature(major);
  const school = typeof university === "string" ? [university] :
    [university.id, university.name, university.shortName, Object.entries(university.policy).sort(([a], [b]) => a.localeCompare(b))];
  return JSON.stringify([subject, school, major.id, major.code, major.name, major.referenceBooks, major.retestSubjects]);
}

export function computeGoalSubjectSignature(major: GoalSignatureMajor): string {
  return JSON.stringify([major.degreeType, major.examPolitics, major.examEnglish, major.examMath,
    major.examMajor, getLatestValidRetestScore(major.stats)?.retestScore ?? null]);
}

export function goalNeedsPlanSync(goal: ActiveGoalLink, university: GoalSignatureUniversity, major: GoalSignatureMajor): boolean {
  const current = computeGoalSignature(university, major);
  if (goal.syncedSubjectSignature) {
    try {
      const baseline: unknown = JSON.parse(goal.syncedSignature);
      if (Array.isArray(baseline) && typeof baseline[0] === "string") {
        return goal.syncedSubjectSignature !== computeGoalSubjectSignature(major)
          || computeGoalSignature(university, major, baseline[0]) !== goal.syncedSignature;
      }
    } catch {
      return true;
    }
  }
  return current !== goal.syncedSignature;
}

export function createSeedAiConfig(): AiConfig {
  return {
    enabled: false,
    providerLabel: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    apiKey: "",
  };
}

export const EBBINGHAUS_INTERVALS = [1, 2, 4, 7, 15, 30] as const;

export function calcNextReviewDate(stage: number, fromDateStr = getTodayStr()): string {
  const idx = Math.max(0, Math.min(EBBINGHAUS_INTERVALS.length - 1, stage));
  const days = EBBINGHAUS_INTERVALS[idx];
  const base = new Date(`${fromDateStr}T00:00:00`);
  if (Number.isNaN(base.getTime())) return addDaysStr(days);
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createDefaultUserProfile(): UserProfile {
  return {
    undergradSchool: "",
    undergradTier: "public_first",
    undergradMajor: "",
    gpaText: "",
    gpaRank: "top30",
    englishLevel: "cet4_pass",
    highlights: [],
    crossMajorMode: "same",
    targetMajorQuery: "",
    degreePreference: "either",
    studyModePreference: "full_time",
    mathPreference: "balanced_math2_self",
    preferredRegions: [],
    regionZonePreference: "a_first_b_safety",
    tuitionBudget: "medium",
    requireDormitory: false,
    acceptTransfer: "if_needed",
    acceptJointProgram: "yes",
    careerGoal: "employment",
    candidateStatus: "fresh_first",
    dailyHours: "5to8",
    prepStage: "强化",
    selfRatings: {
      politics: 3,
      english: 3,
      math: 3,
      major: 3,
    },
    riskPreference: "balanced",
    extraNotes: "",
    completedSteps: 0,
    updatedAt: "",
  };
}

export function createDefaultSearchConfig(): SearchConfig {
  return {
    provider: "github",
    providerLabel: "GitHub 开源考研库（免 Key）",
    endpoint: "https://api.github.com/search/repositories",
    apiKey: "",
    extraParam: "",
    maxResults: 12,
    onlyTrustedDefault: false,
    preferPdfDefault: false,
  };
}

function inferDefaultDeviceName(): string {
  if (typeof navigator === "undefined") return "研路桌面端";
  const ua = `${navigator.platform || ""} ${navigator.userAgent || ""}`;
  if (/Mac/i.test(ua)) return "Mac 研路端";
  if (/Win/i.test(ua)) return "Windows 研路端";
  if (/Linux/i.test(ua)) return "Linux 研路端";
  return "研路桌面端";
}

export function createDefaultSyncConfig(): SyncConfig {
  return {
    mode: "off",
    provider: "jianguoyun",
    webdavUrl: "https://dav.jianguoyun.com/dav/",
    webdavDir: "/GradPath",
    webdavUsername: "",
    webdavPassword: "",
    folderPath: "",
    deviceName: inferDefaultDeviceName(),
    autoPushOnChange: false,
    checkOnStartup: true,
    lastSyncedAt: "",
    lastSyncedRev: "",
    lastSyncedDirection: "",
  };
}

export function createSeedMilestones(): ExamMilestone[] {
  return [
    {
      id: "ms-1",
      title: "考研大纲发布 & 一轮基础收尾",
      date: "2026-09-10",
      category: "官方节点",
      completed: true,
      note: "核对目标院校专业课考纲与科目代码是否变更",
    },
    {
      id: "ms-2",
      title: "全国研究生招生网上预报名",
      date: "2026-09-24",
      category: "官方节点",
      completed: true,
      note: "确认学籍学历校验通过，核对报考点要求",
    },
    {
      id: "ms-3",
      title: "正式网上报名截止",
      date: "2026-10-28",
      category: "官方节点",
      completed: true,
      note: "完成缴费并保存报名号与最终确认信息表",
    },
    {
      id: "ms-4",
      title: "网上确认（核对照片与材料）",
      date: "2026-11-05",
      category: "官方节点",
      completed: true,
      note: "关注报考点公告，及时补充材料直到审核通过",
    },
    {
      id: "ms-5",
      title: "下载并打印《准考证》（多打印2份备用）",
      date: "2026-12-10",
      category: "官方节点",
      completed: false,
      note: "提前查看考点位置并预订考场附近住宿",
    },
    {
      id: "ms-6",
      title: "2027 全国硕士研究生招生考试初试",
      date: "2026-12-19",
      category: "官方节点",
      completed: false,
      note: "12月19日政治/外语，12月20日数学/专业课",
    },
    {
      id: "ms-7",
      title: "初试成绩公布 & 复试/机试冲刺准备",
      date: "2027-02-24",
      category: "复习里程碑",
      completed: false,
      note: "提前打磨简历、项目介绍与复试机试/专业面试",
    },
  ];
}

/** 通用全国考研官方时间节点（初始全部未勾选，由用户自主追踪） */
function createEmptyMilestones(target: ExamTarget): ExamMilestone[] {
  return syncExamMilestones(target, createSeedMilestones().map((m) => ({
    ...m,
    completed: false,
  })));
}

/** 全新安装首次启动的干净空白个人状态（无任何预设目标、假刷题记录或硬编码个人画像） */
export function createDefaultRetestPrepState(): RetestPrepState {
  return {
    disciplineKey: "",
    mentorContacts: [],
    mentorContactDeletions: {},
    adjustmentSlots: [],
    politicsScore: null,
    englishScore: null,
    pro1Score: null,
    pro2Score: null,
    mentorEmailDraft: "",
    selfIntroEnDraft: "",
    checklist: [
      {
        id: "rc-id-card",
        title: "身份证、准考证电子版与纸质备份",
        category: "资格证件",
        done: false,
        tip: "复试资格审查与报道必带，建议云盘+本地同时保存准考证 PDF。",
      },
      {
        id: "rc-transcript",
        title: "本科成绩单（加盖教务处红章）",
        category: "资格证件",
        done: false,
        tip: "往届生可联系本科学校档案馆或毕业院系开具；有挂科记录需准备诚恳复盘说明。",
      },
      {
        id: "rc-cet",
        title: "四六级成绩单 / 获奖证书 / 论文专利整理成 PDF",
        category: "资格证件",
        done: false,
        tip: "合并为 1 份不超过 10MB 的 PDF 个人能力附件，联系导师时随简历一并发送。",
      },
      {
        id: "rc-resume",
        title: "制作 1 页纸科研与项目经历简历",
        category: "联系导师",
        done: false,
        tip: "突出本科毕设、大创、竞赛、代码/实验技能与报考方向契合点，忌堆砌无关学生会头衔。",
      },
      {
        id: "rc-mentor-email",
        title: "检索目标院系官网导师研究方向并发送自荐邮件",
        category: "联系导师",
        done: false,
        tip: "出分后即可联系；严禁群发或写错老师姓名与研究方向。",
      },
      {
        id: "rc-en-intro",
        title: "背熟 1.5–2 分钟英文自我介绍与常规英文问答",
        category: "面试与专业课",
        done: false,
        tip: "重点准备家乡/本科院校、毕设内容、为何报考本校、读研规划 4 段式表达。",
      },
      {
        id: "rc-pro-retest",
        title: "完成目标专业复试笔试/机试与核心专业课梳理",
        category: "面试与专业课",
        done: false,
        tip: "对照目标院校复试科目大纲复习；工科重点练手写代码/实验设计，文科关注近年学术热点。",
      },
      {
        id: "rc-adj-plan",
        title: "准备 3-5 所 B 计划调剂备选院校与缺额关注清单",
        category: "调剂预案",
        done: false,
        tip: "擦线考生务必出分即建好调剂池，提前电话/邮件确认往年是否接收调剂及专业课要求。",
      },
    ],
  };
}

export function createEmptyStudyState(questionBanks: QuestionBankPack[] = []): StudyState {
  const today = new Date();
  const [current, next] = recentExamTargets(today);
  const examTarget = current.date === getTodayStr(today) ? next : current;
  return {
    subjects: [],
    archivedExamSubjects: [],
    materials: [],
    tasks: [],
    milestones: createEmptyMilestones(examTarget),
    examMilestoneDate: examTarget.date,
    focusStats: {
      todayDate: getTodayStr(),
      todayMinutes: 0,
      totalSessions: 0,
      totalMinutes: 0,
    },
    examTarget,
    dailyBlocks: [],
    focusHistory: {},
    focusMinutesBySubject: {},
    aiConfig: createSeedAiConfig(),
    activeGoal: null,
    mistakes: [],
    pastPapers: [],
    themeMode: "light",
    userProfile: createDefaultUserProfile(),
    recommendations: [],
    recommendationsUpdatedAt: "",
    questionBanks,
    questionAttempts: {},
    remoteBankSources: resolveRemoteBankSources(),
    searchConfig: createDefaultSearchConfig(),
    searchHistory: [],
    syncConfig: createDefaultSyncConfig(),
    retestPrep: createDefaultRetestPrepState(),
  };
}

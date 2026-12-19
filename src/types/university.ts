export type UniversityTag =
  | "985"
  | "211"
  | "双一流"
  | "34所自划线"
  | "双非强势"
  | "省属一本"
  | "公办本科";

export type RegionZone = "A区" | "B区";

export type TargetLevel = "none" | "reach" | "target" | "safety";

export type DegreeType = "学硕" | "专硕";

export type StudyMode = "全日制" | "非全日制" | "待核实";

export interface UniversityPolicy {
  /** 差额复试比例，例如 1:1.2 ~ 1:1.5 */
  retestRatio: string;
  /** 初复试成绩占比，例如 初试 60% + 复试 40% */
  scoreWeight: string;
  /** 学制与学费概览 */
  tuitionPolicy: string;
  /** 奖助学金政策 */
  scholarshipPolicy: string;
  /** 住宿政策（专硕/非全是否提供宿舍） */
  dormitoryPolicy: string;
  /** 调剂与一志愿保护政策 */
  transferPolicy: string;
  /** 跨考与同等学力要求 */
  crossMajorPolicy: string;
  /** 外语 / 四六级要求 */
  englishRequirement: string;
  /** 补充政策与个人调研备注 */
  specialNotes: string;
}

export interface AdmissionStat {
  id: string;
  majorId: string;
  year: number;
  /** 报考人数 */
  applicants: number | null;
  /** 统考拟录取人数 */
  admitted: number | null;
  /** 推免人数 */
  exemptAdmitted: number | null;
  /** 报录比（如 "8.6:1"） */
  applyAdmitRatio: string;
  /** 进复试人数 */
  retestEnterCount: number | null;
  /** 复试总分线 */
  retestScore: number | null;
  /** 拟录取最低分 */
  minAdmitScore: number | null;
  /** 拟录取平均分 */
  avgAdmitScore: number | null;
  /** 单科线，如 "政/英 55 · 数/专 85" */
  singleSubjectLine: string;
  /** 当年说明（扩招/缩招/压分情况等） */
  notes: string;
}

export interface Major {
  id: string;
  universityId: string;
  college: string;
  code: string;
  name: string;
  degreeType: DegreeType;
  studyMode: StudyMode;
  duration: string;
  tuition: string;
  examPolitics: string;
  examEnglish: string;
  examMath: string;
  examMajor: string;
  retestSubjects: string;
  referenceBooks: string;
  notes: string;
  stats: AdmissionStat[];
}

export interface University {
  id: string;
  name: string;
  shortName: string;
  province: string;
  city: string;
  regionZone: RegionZone;
  tags: UniversityTag[];
  targetLevel: TargetLevel;
  badgeColor: string;
  logoUrl?: string;
  officialUrl: string;
  admissionGuideUrl: string;
  policy: UniversityPolicy;
  majors: Major[];
  updatedAt: string;
}

export const UNIVERSITY_TAGS: UniversityTag[] = [
  "985",
  "211",
  "双一流",
  "34所自划线",
  "双非强势",
  "省属一本",
  "公办本科",
];

export const TARGET_LEVEL_META: Record<
  TargetLevel,
  { label: string; badgeClass: string; dotClass: string }
> = {
  target: {
    label: "目标一志愿",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dotClass: "bg-indigo-600",
  },
  reach: {
    label: "冲刺院校",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
  safety: {
    label: "保底稳妥",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  none: {
    label: "备选观察",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
    dotClass: "bg-slate-400",
  },
};

export const BADGE_COLORS = [
  "#4f46e5", // indigo
  "#0284c7", // sky
  "#059669", // emerald
  "#7c3aed", // violet
  "#d97706", // amber
  "#e11d48", // rose
];

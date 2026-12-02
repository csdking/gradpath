import {
  CHINA_UNIVERSITY_CATALOG,
  findCatalogUniversity,
  matchMajorRule,
  type CatalogUniversityEntry,
} from "../db/chinaUniversityCatalog";
import { findMajorDirectoryEntry } from "../db/majorDirectory";
import { matchMajorKnowledge } from "../db/majorKnowledgeBase";
import {
  doesUniversityOfferMajor,
  findSchoolMajorRecord,
  findUniversitiesOfferingMajor,
  type MajorStrengthLevel,
} from "../db/universityMajorDb";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import type {
  AiConfig,
  CandidateStatus,
  CareerGoal,
  CrossMajorMode,
  DailyStudyHours,
  DegreePreference,
  EnglishCertLevel,
  GpaRank,
  JointProgramPreference,
  MathPreference,
  PastPaperRecord,
  RecommendationTier,
  RegionZonePreference,
  RiskPreference,
  SchoolRecommendation,
  StudyModePreference,
  SubjectItem,
  TransferPreference,
  TuitionBudget,
  UndergradTier,
  UserProfile,
} from "../types/study";
import {
  BADGE_COLORS,
  type AdmissionStat,
  type DegreeType,
  type Major,
  type RegionZone,
  type StudyMode,
  type University,
  type UniversityTag,
} from "../types/university";
import { callAiJson, isAiReady } from "./aiClient";

export interface RegionGroupOption {
  id: string;
  label: string;
  subLabel: string;
  provinces: string[];
}

export const REGION_GROUPS: RegionGroupOption[] = [
  {
    id: "beijing_tianjin",
    label: "京津冀",
    subLabel: "北京 / 天津 / 河北",
    provinces: ["北京", "天津", "河北"],
  },
  {
    id: "yangtze",
    label: "长三角",
    subLabel: "上海 / 浙江 / 江苏 / 安徽",
    provinces: ["上海", "浙江", "江苏", "安徽"],
  },
  {
    id: "pearl_river",
    label: "珠三角",
    subLabel: "广东",
    provinces: ["广东"],
  },
  {
    id: "southwest",
    label: "川渝西南",
    subLabel: "四川 / 重庆",
    provinces: ["四川", "重庆"],
  },
  {
    id: "central",
    label: "两湖华中",
    subLabel: "湖北 / 湖南 / 河南 / 江西",
    provinces: ["湖北", "湖南", "河南", "江西"],
  },
  {
    id: "northwest",
    label: "西北",
    subLabel: "陕西",
    provinces: ["陕西"],
  },
  {
    id: "northeast",
    label: "东北",
    subLabel: "黑龙江 / 吉林 / 辽宁",
    provinces: ["黑龙江", "吉林", "辽宁"],
  },
  {
    id: "shandong_fujian",
    label: "山东与福建",
    subLabel: "山东 / 福建",
    provinces: ["山东", "福建"],
  },
  {
    id: "b_zone",
    label: "B区高性价比",
    subLabel: "甘肃 / 云南 / 广西 / 贵州",
    provinces: ["甘肃", "云南", "广西", "贵州", "新疆", "内蒙古", "宁夏", "青海", "西藏", "海南"],
  },
  {
    id: "any",
    label: "全国不限",
    subLabel: "优先按实力与专业匹配",
    provinces: [],
  },
];

export const UNDERGRAD_TIER_OPTIONS: Array<{
  value: UndergradTier;
  label: string;
  desc: string;
  baseScore: number;
}> = [
  { value: "c9", label: "顶尖 985 / C9", desc: "保研推免多、科研背景占优", baseScore: 90 },
  { value: "985", label: "普通 985", desc: "综合背景扎实、复试认可度高", baseScore: 84 },
  { value: "211", label: "211 / 双一流", desc: "学科基础好、冲985/保211均衡", baseScore: 76 },
  { value: "public_first", label: "公办一本 / 双非强势", desc: "最主流考研主力，需初试稳分", baseScore: 67 },
  { value: "second_private", label: "普通二本 / 民办本科", desc: "建议精选保护一志愿及公平院校", baseScore: 58 },
  { value: "college_upgrade", label: "专升本 / 同等学力", desc: "需重点避开歧视与同等学力加试限制", baseScore: 50 },
];

export const GPA_RANK_OPTIONS: Array<{ value: GpaRank; label: string; delta: number }> = [
  { value: "top10", label: "专业前 10%", delta: 8 },
  { value: "top30", label: "前 10% ~ 30%", delta: 5 },
  { value: "top50", label: "前 30% ~ 50%", delta: 2 },
  { value: "after50", label: "50% 以后 / 一般", delta: -2 },
];

export const ENGLISH_LEVEL_OPTIONS: Array<{
  value: EnglishCertLevel;
  label: string;
  score: number;
}> = [
  { value: "cet6_550", label: "六级 550+ / 雅思 6.5+", score: 92 },
  { value: "cet6_pass", label: "已过六级（425+）", score: 80 },
  { value: "cet4_500", label: "四级 500+（未过六级）", score: 68 },
  { value: "cet4_pass", label: "已过四级（425+）", score: 58 },
  { value: "no_cet4", label: "暂未过四级", score: 42 },
];

export const HIGHLIGHT_OPTIONS = [
  "国省级竞赛获奖",
  "科研论文 / 专利 / 大创",
  "名企/大厂对口实习",
  "跨学科辅修 / 双学位",
  "学生骨干 / 奖学金",
];

export const CROSS_MAJOR_OPTIONS: Array<{ value: CrossMajorMode; label: string; desc: string }> = [
  { value: "same", label: "本专业深造", desc: "专业课上手快，复试认可度高" },
  { value: "related", label: "相近微跨", desc: "如电子/通信/自动化互跨计算机" },
  { value: "cross", label: "跨学科跨考", desc: "需避开严苛加试或明确不收跨考院校" },
];

export const DEGREE_PREF_OPTIONS: Array<{ value: DegreePreference; label: string }> = [
  { value: "professional", label: "专硕优先（重实践/就业）" },
  { value: "academic", label: "学硕优先（重科研/读博）" },
  { value: "either", label: "学硕专硕均可" },
];

export const STUDY_MODE_PREF_OPTIONS: Array<{ value: StudyModePreference; label: string }> = [
  { value: "full_time", label: "全日制" },
  { value: "part_time", label: "非全日制（在职友好）" },
  { value: "either", label: "全日制 / 非全均可" },
];

export const MATH_PREF_OPTIONS: Array<{
  value: MathPreference;
  label: string;
  desc: string;
}> = [
  { value: "hardcore_math1_408", label: "可拼数一 / 408 硬核组合", desc: "名校通吃、调剂面最广" },
  { value: "balanced_math2_self", label: "偏好数二 / 自命题 / 数三", desc: "性价比高、更易控制单科风险" },
  { value: "avoid_math", label: "尽量不考数学", desc: "适合文史法教管或无高数背景" },
];

export const REGION_ZONE_OPTIONS: Array<{ value: RegionZonePreference; label: string }> = [
  { value: "a_only", label: "仅考虑 A 区" },
  { value: "a_first_b_safety", label: "A 区为主，保底可接受 B 区" },
  { value: "b_preferred", label: "优先 B 区稳妥上岸" },
];

export const TUITION_BUDGET_OPTIONS: Array<{ value: TuitionBudget; label: string }> = [
  { value: "low", label: "低学费优先（≤1.2万/年）" },
  { value: "medium", label: "中等可接受（1.2~3万/年）" },
  { value: "flexible", label: "预算充足（专硕高学费/联培亦可）" },
];

export const TRANSFER_PREF_OPTIONS: Array<{
  value: TransferPreference;
  label: string;
  desc: string;
}> = [
  { value: "no", label: "不接受调剂", desc: "坚定一志愿，非目标不读，更重视一志愿保护与命中率" },
  { value: "if_needed", label: "仅失利时保底考虑", desc: "优先一志愿稳妥上岸，必要时保留统考科目调剂余地" },
  { value: "open", label: "积极接受调剂", desc: "先保上岸再求发展，建议优先选统考科目匹配度高的学校" },
];

export const JOINT_PROGRAM_PREF_OPTIONS: Array<{
  value: JointProgramPreference;
  label: string;
  desc: string;
}> = [
  { value: "no", label: "不接受异地/联合培养", desc: "只考虑校本部独立培养" },
  { value: "yes", label: "可接受合理联培/异地院", desc: "扩大名校择校池，提升同分性价比" },
  { value: "prefer_industry", label: "偏好产教融合/异地研究院", desc: "看重奖助、联合课题或大厂实习基地" },
];

export const CAREER_GOAL_OPTIONS: Array<{ value: CareerGoal; label: string }> = [
  { value: "employment", label: "高薪就业 / 技术研发" },
  { value: "phd", label: "继续读博 / 学术科研" },
  { value: "civil_service", label: "考公 / 选调生 / 体制内" },
];

export const CANDIDATE_STATUS_OPTIONS: Array<{
  value: CandidateStatus;
  label: string;
  delta: number;
}> = [
  { value: "fresh_first", label: "应届一战", delta: 4 },
  { value: "second_fulltime", label: "二战全职", delta: 6 },
  { value: "working", label: "在职备考", delta: -6 },
];

export const DAILY_HOURS_OPTIONS: Array<{
  value: DailyStudyHours;
  label: string;
  score: number;
}> = [
  { value: "lt3", label: "3 小时以下", score: 45 },
  { value: "3to5", label: "3 ~ 5 小时", score: 65 },
  { value: "5to8", label: "5 ~ 8 小时", score: 82 },
  { value: "gt8", label: "8 小时以上", score: 94 },
];

export const RISK_PREF_OPTIONS: Array<{ value: RiskPreference; label: string; desc: string }> = [
  { value: "aggressive", label: "敢拼冲名校", desc: "冲刺与目标档位偏积极" },
  { value: "balanced", label: "冲稳保均衡", desc: "最稳健的三梯队组合" },
  { value: "conservative", label: "一战稳上岸优先", desc: "更看重上岸把握与稳妥保底" },
];

export const RECOMMENDATION_TIER_META: Record<
  RecommendationTier,
  { label: string; shortLabel: string; badgeClass: string; borderClass: string }
> = {
  reach: {
    label: "冲刺梯队",
    shortLabel: "冲刺",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    borderClass: "border-rose-200/80",
  },
  target: {
    label: "稳妥目标梯队",
    shortLabel: "目标",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    borderClass: "border-indigo-200/80",
  },
  safety: {
    label: "保底稳妥梯队",
    shortLabel: "保底",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    borderClass: "border-emerald-200/80",
  },
};

// 常见具有代表性异地研究院 / 产教融合联合培养项目的高校名单（用于标签与理由辅助说明）
const JOINT_FRIENDLY_SCHOOLS = new Set([
  "清华大学",
  "北京大学",
  "浙江大学",
  "哈尔滨工业大学",
  "上海交通大学",
  "复旦大学",
  "华中科技大学",
  "电子科技大学",
  "北京航空航天大学",
  "西安电子科技大学",
  "北京邮电大学",
  "南京大学",
  "东南大学",
  "中山大学",
  "深圳大学",
  "南方科技大学",
  "中国科学技术大学",
  "天津大学",
  "大连理工大学",
  "重庆大学",
  "西北工业大学",
]);

const FIRST_CHOICE_FRIENDLY_SCHOOLS = new Set([
  "苏州大学",
  "杭州电子科技大学",
  "南京邮电大学",
  "浙江工业大学",
  "深圳大学",
  "广东工业大学",
  "重庆邮电大学",
  "上海理工大学",
  "昆明理工大学",
  "燕山大学",
  "云南大学",
  "广西大学",
  "贵州大学",
  "南昌大学",
  "南京航空航天大学",
  "合肥工业大学",
  "武汉理工大学",
  "西南交通大学",
]);

export interface CandidateEvaluation {
  overallScore: number;
  dimensions: Array<{ label: string; score: number }>;
  positionTitle: string;
  diagnosis: string;
  localTestSummary: string | null;
}

export function evaluateCandidateProfile(
  profile: UserProfile,
  subjects: SubjectItem[],
  pastPapers: PastPaperRecord[],
): CandidateEvaluation {
  const tierMeta =
    UNDERGRAD_TIER_OPTIONS.find((o) => o.value === profile.undergradTier) ??
    UNDERGRAD_TIER_OPTIONS[3];
  const gpaMeta =
    GPA_RANK_OPTIONS.find((o) => o.value === profile.gpaRank) ?? GPA_RANK_OPTIONS[1];
  const engMeta =
    ENGLISH_LEVEL_OPTIONS.find((o) => o.value === profile.englishLevel) ??
    ENGLISH_LEVEL_OPTIONS[3];
  const statusMeta =
    CANDIDATE_STATUS_OPTIONS.find((o) => o.value === profile.candidateStatus) ??
    CANDIDATE_STATUS_OPTIONS[0];
  const hoursMeta =
    DAILY_HOURS_OPTIONS.find((o) => o.value === profile.dailyHours) ??
    DAILY_HOURS_OPTIONS[2];

  const highlightBonus = Math.min(10, profile.highlights.length * 3);
  const undergradScore = Math.min(100, Math.max(40, tierMeta.baseScore + gpaMeta.delta + highlightBonus));

  const englishRatingScore = profile.selfRatings.english * 20;
  const englishScore = Math.round(engMeta.score * 0.55 + englishRatingScore * 0.45);

  const mathRatingScore = profile.selfRatings.math * 20;
  const majorRatingScore = profile.selfRatings.major * 20;
  let coreSubjectScore = Math.round(mathRatingScore * 0.52 + majorRatingScore * 0.48);
  if (profile.crossMajorMode === "cross") {
    coreSubjectScore = Math.max(35, coreSubjectScore - 7);
  } else if (profile.crossMajorMode === "related") {
    coreSubjectScore = Math.max(40, coreSubjectScore - 2);
  }

  // 融入已有模考与历年真题得分率
  const allMocks = subjects.flatMap((s) =>
    s.mockExams.map((m) => (m.fullScore > 0 ? (m.score / m.fullScore) * 100 : 0)),
  );
  const allPapers = pastPapers.map((p) =>
    p.fullScore > 0 ? (p.score / p.fullScore) * 100 : 0,
  );
  const scoreRates = [...allMocks, ...allPapers].filter((v) => v > 0);
  let localTestSummary: string | null = null;
  if (scoreRates.length > 0) {
    const avgRate = Math.round(
      scoreRates.reduce((acc, v) => acc + v, 0) / scoreRates.length,
    );
    localTestSummary = `已结合本机 ${scoreRates.length} 场模考/真题（平均得分率 ${avgRate}%）校准`;
    coreSubjectScore = Math.round(coreSubjectScore * 0.72 + avgRate * 0.28);
  }

  const stageBonus =
    profile.prepStage === "冲刺"
      ? 6
      : profile.prepStage === "真题"
        ? 4
        : profile.prepStage === "强化"
          ? 2
          : 0;
  const politicsScore = profile.selfRatings.politics * 20;
  const prepScore = Math.min(
    100,
    Math.max(35, Math.round(hoursMeta.score * 0.65 + politicsScore * 0.2 + stageBonus + statusMeta.delta)),
  );

  const overallScore = Math.round(
    undergradScore * 0.26 +
      englishScore * 0.2 +
      coreSubjectScore * 0.34 +
      prepScore * 0.2,
  );

  let positionTitle = "稳中求进 · 211/强势双非主力冲击";
  let diagnosis =
    "你的基础较为均衡，建议主攻意向区域内性价比高的 211 / 双一流或强学科专业，配合 1~2 所保底校拉开梯度。";

  if (overallScore >= 82) {
    positionTitle = "强基冲刺型 · 具备冲击顶尖 985 / C9 潜质";
    diagnosis =
      "本科背景或单科实力突出，可大胆将顶尖 985 设为冲刺梯队，同时配齐 34 所中游 985 作为稳妥一志愿。";
  } else if (overallScore >= 72) {
    positionTitle = "骨干竞争型 · 重点锁定 985 中下游与强 211";
    diagnosis =
      "整体竞争力处于中上水平，若数学和专业课能稳定高分，完全有机会拿下热门城市强 211 或 985 专硕/联培方向。";
  } else if (overallScore < 60) {
    positionTitle = "稳妥上岸导向 · 精选高性价比学科强校";
    diagnosis =
      "建议优先把控数学/专业课难度与一志愿保护度，适当考虑热门省会双非强校、联培项目或 B 区 211 确保一次上岸。";
  }

  if (profile.acceptTransfer === "no") {
    diagnosis += "（你已选择不接受调剂，系统已优先提高目标与保底档的一志愿命中率权重。）";
  }

  return {
    overallScore,
    dimensions: [
      { label: "本科资历", score: undergradScore },
      { label: "外语水平", score: englishScore },
      { label: "数专硬实力", score: coreSubjectScore },
      { label: "备考投入度", score: prepScore },
    ],
    positionTitle,
    diagnosis,
    localTestSummary,
  };
}

function getSelectedProvinceSet(preferredRegions: string[]): Set<string> | null {
  if (preferredRegions.length === 0 || preferredRegions.includes("any")) {
    return null;
  }
  const set = new Set<string>();
  for (const rId of preferredRegions) {
    const found = REGION_GROUPS.find((g) => g.id === rId);
    if (found) {
      found.provinces.forEach((p) => set.add(p));
    }
  }
  return set.size > 0 ? set : null;
}

function calcSchoolDifficulty(entry: CatalogUniversityEntry): number {
  let diff = 56;
  if (entry.tags.includes("34所自划线")) diff += 22;
  else if (entry.tags.includes("985")) diff += 18;
  else if (entry.tags.includes("211")) diff += 11;
  else if (entry.tags.includes("双一流")) diff += 6;
  else if (entry.tags.includes("双非强势")) diff += 2;
  else if (entry.tags.includes("省属一本")) diff += 0;
  else if (entry.tags.includes("公办本科")) diff -= 4;

  if (["清华", "北大", "上交", "复旦", "浙大", "中科大", "南大", "人大"].includes(entry.shortName)) {
    diff += 9;
  } else if (["北京", "上海", "杭州", "南京", "深圳", "广州", "武汉", "成都"].includes(entry.city)) {
    diff += 3;
  }
  if (entry.regionZone === "B区") {
    diff -= 11;
  }
  return Math.min(96, Math.max(44, diff));
}

function inferExamCombo(
  profile: UserProfile,
  entry: CatalogUniversityEntry,
  tier: RecommendationTier,
): {
  majorCode: string;
  majorName: string;
  college: string;
  degreeType: DegreeType;
  studyMode: StudyMode;
  examPolitics: string;
  examEnglish: string;
  examMath: string;
  examMajor: string;
  referenceBooks: string;
  featureNote?: string;
  strengthLevel?: MajorStrengthLevel;
  isExactRecord?: boolean;
  estimatedRetestScore: number;
  estimatedScoreRange: string;
} {
  const preferredDegree: DegreeType | undefined =
    profile.degreePreference === "academic"
      ? "学硕"
      : profile.degreePreference === "professional"
        ? "专硕"
        : tier === "reach" && profile.careerGoal === "phd"
          ? "学硕"
          : "专硕";

  const targetQuery = profile.targetMajorQuery || "计算机技术";
  const schoolRecord = findSchoolMajorRecord(entry.name, targetQuery, preferredDegree);
  const rule = matchMajorRule(targetQuery, preferredDegree);
  const studyMode: StudyMode =
    profile.studyModePreference === "part_time" ? "非全日制" : "全日制";

  let majorCode = schoolRecord?.majorCode ?? rule.code;
  let majorName = schoolRecord?.majorName ?? rule.name;
  const degreeType = schoolRecord?.degreeType ?? rule.degreeType;
  let examPolitics = schoolRecord?.examPolitics ?? rule.examPolitics;
  let examEnglish = schoolRecord?.examEnglish ?? rule.examEnglish;
  let examMath = schoolRecord?.examMath ?? rule.examMath;
  let examMajor = schoolRecord?.examMajor ?? rule.examMajor;
  let college = schoolRecord?.college ?? rule.college;
  const referenceBooks = schoolRecord?.referenceBooks ?? rule.referenceBooks;

  const isTopTier = entry.tags.includes("34所自划线") || entry.tags.includes("985");
  const takesMathExam =
    (examMath.includes("数学（") ||
      examMath.includes("301") ||
      examMath.includes("302") ||
      examMath.includes("303")) &&
    !examMath.includes("不考数学");

  if (!schoolRecord?.isExact) {
    if (profile.mathPreference === "hardcore_math1_408" && takesMathExam) {
      if (examMath.includes("数学（二）")) examMath = "301 数学（一）";
      if (majorCode.startsWith("0854") || majorCode.startsWith("0812")) {
        examMajor = "408 计算机学科专业基础";
      }
    } else if (profile.mathPreference === "balanced_math2_self" && !isTopTier) {
      if (majorCode.startsWith("0854") && !entry.tags.includes("34所自划线")) {
        examMajor =
          tier === "safety"
            ? "8xx 数据结构与程序设计（自命题）"
            : examMajor;
      }
    }
  }

  if (
    (profile.acceptJointProgram === "prefer_industry" ||
      (profile.acceptJointProgram === "yes" && tier === "reach")) &&
    JOINT_FRIENDLY_SCHOOLS.has(entry.name)
  ) {
    college = `${college} / 异地研究院联合培养`;
  }

  const baseScore = schoolRecord?.estimatedRetestScore ?? (() => {
    const diff = calcSchoolDifficulty(entry);
    const shift = Math.round((diff - 68) * 1.15);
    return rule.baseRetestScore + shift;
  })();

  let extraShift = 0;
  if (studyMode === "非全日制") extraShift -= 16;
  if (
    profile.acceptJointProgram !== "no" &&
    JOINT_FRIENDLY_SCHOOLS.has(entry.name) &&
    tier === "reach"
  ) {
    extraShift -= 6;
  }
  const estimatedRetestScore = Math.max(200, Math.min(415, baseScore + extraShift));
  const estimatedScoreRange = `${estimatedRetestScore - 6} ~ ${estimatedRetestScore + 12}`;

  return {
    majorCode,
    majorName,
    college,
    degreeType,
    studyMode,
    examPolitics,
    examEnglish,
    examMath,
    examMajor,
    referenceBooks,
    featureNote: schoolRecord?.featureNote,
    strengthLevel: schoolRecord?.strengthLevel,
    isExactRecord: schoolRecord?.isExact,
    estimatedRetestScore,
    estimatedScoreRange,
  };
}

export function generateOfflineRecommendations(
  profile: UserProfile,
  subjects: SubjectItem[],
  pastPapers: PastPaperRecord[],
): { recommendations: SchoolRecommendation[]; evaluation: CandidateEvaluation } {
  const evaluation = evaluateCandidateProfile(profile, subjects, pastPapers);
  const provinceSet = getSelectedProvinceSet(profile.preferredRegions);

  const riskShift =
    profile.riskPreference === "aggressive"
      ? 5
      : profile.riskPreference === "conservative"
        ? -5
        : 0;
  const effectiveAbility = evaluation.overallScore + riskShift;

  interface ScoredEntry {
    entry: CatalogUniversityEntry;
    difficulty: number;
    gap: number;
    inPreferredRegion: boolean;
    fitScore: number;
  }

  const targetQuery = profile.targetMajorQuery || "085404 计算机技术";
  const zoneFiltered = CHINA_UNIVERSITY_CATALOG.filter((entry) => {
    if (profile.regionZonePreference === "a_only" && entry.regionZone === "B区") {
      return false;
    }
    return true;
  });
  const majorMatchedPool = zoneFiltered.filter((entry) =>
    doesUniversityOfferMajor(entry.name, targetQuery),
  );
  const candidateCatalog =
    majorMatchedPool.length >= 6 ? majorMatchedPool : zoneFiltered;

  const pool: ScoredEntry[] = candidateCatalog.map((entry) => {
    const difficulty = calcSchoolDifficulty(entry);
    const gap = difficulty - effectiveAbility;
    const inPreferredRegion = provinceSet ? provinceSet.has(entry.province) : true;
    const schoolRecord = findSchoolMajorRecord(entry.name, targetQuery);

    let fitScore = 74;
    if (inPreferredRegion) fitScore += 13;
    if (schoolRecord?.isExact) fitScore += 6;
    if (schoolRecord?.strengthLevel === "王牌A+") fitScore += 5;
    else if (schoolRecord?.strengthLevel === "学科强势") fitScore += 2;
    if (profile.regionZonePreference === "b_preferred" && entry.regionZone === "B区") {
      fitScore += 12;
    }
    if (
      profile.acceptJointProgram !== "no" &&
      JOINT_FRIENDLY_SCHOOLS.has(entry.name)
    ) {
      fitScore += profile.acceptJointProgram === "prefer_industry" ? 6 : 3;
    }
    if (
      profile.acceptTransfer === "no" &&
      FIRST_CHOICE_FRIENDLY_SCHOOLS.has(entry.name)
    ) {
      fitScore += 6;
    }
    // 本科学校本身在池中微调避免无意义推荐同校降档保底
    if (
      profile.undergradSchool.trim() &&
      entry.name === profile.undergradSchool.trim()
    ) {
      fitScore -= 3;
    }
    fitScore = Math.min(98, Math.max(55, fitScore - Math.round(Math.abs(gap) * 0.35)));

    return {
      entry,
      difficulty,
      gap,
      inPreferredRegion,
      fitScore,
    };
  });

  const usedNames = new Set<string>();

  const pickForTier = (
    tier: RecommendationTier,
    count: number,
    minGap: number,
    maxGap: number,
  ): ScoredEntry[] => {
    const idealMid = (minGap + maxGap) / 2;
    const rankCandidates = (list: ScoredEntry[]) =>
      [...list].sort((a, b) => {
        if (a.inPreferredRegion !== b.inPreferredRegion) {
          return a.inPreferredRegion ? -1 : 1;
        }
        const aDist = Math.abs(a.gap - idealMid);
        const bDist = Math.abs(b.gap - idealMid);
        return b.fitScore - a.fitScore - (bDist - aDist) * 0.8;
      });

    const primary = rankCandidates(
      pool.filter(
        (item) =>
          !usedNames.has(item.entry.name) &&
          item.gap >= minGap &&
          item.gap <= maxGap &&
          (tier !== "safety" || item.entry.shortName !== "清华"),
      ),
    );

    const chosen: ScoredEntry[] = [];
    for (const item of primary) {
      if (chosen.length >= count) break;
      usedNames.add(item.entry.name);
      chosen.push(item);
    }

    // 区间内不足时平滑放宽 gap 约束补齐，优先意向区域
    if (chosen.length < count) {
      const relaxed = rankCandidates(
        pool.filter((item) => !usedNames.has(item.entry.name)),
      ).sort((a, b) => {
        if (a.inPreferredRegion !== b.inPreferredRegion) {
          return a.inPreferredRegion ? -1 : 1;
        }
        return Math.abs(a.gap - idealMid) - Math.abs(b.gap - idealMid);
      });

      for (const item of relaxed) {
        if (chosen.length >= count) break;
        usedNames.add(item.entry.name);
        chosen.push(item);
      }
    }
    return chosen;
  };

  const reachCount = profile.riskPreference === "aggressive" ? 4 : 3;
  const safetyCount = profile.riskPreference === "conservative" ? 4 : 3;
  const targetCount = profile.riskPreference === "balanced" ? 4 : 3;

  const reachItems = pickForTier("reach", reachCount, 7, 32);
  const targetItems = pickForTier("target", targetCount, -7, 7);
  const safetyItems = pickForTier("safety", safetyCount, -36, -7);

  const combined: Array<{ tier: RecommendationTier; item: ScoredEntry }> = [
    ...reachItems.map((item) => ({ tier: "reach" as const, item })),
    ...targetItems.map((item) => ({ tier: "target" as const, item })),
    ...safetyItems.map((item) => ({ tier: "safety" as const, item })),
  ];

  const recommendations: SchoolRecommendation[] = combined.map(({ tier, item }) => {
    const { entry, inPreferredRegion, fitScore } = item;
    const combo = inferExamCombo(profile, entry, tier);
    const examSummary = `${combo.examMath.split(" ")[0]} + ${combo.examEnglish.split(" ")[0]} + ${combo.examMajor.split(" ")[0]}`;

    const specialBadges: string[] = [];
    if (inPreferredRegion && provinceSet) specialBadges.push("意向区域");
    if (!inPreferredRegion && provinceSet) specialBadges.push("区域拓展参考");
    if (FIRST_CHOICE_FRIENDLY_SCHOOLS.has(entry.name)) specialBadges.push("保护一志愿");
    if (profile.acceptJointProgram !== "no" && JOINT_FRIENDLY_SCHOOLS.has(entry.name)) {
      specialBadges.push("支持联培/异地院");
    }
    if (entry.regionZone === "B区") specialBadges.push("B区国家线");
    if (combo.examMath.includes("不考数学")) specialBadges.push("不考数学");
    if (combo.examMajor.includes("408") && profile.acceptTransfer !== "no") {
      specialBadges.push("408调剂友好");
    }

    const reasons: string[] = [];
    if (combo.isExactRecord && combo.featureNote) {
      reasons.push(
        `【${combo.strengthLevel || "校库档案"} · ${combo.majorCode}】${combo.featureNote}`,
      );
    } else if (combo.strengthLevel === "学科强势") {
      reasons.push(
        `该专业属于 ${entry.shortName} 的优势学科群，初试考「${combo.examMajor.split("（")[0]}」，学科认可度高。`,
      );
    }

    if (inPreferredRegion && provinceSet) {
      reasons.push(`位于你的意向区域（${entry.province} · ${entry.city}），实习与地域人脉契合度高。`);
    } else if (provinceSet) {
      reasons.push(`跨区高匹配拓展（${entry.province} · ${entry.city}），与你当前实力分数段高度贴合。`);
    } else {
      reasons.push(`区位与性价比兼备（${entry.province} · ${entry.city}），属于当前梯度优质选择。`);
    }

    if (tier === "reach") {
      reasons.push(
        `综合评估分（${evaluation.overallScore}分）具备冲刺空间，重点攻克「${combo.examMajor.split(" ")[0]}」即可冲击 ${combo.estimatedScoreRange} 分线。`,
      );
    } else if (tier === "target") {
      reasons.push(
        `与你背景（${entry.tags.slice(0, 2).join("/")}梯队）高度对位，初试稳住 ${combo.estimatedScoreRange} 分上岸概率较高。`,
      );
    } else {
      reasons.push(
        `报考门槛更友好，${FIRST_CHOICE_FRIENDLY_SCHOOLS.has(entry.name) ? "往年保护一志愿口碑好，" : ""}适合作为稳妥兜底。`,
      );
    }

    if (profile.acceptJointProgram !== "no" && JOINT_FRIENDLY_SCHOOLS.has(entry.name)) {
      reasons.push(
        profile.acceptJointProgram === "prefer_industry"
          ? "设有异地研究院/产教融合联合培养专项，与你的联培偏好高度契合。"
          : "若校本部分数线上涨，可关注其异地研究院或联培专项降低竞争。",
      );
    } else if (profile.acceptTransfer === "open" && combo.examMajor.includes("408")) {
      reasons.push("初试采用 408 全国统考，万一需调剂时全工学通用性最强。");
    }

    const risks: string[] = [];
    if (
      (profile.undergradTier === "second_private" || profile.undergradTier === "college_upgrade") &&
      (entry.tags.includes("34所自划线") || entry.tags.includes("985"))
    ) {
      risks.push("顶尖院校复试重视科研竞赛与本科课程基础，需尽早准备项目作品集或提前联系导师。");
    }
    if (profile.acceptTransfer === "no" && tier === "reach") {
      risks.push("你已设定不接受调剂，冲刺该校请务必紧盯下半年模考是否稳定达标，10月网报前果断定档。");
    }
    if (profile.requireDormitory && combo.degreeType === "专硕" && entry.tags.includes("985")) {
      risks.push("部分一线城市 985 专硕不提供校内宿舍或实行异地园区住宿，报名前请核对当年招生简章。");
    }
    if (profile.crossMajorMode === "cross") {
      risks.push("跨考需核对目标院系最新专业目录是否限制跨专业报考或复试加试科目。");
    }
    const comboTakesMath =
      (combo.examMath.includes("数学（") ||
        combo.examMath.includes("301") ||
        combo.examMath.includes("302") ||
        combo.examMath.includes("303")) &&
      !combo.examMath.includes("不考数学");
    if (profile.mathPreference === "avoid_math" && comboTakesMath) {
      risks.push("当前意向专业默认考察数学，若想完全避开数学建议切至法硕/教育/MPAcc 等方向。");
    }
    if (risks.length === 0) {
      risks.push("近年报考热度略有波动，请于 9 月中旬对照目标学院最新硕士招生专业目录核对参考书目与统考代码。");
    }

    const difficultyLabel =
      tier === "reach" ? "难度较高 · 建议冲刺" : tier === "target" ? "难度适中 · 匹配主力" : "稳妥友好 · 适合保底";

    return {
      id: generateId("rec"),
      tier,
      universityName: entry.name,
      shortName: entry.shortName,
      province: entry.province,
      city: entry.city,
      regionZone: entry.regionZone,
      tags: entry.tags,
      logoUrl: entry.logoUrl,
      badgeColor: entry.badgeColor,
      officialUrl: entry.officialUrl,
      admissionGuideUrl: entry.admissionGuideUrl,
      majorCode: combo.majorCode,
      majorName: combo.majorName,
      college: combo.college,
      degreeType: combo.degreeType,
      studyMode: combo.studyMode,
      examPolitics: combo.examPolitics,
      examEnglish: combo.examEnglish,
      examMath: combo.examMath,
      examMajor: combo.examMajor,
      examSummary,
      referenceBooks: combo.referenceBooks,
      estimatedScoreRange: combo.estimatedScoreRange,
      estimatedRetestScore: combo.estimatedRetestScore,
      matchScore: fitScore,
      difficultyLabel,
      reasons: reasons.slice(0, 3),
      risks: risks.slice(0, 2),
      specialBadges: specialBadges.slice(0, 4),
      inPreferredRegion,
      source: "offline",
    };
  });

  return { recommendations, evaluation };
}

interface AiRecommendationPayload {
  recommendations?: Array<{
    tier?: RecommendationTier;
    universityName?: string;
    province?: string;
    city?: string;
    regionZone?: RegionZone;
    tags?: UniversityTag[];
    majorCode?: string;
    majorName?: string;
    college?: string;
    degreeType?: DegreeType;
    studyMode?: StudyMode;
    examPolitics?: string;
    examEnglish?: string;
    examMath?: string;
    examMajor?: string;
    estimatedScoreRange?: string;
    estimatedRetestScore?: number;
    matchScore?: number;
    difficultyLabel?: string;
    reasons?: string[];
    risks?: string[];
    specialBadges?: string[];
  }>;
}

export async function generateSchoolRecommendations({
  profile,
  aiConfig,
  subjects,
  pastPapers,
  preferAi,
}: {
  profile: UserProfile;
  aiConfig: AiConfig;
  subjects: SubjectItem[];
  pastPapers: PastPaperRecord[];
  preferAi: boolean;
}): Promise<{
  recommendations: SchoolRecommendation[];
  evaluation: CandidateEvaluation;
  engine: "offline" | "ai";
  warnings: string[];
}> {
  const offline = generateOfflineRecommendations(profile, subjects, pastPapers);
  if (!preferAi || !isAiReady(aiConfig)) {
    return {
      recommendations: offline.recommendations,
      evaluation: offline.evaluation,
      engine: "offline",
      warnings: [],
    };
  }

  const tierLabel =
    UNDERGRAD_TIER_OPTIONS.find((o) => o.value === profile.undergradTier)?.label ??
    profile.undergradTier;
  const engLabel =
    ENGLISH_LEVEL_OPTIONS.find((o) => o.value === profile.englishLevel)?.label ??
    profile.englishLevel;
  const transferLabel =
    TRANSFER_PREF_OPTIONS.find((o) => o.value === profile.acceptTransfer)?.label ??
    profile.acceptTransfer;
  const jointLabel =
    JOINT_PROGRAM_PREF_OPTIONS.find((o) => o.value === profile.acceptJointProgram)?.label ??
    profile.acceptJointProgram;
  const regionLabels = profile.preferredRegions
    .map((id) => REGION_GROUPS.find((g) => g.id === id)?.label ?? id)
    .join("、");

  const systemPrompt =
    "你是中国考研择校与规划专家。请严格依据考生完整背景输出 JSON 对象，不要包含额外解释文本。";

  const userPrompt = `请为以下考研同学推荐 9~12 个覆盖「冲刺(reach) 3~4个」「目标(target) 3~4个」「保底(safety) 3~4个」的【院校 + 专业组】组合：
【考生画像】
- 本科院校：${profile.undergradSchool || "未填"}（层次：${tierLabel}）
- 本科专业与排名：${profile.undergradMajor || "未填"} · GPA/排名：${profile.gpaText || "未填"} (${profile.gpaRank})
- 外语水平：${engLabel}；背景加分：${profile.highlights.join("、") || "无"}
- 报考方式：${profile.crossMajorMode}；意向专业：${profile.targetMajorQuery || "待定"}
- 学位/学习方式偏好：${profile.degreePreference} / ${profile.studyModePreference}；数学偏好：${profile.mathPreference}
- 意向区域：${regionLabels || "全国不限"}；分区策略：${profile.regionZonePreference}
- 学费预算：${profile.tuitionBudget}；住宿要求：${profile.requireDormitory ? "需要校内宿舍" : "可灵活解决"}
- 是否接受调剂：${transferLabel}
- 是否接受联合培养/异地研究院：${jointLabel}
- 发展导向：${profile.careerGoal}；风险偏好：${profile.riskPreference}
- 考生身份与投入：${profile.candidateStatus} · 日均 ${profile.dailyHours} · 当前阶段 ${profile.prepStage}
- 四科自评(1-5)：政治${profile.selfRatings.politics}、英语${profile.selfRatings.english}、数学${profile.selfRatings.math}、专业课${profile.selfRatings.major}
- 本地模考/真题校准确认：${offline.evaluation.localTestSummary || "暂无模考记录"}
- 补充诉求：${profile.extraNotes || "无"}

请返回严格 JSON：
{
  "recommendations": [
    {
      "tier": "reach | target | safety",
      "universityName": "中国大陆真实存在高校全称",
      "province": "省份",
      "city": "城市",
      "regionZone": "A区 | B区",
      "tags": ["985", "211", "双一流", "34所自划线", "双非强势"],
      "majorCode": "6位专业代码",
      "majorName": "专业或研究方向名",
      "college": "招生学院/异地研究院",
      "degreeType": "学硕 | 专硕",
      "studyMode": "全日制 | 非全日制",
      "examPolitics": "101 思想政治理论",
      "examEnglish": "201 英语（一）或 204 英语（二）",
      "examMath": "301 数学（一）等",
      "examMajor": "具体统考或自命题专业课",
      "estimatedScoreRange": "如 355 ~ 370",
      "estimatedRetestScore": 360,
      "matchScore": 85,
      "difficultyLabel": "简短定位标签",
      "reasons": ["个性化推荐理由1", "理由2"],
      "risks": ["风险与注意事项1"],
      "specialBadges": ["如 意向区域、保护一志愿、支持联培"]
    }
  ]
}`;

  try {
    const parsed = await callAiJson<AiRecommendationPayload>(
      aiConfig,
      systemPrompt,
      userPrompt,
      36000,
    );
    const rawList = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
    const provinceSet = getSelectedProvinceSet(profile.preferredRegions);

    const cleaned: SchoolRecommendation[] = rawList
      .filter((item) => item.universityName && item.universityName.trim().length >= 2)
      .map((item, idx) => {
        const catalog = findCatalogUniversity(item.universityName!);
        const tier: RecommendationTier =
          item.tier === "reach" || item.tier === "target" || item.tier === "safety"
            ? item.tier
            : idx < 3
              ? "reach"
              : idx < 7
                ? "target"
                : "safety";

        const province = catalog?.province ?? item.province?.trim() ?? "北京";
        const inPreferredRegion = provinceSet ? provinceSet.has(province) : true;
        const examMath = item.examMath?.trim() || "302 数学（二）";
        const examEnglish = item.examEnglish?.trim() || "204 英语（二）";
        const examMajor = item.examMajor?.trim() || "408 计算机学科专业基础";
        const estScore =
          typeof item.estimatedRetestScore === "number" &&
          item.estimatedRetestScore >= 180 &&
          item.estimatedRetestScore <= 460
            ? Math.round(item.estimatedRetestScore)
            : 345;

        return {
          id: generateId("rec"),
          tier,
          universityName: catalog?.name ?? item.universityName!.trim(),
          shortName:
            catalog?.shortName ??
            item.universityName!.trim().replace(/大学|学院/g, "").slice(0, 4),
          province,
          city: catalog?.city ?? item.city?.trim() ?? province,
          regionZone: catalog?.regionZone ?? (item.regionZone === "B区" ? "B区" : "A区"),
          tags:
            catalog?.tags ??
            (Array.isArray(item.tags) && item.tags.length > 0 ? item.tags : ["双非强势"]),
          logoUrl: catalog?.logoUrl,
          badgeColor: catalog?.badgeColor ?? BADGE_COLORS[idx % BADGE_COLORS.length],
          officialUrl: catalog?.officialUrl ?? "",
          admissionGuideUrl: catalog?.admissionGuideUrl ?? "",
          majorCode: item.majorCode?.trim() || "085404",
          majorName: item.majorName?.trim() || "计算机技术",
          college: item.college?.trim() || "相关招生学院",
          degreeType: item.degreeType === "学硕" ? "学硕" : "专硕",
          studyMode: item.studyMode === "非全日制" ? "非全日制" : "全日制",
          examPolitics: item.examPolitics?.trim() || "101 思想政治理论",
          examEnglish,
          examMath,
          examMajor,
          examSummary: `${examMath.split(" ")[0]} + ${examEnglish.split(" ")[0]} + ${examMajor.split(" ")[0]}`,
          estimatedScoreRange:
            item.estimatedScoreRange?.trim() || `${estScore - 5} ~ ${estScore + 12}`,
          estimatedRetestScore: estScore,
          matchScore:
            typeof item.matchScore === "number"
              ? Math.min(99, Math.max(50, Math.round(item.matchScore)))
              : 82,
          difficultyLabel:
            item.difficultyLabel?.trim() || RECOMMENDATION_TIER_META[tier].label,
          reasons:
            Array.isArray(item.reasons) && item.reasons.length > 0
              ? item.reasons.slice(0, 3)
              : ["由大模型结合你的个人画像与目标方向推荐。"],
          risks:
            Array.isArray(item.risks) && item.risks.length > 0
              ? item.risks.slice(0, 2)
              : ["请以目标院校当年官方招生简章及专业目录为准。"],
          specialBadges: Array.isArray(item.specialBadges)
            ? item.specialBadges.slice(0, 4)
            : [],
          inPreferredRegion,
          source: "ai" as const,
        };
      });

    if (cleaned.length < 6) {
      throw new Error("大模型返回的候选数量不足，已自动回退离线算法");
    }

    return {
      recommendations: cleaned.slice(0, 12),
      evaluation: offline.evaluation,
      engine: "ai",
      warnings: [],
    };
  } catch (err) {
    return {
      recommendations: offline.recommendations,
      evaluation: offline.evaluation,
      engine: "offline",
      warnings: [
        `AI 深度择校调用失败（${err instanceof Error ? err.message : "网络或接口异常"}），已自动切换本地智能择校引擎生成结果。`,
      ],
    };
  }
}

export function buildUniversityFromRecommendation(rec: SchoolRecommendation): University {
  const today = getTodayStr();
  const univId = generateId("univ");
  const majorId = generateId("major");
  const baseScore = rec.estimatedRetestScore;

  const stats: AdmissionStat[] = [2025, 2024, 2023].map((year, idx) => {
    const delta = idx === 0 ? 0 : idx === 1 ? 3 : 1;
    const retestScore = baseScore + delta;
    return {
      id: generateId("stat"),
      majorId,
      year,
      applicants: null,
      admitted: null,
      exemptAdmitted: null,
      applyAdmitRatio: rec.tier === "reach" ? "11.5:1（参考）" : rec.tier === "target" ? "8.2:1（参考）" : "5.4:1（参考）",
      retestEnterCount: null,
      retestScore,
      minAdmitScore: retestScore + 3,
      avgAdmitScore: retestScore + 15,
      singleSubjectLine: "参照目标院校当年自划线 / 国家线",
      notes: `${year} 年参考基准线（由智能择校推荐预估导入，复试前请以官网公示复核）`,
    };
  });

  const knowledge = matchMajorKnowledge(`${rec.majorCode} ${rec.majorName}`, rec.degreeType);
  const schoolRec = findSchoolMajorRecord(rec.universityName, `${rec.majorCode} ${rec.majorName}`, rec.degreeType);

  const major: Major = {
    id: majorId,
    universityId: univId,
    college: rec.college,
    code: rec.majorCode,
    name: rec.majorName,
    degreeType: rec.degreeType,
    studyMode: rec.studyMode,
    duration: rec.degreeType === "学硕" ? "3年" : "2~3年",
    tuition: rec.degreeType === "学硕" ? "8000 元/年" : "10000~18000 元/年（以简章为准）",
    examPolitics: rec.examPolitics,
    examEnglish: rec.examEnglish,
    examMath: rec.examMath,
    examMajor: rec.examMajor,
    retestSubjects: knowledge.retestSubjects,
    referenceBooks:
      rec.referenceBooks ||
      schoolRec?.referenceBooks ||
      knowledge.referenceBooks,
    notes: `【智能择校建议】${rec.reasons.join(" ")} 【风险提示】${rec.risks.join(" ")}`,
    stats,
  };

  return {
    id: univId,
    name: rec.universityName,
    shortName: rec.shortName,
    province: rec.province,
    city: rec.city,
    regionZone: rec.regionZone,
    tags: rec.tags,
    targetLevel: rec.tier,
    badgeColor: rec.badgeColor,
    logoUrl: rec.logoUrl,
    officialUrl: rec.officialUrl,
    admissionGuideUrl: rec.admissionGuideUrl,
    policy: {
      retestRatio: "一般 1:1.2 ~ 1:1.5（以学院复试细则为准）",
      scoreWeight: "常见 初试 60%~70% + 复试 30%~40%",
      tuitionPolicy: major.tuition,
      scholarshipPolicy: "含国家助学金及分等级学业奖学金",
      dormitoryPolicy: "全日制校本部通常提供宿舍；专硕及异地联合培养请以当年简章为准",
      transferPolicy: rec.specialBadges.includes("保护一志愿")
        ? "往年一志愿保护相对友好（仍以当年目录为准）"
        : "是否接受或开放校内外调剂请核对当年研招网公告",
      crossMajorPolicy: "跨专业报考请核对学院是否需同等学力或跨考加试",
      englishRequirement: "复试含英文自我介绍与专业外语问答，四六级通过有助于导师印象",
      specialNotes: `由「我的信息 · 智能择校」自动导入（梯队：${RECOMMENDATION_TIER_META[rec.tier].label}，匹配度 ${rec.matchScore} 分）`,
    },
    majors: [major],
    updatedAt: today,
  };
}

export const COMMON_UNDERGRAD_MAJORS = [
  "软件工程",
  "计算机科学与技术",
  "通信工程",
  "自动化",
  "电气工程及其自动化",
  "能源与动力工程",
  "机械工程",
  "车辆工程",
  "土木工程",
  "建筑学",
  "材料科学与工程",
  "化学工程与工艺",
  "生物医学工程",
  "测控技术与仪器",
  "金融学",
  "会计学",
  "法学",
  "汉语言文学",
  "英语",
  "新闻学",
  "历史学",
  "哲学",
  "教育学",
  "心理学",
  "体育教育",
  "临床医学",
  "口腔医学",
  "药学",
  "农学",
  "数学与应用数学",
  "视觉传达设计",
];

export interface SuggestedMajorGroup {
  query: string;
  label: string;
  tag: string;
  examBrief: string;
  recommendedDegree: DegreePreference;
  recommendedMath: MathPreference;
  recommendReason?: string;
  recommendedBooksBrief?: string;
  offeringSchoolCount?: number;
}

export interface Step2AutoSuggestion {
  detectedTrackId: string;
  detectedTrackLabel: string;
  summaryHint: string;
  defaultMajorQuery: string;
  defaultDegreePreference: DegreePreference;
  defaultMathPreference: MathPreference;
  suggestedGroups: SuggestedMajorGroup[];
}

interface TrackRuleConfig {
  id: string;
  label: string;
  keywords: string[];
  defaultMath: MathPreference;
  sameGroups: SuggestedMajorGroup[];
  relatedGroups: SuggestedMajorGroup[];
  crossGroups: SuggestedMajorGroup[];
}

const CROSS_HOT_GROUPS: SuggestedMajorGroup[] = [
  {
    query: "035101 法律（非法学）",
    label: "035101 法律（非法学）",
    tag: "不考数学跨考首选",
    examBrief: "英一 · 398法基 · 498法综（统考公平）",
    recommendedDegree: "professional",
    recommendedMath: "avoid_math",
  },
  {
    query: "125300 会计（MPAcc）",
    label: "125300 会计（MPAcc）",
    tag: "管综初数逻辑",
    examBrief: "英二 · 199管综（无高数 · 复试加试财会）",
    recommendedDegree: "professional",
    recommendedMath: "balanced_math2_self",
  },
  {
    query: "055200 新闻与传播",
    label: "055200 新闻与传播",
    tag: "不考数学热点",
    examBrief: "英二 · 334专综 · 440专基",
    recommendedDegree: "professional",
    recommendedMath: "avoid_math",
  },
  {
    query: "045100 教育硕士",
    label: "045100 教育硕士（学科/管理）",
    tag: "体制就业友好",
    examBrief: "英二 · 333教育综合 · 学科专业课",
    recommendedDegree: "professional",
    recommendedMath: "avoid_math",
  },
  {
    query: "085404 计算机技术",
    label: "085404 计算机技术（跨考）",
    tag: "高薪工科跨考",
    examBrief: "英二 · 数二 · 408或自命题数据结构",
    recommendedDegree: "professional",
    recommendedMath: "balanced_math2_self",
  },
  {
    query: "025100 金融",
    label: "025100 金融（431专硕）",
    tag: "经管热门跨考",
    examBrief: "英二 · 数三 · 431金融学综合",
    recommendedDegree: "professional",
    recommendedMath: "balanced_math2_self",
  },
];

const UNDERGRAD_TRACK_RULES: TrackRuleConfig[] = [
  {
    id: "cs",
    label: "计算机 / 软件 / 信息类",
    keywords: [
      "计算机",
      "软件",
      "网络空间",
      "信息安全",
      "大数据",
      "数据科学",
      "人工智能",
      "智能科学",
      "物联网",
      "数字媒体",
      "区块链",
      "计科",
      "网安",
    ],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "085404 计算机技术",
        label: "085404 计算机技术（专硕）",
        tag: "本专业首选",
        examBrief: "英二 · 数二 · 408/自命题",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "081200 计算机科学与技术",
        label: "081200 计算机科学与技术（学硕）",
        tag: "科研读博向",
        examBrief: "英一 · 数一 · 408计算机基础",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "085405 软件工程",
        label: "085405 软件工程（专硕）",
        tag: "工程实践强",
        examBrief: "英二 · 数二 · 408/自命题",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085410 人工智能",
        label: "085410 人工智能（电子信息）",
        tag: "前沿算法方向",
        examBrief: "英二 · 数二/数一 · 408/机器学习基础",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085411 大数据技术与工程",
        label: "085411 大数据技术与工程",
        tag: "招生规模较大",
        examBrief: "英二 · 数二 · 408/数据结构自命题",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "083900 网络空间安全",
        label: "083900 网络空间安全（学硕）",
        tag: "政策扶持方向",
        examBrief: "英一 · 数一 · 408/网安综合",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
    ],
    relatedGroups: [
      {
        query: "085402 通信工程",
        label: "085402 通信与信息系统",
        tag: "电子信息相近",
        examBrief: "英二 · 数二 · 信号与系统/通信原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085406 控制工程",
        label: "085406 控制工程 / 模式识别",
        tag: "AI与自动化交叉",
        examBrief: "英二 · 数二 · 自动控制/数据结构",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "025200 应用统计",
        label: "025200 应用统计（数据科学）",
        tag: "编程+统计交叉",
        examBrief: "英二 · 数三 · 432统计学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085403 集成电路工程",
        label: "085403 集成电路工程",
        tag: "芯片软硬件方向",
        examBrief: "英二 · 数二 · 半导体/数字电路",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS.filter((g) => !g.query.startsWith("085404")),
  },
  {
    id: "ee",
    label: "电子 / 通信 / 集成电路类",
    keywords: ["通信", "电子信息", "微电子", "集成电路", "光电", "电信", "电子工程", "电磁"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "085402 通信工程",
        label: "085402 通信工程（电子信息）",
        tag: "本专业首选",
        examBrief: "英二 · 数二 · 信号与系统/通信原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "081000 信息与通信工程",
        label: "081000 信息与通信工程（学硕）",
        tag: "科研学术向",
        examBrief: "英一 · 数一 · 信号与系统",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "085403 集成电路工程",
        label: "085403 集成电路工程（专硕）",
        tag: "芯片高薪热门",
        examBrief: "英二 · 数二 · 模数电/信号",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085401 新一代电子信息技术",
        label: "085401 新一代电子信息技术",
        tag: "统招名额多",
        examBrief: "英二 · 数二 · 电路/信号与系统",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "080900 电子科学与技术",
        label: "080900 电子科学与技术（学硕）",
        tag: "硬件微电子向",
        examBrief: "英一 · 数一 · 半导体物理/模电",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
    ],
    relatedGroups: [
      {
        query: "085404 计算机技术",
        label: "085404 计算机技术（嵌入式/算法）",
        tag: "微跨高薪首选",
        examBrief: "英二 · 数二 · 408/数据结构自命题",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "081100 控制科学与工程",
        label: "081100 控制科学与工程",
        tag: "弱电同源微跨",
        examBrief: "英一 · 数一 · 815自动控制原理",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "085405 软件工程",
        label: "085405 软件工程（嵌入式/后端）",
        tag: "转码上岸快",
        examBrief: "英二 · 数二 · 408/数据结构",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "auto_ee",
    label: "自动化 / 控制 / 电气工程类",
    keywords: ["自动化", "控制", "电气", "测控", "机器人", "智能制造", "轨道"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "085406 控制工程",
        label: "085406 控制工程（专硕）",
        tag: "本专业首选",
        examBrief: "英二 · 数二 · 自动控制原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "081100 控制科学与工程",
        label: "081100 控制科学与工程（学硕）",
        tag: "控制/机器人科研",
        examBrief: "英一 · 数一 · 自动控制原理",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "085801 电气工程",
        label: "085801 电气工程（专硕）",
        tag: "电网能源稳就业",
        examBrief: "英二 · 数二 · 电路原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "080800 电气工程",
        label: "080800 电气工程（学硕）",
        tag: "电力系统强方向",
        examBrief: "英一 · 数一 · 电路/电力系统",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
    ],
    relatedGroups: [
      {
        query: "085404 计算机技术",
        label: "085404 计算机技术（AI/嵌入式）",
        tag: "工科微跨热门",
        examBrief: "英二 · 数二 · 408/自命题",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085402 通信工程",
        label: "085402 通信与信号处理",
        tag: "信号控制相近",
        examBrief: "英二 · 数二 · 信号与系统",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085501 机械工程",
        label: "085501 机器人与智能装备",
        tag: "机电一体化方向",
        examBrief: "英二 · 数二 · 机械设计/控制基础",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "mech_civil",
    label: "机械 / 车辆 / 材料 / 土木建工类",
    keywords: ["机械", "车辆", "材料", "土木", "建筑", "化工", "环境", "交通", "航空", "航天"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "085501 机械工程",
        label: "085501 机械工程（专硕）",
        tag: "本专业首选",
        examBrief: "英二 · 数二 · 机械设计/理论力学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "080200 机械工程",
        label: "080200 机械工程（学硕）",
        tag: "科研读博向",
        examBrief: "英一 · 数一 · 机械原理/理论力学",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "085502 车辆工程",
        label: "085502 车辆与新能源动力",
        tag: "新能源车企热门",
        examBrief: "英二 · 数二 · 理论力学/汽车理论",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085601 材料工程",
        label: "085601 材料与化工（专硕）",
        tag: "半导体材料向",
        examBrief: "英二 · 数二 · 材料科学基础",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085901 土木工程",
        label: "085901 土木水利（专硕）",
        tag: "考公/国企设计院",
        examBrief: "英二 · 数二 · 结构力学/材料力学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    relatedGroups: [
      {
        query: "085406 控制工程",
        label: "085406 智能制造与控制工程",
        tag: "机电控微跨",
        examBrief: "英二 · 数二 · 自动控制原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085404 计算机技术",
        label: "085404 工业软件与计算机技术",
        tag: "CAE/转码方向",
        examBrief: "英二 · 数二 · 408/数据结构",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "125601 工程管理",
        label: "125601 工程管理（MEM，应届看年限）",
        tag: "管理复合方向",
        examBrief: "英二 · 199管综（应届需注意工作年限限制）",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "energy_power",
    label: "能源与动力工程 / 储能 / 热能核能类",
    keywords: [
      "能源与动力工程",
      "能源与环境系统工程",
      "能源服务工程",
      "新能源科学与工程",
      "储能科学与工程",
      "动力工程",
      "工程热物理",
      "热能与动力",
      "核工程",
      "建筑环境与能源应用",
      "能动",
      "热能",
      "动力",
    ],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "085802 动力工程",
        label: "085802 动力工程（能源动力专硕）",
        tag: "本专业首选",
        examBrief: "英二 · 数二 · 工程热力学/传热学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "080700 动力工程及工程热物理",
        label: "080700 动力工程及工程热物理（学硕）",
        tag: "科研读博向",
        examBrief: "英一 · 数一 · 工程热力学/传热学",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "085808 储能技术",
        label: "085808 储能技术（新能源热门）",
        tag: "储能风口",
        examBrief: "英二 · 数二 · 电化学/热力学基础",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085803 核能工程",
        label: "085803 核能与核技术工程",
        tag: "核电/能源央企",
        examBrief: "英二 · 数二 · 核反应堆物理/工程热力学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    relatedGroups: [
      {
        query: "085801 电气工程",
        label: "085801 电气工程（电网发电相关）",
        tag: "电力系统相邻",
        examBrief: "英二 · 数二 · 电路原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085501 机械工程",
        label: "085501 机械工程（装备/流体机械）",
        tag: "热力装备微跨",
        examBrief: "英二 · 数二 · 机械设计/流体力学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085406 控制工程",
        label: "085406 控制工程（新能源控制）",
        tag: "电控微跨",
        examBrief: "英二 · 数二 · 自动控制原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    crossGroups: [
      {
        query: "085404 计算机技术",
        label: "085404 计算机技术（工科转码）",
        tag: "热门交叉",
        examBrief: "英二 · 数二 · 数据结构/408",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "125601 工程管理",
        label: "125601 工程管理（MEM，应届看年限）",
        tag: "管理复合",
        examBrief: "英二 · 199管综",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "035101 法律（非法学）",
        label: "035101 法律（非法学，不考数学）",
        tag: "热门法考/体制",
        examBrief: "英一 · 398法硕专业基础 + 498综合",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
  },
  {
    id: "math_stat",
    label: "数学 / 统计 / 物理理学类",
    keywords: ["数学", "统计", "应用数学", "信息与计算", "物理", "力学", "精算", "地理科学", "地理信息", "大气科学"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "025200 应用统计",
        label: "025200 应用统计（432专硕）",
        tag: "数理就业首选",
        examBrief: "英二 · 数三 · 432统计学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "070100 数学",
        label: "070100 数学（基础/计算/运筹学）",
        tag: "高数优势科研",
        examBrief: "英一 · 数学分析 · 高等代数（无统考数）",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "071400 统计学",
        label: "071400 统计学（理学学硕）",
        tag: "读博/算法向",
        examBrief: "英一 · 数三/数一 · 概率论与数理统计",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "025100 金融",
        label: "025100 金融工程 / 量化金融",
        tag: "量化高薪优势",
        examBrief: "英二 · 数三 · 431金融学综合",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    relatedGroups: [
      {
        query: "085404 计算机技术",
        label: "085404 计算机 / 算法工程",
        tag: "数学转算法降维",
        examBrief: "英二 · 数二 · 408/数据结构",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085410 人工智能",
        label: "085410 人工智能与大模型方向",
        tag: "数理建模加分",
        examBrief: "英二 · 数二/数一 · 408/自命题",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "045104 学科教学（数学）",
        label: "045104 学科教学（数学）",
        tag: "重点中学教师编制",
        examBrief: "英二 · 333教育综合 · 高等数学与教学论",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "finance_econ",
    label: "金融 / 经济 / 国贸财政类",
    keywords: ["金融", "经济", "国际经济", "贸易", "财政", "税收", "保险", "投资"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "025100 金融",
        label: "025100 金融（431专硕）",
        tag: "本专业首选",
        examBrief: "英二 · 数三 · 431金融学综合",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "025200 应用统计",
        label: "025200 应用统计（432专硕）",
        tag: "风控与量化方向",
        examBrief: "英二 · 数三 · 432统计学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "020200 应用经济学",
        label: "020200 应用经济学（学硕）",
        tag: "考博/央行银保监",
        examBrief: "英一 · 数三 · 西方经济学/宏微观",
        recommendedDegree: "academic",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "025400 国际商务",
        label: "025400 国际商务（434专硕）",
        tag: "可选396避数三",
        examBrief: "英二 · 396经济类联考/数三 · 434国际商务",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "025300 税务",
        label: "025300 税务（433专硕）",
        tag: "考公/四大会计所",
        examBrief: "英二 · 396经济类联考/数三 · 433税务基础",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "025500 保险",
        label: "025500 保险（435专硕）",
        tag: "竞争度相对温和",
        examBrief: "英二 · 396联考/数三 · 435保险基础",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    relatedGroups: [
      {
        query: "125300 会计（MPAcc）",
        label: "125300 会计（MPAcc）",
        tag: "金融财会同源",
        examBrief: "英二 · 199管理类联考",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "125700 审计",
        label: "125700 审计硕士（MAud）",
        tag: "稳健体制就业",
        examBrief: "英二 · 199管理类联考",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "120200 工商管理学",
        label: "120200 工商管理 / 企业管理（学硕）",
        tag: "管理学硕",
        examBrief: "英一 · 数三 · 管理学综合",
        recommendedDegree: "academic",
        recommendedMath: "balanced_math2_self",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS.filter((g) => !g.query.startsWith("025100")),
  },
  {
    id: "mgmt_acct",
    label: "会计 / 财务 / 工商管理类",
    keywords: ["会计", "财务", "审计", "工商管理", "市场营销", "人力资源", "物流", "电商", "旅游管理", "管理科学"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "125300 会计（MPAcc）",
        label: "125300 会计（MPAcc）",
        tag: "本专业首选",
        examBrief: "英二 · 199管综（初数+逻辑+写作）",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "125700 审计",
        label: "125700 审计硕士（MAud）",
        tag: "考公/审计局友好",
        examBrief: "英二 · 199管理类联考",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "120201 会计学",
        label: "120201 会计学（学硕）",
        tag: "考数三竞争更小",
        examBrief: "英一 · 数三 · 会计与财务综合",
        recommendedDegree: "academic",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "120202 企业管理",
        label: "120202 企业管理 / 工商管理（学硕）",
        tag: "学费低·科研向",
        examBrief: "英一 · 数三 · 管理学原理",
        recommendedDegree: "academic",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "125500 图书情报",
        label: "125500 图书情报（MLIS）",
        tag: "199低分上岸精选",
        examBrief: "英二 · 199管综 · 复试信息管理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    relatedGroups: [
      {
        query: "025100 金融",
        label: "025100 金融（431专硕）",
        tag: "财务+金融协同",
        examBrief: "英二 · 数三 · 431金融学综合",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "025300 税务",
        label: "025300 税务（433专硕）",
        tag: "财税合一方向",
        examBrief: "英二 · 396联考/数三 · 433税务",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "120400 公共管理",
        label: "120400 行政管理 / 公共管理（学硕）",
        tag: "不考数学体制向",
        examBrief: "英一 · 公共管理学 · 政治学/研究方法",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS.filter((g) => !g.query.startsWith("125300")),
  },
  {
    id: "law",
    label: "法学 / 政社类",
    keywords: ["法学", "法律", "知识产权", "纪检", "社会学", "社会工作", "政治学", "国际关系", "公安"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "035102 法律（法学）",
        label: "035102 法律（法学专硕）",
        tag: "法本首选 · 不考数学",
        examBrief: "英一 · 397法基 · 497法综（全国统考）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "030100 法学",
        label: "030100 法学（一级学科·学硕）",
        tag: "法本科研 · 不考数学",
        examBrief: "英一 · 7xx法学基础 · 8xx法学综合",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "030105 民商法学",
        label: "030105 民商法学 / 经济法学",
        tag: "红圈所与法务热门",
        examBrief: "英一 · 自主命题法学综合（不考数学）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "030104 刑法学",
        label: "030104 刑法学 / 诉讼法学",
        tag: "公检法体制首选",
        examBrief: "英一 · 自主命题法学综合（不考数学）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "035200 社会工作",
        label: "035200 社会工作（MSW）",
        tag: "不考数学稳妥方向",
        examBrief: "英二 · 331社会工作原理 · 437实务",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "120400 公共管理",
        label: "120400 行政管理 / 公共管理（学硕）",
        tag: "考公选调热门",
        examBrief: "英一 · 公共管理综合（不考数学）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "030500 马克思主义理论",
        label: "030500 马克思主义理论",
        tag: "高校思政/体制强",
        examBrief: "英一 · 马原 · 中特（不考数学）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS.filter((g) => !g.query.startsWith("0351")),
  },
  {
    id: "humanities",
    label: "中文 / 新传 / 人文社科类",
    keywords: ["汉语言", "中文", "新闻", "传播", "广告", "广电", "网络与新媒体", "汉语国际", "秘书学", "编辑出版", "播音"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "055200 新闻与传播",
        label: "055200 新闻与传播（专硕）",
        tag: "人文热点 · 不考数学",
        examBrief: "英二 · 334专综 · 440专基",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "050100 中国语言文学",
        label: "050100 中国语言文学（学硕）",
        tag: "考公/教师稳选",
        examBrief: "英一 · 文学综合 · 语言学综合（不考数学）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "055101 英语笔译",
        label: "055101 翻译硕士（MTI）",
        tag: "外语优势首选",
        examBrief: "211翻译硕士英语 · 357英语翻译基础 · 448百科",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "045300 国际中文教育",
        label: "045300 国际中文教育（专硕）",
        tag: "不考数学文科友好",
        examBrief: "英一 · 354汉语基础 · 445文化教育",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "045103 学科教学（语文）",
        label: "045103 学科教学（语文/英语）",
        tag: "中小学编制首选",
        examBrief: "英二 · 333教育综合 · 语文/英语教学论",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "035200 社会工作",
        label: "035200 社会工作（MSW）",
        tag: "文科稳妥上岸",
        examBrief: "英二 · 331社会工作原理 · 437实务",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "120400 公共管理",
        label: "120400 公共管理 / 行政管理",
        tag: "不考数学考公向",
        examBrief: "英一 · 公共管理专业课（无数学）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS.filter((g) => !g.query.startsWith("0552")),
  },
  {
    id: "edu_psych",
    label: "教育 / 心理学类",
    keywords: ["教育", "小学教育", "学前教育", "心理学", "应用心理", "体育"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "045100 教育硕士",
        label: "045100 教育（学科教学/教育管理）",
        tag: "本专业首选 · 不考数学",
        examBrief: "英二 · 333教育综合 · 学科专业课",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "040100 教育学",
        label: "040100 教育学（311统考/学硕）",
        tag: "高校辅导员/科研",
        examBrief: "英一 · 311教育学专业基础（不考数学）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "045400 应用心理",
        label: "045400 应用心理（347专硕）",
        tag: "心理咨询/UX方向",
        examBrief: "英二 · 347心理学专业综合（无高数）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "040200 心理学",
        label: "040200 心理学（312统考学硕）",
        tag: "科研读博向",
        examBrief: "英一 · 312心理学专业基础",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "035200 社会工作",
        label: "035200 社会工作（MSW）",
        tag: "助人服务相近方向",
        examBrief: "英二 · 331原理 · 437实务",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "055200 新闻与传播",
        label: "055200 新闻与传播（新媒体运营）",
        tag: "不考数学跨向",
        examBrief: "英二 · 334专综 · 440专基",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS.filter((g) => !g.query.startsWith("0451")),
  },
  {
    id: "medicine",
    label: "临床医学与基础医学类",
    keywords: ["临床医学", "临床", "基础医学", "医学影像", "麻醉", "儿科学", "法医学"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "105101 内科学",
        label: "105101 临床医学专硕（内/外/影像等）",
        tag: "规培四证合一",
        examBrief: "英一 · 306临床医学综合能力（不考数学）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "100200 临床医学",
        label: "100200 临床医学（学硕）",
        tag: "科研申博向",
        examBrief: "英一 · 306西综/自命题医学基础",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "105500 药学",
        label: "105500 药学（专硕）",
        tag: "医药研发企业",
        examBrief: "英二 · 349药学综合（不考数学）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "105400 护理",
        label: "105400 护理（专硕）",
        tag: "三甲医院晋升",
        examBrief: "英二 · 308护理综合（不考数学）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "105300 公共卫生",
        label: "105300 公共卫生（MPH）",
        tag: "疾控卫健委编制",
        examBrief: "英二 · 353卫生综合（不考数学）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "086000 生物与医药",
        label: "086000 生物与医药（专硕）",
        tag: "生科医药交叉",
        examBrief: "英二 · 338生物化学/自命题（多数不考高数）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "chem_material",
    label: "材料 / 化工 / 资源环境类",
    keywords: ["材料", "化学", "化工", "制药", "环境", "冶金", "高分子", "新能源材料", "地质", "矿业", "石油"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "085601 材料工程",
        label: "085601 材料工程（专硕）",
        tag: "新能源半导体风口",
        examBrief: "英二 · 数二 · 材料科学基础",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085602 化学工程",
        label: "085602 化学工程（专硕）",
        tag: "名校高性价比",
        examBrief: "英二 · 数二 · 8xx化工原理",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "080500 材料科学与工程",
        label: "080500 材料科学与工程（学硕）",
        tag: "科研读博向",
        examBrief: "英一 · 数二 · 材料科学基础",
        recommendedDegree: "academic",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085701 环境工程",
        label: "085701 环境工程（双碳方向）",
        tag: "过线率稳妥",
        examBrief: "英二 · 数二 · 环境工程学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    relatedGroups: [
      {
        query: "085808 储能技术",
        label: "085808 储能技术（能源动力）",
        tag: "电化学新能源热门",
        examBrief: "英二 · 数二 · 电化学/物理化学/传热",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "070300 化学",
        label: "070300 化学（理学学硕）",
        tag: "不考全国统考数学",
        examBrief: "英一 · 无统考数学 · 四大化学组合",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "agri_bio",
    label: "农林 / 生物 / 食品科学类",
    keywords: ["农学", "生物", "食品", "园艺", "植保", "林学", "园林", "动物", "兽医", "水产", "草学"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "095131 农艺与种业",
        label: "095131 农艺与种业（专硕）",
        tag: "985 低门槛首选",
        examBrief: "英二 · 339农综一（不考高数）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "071010 生物化学与分子生物学",
        label: "071010 生物化学与分子生物学",
        tag: "不考统考数学",
        examBrief: "英一 · 生物化学 + 分子/细胞生物学",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "095135 食品加工与安全",
        label: "095135 食品加工与安全",
        tag: "食企研发/监管",
        examBrief: "英二 · 341农综三 + 食品科学",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "095300 风景园林",
        label: "095300 风景园林（规划设计）",
        tag: "园林设计专硕",
        examBrief: "英二 · 344风景园林基础 + 快题",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "086001 生物技术与工程",
        label: "086001 生物技术与工程（生物医药）",
        tag: "转生物医药工科",
        examBrief: "英二 · 338生化/数二 + 分子细胞",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "095138 农村发展",
        label: "095138 农村发展（考公/选调热门）",
        tag: "极易冲刺985农林",
        examBrief: "英二 · 342农综四 + 管理综合",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "foreign_lang",
    label: "外国语言文学 / 翻译类",
    keywords: ["英语", "日语", "法语", "德语", "俄语", "西班牙语", "翻译", "商务英语", "朝鲜语"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "055101 英语笔译",
        label: "055101 英语笔译（MTI 专硕）",
        tag: "不考二外与数学",
        examBrief: "211翻硕英语 · 357翻译基础 · 448百科写作",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "055102 英语口译",
        label: "055102 英语口译（MTI 高薪向）",
        tag: "高翻同传方向",
        examBrief: "211翻硕英语 · 357翻译基础 · 448百科写作",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "050201 英语语言文学",
        label: "050201 英语语言文学（学硕）",
        tag: "高校/科研深造",
        examBrief: "24x二外 · 基础英语 · 英美文学/语言学",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "045108 学科教学（英语）",
        label: "045108 学科教学（英语 · 教师编制）",
        tag: "不考二外 · 编制首选",
        examBrief: "英二/英一 · 333教育综合 · 英语教学论",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "045300 国际中文教育",
        label: "045300 国际中文教育",
        tag: "海外孔子学院/教师",
        examBrief: "英一 · 354汉语基础 · 445国际中文教育",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "035101 法律（非法学）",
        label: "035101 法律（非法学 · 涉外法治）",
        tag: "英语优势极强",
        examBrief: "英一（拉分利器）· 398法基 · 498法综",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "art_design",
    label: "艺术 / 设计 / 影视传媒类",
    keywords: ["设计", "美术", "视觉传达", "交互", "动画", "数字媒体艺术", "工业设计", "音乐", "戏剧", "影视", "表演"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "135700 设计",
        label: "135700 设计（视觉/交互/工业设计）",
        tag: "本专业主力",
        examBrief: "英二 · 6xx设计史论 · 50x设计快题",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "135400 戏剧与影视",
        label: "135400 戏剧与影视（全媒体方向）",
        tag: "影视内容制作",
        examBrief: "英二 · 336艺术基础 · 影视实务",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "140300 设计学",
        label: "140300 设计学（交叉学科）",
        tag: "交互科研向",
        examBrief: "英一 · 设计理论与综合方法",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "055200 新闻与传播",
        label: "055200 新闻与传播（新媒体视听）",
        tag: "无需快题手绘",
        examBrief: "英二 · 334专综 · 440专基",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "045113 学科教学（美术）",
        label: "045113 学科教学（美术 · 教师编）",
        tag: "稳定教师岗位",
        examBrief: "英二 · 333教育综合 · 美术教育论",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "history_phil",
    label: "历史学、考古文博与哲学",
    keywords: ["历史", "考古", "文博", "博物馆", "文物", "哲学", "宗教学", "伦理"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "065100 博物馆",
        label: "065100 博物馆（348文博专硕）",
        tag: "不考数学热点",
        examBrief: "英二 · 348文博综合（考古/博物馆/文物学）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "060200 中国史",
        label: "060200 中国史（313统考/自命题）",
        tag: "313统考规范",
        examBrief: "英一 · 313历史学基础（通史+史料分析）",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "010101 马克思主义哲学",
        label: "010101 哲学（中西哲/应用伦理）",
        tag: "深造/AI伦理",
        examBrief: "英一 · 哲学通论 · 中西哲学史",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "030501 马克思主义基本原理",
        label: "030501 马克思主义理论",
        tag: "选调/辅导员顶流",
        examBrief: "英一 · 马原理 + 中国化马理论",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
      {
        query: "045109 学科教学（历史）",
        label: "045109 学科教学（历史 · 教师编）",
        tag: "重点中学编制",
        examBrief: "英二 · 333教育综合 · 历史教学论",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "145100 文物",
        label: "145100 文物（交叉专硕）",
        tag: "文保新技术",
        examBrief: "英二 · 348文博综合 / 文物保护基础",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "pharmacy_oral_tcm",
    label: "药学、口腔、中医、公卫与护理",
    keywords: ["口腔医学", "中医学", "护理学", "药学", "制药", "中药", "口腔", "中医", "针灸", "护理", "助产", "预防医学", "公共卫生", "医学检验"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "105500 药学",
        label: "105500 药学（349药学综合）",
        tag: "创新药企刚需",
        examBrief: "英二 · 349药学综合（药化/药剂/药分/药理）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "105200 口腔医学",
        label: "105200 口腔医学（352四证合一）",
        tag: "高薪专科医生",
        examBrief: "英一 · 352口腔综合（五门口腔核心）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "105701 中医内科学",
        label: "105701 中医专硕（307统考）",
        tag: "全国307统考",
        examBrief: "英一 · 307中医综合（六大经典教材）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "105300 公共卫生",
        label: "105300 公共卫生（MPH）",
        tag: "疾控/药企生统",
        examBrief: "英二 · 353卫生综合（流病/卫统）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "105400 护理",
        label: "105400 护理（308护理综合）",
        tag: "三甲医院科研岗",
        examBrief: "英二/英一 · 308护理综合",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "086002 制药工程",
        label: "086002 制药工程（工学专硕）",
        tag: "药企工艺研发",
        examBrief: "英二 · 数二 · 化工原理/药物化学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "bme_instrument_optics",
    label: "生医工程、光电信息与测控仪器",
    keywords: ["生物医学工程", "测控", "仪器", "光电", "光学", "医疗器械"],
    defaultMath: "balanced_math2_self",
    sameGroups: [
      {
        query: "083100 生物医学工程",
        label: "083100 生物医学工程（医工交叉）",
        tag: "医疗AI/硬件高毛利",
        examBrief: "英一 · 数一 · 信号与系统/电路",
        recommendedDegree: "academic",
        recommendedMath: "hardcore_math1_408",
      },
      {
        query: "085408 光电信息工程",
        label: "085408 光电信息工程",
        tag: "激光/光通信热点",
        examBrief: "英二 · 数二 · 工程光学/物理光学",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085407 仪器仪表工程",
        label: "085407 仪器仪表工程",
        tag: "精密测控性价比",
        examBrief: "英二 · 数二 · 测控电路/误差理论",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
    ],
    relatedGroups: [
      {
        query: "085402 通信工程",
        label: "085402 通信工程（信号/射频）",
        tag: "大厂硬件通吃",
        examBrief: "英二 · 数二/数一 · 信号与系统",
        recommendedDegree: "professional",
        recommendedMath: "balanced_math2_self",
      },
      {
        query: "085410 人工智能",
        label: "085410 人工智能（视觉/影像）",
        tag: "算法高薪跃升",
        examBrief: "英二 · 数二 · 408/机器学习基础",
        recommendedDegree: "professional",
        recommendedMath: "hardcore_math1_408",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
  {
    id: "sports_pe",
    label: "体育学与体育硕士",
    keywords: ["体育教育", "体育", "运动训练", "武术", "社会体育", "运动康复"],
    defaultMath: "avoid_math",
    sameGroups: [
      {
        query: "045201 体育教学",
        label: "045201 体育教学（346体育硕士）",
        tag: "教师编制主流",
        examBrief: "英二 · 346体育综合（学校体育/训练/生理）",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "045202 运动训练",
        label: "045202 运动训练（专硕）",
        tag: "体能/俱乐部专项",
        examBrief: "英二 · 346体育综合 + 专项技能",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "040302 运动人体科学",
        label: "040302 运动人体科学（学硕）",
        tag: "运动康复高薪",
        examBrief: "英一 · 运动生理学与解剖",
        recommendedDegree: "academic",
        recommendedMath: "avoid_math",
      },
    ],
    relatedGroups: [
      {
        query: "045112 学科教学（体育）",
        label: "045112 学科教学（体育 · 333）",
        tag: "中小学编制",
        examBrief: "英二 · 333教育综合 · 体育教学论",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
      {
        query: "045400 应用心理",
        label: "045400 应用心理（运动心理）",
        tag: "可跨考不考数学",
        examBrief: "英二 · 347心理学专业综合",
        recommendedDegree: "professional",
        recommendedMath: "avoid_math",
      },
    ],
    crossGroups: CROSS_HOT_GROUPS,
  },
];

function enrichSuggestedGroup(
  group: SuggestedMajorGroup,
  profile: Pick<
    UserProfile,
    "undergradMajor" | "englishLevel" | "crossMajorMode" | "undergradTier" | "gpaRank" | "highlights"
  >,
  detectedTrackLabel: string,
): SuggestedMajorGroup {
  const knowledge = matchMajorKnowledge(
    group.query,
    group.recommendedDegree === "academic" ? "学硕" : "专硕",
  );
  const offeringCount = findUniversitiesOfferingMajor(group.query, 600).length;
  const majorLabel = profile.undergradMajor.trim() || "当前本科背景";
  const englishStrong =
    profile.englishLevel === "cet6_550" || profile.englishLevel === "cet6_pass";

  let modeLead = "";
  if (profile.crossMajorMode === "same") {
    modeLead = `与你的「${majorLabel}」高度对口，专业课前置课程衔接顺畅，复试专业问答更易拿高分。`;
  } else if (profile.crossMajorMode === "related") {
    modeLead = `属于「${detectedTrackLabel}」相近迁移方向，既复用已有数理/学科底子，又能拓展高薪或更稳妥的报考面。`;
  } else {
    modeLead =
      group.recommendedMath === "avoid_math"
        ? `不考全国统考高数，对跨考生最公平；${englishStrong ? "你已具备良好英语基础，在英一/翻硕上更易拉分。" : "专业课多为标准化大纲，抓紧背诵理解即可迅速上手。"}`
        : `高回报跨考方向，${knowledge.studyAdvice}`;
  }

  const recommendReason =
    group.recommendReason ||
    `${modeLead} ${knowledge.studyAdvice} 主要去向：${knowledge.careerPaths.slice(0, 2).join("、")}。`;

  const recommendedBooksBrief =
    group.recommendedBooksBrief ||
    knowledge.books
      .slice(0, 2)
      .map((b) => b.title)
      .join("；") ||
    knowledge.referenceBooks;

  return {
    ...group,
    recommendReason,
    recommendedBooksBrief,
    offeringSchoolCount: offeringCount,
  };
}

export function deriveStep2FromProfile(
  profile: Pick<
    UserProfile,
    | "undergradSchool"
    | "undergradTier"
    | "undergradMajor"
    | "gpaRank"
    | "englishLevel"
    | "highlights"
    | "crossMajorMode"
  >,
): Step2AutoSuggestion {
  const majorText = profile.undergradMajor.trim();
  const lowerMajor = majorText.toLowerCase();

  const matchedTrack = (() => {
    if (lowerMajor.length === 0) return null;
    let best: TrackRuleConfig | null = null;
    let bestScore = 0;
    for (const t of UNDERGRAD_TRACK_RULES) {
      let trackBest = 0;
      for (const kw of t.keywords) {
        const kwLower = kw.toLowerCase();
        if (lowerMajor.includes(kwLower)) {
          const score = kwLower === lowerMajor ? kwLower.length * 10 + 100 : kwLower.length * 10;
          if (score > trackBest) trackBest = score;
        }
      }
      if (trackBest > bestScore) {
        bestScore = trackBest;
        best = t;
      }
    }
    if (best) return best;

    // 针对全量库中的冷门细分本科专业，借助 833 目录门类前两位兜底映射到相近考研轨道
    const dirHit = findMajorDirectoryEntry(majorText);
    const discFallbackMap: Record<string, string> = {
      "01": "history_phil",
      "02": "finance_econ",
      "03": "law",
      "04": "edu_psych",
      "05": "humanities",
      "06": "history_phil",
      "07": "math_stat",
      "08": "mech_civil",
      "09": "agri_bio",
      "10": "medicine",
      "12": "mgmt_acct",
      "13": "art_design",
      "14": "cs",
    };
    const fallbackId = dirHit ? discFallbackMap[dirHit.disciplineCode] : undefined;
    return fallbackId ? UNDERGRAD_TRACK_RULES.find((t) => t.id === fallbackId) ?? null : null;
  })();

  const isAcademicStrong =
    profile.highlights.some((h) => h.includes("科研") || h.includes("论文")) ||
    ((profile.undergradTier === "c9" || profile.undergradTier === "985") &&
      profile.gpaRank === "top10");

  let suggestedGroups: SuggestedMajorGroup[] = [];
  let detectedTrackId = "custom";
  let detectedTrackLabel = "通用工科与热门方向";
  let defaultMathPreference: MathPreference = "balanced_math2_self";

  if (matchedTrack) {
    detectedTrackId = matchedTrack.id;
    detectedTrackLabel = matchedTrack.label;

    if (profile.crossMajorMode === "same") {
      suggestedGroups = [...matchedTrack.sameGroups];
      defaultMathPreference = matchedTrack.defaultMath;
    } else if (profile.crossMajorMode === "related") {
      suggestedGroups = [...matchedTrack.relatedGroups, ...matchedTrack.sameGroups.slice(0, 2)];
      defaultMathPreference = matchedTrack.relatedGroups[0]?.recommendedMath ?? matchedTrack.defaultMath;
    } else {
      suggestedGroups = [...matchedTrack.crossGroups];
      defaultMathPreference = matchedTrack.crossGroups[0]?.recommendedMath ?? "avoid_math";
    }
  } else if (majorText.length >= 2) {
    detectedTrackLabel = `「${majorText}」及关联方向`;
    if (profile.crossMajorMode === "same") {
      const rule = matchMajorRule(majorText, isAcademicStrong ? "学硕" : "专硕");
      const takesMath =
        (rule.examMath.includes("数学（") ||
          rule.examMath.includes("301") ||
          rule.examMath.includes("302") ||
          rule.examMath.includes("303")) &&
        !rule.examMath.includes("不考数学");
      defaultMathPreference = takesMath ? "balanced_math2_self" : "avoid_math";
      suggestedGroups = [
        {
          query: `${rule.code} ${majorText}`,
          label: `${rule.code} ${majorText}（本专业深造）`,
          tag: "贴合本科专业",
          examBrief: `${rule.examEnglish.split(" ")[0]} · ${rule.examMath.split("（")[0]} · ${rule.examMajor.split("（")[0]}`,
          recommendedDegree: isAcademicStrong ? "academic" : "professional",
          recommendedMath: defaultMathPreference,
        },
        ...CROSS_HOT_GROUPS.slice(0, 5),
      ];
    } else {
      suggestedGroups = [...CROSS_HOT_GROUPS];
      defaultMathPreference = CROSS_HOT_GROUPS[0].recommendedMath;
    }
  } else {
    suggestedGroups = [
      ...UNDERGRAD_TRACK_RULES[0].sameGroups.slice(0, 3),
      ...CROSS_HOT_GROUPS.slice(0, 3),
    ];
  }

  // 若拥有科研加分且为顶尖本科，优先将学硕组提到更靠前位置作为默认推荐
  if (isAcademicStrong && profile.crossMajorMode === "same") {
    const academicIdx = suggestedGroups.findIndex((g) => g.recommendedDegree === "academic");
    if (academicIdx > 0) {
      const [acad] = suggestedGroups.splice(academicIdx, 1);
      suggestedGroups.unshift(acad);
    }
  }

  const primary = suggestedGroups[0];
  const defaultDegreePreference: DegreePreference = isAcademicStrong
    ? "academic"
    : primary?.recommendedDegree ?? "either";

  if (
    defaultMathPreference !== "avoid_math" &&
    primary?.recommendedMath === "hardcore_math1_408"
  ) {
    defaultMathPreference = "hardcore_math1_408";
  }

  const schoolDesc = profile.undergradSchool.trim() || "当前本科背景";
  const majorDesc = majorText || "未填写专业";
  const modeDesc =
    profile.crossMajorMode === "same"
      ? "本专业深造"
      : profile.crossMajorMode === "related"
        ? "相近微跨"
        : "跨学科跨考";

  const summaryHint = matchedTrack
    ? `已根据「${schoolDesc} · ${majorDesc}」匹配【${detectedTrackLabel}】的「${modeDesc}」专业组${isAcademicStrong ? "（检测到科研/高绩点背景，已优先提升学硕权重）" : ""}`
    : majorText
      ? `已围绕「${majorDesc}（${modeDesc}）」生成适配专业组与常见热门方向`
      : "填写或点选第 1 步本科专业后，此处将自动刷新专属专业组";

  const enrichedGroups = suggestedGroups.map((g) =>
    enrichSuggestedGroup(g, profile, detectedTrackLabel),
  );

  return {
    detectedTrackId,
    detectedTrackLabel,
    summaryHint,
    defaultMajorQuery: enrichedGroups[0]?.query ?? "085404 计算机技术",
    defaultDegreePreference,
    defaultMathPreference,
    suggestedGroups: enrichedGroups,
  };
}

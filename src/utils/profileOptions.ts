import type {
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
  StudyModePreference,
  SubjectItem,
  TransferPreference,
  TuitionBudget,
  UndergradTier,
  UserProfile,
} from "../types/study";

interface RegionGroupOption {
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
  { value: "6to9", label: "6 ~ 9 小时", score: 82 },
  { value: "gte10", label: "10 小时及以上", score: 94 },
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
    DAILY_HOURS_OPTIONS.find((o) => o.value === (profile.dailyHours === "5to8" || profile.dailyHours === "gt8" ? "6to9" : profile.dailyHours)) ??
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

const trackedGoalFields = ["targetMajorQuery", "degreePreference", "mathPreference"] as const;

export function applyManualProfileChange(profile: UserProfile, patch: Partial<UserProfile>): UserProfile {
  const edited = trackedGoalFields.filter((field) => Object.prototype.hasOwnProperty.call(patch, field));
  if (!edited.length) return { ...profile, ...patch };
  return { ...profile, ...patch, manualGoalFields: [...new Set([...(profile.manualGoalFields ?? []), ...edited])] };
}

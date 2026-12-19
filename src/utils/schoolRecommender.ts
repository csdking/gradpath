import { admissionFacts, assessProject, findProject, projectStats, schoolProjects, selectProject } from "../db/admissionHistory";
import {
  REGION_GROUPS,
  UNDERGRAD_TIER_OPTIONS,
  ENGLISH_LEVEL_OPTIONS,
  TRANSFER_PREF_OPTIONS,
  JOINT_PROGRAM_PREF_OPTIONS,
  RECOMMENDATION_TIER_META,
  evaluateCandidateProfile,
  isComputingMajor,
  type CandidateEvaluation,
} from "./profileOptions";
import { redactCredentialText } from "./errorMessage";
import {
  CHINA_UNIVERSITY_CATALOG,
  findExactCatalogUniversity,
  inferTierFromCatalog,
  matchMajorRule,
  type CatalogUniversityEntry,
} from "../db/chinaUniversityCatalog";
import { findMajorDirectoryEntry } from "../db/majorDirectory";
import { matchMajorKnowledge } from "../db/majorKnowledgeBase";
import {
  findSchoolMajorRecord,
  findUniversitiesOfferingMajor,
  findSchoolsByMajorCode,
  withPublishedProject,
} from "../db/universityMajorDb";
import { generateId } from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import type {
  AiConfig,
  DegreePreference,
  MathPreference,
  PastPaperRecord,
  RecommendationTier,
  SchoolRecommendation,
  SubjectItem,
  UserProfile,
} from "../types/study";
import {
  type Major,
  type University,
} from "../types/university";
import { callAiJson } from "./aiClient";
import { isAiReady } from "./aiConfig";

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

// 相邻档约差 10 分。只用于相对排序，不代表考分、分数线或录取概率。
const BACKGROUND_LEVEL = { c9: 88, "985": 78, "211": 68, public_first: 57, second_private: 49, college_upgrade: 49 };

function schoolLevel(entry: CatalogUniversityEntry): number {
  const tier = inferTierFromCatalog(entry);
  if (tier === "211" && !entry.tags.includes("211")) return 63;
  if (tier !== "public_first") return BACKGROUND_LEVEL[tier];
  if (entry.tags.includes("双非强势")) return 58;
  return entry.tags.includes("省属一本") ? 54 : 49;
}

function generateOfflineRecommendations(
  profile: UserProfile,
  subjects: SubjectItem[],
  pastPapers: PastPaperRecord[],
): { recommendations: SchoolRecommendation[]; evaluation: CandidateEvaluation; warnings: string[] } {
  const evaluation = evaluateCandidateProfile(profile, subjects, pastPapers);
  const provinceSet = getSelectedProvinceSet(profile.preferredRegions);
  const home = findExactCatalogUniversity(profile.undergradSchool);
  const background = home && inferTierFromCatalog(home) === profile.undergradTier
    ? schoolLevel(home) : BACKGROUND_LEVEL[profile.undergradTier] ?? BACKGROUND_LEVEL.public_first;
  // 综合分已含本科背景，扣掉这部分再按成绩、模考、投入与跨考情况微调。
  const base = (UNDERGRAD_TIER_OPTIONS.find(o => o.value === profile.undergradTier) ?? UNDERGRAD_TIER_OPTIONS[3]).baseScore;
  const readiness = evaluation.overallScore - base * 0.26 - 47;
  const aggressive = profile.riskPreference === "aggressive";
  const conservative = profile.riskPreference === "conservative" || (profile.acceptTransfer === "no" && !aggressive);
  const center = background + Math.max(-4, Math.min(4, Math.round(readiness / 4) + Number(aggressive) - Number(conservative)));

  const query = profile.targetMajorQuery.trim() || "085404 计算机技术";
  const directory = findMajorDirectoryEntry(query);
  const code = query.toUpperCase().match(/\b(\d{4}[A-Z0-9]{2})\b/)?.[1] ?? (directory?.name.includes(query) ? directory.code : undefined);
  const catalog = code ? findSchoolsByMajorCode(code) : CHINA_UNIVERSITY_CATALOG;
  const warnings: string[] = [];
  const degree = profile.degreePreference === "academic" ? "学硕" : profile.degreePreference === "professional" ? "专硕" : undefined;
  const pool = catalog.flatMap(entry => {
    if (profile.regionZonePreference === "a_only" && entry.regionZone === "B区") return [];
    const original = findSchoolMajorRecord(entry.name, code ?? query, degree);
    if (!original || (code && original.majorCode !== code)) return [];
    const projects = schoolProjects(entry.name, original.majorCode);
    const mode = profile.studyModePreference === "part_time" ? "非全日制"
      : profile.studyModePreference === "full_time" ? "全日制" : undefined;
    const project = selectProject(projects, mode, profile.acceptJointProgram);
    if (projects.length && !project) return [];
    const record = project ? withPublishedProject(original, project) : original;
    const assessment = assessProject(project);
    const level = schoolLevel(entry);
    const isHome = entry === home;
    const peer = level === background || (background === 57 && [54, 58].includes(level));
    const inPreferredRegion = !provinceSet || provinceSet.has(entry.province);
    const zoneB = entry.regionZone === "B区";
    const strong = record.strengthLevel === "王牌A+" ? 5 : record.strengthLevel === "学科强势" ? 2 : 0;
    const city = ["北京", "上海", "杭州", "南京", "深圳", "广州", "武汉", "成都"].includes(entry.city);
    const difficulty = level + strong + Number(city) + assessment.pressure - (zoneB ? 3 : 0);
    const gap = difficulty - center;
    // 本校优先展示，仍按同一标尺定档。稀缺专业不从反方向补足名额。
    if (!isHome && (Math.abs(level - background) > 12 || Math.abs(gap) > 14)) return [];
    const uncertain = !assessment.canRate || (mode === "非全日制" && project?.mode !== mode);
    const tier: RecommendationTier = uncertain ? "reference" : gap > 5 ? "reach" : gap >= -5 ? "target"
      : assessment.canBeSafety && strong < 5 && !(strong && city) ? "safety" : "reference";
    const ideal = tier === "target" ? 0 : tier === "reach" ? 8 : tier === "safety" ? -8 : gap;
    const subjectFit = profile.mathPreference === "avoid_math" ? record.examMath.includes("不考数学")
      : profile.mathPreference === "hardcore_math1_408" ? record.examMath.includes("301") && (!isComputingMajor(record.majorCode) || record.examMajor.includes("408"))
      : record.examMath.includes("302");
    const industry = profile.acceptJointProgram === "prefer_industry" && JOINT_FRIENDLY_SCHOOLS.has(entry.name);
    const zoneFit = profile.regionZonePreference === "b_preferred" ? zoneB : !zoneB || tier === "safety";
    const careerFit = profile.careerGoal === "phd" && strong > 0;
    const evidenceBonus = project ? 12 : record.directorySource ? 8 : record.isExact ? 4 : 0;
    const score = 67 + (peer ? 6 : 0) + evidenceBonus + (subjectFit ? 2 : 0) +
      (industry || careerFit ? 3 : 0) + (isHome ? 4 : 0) + (inPreferredRegion ? 5 : -4) +
      (zoneFit ? 3 : -6) - (degree && degree !== record.degreeType ? 5 : 0) -
      Math.abs(gap) * 0.45 - Math.abs(gap - ideal) * 1.3;
    return [{ entry, record, isHome, peer, tier, level, inPreferredRegion, score, assessment }];
  });

  if (pool.length < 6) {
    warnings.push(`当前分区和相近层次内，仅匹配到 ${pool.length} 所「${code ?? query}」候选院校。已保留实际梯队，未用其他专业或跨度过大的院校补齐。`);
  }
  if (home && !pool.some(item => item.isHome)) {
    warnings.push(home.regionZone === "B区" && profile.regionZonePreference === "a_only"
      ? `${home.name}属于 B 区，已按「仅 A 区」排除。`
      : `内置库没有${home.name}符合「${code ?? query}」及当前培养偏好的项目，请核对本校当年招生目录。`);
  }

  const pick = (tier: RecommendationTier, count: number) => {
    const candidates = pool.filter(item => item.tier === tier);
    const chosen: typeof candidates = [];
    const byProvince = new Map<string, number>();
    // 同分时分散省份，避免目录中排在前面的城市占满候选。
    const priority = (item: typeof pool[number]) => (item.isHome ? 100 : 0) + item.score
      + (tier === "target" && item.peer ? 8 : 0) - (byProvince.get(item.entry.province) ?? 0) * 2;
    while (candidates.length && chosen.length < count) {
      const best = candidates.reduce((a, b) => priority(b) > priority(a) ? b : a);
      chosen.push(best);
      candidates.splice(candidates.indexOf(best), 1);
      byProvince.set(best.entry.province, (byProvince.get(best.entry.province) ?? 0) + 1);
    }
    return chosen;
  };

  const combined = [
    ...pick("target", 12),
    ...pick("reach", aggressive ? 6 : conservative ? 2 : 4),
    ...pick("safety", conservative ? 6 : aggressive ? 2 : 4),
  ];
  const references = pick("reference", Math.max(0, 20 - combined.length));
  if (combined.length === 20 && pool.some(item => item.isHome && item.tier === "reference")) {
    combined.pop();
    references.push(...pick("reference", 1));
  }
  if (!combined.length && references.length) warnings.push("缺少足够的同口径招录数据，以下仅作查校线索，暂不判断难度。");
  const recommendations: SchoolRecommendation[] = [...combined, ...references].map(item => {
    const { entry, record: combo, tier, isHome, peer, level, inPreferredRegion } = item;
    const schoolMatch = isHome ? "home" : peer ? "peer" : level > background ? "higher" : "lower";
    const examSummary = [combo.examMath, combo.examEnglish, combo.examMajor].map(s => s.split(" ")[0]).join(" + ");
    const specialBadges: string[] = [];
    if (isHome) specialBadges.push("本校");
    if (peer) specialBadges.push("本科同档");
    const { row, warnings: evidenceWarnings } = item.assessment;
    specialBadges.push(row ? `${row.source.year} 校方公示` : combo.directorySource ? "往年资料" : combo.isExact ? "校库档案 · 待核" : "方向推测 · 待核实");
    if (provinceSet) specialBadges.push(inPreferredRegion ? "意向区域" : "区域拓展");
    if (combo.examMath.includes("不考数学")) specialBadges.push("不考数学");
    const reasons = [
      isHome ? "本校可优先了解课程衔接、实验室和复试要求。未假定本校生享有降分或优先录取。"
        : peer ? `与本科同档，${entry.province === entry.city ? entry.city : entry.province + "·" + entry.city}${provinceSet && inPreferredRegion ? "符合地域偏好" : "可作为择校参考"}。建议比较统考名额和培养方向。`
        : level > background ? "院校层次高于本科，建议先对照近年统考名额和复试要求。"
        : "院校层次略低于本科，可结合目标学科实力和所在城市比较。",
    ];
    if (row) {
      const facts = admissionFacts(row).map(([label, value]) => `${label} ${value} 人`);
      if (facts.length) reasons.push(`${row.source.year} 年 · ${facts.join("，")}`);
      if (row.line == null) {
        const previous = combo.project?.years.find(year => year.line != null);
        if (previous) reasons.push(`${previous.source.year} 年复试线 ${previous.line} 分，仅作历史参考。`);
      }
    }
    if (combo.strengthLevel !== "常规招生") {
      reasons.push(`校库标注「${combo.strengthLevel}」，已上调专业竞争难度。`);
    }
    if (profile.acceptJointProgram !== "no" && JOINT_FRIENDLY_SCHOOLS.has(entry.name)) {
      reasons.push("可向学院核实联培名额、培养地点与报考代码。");
    } else if (profile.acceptTransfer === "open" && combo.examMajor.includes("408")) {
      reasons.push("可对照其他院校的 408 要求，提前核查调剂条件。");
    }

    const risks = [...evidenceWarnings];
    if (row) {
      if (row.note) risks.push(row.note);
      if (row.source.note) risks.push(row.source.note);
      if (combo.featureNote) risks.push(combo.featureNote);
      if (combo.project?.mode === "待核实") risks.push("该公示未单列学习方式，请核实培养方式。");
      if (tier === "reference") risks.push("缺少可比的分数或名额数据，暂不判为保底。");
    } else {
      risks.push(combo.isExact || combo.directorySource ? "缺少同口径招录数据，请核实当年招生目录。" : "按院校类型推测，尚未确认招生及考试科目。");
    }
    if (degree && degree !== combo.degreeType) risks.push("该专业代码对应的学位类型与你的偏好不同。");
    if (
      (profile.undergradTier === "second_private" || profile.undergradTier === "college_upgrade") &&
      (entry.tags.includes("34所自划线") || entry.tags.includes("985"))
    ) {
      risks.push("顶尖院校复试重视科研竞赛与本科课程基础，需尽早准备项目作品集或提前联系导师。");
    }
    if (profile.acceptTransfer === "no" && tier === "reach") {
      risks.push("你已设定不接受调剂，冲刺该校请务必紧盯下半年模考是否稳定达标，10月网报前果断定档。");
    }
    if (profile.requireDormitory || profile.tuitionBudget === "low") {
      risks.push("请核实该培养地点的住宿安排、学费及奖助标准。");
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
      risks.push("请按当年招生目录核对专业代码、科目和统考名额。");
    }

    const difficultyLabel =
      tier === "reference" ? "难度待核" : tier === "reach" ? "难度较高 · 建议冲刺" : tier === "target" ? "难度适中 · 匹配主力" : "相对稳妥 · 备选";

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
      studyMode: combo.project?.mode ?? "待核实",
      schoolMatch,
      directorySource: combo.directorySource,
      examPolitics: combo.examPolitics,
      examEnglish: combo.examEnglish,
      examMath: combo.examMath,
      examMajor: combo.examMajor,
      examSummary,
      referenceBooks: combo.referenceBooks,
      publishedLine: row?.line,
      publishedYear: row?.source.year,
      estimatedScoreRange: "",
      estimatedRetestScore: null,
      matchScore: Math.min(98, Math.round(item.score)),
      difficultyLabel,
      reasons: reasons.slice(0, 3),
      risks,
      specialBadges: specialBadges.slice(0, 4),
      inPreferredRegion,
      source: "offline",
    };
  });

  return { recommendations, evaluation, warnings };
}

interface AiRecommendationPayload {
  recommendations?: Array<{ universityName: string; reason: string }>;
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
  const rated = offline.recommendations.filter(r => r.tier !== "reference");
  if (!preferAi || !isAiReady(aiConfig) || !rated.length) {
    return {
      recommendations: offline.recommendations,
      evaluation: offline.evaluation,
      engine: "offline",
      warnings: offline.warnings,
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

  const userPrompt = `请在给定候选内按考生诉求为每档排序，优先分析适合的院校。保留原梯队和本校，不推测录取政策、分数或未提供的招生信息。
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

【候选院校】
${rated.map(r => [r.tier, r.universityName, r.city, r.majorCode, r.examSummary, ...r.specialBadges].join(" ")).join("\n")}
请按优先级返回 JSON，reason 用一句话说明具体备考建议。
{"recommendations":[{"universityName":"名单中的院校全称","reason":"针对考生的建议"}]}`;

  try {
    const parsed = await callAiJson<AiRecommendationPayload>(
      aiConfig,
      systemPrompt,
      userPrompt,
      36000,
    );
    const redact = (value: string) => redactCredentialText(value, [aiConfig.apiKey]);
    const advice = new Map<string, { rank: number; reason: string }>();
    for (const item of parsed.recommendations ?? []) {
      if (typeof item?.universityName !== "string" || typeof item.reason !== "string") continue;
      const name = item.universityName.trim();
      if (!item.reason.trim() || advice.has(name)) continue;
      if (!rated.some(r => r.universityName === name)) continue;
      advice.set(name, { rank: advice.size, reason: redact(item.reason.trim()) });
    }
    if (!advice.size) throw new Error("模型未返回可用的候选分析");
    // AI 只在同梯队内排序、补充建议，不能改写本校位置、专业、分区或校库信息。
    const recommendations = (["target", "reach", "safety", "reference"] as const).flatMap(tier => {
      const rank = (rec: SchoolRecommendation) => rec.schoolMatch === "home" ? -1
        : advice.get(rec.universityName)?.rank ?? advice.size;
      return offline.recommendations.filter(rec => rec.tier === tier).sort((a, b) => rank(a) - rank(b))
        .map(rec => {
          const extra = advice.get(rec.universityName);
          return extra ? { ...rec, source: "ai" as const, reasons: [...rec.reasons, `AI 建议 · ${extra.reason}`] } : rec;
        });
    });
    return { ...offline, recommendations, engine: "ai" };
  } catch (err) {
    return {
      recommendations: offline.recommendations,
      evaluation: offline.evaluation,
      engine: "offline",
      warnings: [
        ...offline.warnings,
        `AI 深度择校调用失败（${err instanceof Error ? err.message : "网络或接口异常"}），已自动切换本地智能择校引擎生成结果。`,
      ],
    };
  }
}

export function buildUniversityFromRecommendation(rec: SchoolRecommendation): University {
  const today = getTodayStr();
  const univId = generateId("univ");
  const majorId = generateId("major");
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
    // 仅导入与院系、方向及培养方式匹配的原始公示，未公布的字段保持为空。
    stats: projectStats(findProject(rec.universityName, {
      code: rec.majorCode, college: rec.college, name: rec.majorName, studyMode: rec.studyMode,
    }), majorId, () => generateId("stat")),
  };

  return {
    id: univId,
    name: rec.universityName,
    shortName: rec.shortName,
    province: rec.province,
    city: rec.city,
    regionZone: rec.regionZone,
    tags: rec.tags,
    targetLevel: rec.tier === "reference" ? "none" : rec.tier,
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
      specialNotes: `由「我的信息 · 智能择校」自动导入（梯队：${RECOMMENDATION_TIER_META[rec.tier].label}${rec.tier === "reference" ? "" : `，匹配度 ${rec.matchScore} 分`}）`,
    },
    majors: [major],
    updatedAt: today,
  };
}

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
  const code = group.query.toUpperCase().match(/\b(\d{4}[A-Z0-9]{2})\b/)?.[1];
  const offeringCount = code ? findSchoolsByMajorCode(code).length : findUniversitiesOfferingMajor(group.query, 600).length;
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
  includeDetails = true,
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
      if (matchedTrack.id === "humanities" && /汉语言|中国语言文学|中文/.test(majorText)) {
        suggestedGroups.sort((a, b) => Number(b.query.startsWith("050100")) - Number(a.query.startsWith("050100")));
      }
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
  const defaultDegreePreference = primary?.recommendedDegree ?? "either";

  defaultMathPreference = primary?.recommendedMath ?? defaultMathPreference;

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

  // 只有展开推荐理由时才需要统计开设院校、匹配书目。
  const groups = includeDetails
    ? suggestedGroups.map((group) => enrichSuggestedGroup(group, profile, detectedTrackLabel))
    : suggestedGroups;

  return {
    detectedTrackId,
    detectedTrackLabel,
    summaryHint,
    defaultMajorQuery: groups[0]?.query ?? "085404 计算机技术",
    defaultDegreePreference,
    defaultMathPreference,
    suggestedGroups: groups,
  };
}

export function resetProfileGoalToAutomatic(profile: UserProfile): UserProfile {
  const suggestion = deriveStep2FromProfile(profile, false);
  const automaticGoal = {
    targetMajorQuery: suggestion.defaultMajorQuery,
    degreePreference: suggestion.defaultDegreePreference,
    mathPreference: suggestion.defaultMathPreference,
  };
  return { ...profile, ...automaticGoal, automaticGoal, manualGoalFields: [] };
}

export function applyBackgroundProfileChange(profile: UserProfile, patch: Partial<UserProfile>): UserProfile {
  const merged = { ...profile, ...patch };
  const major = merged.undergradMajor.trim();
  if (!major || (major === profile.undergradMajor.trim() && merged.crossMajorMode === profile.crossMajorMode)) return merged;
  return resetProfileGoalToAutomatic(merged);
}

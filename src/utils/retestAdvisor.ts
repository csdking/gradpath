import { getLatestValidRetestScore } from "../db/studySeed";
import { examCohortFromDate } from "./examMilestones";
import { findMajorDirectoryEntry } from "../db/majorDirectory";
import { matchMajorKnowledge } from "../db/majorKnowledgeBase";
import { summarizeRetestScores } from "./examScoreLedger";
import { examSubjectKey, legacyExamScheme, resolveRetestExamScheme, type ExamSubject } from "./examScheme";
import type { SubjectItem, UserProfile } from "../types/study";
import type { Major, RegionZone, University } from "../types/university";

export interface NationalScoreLineRef {
  disciplineKey: string;
  label: string;
  areaATotal: number;
  areaASingle100: number;
  areaASingle150: number;
  areaBTotal: number;
  areaBSingle100: number;
  areaBSingle150: number;
  note: string;
}

export const NATIONAL_SCORE_LINE_YEAR = 2026;
export const NATIONAL_SCORE_LINE_SOURCE = "https://www.moe.gov.cn/jyb_xwfb/gzdt_gzdt/s5987/202602/W020260228373276320816.pdf";

const standardNote = "普通计划参考线，招生单位复试要求以当年公告为准。";
const clinicalNote = "临床医学、口腔医学、中医、针灸专业学位由招生单位自主划定复试线；此线供招生单位参考，也是该类考生调剂至其他专业的基本成绩要求。";

function scoreLine(
  disciplineKey: string,
  label: string,
  [areaATotal, areaASingle100, areaASingle150, areaBTotal, areaBSingle100, areaBSingle150]: [number, number, number, number, number, number],
  note = standardNote,
): NationalScoreLineRef {
  return { disciplineKey, label: `${disciplineKey} ${label}`, areaATotal, areaASingle100, areaASingle150, areaBTotal, areaBSingle100, areaBSingle150, note };
}

// The historical Single150 field means “full score over 100” in the official table.
export const NATIONAL_SCORE_LINES: NationalScoreLineRef[] = [
  scoreLine("01", "哲学", [326, 41, 62, 316, 38, 57]),
  scoreLine("02", "经济学", [324, 40, 60, 314, 37, 56]),
  scoreLine("03", "法学", [321, 40, 60, 311, 37, 56]),
  scoreLine("04", "教育学（其他学科专业）", [347, 48, 144, 337, 45, 135]),
  scoreLine("05", "文学", [354, 48, 72, 344, 45, 68]),
  scoreLine("06", "历史学", [341, 45, 135, 331, 42, 126]),
  scoreLine("07", "理学", [275, 35, 53, 265, 32, 48]),
  scoreLine("08", "工学（非照顾专业）", [264, 35, 53, 254, 32, 48]),
  scoreLine("09", "农学", [240, 33, 50, 230, 30, 45]),
  scoreLine("10", "医学（学术学位）", [294, 36, 108, 284, 33, 99]),
  scoreLine("11", "军事学", [260, 34, 51, 250, 31, 47]),
  scoreLine("12", "管理学（其他学科专业）", [332, 41, 62, 322, 38, 57]),
  scoreLine("13", "艺术学", [354, 38, 57, 344, 35, 53]),
  scoreLine("14", "交叉学科", [266, 35, 53, 256, 32, 48], "2026 年国家线按报考门类 14 划线。自设交叉方向请按招生目录中的报考代码和院校公告确认适用线。"),
  scoreLine("0351", "法律（专业学位）", [321, 40, 60, 311, 37, 56], "教育部将法律专业学位列入法学各学科专业，执行同一国家线。"),
  scoreLine("0403", "体育学（学术学位）", [310, 38, 114, 300, 35, 105]),
  scoreLine("0451", "教育／国际中文教育（专业学位）", [347, 48, 72, 337, 45, 68]),
  scoreLine("0452", "体育（专业学位）", [310, 38, 114, 300, 35, 105]),
  scoreLine("0454", "应用心理（专业学位）", [347, 48, 144, 337, 45, 135]),
  scoreLine("0651", "博物馆（专业学位）", [341, 45, 135, 331, 42, 126]),
  scoreLine("08-care", "工学照顾专业", [251, 33, 50, 241, 30, 45], "仅适用于教育部公布的工学照顾专业代码。"),
  scoreLine("105", "医学（专业学位）", [294, 36, 108, 284, 33, 99]),
  scoreLine("105-clinical", "临床医学类（专业学位，院校自划）", [294, 36, 108, 284, 33, 99], clinicalNote),
  scoreLine("1251", "工商管理（专业学位）", [146, 35, 70, 136, 30, 60]),
  scoreLine("1252", "公共管理（专业学位）", [168, 39, 78, 158, 34, 68]),
  scoreLine("1253", "会计（专业学位）", [199, 51, 102, 189, 46, 92]),
  scoreLine("1254", "旅游管理（专业学位）", [151, 35, 70, 141, 30, 60]),
  scoreLine("1255", "图书情报（专业学位）", [199, 51, 102, 189, 46, 92]),
  scoreLine("1256", "工程管理（专业学位）", [166, 39, 78, 156, 34, 68]),
  scoreLine("1257", "审计（专业学位）", [199, 51, 102, 189, 46, 92]),
];

const engineeringCare = new Set(["0801", "0806", "0807", "0815", "0818", "0819", "0824", "0825", "0826", "0827", "0828"]);

export type ScoreVerdictLevel =
  | "incomplete"
  | "unavailable"
  | "safe"
  | "borderline"
  | "adjust_a"
  | "adjust_b"
  | "below_line";

export interface ScoreEvaluationResult {
  level: ScoreVerdictLevel;
  totalScore: number;
  allFourEntered: boolean; // Historical callers use this as the completeness flag.
  allEntered: boolean;
  passAreaA: boolean;
  passAreaB: boolean;
  singleIssuesA: string[];
  singleIssuesB: string[];
  targetLine: number | null;
  diffToTarget: number | null;
  headline: string;
  advice: string;
}

export function inferDisciplineKeyFromMajorCode(code?: string): string {
  const value = code?.trim() ?? "";
  const group = value.slice(0, 4);
  if (group === "1258") return "1258";
  if (group === "0453") return "0451";
  if (engineeringCare.has(group)) return "08-care";
  if (["1051", "1052", "1057", "1059"].includes(group)) return "105-clinical";
  if (value.startsWith("105")) return "105";
  if (NATIONAL_SCORE_LINES.some((line) => line.disciplineKey === group)) return group;
  const discipline = value.slice(0, 2);
  return NATIONAL_SCORE_LINES.some((line) => line.disciplineKey === discipline) ? discipline : "08";
}

export function resolveScoreLineKey(majorCode: string | undefined, scheme: ExamSubject[], selectedKey?: string) {
  const management = scheme.some((paper) => paper.fullScore === 200);
  if (management && (majorCode?.trim().startsWith("1258") || selectedKey === "1258")) return "1258";
  const hasSelectedLine = NATIONAL_SCORE_LINES.some((line) => line.disciplineKey === selectedKey);
  const hasKnownDiscipline = NATIONAL_SCORE_LINES.some((line) => line.disciplineKey === majorCode?.trim().slice(0, 2));
  const candidate = hasSelectedLine ? selectedKey ?? ""
    : hasKnownDiscipline ? inferDisciplineKeyFromMajorCode(majorCode) : "";
  if (management) return /^125[1-7]$/.test(candidate) ? candidate : "";
  if (candidate) return candidate;
  const comprehensive = scheme.find((paper) => paper.fullScore === 300);
  if (!comprehensive) return majorCode ? "" : "08";
  if (comprehensive.code === "313") return "06";
  if (["311", "312"].includes(comprehensive.code)) return "04";
  if (comprehensive.code === "346") return "0452";
  if (comprehensive.code === "347") return "0454";
  if (comprehensive.code === "348") return "0651";
  if (["306", "307", "308", "349", "350", "352", "353"].includes(comprehensive.code)) return "10";
  return "";
}

export const HOSPITAL_MANAGEMENT_LINE_NOTE = "教育部 2026 年原表未单列 1258 医院管理国家线。请核查当年招生单位简章与官方公告。";

const representativeMajorCodes: Record<string, string> = {
  "01": "010101", "02": "020101", "03": "030101", "0351": "035101", "05": "050101",
  "07": "070101", "08-care": "080100", "09": "090101", "11": "110100",
  "12": "120100", "13": "130100", "14": "140100",
  "04": "040100", "0403": "040300", "0451": "045101", "0452": "045201", "0454": "045400",
  "06": "060200", "0651": "065100", "08": "085404", "10": "100201",
  "105": "105500", "105-clinical": "105101",
};

export function parseRetestTarget(query: string) {
  const text = query.normalize("NFKC").trim();
  const code = text.match(/(?<![a-z0-9])\d{4}[a-z0-9]{2}(?![a-z0-9])/i)?.[0]?.toUpperCase();
  const directory = findMajorDirectoryEntry(text);
  return {
    code: code ?? directory?.code,
    name: code ? text.replace(new RegExp(code, "i"), "").replace(/^[\s・·:：-]+|[\s・·:：-]+$/g, "") || directory?.name : directory?.name ?? text,
    degreeType: !code || directory?.code === code ? directory?.degreeType : undefined,
  };
}

export function resolveRetestContext(
  subjects: SubjectItem[],
  profileQuery: string,
  disciplineKey: string,
  major?: Parameters<typeof resolveRetestExamScheme>[1],
) {
  const profile = parseRetestTarget(profileQuery);
  const manualCode = /^125[1-8]$/.test(disciplineKey)
    ? disciplineKey.padEnd(6, "0") : representativeMajorCodes[disciplineKey];
  const code = disciplineKey ? manualCode : profile.code;
  const template = code && !major
    ? matchMajorKnowledge(disciplineKey ? code : `${code} ${profile.name ?? ""}`.trim(),
      disciplineKey ? undefined : profile.degreeType)
    : undefined;
  const manualSubjectScheme = !major && !disciplineKey && subjects.length > 0 &&
    new Set(subjects.map(examSubjectKey)).size === subjects.length;
  const scheme = manualSubjectScheme ? subjects : resolveRetestExamScheme(subjects, major ?? template);
  const goalCode = major?.code ?? profile.code;
  const inferredDisciplineKey = resolveScoreLineKey(goalCode, scheme);
  const effectiveDisciplineKey = resolveScoreLineKey(major ? goalCode : code ?? (disciplineKey ? undefined : goalCode), scheme, disciplineKey);
  return { scheme, profile, inferredDisciplineKey, effectiveDisciplineKey };
}

const comprehensiveScoreLines = new Set(["04", "0403", "0452", "0454", "06", "0651", "10", "105", "105-clinical"]);

export function getSingleSubjectThreshold(line: NationalScoreLineRef, fullScore: number, zone: "A" | "B") {
  const hundred = zone === "A" ? line.areaASingle100 : line.areaBSingle100;
  const business = zone === "A" ? line.areaASingle150 : line.areaBSingle150;
  const officialFull = comprehensiveScoreLines.has(line.disciplineKey) ? 300
    : /^125[1-7]$/.test(line.disciplineKey) ? 200 : 150;
  if (fullScore === 100) return { score: hundred, official: true };
  if (fullScore === officialFull) return { score: business, official: true };
  return { score: Math.round(hundred * fullScore / 100), official: false };
}

export function getNationalScoreLine(key: string) {
  return NATIONAL_SCORE_LINES.find((line) => line.disciplineKey === key);
}

export type PreliminaryScore = Pick<ExamSubject, "name" | "fullScore"> & { score: number | null };

export function resolveAdjustmentRegion(level: ScoreEvaluationResult["level"], selected?: "all" | RegionZone) {
  return selected ?? (level === "adjust_b" ? "B区" : "all");
}

export function evaluatePreliminaryScore(params: {
  disciplineKey: string;
  scores?: PreliminaryScore[];
  politics?: number | null;
  english?: number | null;
  pro1?: number | null;
  pro2?: number | null;
  targetUniv?: University | null;
  targetMajor?: Major | null;
}): ScoreEvaluationResult {
  const { disciplineKey, targetUniv, targetMajor } = params;
  const line = getNationalScoreLine(disciplineKey);
  const scores = params.scores ?? [
    { name: "政治", fullScore: 100, score: params.politics ?? null },
    { name: "外国语", fullScore: 100, score: params.english ?? null },
    { name: "业务课一", fullScore: 150, score: params.pro1 ?? null },
    { name: "业务课二", fullScore: 150, score: params.pro2 ?? null },
  ];
  const { allEntered, totalScore } = summarizeRetestScores(scores);
  const latestTargetLine = getLatestValidRetestScore(targetMajor?.stats ?? [])?.retestScore ?? null;

  if (!allEntered) {
    return {
      level: "incomplete",
      totalScore,
      allEntered,
      allFourEntered: allEntered,
      passAreaA: false,
      passAreaB: false,
      singleIssuesA: [],
      singleIssuesB: [],
      targetLine: latestTargetLine,
      diffToTarget: null,
      headline: `请先录入初试 ${scores.length} 科成绩（或估分）`,
      advice: "成绩录齐后，对照 A/B 区参考国家线和主目标历史复试线。",
    };
  }

  if (!line) {
    return {
      level: "unavailable", totalScore, allEntered, allFourEntered: allEntered,
      passAreaA: false, passAreaB: false, singleIssuesA: [], singleIssuesB: [],
      targetLine: latestTargetLine, diffToTarget: null,
      headline: disciplineKey === "1258" ? `总分 ${totalScore} 分，医院管理分数线待核查`
        : `总分 ${totalScore} 分，请选择适用的国家线`,
      advice: disciplineKey === "1258" ? HOSPITAL_MANAGEMENT_LINE_NOTE
        : "请选择报考门类及专业学位类别，系统才能判断是否过线。",
    };
  }

  const issues = (zone: "A" | "B") => scores.flatMap(({ score, fullScore, name }) => {
    const threshold = getSingleSubjectThreshold(line, fullScore, zone);
    return score! < threshold.score
      ? [`${name}（${score}）低于 ${zone} 区${threshold.official ? "线" : "折算参考"}（${threshold.score}）`] : [];
  });
  const singleIssuesA = issues("A");
  const singleIssuesB = issues("B");

  const passAreaA = totalScore >= line.areaATotal && singleIssuesA.length === 0;
  const passAreaB = totalScore >= line.areaBTotal && singleIssuesB.length === 0;
  const diffToTarget =
    latestTargetLine !== null ? totalScore - latestTargetLine : null;

  if (disciplineKey === "105-clinical" && !passAreaB) {
    return {
      level: "below_line", allEntered, allFourEntered: allEntered, totalScore, passAreaA, passAreaB,
      singleIssuesA, singleIssuesB, targetLine: latestTargetLine, diffToTarget,
      headline: `总分 ${totalScore} 分，未达到 B 区发布的临床医学类参考线`,
      advice: clinicalNote,
    };
  }
  if (!passAreaB) {
    return {
      level: "below_line",
      totalScore,
      allFourEntered: true,
      allEntered,
      passAreaA: false,
      passAreaB: false,
      singleIssuesA,
      singleIssuesB,
      targetLine: latestTargetLine,
      diffToTarget,
      headline: `总分 ${totalScore} 分，暂低于 B 区参考国家线（${line.areaBTotal}）或存在单科受限`,
      advice:
        "正常无法进入普通全日制统招复试或调剂。建议立即复盘是单科卡线还是总分差距，客观评估二战提分空间、非全日制特殊项目或春招求职。",
    };
  }

  if (targetUniv && latestTargetLine !== null) {
    const isZoneBGoal = targetUniv.regionZone === "B区";
    const passesGoalNational = isZoneBGoal ? passAreaB : passAreaA;

    if (passesGoalNational && diffToTarget !== null && diffToTarget >= 15) {
      return {
        level: "safe",
        totalScore,
        allFourEntered: true,
      allEntered,
        passAreaA,
        passAreaB,
        singleIssuesA,
        singleIssuesB,
        targetLine: latestTargetLine,
        diffToTarget,
        headline: `总分 ${totalScore} 分，领先「${targetUniv.shortName}」参考复试线 ${diffToTarget} 分（优势较大）`,
        advice:
          "建议立刻把重心转入一志愿复试：尽快整理简历联系导师、背熟英文自我介绍，并按复试科目查漏补缺，切忌因初试高分而轻视差额复试。",
      };
    }

    if (passesGoalNational && diffToTarget !== null && diffToTarget >= -5) {
      return {
        level: "borderline",
        totalScore,
        allFourEntered: true,
      allEntered,
        passAreaA,
        passAreaB,
        singleIssuesA,
        singleIssuesB,
        targetLine: latestTargetLine,
        diffToTarget,
        headline: `总分 ${totalScore} 分，处于「${targetUniv.shortName}」复试线附近（${diffToTarget >= 0 ? `+${diffToTarget}` : diffToTarget} 分，擦线博弈）`,
        advice:
          "一志愿复试与调剂 B 计划必须双线并行！一边全力冲刺复试逆袭，一边在第 3 页签筛选 3-5 所备选调剂院校提前关注缺额。",
      };
    }

    return {
      level: passAreaA ? "adjust_a" : "adjust_b",
      totalScore,
      allFourEntered: true,
      allEntered,
      passAreaA,
      passAreaB,
      singleIssuesA,
      singleIssuesB,
      targetLine: latestTargetLine,
      diffToTarget,
      headline: passAreaA
        ? `总分 ${totalScore} 分（过 A 区线），预计低于一志愿线，建议主攻 A/B 区调剂`
        : `总分 ${totalScore} 分（过 B 区线未过 A 区线），重点锁定 B 区调剂`,
      advice: passAreaA
        ? "已达 A 区参考国家线。请核对招生单位公布的调剂专业范围、初试科目和缺额。"
        : "受限于 A 区总分或单科线，仅可调剂 B 区（广西/云南/贵州/甘肃/宁夏/青海/新疆/内蒙/海南/西藏）院校，请立刻在「调剂选校」中筛选 B 区高校。",
    };
  }

  return {
    level: passAreaA ? "adjust_a" : "adjust_b",
    totalScore,
    allFourEntered: true,
    allEntered,
    passAreaA,
    passAreaB,
    singleIssuesA,
    singleIssuesB,
    targetLine: null,
    diffToTarget: null,
    headline: passAreaA
      ? `总分 ${totalScore} 分，已达到 A 区参考国家线（${line.areaATotal}）`
      : `总分 ${totalScore} 分，已达到 B 区参考国家线（${line.areaBTotal}）`,
    advice:
      "尚未关联具体主目标历史复试线。若你报考了具体院校，请对照其官网近 3 年复试线判断能否进一志愿复试，并同步备好调剂方案。",
  };
}

export function generateMentorEmailTemplate(params: {
  examDate?: string;
  universityName?: string;
  majorName?: string;
  totalScore?: number | null;
  profile: UserProfile;
  scores?: PreliminaryScore[];
}): string {
  const school = params.universityName || "贵校";
  const major = params.majorName || params.profile.targetMajorQuery || "贵院相关专业";
  const undergrad =
    params.profile.undergradSchool && params.profile.undergradMajor
      ? `${params.profile.undergradSchool}${params.profile.undergradMajor}专业`
      : "【请填写本科院校及专业】";
  const scoreLine = params.totalScore != null
    ? `初试总分 ${params.totalScore} 分`
    : "初试总分【请填写】";
  const details = (params.scores ?? legacyExamScheme.map((paper) => ({ ...paper, score: null })))
    .map(({ name, score }) => `${name} ${score ?? "【请填写】"}`).join("、");

  return `主题：考研复试自荐 - 【你的姓名】 - 报考${school}${major}（${scoreLine}）

尊敬的【XX】老师：
您好！

我是${examCohortFromDate(params.examDate ?? "") ?? "202X"}届考生【你的姓名】，本科就读于${undergrad}。今年报考了${school}${major}方向，${scoreLine}（${details}）。

在认真研读了您的主页与近年发表的研究成果后，我对您在【请填写老师具体研究方向，例如：大模型推理/智能制造/区域经济】领域的工作非常感兴趣。本科期间，我系统学习了专业核心课程（GPA/排名：【请补充】），并参与过【简述1项毕设、竞赛或科研项目经历及你负责的核心工作】，具备较好的【编程/实验/数据分析/文献检索】基础。

如果能有幸加入您的课题组深造，我将踏实完成科研任务并积极参与组会讨论。随信附上我的个人简历、本科成绩单及相关证明材料，恳请老师在百忙之中审阅！如有机会参加面试或提前沟通，我将不胜荣幸。

祝您工作顺利、身体健康！

此致
敬礼！
学生：【你的姓名】
联系电话：【手机号】
邮箱：【你的邮箱】`;
}

export function generateEnglishIntroTemplate(params: {
  universityName?: string;
  majorName?: string;
  profile: UserProfile;
}): string {
  const school = params.universityName || "your esteemed university";
  const major = params.majorName || params.profile.targetMajorQuery || "my target major";
  const undergrad = params.profile.undergradSchool || "[Your Undergraduate University]";
  const uMajor = params.profile.undergradMajor || "[Your Undergraduate Major]";

  return `Good morning/afternoon, dear professors. It is my great honor to have this opportunity for the interview. My name is [Your Name], and I graduated from ${undergrad}, majoring in ${uMajor}.

During my undergraduate study, I built a solid foundation in core courses and developed strong analytical and problem-solving skills. For my graduation thesis / project on [Project Topic], I was responsible for [Key Work & Tools Used], which deepened my passion for academic research.

I am applying for ${major} at ${school} because of its strong research atmosphere and outstanding faculty. If admitted, I plan to focus on [Specific Interest] and strive to publish meaningful work under my advisor's guidance.

Thank you very much for your time and attention!`;
}

export const RETEST_INTERVIEW_FAQS: Array<{
  question: string;
  intent: string;
  framework: string;
}> = [
  {
    question: "1. 请用 2 分钟做个中文/英文自我介绍。",
    intent: "考察表达逻辑、核心亮点提炼与英文口语基本功。",
    framework: "姓名背景（15秒）→ 本科成绩与核心项目/毕设（45秒）→ 为何报考本校与读研规划（30秒）。",
  },
  {
    question: "2. 介绍一下你的本科毕业设计（或印象最深的一个项目）。",
    intent: "90% 必考题！最容易顺着项目深挖专业基础知识。",
    framework: "研究背景痛点 → 你采用的技术/方法与创新点 → 遇到的难点与如何解决 → 实验/实证结果（切忌吹牛）。",
  },
  {
    question: "3. 为什么报考我们学校/为什么选择跨考/调剂到我校？",
    intent: "考察报考诚意与稳定性，避免录取后放弃。",
    framework: "学校学科平台/城市优势 + 具体某位导师或课题组研究方向契合 + 自身专业能力匹配（调剂考生务必表达第一选择珍惜）。",
  },
  {
    question: "4. 本科成绩单上某门课分数不高（或有跨考背景），怎么解释？",
    intent: "考察抗压能力、自我认知与专业补救态度。",
    framework: "坦诚承认当年投入不足或跨考差异（不甩锅）→ 说明后续通过自学/备考已补齐相关核心知识并体现初试成绩证明。",
  },
  {
    question: "5. 专业课随机抽题提问（或英文专业文献翻译）。",
    intent: "考察专业核心概念扎实程度与临场应变。",
    framework: "会多少答多少：先给核心定义，再举应用场景或公式；确实不会直接坦诚说明“这块目前了解较浅，复试后会重点补充”，绝不瞎编。",
  },
  {
    question: "6. 如果被录取，你对研究生三年的科研/学习规划是什么？",
    intent: "考察读研动机是否清晰、是否踏实肯干。",
    framework: "研一：修完学分并读透课题组 30+ 篇经典文献；研二：确定开题并产出实验/论文初稿；研三：高质量完成毕业论文或继续深造/就业准备。",
  },
];

export const ADJUSTMENT_RULES: Array<{ title: string; detail: string }> = [
  {
    title: "1. 调剂基本硬门槛（缺一不可）",
    detail:
      "初试总分与各科单科分必须同时达到「第一志愿报考专业」在调入地区的全国初试成绩基本要求（A/B区国家线），且调入专业与一志愿专业相同或相近（同一学科门类为主，专硕与学硕互调需看接收单位细则）。",
  },
  {
    title: "2. 3 个平行志愿与锁定时间规则",
    detail:
      "研招网调剂系统每次最多同时填报 3 个平行志愿，提交后会被招生单位锁定（一般 24–36 小时，各校不同）。锁定期间无法修改，建议留 1 个保底、1 个稳妥、1 个冲刺。",
  },
  {
    title: "3. 复试通知与“待录取”互斥规则",
    detail:
      "你可以同时接受多所不冲突学校的复试通知；但一旦在系统里点击接受某校的「待录取通知」，其余志愿将全部失效，不可再改！点击前务必全家确认。",
  },
  {
    title: "4. 提前联系 ≠ 绕开系统，系统才是最终凭证",
    detail:
      "很多院校会在系统开放前收集预调剂意向表，但所有正规调剂复试与拟录取都必须走中国研究生招生信息网（yz.chsi.com.cn）调剂服务系统。",
  },
];

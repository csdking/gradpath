import {
  CHINA_UNIVERSITY_CATALOG,
  type CatalogUniversityEntry,
} from "../db/chinaUniversityCatalog";
import type { UserProfile } from "../types/study";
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

/**
 * 近年全国硕士研究生招生考试参考国家线（学术/专硕常见门类基准，实际以当年教育部公布为准）
 */
export const NATIONAL_SCORE_LINES: NationalScoreLineRef[] = [
  {
    disciplineKey: "08",
    label: "08 工学（含计算机/电子信息/机械等）",
    areaATotal: 273,
    areaASingle100: 37,
    areaASingle150: 56,
    areaBTotal: 263,
    areaBSingle100: 34,
    areaBSingle150: 51,
    note: "热门院校计算机/电子信息实际院线常比国家线高 40–100 分。",
  },
  {
    disciplineKey: "07",
    label: "07 理学（数学/物理/化学/生物等）",
    areaATotal: 288,
    areaASingle100: 41,
    areaASingle150: 62,
    areaBTotal: 278,
    areaBSingle100: 38,
    areaBSingle150: 57,
    note: "单科线相对工学略高，注意数学或专业课单科达标。",
  },
  {
    disciplineKey: "02",
    label: "02 经济学（金融/应用统计/理论经济学）",
    areaATotal: 338,
    areaASingle100: 48,
    areaASingle150: 72,
    areaBTotal: 328,
    areaBSingle100: 45,
    areaBSingle150: 68,
    note: "经管类国家线逐年波动较小但名校竞争激烈。",
  },
  {
    disciplineKey: "12",
    label: "12 管理学（会计/工商/公共管理等）",
    areaATotal: 347,
    areaASingle100: 49,
    areaASingle150: 74,
    areaBTotal: 337,
    areaBSingle100: 46,
    areaBSingle150: 69,
    note: "注：MBA/MPAcc 等 300 分制管理类联考国家线约 A区 162–201 / B区 152–191。",
  },
  {
    disciplineKey: "03",
    label: "03 法学（法学/法律硕士/社会工作）",
    areaATotal: 331,
    areaASingle100: 45,
    areaASingle150: 68,
    areaBTotal: 321,
    areaBSingle100: 42,
    areaBSingle150: 63,
    note: "法硕非法学与法学近年来院线普遍高于国家线 20–40 分。",
  },
  {
    disciplineKey: "04",
    label: "04 教育学（教育硕士/心理学等）",
    areaATotal: 350,
    areaASingle100: 51,
    areaASingle150: 77,
    areaBTotal: 340,
    areaBSingle100: 48,
    areaBSingle150: 72,
    note: "教育学与新传、文学同属高国家线门类，注意政治英语单科。",
  },
  {
    disciplineKey: "05",
    label: "05 文学（中文/新闻传播/外语等）",
    areaATotal: 365,
    areaASingle100: 55,
    areaASingle150: 83,
    areaBTotal: 355,
    areaBSingle100: 52,
    areaBSingle150: 78,
    note: "英语与政治单科线要求高，过单科线至关重要。",
  },
  {
    disciplineKey: "06",
    label: "06 历史学",
    areaATotal: 345,
    areaASingle100: 49,
    areaASingle150: 74,
    areaBTotal: 335,
    areaBSingle100: 46,
    areaBSingle150: 69,
    note: "调剂缺额相对集中在地方师范及综合类院校。",
  },
  {
    disciplineKey: "10",
    label: "10 医学（临床医学/口腔/药学等）",
    areaATotal: 304,
    areaASingle100: 42,
    areaASingle150: 126,
    areaBTotal: 294,
    areaBSingle100: 39,
    areaBSingle150: 117,
    note: "306 西医综合满分为 300 分（单科线按 150 分制的 3 倍或对应比例）。",
  },
  {
    disciplineKey: "09",
    label: "09 农学",
    areaATotal: 251,
    areaASingle100: 33,
    areaASingle150: 50,
    areaBTotal: 241,
    areaBSingle100: 30,
    areaBSingle150: 45,
    note: "调剂机会相对充足，关注农林高校官方调剂公告。",
  },
  {
    disciplineKey: "13",
    label: "13 艺术学（设计/音乐/美术等）",
    areaATotal: 362,
    areaASingle100: 40,
    areaASingle150: 60,
    areaBTotal: 352,
    areaBSingle100: 37,
    areaBSingle150: 56,
    note: "专业课分值大，同时不能忽视英语政治单科门槛。",
  },
];

export type ScoreVerdictLevel =
  | "incomplete"
  | "safe"
  | "borderline"
  | "adjust_a"
  | "adjust_b"
  | "below_line";

export interface ScoreEvaluationResult {
  level: ScoreVerdictLevel;
  totalScore: number;
  allFourEntered: boolean;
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
  if (!code || code.trim().length < 2) return "08";
  const prefix = code.trim().slice(0, 2);
  return NATIONAL_SCORE_LINES.some((item) => item.disciplineKey === prefix)
    ? prefix
    : "08";
}

export function evaluatePreliminaryScore(params: {
  disciplineKey: string;
  politics: number | null;
  english: number | null;
  pro1: number | null;
  pro2: number | null;
  targetUniv?: University | null;
  targetMajor?: Major | null;
}): ScoreEvaluationResult {
  const { disciplineKey, politics, english, pro1, pro2, targetUniv, targetMajor } =
    params;
  const line =
    NATIONAL_SCORE_LINES.find((l) => l.disciplineKey === disciplineKey) ??
    NATIONAL_SCORE_LINES[0];

  const allFourEntered =
    politics !== null && english !== null && pro1 !== null && pro2 !== null;
  const totalScore =
    (politics ?? 0) + (english ?? 0) + (pro1 ?? 0) + (pro2 ?? 0);

  const latestTargetLine =
    targetMajor && targetMajor.stats.length > 0
      ? [...targetMajor.stats]
          .sort((a, b) => b.year - a.year)
          .find((s) => s.retestScore !== null)?.retestScore ?? null
      : null;

  if (!allFourEntered) {
    return {
      level: "incomplete",
      totalScore,
      allFourEntered: false,
      passAreaA: false,
      passAreaB: false,
      singleIssuesA: [],
      singleIssuesB: [],
      targetLine: latestTargetLine,
      diffToTarget: latestTargetLine !== null ? totalScore - latestTargetLine : null,
      headline: "请先录入初试 4 科成绩（或估分）",
      advice:
        "填完政治、英语、业务课一、业务课二后，将自动对照 A/B 区参考国家线与主目标复试线给出复试/调剂策略。",
    };
  }

  const singleIssuesA: string[] = [];
  if ((politics ?? 0) < line.areaASingle100)
    singleIssuesA.push(`政治(${politics}) < A区线(${line.areaASingle100})`);
  if ((english ?? 0) < line.areaASingle100)
    singleIssuesA.push(`英语(${english}) < A区线(${line.areaASingle100})`);
  if ((pro1 ?? 0) < line.areaASingle150)
    singleIssuesA.push(`业务课一(${pro1}) < A区线(${line.areaASingle150})`);
  if (
    disciplineKey !== "10" &&
    (pro2 ?? 0) < line.areaASingle150
  ) {
    singleIssuesA.push(`业务课二(${pro2}) < A区线(${line.areaASingle150})`);
  }

  const singleIssuesB: string[] = [];
  if ((politics ?? 0) < line.areaBSingle100)
    singleIssuesB.push(`政治(${politics}) < B区线(${line.areaBSingle100})`);
  if ((english ?? 0) < line.areaBSingle100)
    singleIssuesB.push(`英语(${english}) < B区线(${line.areaBSingle100})`);
  if ((pro1 ?? 0) < line.areaBSingle150)
    singleIssuesB.push(`业务课一(${pro1}) < B区线(${line.areaBSingle150})`);
  if (
    disciplineKey !== "10" &&
    (pro2 ?? 0) < line.areaBSingle150
  ) {
    singleIssuesB.push(`业务课二(${pro2}) < B区线(${line.areaBSingle150})`);
  }

  const passAreaA = totalScore >= line.areaATotal && singleIssuesA.length === 0;
  const passAreaB = totalScore >= line.areaBTotal && singleIssuesB.length === 0;
  const diffToTarget =
    latestTargetLine !== null ? totalScore - latestTargetLine : null;

  if (!passAreaB) {
    return {
      level: "below_line",
      totalScore,
      allFourEntered: true,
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
        ? "你已具备调剂 A/B 区高校资格！请抓住出分到调剂系统开放前的黄金时间窗口，筛选同专业代码（前 4 位相同或相近）的缺额院校发邮件自荐。"
        : "受限于 A 区总分或单科线，仅可调剂 B 区（广西/云南/贵州/甘肃/宁夏/青海/新疆/内蒙/海南/西藏）院校，请立刻在「调剂选校」中筛选 B 区高校。",
    };
  }

  return {
    level: passAreaA ? "adjust_a" : "adjust_b",
    totalScore,
    allFourEntered: true,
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
  universityName?: string;
  majorName?: string;
  totalScore?: number | null;
  profile: UserProfile;
}): string {
  const school = params.universityName || "贵校";
  const major = params.majorName || params.profile.targetMajorQuery || "贵院相关专业";
  const undergrad =
    params.profile.undergradSchool && params.profile.undergradMajor
      ? `${params.profile.undergradSchool}${params.profile.undergradMajor}专业`
      : "【请填写本科院校及专业】";
  const scoreLine =
    params.totalScore && params.totalScore > 0
      ? `初试总分 ${params.totalScore} 分`
      : "初试成绩【请填写总分及各科分数】";

  return `主题：考研复试自荐 - 【你的姓名】 - 报考${school}${major}（${scoreLine}）

尊敬的【XX】老师：
您好！

我是202X届考生【你的姓名】，本科就读于${undergrad}。今年报考了${school}${major}方向，${scoreLine}（政治 XX、英语 XX、业务一 XX、业务二 XX）。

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

export function searchAdjustmentCandidates(params: {
  keyword: string;
  regionFilter: "all" | RegionZone;
  tierFilter: "all" | "985_211" | "ordinary";
  excludeNames?: string[];
  limit?: number;
}): CatalogUniversityEntry[] {
  const kw = params.keyword.trim().toLowerCase();
  const excluded = new Set((params.excludeNames ?? []).map((n) => n.trim()));

  const filtered = CHINA_UNIVERSITY_CATALOG.filter((entry) => {
    if (excluded.has(entry.name)) return false;
    if (params.regionFilter !== "all" && entry.regionZone !== params.regionFilter) {
      return false;
    }
    if (params.tierFilter === "985_211") {
      if (!entry.tags.includes("985") && !entry.tags.includes("211") && !entry.tags.includes("双一流")) {
        return false;
      }
    } else if (params.tierFilter === "ordinary") {
      if (entry.tags.includes("985")) return false;
    }

    if (!kw) return true;
    const text = `${entry.name} ${entry.shortName} ${entry.province} ${entry.city} ${entry.tags.join(" ")}`.toLowerCase();
    return text.includes(kw);
  });

  // 调剂视角优先排序：B区或双非/211更容易出现调剂缺额，985放后面
  const sorted = [...filtered].sort((a, b) => {
    const scoreOf = (e: CatalogUniversityEntry) => {
      let s = 0;
      if (e.regionZone === "B区") s += 4;
      if (e.tags.includes("985")) s -= 3;
      else if (e.tags.includes("211")) s += 1;
      else s += 2;
      return s;
    };
    return scoreOf(b) - scoreOf(a);
  });

  return sorted.slice(0, params.limit ?? 30);
}

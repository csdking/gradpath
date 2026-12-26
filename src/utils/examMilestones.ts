import type { ExamMilestone, ExamTarget, StudyState } from "../types/study";

export const DEFAULT_INITIAL_EXAM_DATE = "2026-12-19";

export function parseLocalExamDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  if (year < 999 || year >= 9999) return null;
  const date = new Date(0);
  date.setHours(12, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

/** Compare Gregorian calendar dates using the local components of today. */
export function calcDaysUntilExam(dateStr: string, now = new Date()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || dateStr.startsWith("0000") || !Number.isFinite(now.getTime())) return null;
  const target = new Date(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(target.getTime()) || target.toISOString().slice(0, 10) !== dateStr) return null;
  const today = new Date(0);
  today.setUTCFullYear(now.getFullYear(), now.getMonth(), now.getDate());
  return (target.getTime() - today.getTime()) / 86_400_000;
}

export function milestoneCountdown(days: number | null) {
  if (days === null) return "日期无效";
  if (days === 0) return "今天";
  return days > 0 ? `还有 ${days} 天` : `已过 ${Math.abs(days)} 天`;
}

export function examCohortFromDate(value: string): number | undefined {
  const date = parseLocalExamDate(value);
  return date ? date.getFullYear() + 1 : undefined;
}

export function defaultExamTarget(cohort: number): ExamTarget {
  if (!Number.isInteger(cohort) || cohort < 1000 || cohort > 9999) throw new RangeError("无效考研届次");
  const year = cohort - 1;
  const lastDay = new Date(year, 11, 31, 12);
  const day = 24 - ((lastDay.getDay() + 1) % 7);
  return { label: `${cohort} 考研`, date: `${String(year).padStart(4, "0")}-12-${day}` };
}

function examCohortFromLabel(label: string): number | undefined {
  const match = /^(\d{4})$|(?<![\w.])(\d{4})\s*(?:届|年考研|年\s*研究生|考研)/.exec(label.trim());
  const prefixed = /(?:考研|备战|目标届次|研考|初试)\s*(\d{4})(?![\w.])/.exec(label);
  const cohort = Number(match?.[1] ?? match?.[2] ?? prefixed?.[1]);
  return cohort >= 1000 ? cohort : undefined;
}

export function recentExamTargets(today = new Date()): ExamTarget[] {
  const year = today.getFullYear();
  const examDay = parseLocalExamDate(defaultExamTarget(year + 1).date)!;
  const localToday = new Date(year, today.getMonth(), today.getDate(), 12);
  const first = year + (localToday > examDay ? 2 : 1);
  return Array.from({ length: 3 }, (_, offset) => defaultExamTarget(first + offset));
}

export function cycleExamTarget(draft: ExamTarget, choices: ExamTarget[]): ExamTarget {
  const cohort = examCohortFromLabel(draft.label) ?? examCohortFromDate(draft.date);
  const index = choices.findIndex((choice) => examCohortFromDate(choice.date) === cohort);
  return choices[(index + 1) % choices.length];
}

export function editExamTargetLabel(draft: ExamTarget, label: string): ExamTarget {
  const cohort = examCohortFromLabel(label);
  return { label, date: cohort && cohort !== examCohortFromDate(draft.date) ? defaultExamTarget(cohort).date : draft.date };
}

export function editExamTargetDate(draft: ExamTarget, date: string): ExamTarget {
  const cohort = examCohortFromDate(date);
  const standard = /^(?:\d{4}(?:\s*(?:届(?:\s*考研)?|考研|年\s*考研))?)?$/.test(draft.label.trim());
  return { date, label: cohort && standard ? `${cohort} 考研` : draft.label };
}

interface TimelineTemplate {
  key: string;
  monthOffsetYear: 0 | 1;
  monthDay: string;
  useExactExamDate?: boolean;
  title: string;
  phaseLabel: string;
  pitfall: string;
  note: string;
}

export const TIMELINE_TEMPLATES: TimelineTemplate[] = [
  {
    key: "syllabus",
    monthOffsetYear: 0,
    monthDay: "09-01",
    title: "考研大纲与目标院校招生简章发布",
    phaseLabel: "9 月初",
    pitfall: "自命题院校可能更换专业课参考书或调整科目代码，务必去目标院校研招网核对最新专业目录。",
    note: "核对目标院校招生简章、专业目录、初试/复试科目及推免名额变化。",
  },
  {
    key: "pre-signup",
    monthOffsetYear: 0,
    monthDay: "09-24",
    title: "研招网预报名（应届生建议先占报考点）",
    phaseLabel: "9 月下旬",
    pitfall: "热门城市/高校报考点名额秒光，预报名信息有效且可直接转为正式报名。",
    note: "登录中国研究生招生信息网（yz.chsi.com.cn）核对学籍学历校验并抢占报考点。",
  },
  {
    key: "formal-signup",
    monthOffsetYear: 0,
    monthDay: "10-24",
    title: "研招网正式网上报名与缴费",
    phaseLabel: "10 月中旬",
    pitfall: "生成报名号后必须完成网上缴费才算成功；往届生需提前准备社保或户籍证明。",
    note: "确认最终报考院校与专业，完成网报缴费并截图保存报名号。",
  },
  {
    key: "online-confirm",
    monthOffsetYear: 0,
    monthDay: "11-01",
    title: "报考点网上确认（最容易漏的关键关口）",
    phaseLabel: "11 月初",
    pitfall: "只网报不确认等于报名作废！各省确认窗口仅 3-5 天，未通过审核需立即补传材料。",
    note: "按报考点公告上传证件照、身份证、学生证/学历证明并盯紧审核通过状态。",
  },
  {
    key: "admit-card",
    monthOffsetYear: 0,
    monthDay: "12-12",
    title: "下载打印《准考证》并订考场周边酒店",
    phaseLabel: "考前约 10 天",
    pitfall: "准考证正反面均不得涂改或写字（部分考场当草稿纸查处），建议多打印 2 份电子版备份。",
    note: "登录研招网下载 PDF 准考证，确认考场地址并提前踩点或订房。",
  },
  {
    key: "prelim-exam",
    monthOffsetYear: 0,
    monthDay: "12-19",
    useExactExamDate: true,
    title: "全国硕士研究生招生初试（两天四科）",
    phaseLabel: "12 月倒数第二周末",
    pitfall: "带齐身份证+准考证+规定文具；第一天考政治/英语，第二天考数学或专业课一/二，切忌考完一科对答案影响心态。",
    note: "按准考证时间赴考：Day1 上午政治 / 下午英语；Day2 上午数学或业务课一 / 下午业务课二。",
  },
  {
    key: "score-release",
    monthOffsetYear: 1,
    monthDay: "02-24",
    title: "初试成绩公布与复核窗口",
    phaseLabel: "次年 2 月下旬",
    pitfall: "查分后立刻对照目标院校往年院线与国家线：擦线考生需同时准备复试和调剂 B 计划。",
    note: "记录初试总分与单科分数，评估是否需要申请成绩复核并启动复试准备。",
  },
  {
    key: "retest-line",
    monthOffsetYear: 1,
    monthDay: "03-15",
    title: "国家线公布 & 34 所自划线复试启动",
    phaseLabel: "次年 3 月中旬",
    pitfall: "总分和单科（政治/英语/专业课）必须同时过线；复试占比通常 30%-50%，千万不能轻敌。",
    note: "备好中英文自我介绍、成绩单、简历、导师邮件联系及复试专业课笔试/面试。",
  },
  {
    key: "adjustment",
    monthOffsetYear: 1,
    monthDay: "04-01",
    title: "研招网全国调剂服务系统开放",
    phaseLabel: "次年 3 月底 - 4 月",
    pitfall: "调剂必须同时过报考学科门类的 A/B 区国家线；注意一次可填 3 个平行志愿且锁定时间（一般 24-36 小时）。",
    note: "若一志愿待定或未进复试，及时盯紧研招网调剂系统及 B 区/降档院校缺额公告。",
  },
];


const legacyKeys: Record<string, string> = {
  "ms-1": "syllabus", "ms-2": "pre-signup", "ms-3": "formal-signup",
  "ms-4": "online-confirm", "ms-5": "admit-card", "ms-6": "prelim-exam",
  "ms-7": "score-release", "exam-retest": "retest-line", "exam-adjustment": "adjustment",
};

const officialAliases: [string, RegExp][] = [
  ["syllabus", /考研大纲|目标院校招生简章/],
  ["pre-signup", /预报名/],
  ["formal-signup", /网上报名|网报/],
  ["online-confirm", /网上确认/],
  ["admit-card", /准考证/],
  ["score-release", /初试(?:成绩|出分)|查分/],
  ["prelim-exam", /全国硕士研究生招生(?:考试)?初试|^初试(?:时间|考试)?$/],
  ["retest-line", /国家线公布|^复试准备与院校通知$/],
  ["adjustment", /调剂(?:公告|服务系统|系统|开放)/],
];

export function officialMilestoneKey(milestone: ExamMilestone): string | undefined {
  const stable = /^ms-official-(.+?)(?:-\d{4})?$/.exec(milestone.id)?.[1];
  if (stable && TIMELINE_TEMPLATES.some(({ key }) => key === stable)) return stable;
  if (Object.prototype.hasOwnProperty.call(legacyKeys, milestone.id)) return legacyKeys[milestone.id];
  if (milestone.category !== "官方节点") return undefined;
  return officialAliases.find(([, pattern]) => pattern.test(milestone.title))?.[0];
}

export function buildOfficialMilestones(target: ExamTarget): ExamMilestone[] {
  const date = parseLocalExamDate(target.date) ? target.date : DEFAULT_INITIAL_EXAM_DATE;
  const year = Number(date.slice(0, 4));
  return TIMELINE_TEMPLATES.map((template) => {
    const monthDay = year === 2026 && template.key === "pre-signup" ? "10-09" : template.monthDay;
    return {
      id: Object.keys(legacyKeys).find((id) => legacyKeys[id] === template.key) ?? `ms-official-${template.key}`,
      title: template.useExactExamDate ? `${year + 1} 全国硕士研究生招生考试初试` : template.title,
      date: template.useExactExamDate ? date : `${String(year + template.monthOffsetYear).padStart(4, "0")}-${monthDay}`,
      category: "官方节点",
      completed: false,
      note: `${template.note} ${template.useExactExamDate ? "考试安排以准考证为准。" : "规划日期以当年官方公告为准。"} ${template.pitfall}`,
    };
  });
}

export function countMissingOfficialMilestones(milestones: ExamMilestone[]): number {
  const keys = new Set(milestones.map(officialMilestoneKey));
  return TIMELINE_TEMPLATES.filter(({ key }) => !keys.has(key)).length;
}

export function syncExamMilestones(target: ExamTarget, milestones: ExamMilestone[]): ExamMilestone[] {
  const cohort = examCohortFromDate(target.date) ?? 2027;
  const custom = milestones.filter((milestone) => !officialMilestoneKey(milestone)).map((milestone) =>
    milestone.id === "goal-retest" ? { ...milestone, date: `${cohort}-03-05` }
      : milestone.id === "goal-syllabus" ? { ...milestone, date: `${String(cohort - 1).padStart(4, "0")}-09-01` }
        : milestone);
  const official = buildOfficialMilestones(target).map((row) => {
    const key = officialMilestoneKey(row);
    const prior = milestones.filter((milestone) => officialMilestoneKey(milestone) === key);
    return { ...row, id: prior[0]?.id ?? row.id, completed: prior.some((item) => item.completed || item.done) };
  });
  return [...custom, ...official].sort((a, b) => a.date.localeCompare(b.date));
}

export function applyMilestoneEdit(state: StudyState, milestones: ExamMilestone[], editedId?: string): StudyState {
  const prior = state.milestones.find((item) => item.id === editedId);
  const edited = milestones.find((item) => item.id === editedId);
  if (!editedId) return { ...state, milestones };
  if (!prior || !edited) return state;
  const merged = state.milestones.map((item) => item.id === editedId ? edited : item);
  if (prior.date === edited.date || officialMilestoneKey(prior) !== "prelim-exam" || !parseLocalExamDate(edited.date)) {
    return { ...state, milestones: merged };
  }
  const examTarget = editExamTargetDate(state.examTarget, edited.date);
  return { ...state, examTarget, examMilestoneDate: edited.date, milestones: syncExamMilestones(examTarget, merged) };
}

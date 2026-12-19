import { admissionRatio } from "../utils/universityComparison";
import data from "./admissionHistory.json";
import type { AdmissionStat, Major, StudyMode } from "../types/university";

interface Source {
  school: string;
  year: number;
  label: string;
  url: string;
  planUrl?: string;
  note?: string;
}

interface PublishedRow {
  source: string;
  college: string;
  code: string;
  name: string;
  track?: string;
  mode?: StudyMode;
  line?: number;
  single?: string;
  plan?: number;           // 官方明确为统考计划或已经扣除推免
  totalPlan?: number;      // 明确包含推免
  publishedPlan?: number;  // 公告未明确推免口径
  provisional?: number;    // 公示名单按院系、代码、方向与学习方式汇总，非最终录取
  retest?: number;
  applicants?: number;
  admitted?: number;       // 统考录取
  total?: number;          // 原表录取人数，不折算为统考录取
  exempt?: number;
  first?: number;
  transfer?: number;
  note?: string;
}
export type AdmissionRow = Omit<PublishedRow, "source"> & { source: Source };
export interface AdmissionProject {
  key: string;
  school: string;
  college: string;
  code: string;
  name: string;
  mode: StudyMode;
  years: AdmissionRow[];
}

const sources: Record<string, Source> = data.sources;
export const admissionRows: AdmissionRow[] = data.rows.map(r => ({
  ...r as PublishedRow, source: sources[r.source],
}));
export const admissionYears = [...new Set(admissionRows.map(r => r.source.year))].sort((a,b) => b - a);
export const admissionSchools = [...new Set(admissionRows.map(r => r.source.school))].sort((a,b) => a.localeCompare(b, "zh-CN"));

const byKey = new Map<string, AdmissionProject>();
const bySchool = new Map<string, AdmissionProject[]>();
for (const row of admissionRows) {
  const school = row.source.school;
  const college = [row.college, row.track].filter(Boolean).join(" · ");
  const mode = row.mode ?? "待核实";
  // 院系重组、方向、培养方式不同的记录不能拼成一条跨年趋势。
  const key = [school, college, row.code, row.name, mode].join("|");
  let project = byKey.get(key);
  if (!project) {
    project = { key, school, college, code: row.code, name: row.name, mode, years: [] };
    byKey.set(key, project);
    const list = bySchool.get(school) ?? [];
    list.push(project);
    bySchool.set(school, list);
  }
  project.years.push(row);
}
export const admissionProjects = Array.from(byKey.values());
for (const project of admissionProjects) project.years.sort((a,b) => b.source.year - a.source.year);

export function schoolProjects(school: string, code?: string) {
  const list = bySchool.get(school) ?? [];
  return code ? list.filter(p => p.code === code) : list;
}

export function findProject(school: string, major: Pick<Major, "college" | "name" | "code" | "studyMode">) {
  return byKey.get([school, major.college, major.code, major.name, major.studyMode].join("|"));
}

export function admissionFacts(row: AdmissionRow) {
  const values: [string, number | undefined][] = [
    ["统考计划", row.plan], ["计划含推免", row.totalPlan], ["公布计划", row.publishedPlan],
    ["报名", row.applicants], ["进复试", row.retest], ["拟录取（不含推免）", row.provisional], ["统考录取", row.admitted], ["录取人数", row.total],
    ["推免", row.exempt], ["一志愿录取", row.first], ["调剂录取", row.transfer],
  ];
  return values.filter((v): v is [string, number] => v[1] !== undefined);
}

// 只有统考报名与统考实际录取均单列的项目，才能计算同口径比值。
export function unifiedRatio(row: AdmissionRow) {
  return admissionRatio(row.applicants, row.admitted);
}

export function projectStats(project: AdmissionProject | undefined, majorId: string, id: () => string): AdmissionStat[] {
  return (project?.years ?? []).map(row => ({
    id: id(), majorId, year: row.source.year,
    applicants: row.applicants ?? null, admitted: row.admitted ?? null, exemptAdmitted: row.exempt ?? null,
    applyAdmitRatio: unifiedRatio(row), retestEnterCount: row.retest ?? null, retestScore: row.line ?? null,
    minAdmitScore: null, avgAdmitScore: null, singleSubjectLine: row.single ?? "",
    notes: [row.source.label, ...admissionFacts(row).map(([k,v]) => k + v + "人"),
      row.note, row.source.note, row.source.url, row.source.planUrl].filter(Boolean).join(" · "),
  }));
}

function specialProject(p: AdmissionProject) {
  return /联培|联合培养|卓越工程师|国际学院|专项|异地|基地|中外合作/.test(p.college + p.name);
}

export function selectProject(projects: AdmissionProject[], mode: StudyMode | undefined, joint: "no" | "yes" | "prefer_industry") {
  // 选择代表项目时优先同口径的普通方向，不用全校最低线代表其他学院。
  const rank = (p: AdmissionProject) => {
    const row = p.years[0];
    const special = specialProject(p);
    return (row.source.year === admissionYears[0] ? 100 : 0) +
      (mode && p.mode === mode ? 12 : 0) + (special === (joint === "prefer_industry") ? 25 : 0) +
      (row.plan ?? row.admitted ?? row.total ?? row.provisional ? 5 : 0) + (row.line ? 3 : 0) + Math.min(p.years.length, 3);
  };
  return projects.filter(p => (!mode || p.mode === mode || p.mode === "待核实") &&
    !/单独考试|少干计划|士兵计划/.test(p.name + p.college) &&
    (joint !== "no" || !/联培|联合培养|异地|基地|中外合作/.test(p.college + p.name)))
    .sort((a,b) => rank(b) - rank(a))[0];
}

export function assessProject(project: AdmissionProject | undefined) {
  const [row, previous] = project?.years ?? [];
  const recent = row?.source.year === admissionYears[0];
  const change = previous && previous.source.year === row.source.year - 1 &&
    previous.line != null && row.line != null ? row.line - previous.line : null;
  const seats = row?.plan ?? row?.admitted;
  const count = seats ?? row?.provisional;
  const small = count != null && count <= 10;
  const shrinking = previous && row.plan != null && previous.plan != null && previous.plan > 0 &&
    row.source.year === previous.source.year + 1 && row.plan <= previous.plan * 0.8;
  // 只比较同项目相邻年份。初试科目可能不同，不直接比较跨校总分。
  const pressure = (small ? 3 : 0) + (shrinking ? 2 : 0) + (change != null && change >= 15 ? 2 : 0);
  const warnings: string[] = [];
  if (small) warnings.push(`${row.source.year} 年${row.plan != null ? "统考计划" : row.admitted != null ? "统考录取" : "拟录取"}仅 ${count} 人，名额较少。`);
  if (shrinking) warnings.push(`统考计划由 ${previous.plan} 人降至 ${row.plan} 人。`);
  if (change != null && change >= 15) warnings.push(`复试线同比上升 ${change} 分，需核对考试科目是否变化。`);
  return { row, pressure, warnings, change, recent,
    canRate: recent && seats !== 0 && row.total !== 0 && (row.line != null || (row.admitted ?? 0) > 0 || (row.first ?? 0) > 0 || (row.provisional ?? 0) > 0 || (row.plan ?? 0) > 0),
    canBeSafety: !!project && !specialProject(project) && recent && row.line != null && change != null && pressure === 0 &&
      (seats ?? 0) > 10 && project?.mode !== "待核实" };
}

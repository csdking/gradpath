import type { AdmissionStat, Major, University } from "../types/university";

export function admissionRatio(applicants?: number | null, admitted?: number | null) {
  return applicants != null && applicants > 0 && admitted != null && admitted > 0
    ? `${(applicants / admitted).toFixed(1)}:1` : "";
}

export function admissionSummary(stat: Pick<AdmissionStat, "applyAdmitRatio" | "applicants" | "admitted" | "notes">) {
  if (stat.applyAdmitRatio) return "报录比 " + stat.applyAdmitRatio;
  // 历史导入的原表总录取人数只存于来源备注，不能当作统考名额计算报录比。
  const total = stat.notes.match(/(?:^| · )录取人数(\d+)人(?: · |$)/)?.[1];
  const admitted = stat.admitted != null ? "统考录 " + stat.admitted : total ? "录 " + total : "";
  return [stat.applicants != null ? "报 " + stat.applicants : "", admitted].filter(Boolean).join(" / ") || "暂无报录数据";
}

export function selectUniversityComparisonMajor(university: University, majorId?: string) {
  const major = university.majors.find((item) => item.id === majorId) ??
    university.majors[0] ?? null;
  const latestStat = major?.stats.reduce<AdmissionStat | null>(
    (latest, stat) => !latest || stat.year > latest.year ? stat : latest,
    null,
  ) ?? null;
  return { major, latestStat };
}

export function sameProgram(a: Major, b: Major) {
  return a.code.trim() === b.code.trim() && a.name.trim() === b.name.trim() &&
    a.college.trim() === b.college.trim() && a.studyMode === b.studyMode && a.degreeType === b.degreeType;
}

// 重复导入只补充缺失年份，保留手工维护的数据和已绑定的专业 ID。
export function supplementProgram(existing: Major, incoming: Major): Major {
  const years = new Set(existing.stats.map(s => s.year));
  const extra = incoming.stats.filter(s => !years.has(s.year)).map(s => ({ ...s, majorId: existing.id }));
  return { ...existing, stats: [...existing.stats, ...extra] };
}

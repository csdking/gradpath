import type { AdmissionStat, University } from "../types/university";

export function selectUniversityComparisonMajor(university: University, majorId?: string) {
  const major = university.majors.find((item) => item.id === majorId) ??
    university.majors[0] ?? null;
  const latestStat = major?.stats.reduce<AdmissionStat | null>(
    (latest, stat) => !latest || stat.year > latest.year ? stat : latest,
    null,
  ) ?? null;
  return { major, latestStat };
}

import { CHINA_UNIVERSITY_CATALOG, type CatalogUniversityEntry } from "../db/chinaUniversityCatalog";
import { inferSchoolDisciplineProfile, type SchoolDisciplineProfile, type SchoolMajorRecord } from "../db/universityMajorDb";
import type { RegionZone } from "../types/university";

type AdjustmentDirectoryRecord = Pick<SchoolMajorRecord, "majorCode" | "majorName" | "isExact">;
type AdjustmentVerification = {
  rank: number;
  label: string;
  major?: AdjustmentDirectoryRecord;
};

const unverifiedAdjustment: AdjustmentVerification = { rank: 0, label: "目录未详录，需核查招简" };

export function verifyAdjustmentMajor(
  target: { code?: string; name?: string },
  records: AdjustmentDirectoryRecord[],
  schoolProfile?: SchoolDisciplineProfile,
): AdjustmentVerification | null {
  const code = target.code?.trim().toUpperCase() ?? "";
  const nameKey = (name: string) => name.normalize("NFKC").toLowerCase()
    .replace(/[（(].*?[）)]/g, "").replace(/\s/g, "").replace(/(?:专业学位|学术学位|专硕|学硕)$/, "");
  const targetName = nameKey(target.name ?? "");
  if (code.length < 2 && targetName.length < 2) return unverifiedAdjustment;
  if (records.length === 0) return unverifiedAdjustment;

  const levels = records.flatMap((record): AdjustmentVerification[] => {
    const candidate = record.majorCode.trim().toUpperCase();
    const candidateName = nameKey(record.majorName);
    const exact = /^[0-9]{4}[A-Z0-9]{2}$/.test(code) && candidate === code;
    const group = code.length >= 4 && candidate.slice(0, 4) === code.slice(0, 4);
    const discipline = code.length >= 2 && candidate.slice(0, 2) === code.slice(0, 2);
    const nameMatch = targetName.length >= 2 && targetName === candidateName;
    if (!exact && !group && !discipline && !nameMatch) return [];
    if (!record.isExact) return [{ rank: 1, label: "院校画像相关，目录未详录，需核查招简", major: record }];
    if (exact) return [{ rank: 4, label: "目录六位代码一致", major: record }];
    if (group) return [{ rank: 3, label: "目录四位代码相同，需核查招简", major: record }];
    return [{ rank: 2, label: discipline ? "同门类，需核查招简" : "名称相近，需核查招简", major: record }];
  });
  const best = levels.sort((a, b) => b.rank - a.rank)[0];
  if (best) return best;
  const specializedDisciplines: Partial<Record<SchoolDisciplineProfile, string[]>> = {
    medical: ["07", "08", "10", "12", "14"],
    tcm: ["07", "08", "09", "10", "12", "14"],
    sport: ["04", "05", "07", "10", "12"],
    art_design: ["05", "08", "13", "14"],
  };
  const scope = schoolProfile ? specializedDisciplines[schoolProfile] : undefined;
  return scope && code.length >= 2 && !scope.includes(code.slice(0, 2)) ? null : unverifiedAdjustment;
}

export function searchAdjustmentCandidates(params: {
  keyword: string;
  regionFilter: "all" | RegionZone;
  tierFilter: "all" | "985_211" | "ordinary";
  excludeNames?: string[];
  limit?: number;
  target?: { code?: string; name?: string };
  getDirectory?: (schoolCode: string) => AdjustmentDirectoryRecord[];
}): Array<CatalogUniversityEntry & { verification: AdjustmentVerification }> {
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
  const candidates = filtered.flatMap((entry) => {
    const verification = params.target && params.getDirectory
      ? verifyAdjustmentMajor(params.target, params.getDirectory(entry.schoolCode), inferSchoolDisciplineProfile(entry))
      : unverifiedAdjustment;
    return verification ? [{ ...entry, verification }] : [];
  });
  const sorted = candidates.sort((a, b) => {
    const scoreOf = (e: CatalogUniversityEntry) => {
      let s = 0;
      if (e.regionZone === "B区") s += 4;
      if (e.tags.includes("985")) s -= 3;
      else if (e.tags.includes("211")) s += 1;
      else s += 2;
      return s;
    };
    return b.verification.rank - a.verification.rank || scoreOf(b) - scoreOf(a);
  });

  return sorted.slice(0, params.limit ?? 30);
}

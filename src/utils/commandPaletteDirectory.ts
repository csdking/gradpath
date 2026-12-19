import { CHINA_UNIVERSITY_CATALOG, searchCatalogUniversities } from "../db/chinaUniversityCatalog";
import { FLAT_MAJOR_DIRECTORY, searchMajorDirectory } from "../db/majorDirectory";

export interface DirectorySearchRequest {
  tab: "universities" | "majors";
  query: string;
}

export function searchCommandPaletteDirectory(query: string) {
  const text = query.trim().normalize("NFKC");
  if (text.length < 2 && !/^\d$/.test(text)) {
    return { schools: [], majors: [] };
  }

  const majors = searchMajorDirectory(text, 6);
  if (/^\d+$/.test(text)) {
    const codeMatches = FLAT_MAJOR_DIRECTORY.filter((major) => major.code.startsWith(text)).slice(0, 6);
    return {
      schools: CHINA_UNIVERSITY_CATALOG.filter((school) => school.schoolCode.startsWith(text)).slice(0, 6),
      majors: [...new Map([...codeMatches, ...majors].map((major) => [major.code, major])).values()].slice(0, 6),
    };
  }

  return {
    schools: searchCatalogUniversities(text, 6),
    majors,
  };
}

export function filterCommandItems<T extends { group: string; title: string; subtitle: string; keywords: string }>(
  items: T[], query: string,
): T[] {
  const normalized = query.trim().normalize("NFKC").toLowerCase();
  const tokens = normalized.split(/\s+/);
  const matches = items.flatMap((item) => {
    const title = item.title.normalize("NFKC").toLowerCase();
    const text = [title, item.group, item.subtitle, item.keywords].join(" ").normalize("NFKC").toLowerCase();
    if (!tokens.every((word) => text.includes(word))) return [];
    const rank = title === normalized ? 0 : title.startsWith(normalized) ? 1
      : title.includes(normalized) ? 2 : item.group === "快捷操作" ? 3 : 4;
    return [{ item, rank }];
  });
  return matches.sort((a, b) => a.rank - b.rank).map(({ item }) => item);
}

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

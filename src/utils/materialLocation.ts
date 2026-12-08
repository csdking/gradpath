import type { Major } from "../types/university";
export function classifyMaterialLocation(raw: string) {
  const value = raw.trim();
  if (!value) return { kind: "empty", value } as const;
  if (/^https?:\/\/[^/]/i.test(value) && !/[\s\\]/.test(value)) {
    try {
      const url = new URL(value);
      if (url.hostname) return { kind: "url", value } as const;
    } catch {
      // Imported text remains available as a source note.
    }
  }
  if (!/[\u0000-\u001f]/.test(value) && /^(?:\/(?!\/)|~[\\/]|[a-z]:[\\/]|(?:\\\\|\/\/)[^\\/]+[\\/][^\\/]+)/i.test(value)) {
    return { kind: "path", value } as const;
  }
  return { kind: "note", value } as const;
}

export function recommendedMaterialSource(sourceHint: string) {
  const source = classifyMaterialLocation(sourceHint);
  return {
    location: source.kind === "url" || source.kind === "path" ? source.value : "",
    sourceNote: source.value ? `\n来源：${source.value}` : "",
  };
}

export function getGoalMaterialParameters(schoolName: string, major: Major) {
  return {
    majorQuery: `${major.code} ${major.name}`,
    degreeType: major.degreeType,
    schoolName,
    customReferenceBooks: major.referenceBooks,
    examPolitics: major.examPolitics,
    examEnglish: major.examEnglish,
    examMath: major.examMath,
    examMajor: major.examMajor,
  };
}

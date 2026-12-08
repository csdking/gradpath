export function universitySubTabForRoute(route: string): "pool" | "catalog" | undefined {
  if (route === "overview") return "pool";
  if (route === "directory") return "catalog";
}

export function directorySubTabForRequest(
  requested?: "universities" | "majors",
  remembered?: "universities" | "majors",
): "universities" | "majors" {
  return requested ?? remembered ?? "universities";
}

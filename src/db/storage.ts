import { invoke } from "@tauri-apps/api/core";
import { homeDir } from "@tauri-apps/api/path";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import Database from "@tauri-apps/plugin-sql";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import type { StudyState, WorkspaceData } from "../types/study";
import type { AdmissionStat, Major, University } from "../types/university";
import { DEFAULT_UNIVERSITY_LOGOS, SEED_UNIVERSITIES } from "./seed";
import {
  createDefaultUserProfile,
  createEmptyStudyState,
  createSeedStudyState,
  getTodayStr,
} from "./studySeed";
import { getUniversityNetworkLogoUrl } from "./universityLogos";

const LOCAL_STORAGE_KEY = "gradpath_v1_data";
const STUDY_STORAGE_KEY = "gradpath_v1_study_state";
const INIT_FLAG_KEY = "universities_initialized";

let sqliteWriteQueue: Promise<void> = Promise.resolve();

function enqueueSqliteWrite(task: () => Promise<void>): Promise<void> {
  const next = sqliteWriteQueue.then(task, task);
  sqliteWriteQueue = next.catch(() => {});
  return next;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function openExternalUrl(url: string): Promise<void> {
  const raw = url.trim();
  if (!raw) return;
  const lower = raw.toLowerCase();
  if (/^(javascript|data|vbscript):/i.test(lower)) return;
  const normalized =
    /^(https?:|mailto:|tel:)/i.test(raw)
      ? raw
      : raw.includes(".") && !raw.startsWith("/")
        ? `https://${raw}`
        : "";
  if (!normalized) return;
  if (isTauriRuntime()) {
    try {
      await openUrl(normalized);
      return;
    } catch {
      // 兜底使用系统浏览器打开，避免受限上下文静默无响应
    }
  }
  if (typeof window !== "undefined") {
    window.open(normalized, "_blank", "noopener,noreferrer");
  }
}

export async function pickLocalFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await openFileDialog({
    multiple: false,
    directory: false,
    title: "选择本地考研资料文件",
    filters: [
      {
        name: "常见资料（PDF / 文档 / 笔记 / 视频）",
        extensions: ["pdf", "doc", "docx", "md", "txt", "ppt", "pptx", "xlsx", "mp4", "mkv", "png", "jpg"],
      },
      { name: "所有文件", extensions: ["*"] },
    ],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickLocalDirectory(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await openFileDialog({
    multiple: false,
    directory: true,
    title: "选择云盘同步文件夹（如 OneDrive / iCloud / 坚果云同步盘）",
  });
  return typeof selected === "string" ? selected : null;
}

export async function readLocalPdfAsFile(
  filePath: string,
): Promise<File | null> {
  if (!isTauriRuntime()) return null;
  const trimmed = filePath.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed) || !/\.pdf$/i.test(trimmed)) {
    return null;
  }
  const res = await invoke<{
    fileName: string;
    base64Data: string;
    sizeBytes: number;
  }>("read_local_pdf_bytes", { filePath: trimmed });

  const binary = atob(res.base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], res.fileName, { type: "application/pdf" });
}

export async function openLocalPath(
  rawPath: string,
): Promise<{ ok: boolean; message: string }> {
  const safePath = rawPath.trim();
  if (!safePath) {
    return { ok: false, message: "路径为空，请先编辑补充文件路径" };
  }
  if (!isTauriRuntime()) {
    try {
      await navigator.clipboard.writeText(safePath);
      return {
        ok: false,
        message: "浏览器预览模式无法直接唤起系统程序，已复制路径到剪贴板（桌面版支持一键打开）",
      };
    } catch {
      return {
        ok: false,
        message: "浏览器预览模式不支持打开本机路径，请在原生桌面版中使用",
      };
    }
  }

  try {
    let resolved = safePath;
    if (resolved.startsWith("~/") || resolved.startsWith("~\\")) {
      const home = await homeDir();
      const base = home.endsWith("/") || home.endsWith("\\") ? home.slice(0, -1) : home;
      const isWinHome = base.includes("\\");
      const tail = resolved.slice(2);
      resolved = `${base}${isWinHome ? "\\" : "/"}${isWinHome ? tail.replace(/\//g, "\\") : tail}`;
    } else if (/^[a-zA-Z]:\//.test(resolved)) {
      resolved = resolved.replace(/\//g, "\\");
    }
    await openPath(resolved);
    return { ok: true, message: "已调用系统默认程序打开" };
  } catch (err) {
    return {
      ok: false,
      message: `无法打开该路径：${err instanceof Error ? err.message : "请检查文件是否存在"}`,
    };
  }
}

let dbPromise: Promise<Database> | null = null;

async function getSqliteDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await Database.load("sqlite:gradpath.db");
      await db.execute("PRAGMA busy_timeout = 5000;");
      await db.execute(`
        CREATE TABLE IF NOT EXISTS universities (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          short_name TEXT NOT NULL,
          province TEXT NOT NULL,
          city TEXT NOT NULL,
          region_zone TEXT NOT NULL,
          tags_json TEXT NOT NULL,
          target_level TEXT NOT NULL,
          badge_color TEXT NOT NULL,
          logo_url TEXT NOT NULL DEFAULT '',
          official_url TEXT NOT NULL,
          admission_guide_url TEXT NOT NULL,
          policy_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      try {
        await db.execute(
          "ALTER TABLE universities ADD COLUMN logo_url TEXT NOT NULL DEFAULT ''",
        );
      } catch {
        // 已存在 logo_url 列时忽略
      }
      await db.execute(`
        CREATE TABLE IF NOT EXISTS majors (
          id TEXT PRIMARY KEY,
          university_id TEXT NOT NULL,
          college TEXT NOT NULL,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          degree_type TEXT NOT NULL,
          study_mode TEXT NOT NULL,
          duration TEXT NOT NULL,
          tuition TEXT NOT NULL,
          exam_politics TEXT NOT NULL,
          exam_english TEXT NOT NULL,
          exam_math TEXT NOT NULL,
          exam_major TEXT NOT NULL,
          retest_subjects TEXT NOT NULL,
          reference_books TEXT NOT NULL,
          notes TEXT NOT NULL
        );
      `);
      await db.execute(`
        CREATE TABLE IF NOT EXISTS admission_stats (
          id TEXT PRIMARY KEY,
          major_id TEXT NOT NULL,
          year INTEGER NOT NULL,
          applicants INTEGER,
          admitted INTEGER,
          exempt_admitted INTEGER,
          apply_admit_ratio TEXT NOT NULL,
          retest_enter_count INTEGER,
          retest_score INTEGER,
          min_admit_score INTEGER,
          avg_admit_score INTEGER,
          single_subject_line TEXT NOT NULL,
          notes TEXT NOT NULL
        );
      `);
      await db.execute(`
        CREATE TABLE IF NOT EXISTS app_state (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

interface SqlUniversityRow {
  id: string;
  name: string;
  short_name: string;
  province: string;
  city: string;
  region_zone: string;
  tags_json: string;
  target_level: string;
  badge_color: string;
  logo_url?: string;
  official_url: string;
  admission_guide_url: string;
  policy_json: string;
  updated_at: string;
}

interface SqlMajorRow {
  id: string;
  university_id: string;
  college: string;
  code: string;
  name: string;
  degree_type: string;
  study_mode: string;
  duration: string;
  tuition: string;
  exam_politics: string;
  exam_english: string;
  exam_math: string;
  exam_major: string;
  retest_subjects: string;
  reference_books: string;
  notes: string;
}

interface SqlStatRow {
  id: string;
  major_id: string;
  year: number;
  applicants: number | null;
  admitted: number | null;
  exempt_admitted: number | null;
  apply_admit_ratio: string;
  retest_enter_count: number | null;
  retest_score: number | null;
  min_admit_score: number | null;
  avg_admit_score: number | null;
  single_subject_line: string;
  notes: string;
}

async function replaceAllSqliteData(universities: University[]): Promise<void> {
  return enqueueSqliteWrite(async () => {
    const db = await getSqliteDb();
    const now = new Date().toISOString();
    await db.execute("DELETE FROM admission_stats");
    await db.execute("DELETE FROM majors");
    await db.execute("DELETE FROM universities");

    for (const u of universities) {
        await db.execute(
          `INSERT INTO universities (
            id, name, short_name, province, city, region_zone, tags_json,
            target_level, badge_color, logo_url, official_url, admission_guide_url, policy_json, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            u.id,
            u.name,
            u.shortName,
            u.province,
            u.city,
            u.regionZone,
            JSON.stringify(u.tags),
            u.targetLevel,
            u.badgeColor,
            u.logoUrl ?? "",
            u.officialUrl,
            u.admissionGuideUrl,
            JSON.stringify(u.policy),
            u.updatedAt,
          ],
        );

        for (const m of u.majors) {
          await db.execute(
            `INSERT INTO majors (
              id, university_id, college, code, name, degree_type, study_mode,
              duration, tuition, exam_politics, exam_english, exam_math, exam_major,
              retest_subjects, reference_books, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
            [
              m.id,
              u.id,
              m.college,
              m.code,
              m.name,
              m.degreeType,
              m.studyMode,
              m.duration,
              m.tuition,
              m.examPolitics,
              m.examEnglish,
              m.examMath,
              m.examMajor,
              m.retestSubjects,
              m.referenceBooks,
              m.notes,
            ],
          );

          for (const s of m.stats) {
            await db.execute(
              `INSERT INTO admission_stats (
                id, major_id, year, applicants, admitted, exempt_admitted, apply_admit_ratio,
                retest_enter_count, retest_score, min_admit_score, avg_admit_score,
                single_subject_line, notes
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
              [
                s.id,
                m.id,
                s.year,
                s.applicants,
                s.admitted,
                s.exemptAdmitted,
                s.applyAdmitRatio,
                s.retestEnterCount,
                s.retestScore,
                s.minAdmitScore,
                s.avgAdmitScore,
                s.singleSubjectLine,
                s.notes,
              ],
            );
          }
        }
      }

      await db.execute(
        `INSERT INTO app_state (key, value_json, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        [INIT_FLAG_KEY, "true", now],
      );
  });
}

async function loadFromSqlite(): Promise<University[]> {
  const db = await getSqliteDb();
  const univRows = await db.select<SqlUniversityRow[]>("SELECT * FROM universities");
  if (univRows.length === 0) {
    const flagRows = await db.select<AppStateRow[]>(
      "SELECT key, value_json FROM app_state WHERE key = $1",
      [INIT_FLAG_KEY],
    );
    if (flagRows.length === 0) {
      await replaceAllSqliteData(SEED_UNIVERSITIES);
      return structuredClone(SEED_UNIVERSITIES);
    }
    return [];
  }

  const majorRows = await db.select<SqlMajorRow[]>("SELECT * FROM majors");
  const statRows = await db.select<SqlStatRow[]>(
    "SELECT * FROM admission_stats ORDER BY year DESC",
  );

  const statsByMajor = new Map<string, AdmissionStat[]>();
  for (const r of statRows) {
    const list = statsByMajor.get(r.major_id) ?? [];
    list.push({
      id: r.id,
      majorId: r.major_id,
      year: r.year,
      applicants: r.applicants,
      admitted: r.admitted,
      exemptAdmitted: r.exempt_admitted,
      applyAdmitRatio: r.apply_admit_ratio,
      retestEnterCount: r.retest_enter_count,
      retestScore: r.retest_score,
      minAdmitScore: r.min_admit_score,
      avgAdmitScore: r.avg_admit_score,
      singleSubjectLine: r.single_subject_line,
      notes: r.notes,
    });
    statsByMajor.set(r.major_id, list);
  }

  const majorsByUniv = new Map<string, Major[]>();
  for (const r of majorRows) {
    const list = majorsByUniv.get(r.university_id) ?? [];
    list.push({
      id: r.id,
      universityId: r.university_id,
      college: r.college,
      code: r.code,
      name: r.name,
      degreeType: r.degree_type as Major["degreeType"],
      studyMode: r.study_mode as Major["studyMode"],
      duration: r.duration,
      tuition: r.tuition,
      examPolitics: r.exam_politics,
      examEnglish: r.exam_english,
      examMath: r.exam_math,
      examMajor: r.exam_major,
      retestSubjects: r.retest_subjects,
      referenceBooks: r.reference_books,
      notes: r.notes,
      stats: statsByMajor.get(r.id) ?? [],
    });
    majorsByUniv.set(r.university_id, list);
  }

  return univRows.map((u) => {
    const rawLogo = (u.logo_url ?? "").trim();
    const isLegacyLocal = rawLogo.startsWith("/logos/");
    const networkLogo =
      getUniversityNetworkLogoUrl(u.name) ??
      DEFAULT_UNIVERSITY_LOGOS[u.id] ??
      DEFAULT_UNIVERSITY_LOGOS[u.name];
    return {
      id: u.id,
      name: u.name,
      shortName: u.short_name,
      province: u.province,
      city: u.city,
      regionZone: u.region_zone as University["regionZone"],
      tags: JSON.parse(u.tags_json),
      targetLevel: u.target_level as University["targetLevel"],
      badgeColor: u.badge_color,
      logoUrl: rawLogo === "" || isLegacyLocal ? networkLogo : rawLogo,
      officialUrl: u.official_url,
      admissionGuideUrl: u.admission_guide_url,
      policy: JSON.parse(u.policy_json),
      majors: majorsByUniv.get(u.id) ?? [],
      updatedAt: u.updated_at,
    };
  });
}

function hydrateUniversityLogos(list: University[]): University[] {
  return list.map((u) => {
    const rawLogo = (u.logoUrl ?? "").trim();
    if (rawLogo !== "" && !rawLogo.startsWith("/logos/")) return u;
    const networkLogo =
      getUniversityNetworkLogoUrl(u.name) ??
      DEFAULT_UNIVERSITY_LOGOS[u.id] ??
      DEFAULT_UNIVERSITY_LOGOS[u.name];
    return networkLogo ? { ...u, logoUrl: networkLogo } : u;
  });
}

function loadFromLocalStorage(): University[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw === null) {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(SEED_UNIVERSITIES));
      return structuredClone(SEED_UNIVERSITIES);
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return hydrateUniversityLogos(parsed);
    }
  } catch {
    // 损坏数据回退为种子数据
  }
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(SEED_UNIVERSITIES));
  return structuredClone(SEED_UNIVERSITIES);
}

function saveToLocalStorage(universities: University[]): void {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(universities));
}

export async function loadUniversities(): Promise<University[]> {
  if (isTauriRuntime()) {
    try {
      return await loadFromSqlite();
    } catch (err) {
      console.error("SQLite load failed, falling back to localStorage:", err);
      return loadFromLocalStorage();
    }
  }
  return loadFromLocalStorage();
}

export async function saveUniversities(universities: University[]): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await replaceAllSqliteData(universities);
      return;
    } catch (err) {
      console.error("SQLite save failed, falling back to localStorage:", err);
    }
  }
  saveToLocalStorage(universities);
}

export async function resetSeedUniversities(): Promise<University[]> {
  const fresh = structuredClone(SEED_UNIVERSITIES);
  await saveUniversities(fresh);
  return fresh;
}

export function normalizeStudyState(raw: Partial<StudyState>): StudyState {
  const fallback = createEmptyStudyState();
  const today = getTodayStr();
  const focus = raw.focusStats ?? fallback.focusStats;
  const normalizedFocus =
    focus.todayDate === today
      ? focus
      : {
          ...focus,
          todayDate: today,
          todayMinutes: 0,
        };
  const examTarget =
    raw.examTarget &&
    typeof raw.examTarget.label === "string" &&
    typeof raw.examTarget.date === "string" &&
    raw.examTarget.date.trim().length > 0
      ? raw.examTarget
      : fallback.examTarget;

  const rawHistory =
    raw.focusHistory && typeof raw.focusHistory === "object" && !Array.isArray(raw.focusHistory)
      ? { ...raw.focusHistory }
      : { ...fallback.focusHistory };
  if (normalizedFocus.todayMinutes > 0) {
    rawHistory[today] = Math.max(rawHistory[today] ?? 0, normalizedFocus.todayMinutes);
  }

  const aiConfig =
    raw.aiConfig && typeof raw.aiConfig === "object"
      ? { ...fallback.aiConfig, ...raw.aiConfig }
      : fallback.aiConfig;

  const searchConfig =
    raw.searchConfig && typeof raw.searchConfig === "object"
      ? { ...fallback.searchConfig, ...raw.searchConfig }
      : fallback.searchConfig;

  const syncConfig =
    raw.syncConfig && typeof raw.syncConfig === "object"
      ? { ...fallback.syncConfig, ...raw.syncConfig }
      : fallback.syncConfig;

  const retestPrep =
    raw.retestPrep && typeof raw.retestPrep === "object"
      ? {
          ...fallback.retestPrep,
          ...raw.retestPrep,
          checklist:
            Array.isArray(raw.retestPrep.checklist) && raw.retestPrep.checklist.length > 0
              ? raw.retestPrep.checklist
              : fallback.retestPrep.checklist,
        }
      : fallback.retestPrep;

  const activeGoal =
    raw.activeGoal && typeof raw.activeGoal === "object"
      ? { ...raw.activeGoal }
      : null;

  const defaultProfile = createDefaultUserProfile();
  const rawProfile =
    raw.userProfile && typeof raw.userProfile === "object"
      ? raw.userProfile
      : undefined;
  const userProfile = rawProfile
    ? {
        ...defaultProfile,
        ...rawProfile,
        highlights: Array.isArray(rawProfile.highlights)
          ? rawProfile.highlights
          : defaultProfile.highlights,
        preferredRegions: Array.isArray(rawProfile.preferredRegions)
          ? rawProfile.preferredRegions
          : defaultProfile.preferredRegions,
        selfRatings: {
          ...defaultProfile.selfRatings,
          ...(rawProfile.selfRatings && typeof rawProfile.selfRatings === "object"
            ? rawProfile.selfRatings
            : {}),
        },
      }
    : defaultProfile;

  return {
    subjects: Array.isArray(raw.subjects) ? raw.subjects : fallback.subjects,
    materials: Array.isArray(raw.materials) ? raw.materials : fallback.materials,
    tasks: Array.isArray(raw.tasks) ? raw.tasks : fallback.tasks,
    milestones: Array.isArray(raw.milestones) ? raw.milestones : fallback.milestones,
    focusStats: normalizedFocus,
    examTarget,
    dailyBlocks: Array.isArray(raw.dailyBlocks) ? raw.dailyBlocks : fallback.dailyBlocks,
    focusHistory: rawHistory,
    aiConfig,
    activeGoal,
    mistakes: Array.isArray(raw.mistakes) ? raw.mistakes : fallback.mistakes,
    pastPapers: Array.isArray(raw.pastPapers) ? raw.pastPapers : fallback.pastPapers,
    themeMode:
      raw.themeMode === "dark" || raw.themeMode === "system" || raw.themeMode === "light"
        ? raw.themeMode
        : fallback.themeMode,
    userProfile,
    recommendations: Array.isArray(raw.recommendations)
      ? raw.recommendations
      : fallback.recommendations,
    recommendationsUpdatedAt:
      typeof raw.recommendationsUpdatedAt === "string"
        ? raw.recommendationsUpdatedAt
        : fallback.recommendationsUpdatedAt,
    questionBanks:
      Array.isArray(raw.questionBanks) && raw.questionBanks.length > 0
        ? raw.questionBanks
        : fallback.questionBanks,
    questionAttempts:
      raw.questionAttempts &&
      typeof raw.questionAttempts === "object" &&
      !Array.isArray(raw.questionAttempts)
        ? raw.questionAttempts
        : fallback.questionAttempts,
    remoteBankSources: Array.isArray(raw.remoteBankSources)
      ? raw.remoteBankSources
      : fallback.remoteBankSources,
    searchConfig,
    searchHistory: Array.isArray(raw.searchHistory)
      ? raw.searchHistory
      : fallback.searchHistory,
    syncConfig,
    retestPrep,
  };
}

interface AppStateRow {
  key: string;
  value_json: string;
}

async function saveStudyStateToSqlite(state: StudyState): Promise<void> {
  return enqueueSqliteWrite(async () => {
    const db = await getSqliteDb();
    const now = new Date().toISOString();
    const entries: Array<[keyof StudyState, unknown]> = [
      ["subjects", state.subjects],
      ["materials", state.materials],
      ["tasks", state.tasks],
      ["milestones", state.milestones],
      ["focusStats", state.focusStats],
      ["examTarget", state.examTarget],
      ["dailyBlocks", state.dailyBlocks],
      ["focusHistory", state.focusHistory],
      ["aiConfig", state.aiConfig],
      ["activeGoal", state.activeGoal],
      ["mistakes", state.mistakes],
      ["pastPapers", state.pastPapers],
      ["themeMode", state.themeMode],
      ["userProfile", state.userProfile],
      ["recommendations", state.recommendations],
      ["recommendationsUpdatedAt", state.recommendationsUpdatedAt],
      ["questionBanks", state.questionBanks],
      ["questionAttempts", state.questionAttempts],
      ["remoteBankSources", state.remoteBankSources],
      ["searchConfig", state.searchConfig],
      ["searchHistory", state.searchHistory],
      ["syncConfig", state.syncConfig],
      ["retestPrep", state.retestPrep],
    ];
    const placeholders: string[] = [];
    const params: unknown[] = [];
    entries.forEach(([key, value], idx) => {
      const base = idx * 3;
      placeholders.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
      params.push(key, JSON.stringify(value), now);
    });
    await db.execute(
      `INSERT INTO app_state (key, value_json, updated_at)
       VALUES ${placeholders.join(", ")}
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      params,
    );
  });
}

async function loadStudyStateFromSqlite(): Promise<StudyState> {
  const db = await getSqliteDb();
  const rows = await db.select<AppStateRow[]>(
    "SELECT key, value_json FROM app_state WHERE key != $1",
    [INIT_FLAG_KEY],
  );
  if (rows.length === 0) {
    const initial = createEmptyStudyState();
    await saveStudyStateToSqlite(initial);
    return initial;
  }
  const map = new Map<string, unknown>();
  for (const r of rows) {
    try {
      map.set(r.key, JSON.parse(r.value_json));
    } catch {
      // 忽略单条损坏 JSON
    }
  }
  return normalizeStudyState({
    subjects: map.get("subjects") as StudyState["subjects"] | undefined,
    materials: map.get("materials") as StudyState["materials"] | undefined,
    tasks: map.get("tasks") as StudyState["tasks"] | undefined,
    milestones: map.get("milestones") as StudyState["milestones"] | undefined,
    focusStats: map.get("focusStats") as StudyState["focusStats"] | undefined,
    examTarget: map.get("examTarget") as StudyState["examTarget"] | undefined,
    dailyBlocks: map.get("dailyBlocks") as StudyState["dailyBlocks"] | undefined,
    focusHistory: map.get("focusHistory") as StudyState["focusHistory"] | undefined,
    aiConfig: map.get("aiConfig") as StudyState["aiConfig"] | undefined,
    activeGoal: map.has("activeGoal")
      ? (map.get("activeGoal") as StudyState["activeGoal"])
      : undefined,
    mistakes: map.get("mistakes") as StudyState["mistakes"] | undefined,
    pastPapers: map.get("pastPapers") as StudyState["pastPapers"] | undefined,
    themeMode: map.get("themeMode") as StudyState["themeMode"] | undefined,
    userProfile: map.get("userProfile") as StudyState["userProfile"] | undefined,
    recommendations: map.get("recommendations") as StudyState["recommendations"] | undefined,
    recommendationsUpdatedAt: map.get("recommendationsUpdatedAt") as
      | StudyState["recommendationsUpdatedAt"]
      | undefined,
    questionBanks: map.get("questionBanks") as StudyState["questionBanks"] | undefined,
    questionAttempts: map.get("questionAttempts") as
      | StudyState["questionAttempts"]
      | undefined,
    remoteBankSources: map.get("remoteBankSources") as
      | StudyState["remoteBankSources"]
      | undefined,
    searchConfig: map.get("searchConfig") as StudyState["searchConfig"] | undefined,
    searchHistory: map.get("searchHistory") as StudyState["searchHistory"] | undefined,
    syncConfig: map.get("syncConfig") as StudyState["syncConfig"] | undefined,
    retestPrep: map.get("retestPrep") as StudyState["retestPrep"] | undefined,
  });
}

function loadStudyStateFromLocalStorage(): StudyState {
  try {
    const raw = localStorage.getItem(STUDY_STORAGE_KEY);
    if (!raw) {
      const initial = createEmptyStudyState();
      localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<StudyState>;
    return normalizeStudyState(parsed);
  } catch {
    const initial = createEmptyStudyState();
    localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
}

export async function loadStudyState(): Promise<StudyState> {
  if (isTauriRuntime()) {
    try {
      return await loadStudyStateFromSqlite();
    } catch (err) {
      console.error("SQLite study load failed, falling back to localStorage:", err);
      return loadStudyStateFromLocalStorage();
    }
  }
  return loadStudyStateFromLocalStorage();
}

export async function saveStudyState(state: StudyState): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await saveStudyStateToSqlite(state);
      return;
    } catch (err) {
      console.error("SQLite study save failed, falling back to localStorage:", err);
    }
  }
  localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(state));
}

/** 重置为全新空白个人态（保留全层次参考院校库与示范题包，不预设个人档案/计划） */
export async function resetAllWorkspaceData(): Promise<WorkspaceData> {
  const universities = await resetSeedUniversities();
  const study = createEmptyStudyState();
  await saveStudyState(study);
  return {
    version: 1,
    universities,
    ...study,
  };
}

/** 手动加载完整 408 示范体验数据（供想先预览满功能状态的用户使用） */
export async function loadDemoWorkspaceData(): Promise<WorkspaceData> {
  const demoLevels = new Map<string, University["targetLevel"]>([
    ["univ-zju", "target"],
    ["univ-hust", "target"],
    ["univ-fudan", "reach"],
    ["univ-tsinghua", "reach"],
    ["univ-pku", "reach"],
    ["univ-nuaa", "safety"],
    ["univ-szu", "safety"],
  ]);
  const universities = structuredClone(SEED_UNIVERSITIES).map((u) => ({
    ...u,
    targetLevel: demoLevels.get(u.id) ?? u.targetLevel,
  }));
  await saveUniversities(universities);
  const study = createSeedStudyState();
  await saveStudyState(study);
  return {
    version: 1,
    universities,
    ...study,
  };
}

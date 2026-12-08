import type { QuestionBankPack } from "../types/questionBank";
import { syncExamMilestones } from "../utils/examMilestones";
import { clearMissingTaskLinks } from "../utils/scheduleTimeline";
import { invoke } from "@tauri-apps/api/core";
import { homeDir } from "@tauri-apps/api/path";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import Database from "@tauri-apps/plugin-sql";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import { SUBJECT_CATEGORIES, type StudyState, type WorkspaceData } from "../types/study";
import { isSchedulePreferences } from "../utils/studyPreferences";
import type { AdmissionStat, Major, University } from "../types/university";
import {
  createDefaultUserProfile,
  createEmptyStudyState,
  getTodayStr,
  resolveRemoteBankSources,
} from "./studySeed";
import { createDebouncedSave, createSerialQueue, getChangedSerializedEntries } from "./writeQueue";
import { isTauriRuntime } from "../utils/runtimeEnvironment";
import {
  CREDENTIAL_STORAGE_ERROR,
  CredentialStorageError,
  getCredentials,
  hasLegacyCredentialFields,
  migrateStudyCredentials,
  preserveLegacyCredentials,
  restoreLocalCredentials,
  saveStudyCredentials,
  stripCredentials,
  useCredentialsForRedaction,
} from "../utils/credentialStore";
import { normalizeUniversityLogoUrl } from "./universityLogos";
import { mergeMentorTracking, normalizeAdjustmentSlots } from "../utils/retestTracking";

export const LOCAL_STORAGE_KEY = "gradpath_v1_data";
const STUDY_STORAGE_KEY = "gradpath_v1_study_state";
const INIT_FLAG_KEY = "universities_initialized";

const enqueueSqliteWrite = createSerialQueue();

export { isTauriRuntime };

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
    })().catch((error) => {
      dbPromise = null;
      throw error;
    });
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

async function replaceAllSqliteData(
  universities: University[],
  seedIfUninitialized = false,
): Promise<void> {
  return enqueueSqliteWrite(async () => {
    await getSqliteDb();
    // The SQL plugin uses a pool. One native call owns the transaction connection.
    await invoke("replace_university_data", {
      universities: universities.map((u) => [
        u.id, u.name, u.shortName, u.province, u.city, u.regionZone,
        JSON.stringify(u.tags), u.targetLevel, u.badgeColor, u.logoUrl ?? "",
        u.officialUrl, u.admissionGuideUrl, JSON.stringify(u.policy), u.updatedAt,
      ]),
      majors: universities.flatMap((u) => u.majors.map((m) => [
        m.id, u.id, m.college, m.code, m.name, m.degreeType, m.studyMode,
        m.duration, m.tuition, m.examPolitics, m.examEnglish, m.examMath,
        m.examMajor, m.retestSubjects, m.referenceBooks, m.notes,
      ])),
      stats: universities.flatMap((u) => u.majors.flatMap((m) => m.stats.map((s) => [
        s.id, m.id, s.year, s.applicants, s.admitted, s.exemptAdmitted,
        s.applyAdmitRatio, s.retestEnterCount, s.retestScore, s.minAdmitScore,
        s.avgAdmitScore, s.singleSubjectLine, s.notes,
      ]))),
      updatedAt: new Date().toISOString(),
      seedIfUninitialized,
    });
  });
}

async function loadFromSqlite(includeSamples: boolean): Promise<University[]> {
  const db = await getSqliteDb();
  const univRows = await db.select<SqlUniversityRow[]>("SELECT * FROM universities");
  if (univRows.length === 0) {
    if (!includeSamples) return [];
    const flagRows = await db.select<AppStateRow[]>(
      "SELECT key, value_json FROM app_state WHERE key = $1",
      [INIT_FLAG_KEY],
    );
    if (flagRows.length === 0) {
      const { SEED_UNIVERSITIES } = await import("./seed");
      await replaceAllSqliteData(SEED_UNIVERSITIES, true);
      return loadFromSqlite(includeSamples);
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

  return univRows.map((u) => ({
    id: u.id,
    name: u.name,
    shortName: u.short_name,
    province: u.province,
    city: u.city,
    regionZone: u.region_zone as University["regionZone"],
    tags: JSON.parse(u.tags_json),
    targetLevel: u.target_level as University["targetLevel"],
    badgeColor: u.badge_color,
    logoUrl: normalizeUniversityLogoUrl(u.name, u.logo_url, u.id),
    officialUrl: u.official_url,
    admissionGuideUrl: u.admission_guide_url,
    policy: JSON.parse(u.policy_json),
    majors: majorsByUniv.get(u.id) ?? [],
    updatedAt: u.updated_at,
  }));
}

export function hydrateUniversityLogos(list: University[]): University[] {
  return list.map((u) => {
    const logoUrl = normalizeUniversityLogoUrl(u.name, u.logoUrl, u.id);
    return logoUrl === u.logoUrl ? u : { ...u, logoUrl };
  });
}

async function loadFromLocalStorage(includeSamples: boolean): Promise<University[]> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return hydrateUniversityLogos(parsed);
    }
  } catch {
    // 损坏数据回退为种子数据
  }
  if (!includeSamples) return [];
  const { SEED_UNIVERSITIES } = await import("./seed");
  try {
    saveToLocalStorage(SEED_UNIVERSITIES);
  } catch {
    // An empty browser workspace can use the reference catalog in memory.
  }
  return structuredClone(SEED_UNIVERSITIES);
}

function saveToLocalStorage(universities: University[]): void {
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(universities));
}

export async function loadUniversities({ includeSamples = true } = {}): Promise<University[]> {
  if (isTauriRuntime()) {
    try {
      return await loadFromSqlite(includeSamples);
    } catch (err) {
      console.error("SQLite load failed, falling back to localStorage:", err);
      return loadFromLocalStorage(includeSamples);
    }
  }
  return loadFromLocalStorage(includeSamples);
}

export async function saveUniversities(universities: University[]): Promise<void> {
  if (isTauriRuntime()) {
    await replaceAllSqliteData(universities);
    return;
  }
  saveToLocalStorage(universities);
}

export function normalizeStudyState(raw: Partial<StudyState>, seedBanks: QuestionBankPack[] = []): StudyState {
  const fallback = createEmptyStudyState(raw.questionBanks === undefined
    ? seedBanks : Array.isArray(raw.questionBanks) ? raw.questionBanks : []);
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
  if (focus.todayDate && focus.todayMinutes > 0) {
    rawHistory[focus.todayDate] = Math.max(rawHistory[focus.todayDate] ?? 0, focus.todayMinutes);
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
          ...mergeMentorTracking(raw.retestPrep),
          adjustmentSlots: normalizeAdjustmentSlots(raw.retestPrep.adjustmentSlots),
          checklist:
            Array.isArray(raw.retestPrep.checklist)
              ? raw.retestPrep.checklist.filter((item) => item && typeof item.id === "string" &&
                typeof item.title === "string").map((item) => ({
                ...item,
                dueDate: typeof item.dueDate === "string" ? item.dueDate : undefined,
                note: typeof item.note === "string" ? item.note : undefined,
                linkedMilestoneId: typeof item.linkedMilestoneId === "string" ? item.linkedMilestoneId : undefined,
                updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : undefined,
              }))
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

  const tasks = Array.isArray(raw.tasks) ? raw.tasks : fallback.tasks;
  return {
    subjects: Array.isArray(raw.subjects) ? raw.subjects : fallback.subjects,
    archivedExamSubjects: Array.isArray(raw.archivedExamSubjects) ? raw.archivedExamSubjects : [],
    materials: Array.isArray(raw.materials) ? raw.materials : fallback.materials,
    tasks,
    milestones: raw.examMilestoneDate === examTarget.date && Array.isArray(raw.milestones)
      ? raw.milestones
      : syncExamMilestones(examTarget, Array.isArray(raw.milestones) ? raw.milestones : fallback.milestones),
    examMilestoneDate: examTarget.date,
    focusStats: normalizedFocus,
    examTarget,
    dailyBlocks: clearMissingTaskLinks(Array.isArray(raw.dailyBlocks) ? raw.dailyBlocks : fallback.dailyBlocks, tasks),
    focusHistory: rawHistory,
    focusMinutesBySubject: Object.fromEntries(
      SUBJECT_CATEGORIES.flatMap((subject) => {
        const minutes = raw.focusMinutesBySubject?.[subject];
        return typeof minutes === "number" && Number.isFinite(minutes) && minutes > 0
          ? [[subject, minutes]]
          : [];
      }),
    ),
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
    questionBanks: fallback.questionBanks,
    questionAttempts:
      raw.questionAttempts &&
      typeof raw.questionAttempts === "object" &&
      !Array.isArray(raw.questionAttempts)
        ? raw.questionAttempts
        : fallback.questionAttempts,
    remoteBankSources: resolveRemoteBankSources(raw.remoteBankSources),
    searchConfig,
    searchHistory: Array.isArray(raw.searchHistory)
      ? raw.searchHistory
      : fallback.searchHistory,
    syncConfig,
    schedulePreferences: isSchedulePreferences(raw.schedulePreferences) ? raw.schedulePreferences : undefined,
    retestPrep,
  };
}

export function hasInlineStudyMedia(study: Pick<StudyState, "mistakes" | "questionBanks">): boolean {
  const isInline = (source?: string) => Boolean(source && /^data:image\//i.test(source));
  return study.mistakes.some((item) => isInline(item.imageDataUrl) || isInline(item.sourceQuestionSnapshot?.imageDataUrl)) ||
    study.questionBanks.some((bank) => bank.questions.some((question) => isInline(question.imageDataUrl)));
}

interface AppStateRow {
  key: string;
  value_json: string;
}

let savedStudyEntries = new Map<string, string>();

async function writeStudyEntries(db: Database, state: StudyState, migrated = true): Promise<void> {
  const previous: Partial<StudyState> = {};
  if (!migrated) {
    for (const key of ["aiConfig", "searchConfig", "syncConfig"] as const) {
      const raw = savedStudyEntries.get(key);
      if (!raw) continue;
      try {
        Object.assign(previous, { [key]: JSON.parse(raw) });
      } catch {
        // A malformed config record cannot supply a usable legacy credential.
      }
    }
  }
  const updated = hasInlineStudyMedia(state) ? await import("../utils/workspaceMedia").then((media) => media.externalizeStudyMedia(state)) : state;
  const clean = migrated ? stripCredentials(updated) : preserveLegacyCredentials(updated, previous);
  // SQLite stores each field separately. Write a null only to clear an existing preference.
  const persisted = clean.schedulePreferences === undefined && savedStudyEntries.has("schedulePreferences")
    ? { ...clean, schedulePreferences: null }
    : clean;
  const entries = getChangedSerializedEntries(persisted, savedStudyEntries);
  if (entries.length === 0) return;
  const now = new Date().toISOString();
  const placeholders = entries.map((_, index) => {
    const base = index * 3;
    return `($${base + 1}, $${base + 2}, $${base + 3})`;
  });
  await db.execute(
    `INSERT OR REPLACE INTO app_state (key, value_json, updated_at)
     VALUES ${placeholders.join(", ")}`,
    entries.flatMap(([key, value]) => [key, value, now]),
  );
  for (const [key, value] of entries) savedStudyEntries.set(key, value);
}

interface StudySave {
  state: StudyState;
  preserveCredentials: boolean;
  credentialsPrepared?: boolean;
}

const retryStudySave = (error: unknown) => !(error instanceof CredentialStorageError);

function saveStudyStateToSqlite({ state, preserveCredentials, credentialsPrepared }: StudySave): Promise<void> {
  return enqueueSqliteWrite(async () => {
    const migrated = credentialsPrepared || await saveStudyCredentials(state, preserveCredentials);
    await writeStudyEntries(await getSqliteDb(), state, migrated);
    if (migrated) scrubLegacyLocalCredentials();
  });
}

const pendingStudySave = createDebouncedSave(saveStudyStateToSqlite, 500, retryStudySave);

export function flushPendingStudyStateSave(): Promise<void> {
  return isTauriRuntime() ? pendingStudySave.flush() : pendingLocalStudySave.flush();
}

function loadStudyStateFromSqlite(includeSamples: boolean): Promise<StudyState> {
  return enqueueSqliteWrite(async () => {
    const db = await getSqliteDb();
    const rows = await db.select<AppStateRow[]>(
      "SELECT key, value_json FROM app_state WHERE key != $1",
      [INIT_FLAG_KEY],
    );
    const values: Array<[string, unknown]> = [];
    const loadedEntries = new Map<string, string>();
    for (const row of rows) {
      try {
        values.push([row.key, JSON.parse(row.value_json)]);
        loadedEntries.set(row.key, row.value_json);
      } catch {
        // 忽略单条损坏 JSON，稍后可重新保存其默认值。
      }
    }
    savedStudyEntries = loadedEntries;
    const raw = Object.fromEntries(values) as Partial<StudyState>;
    const fallback = getCredentials(readLocalStudy() ?? {});
    const primary = getCredentials(raw);
    const state = await recoverStudyCredentials(raw, {
      ai: primary.ai || fallback.ai,
      search: primary.search || fallback.search,
      webdav: primary.webdav || fallback.webdav,
    }, includeSamples);
    if (!credentialLoadWarning) {
      try {
        if (rows.length === 0 || hasLegacyCredentialFields(raw) || raw.remoteBankSources === undefined) {
          await writeStudyEntries(db, state);
        }
        scrubLegacyLocalCredentials();
      } catch {
        credentialLoadWarning = "旧学习记录清理失败，请检查本机存储权限后重试。";
      }
    }
    return state;
  });
}

function readLocalStudy(): Partial<StudyState> | null {
  try {
    const raw = localStorage.getItem(STUDY_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function scrubLegacyLocalCredentials(): void {
  const raw = readLocalStudy();
  if (raw && hasLegacyCredentialFields(raw)) {
    localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(stripCredentials(raw)));
  }
}

let credentialLoadWarning: string | undefined;

export function getCredentialLoadWarning(): string | undefined {
  return credentialLoadWarning;
}

async function recoverStudyCredentials(
  raw: Partial<StudyState>,
  legacy: ReturnType<typeof getCredentials>,
  includeSamples: boolean,
): Promise<StudyState> {
  const seedBanks = includeSamples && raw.questionBanks === undefined ? (await import("./questionBankSeed")).createSeedQuestionBanks() : [];
  const state = normalizeStudyState(raw, seedBanks);
  try {
    const withCredentials = await migrateStudyCredentials(state, legacy);
    credentialLoadWarning = undefined;
    return withCredentials;
  } catch (error) {
    credentialLoadWarning = error instanceof CredentialStorageError ? error.message : CREDENTIAL_STORAGE_ERROR;
    useCredentialsForRedaction(legacy);
    return {
      ...state,
      aiConfig: { ...state.aiConfig, apiKey: legacy.ai },
      searchConfig: { ...state.searchConfig, apiKey: legacy.search },
      syncConfig: { ...state.syncConfig, webdavPassword: legacy.webdav },
    };
  }
}

async function loadStudyStateFromLocalStorage(includeSamples: boolean): Promise<StudyState> {
  const raw = readLocalStudy();
  const state = await recoverStudyCredentials(raw ?? {}, getCredentials(raw ?? {}), includeSamples);
  if (!credentialLoadWarning) {
    try {
      if (!raw || hasLegacyCredentialFields(raw) || raw.remoteBankSources === undefined) {
        const persisted = { ...(raw ?? state), remoteBankSources: state.remoteBankSources };
        localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(stripCredentials(persisted)));
      }
    } catch {
      credentialLoadWarning = "无法清理本机旧存储，请检查浏览器存储权限后重试。";
    }
  }
  return state;
}

const enqueueLocalStudyWrite = createSerialQueue();
function saveStudyStateToLocalStorage({ state, preserveCredentials, credentialsPrepared }: StudySave): Promise<void> {
  return enqueueLocalStudyWrite(async () => {
    const migrated = credentialsPrepared || await saveStudyCredentials(state, preserveCredentials);
    const updated = hasInlineStudyMedia(state) ? await import("../utils/workspaceMedia").then((media) => media.externalizeStudyMedia(state)) : state;
    const clean = migrated ? stripCredentials(updated) : preserveLegacyCredentials(updated, readLocalStudy() ?? {});
    localStorage.setItem(STUDY_STORAGE_KEY, JSON.stringify(clean));
  });
}

const pendingLocalStudySave = createDebouncedSave(saveStudyStateToLocalStorage, 0, retryStudySave);

export async function loadStudyState({ includeSamples = true } = {}): Promise<StudyState> {
  if (isTauriRuntime()) {
    try {
      return await loadStudyStateFromSqlite(includeSamples);
    } catch {
      console.error("读取 SQLite 学习记录失败，尝试使用本地备用记录。");
    }
  }
  return enqueueLocalStudyWrite(() => loadStudyStateFromLocalStorage(includeSamples));
}

export async function saveStudyState(state: StudyState, preserveCredentials = false): Promise<void> {
  if (isTauriRuntime()) {
    return pendingStudySave.schedule({ state, preserveCredentials });
  }
  return pendingLocalStudySave.schedule({ state, preserveCredentials });
}

export function saveWorkspaceStudyImmediately(state: StudyState, credentialsPrepared: boolean): Promise<void> {
  const save = isTauriRuntime() ? saveStudyStateToSqlite : saveStudyStateToLocalStorage;
  return save({ state, preserveCredentials: true, credentialsPrepared });
}

export async function createResetWorkspaceData(local: StudyState): Promise<WorkspaceData> {
  const [{ SEED_UNIVERSITIES }, { createSeedQuestionBanks }] = await Promise.all([import("./seed"), import("./questionBankSeed")]);
  const universities = structuredClone(SEED_UNIVERSITIES);
  const empty = createEmptyStudyState(createSeedQuestionBanks());
  const study = restoreLocalCredentials(empty, local);
  return {
    version: 1,
    universities,
    ...study,
  };
}

/** 手动加载完整 408 示范体验数据（供想先预览满功能状态的用户使用） */
export async function createDemoWorkspaceData(local: StudyState): Promise<WorkspaceData> {
  const [{ SEED_UNIVERSITIES }, { createSeedStudyState }] = await Promise.all([import("./seed"), import("./studyDemo")]);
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
  const demo = createSeedStudyState(universities);
  const study = restoreLocalCredentials(demo, local);
  return {
    version: 1,
    universities,
    ...study,
  };
}

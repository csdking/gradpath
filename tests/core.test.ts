import { wrapTextLines, buildExamPaperHtml } from "../src/utils/examPaperPdfExport";
import { splitMathText } from "../src/utils/mathText";
import { makeWorkspaceMediaPortable, restoreWorkspaceMedia } from "../src/utils/workspaceMedia";
import { resolveImage, retainImage, sha256 } from "../src/utils/mediaStore";
import { validateBackupWorkspace } from "../src/utils/backupSchema";
import { moveRetestChecklistItem, restoreRetestChecklist, scheduleRetestChecklist } from "../src/utils/retestChecklist";
import { createChatCompletionStream } from "../src/utils/chatCompletionStream";
import { getPracticeShortcut, isStudyShortcut, questionOptionShortcut } from "../src/utils/studyShortcuts";
import {
  dispatchTransientEscape, hasModalLayer, registerTransientEscape, shouldDismissTransientOnEscape,
} from "../src/hooks/useModalEscape";
import { buildQuickCaptureCard, captureSubject, isQuickCaptureSaveShortcut, isQuickCaptureShortcut } from "../src/utils/quickCapture";
import { isSchedulePreferences } from "../src/utils/studyPreferences";
import { swapAdjacentTimeBlocks } from "../src/utils/schedulePlanning";
import { mergeWorkspaces } from "../src/utils/workspaceMerge";
import { attemptKey } from "../src/utils/questionAttempts";
import { MEMORIZE_CARD_LIMIT, MEMORIZE_FIELD_LIMIT, MEMORIZE_INPUT_LIMIT, parseMemorizeCards, validateMemorizeCandidates } from "../src/utils/memorizeCards";
import { buildTopicPractice, buildTopicPracticePack, questionRoundSummary } from "../src/utils/multiRoundPractice";
import { generateMentorContactDraft, getAdjustmentSlotClock, isAdjustmentSlot, isMentorContact, safeMentorHomepage } from "../src/utils/retestTracking";
import { buildWeeklyReport, weeklyReportHtml, weeklyReportMarkdown } from "../src/utils/weeklyReport";
import { getConfirmedRetestScoreRows, saveRetestScoreSource } from "../src/utils/examScoreLedger";
import { inspectRemoteSync, parseSyncSidecar, SYNC_FILE_NAME, SYNC_META_NAME } from "../src/utils/cloudSync";
import { LEGACY_ROLLBACK_KEY } from "../src/utils/rollbackStorage";
import { persistWorkspaceReplacement } from "../src/db/workspaceStorage";
import { deleteLedgerEntry, getLedgerDefaults, saveLedgerEntry, type LedgerDraft } from "../src/utils/examLedgerEditing";
import { OFFICIAL_PORTALS } from "../src/utils/officialPortals";
import { getDefaultSettingsTab, settingsTabForAction } from "../src/utils/settingsNavigation";
import { directorySubTabForRequest, universitySubTabForRoute } from "../src/utils/universityNavigation";
import { searchAdjustmentCandidates, verifyAdjustmentMajor } from "../src/utils/retestAdjustment";
import { getBuildAppVersion } from "../src/utils/appUpdateSettings";
import { applyManualProfileChange } from "../src/utils/profileOptions";
import { resolveUniversityLogoCandidates, normalizeUniversityLogoUrl } from "../src/db/universityLogos";
import { calcDaysUntilExam, milestoneCountdown } from "../src/utils/examMilestones";
import { compressImageToDataUrl } from "../src/utils/imageCompression";
import { compressMaterialImage } from "../src/utils/materialExtractor";
import { CHAT_STORAGE_KEY, loadWorkspaceAndClearDrafts } from "../src/utils/workspaceReplacement";
import { runExclusive } from "../src/utils/exclusiveAction";
import { reconcileActiveGoal } from "../src/utils/goalLifecycle";
import { applySubjectChanges } from "../src/utils/subjectLifecycle";
import { applyMistakeReview, applyQuestionAttempts, buildQuestionAccuracy, editMistakeBatch, getMistakeMasteredAt, undoMistakeReview, updateMistakes, updateQuestionBanks } from "../src/utils/questionReview";
import { nativeSaveFile } from "../src/utils/nativeSaveFile";
import { renameSubjectTopic } from "../src/utils/subjectTopics";
import { filterCommandItems, searchCommandPaletteDirectory } from "../src/utils/commandPaletteDirectory";
import { admissionProjects, admissionRows, assessProject, projectStats, schoolProjects, selectProject, unifiedRatio } from "../src/db/admissionHistory";
import { admissionSummary, admissionRatio, sameProgram, supplementProgram, selectUniversityComparisonMajor } from "../src/utils/universityComparison";
import { requestHttpStream, requestHttpText } from "../src/utils/runtimeHttp";
import { createCredentialStore, getCredentials, saveCredentialSetting, useCredentialsForRedaction, restoreLocalCredentials, stripCredentials } from "../src/utils/credentialStore";
import { acquireTargetUniversityInfo, applyDailySchedulePreview, buildLocalDailySchedule, callAiJson, dailyScheduleConstraints, generateDailySchedule, streamChatCompletion, testAiConnection, type DailyScheduleRequest } from "../src/utils/aiClient";
import { redactCredentialText } from "../src/utils/errorMessage";
import { createSeedStudyState } from "../src/db/studyDemo";
import { SEED_UNIVERSITIES } from "../src/db/seed";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setImmediate as nextTurn } from "node:timers/promises";
import path from "node:path";
import test from "node:test";
import { computeGoalSignature, computeGoalSubjectSignature, getLatestValidRetestScore, goalNeedsPlanSync, createEmptyStudyState, OFFICIAL_BANK_MANIFEST_URL } from "../src/db/studySeed";
import {
  flushPendingStudyStateSave,
  getCredentialLoadWarning,
  loadStudyState,
  loadUniversities,
  normalizeStudyState,
  saveStudyState,
  saveUniversities,
} from "../src/db/storage";
import { getChangedSerializedEntries } from "../src/db/writeQueue";
import { focusCalendar, addFocusSession, claimCompletedPomodoro, finishFocusSession, getPomodoroSecondsLeft } from "../src/utils/focusSession";
import {
  applyGeneratedSchedule, blockMinutes, blockRange, buildDailyTemplate, buildPlanningContext, buildWeeklyTasks,
  copyPreviousSchedule, earliestStudyMinute, editLinkedScheduleTask, getPlanningStage, recommendScheduleIntensity, resolvePlanningSubject, overlaps, removeScheduleTask, replaceWithNearestBlocks,
  movePendingTask, spreadOverdue, scheduleTaskInFirstSlot, setBlockCompleted, setTaskCompleted, shiftPlanningDate, updateScheduleBlocks,
} from "../src/utils/schedulePlanning";
import { buildStudyDiagnosticContext, MAX_COPILOT_STUDY_CONTEXT, parseCopilotReply, previewCopilotReply, runCopilotTurn } from "../src/utils/aiCopilot";
import {
  buildUpdaterEndpoints,
  checkAppUpdate,
  GITHUB_LATEST_API_URL,
  getUpdateMirrorPrefix,
  setUpdateMirrorPrefix,
  compareSemver,
  formatBytes,
  isNewerVersion,
} from "../src/utils/appUpdater";
import { buildSyncEnvelope, getPulledSyncConfig, loadRollbackSnapshot, parseBackupImport, parseSyncPayload, prepareRestoredWorkspace, pullWorkspaceFromSync, pushWorkspaceToSync, sanitizeWorkspaceForSync, saveRollbackSnapshot, stageRollbackSnapshot } from "../src/utils/cloudSync";
import { composeExtractedMockPaper, type TaggedExamQuestion } from "../src/utils/examPaperComposer";
import { downloadRemoteBankPack, fetchRemoteManifest, generateBankFromMaterial, parseExistingQuestionsFromText, parseImportedBankJson } from "../src/utils/questionBankGenerator";
import { aggregateExamScores, buildExamScoreTrend, findSubjectInCategory, getRetestSchemeScores, getRetestScoreRows, latestRetestExamScores, saveRetestSchemeScores, summarizeRetestScores } from "../src/utils/examScoreLedger";
import {
  applyPracticeEdit,
  clearPracticeDraftForBank,
  extractChoiceLetters,
  getPracticeClock,
  hasPracticeAnswer,
  needsShortReview,
  keepFirstChoice,
  PRACTICE_DRAFT_KEY,
  readPracticeDraft,
  selectPracticeQuestions,
  serializePracticeDraft,
  type PracticeDraft,
} from "../src/utils/questionPractice";
import {
  buildMistakeReviewQuestions,
  formatBankMistakeQuestion,
  matchesBankMistake,
  mistakeReviewScope,
  upsertMistakeReviewBank,
} from "../src/utils/mistakeReviewBank";
import type { BankQuestion, QuestionAttempt, QuestionBankPack } from "../src/types/questionBank";
import type { AdjustmentSlot, DailyTimeBlock, MentorContact, MistakeItem, MockExamRecord, PastPaperRecord, ScheduleTask, SubjectItem } from "../src/types/study";
import { evaluatePreliminaryScore, generateMentorEmailTemplate, getNationalScoreLine, inferDisciplineKeyFromMajorCode, getSingleSubjectThreshold, NATIONAL_SCORE_LINES, NATIONAL_SCORE_LINE_YEAR, parseRetestTarget, resolveAdjustmentRegion, resolveRetestContext, resolveScoreLineKey } from "../src/utils/retestAdvisor";
import { CHINA_UNIVERSITY_CATALOG } from "../src/db/chinaUniversityCatalog";
import {
  DISCIPLINE_CATEGORIES,
  FLAT_MAJOR_DIRECTORY,
  findMajorDirectoryEntry,
  getMajorDirectoryStats,
  searchMajorDirectory,
} from "../src/db/majorDirectory";
import {
  buildRecommendedMaterialsForMajor,
  matchMajorKnowledge,
  MAJOR_KNOWLEDGE_BASE,
} from "../src/db/majorKnowledgeBase";
import {
  doesUniversityOfferMajor,
  findSchoolMajorRecord,
  findSchoolsByMajorCode,
  getUndergradMajorsByUniversity,
  getUniversityMajorDbStats,
  getUniversityMajorRecords,
  mergeSchoolUndergradMajors,
} from "../src/db/universityMajorDb";
import { getGoalMaterialParameters } from "../src/utils/materialLocation";
import { buildSyncedPlanForGoal, buildStudyMaterialsFromMajor, syncSubjectsForMajor } from "../src/utils/planSync";
import {
  expandOfflineSchoolMajors,
  parseGaokaoPcSpecialPayload,
  type OfflineUndergradMajorCatalog,
} from "../src/utils/schoolMajorLiveSync";
import { applyBackgroundProfileChange, buildUniversityFromRecommendation, deriveStep2FromProfile, generateSchoolRecommendations, resetProfileGoalToAutomatic } from "../src/utils/schoolRecommender";

import { buildMajorExamScheme, examSubjectName, examSubjectKey, EXAM_FULL_SCORE_OPTIONS, inferMajorFullScore, resolveBankExam, resolveRetestExamScheme, splitExamSubject } from "../src/utils/examScheme";
import { applyMilestoneEdit, buildOfficialMilestones, countMissingOfficialMilestones, cycleExamTarget, defaultExamTarget, editExamTargetDate, editExamTargetLabel, examCohortFromDate, officialMilestoneKey, recentExamTargets, syncExamMilestones } from "../src/utils/examMilestones";
import { classifyMaterialLocation, recommendedMaterialSource } from "../src/utils/materialLocation";
import { buildExamSearchQuery, executeResourceSearch, resolveSearchSchool, summarizeSearchResultsWithAi } from "../src/utils/resourceSearch";
import type { Major } from "../src/types/university";

const ordinaryEscape = { key: "Escape", repeat: false, isComposing: false, keyCode: 27, defaultPrevented: false };

test("副驾与倒计时只响应未被顶层模态占用的首次普通 Escape", (t) => {
  let modalOpen = false;
  withGlobals(t, { document: { querySelector: () => modalOpen ? {} : null } });
  assert.equal(shouldDismissTransientOnEscape(ordinaryEscape), true);
  for (const override of [
    { repeat: true }, { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }, { key: "M" }, { key: "K" },
  ]) {
    assert.equal(shouldDismissTransientOnEscape({ ...ordinaryEscape, ...override }), false);
  }
  modalOpen = true;
  assert.equal(shouldDismissTransientOnEscape(ordinaryEscape), false);
});

function dispatchTestEscape(repeat = false) {
  const calls: string[] = [];
  dispatchTransientEscape({
    ...ordinaryEscape, repeat,
    preventDefault: () => calls.push("preventDefault"),
    stopPropagation: () => calls.push("stopPropagation"),
    stopImmediatePropagation: () => calls.push("stopImmediatePropagation"),
  });
  return calls;
}

for (const [first, second] of [["副驾", "倒计时"], ["倒计时", "副驾"]]) {
  test(`先开${first}再开${second}时两次 Escape 逐层关闭，更新下层回调不改变顺序`, (t) => {
    const operations: unknown[][] = [];
    withGlobals(t, { document: {
      addEventListener: (...args: unknown[]) => operations.push(["add", ...args]),
      removeEventListener: (...args: unknown[]) => operations.push(["remove", ...args]),
      querySelector: () => null,
    } });
    const dismissed: string[] = [];
    const firstCallback = { current: () => { assert.fail("过期的关闭回调不应执行"); } };
    const removeFirst = registerTransientEscape(() => firstCallback.current());
    const removeSecond = registerTransientEscape(() => {
      dismissed.push(second);
      removeSecond();
    });
    try {
      firstCallback.current = () => {
        dismissed.push(first);
        removeFirst();
      };
      assert.equal(hasModalLayer(), false);
      assert.deepEqual(operations, [["add", "keydown", dispatchTransientEscape]]);
      const consumption = ["preventDefault", "stopPropagation", "stopImmediatePropagation"];
      assert.deepEqual(dispatchTestEscape(), consumption);
      assert.deepEqual(dismissed, [second]);
      assert.deepEqual(dispatchTestEscape(true), []);
      assert.deepEqual(dismissed, [second]);
      assert.deepEqual(dispatchTestEscape(), consumption);
      assert.deepEqual(dismissed, [second, first]);
      assert.deepEqual(dispatchTestEscape(), []);
    } finally {
      removeSecond();
      removeFirst();
    }
    assert.deepEqual(operations, [
      ["add", "keydown", dispatchTransientEscape],
      ["remove", "keydown", dispatchTransientEscape],
    ]);
  });
}

test("打开模态时共享瞬态分发器让出 Escape", (t) => {
  withGlobals(t, { document: {
    addEventListener: () => {},
    removeEventListener: () => {},
    querySelector: () => ({}),
  } });
  const unregister = registerTransientEscape(() => { assert.fail("模态下层不应关闭"); });
  try {
    assert.equal(hasModalLayer(), true);
    assert.deepEqual(dispatchTestEscape(), []);
    assert.deepEqual(dispatchTestEscape(true), []);
  } finally {
    unregister();
  }
});

test("快记快捷键尊重编辑控件、输入法、顶层弹窗与按键重复", () => {
  const base = { key: "M", ctrlKey: false, metaKey: true, shiftKey: true, altKey: false,
    repeat: false, isComposing: false, defaultPrevented: false, keyCode: 0 };
  assert.equal(isQuickCaptureShortcut(base, false, false), true);
  assert.equal(isQuickCaptureShortcut({ ...base, ctrlKey: true, metaKey: false, key: "m" }, false, false), true);
  assert.equal(isQuickCaptureShortcut(base, true, false), false);
  assert.equal(isQuickCaptureShortcut(base, false, true), false);
  for (const override of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }, { altKey: true },
    { defaultPrevented: true }, { shiftKey: false }, { metaKey: false }, { key: "K" }]) {
    assert.equal(isQuickCaptureShortcut({ ...base, ...override }, false, false), false);
  }
  const save = { ...base, key: "Enter", shiftKey: false };
  assert.equal(isQuickCaptureSaveShortcut(save), true);
  assert.equal(isQuickCaptureSaveShortcut({ ...save, isComposing: true }), false);
  assert.equal(isQuickCaptureSaveShortcut({ ...save, repeat: true }), false);
  assert.equal(isQuickCaptureSaveShortcut({ ...save, key: "Escape" }), false);
});

test("快记用专注科目或首科并构造两种可复习卡片", () => {
  const subjects = [{ id: "eng", category: "英语" }, { id: "math", category: "数学" }] as const;
  assert.equal(captureSubject(subjects, { subjectId: "math", category: "其他" }), "数学");
  assert.equal(captureSubject(subjects, { category: "政治" }), "政治");
  assert.equal(captureSubject(subjects), "英语");
  assert.equal(captureSubject([]), "其他");
  const reference = `gradpath-media:${"a".repeat(64)}.jpg`;
  const draft = { subjectCategory: "数学", question: "  $x^2$  ", analysis: "  计算结果  " } as const;
  const today = "2026-12-07";
  const updatedAt = "2026-12-07T08:00:00Z";
  const mistake = buildQuickCaptureCard({ ...draft, cardType: "mistake" }, "mis-test", today, updatedAt, reference);
  const memorize = buildQuickCaptureCard({ ...draft, cardType: "memorize" }, "mem-test", today, updatedAt);
  assert.equal(mistake.cardType, "mistake");
  assert.equal(mistake.chapter, "待整理");
  assert.equal(mistake.question, "$x^2$");
  assert.equal(mistake.analysis, "计算结果");
  assert.equal(mistake.imageDataUrl, reference);
  assert.deepEqual(mistake.reasonTags, ["概念不清"]);
  assert.equal(memorize.cardType, "memorize");
  assert.equal(memorize.chapter, "背诵");
  assert.deepEqual(memorize.reasonTags, []);
  for (const card of [mistake, memorize]) {
    assert.equal(card.mastery, "unmastered");
    assert.equal(card.reviewStage, 0);
    assert.equal(card.reviewCount, 0);
    assert.equal(card.nextReviewDate, "2026-12-08");
  }
  assert.throws(() => buildQuickCaptureCard({ ...draft, cardType: "mistake", analysis: " " }, "invalid", today, updatedAt));
});

test("Web 更新镜像返回当前版本直接结束，只有无有效结论才查询官方", async (t) => {
  const storage = memoryStorage();
  const calls: string[] = [];
  let mirrorBody = JSON.stringify({ version: getBuildAppVersion(), notes: "stable" });
  withGlobals(t, {
    window: { localStorage: storage },
    fetch: async (input: string) => {
      calls.push(input);
      if (input === GITHUB_LATEST_API_URL) {
        if (mirrorBody.includes("stable")) throw new Error("official offline");
        return new Response(JSON.stringify({ tag_name: "v99.0.0" }), { status: 200 });
      }
      return new Response(mirrorBody, { status: 200 });
    },
  });
  setUpdateMirrorPrefix("https://mirror.example/gradpath");
  const [mirror] = buildUpdaterEndpoints(getUpdateMirrorPrefix());
  assert.equal((await checkAppUpdate()).status, "up-to-date");
  assert.deepEqual(calls, [mirror]);
  mirrorBody = JSON.stringify({ version: "invalid" });
  const fallback = await checkAppUpdate();
  assert.equal(fallback.status, "available");
  assert.equal(fallback.latestVersion, "99.0.0");
  assert.deepEqual(calls.slice(1), [mirror, GITHUB_LATEST_API_URL]);
});

test("浏览器 IndexedDB 不可用时，空凭据普通保存继续，新增凭据拒绝且可继续保存", async (t) => {
  const storage = memoryStorage();
  const key = "gradpath_v1_study_state";
  withGlobals(t, { window: {}, localStorage: storage, indexedDB: undefined });
  const state = await loadStudyState();
  assert.match(getCredentialLoadWarning()!, /IndexedDB/);
  await Promise.all([saveStudyState({ ...state, themeMode: "dark" }), flushPendingStudyStateSave()]);
  assert.equal(JSON.parse(storage.getItem(key)!).themeMode, "dark");
  const newSecret = "synthetic-denied-browser";
  await assert.rejects(saveCredentialSetting("ai", newSecret), /IndexedDB/);
  const directEdit = saveStudyState({ ...state, aiConfig: { ...state.aiConfig, apiKey: newSecret } });
  await Promise.all([assert.rejects(directEdit, /IndexedDB/), assert.rejects(flushPendingStudyStateSave(), /IndexedDB/)]);
  await flushPendingStudyStateSave();
  await Promise.all([saveStudyState({ ...state, themeMode: "system" }), flushPendingStudyStateSave()]);
  assert.equal(JSON.parse(storage.getItem(key)!).themeMode, "system");
  assert.doesNotMatch(storage.getItem(key)!, /apiKey|webdavPassword|synthetic-denied-browser/);
});

test("浏览器 WebCrypto 不可用时保留原明文与旧凭据，拒绝改变凭据但允许普通保存", async (t) => {
  const storage = memoryStorage();
  const key = "gradpath_v1_study_state";
  storage.setItem(key, JSON.stringify({ aiConfig: { apiKey: "synthetic-legacy-webcrypto" } }));
  withGlobals(t, {
    window: {}, localStorage: storage,
    indexedDB: { open: () => { throw new Error("should detect crypto first"); } },
    crypto: {},
  });
  const state = await loadStudyState();
  assert.match(getCredentialLoadWarning()!, /WebCrypto/);
  assert.equal(state.aiConfig.apiKey, "synthetic-legacy-webcrypto");
  await assert.rejects(saveCredentialSetting("ai", "synthetic-new-webcrypto"), /WebCrypto/);
  await Promise.all([saveStudyState({ ...state, themeMode: "dark" }), flushPendingStudyStateSave()]);
  const persisted = JSON.parse(storage.getItem(key)!);
  assert.equal(persisted.aiConfig.apiKey, state.aiConfig.apiKey);
  assert.equal(persisted.themeMode, "dark");
  assert.doesNotMatch(storage.getItem(key)!, /synthetic-new-webcrypto/);
});

test("IndexedDB 独立凭据写入失败先保留旧记录，恢复后成功迁移并按字段清理", async (t) => {
  const storage = memoryStorage();
  const key = "gradpath_v1_study_state";
  storage.setItem(key, JSON.stringify({ searchConfig: { apiKey: "synthetic-legacy-idb" } }));
  let errorOnWrite = true;
  let sealed: unknown;
  const database = {
    close: () => undefined,
    transaction: (_store: string, mode: string) => {
      const tx = {
        onabort: () => undefined,
        oncomplete: () => undefined,
        objectStore: () => ({
          get: () => ({ result: sealed }),
          put: (value: unknown) => { if (!errorOnWrite) sealed = value; return {}; },
        }),
      };
      queueMicrotask(() => mode === "readwrite" && errorOnWrite ? tx.onabort() : tx.oncomplete());
      return tx;
    },
  };
  withGlobals(t, {
    window: {}, localStorage: storage,
    indexedDB: { open: () => {
      const request = { result: database, onsuccess: () => undefined };
      queueMicrotask(() => request.onsuccess());
      return request;
    } },
  });
  const state = await loadStudyState();
  assert.match(getCredentialLoadWarning()!, /IndexedDB/);
  assert.equal(state.searchConfig.apiKey, "synthetic-legacy-idb");
  await Promise.all([saveStudyState({ ...state, themeMode: "dark" }), flushPendingStudyStateSave()]);
  assert.match(storage.getItem(key)!, /synthetic-legacy-idb/);
  assert.equal(sealed, undefined);
  errorOnWrite = false;
  await Promise.all([saveStudyState({ ...state, themeMode: "light" }), flushPendingStudyStateSave()]);
  assert.ok(sealed);
  assert.doesNotMatch(storage.getItem(key)!, /apiKey|synthetic-legacy-idb/);
  assert.equal((await loadStudyState()).searchConfig.apiKey, "synthetic-legacy-idb");
});

test("短秘密不改备份、WebDAV 拉取及题库协议的日期、题型、URL 和 ID", async (t) => {
  const year = "2026";
  const kind = "single";
  useCredentialsForRedaction({ ai: year, search: kind, webdav: "synthetic-webdav-pull" });
  t.after(() => useCredentialsForRedaction({ ai: "", search: "", webdav: "" }));
  const date = "2026-12-01";
  const bankId = "single-2026";
  const manifestUrl = "https://example.test/2026/manifest.json";
  const item = { id: bankId, downloadUrl: "packs/2026-single.json", title: "试题", questionCount: 1, updatedAt: date };
  const bank = {
    id: bankId, title: "试题", tags: [], createdAt: date, updatedAt: date,
    questions: [{ id: "question-single-2026", stem: "测试题目", type: "single", answer: "A", options: ["A. 第一项", "B. 第二项"], tags: [] }],
  };
  const state = { ...createEmptyStudyState([]), questionBanks: [bank] };
  state.aiConfig.apiKey = year;
  state.searchConfig.apiKey = kind;
  state.syncConfig.webdavPassword = "synthetic-webdav-pull";
  state.remoteBankSources = [{ id: bankId, name: "试题", manifestUrl, enabled: true }];
  const wire = JSON.stringify({
    ...buildSyncEnvelope([], createEmptyStudyState([]), "设备"),
    syncMeta: { revision: "single-2026", exportedAt: date, deviceName: "设备 2026" },
    workspace: { ...state, version: 1, universities: [] },
  });
  const paths: string[] = [];
  const globals = {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: { invoke: async (command: string, args: { req: { url: string } }) => {
      if (command === "webdav_request") return { ok: true, status: 200, body: wire, lastModified: date };
      paths.push(args.req.url);
      if (args.req.url.endsWith("/echo")) throw new Error("echo 2026 single synthetic-webdav-pull");
      const body = args.req.url === manifestUrl ? { banks: [item], updatedAt: date } : { schema: "gradpath-bank-v1", pack: bank };
      return { ok: true, status: 200, body: JSON.stringify(body) };
    } },
  };
  withGlobals(t, globals);
  const imported = parseBackupImport(wire);
  assert.equal(imported?.kind, "workspace");
  const remote = await pullWorkspaceFromSync({ ...state.syncConfig, mode: "webdav", webdavUrl: "https://example.test/dav" });
  assert.equal(remote.ok, true);
  for (const workspace of [imported?.kind === "workspace" ? imported.workspace : undefined, remote.workspace]) {
    assert.ok(workspace);
    assert.deepEqual(getCredentials(workspace), { ai: "", search: "", webdav: "" });
    assert.equal(workspace.questionBanks[0].updatedAt, date);
    assert.equal(workspace.questionBanks[0].questions[0].type, kind);
    assert.equal(workspace.questionBanks[0].id, bankId);
    assert.equal(workspace.remoteBankSources[0].manifestUrl, manifestUrl);
  }
  assert.equal(remote.remote?.lastModifiedText, date);
  assert.equal(remote.remote?.revision, bankId);
  assert.equal(remote.remote?.exportedAt, date);
  assert.doesNotMatch(remote.remote?.deviceName || "", /2026/);
  const manifest = await fetchRemoteManifest(manifestUrl);
  assert.equal(manifest.banks[0].id, bankId);
  assert.equal(manifest.updatedAt, date);
  const downloaded = await downloadRemoteBankPack(manifest.banks[0], manifestUrl);
  assert.equal(downloaded.remoteId, bankId);
  assert.equal(downloaded.questions[0].type, kind);
  assert.deepEqual(paths, [manifestUrl, "https://example.test/2026/packs/2026-single.json"]);
  await assert.rejects(requestHttpText("https://example.test/echo"), (error: Error) =>
    !/2026|single|synthetic-webdav-pull/.test(error.message));
  for (const desktop of [true, false]) {
    if (!desktop) Reflect.deleteProperty(globals.window, "__TAURI_INTERNALS__");
    for (const downloadUrl of ["data:application/json,{}", "file:///tmp/pack.json", "ftp://example.test/a"]) {
      await assert.rejects(downloadRemoteBankPack({ ...manifest.banks[0], downloadUrl }, manifestUrl), /HTTP 或 HTTPS/);
    }
  }
});

test("回滚快照损坏时返回空，旧只读快照仍可脱敏恢复并保留原文件", async (t) => {
  const storage = memoryStorage();
  const key = "gradpath_v1_sync_rollback";
  withGlobals(t, { localStorage: storage });
  storage.setItem(key, "{invalid");
  assert.equal(await loadRollbackSnapshot(), null);
  const workspace = createEmptyStudyState([]);
  workspace.aiConfig.apiKey = "synthetic-rollback-blocked";
  const snapshot = JSON.stringify({ workspace: { ...workspace, universities: [], version: 1 } });
  storage.setItem(key, snapshot);
  storage.setItem = () => { throw new Error("storage read-only"); };
  assert.deepEqual(getCredentials((await loadRollbackSnapshot())!.workspace), { ai: "", search: "", webdav: "" });
  assert.equal(storage.getItem(key), snapshot);
  storage.getItem = () => { throw new Error("storage denied"); };
  assert.equal(await loadRollbackSnapshot(), null);
});

test("AI 和搜索保持结构化值，外部摘要和标题在输出时脱敏", async (t) => {
  const endpoint = "https://example.test/search/2026";
  const url = "https://github.com/example/single-2026";
  let aiData: object = { type: "single", date: "2026-12-03", url, id: "single-2026" };
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: { invoke: async (_command: string, args: { req: { url: string } }) => {
      const body = args.req.url.startsWith(endpoint)
        ? { items: [{ full_name: "合成 single", description: "服务回显 single", html_url: url,
          updated_at: "2026-12-03T00:00:00Z" }] }
        : { choices: [{ message: { content: JSON.stringify(aiData) } }] };
      return { ok: true, status: 200, body: JSON.stringify(body) };
    } },
  });
  const state = createEmptyStudyState([]);
  const ai = { ...state.aiConfig, enabled: true, baseUrl: "https://example.test/v1", model: "fixture", apiKey: "2026" };
  assert.deepEqual(await callAiJson(ai, "fixture", "fixture"), aiData);
  const search = await executeResourceSearch({ ...state.searchConfig, provider: "github", endpoint, apiKey: "single" }, {
    subject: "数学", category: "all", yearRange: "all", onlyTrusted: false, preferPdf: false,
  });
  const [item] = search.results;
  assert.equal(item.publishedAt, "2026-12-03");
  assert.equal(item.url, url);
  assert.doesNotMatch(item.title + item.snippet, /single/);
  aiData = { summary: "回显 2026", studyAdvice: "回显 2026", topPickIds: [item.id] };
  const digest = await summarizeSearchResultsWithAi(ai, "数学", search.results);
  assert.deepEqual(digest.topPickIds, [item.id]);
  assert.doesNotMatch(digest.summary + digest.studyAdvice, /2026/);
});

function withGlobals(t: { after: (callback: () => void) => void }, values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
}

function memoryStorage() {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => { values.delete(key); },
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  return storage;
}

const ROUND10_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4IWfzHwAE9gIiSAgIYAAAAABJRU5ErkJggg==";

test("公式切分保留金额、转义、未闭合内容与限定长度", () => {
  const source = String.raw`价格 $5 和 $9，转义 \$，$x^2$ 和 $$\frac{1}{2}$$，末尾 $未闭合`;
  assert.deepEqual(splitMathText(source), [
    { text: "价格 $5 和 $9，转义 $，" },
    { raw: "$x^2$", formula: "x^2", display: false },
    { text: " 和 " },
    { raw: String.raw`$$\frac{1}{2}$$`, formula: String.raw`\frac{1}{2}`, display: true },
    { text: "，末尾 $未闭合" },
  ]);
  assert.deepEqual(splitMathText("$" + "x".repeat(1501) + "$").length, 1);
  assert.ok("text" in splitMathText("$" + "{".repeat(25) + "x" + "}".repeat(25) + "$")[0]);
  assert.equal(splitMathText("$a$ ".repeat(90)).filter((part) => "formula" in part).length, 48);
});

test("图像试卷按英文连续词和中文边界换行，HTML 保留原图与单独答案页", async () => {
  const ctx = { font: "", measureText: (value: string) => ({ width: [...value].length }) };
  assert.deepEqual(wrapTextLines(ctx as CanvasRenderingContext2D, "学 alpha123 中文测验", 8, "test"),
    ["学", "alpha123", "中文测验"]);
  const question = practiceQuestion("exam", {
    stem: "条件 < 4 & 费用 $5",
    options: ["a．第一项", "B）第二项"],
    answer: "答案 & 解析",
    imageDataUrl: ROUND10_PNG,
  });
  const options = { title: '模拟 "试卷"', subjectLabel: "合成数学", durationMinutes: 55, fullScore: 100, includeAnswersSection: true };
  const html = await buildExamPaperHtml([question], options);
  assert.match(html, /@page\{size:A4;margin:16mm\}/);
  assert.match(html, /<title>模拟 &quot;试卷&quot;<\/title>/);
  assert.match(html, /条件 &lt; 4 &amp; 费用 \$5/);
  assert.match(html, /<img src="data:image\/png;base64,/);
  assert.match(html, /<section class="answers">/);
  assert.match(html, /参考答案：答案 &amp; 解析/);
  assert.match(html, /<li>第一项<\/li><li>第二项<\/li>/);
  assert.doesNotMatch(await buildExamPaperHtml([question], { ...options, includeAnswersSection: false }), /class="answers"/);

  const formula = practiceQuestion("math", {
    stem: String.raw`解 $x^2$。错误 $\frac{a$ 与 $\unknowncommand$。`,
    options: ["A. $a^2$", "B. $b^2$"],
  });
  const mathHtml = await buildExamPaperHtml([formula], options);
  assert.match(mathHtml, /class="katex"/);
  assert.equal((mathHtml.match(/class="katex"/g) ?? []).length, 3);
  assert.match(mathHtml, /data:font\/woff2;base64,/);
  assert.ok(mathHtml.includes(String.raw`$\unknowncommand$`));
  assert.ok(mathHtml.includes(String.raw`$\frac{a$`));
});

test("便携备份嵌入小型图片，浏览器 IndexedDB 不可用时仍可恢复旧内联", async (t) => {
  withGlobals(t, { window: {}, indexedDB: undefined });
  assert.equal(await retainImage(ROUND10_PNG), ROUND10_PNG);
  await assert.rejects(retainImage(ROUND10_PNG.replace("png;", "jpeg;")), /类型不一致/);
  const name = await sha256(Uint8Array.from(atob(ROUND10_PNG.split(",")[1]), (char) => char.charCodeAt(0))) + ".png";
  const ref = "gradpath-media:" + name;
  const images = { mistakes: [], questionBanks: [practiceBank([practiceQuestion("portable", { imageDataUrl: ref })])] };
  await assert.rejects(restoreWorkspaceMedia(images), /备份缺少引用图片/);
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: { invoke: async (command: string, payload: { name?: string; dataUrl?: string }) => {
      if (command === "load_media") {
        assert.equal(payload.name, name);
        return ROUND10_PNG;
      }
      assert.equal(command, "store_media");
      assert.equal(payload.dataUrl, ROUND10_PNG);
      return name;
    } },
  });
  assert.equal(await resolveImage(ref), ROUND10_PNG);
  const portable = await makeWorkspaceMediaPortable(images);
  assert.equal(portable.questionBanks[0].questions[0].imageDataUrl, ROUND10_PNG);
  assert.equal((await restoreWorkspaceMedia(portable)).questionBanks[0].questions[0].imageDataUrl, ref);
});

test("云摘要优先匹配主文件版本，旧客户端改主文件时回退并阻止过期推送", async (t) => {
  const config = { ...createEmptyStudyState([]).syncConfig, mode: "webdav" as const, webdavUrl: "https://sync.example.test/dav/" };
  const initial = buildSyncEnvelope([], createEmptyStudyState([]), "合成设备");
  let main = JSON.stringify(initial);
  let etag = '"main-1"';
  let sidecar = JSON.stringify({
    formatVersion: 1, revision: initial.syncMeta.revision, updatedAt: initial.syncMeta.exportedAt,
    deviceName: initial.syncMeta.deviceName, contentDigest: await sha256(new TextEncoder().encode(main)),
    validator: etag, summary: initial.syncMeta.counts,
  });
  let failSidecar = false;
  let competingPush = false;
  const requests: string[] = [];
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: { invoke: async (_command: string, { req }: { req: { url: string; method: string; body?: string; headers: Record<string, string> } }) => {
      const small = req.url.endsWith(SYNC_META_NAME);
      requests.push(req.method + " " + (small ? SYNC_META_NAME : SYNC_FILE_NAME));
      if (req.method === "PUT" && small) {
        if (failSidecar) return { ok: false, status: 500 };
        sidecar = req.body!;
        return { ok: true, status: 200 };
      }
      if (req.method === "PUT") {
        if (competingPush) {
          main = JSON.stringify({ ...initial, syncMeta: { ...initial.syncMeta, revision: "another-device" } });
          etag = '"another-device"';
          competingPush = false;
        }
        if (req.headers["If-Match"] !== etag) return { ok: false, status: 412 };
        main = req.body!;
        etag = '"main-3"';
        return { ok: true, status: 200, etag };
      }
      if (small && !sidecar) return { ok: false, status: 404 };
      return { ok: true, status: 200, body: small ? sidecar : main, etag, contentLength: main.length };
    } },
  });
  assert.equal((await inspectRemoteSync(config)).remote?.revision, initial.syncMeta.revision);
  assert.deepEqual(requests.splice(0), ["GET " + SYNC_META_NAME, "HEAD " + SYNC_FILE_NAME]);
  etag = '"legacy-main-2"';
  main = JSON.stringify({ ...initial, syncMeta: { ...initial.syncMeta, revision: "legacy-main-2" } });
  const stale = await pushWorkspaceToSync({ ...config, lastSyncedRev: initial.syncMeta.revision }, [], createEmptyStudyState([]));
  assert.equal(stale.conflict, true);
  assert.deepEqual(requests.splice(0), ["GET " + SYNC_META_NAME, "HEAD " + SYNC_FILE_NAME, "GET " + SYNC_FILE_NAME]);
  sidecar = "{";
  failSidecar = true;
  const push = await pushWorkspaceToSync({ ...config, lastSyncedRev: "legacy-main-2" }, [], createEmptyStudyState([]));
  assert.equal(push.ok, true);
  assert.match(push.message, /摘要暂未更新/);
  assert.equal((await inspectRemoteSync(config)).remote?.revision, push.revision);
  assert.equal(parseSyncSidecar(" ".repeat(1024)), null);
  failSidecar = false;
  const refreshed = await pushWorkspaceToSync({ ...config, lastSyncedRev: push.revision! }, [], createEmptyStudyState([]));
  const summary = parseSyncSidecar(sidecar);
  assert.ok(sidecar.length < 1024 && summary);
  assert.equal(summary.contentDigest, await sha256(new TextEncoder().encode(main)));
  competingPush = true;
  const race = await pushWorkspaceToSync({ ...config, lastSyncedRev: refreshed.revision! }, [], createEmptyStudyState([]));
  assert.equal(race.conflict, true);
  assert.equal(race.remote?.revision, "another-device");
});

test("浏览器媒体入口接受 96×8 的 VP8X 透明 WebP", async () => {
  // Chrome Canvas exported this 96×8 RGBA sample as VP8X with an alpha chunk.
  const source = "data:image/webp;base64,UklGRnYAAABXRUJQVlA4WAoAAAAQAAAAXwAABwAAQUxQSBAAAAABB9DZiAgABOG/XUBE/1MPVlA4IEAAAACwAwCdASpgAAgAPpFGnkslo6KhpWgAsBIJZwDR6oB+AAAxq+F4AAD+694v/56ZrzB/k5//mCV+QblaYXiAAAAA";
  assert.equal(await resolveImage(source, true), source);
});

test("WebDAV 弱或缺失 ETag 允许普通推送及强制覆盖，保留首次保护与版本冲突", async (t) => {
  for (const weak of [true, false]) await t.test(weak ? "弱 ETag" : "无 ETag", async (sub) => {
    const state = createEmptyStudyState([]);
    const config = { ...state.syncConfig, mode: "webdav" as const, webdavUrl: "https://sync.example.test/dav/" };
    const old = buildSyncEnvelope([], state, "早期设备");
    const sidecar = JSON.stringify({
      formatVersion: 1, revision: old.syncMeta.revision, updatedAt: old.syncMeta.exportedAt,
      deviceName: old.syncMeta.deviceName, validator: '"old"', contentDigest: "0".repeat(64), summary: old.syncMeta.counts,
    });
    let body: string | undefined;
    let etag = weak ? 'W/"legacy"' : undefined;
    const requests: string[] = [];
    const writes: Record<string, string>[] = [];
    withGlobals(sub, {
      window: { __TAURI_INTERNALS__: {} },
      __gradpathTestSqlite: { invoke: async (command: string, { req }: {
        req: { url: string; method: string; body?: string; headers: Record<string, string> };
      }) => {
        assert.equal(command, "webdav_request");
        const meta = req.url.endsWith(SYNC_META_NAME);
        requests.push(req.method + (meta ? " meta" : " main"));
        if (req.method === "MKCOL") return { ok: true, status: 201 };
        if (meta) {
          assert.equal(req.method, "GET");
          return { ok: true, status: 200, body: sidecar };
        }
        if (req.method === "PUT") {
          writes.push(req.headers);
          if (req.headers["If-Match"]) return { ok: false, status: 405 };
          body = req.body;
          return { ok: true, status: 201, etag: weak ? 'W/"legacy"' : undefined };
        }
        return body === undefined ? { ok: false, status: 404 } : { ok: true, status: 200, body, etag };
      } },
    });
    const first = await pushWorkspaceToSync(config, [], state, { force: weak });
    assert.ok(first.ok);
    assert.equal(writes[0]["If-None-Match"], "*");
    assert.equal(requests.slice(requests.indexOf("PUT main") + 1).length, 0);
    requests.length = 0;
    assert.equal((await inspectRemoteSync(config)).remote?.revision, first.revision);
    assert.deepEqual(requests, ["GET meta", "HEAD main", "GET main"]);
    const second = await pushWorkspaceToSync({ ...config, lastSyncedRev: first.revision! }, [], state);
    assert.ok(second.ok);
    assert.equal(writes[1]["If-Match"], undefined);
    assert.equal(writes[1]["If-None-Match"], undefined);
    assert.match(second.message, /并发写入可能被覆盖/);
    assert.equal((await pushWorkspaceToSync(config, [], state)).conflict, true);
    assert.equal(writes.length, 2);
    assert.equal((await pushWorkspaceToSync(config, [], state, { force: true, expectedRevision: "stale" })).conflict, true);
    const forcedLegacy = await pushWorkspaceToSync(config, [], state, { force: true, expectedRevision: second.revision });
    assert.ok(forcedLegacy.ok);
    assert.equal(writes[2]["If-Match"], undefined);
    // Some servers return a strong tag on GET but reject conditional replacement.
    etag = '"server-reports-a-tag"';
    const forcedTagged = await pushWorkspaceToSync(config, [], state, { force: true, expectedRevision: forcedLegacy.revision });
    assert.ok(forcedTagged.ok);
    assert.equal(writes[3]["If-Match"], undefined);
    assert.equal((await inspectRemoteSync(config)).remote?.revision, forcedTagged.revision);
  });
});

test("工作区按记录和题包内题目合并，保留本机密钥与逐日、逐科专注", () => {
  const day = "2026-12-07";
  const local = { ...createEmptyStudyState([]), version: 1 as const, universities: [], focusHistory: { [day]: 30, "2026-12-06": 40 } };
  const remote = { ...createEmptyStudyState([]), version: 1 as const, universities: [], focusHistory: { [day]: 50 } };
  local.aiConfig.apiKey = "synthetic-local-ai";
  remote.aiConfig.apiKey = "synthetic-remote-ai";
  local.searchConfig.apiKey = "synthetic-local-search";
  local.syncConfig.webdavPassword = "synthetic-local-webdav";
  local.focusStats = { todayDate: day, todayMinutes: 30, totalMinutes: 70, totalSessions: 4 };
  remote.focusStats = { todayDate: day, todayMinutes: 50, totalMinutes: 50, totalSessions: 1 };
  local.focusMinutesBySubject = { 数学: 30, 英语: 10 };
  remote.focusMinutesBySubject = { 数学: 50, 政治: 20 };
  const first = practiceBank([practiceQuestion("shared"), practiceQuestion("local")]);
  const second = { ...practiceBank([practiceQuestion("shared")]), id: "second-bank" };
  local.questionBanks = [first];
  remote.questionBanks = [{ ...first, updatedAt: day, questions: [practiceQuestion("remote")] }, second];
  const attempt: QuestionAttempt = { bankId: first.id, questionId: "shared", lastUserAnswer: "A", isCorrect: true, attemptCount: 1, wrongCount: 0, updatedAt: day };
  local.questionAttempts = {
    shared: attempt,
    local: { ...attempt, bankId: "", questionId: "" },
    missingBank: { ...attempt, bankId: "deleted-bank" },
    missingQuestion: { ...attempt, questionId: "deleted-question" },
  };
  remote.questionAttempts = {
    shared: { ...attempt, bankId: second.id, isCorrect: false },
    oldOrphan: { ...attempt, bankId: "", questionId: "" },
  };
  const localMistake = reviewMistake("same-mistake", { note: "本机处理", updatedAt: day });
  const remoteMistake = { ...localMistake, note: "云端复盘", lastReviewedAt: "2026-12-08" };
  local.mistakes = [localMistake, reviewMistake("local-mistake")];
  remote.mistakes = [remoteMistake, reviewMistake("remote-mistake")];
  const subject = {
    id: "archive", code: "M", name: "合成归档科目", category: "数学" as const,
    fullScore: 100, targetScore: 80, stage: "真题" as const, color: "", topics: [], mockExams: [],
  };
  local.archivedExamSubjects = [subject];
  remote.archivedExamSubjects = [{ ...subject, id: "remote-archive" }];
  const milestone = { id: "reminder", title: "本机提醒", date: day, category: "复习里程碑" as const, completed: false, note: "" };
  local.milestones = [milestone];
  remote.milestones = [{ ...milestone, title: "云端同号提醒" }, { ...milestone, id: "other", title: "云端新提醒" }];
  const merged = mergeWorkspaces(local, remote);
  assert.deepEqual(merged, mergeWorkspaces(local, remote));
  assert.deepEqual(getCredentials(merged), { ai: "synthetic-local-ai", search: "synthetic-local-search", webdav: "synthetic-local-webdav" });
  assert.deepEqual(merged.mistakes.map(({ id, note }) => [id, note]), [
    ["same-mistake", "云端复盘"], ["local-mistake", ""], ["remote-mistake", ""],
  ]);
  assert.deepEqual(merged.archivedExamSubjects?.map(({ id }) => id), ["archive", "remote-archive"]);
  assert.deepEqual(merged.milestones.map(({ title }) => title), ["本机提醒", "云端新提醒"]);
  assert.deepEqual(new Set(merged.questionBanks[0].questions.map(({ id }) => id)), new Set(["shared", "local", "remote"]));
  assert.ok(merged.questionAttempts[attemptKey(first.id, "shared")].isCorrect);
  assert.deepEqual(Object.keys(merged.questionAttempts).sort(), [
    attemptKey(first.id, "local"), attemptKey(first.id, "shared"), attemptKey(second.id, "shared"),
  ].sort());
  assert.equal(selectPracticeQuestions(second, merged.questionAttempts, "wrong_only").length, 1);
  assert.deepEqual(merged.focusHistory, { "2026-12-06": 40, [day]: 50 });
  assert.deepEqual(merged.focusMinutesBySubject, { 数学: 50, 英语: 10, 政治: 20 });
  assert.equal(merged.focusStats.totalMinutes, 90);
  assert.equal(merged.focusStats.totalSessions, 4);
});

test("空库加载在存储受限或配额不足时仍返回独立的内置高校", async (t) => {
  const key = "gradpath_v1_data";
  let attempts = 0;
  const storage = {
    getItem(name: string) {
      assert.equal(name, key);
      if (attempts === 0) throw new DOMException("拒绝读取", "SecurityError");
      return null;
    },
    setItem(name: string, raw: string) {
      assert.equal(name, key);
      assert.equal(JSON.parse(raw).length, SEED_UNIVERSITIES.length);
      attempts++;
      throw new DOMException("配额已满", "QuotaExceededError");
    },
  };
  withGlobals(t, { window: {}, localStorage: storage });
  const first = await loadUniversities();
  assert.deepEqual(first, SEED_UNIVERSITIES);
  first[0].name = "本次会话内编辑";
  assert.deepEqual(await loadUniversities(), SEED_UNIVERSITIES);
  assert.equal(attempts, 2);
});

test("独占操作同步拦截重复点击，并在失败或完成后允许重试", async () => {
  const gate = { current: false };
  let fail!: (reason: Error) => void;
  let calls = 0;
  const first = runExclusive(gate, () => {
    calls++;
    return new Promise((_resolve, reject) => { fail = reject; });
  });
  assert.equal(gate.current, true);
  assert.equal(await runExclusive(gate, async () => { calls++; }), undefined);
  assert.equal(calls, 1);
  fail(new Error("模拟请求失败"));
  await assert.rejects(first, /模拟请求失败/);
  assert.equal(gate.current, false);
  assert.equal(await runExclusive(gate, async () => { calls++; return "已完成"; }), "已完成");
  assert.equal(calls, 2);
  assert.equal(gate.current, false);
});

test("启动未能读出院校时，备份恢复写入失败会保留原始院校记录", async (t) => {
  const base = memoryStorage();
  const universityKey = "gradpath_v1_data";
  const studyKey = "gradpath_v1_study_state";
  const original = '{"尚未能解析的旧院校记录":true}';
  base.setItem(universityKey, original);
  const storage = {
    ...base,
    setItem(key: string, value: string) {
      if (key === studyKey) throw new Error("模拟配额不足");
      base.setItem(key, value);
    },
  };
  withGlobals(t, { window: {}, localStorage: storage, indexedDB: undefined });
  await assert.rejects(persistWorkspaceReplacement({
    ...createEmptyStudyState([]), version: 1, universities: SEED_UNIVERSITIES.slice(0, 1),
  }, {}), /模拟配额不足/);
  assert.equal(base.getItem(universityKey), original);
  assert.equal(base.getItem(studyKey), null);
});

test("桌面 AI、题库清单和下载选择代理，Web 保留 fetch，取消忽略晚到结果", async (t) => {
  const requests: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
  const url = "http://127.0.0.1:19024";
  let finish!: (result: object) => void;
  const late = new Promise((resolve) => { finish = resolve; });
  const fakeBank = { schema: "gradpath-bank-v1", pack: { id: "bank", title: "合成题库",
    questions: [{ id: "q", type: "short", stem: "测试题干", answer: "测试答案" }] } };
  const secrets = "synthetic-round4-cy";
  const globals = {
    window: { __TAURI_INTERNALS__: {} },
    fetch: async () => { throw new Error("unexpected desktop fetch"); },
    __gradpathTestSqlite: {
      invoke: async (command: string, { req }: { req: typeof requests[number] }) => {
        assert.equal(command, "http_proxy_request");
        requests.push(req);
        if (req.url.endsWith("/late")) return late;
        const payload = req.url.endsWith("chat/completions") ? { choices: [{ message: { content: `echo ${secrets}` } }] }
          : req.url.endsWith("manifest.json") ? { banks: [{ id: "bank", title: "题库", downloadUrl: "pack.json" }] }
          : fakeBank;
        return { status: 200, ok: true, body: JSON.stringify(payload) };
      },
    },
  };
  withGlobals(t, globals);
  const result = await testAiConnection({
    enabled: true, providerLabel: "合成", baseUrl: url, model: "synthetic", apiKey: secrets,
  });
  assert.equal(result.ok, true);
  assert.ok(!result.message.includes(secrets));
  assert.equal(requests[0].method, "POST");
  assert.equal(requests[0].headers.Authorization, `Bearer ${secrets}`);
  assert.equal(requests[0].headers["Content-Type"], "application/json");
  assert.equal(JSON.parse(requests[0].body!).model, "synthetic");
  const manifest = await fetchRemoteManifest(`${url}/manifest.json`);
  assert.equal((await downloadRemoteBankPack(manifest.banks[0], `${url}/manifest.json`)).questions.length, 1);
  assert.equal(requests[2].url, `${url}/pack.json`);
  const controller = new AbortController();
  const cancelled = requestHttpText(`${url}/late`, { signal: controller.signal });
  controller.abort();
  await assert.rejects(cancelled, /取消/);
  finish({ status: 200, ok: true, body: "expired" });

  Reflect.deleteProperty(globals.window, "__TAURI_INTERNALS__");
  globalThis.fetch = async (input) => {
    assert.equal(input, `${url}/manifest.json`);
    return new Response(JSON.stringify({ banks: [] }), { status: 200 });
  };
  assert.deepEqual((await fetchRemoteManifest(`${url}/manifest.json`)).banks, []);
});

test("更新镜像持久化并把镜像、官方源顺序传给桌面 Updater", async (t) => {
  const storage = memoryStorage();
  const endpoints: string[][] = [];
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {}, localStorage: storage },
    __gradpathTestSqlite: {
      invoke: async (command: string, args: { endpoints: string[] }) => {
        assert.equal(command, "check_app_update");
        endpoints.push(args.endpoints);
        return null;
      },
    },
  });
  assert.equal(getBuildAppVersion(), JSON.parse(readFileSync("package.json", "utf8")).version);
  setUpdateMirrorPrefix(" https://mirror.example/gradpath/ ");
  assert.equal(getUpdateMirrorPrefix(), "https://mirror.example/gradpath/");
  assert.throws(() => setUpdateMirrorPrefix("http://mirror.example/"));
  assert.equal((await checkAppUpdate()).status, "up-to-date");
  assert.deepEqual(endpoints, [buildUpdaterEndpoints(getUpdateMirrorPrefix())]);
  setUpdateMirrorPrefix("");
  assert.equal(getUpdateMirrorPrefix(), "");
  assert.deepEqual([...buildUpdaterEndpoints(getUpdateMirrorPrefix())], buildUpdaterEndpoints());
});

test("凭据库仅在确认迁移后使用独立记录，后续显式清空覆盖旧值", async () => {
  const legacy = { ai: "synthetic-old-ai", search: "synthetic-old-search", webdav: "synthetic-old-webdav" };
  let value: string | null = null;
  let fail = true;
  const store = createCredentialStore(async () => value, async (next) => {
    if (fail) throw new Error(legacy.ai);
    value = next;
  });
  await assert.rejects(store.migrate(legacy), (error: Error) => !error.message.includes(legacy.ai));
  assert.equal(value, null);
  fail = false;
  assert.deepEqual(await store.migrate(legacy), legacy);
  const clear = store.save({ ...legacy, ai: "" });
  const reload = store.migrate(legacy);
  await clear;
  assert.equal((await reload).ai, "");
  assert.equal(redactCredentialText("synthetic-old-ai", [legacy.ai]), "[已隐藏]");
});

test("生产备份 Schema 验证两种历史格式、拒绝坏输入，保留本机三项凭据", () => {
  const legacy = [{ id: "school-test", name: "合成院校", majors: [{ id: "major-test", name: "合成专业" }] }];
  const school = parseBackupImport(JSON.stringify(legacy));
  assert.equal(school?.kind, "universities");
  assert.equal(school?.kind === "universities" && school.universities[0].majors[0].universityId, "school-test");
  const remote = createSeedStudyState(SEED_UNIVERSITIES);
  remote.aiConfig.apiKey = "synthetic-foreign-ai";
  remote.searchConfig.apiKey = "synthetic-foreign-search";
  remote.syncConfig.webdavPassword = "synthetic-foreign-webdav";
  const parsed = parseBackupImport(JSON.stringify({ version: 1, universities: SEED_UNIVERSITIES, ...remote }));
  assert.equal(parsed?.kind, "workspace");
  if (parsed?.kind !== "workspace") throw new Error("valid workspace not recognized");
  assert.doesNotMatch(JSON.stringify(parsed.workspace), /synthetic-foreign-|apiKey|webdavPassword/);
  const local = createEmptyStudyState([]);
  local.aiConfig.apiKey = "synthetic-local-ai";
  local.searchConfig.apiKey = "synthetic-local-search";
  local.syncConfig.webdavPassword = "synthetic-local-webdav";
  assert.deepEqual(getCredentials(restoreLocalCredentials(parsed.workspace, local)), getCredentials(local));
  const envelope = buildSyncEnvelope(SEED_UNIVERSITIES, remote, "合成设备");
  assert.equal(parseSyncPayload(JSON.stringify(envelope))?.workspace.universities.length, SEED_UNIVERSITIES.length);
  const revisionFor = (apiKey: string) => parseSyncPayload(JSON.stringify({
    universities: legacy, aiConfig: { baseUrl: "https://api.example.test", apiKey },
  }))?.revision;
  assert.equal(revisionFor("synthetic-first"), revisionFor("synthetic-second"));
  assert.ok(revisionFor("synthetic-first"));
  const bad = [
    17, "foreign", { foo: [] }, [{ message: "foreign" }],
    [{ id: " ", name: "合成院校", majors: [] }],
    [{ id: "a", name: "合成院校", majors: [{ id: "b", name: "", stats: [] }] }],
    { version: 2, universities: [] }, { version: 1, universities: legacy, subjects: {} },
    { version: 1, universities: legacy, aiConfig: [] }, { version: 1, universities: legacy, tasks: [null] },
    { version: 1, universities: legacy, retestPrep: { checklist: {} } },
    { version: 1, universities: legacy, questionAttempts: [] }, { format: "foreign", universities: legacy },
  ];
  for (const item of bad) assert.equal(parseBackupImport(JSON.stringify(item)), null);
  assert.equal(parseBackupImport("{ invalid"), null);
});

test("WebDAV、目录及回滚按生产入口写入紧凑语法，快照配额失败保留旧快照", async (t) => {
  const rawPayloads: string[] = [];
  const storage = memoryStorage();
  const window = { __TAURI_INTERNALS__: {} };
  withGlobals(t, {
    window,
    localStorage: storage,
    indexedDB: undefined,
    __gradpathTestSqlite: {
      invoke: async (command: string, args: { content?: string; req?: { method: string; body?: string } }) => {
        if (command === "read_sync_folder") return { exists: false };
        if (command === "write_sync_folder") {
          rawPayloads.push(args.content!);
          return { ok: true };
        }
        assert.equal(command, "webdav_request");
        if (args.req?.method === "GET") return { ok: false, status: 404 };
        if (args.req?.method === "PUT") rawPayloads.push(args.req.body!);
        return { ok: true, status: 201 };
      },
    },
  });
  const state = createEmptyStudyState([]);
  state.aiConfig.apiKey = "synthetic-upload-ai";
  state.searchConfig.apiKey = "synthetic-upload-search";
  state.syncConfig.webdavPassword = "synthetic-upload-webdav";
  const sync = { ...state.syncConfig, webdavUrl: "http://127.0.0.1:19876", folderPath: "/synthetic" };
  for (const mode of ["folder", "webdav"] as const) {
    assert.equal((await pushWorkspaceToSync({ ...sync, mode }, [], state)).ok, true);
  }
  assert.equal(rawPayloads.length, 2);
  Reflect.deleteProperty(window, "__TAURI_INTERNALS__");
  const key = "gradpath_v1_sync_rollback";
  const fallback = "gradpath_rollback_fallback_v1";
  assert.equal(await saveRollbackSnapshot([], state, "首次回滚点"), true);
  const original = JSON.parse(storage.getItem(fallback)!).payload;
  for (const body of [...rawPayloads, original]) {
    assert.equal(JSON.stringify(JSON.parse(body)), body);
    assert.doesNotMatch(body, /synthetic-upload-|apiKey|webdavPassword/);
  }
  const dirtySnapshot = { savedAt: "2030-01-01", reason: "旧版", workspace: { ...state, version: 1, universities: [] } };
  storage.removeItem(fallback);
  storage.setItem(key, JSON.stringify(dirtySnapshot, null, 2));
  assert.equal((await loadRollbackSnapshot())?.reason, "旧版");
  assert.equal(storage.getItem(key), null);
  const scrubbed = storage.getItem(fallback)!;
  assert.doesNotMatch(scrubbed, /synthetic-upload-|apiKey|webdavPassword/);
  storage.setItem = () => { throw new Error("quota"); };
  assert.equal(await saveRollbackSnapshot([], state, "写入失败"), false);
  assert.equal(storage.getItem(fallback), scrubbed);
});

test("工作区替换失败可恢复上一份回滚快照，避免覆盖其他会话的新快照", async (t) => {
  const storage = memoryStorage();
  withGlobals(t, { localStorage: storage });
  const state = createEmptyStudyState([]);
  const revertFirst = await stageRollbackSnapshot([], state, "首次拉取");
  assert.equal((await loadRollbackSnapshot())?.reason, "首次拉取");
  await revertFirst();
  assert.equal(await loadRollbackSnapshot(), null);
  assert.ok(await saveRollbackSnapshot([], state, "旧回滚点"));
  const revertSecond = await stageRollbackSnapshot([], state, "第二次拉取");
  await revertSecond();
  assert.equal((await loadRollbackSnapshot())?.reason, "旧回滚点");
  const revertThird = await stageRollbackSnapshot([], state, "第三次拉取");
  assert.ok(await saveRollbackSnapshot([], state, "另一个会话"));
  await revertThird();
  assert.equal((await loadRollbackSnapshot())?.reason, "另一个会话");
});

test("回滚快照以新副本替换可读的坏 JSON 和 Schema，失败保留坏副本", async (t) => {
  const fallback = "gradpath_rollback_fallback_v1";
  const storage = memoryStorage();
  withGlobals(t, { window: {}, localStorage: storage, indexedDB: undefined });
  const state = createEmptyStudyState([]);
  const badSchema = JSON.stringify({ workspace: { universities: "broken" } });
  for (const [key, raw] of [
    [LEGACY_ROLLBACK_KEY, "{"],
    [LEGACY_ROLLBACK_KEY, badSchema],
    [fallback, "{"],
    [fallback, JSON.stringify({ generation: 1, payload: "{" })],
    [fallback, JSON.stringify({ generation: 1, payload: badSchema })],
  ]) {
    storage.removeItem(fallback);
    storage.removeItem(LEGACY_ROLLBACK_KEY);
    storage.setItem(key, raw);
    const revert = await stageRollbackSnapshot([], state, "新的有效回滚点");
    assert.equal((await loadRollbackSnapshot())?.reason, "新的有效回滚点");
    assert.equal(storage.getItem(LEGACY_ROLLBACK_KEY), null);
    await revert();
    assert.equal(await loadRollbackSnapshot(), null);
  }

  const current = JSON.stringify({ generation: 2, payload: "{" });
  storage.setItem(fallback, current);
  storage.setItem(LEGACY_ROLLBACK_KEY, badSchema);
  const readItem = storage.getItem;
  storage.getItem = (key) => {
    if (key === fallback) throw new Error("读取 I/O 失败");
    return readItem(key);
  };
  await assert.rejects(stageRollbackSnapshot([], state, "尝试替换"), /读取 I\/O 失败/);
  storage.getItem = readItem;
  storage.setItem = () => { throw new Error("写入 I/O 失败"); };
  await assert.rejects(stageRollbackSnapshot([], state, "尝试替换"), /写入 I\/O 失败/);
  await assert.rejects(stageRollbackSnapshot([], {
    ...state, questionBanks: [practiceBank([practiceQuestion("broken", { imageDataUrl: "data:image/png;base64,AA==" })])],
  }, "尝试替换"), /图片内容/);
  assert.equal(storage.getItem(fallback), current);
  assert.equal(storage.getItem(LEGACY_ROLLBACK_KEY), badSchema);
});

test("桌面坏快照可替换，读取和写入 I/O 错误均阻止暂存", async (t) => {
  const storage = memoryStorage();
  let raw = "{";
  let failure: "read" | "write" | undefined;
  let writes = 0;
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} }, localStorage: storage,
    __gradpathTestSqlite: { invoke: async (cmd: string, args?: { payload: string }) => {
      if (cmd === "read_rollback_snapshot") {
        if (failure === "read") throw new Error("桌面读取失败");
        return raw;
      }
      assert.equal(cmd, "write_rollback_snapshot");
      if (failure === "write") throw new Error("桌面写入失败");
      writes++;
      raw = args!.payload;
    } },
  });
  storage.setItem(LEGACY_ROLLBACK_KEY, "{");
  const state = createEmptyStudyState([]);
  for (const mode of ["read", "write"] as const) {
    failure = mode;
    await assert.rejects(stageRollbackSnapshot([], state, "暂存"), /已停止覆盖本机数据/);
    assert.equal(writes, 0);
    assert.equal(raw, "{");
    assert.equal(storage.getItem(LEGACY_ROLLBACK_KEY), "{");
  }
  failure = undefined;
  const revert = await stageRollbackSnapshot([], state, "暂存");
  assert.equal((await loadRollbackSnapshot())?.reason, "暂存");
  assert.equal(storage.getItem(LEGACY_ROLLBACK_KEY), null);
  await revert();
  assert.equal(raw, "null");
});

test("IndexedDB 中可读的坏快照可替换，事务读取失败时保持原记录", async (t) => {
  let raw = "{";
  let failRead = true;
  const db = {
    close() {},
    onversionchange: undefined as (() => void) | undefined,
    transaction(_store: string, mode: string) {
      if (failRead && mode === "readonly") throw new DOMException("IndexedDB 读取失败", "SecurityError");
      const tx = {
        oncomplete: undefined as (() => void) | undefined,
        objectStore: () => ({
          get: () => ({ result: raw }),
          put: (payload: string) => { raw = payload; return {}; },
        }),
      };
      queueMicrotask(() => tx.oncomplete?.());
      return tx;
    },
  };
  const storage = memoryStorage();
  withGlobals(t, {
    window: {}, localStorage: storage,
    indexedDB: { open: () => {
      const request = { result: db, onsuccess: undefined as (() => void) | undefined };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    } },
  });
  t.after(() => db.onversionchange?.());
  storage.setItem(LEGACY_ROLLBACK_KEY, "{");
  const state = createEmptyStudyState([]);
  await assert.rejects(stageRollbackSnapshot([], state, "浏览器暂存"), /IndexedDB 读取失败/);
  assert.equal(raw, "{");
  assert.equal(storage.getItem(LEGACY_ROLLBACK_KEY), "{");
  failRead = false;
  const revert = await stageRollbackSnapshot([], state, "浏览器暂存");
  assert.equal((await loadRollbackSnapshot())?.reason, "浏览器暂存");
  assert.equal(storage.getItem(LEGACY_ROLLBACK_KEY), null);
  await revert();
  assert.equal(await loadRollbackSnapshot(), null);
});

test("副驾仅统计今日未完成时间块，摘要保留近期错因并限制题干和总体长度", () => {
  const state = createSeedStudyState(SEED_UNIVERSITIES);
  const today = "2030-05-20";
  state.dailyBlocks = ["2030-05-19", today, "2030-05-21", today].map((date, index) => ({
    id: String(index), date, startTime: "08:00", endTime: "09:00", title: "时间块",
    subjectCategory: "数学", completed: index === 3, source: "manual", note: "",
  }));
  state.mistakes = Array.from({ length: 10 }, (_, index) => reviewMistake(String(index), {
    subjectCategory: "数学", chapter: "微积分", reasonTags: ["审题偏差"],
    question: "测试题干".repeat(60) + "题干尾部不应出现",
    updatedAt: `2030-05-${String(index + 10)}`,
    mastery: index === 9 ? "mastered" : "unmastered",
  }));
  state.mistakes[9].question = "已掌握题不应出现";
  const diagnostic = buildStudyDiagnosticContext(state, today);
  assert.match(diagnostic.summaryText, /剩余时间块=1个/);
  assert.match(diagnostic.weaknessSummary, /薄弱科目.*数学/);
  assert.match(diagnostic.weaknessSummary, /微积分.*审题偏差/);
  assert.doesNotMatch(diagnostic.weaknessSummary, /题干尾部|已掌握题/);
  assert.ok(diagnostic.weaknessSummary.length <= MAX_COPILOT_STUDY_CONTEXT);
});

test("官方开放题库仅补缺失，保留空数组与禁用状态，复试手选仍用常见四科", () => {
  const initial = normalizeStudyState({});
  assert.equal(initial.remoteBankSources[0].manifestUrl, OFFICIAL_BANK_MANIFEST_URL);
  assert.equal(createSeedStudyState(SEED_UNIVERSITIES).remoteBankSources[0].manifestUrl, OFFICIAL_BANK_MANIFEST_URL);
  assert.deepEqual(normalizeStudyState({ remoteBankSources: [] }).remoteBankSources, []);
  const disabled = initial.remoteBankSources.map((source) => ({ ...source, enabled: false }));
  assert.deepEqual(normalizeStudyState({ remoteBankSources: disabled }).remoteBankSources, disabled);
  for (const key of ["01", "02", "03", "05", "07", "09", "11", "12", "13", "14", "08-care", "0351"]) {
    assert.equal(resolveRetestContext([], "", key).scheme.length, 4, key);
  }
});

function ledgerSubjects(): SubjectItem[] {
  return createSeedStudyState(SEED_UNIVERSITIES).subjects.map((subject) => ({ ...subject, mockExams: [] }));
}

test("真题旧记录的跨类别关联不串科，也不能与另一类别的模考合并", () => {
  const [politics, english, math, major] = ledgerSubjects();
  const otherMath = { ...math, id: "math-2", name: "数学（一）", code: "301" };
  const subjects = [politics, english, math, major, otherMath];
  major.mockExams = [examMock({ id: "major-exam", title: "通用真题" })];
  assert.equal(findSubjectInCategory(subjects, "数学", major.id), undefined);
  const records = aggregateExamScores(subjects, [
    examPaper({ id: "matched-by-code", subjectCategory: "数学", subjectId: major.id, paperName: "302 真题" }),
    examPaper({ id: "ambiguous", subjectCategory: "数学", subjectId: major.id, sourceMockExamId: "major-exam", paperName: "通用真题" }),
  ]);
  assert.equal(records.length, 3);
  assert.equal(records.find((record) => record.pastPaper?.id === "matched-by-code")?.subjectId, math.id);
  assert.equal(records.find((record) => record.pastPaper?.id === "ambiguous")?.subjectId, null);
  assert.equal(records.find((record) => record.localMock?.id === "major-exam")?.pastPaper, undefined);
});

test("同一科同日按录入时间跨来源排序，后录的真题成为最新成绩", () => {
  const subjects = ledgerSubjects();
  const major = subjects[3];
  major.mockExams = [examMock({ score: 110, recordedAt: "2026-10-03T05:00:00.000Z" })];
  const records = aggregateExamScores(subjects, [
    examPaper({ id: "last-entry", score: 130, recordedAt: "2026-10-03T10:00:00.000Z" }),
    examPaper({ id: "earlier-entry", score: 105, recordedAt: "2026-10-03T04:00:00.000Z" }),
    examPaper({ id: "legacy", score: 120 }),
  ]);
  assert.deepEqual(records.map((record) => record.score), [130, 110, 105, 120]);
  assert.equal(latestRetestExamScores(records)?.major, 130);
  assert.equal(buildExamScoreTrend(subjects, records)[0].actualTotal, 130);
});

test("趋势将 45/50 折算为 135/150，过滤无效新记录并保留旧实考", () => {
  const [politics, , math] = ledgerSubjects();
  math.mockExams = [
    examMock({ id: "raw", date: "2026-10-01", score: 45, fullScore: 50 }),
    examMock({ id: "zero-full", date: "2026-10-03", score: 80, fullScore: 0 }),
    examMock({ id: "negative-full", date: "2026-10-03", score: 80, fullScore: -50 }),
    examMock({ id: "non-finite", date: "2026-10-03", score: Infinity }),
  ];
  politics.mockExams = [examMock({ date: "2026-10-03", score: 73.5, fullScore: 100 })];
  const subjects = [politics, math];
  const trend = buildExamScoreTrend(subjects, aggregateExamScores(subjects, []));
  assert.deepEqual(trend.map((point) => [point.actualTotal, point.coveredSubjects]), [[135, 1], [208.5, 2]]);
  assert.equal(trend[0].projectedTotal, 135 + Math.round(politics.targetScore * 0.9));
  assert.deepEqual(trend[1].estimates, []);
  assert.equal(buildExamScoreTrend([{ ...math, fullScore: 0 }], aggregateExamScores(subjects, []))[0].actualTotal, 45);
});

function examMock(overrides: Partial<MockExamRecord> = {}): MockExamRecord {
  return { id: "mock", title: "408 练习卷", date: "2026-10-03", score: 110, fullScore: 150, durationMin: 120, note: "", ...overrides };
}

function examPaper(overrides: Partial<PastPaperRecord> = {}): PastPaperRecord {
  return {
    id: "paper", subjectCategory: "专业课", paperName: "408 练习卷", year: 2026, round: "一刷",
    date: "2026-10-03", score: 110, fullScore: 150, durationMin: 120, mistakeCount: 5, note: "", ...overrides,
  };
}

test("成绩台账双向聚合旧记录、按科目代码辨识并按日期排序", () => {
  const [politics, english, math, major] = ledgerSubjects();
  major.mockExams = [examMock({ id: "old", date: "2026-09-01" }), examMock()];
  const secondMajor = { ...major, id: "major2", code: "801", name: "业务课二", mockExams: [] };
  const sourcePapers = [
    examPaper({ paperName: "模考 · 408 练习卷" }),
    examPaper({ id: "unresolved", paperName: "综合卷", date: "2026-10-04" }),
    examPaper({ id: "new", paperName: "模考 · 801 模拟卷", date: "2026-10-05", sourceBankId: "bank" }),
    examPaper({ id: "manual-link", subjectId: secondMajor.id, paperName: "综合卷", date: "2026-09-21" }),
  ];
  const records = aggregateExamScores([politics, english, math, major, secondMajor], sourcePapers);
  assert.deepEqual(records.map((entry) => entry.id), ["paper:new", "paper:unresolved", `mock:${major.id}:mock`, "paper:manual-link", `mock:${major.id}:old`]);
  assert.equal(records[0].source, "bank_exam");
  assert.equal(records[0].subjectId, secondMajor.id);
  assert.equal(records[1].subjectId, null);
  assert.equal(records[2].localMock?.id, "mock");
  assert.equal(records[2].pastPaper?.id, "paper");
  assert.equal(records[3].subjectId, secondMajor.id);
  assert.equal(sourcePapers.length, 4);
  assert.deepEqual(major.mockExams.map((item) => item.id), ["old", "mock"]);
});

test("成绩台账优先使用场次链接，保留同天同分的独立场次与歧义历史记录", () => {
  const subjects = ledgerSubjects();
  const major = subjects[3];
  major.mockExams = [
    examMock({ id: "linked", title: "编辑后的标题", sourceSessionId: "session1" }),
    examMock({ id: "possible" }),
  ];
  const papers = [
    examPaper({ id: "original", sourceBankId: "bank", sourceSessionId: "session1" }),
    examPaper({ id: "second-session", sourceBankId: "bank", sourceSessionId: "session2" }),
    examPaper({ id: "round1" }),
    examPaper({ id: "round2", round: "二刷" }),
  ];
  const records = aggregateExamScores(subjects, papers);
  assert.equal(records.length, 5);
  assert.equal(records.find((record) => record.localMock?.id === "linked")?.pastPaper?.id, "original");
  assert.ok(records.some((record) => record.pastPaper?.id === "second-session"));
  assert.ok(records.some((record) => record.pastPaper?.id === "round2"));
  assert.equal(records.find((record) => record.localMock?.id === "possible")?.pastPaper, undefined);
});

test("复试带入按各科最新真题或模考实绩折算到已有四科", () => {
  const subjects = ledgerSubjects();
  subjects[0].mockExams = [examMock({ score: 0, fullScore: 100 })];
  subjects[1].mockExams = [examMock({ date: "2026-11-01", score: 44, fullScore: 50 })];
  subjects[3].mockExams = [examMock({ score: 90 })];
  const papers = [
    examPaper({ id: "old-english", subjectCategory: "英语", score: 22, fullScore: 50 }),
    examPaper({ id: "math", subjectCategory: "数学", score: 40, fullScore: 50 }),
    examPaper({ id: "new-major", date: "2026-10-07" }),
  ];
  assert.deepEqual(latestRetestExamScores(aggregateExamScores(subjects, papers)), {
    politics: 0, english: 88, math: 120, major: 110, count: 4,
  });
  assert.equal(latestRetestExamScores([]), null);
});

test("成绩趋势按日期累计一科、两科、全科实考，按目标分九成补齐缺考科目", () => {
  const subjects = ledgerSubjects().map((subject) => ({ ...subject, targetScore: 80 }));
  subjects[0].mockExams = [examMock({ date: "2026-10-01", score: 70, fullScore: 100 })];
  const papers = [
    examPaper({ id: "english", subjectCategory: "英语", date: "2026-10-02", score: 80, fullScore: 100 }),
    examPaper({ id: "math", subjectCategory: "数学", date: "2026-10-03", score: 120 }),
    examPaper({ id: "major", date: "2026-10-03", score: 125 }),
    examPaper({ id: "next", subjectCategory: "数学", date: "2026-10-05", score: 126 }),
  ];
  const trend = buildExamScoreTrend(subjects, aggregateExamScores(subjects, papers));
  assert.deepEqual(trend.map((point) => [point.date, point.coveredSubjects, point.actualTotal, point.projectedTotal]), [
    ["2026-10-01", 1, 70, 286], ["2026-10-02", 2, 150, 294],
    ["2026-10-03", 4, 395, 395], ["2026-10-05", 4, 401, 401],
  ]);
  assert.deepEqual(trend[1].estimates.map((item) => [item.subjectId, item.score]), [[subjects[2].id, 72], [subjects[3].id, 72]]);
  assert.deepEqual(trend[2].estimates, []);
});

function practiceQuestion(id: string, overrides: Partial<BankQuestion> = {}): BankQuestion {
  return {
    id, type: "single", subjectCategory: "数学", chapter: "第一章", stem: `题干 ${id}`,
    options: ["A. 甲", "B. 乙"], answer: "A", analysis: "解析", difficulty: "medium", tags: [], ...overrides,
  };
}

function practiceBank(questions: BankQuestion[]): QuestionBankPack {
  return {
    id: "practice", title: "题包", subjectCategory: "数学", description: "", origin: "imported",
    author: "", version: "1", tags: [], createdAt: "2026-10-01", updatedAt: "2026-10-01", questions,
  };
}

test("wrong_only 只选同一题库已作答且上次答错的题，并支持空库和筛空", () => {
  const questions = ["wrong", "correct", "new", "zero", "other-bank"].map((id) => practiceQuestion(id));
  const bank = practiceBank(questions);
  const attempt = (questionId: string, values: Partial<QuestionAttempt> = {}): QuestionAttempt => ({
    questionId, bankId: bank.id, lastUserAnswer: "B", isCorrect: false, attemptCount: 1,
    wrongCount: 1, updatedAt: "2026-10-01", ...values,
  });
  const attempts = {
    wrong: attempt("wrong"),
    correct: attempt("correct", { isCorrect: true }),
    zero: attempt("zero", { attemptCount: 0 }),
    "other-bank": attempt("other-bank", { bankId: "other" }),
  };
  assert.deepEqual(selectPracticeQuestions(bank, attempts, "wrong_only").map((q) => q.id), ["wrong"]);
  assert.deepEqual(selectPracticeQuestions(bank, {}, "wrong_only"), []);
  assert.deepEqual(selectPracticeQuestions(bank, attempts, "unseen").map((q) => q.id), ["new", "zero", "other-bank"]);
  for (const mode of ["sequential", "random", "unseen", "wrong_only", "mock_exam"] as const) {
    assert.deepEqual(selectPracticeQuestions(practiceBank([]), attempts, mode), []);
  }
});

test("交卷核对不把空答算成已做，简答题自评为未掌握也算已做", () => {
  const draft = { answers: { blank: "  ", first: "A" }, shortMastered: { short: false } };
  assert.equal(hasPracticeAnswer(draft, "blank"), false);
  assert.equal(hasPracticeAnswer(draft, "missing"), false);
  assert.equal(hasPracticeAnswer(draft, "short"), true);
  assert.equal(hasPracticeAnswer(draft, "first"), true);
});

test("交卷后仅等待已作答且尚未自评的简答题", () => {
  const short = practiceQuestion("short", { type: "short" });
  const draft = { answers: { short: "思路" }, shortMastered: {} };
  assert.equal(needsShortReview(draft, short), true);
  assert.equal(needsShortReview(draft, practiceQuestion("short")), false);
  assert.equal(needsShortReview({ ...draft, answers: { short: " " } }, short), false);
  for (const result of [true, false]) {
    assert.equal(needsShortReview({ ...draft, shortMastered: { short: result } }, short), false);
  }
});

test("新题练习恢复原题序、标记和草稿进度", () => {
  const bank = practiceBank(["a", "b", "c"].map((id) => practiceQuestion(id)));
  const draft: PracticeDraft = {
    id: "session", bankId: bank.id, mode: "unseen", startedAt: 100,
    examEndAt: null, timeLimitSec: null, instantFeedback: true,
    questionIds: ["b", "c"], currentIndex: 1, answers: { b: "B" }, checkedIds: { b: true },
    flaggedIds: { c: true }, shortMastered: {}, notes: {},
  };
  const restored = readPracticeDraft(serializePracticeDraft(draft), [bank]);
  assert.deepEqual(restored?.draft, draft);
  assert.deepEqual(restored?.questions.map((q) => q.id), ["b", "c"]);
});

test("模考草稿往返、按绝对时间到期，并在题目被删时恢复有效题序和进度", () => {
  const bank = practiceBank(["first", "second", "third"].map((id) => practiceQuestion(id)));
  const draft: PracticeDraft = {
    id: "session", bankId: bank.id, mode: "mock_exam", startedAt: 1_000_000,
    examEndAt: 1_300_000, timeLimitSec: 300, instantFeedback: false,
    questionIds: ["first", "second", "third"], currentIndex: 1,
    answers: { first: "B", second: "A", third: "A" }, checkedIds: { first: true },
    flaggedIds: { second: true, third: true }, shortMastered: { second: true }, notes: { third: "思路" },
  };
  const raw = serializePracticeDraft(draft);
  assert.deepEqual(readPracticeDraft(raw, [bank])?.draft, draft);
  assert.deepEqual(getPracticeClock(draft, 1_299_500), { elapsedSec: 299, remainingSec: 1, expired: false });
  assert.deepEqual(getPracticeClock(draft, 1_400_000), { elapsedSec: 300, remainingSec: 0, expired: true });
  const review = { ...draft, finishedAt: draft.startedAt + 42_000 };
  assert.deepEqual(readPracticeDraft(serializePracticeDraft(review), [bank])?.draft, review);
  assert.equal(readPracticeDraft(serializePracticeDraft({ ...review, finishedAt: 1_300_001 }), [bank]), null);
  const trimmed = readPracticeDraft(raw, [practiceBank([bank.questions[0], bank.questions[2]])]);
  assert.deepEqual(trimmed?.draft.questionIds, ["first", "third"]);
  assert.equal(trimmed?.draft.currentIndex, 1);
  assert.deepEqual(trimmed?.draft.answers, { first: "B", third: "A" });
  assert.deepEqual(trimmed?.draft.flaggedIds, { third: true });
  assert.deepEqual(trimmed?.draft.shortMastered, {});
  assert.deepEqual(trimmed?.draft.notes, { third: "思路" });
  assert.equal(readPracticeDraft(raw, [practiceBank([])]), null);
  assert.equal(readPracticeDraft(raw, []), null);
  assert.equal(readPracticeDraft("{", [bank]), null);
  assert.equal(readPracticeDraft(serializePracticeDraft({ ...draft, examEndAt: 1 }), [bank]), null);
  const storage = new Map([[PRACTICE_DRAFT_KEY, raw]]);
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    removeItem: (key: string) => storage.delete(key),
  } as Storage;
  clearPracticeDraftForBank(localStorage, "different-pack");
  assert.equal(storage.get(PRACTICE_DRAFT_KEY), raw);
  clearPracticeDraftForBank(localStorage, bank.id);
  assert.equal(storage.has(PRACTICE_DRAFT_KEY), false);
});

test("到期后只保存翻页索引，恢复时原作答、标记、自评、核对和笔记不变", () => {
  const bank = practiceBank([practiceQuestion("first"), practiceQuestion("next")]);
  const draft: PracticeDraft = {
    id: "expired", bankId: bank.id, mode: "mock_exam", startedAt: 1000, examEndAt: 301000,
    timeLimitSec: 300, instantFeedback: false, questionIds: ["first", "next"], currentIndex: 0,
    answers: { first: "A" }, checkedIds: {}, flaggedIds: {}, shortMastered: {}, notes: { first: "原笔记" },
  };
  const edited = {
    ...draft, answers: { first: "B" }, checkedIds: { first: true }, flaggedIds: { first: true },
    shortMastered: { first: true }, notes: { first: "修改的笔记" },
  };
  assert.equal(applyPracticeEdit(draft, edited, 300999), edited);
  assert.equal(applyPracticeEdit(draft, edited, 301000), draft);
  assert.equal(applyPracticeEdit(draft, { ...edited, currentIndex: 2 }, 301000), draft);
  const paged = applyPracticeEdit(draft, { ...edited, currentIndex: 1 }, 301000);
  const restored = readPracticeDraft(serializePracticeDraft(paged), [bank])?.draft;
  assert.deepEqual(restored, { ...draft, currentIndex: 1 });
  assert.ok(restored && getPracticeClock(restored, 301000).expired);
});

test("题库 JSON 正式导入入口兼容判断别名与大小写，并规范单选和多选答案", () => {
  const question = practiceQuestion("imported");
  const entries = [
    { type: " 判断题 ", answer: "正确" },
    { type: " TRUE_FALSE ", answer: " FaLsE " },
    { type: " Judgment ", answer: " b " },
    { type: " SINGLE ", answer: "a. B选项只是正文" },
    { type: " MULTIPLE ", answer: "c、a/b" },
    { type: " SHORT ", answer: "lowercase text" },
  ];
  const { packs, error } = parseImportedBankJson(JSON.stringify({ questions: entries.map((entry) => ({ ...question, ...entry })) }));
  assert.equal(error, undefined);
  const imported = packs[0].questions;
  assert.deepEqual(imported.map(({ type, answer }) => [type, answer]), [
    ["single", "A"], ["single", "B"], ["single", "B"], ["single", "A"], ["multiple", "ABC"], ["short", "lowercase text"],
  ]);
  for (const judgment of imported.slice(0, 3)) assert.deepEqual(judgment.options, ["A. 正确", "B. 错误"]);
});

test("题目编辑严格提取选项字母，多选转单选只保留第一个勾选", () => {
  assert.equal(extractChoiceLetters("A. B选项不能误选"), "A");
  assert.equal(extractChoiceLetters(" A. B option text "), "A");
  assert.equal(extractChoiceLetters("答案： ｃ、a / B"), "ABC");
  assert.equal(extractChoiceLetters("bca"), "ABC");
  assert.equal(extractChoiceLetters("B option text"), "");
  const options = [{ correct: false }, { correct: true }, { correct: true }];
  assert.deepEqual(keepFirstChoice(options).map((choice) => choice.correct), [false, true, false]);
  assert.deepEqual(options.map((choice) => choice.correct), [false, true, true]);
});

function reviewMistake(id: string, overrides: Partial<MistakeItem> = {}): MistakeItem {
  return {
    id, subjectCategory: "数学", chapter: "题章", source: "", question: "手工错题",
    analysis: "手工解析", note: "", reasonTags: ["概念不清"], mastery: "unmastered",
    reviewStage: 0, reviewCount: 0, nextReviewDate: "2026-10-02",
    createdAt: "2026-10-01", updatedAt: "2026-10-01", ...overrides,
  };
}

test("重练派生题按源错题 ID 判重，重练包自己的题号和来源不同也不会重复收录", () => {
  const mistake = reviewMistake("original", { sourceQuestionId: "prior-question", sourceBankId: "prior-bank" });
  const question = practiceQuestion("review-question", { sourceMistakeId: mistake.id });
  const bank = practiceBank([question]);
  assert.equal(matchesBankMistake(mistake, question, bank), true);
  assert.equal(matchesBankMistake(reviewMistake("other"), question, bank), false);
  const manual = reviewMistake(mistake.id, { question: "手工修订后的错题" });
  const [rebuilt] = buildMistakeReviewQuestions([manual], [bank]);
  assert.equal(rebuilt.stem, manual.question);
  assert.equal(rebuilt.type, "short");
});

test("错题重练按原题、快照和历史链恢复单选、多选、判断，手工题可回退为简答", () => {
  const single = practiceQuestion("single");
  const multiple = practiceQuestion("multi", { type: "multiple", answer: "AB" });
  const parsed = parseImportedBankJson(JSON.stringify({ questions: [{
    ...practiceQuestion("judge"), type: "true_false", answer: "false",
  }] }));
  assert.equal(parsed.error, undefined);
  const [judgment] = parsed.packs[0].questions;
  assert.deepEqual([judgment.type, judgment.options, judgment.answer], ["single", ["A. 正确", "B. 错误"], "B"]);
  const bank = practiceBank([single]);
  const rebuilt = buildMistakeReviewQuestions([
    reviewMistake("m-single", {
      sourceBankId: bank.id, sourceQuestionId: single.id,
      sourceQuestionSnapshot: { ...single, answer: "B" },
    }),
    reviewMistake("m-multi", { sourceBankId: "removed", sourceQuestionId: multiple.id, sourceQuestionSnapshot: multiple }),
    reviewMistake("m-judge", {
      question: formatBankMistakeQuestion(judgment), source: "题包（刷题练习）",
      analysis: "【标准答案】B\n解析",
    }),
    reviewMistake("m-manual"),
  ], [bank]);
  assert.deepEqual(rebuilt.map((q) => [q.type, q.options, q.answer]), [
    ["single", single.options, "A"], ["multiple", multiple.options, "AB"],
    ["single", judgment.options, "B"], ["short", undefined, "见下方错因与解析复盘"],
  ]);
  assert.equal(rebuilt[0].analysis, single.analysis);
  assert.equal(rebuilt[3].stem, "手工错题");
  const [legacyOriginal] = buildMistakeReviewQuestions([reviewMistake("legacy", {
    source: "题包（刷题练习）", question: formatBankMistakeQuestion(single),
  })], [bank]);
  assert.equal(legacyOriginal.type, "single");
});

test("同筛选范围更新错题重练包并保留题包和同题 ID，同名外包保持独立", () => {
  const filters = { subject: "数学", reason: "全部", mastery: "全部", onlyDue: true, search: " 概率 AB " } as const;
  const scope = mistakeReviewScope(filters);
  const unrelated = { ...practiceBank([]), title: "同名错题卷" };
  const first = upsertMistakeReviewBank([unrelated], {
    id: "review1", scope, title: unrelated.title, subjectCategory: "数学", updatedAt: "2026-10-02",
    questions: buildMistakeReviewQuestions([reviewMistake("stable"), reviewMistake("remove")], []),
  });
  assert.equal(first.updated, false);
  const refreshed = upsertMistakeReviewBank(first.banks, {
    id: "review2", scope: mistakeReviewScope({ ...filters, search: "概率 ab" }), title: unrelated.title,
    subjectCategory: "数学", updatedAt: "2026-10-03",
    questions: buildMistakeReviewQuestions([reviewMistake("stable"), reviewMistake("added")], []),
  });
  assert.equal(refreshed.updated, true);
  assert.equal(refreshed.banks.length, 2);
  const [updated, unchanged] = refreshed.banks;
  assert.equal(updated.id, first.banks[0].id);
  assert.equal(updated.questions[0].id, first.banks[0].questions[0].id);
  assert.notEqual(updated.questions[1].id, first.banks[0].questions[1].id);
  assert.equal(updated.createdAt, "2026-10-02");
  assert.equal(updated.updatedAt, "2026-10-03");
  assert.equal(unchanged, unrelated);
  const olderExport = upsertMistakeReviewBank(refreshed.banks, {
    id: "slower-export", scope, title: unrelated.title, subjectCategory: "数学",
    updatedAt: "2026-10-02", questions: first.banks[0].questions,
  });
  assert.equal(olderExport.superseded, true);
  assert.equal(olderExport.banks, refreshed.banks);
  const separate = upsertMistakeReviewBank(refreshed.banks, {
    id: "review3", scope: mistakeReviewScope({ ...filters, onlyDue: false }), title: unrelated.title,
    subjectCategory: "数学", updatedAt: "2026-10-03", questions: updated.questions,
  });
  assert.equal(separate.updated, false);
  assert.equal(separate.banks.length, 3);
});

test("成绩链接、题型快照和重练范围随旧式 JSON 工作区及云同步封套恢复", () => {
  const subjects = ledgerSubjects();
  subjects[3].mockExams = [examMock({ sourcePastPaperId: "paper" })];
  const question = practiceQuestion("snapshot", { type: "multiple", answer: "AB" });
  const mistakes = [reviewMistake("stored", {
    sourceBankId: "removed", sourceQuestionId: question.id, sourceQuestionSnapshot: question,
  })];
  const pastPapers = [examPaper({ subjectId: subjects[3].id, sourceBankId: "bank", sourceSessionId: "session" })];
  const review = upsertMistakeReviewBank([], {
    id: "review", scope: "scope", title: "重练卷", subjectCategory: "数学",
    updatedAt: "2026-10-02", questions: buildMistakeReviewQuestions(mistakes, []),
  });
  const state = { ...createEmptyStudyState(), subjects, pastPapers, mistakes, questionBanks: review.banks };
  const legacy = JSON.stringify({ universities: [], ...state });
  const envelope = JSON.stringify(buildSyncEnvelope([], state, "本地测试"));
  for (const payload of [legacy, envelope]) {
    const parsed = parseSyncPayload(payload);
    assert.ok(parsed.workspace);
    const restored = normalizeStudyState(parsed.workspace);
    assert.equal(aggregateExamScores(restored.subjects, restored.pastPapers).length, 1);
    assert.equal(restored.pastPapers[0].sourceSessionId, "session");
    assert.equal(restored.questionBanks[0].mistakeReviewScope, "scope");
    assert.equal(restored.questionBanks[0].questions[0].sourceMistakeId, "stored");
    assert.equal(buildMistakeReviewQuestions(restored.mistakes, [])[0].answer, "AB");
  }
});

test("旧备份只为缺失的题库提供内置种子，并保留空数组", () => {
  const legacy = parseBackupImport(JSON.stringify({ version: 1, universities: [] }));
  assert.equal(legacy?.kind, "workspace");
  if (legacy?.kind !== "workspace") throw new Error("旧备份解析失败");
  assert.ok(legacy.workspace.questionBanks.length > 0);
  assert.deepEqual(normalizeStudyState(JSON.parse('{"questionBanks":null}')).questionBanks, []);
  for (const questionBanks of [[], undefined]) {
    const payload = parseSyncPayload(JSON.stringify({ universities: [], questionBanks }));
    assert.ok(payload);
    const study = normalizeStudyState(payload.workspace);
    if (questionBanks) assert.deepEqual(study.questionBanks, []);
    else assert.ok(study.questionBanks.length > 0);
  }
});

test("初试倒计时按本地日历跨午夜、闰日、年界及夏令时间", () => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.equal(calcDaysUntilExam("2024-02-29", new Date(2024, 1, 28, 0, 1)), 1);
    assert.equal(calcDaysUntilExam("2024-02-29", new Date(2024, 1, 28, 23, 59)), 1);
    assert.equal(calcDaysUntilExam("2024-02-29", new Date(2024, 1, 29, 0, 1)), 0);
    assert.equal(calcDaysUntilExam("2024-02-29", new Date(2024, 2, 1, 23, 59)), -1);
    assert.equal(calcDaysUntilExam("2025-01-01", new Date(2024, 11, 31, 23)), 1);
    assert.equal(calcDaysUntilExam("2024-03-11", new Date(2024, 2, 10, 0)), 1);
    assert.equal(calcDaysUntilExam("2024-11-04", new Date(2024, 10, 3, 0)), 1);
    for (const bad of ["", "2023-02-29", "2024-04-31", "2024-2-01", "2024-00-01", "0000-01-01", "2024-01-01T00:00:00"]) {
      assert.equal(calcDaysUntilExam(bad, new Date(2024, 0, 1)), null, bad);
    }
    assert.equal(calcDaysUntilExam("2024-02-29", new Date(NaN)), null);
  } finally {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  }
});

test("两处图片压缩保留默认尺寸和 JPEG 质量，拒绝非法参数并报告读取或编码失败", async (t) => {
  const result = "data:image/jpeg;base64,encoded";
  let encoded = result;
  let imageWidth = 1800;
  let imageHeight = 606;
  let imageFails = false;
  let readerFails = false;
  let contextAvailable = true;
  let reads = 0;
  const frames: number[][] = [];
  const fills: string[] = [];
  withGlobals(t, {
    FileReader: class {
      result = "data:image/png;base64,source";
      onload?: () => void;
      onerror?: () => void;
      readAsDataURL() {
        reads++;
        if (readerFails) this.onerror?.();
        else this.onload?.();
      }
    },
    Image: class {
      naturalWidth = imageWidth;
      naturalHeight = imageHeight;
      onload?: () => void;
      onerror?: () => void;
      set src(_source: string) {
        if (imageFails) this.onerror?.();
        else this.onload?.();
      }
    },
    document: {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext() {
          return contextAvailable ? {
            fillStyle: "",
            fillRect() { fills.push(this.fillStyle); },
            drawImage() {},
          } : null;
        },
        toDataURL(type: string, quality: number) {
          assert.equal(type, "image/jpeg");
          frames.push([this.width, this.height, quality]);
          return encoded;
        },
      }),
    },
  });
  const blob = new Blob(["image"]);
  for (const width of [0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(compressMaterialImage(blob, width), /宽度上限/);
  }
  for (const quality of [-0.01, 1.01, Infinity, NaN]) {
    await assert.rejects(compressImageToDataUrl(blob, { maxWidth: 900, quality }), /图片质量/);
  }
  assert.equal(reads, 0);
  assert.equal(await compressMaterialImage(blob), result);
  assert.equal(await compressImageToDataUrl(blob, { maxWidth: 900, quality: 0.82 }), result);
  imageWidth = 4;
  imageHeight = 2;
  assert.equal(await compressImageToDataUrl(blob, { maxWidth: 900, quality: 0 }), result);
  assert.equal(await compressImageToDataUrl(blob, { maxWidth: 1, quality: 1 }), result);
  assert.deepEqual(frames, [[1080, 364, 0.84], [900, 303, 0.82], [4, 2, 0], [1, 1, 1]]);
  assert.deepEqual(fills, Array(4).fill("#ffffff"));

  imageFails = true;
  await assert.rejects(compressMaterialImage(blob), /图片加载失败/);
  await assert.rejects(compressImageToDataUrl(blob, { maxWidth: 900, quality: 0.82, decodeError: "图片读取失败" }), /图片读取失败/);
  imageFails = false;
  readerFails = true;
  await assert.rejects(compressMaterialImage(blob), /文件读取失败/);
  readerFails = false;
  contextAvailable = false;
  await assert.rejects(compressMaterialImage(blob), /Canvas 初始化失败/);
  contextAvailable = true;
  encoded = "data:,";
  await assert.rejects(compressMaterialImage(blob), /图片压缩失败/);
});

test("未挂载副驾时，工作区替换持久化成功才清除旧聊天和刷题草稿", async () => {
  const storage = memoryStorage();
  storage.setItem(CHAT_STORAGE_KEY, '[{"role":"user","content":"旧工作区对话"}]');
  storage.setItem(PRACTICE_DRAFT_KEY, "旧工作区练习");
  storage.setItem("unrelated", "保留");
  await assert.rejects(loadWorkspaceAndClearDrafts(async () => {
    throw new Error("保存失败");
  }, () => storage), /保存失败/);
  assert.ok(storage.getItem(CHAT_STORAGE_KEY));
  assert.ok(storage.getItem(PRACTICE_DRAFT_KEY));

  const workspace = { ...createEmptyStudyState([]), version: 1, universities: [] };
  const result = await loadWorkspaceAndClearDrafts(async () => {
    assert.ok(storage.getItem(CHAT_STORAGE_KEY));
    return workspace;
  }, () => storage);
  assert.equal(result.workspace, workspace);
  assert.equal(result.clearError, undefined);
  assert.equal(storage.getItem(CHAT_STORAGE_KEY), null);
  assert.equal(storage.getItem(PRACTICE_DRAFT_KEY), null);
  assert.equal(storage.getItem("unrelated"), "保留");
});

test("替换工作区时学习数据保存失败会还原旧院校且后续刷新不会重试失败的替换", async (t) => {
  const base = memoryStorage();
  const studyKey = "gradpath_v1_study_state";
  const universityKey = "gradpath_v1_data";
  const study = createEmptyStudyState([]);
  const universities = SEED_UNIVERSITIES.slice(0, 1);
  base.setItem(studyKey, JSON.stringify(study));
  base.setItem(universityKey, JSON.stringify(universities));
  base.setItem(CHAT_STORAGE_KEY, "old-chat");
  let failOnce = true;
  const storage = {
    ...base,
    setItem(key: string, value: string) {
      if (key === studyKey && failOnce) {
        failOnce = false;
        throw new Error("模拟工作区写入失败");
      }
      base.setItem(key, value);
    },
  };
  withGlobals(t, { window: {}, localStorage: storage, indexedDB: undefined });
  const previous = { universities, study: await loadStudyState() };
  const next = { ...study, version: 1, themeMode: "dark" as const, universities: [] };
  await assert.rejects(loadWorkspaceAndClearDrafts(async () => {
    await persistWorkspaceReplacement(next, previous);
    return next;
  }, () => storage), /模拟工作区写入失败/);
  await flushPendingStudyStateSave();
  assert.equal(JSON.parse(storage.getItem(studyKey)!).themeMode, "light");
  assert.deepEqual(JSON.parse(storage.getItem(universityKey)!), JSON.parse(JSON.stringify(universities)));
  assert.equal(storage.getItem(CHAT_STORAGE_KEY), "old-chat");
});

test("历史本地校徽按校名或内置 ID 迁移，未知高校回退到首字", () => {
  assert.match(normalizeUniversityLogoUrl("浙江大学", "/logos/zju.svg") ?? "", /\/114\.jpg$/);
  assert.match(normalizeUniversityLogoUrl("改名测试院校", "/logos/zju.svg", "univ-zju") ?? "", /\/114\.jpg$/);
  assert.deepEqual(resolveUniversityLogoCandidates("未收录高校", "/logos/example.png"), []);
  assert.equal(resolveUniversityLogoCandidates("浙江大学", "https://example.com/custom.png")[0], "https://example.com/custom.png");
});

test("SQLite 增量比较按序列化值识别变更，并区分空数组、null 与缺失键", () => {
  const saved = new Map([["questionBanks", "[]"], ["activeGoal", "null"]]);
  assert.deepEqual(getChangedSerializedEntries({
    questionBanks: [], activeGoal: null, focusMinutesBySubject: { 数学: 25 }, missing: undefined,
  }, saved), [["focusMinutesBySubject", '{"数学":25}']]);
  assert.deepEqual(getChangedSerializedEntries({ questionBanks: [] }, new Map()), [["questionBanks", "[]"]]);
});

test("SQLite 学习存储合并快速更新、等待院校事务，并在失败后仅重试最新状态", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const initial = createEmptyStudyState([]);
  const rows = new Map(Object.entries(stripCredentials(initial)).map(([key, value]) => [key, JSON.stringify(value)]));
  const writes: unknown[][] = [];
  const order: string[] = [];
  let failStudyWrite = false;
  let waitForStudy: Promise<void> | undefined;
  let releaseCatalog!: () => void;
  const waitForCatalog = new Promise<void>((resolve) => { releaseCatalog = resolve; });
  let credentials: string | null = null;
  let failCredentialWrite = false;
  let failCatalogWrite = true;
  let storedCatalog: unknown[] = [];
  let remoteBackup = "";
  let pushedBackup = "";
  const runtime = {
    load: async () => ({
      select: async () => [...rows].map(([key, value_json]) => ({ key, value_json })),
      execute: async (query: string, args: unknown[]) => {
        if (!query.includes("INSERT OR REPLACE INTO app_state")) return;
        writes.push(args);
        order.push("study");
        await waitForStudy;
        if (failStudyWrite) throw new Error("模拟 SQLite 写入失败");
        for (let index = 0; index < args.length; index += 3) {
          rows.set(String(args[index]), String(args[index + 1]));
        }
      },
    }),
    invoke: async (command: string, args?: { payload: string; universities?: unknown[]; req?: { method: string; password: string; body?: string; url: string } }) => {
      if (command === "read_credentials") return credentials;
      if (command === "write_credentials") {
        if (failCredentialWrite) throw new Error("模拟独立凭据写入失败");
        credentials = args?.payload ?? null;
        return;
      }
      if (command === "webdav_request") {
        assert.equal(args?.req?.password, "synthetic-temporary-webdav");
        if (args.req.url.endsWith(SYNC_META_NAME)) return { ok: false, status: 404 };
        if (args.req.method === "GET") return { ok: true, status: 200, body: remoteBackup, etag: '"legacy-main"' };
        if (args.req.method === "PUT") pushedBackup = args.req.body!;
        return { ok: true, status: 201, etag: '"new-main"' };
      }
      assert.equal(command, "replace_university_data");
      if (!failCatalogWrite) {
        storedCatalog = args?.universities ?? [];
        return;
      }
      order.push("catalog begin");
      await waitForCatalog;
      order.push("catalog rollback");
      throw new Error("模拟院校事务回滚");
    },
  };
  const globals = Object.assign(globalThis, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: runtime,
  });
  t.after(() => {
    Reflect.deleteProperty(globals, "window");
    Reflect.deleteProperty(globals, "__gradpathTestSqlite");
    t.mock.timers.reset();
  });

  const study = await loadStudyState();
  assert.deepEqual(study.questionBanks, []);
  const first = saveStudyState({ ...study, themeMode: "dark" });
  t.mock.timers.tick(300);
  const second = saveStudyState({ ...study, themeMode: "system" });
  t.mock.timers.tick(499);
  assert.deepEqual(writes, []);
  t.mock.timers.tick(1);
  await Promise.all([first, second]);
  assert.deepEqual(writes[0].slice(0, 2), ["themeMode", '"system"']);
  assert.equal(writes[0].length, 3);

  const catalog = assert.rejects(saveUniversities([]), /模拟院校事务回滚/);
  const third = saveStudyState({ ...study, themeMode: "dark" });
  const flushed = flushPendingStudyStateSave();
  await nextTurn();
  assert.deepEqual(order, ["study", "catalog begin"]);
  releaseCatalog();
  await Promise.all([catalog, third, flushed]);
  assert.deepEqual(order, ["study", "catalog begin", "catalog rollback", "study"]);

  failStudyWrite = true;
  const fourth = assert.rejects(saveStudyState(study), /模拟 SQLite 写入失败/);
  await Promise.all([fourth, assert.rejects(flushPendingStudyStateSave(), /模拟 SQLite 写入失败/)]);
  assert.equal(rows.get("themeMode"), '"dark"');
  failStudyWrite = false;
  await flushPendingStudyStateSave();
  assert.equal(rows.get("themeMode"), '"light"');

  let releaseStudy!: () => void;
  waitForStudy = new Promise<void>((resolve) => { releaseStudy = resolve; });
  failStudyWrite = true;
  const old = assert.rejects(saveStudyState({ ...study, themeMode: "dark" }), /模拟 SQLite 写入失败/);
  const oldFlush = assert.rejects(flushPendingStudyStateSave(), /模拟 SQLite 写入失败/);
  const newest = saveStudyState({ ...study, themeMode: "system" });
  releaseStudy();
  await Promise.all([old, oldFlush]);
  failStudyWrite = false;
  await Promise.all([newest, flushPendingStudyStateSave()]);
  assert.equal(rows.get("themeMode"), '"system"');
  const writeCount = writes.length;
  await flushPendingStudyStateSave();
  assert.equal(writes.length, writeCount);

  credentials = null;
  rows.set("aiConfig", JSON.stringify({ ...initial.aiConfig, apiKey: "synthetic-sql-ai" }));
  rows.set("searchConfig", JSON.stringify({ ...initial.searchConfig, apiKey: "synthetic-sql-search" }));
  const browserStorage = memoryStorage();
  browserStorage.setItem("gradpath_v1_study_state", JSON.stringify({ syncConfig: {
    ...initial.syncConfig, webdavPassword: "synthetic-legacy-local",
  } }));
  withGlobals(t, { localStorage: browserStorage });
  failCredentialWrite = true;
  const failedMigration = await loadStudyState();
  assert.equal(failedMigration.aiConfig.apiKey, "synthetic-sql-ai");
  assert.match(rows.get("searchConfig")!, /synthetic-sql-search/);
  assert.match(browserStorage.getItem("gradpath_v1_study_state")!, /synthetic-legacy-local/);
  assert.equal(credentials, null);
  const ordinaryInDegradedMode = saveStudyState({ ...failedMigration, themeMode: "dark" });
  await Promise.all([ordinaryInDegradedMode, flushPendingStudyStateSave()]);
  assert.equal(rows.get("themeMode"), "\"dark\"");
  assert.match(rows.get("aiConfig")!, /synthetic-sql-ai/);
  const deniedEdit = saveStudyState({ ...failedMigration, aiConfig: { ...failedMigration.aiConfig, apiKey: "synthetic-denied-sql" } });
  await Promise.all([
    assert.rejects(deniedEdit, /旧记录将保留/),
    assert.rejects(flushPendingStudyStateSave(), /旧记录将保留/),
  ]);
  await flushPendingStudyStateSave();
  assert.doesNotMatch(JSON.stringify([...rows.values()]), /synthetic-denied-sql/);
  failCredentialWrite = false;
  const migrated = await loadStudyState();
  assert.deepEqual(getCredentials(migrated), {
    ai: "synthetic-sql-ai", search: "synthetic-sql-search", webdav: "synthetic-legacy-local",
  });
  assert.doesNotMatch(JSON.stringify([...rows.values()]), /synthetic-|apiKey|webdavPassword/);
  assert.doesNotMatch(browserStorage.getItem("gradpath_v1_study_state")!, /synthetic-|webdavPassword/);
  const deletion = saveStudyState({ ...migrated, aiConfig: { ...migrated.aiConfig, apiKey: "" } });
  await Promise.all([deletion, flushPendingStudyStateSave()]);
  const linkedTask = planningTask("sqlite-linked");
  const linkedBlock = planningBlock("sqlite-block", "08:00", "08:45", { linkedTaskId: linkedTask.id });
  const legacyBlock = planningBlock("sqlite-legacy", "09:00", "09:45");
  const roundTripBase = await loadStudyState();
  const card = reviewMistake("sqlite-mem", { cardType: "memorize", clozeHint: "合成口诀" });
  const mentor: MentorContact = { id: "sqlite-m", name: "合成导师", schoolName: "合成大学", status: "pending" };
  const slot: AdjustmentSlot = { id: "sqlite-s", schoolName: "合成大学", majorName: "合成专业",
    slotIndex: 1, lockHours: 24, status: "unlocked" };
  const linkedSave = saveStudyState({ ...roundTripBase, tasks: [linkedTask], dailyBlocks: [linkedBlock, legacyBlock], mistakes: [card],
    retestPrep: { ...roundTripBase.retestPrep, mentorContacts: [mentor], adjustmentSlots: [slot] } });
  await Promise.all([linkedSave, flushPendingStudyStateSave()]);
  const restoredSchedule = await loadStudyState();
  assert.equal(restoredSchedule.aiConfig.apiKey, "");
  assert.deepEqual(restoredSchedule.dailyBlocks, [linkedBlock, legacyBlock]);
  assert.deepEqual(restoredSchedule.tasks, [linkedTask]);
  assert.deepEqual(restoredSchedule.mistakes, [card]);
  assert.deepEqual(restoredSchedule.retestPrep.mentorContacts, [mentor]);
  assert.deepEqual(restoredSchedule.retestPrep.adjustmentSlots, [slot]);

  failCatalogWrite = false;
  const previous = { study: restoredSchedule, universities: [] };
  const originalCredentials = JSON.parse(credentials!);
  const effective = {
    ...restoredSchedule.syncConfig, mode: "webdav" as const, provider: "custom" as const,
    webdavUrl: "https://synthetic.example/dav/", webdavDir: "/本次测试",
    webdavUsername: "synthetic-local-user", webdavPassword: "synthetic-temporary-webdav",
    folderPath: "/合成本机目录", deviceName: "临时设备", autoPushOnChange: true, checkOnStartup: true,
  };
  const fixture = buildSyncEnvelope(SEED_UNIVERSITIES.slice(0, 1), { ...initial, themeMode: "dark" }, "远端设备");
  remoteBackup = JSON.stringify({
    ...fixture, workspace: {
      ...fixture.workspace,
      aiConfig: { ...initial.aiConfig, apiKey: "synthetic-remote-ai" },
      searchConfig: { ...initial.searchConfig, apiKey: "synthetic-remote-search" },
      syncConfig: { ...initial.syncConfig, webdavPassword: "synthetic-remote-webdav" },
    },
  });
  const pull = await pullWorkspaceFromSync(effective);
  assert.ok(pull.ok && pull.workspace && pull.remote?.revision);
  const syncConfig = getPulledSyncConfig(effective, pull.remote.revision, "2026-12-07T05:00:00.000Z");
  const next = prepareRestoredWorkspace(pull.workspace, restoredSchedule, { syncConfig });
  const restore = () => persistWorkspaceReplacement(next, previous, true);
  const originalRows = new Map(rows);
  await t.test("云拉取凭据或工作区失败时保持旧工作区，可继续重试", async () => {
    failCredentialWrite = true;
    await assert.rejects(restore(), /旧记录将保留/);
    failCredentialWrite = false;
    assert.deepEqual(JSON.parse(credentials!), originalCredentials);
    assert.deepEqual(rows, originalRows);
    assert.deepEqual(storedCatalog, []);

    failStudyWrite = true;
    await assert.rejects(restore(), /模拟 SQLite 写入失败/);
    failStudyWrite = false;
    assert.deepEqual(JSON.parse(credentials!), originalCredentials);
    assert.deepEqual(rows, originalRows);
    assert.deepEqual(storedCatalog, []);
  });
  await t.test("云拉取一次持久化完整临时设置、已拉取版本和本机凭据，后续推送无版本冲突", async () => {
    const committed = await restore();
    assert.deepEqual(committed.syncConfig, syncConfig);
    assert.deepEqual(getCredentials(committed), { ...originalCredentials, webdav: effective.webdavPassword });
    assert.deepEqual(getCredentials(await loadStudyState()), getCredentials(committed));
    assert.deepEqual(JSON.parse(rows.get("syncConfig")!), stripCredentials(next).syncConfig);
    assert.equal(rows.get("themeMode"), '"dark"');
    assert.equal(storedCatalog.length, 1);
    assert.doesNotMatch(JSON.stringify([...rows.values()]), /synthetic-remote-|synthetic-temporary-webdav|apiKey|webdavPassword/);
    const result = await pushWorkspaceToSync(committed.syncConfig, committed.universities, committed);
    assert.equal(result.ok, true);
    assert.doesNotMatch(pushedBackup, /synthetic-remote-|synthetic-temporary-webdav|apiKey|webdavPassword/);
    const rollback = prepareRestoredWorkspace(pull.workspace!, restoredSchedule);
    assert.deepEqual(rollback.syncConfig, restoredSchedule.syncConfig);
    assert.deepEqual(getCredentials(rollback), getCredentials(restoredSchedule));
  });
});

test("番茄钟按绝对截止时间追赶后台节流，暂停后从剩余秒数恢复", () => {
  const endAt = 100_000;
  assert.equal(getPomodoroSecondsLeft(endAt, 89_200), 11);
  assert.equal(getPomodoroSecondsLeft(endAt, 99_999), 1);
  assert.equal(getPomodoroSecondsLeft(endAt, 100_000), 0);
  assert.equal(getPomodoroSecondsLeft(endAt, 190_000), 0);
  const paused = getPomodoroSecondsLeft(endAt, 89_200);
  assert.equal(getPomodoroSecondsLeft(300_000 + paused * 1000, 305_500), 6);
});

test("专注完成累加日期、总量和当前科目，旧备份恢复后仍兼容", () => {
  const study = createEmptyStudyState([]);
  const legacy = {
    ...study,
    focusMinutesBySubject: undefined,
    focusStats: { todayDate: "2026-12-01", todayMinutes: 10, totalSessions: 1, totalMinutes: 10 },
    focusHistory: { "2026-12-01": 10 },
  };
  const first = addFocusSession(legacy, 25, "数学", "2026-12-02");
  const second = addFocusSession(first, 50, "专业课", "2026-12-02");
  const latest = addFocusSession(second, 25, "数学", "2026-12-02");
  assert.deepEqual(latest.focusStats, { todayDate: "2026-12-02", todayMinutes: 100, totalSessions: 4, totalMinutes: 110 });
  assert.deepEqual(latest.focusHistory, { "2026-12-01": 10, "2026-12-02": 100 });
  assert.deepEqual(latest.focusMinutesBySubject, { 数学: 50, 专业课: 50 });
  const payload = parseSyncPayload(JSON.stringify(buildSyncEnvelope([], latest, "测试")));
  assert.ok(payload);
  assert.deepEqual(normalizeStudyState(payload.workspace).focusMinutesBySubject, latest.focusMinutesBySubject);
  assert.deepEqual(normalizeStudyState(legacy).focusMinutesBySubject, {});
});

test("切题保留单字符选项，只对缺失的选项提示查看原图", () => {
  const result = parseExistingQuestionsFromText(
    "1. 下列哪项为零？\nA. 0\nB. 1\nC. π\nD.\n答案：A", "数学",
  );
  assert.deepEqual(result.questions[0].options, ["A. 0", "B. 1", "C. π", "D. （公式详见上方原题图）"]);
});

test("parseExistingQuestionsFromText: 行内答案解析不截断后续题目，且支持文末集中答案", () => {
  const inlineText = `
1. 快速排序平均时间复杂度是（）
A. O(n)
B. O(nlogn)
C. O(n^2)
D. O(1)
答案：B
解析：快排平均复杂度为 O(nlogn)。

2. 栈的特点是（）
A. 先进先出
B. 后进先出
C. 随机访问
D. 链式唯一
答案：B
解析：栈是 LIFO 结构。
`;
  const inlineRes = parseExistingQuestionsFromText(inlineText, "专业课");
  assert.equal(inlineRes.questions.length, 2);
  assert.equal(inlineRes.questions[0].answer, "B");
  assert.equal(inlineRes.questions[1].answer, "B");

  const tailAnswerText = `
1. 马克思主义哲学最显著的特点是（）
A. 科学性
B. 实践性
C. 阶级性
D. 革命性

2. 物质的唯一特性是（）
A. 运动
B. 客观实在性
C. 可知性
D. 永恒性

参考答案：
1. B  2. B
`;
  const tailRes = parseExistingQuestionsFromText(tailAnswerText, "政治");
  assert.equal(tailRes.questions.length, 2);
  assert.equal(tailRes.questions[0].answer, "B");
  assert.equal(tailRes.questions[1].answer, "B");
});

test("composeExtractedMockPaper: 跨年均衡抽题并准确统计年份分布", () => {
  const pool: TaggedExamQuestion[] = [
    ...["1", "2", "3"].map((n) => ({
      id: `q24-${n}`,
      type: "single" as const,
      subjectCategory: "专业课" as const,
      chapter: "数据结构",
      stem: `2024 真题 ${n}`,
      options: ["A. 1", "B. 2", "C. 3", "D. 4"],
      answer: "A",
      analysis: "解析",
      difficulty: "medium" as const,
      tags: ["2024"],
      sourceRef: "2024真题",
      yearLabel: "2024",
    })),
    ...["1", "2", "3"].map((n) => ({
      id: `q25-${n}`,
      type: "single" as const,
      subjectCategory: "专业课" as const,
      chapter: "操作系统",
      stem: `2025 真题 ${n}`,
      options: ["A. 1", "B. 2", "C. 3", "D. 4"],
      answer: "B",
      analysis: "解析",
      difficulty: "medium" as const,
      tags: ["2025"],
      sourceRef: "2025真题",
      yearLabel: "2025",
    })),
  ];

  const composed = composeExtractedMockPaper({
    title: "2024-2025 均衡卷",
    subjectCategory: "专业课",
    pool,
    targetCounts: { single: 4, multiple: 0, short: 0 },
    difficultyBias: "balanced",
    preferWeakOrUnattempted: true,
    questionAttempts: {},
  });

  assert.equal(composed.pack.questions.length, 4);
  const yearMap = new Map(composed.yearDistribution.map((y) => [y.year, y.count]));
  assert.equal(yearMap.get("2024"), 2);
  assert.equal(yearMap.get("2025"), 2);
});

test("retestAdvisor: 专业代码推断门类与 5 种初试分数诊断结论", () => {
  assert.equal(inferDisciplineKeyFromMajorCode("025100"), "02");
  assert.equal(inferDisciplineKeyFromMajorCode("085404"), "08");

  const incomplete = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 65,
    english: null,
    pro1: 110,
    pro2: 110,
  });
  assert.equal(incomplete.level, "incomplete");

  const belowLine = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 30,
    english: 60,
    pro1: 90,
    pro2: 95,
  });
  assert.equal(belowLine.level, "below_line");

  const adjustB = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 34,
    english: 55,
    pro1: 90,
    pro2: 90,
  });
  assert.equal(adjustB.level, "adjust_b");
  assert.equal(adjustB.passAreaA, false);
  assert.equal(adjustB.passAreaB, true);

  const mockUniv = {
    regionZone: "A区" as const,
    shortName: "测试大学",
  } as Parameters<typeof evaluatePreliminaryScore>[0]["targetUniv"];
  const mockMajor = {
    stats: [
      {
        year: 2026,
        retestScore: 340,
      },
    ],
  } as Parameters<typeof evaluatePreliminaryScore>[0]["targetMajor"];

  const borderline = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 68,
    english: 70,
    pro1: 100,
    pro2: 100,
    targetUniv: mockUniv,
    targetMajor: mockMajor,
  });
  assert.equal(borderline.level, "borderline");

  const safe = evaluatePreliminaryScore({
    disciplineKey: "08",
    politics: 75,
    english: 75,
    pro1: 110,
    pro2: 110,
    targetUniv: mockUniv,
    targetMajor: mockMajor,
  });
  assert.equal(safe.level, "safe");
});

test("runCopilotTurn: 离线数据诊断与一键加待办解析", async () => {
  const seed = createSeedStudyState(SEED_UNIVERSITIES);
  const diagTurn = await runCopilotTurn({
    userInput: "分析我今天该先复习什么？",
    history: [],
    studyState: seed,
    aiConfig: { ...seed.aiConfig, enabled: false, apiKey: "" },
    searchConfig: seed.searchConfig,
  });
  assert.equal(diagTurn.sourceBadge, "local_guide");
  assert.ok(diagTurn.reply.includes("到期错题"));
  assert.ok(diagTurn.actions.some((a) => a.kind === "add_task"));

  const addTaskTurn = await runCopilotTurn({
    userInput: "帮我加个今日待办：刷完408操作系统PV原语20题",
    history: [],
    studyState: seed,
    aiConfig: { ...seed.aiConfig, enabled: false, apiKey: "" },
    searchConfig: seed.searchConfig,
  });
  const addAct = addTaskTurn.actions.find((a) => a.kind === "add_task");
  assert.ok(addAct && addAct.kind === "add_task");
  assert.equal(addAct.title, "刷完408操作系统PV原语20题");
});

test("cloudSync: 脱敏必须清空敏感 API Key 且保留核心业务数据", () => {
  const state = createEmptyStudyState();
  state.aiConfig.apiKey = "sk-super-secret-key";
  state.searchConfig.apiKey = "tvly-secret-search-key";
  state.retestPrep.politicsScore = 72;

  const sanitized = sanitizeWorkspaceForSync([], state);
  assert.equal("apiKey" in sanitized.aiConfig, false);
  assert.equal("apiKey" in sanitized.searchConfig, false);
  assert.equal(sanitized.retestPrep.politicsScore, 72);

  const envelope = buildSyncEnvelope([], state, "MacBook-Test");
  const parsed = parseSyncPayload(JSON.stringify(envelope));
  assert.ok(parsed.workspace);
  assert.equal("apiKey" in parsed.workspace.aiConfig, false);
  assert.equal(parsed.workspace.retestPrep.politicsScore, 72);
});

test("appUpdater: 版本号比较、字节格式化与镜像端点拼接正确", () => {
  assert.equal(compareSemver("v0.1.1", "0.1.0"), 1);
  assert.equal(compareSemver("0.1.0", "0.1.0"), 0);
  assert.equal(compareSemver("0.1.0-beta.1", "0.1.0"), -1);
  assert.equal(isNewerVersion("0.1.0", "v0.1.2"), true);
  assert.equal(isNewerVersion("0.2.0", "0.1.9"), false);

  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");

  const defaults = buildUpdaterEndpoints();
  assert.equal(defaults.length, 1);
  const mirrored = buildUpdaterEndpoints("https://ghproxy.net");
  assert.equal(mirrored.length, 2);
  assert.ok(mirrored[0].startsWith("https://ghproxy.net/https://github.com/"));
});

test("majorDirectory: 800+ 标准专业代码无重复且覆盖全 14 门类，O(1) 检索精准命中", () => {
  const stats = getMajorDirectoryStats();
  assert.ok(FLAT_MAJOR_DIRECTORY.length >= 800, `实际专业数 ${FLAT_MAJOR_DIRECTORY.length}`);
  assert.ok(stats.majorCount >= 800);
  assert.equal(stats.disciplineCount, 14);

  const uniqueCodes = new Set(FLAT_MAJOR_DIRECTORY.map((m) => m.code));
  assert.equal(uniqueCodes.size, FLAT_MAJOR_DIRECTORY.length, "存在重复 6 位专业代码");

  const coveredDisc = new Set(FLAT_MAJOR_DIRECTORY.map((m) => m.disciplineCode));
  for (const d of DISCIPLINE_CATEGORIES) {
    assert.ok(coveredDisc.has(d.code), `缺少门类 ${d.code} ${d.name}`);
  }

  const hits = searchMajorDirectory("085801", 8);
  assert.ok(hits.length > 0);
  assert.equal(hits[0].code, "085801");
  assert.ok(hits[0].name.includes("电气"));

  assert.equal(findMajorDirectoryEntry("135600")?.name, "美术与书法");
  assert.equal(findMajorDirectoryEntry("140100")?.name, "集成电路科学与工程");
  assert.equal(findMajorDirectoryEntry("065100")?.name, "博物馆");
  assert.ok(findMajorDirectoryEntry("105101")?.name.includes("内科学"));
});

test("chinaUniversityCatalog & universityMajorDb: 450+ 校齐备无重复，360+ 精确档案与开校校验", () => {
  assert.ok(CHINA_UNIVERSITY_CATALOG.length >= 450, `实际高校数 ${CHINA_UNIVERSITY_CATALOG.length}`);

  const codeSet = new Set(CHINA_UNIVERSITY_CATALOG.map((u) => u.schoolCode));
  const nameSet = new Set(CHINA_UNIVERSITY_CATALOG.map((u) => u.name));
  assert.equal(codeSet.size, CHINA_UNIVERSITY_CATALOG.length, "存在重复高校代码");
  assert.equal(nameSet.size, CHINA_UNIVERSITY_CATALOG.length, "存在重复高校名称");

  const c985 = CHINA_UNIVERSITY_CATALOG.filter((u) => u.tags.includes("985")).length;
  const c211 = CHINA_UNIVERSITY_CATALOG.filter((u) => u.tags.includes("211")).length;
  const csyl = CHINA_UNIVERSITY_CATALOG.filter((u) => u.tags.includes("双一流")).length;
  const provSet = new Set(CHINA_UNIVERSITY_CATALOG.map((u) => u.province));
  assert.equal(c985, 39);
  assert.ok(c211 >= 115, `211 数 ${c211}`);
  assert.ok(csyl >= 145, `双一流数 ${csyl}`);
  assert.equal(provSet.size, 31);

  assert.ok(MAJOR_KNOWLEDGE_BASE.length >= 65, `知识库条目 ${MAJOR_KNOWLEDGE_BASE.length}`);

  const t0 = performance.now();
  const dbStats = getUniversityMajorDbStats();
  const buildMs = performance.now() - t0;
  assert.ok(buildMs < 500, `构库耗时过长: ${buildMs}ms`);
  assert.ok(dbStats.universityCount >= 450);
  assert.ok(dbStats.exactRecordCount >= 360, `精确记录数 ${dbStats.exactRecordCount}`);
  assert.ok(dbStats.totalOfferingCount >= 8000, `总开设记录 ${dbStats.totalOfferingCount}`);

  // 专业特征过滤：上财和央美均不开设临床医学
  assert.equal(doesUniversityOfferMajor("上海财经大学", "105101 临床医学"), false);
  assert.equal(doesUniversityOfferMajor("中央美术学院", "105101 临床医学"), false);
  assert.equal(doesUniversityOfferMajor("中央美术学院", "135600 美术与书法"), true);

  // 真实校×专业自命题科目与参考书校验
  const tsinghuaEe = findSchoolMajorRecord("清华大学", "085801");
  assert.ok(tsinghuaEe);
  assert.ok(tsinghuaEe.examMajor.includes("827") || tsinghuaEe.examMajor.includes("电路"));
  assert.ok(tsinghuaEe.referenceBooks.includes("电路"));

  const ncepuEe = findSchoolMajorRecord("华北电力大学", "085801");
  assert.ok(ncepuEe);
  assert.ok(ncepuEe.examMajor.includes("811") || ncepuEe.examMajor.includes("813"));

  // 按高校反查本科对应专业校验（含南京师范大学跨门类工科档案与财经校隔离）
  const njnuMajors = getUndergradMajorsByUniversity("南京师范大学");
  const njnuPower = njnuMajors.find((m) => m.name === "能源与动力工程");
  assert.ok(njnuPower, "南京师范大学应包含能源与动力工程");
  assert.equal(njnuPower.majorCode, "085802");
  assert.ok(njnuPower.college.includes("能源与机械工程学院"));
  assert.ok(njnuMajors.some((m) => m.name === "地理科学"));
  assert.ok(njnuMajors.some((m) => m.name === "教育学"));

  const sufeMajors = getUndergradMajorsByUniversity("上海财经大学");
  assert.ok(sufeMajors.some((m) => m.name === "金融学"));
  assert.ok(sufeMajors.some((m) => m.name === "会计学"));
  assert.equal(sufeMajors.some((m) => m.name === "临床医学"), false);
  assert.equal(sufeMajors.some((m) => m.name === "能源与动力工程"), false);
});

test("schoolRecommender: 第 2 步专业推荐均附带推荐理由、参考书预览与开设校数量", () => {
  const seed = createEmptyStudyState();
  const res = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "电气工程及其自动化",
    crossMajorMode: "same",
  });
  assert.ok(res.suggestedGroups.length >= 2);
  for (const g of res.suggestedGroups) {
    assert.ok((g.recommendReason ?? "").trim().length >= 8, `${g.label} 缺少推荐理由`);
    assert.ok((g.recommendedBooksBrief ?? "").trim().length >= 4, `${g.label} 缺少参考书预览`);
    assert.equal(g.offeringSchoolCount, findSchoolsByMajorCode(g.query.slice(0, 6)).length);
  }

  // 验证 30 项细分专业背景均不被前面大类关键词遮蔽
  const histRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "历史学",
    crossMajorMode: "same",
  });
  assert.equal(histRes.detectedTrackId, "history_phil");
  assert.ok(histRes.suggestedGroups.some((g) => g.query.includes("065100")));

  const oralRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "口腔医学",
    crossMajorMode: "same",
  });
  assert.equal(oralRes.detectedTrackId, "pharmacy_oral_tcm");

  const bmeRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "生物医学工程",
    crossMajorMode: "same",
  });
  assert.equal(bmeRes.detectedTrackId, "bme_instrument_optics");

  const peRes = deriveStep2FromProfile({
    ...seed.userProfile,
    undergradMajor: "体育教育",
    crossMajorMode: "same",
  });
  assert.equal(peRes.detectedTrackId, "sports_pe");

  for (const inputMajor of ["动力工程", "能源与动力工程"]) {
    const powerRes = deriveStep2FromProfile({
      ...seed.userProfile,
      undergradSchool: "南京师范大学",
      undergradMajor: inputMajor,
      crossMajorMode: "same",
    });
    assert.equal(powerRes.detectedTrackId, "energy_power");
    assert.ok(powerRes.suggestedGroups.some((g) => g.query.includes("085802")));
    assert.ok(powerRes.suggestedGroups.some((g) => g.query.includes("080700")));
  }
});

test("majorKnowledgeBase & planSync: 推荐书单去重且生成合法 MaterialType 与 MaterialStatus", () => {
  const raw = buildRecommendedMaterialsForMajor({
    majorQuery: "085404 计算机技术",
    degreeType: "专硕",
    schoolName: "浙江大学",
  });
  assert.ok(raw.length >= 4);

  const created = buildStudyMaterialsFromMajor({
    majorQuery: "085404 计算机技术",
    degreeType: "专硕",
    schoolName: "浙江大学",
    existingMaterials: [],
  });
  assert.equal(created.length, raw.length);
  for (const m of created) {
    assert.equal(m.status, "未开始");
    assert.ok(["教材讲义", "历年真题", "网课视频", "考试大纲"].includes(m.type));
    assert.ok(Array.isArray(m.tags) && m.tags.length > 0);
  }

  // 再次导入同一书单应自动去重为 0 条
  const deduped = buildStudyMaterialsFromMajor({
    majorQuery: "085404 计算机技术",
    degreeType: "专硕",
    schoolName: "浙江大学",
    existingMaterials: created,
  });
  assert.equal(deduped.length, 0);
});

test("schoolMajorLiveSync: 离线全量专业库覆盖完整、在线载荷解析去重及三层合并无重复", () => {
  const catalogPath = path.resolve(
    process.cwd(),
    "public/data/school-undergrad-majors.json",
  );
  const catalog = JSON.parse(
    readFileSync(catalogPath, "utf8"),
  ) as OfflineUndergradMajorCatalog;

  assert.ok(catalog.schoolCount >= 570, `离线校数 ${catalog.schoolCount}`);
  assert.ok(catalog.recordCount >= 25000, `离线总记录数 ${catalog.recordCount}`);
  assert.ok(Array.isArray(catalog.majors) && catalog.majors.length >= 2000);

  const njnu = expandOfflineSchoolMajors(catalog, "南京师范大学");
  assert.ok(njnu);
  assert.ok(njnu.majors.length >= 70, `南京师范大学实际专业数 ${njnu.majors.length}`);
  assert.ok(njnu.majors.some((m) => m.name === "能源与动力工程"));
  assert.ok(njnu.majors.some((m) => m.name === "能源与环境系统工程"));

  // 在线 JSON 解析应正确去重并识别国家一流/特色专业
  const parsed = parseGaokaoPcSpecialPayload({
    data: {
      special_detail: {
        "1": [
          {
            special_name: "能源服务工程",
            level2_name: "工学",
            level3_name: "能源动力类",
            code: "0805",
            nation_first_class: "0",
            nation_feature: "0",
          },
          {
            special_name: "能源与动力工程",
            level2_name: "工学",
            level3_name: "能源动力类",
            code: "0805",
            nation_first_class: "1",
            nation_feature: "0",
          },
          {
            special_name: "能源与动力工程",
            level2_name: "工学",
            level3_name: "能源动力类",
            code: "0805",
          },
        ],
      },
    },
  });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, "能源与动力工程");
  assert.equal(parsed[0].isFeatured, true);

  // 三层合并应将精确考研档案学院与6位码关联到官方专业且不重复
  const merged = mergeSchoolUndergradMajors("南京师范大学", {
    liveMajors: parsed,
    offlineMajors: njnu.majors,
  });
  const uniqueNames = new Set(merged.map((x) => x.name));
  assert.equal(uniqueNames.size, merged.length, "三层合并结果存在重复专业名");
  const power = merged.find((x) => x.name === "能源与动力工程");
  assert.ok(power);
  assert.equal(power.isExact, true);
  assert.equal(power.majorCode, "085802");
  assert.ok(power.college.includes("能源与机械工程学院"));
  assert.ok(merged.some((x) => x.name === "能源与环境系统工程"));
});

test("2026 教育部国家线覆盖 14 门类和有独立口径的专业学位", () => {
  assert.equal(NATIONAL_SCORE_LINE_YEAR, 2026);
  assert.equal(NATIONAL_SCORE_LINES.filter((line) => /^\d{2}$/.test(line.disciplineKey)).length, 14);
  const figures = [
    ["010101", "01", [326, 41, 62, 316, 38, 57]],
    ["110100", "11", [260, 34, 51, 250, 31, 47]],
    ["140100", "14", [266, 35, 53, 256, 32, 48]],
    ["1401J1", "14", [266, 35, 53, 256, 32, 48]],
    ["085404", "08", [264, 35, 53, 254, 32, 48]],
    ["080100", "08-care", [251, 33, 50, 241, 30, 45]],
    ["035101", "0351", [321, 40, 60, 311, 37, 56]],
    ["040101", "04", [347, 48, 144, 337, 45, 135]],
    ["045101", "0451", [347, 48, 72, 337, 45, 68]],
    ["045300", "0451", [347, 48, 72, 337, 45, 68]],
    ["045200", "0452", [310, 38, 114, 300, 35, 105]],
    ["105100", "105-clinical", [294, 36, 108, 284, 33, 99]],
    ["105500", "105", [294, 36, 108, 284, 33, 99]],
    ["125100", "1251", [146, 35, 70, 136, 30, 60]],
    ["125200", "1252", [168, 39, 78, 158, 34, 68]],
    ["125300", "1253", [199, 51, 102, 189, 46, 92]],
    ["125400", "1254", [151, 35, 70, 141, 30, 60]],
    ["125500", "1255", [199, 51, 102, 189, 46, 92]],
    ["125601", "1256", [166, 39, 78, 156, 34, 68]],
    ["125700", "1257", [199, 51, 102, 189, 46, 92]],
  ] as const;
  for (const [code, key, expected] of figures) {
    assert.equal(inferDisciplineKeyFromMajorCode(code), key);
    const line = getNationalScoreLine(key)!;
    assert.deepEqual([line.areaATotal, line.areaASingle100, line.areaASingle150,
      line.areaBTotal, line.areaBSingle100, line.areaBSingle150], expected);
  }
  assert.match(getNationalScoreLine("105-clinical")!.note, /自主划定/);
});

function targetMajor(code: string, exam: Partial<Major> = {}): Major {
  const directory = findMajorDirectoryEntry(code);
  const knowledge = matchMajorKnowledge(`${code} ${directory?.name ?? ""}`, directory?.degreeType);
  return {
    ...knowledge, id: `test-${code}`, stats: [], supervisorNotes: "",
    ...exam, code,
  } as Major;
}

test("目标与目录考纲支持 199 两科、统考综合三科、无数学的两门业务课", () => {
  const management = buildMajorExamScheme(targetMajor("125300"));
  assert.deepEqual(management.map((paper) => [paper.code, paper.fullScore]), [["204", 100], ["199", 200]]);
  assert.deepEqual(management.map((paper) => paper.category), ["英语", "专业课"]);
  for (const [majorCode, paperCode] of [
    ["105100", "306"], ["105701", "307"], ["040101", "311"], ["040201", "312"], ["060200", "313"],
  ]) {
    const major = targetMajor(majorCode, { examMath: "—（不考数学）", examMajor: `${paperCode} 专业基础综合` });
    const papers = buildMajorExamScheme(major);
    assert.equal(inferMajorFullScore(major.examMajor), 300);
    assert.deepEqual(papers.map((paper) => paper.fullScore), [100, 100, 300]);
    assert.equal(papers[2].code, paperCode);
    assert.ok(papers.every((paper) => paper.category !== "数学"));
    const line = getNationalScoreLine(inferDisciplineKeyFromMajorCode(majorCode))!;
    const atLine = evaluatePreliminaryScore({
      disciplineKey: line.disciplineKey,
      scores: papers.map((paper) => ({ ...paper, score: paper.fullScore <= 100 ? line.areaASingle100 : line.areaATotal - 2 * line.areaASingle100 })),
    });
    assert.equal(atLine.allEntered && atLine.passAreaA, true);
    assert.equal(atLine.totalScore, line.areaATotal);
    const subjects = syncSubjectsForMajor(major, []).subjects;
    subjects[2].mockExams = [examMock({ title: `${paperCode}综合`, score: 0, fullScore: 150 })];
    assert.deepEqual(latestRetestExamScores(aggregateExamScores(subjects, []), subjects)?.scores, { [paperCode]: 0 });
  }
  for (const [majorCode, expected] of [
    ["035101", ["398", "498"]], ["035102", ["397", "497"]],
    ["045101", ["333", "8XX"]], ["055200", ["334", "440"]],
  ] as const) {
    const papers = buildMajorExamScheme(targetMajor(majorCode));
    assert.deepEqual(papers.map((paper) => paper.fullScore), [100, 100, 150, 150]);
    assert.ok(papers.every((paper) => paper.category !== "数学"));
    assert.deepEqual(papers.slice(2).map((paper) => paper.code), expected);
  }

  const art = buildMajorExamScheme(targetMajor("135700", {
    examMath: "—", examMajor: "621 设计史（理论 + 应用） + 501 快题设计（6小时）",
  }));
  assert.deepEqual(art.slice(2).map((subject) => subject.code), ["621", "501"]);
  assert.equal(resolveScoreLineKey(undefined, management), "");
  assert.equal(resolveScoreLineKey(undefined, management, "1254"), "1254");
});

test("共享科目同步保留完成章节与成绩，归档不同身份并可恢复", () => {
  const earlier = targetMajor("085404", { examMath: "302 数学（二）", examMajor: "408 计算机学科专业基础" });
  const original = syncSubjectsForMajor(earlier, []).subjects;
  const math = original.find((subject) => subject.category === "数学")!;
  math.mockExams = [examMock({ id: "old-math-zero", score: 0 })];
  math.topics = [{ id: "done", title: "高等数学", status: "mastered", note: "" }];
  const next = syncSubjectsForMajor(targetMajor("035101"), original);
  assert.ok(!next.subjects.some((subject) => subject.category === "数学"));
  assert.equal(next.archivedExamSubjects.find((subject) => subject.id === math.id)?.mockExams[0].score, 0);
  const restored = syncSubjectsForMajor(earlier, next.subjects, next.archivedExamSubjects);
  const restoredMath = restored.subjects.find((subject) => subject.id === math.id)!;
  assert.equal(restoredMath.topics.find((topic) => topic.id === "done")?.status, "mastered");
  assert.equal(restoredMath.mockExams[0].id, "old-math-zero");
  assert.equal(normalizeStudyState({ archivedExamSubjects: next.archivedExamSubjects }).archivedExamSubjects?.length, next.archivedExamSubjects.length);
});

test("真实科目带入保留 0，按方案持久化，两门业务课不会互相覆盖", () => {
  const management = syncSubjectsForMajor(targetMajor("125300"), []).subjects;
  management[0].mockExams = [examMock({ score: 0, fullScore: 100 })];
  management[1].mockExams = [examMock({ score: 85, fullScore: 100 })];
  const actualScheme = resolveRetestExamScheme(management);
  const oldScale = aggregateExamScores(management, [
    examPaper({ date: "2026-12-01", paperName: "未标注科目的旧卷", fullScore: 150, score: 142 }),
  ]);
  assert.equal(oldScale.find((row) => row.pastPaper)?.subjectId, null);

  const report = latestRetestExamScores(aggregateExamScores(management, []), actualScheme);
  assert.deepEqual(report, { scores: { "199": 170, "204": 0 }, count: 2 });
  const managementScores = [60, 145].map((score, i) => ({ ...management[i], score }));
  const diagnosis = evaluatePreliminaryScore({ disciplineKey: "1253", scores: managementScores });
  assert.equal(diagnosis.totalScore, 205);
  assert.equal(diagnosis.passAreaA, true);
  const blocked = evaluatePreliminaryScore({ disciplineKey: "1253", scores: [{ ...management[0], score: 0 }, { ...management[1], score: 199 }] });
  assert.equal(blocked.passAreaB, false);
  assert.equal(blocked.allEntered, true);
  assert.equal(evaluatePreliminaryScore({ disciplineKey: "", scores: managementScores }).level, "unavailable");

  const law = syncSubjectsForMajor(targetMajor("035101"), []).subjects;
  law[2].mockExams = [examMock({ fullScore: 150, score: 104 })];
  const reports = aggregateExamScores(law, [
    examPaper({ date: "2026-12-01", paperName: "498 业务课二", score: 0 }),
    examPaper({ id: "ambiguous-major", date: "2026-12-02", paperName: "无代码综合练习", score: 145 }),
  ]);
  assert.deepEqual(latestRetestExamScores(reports, law)?.scores, { "398": 104, "498": 0 });
  const legacy = { ...createEmptyStudyState().retestPrep, politicsScore: 0, englishScore: 78, pro1Score: 111, pro2Score: 129 };
  const standard = ledgerSubjects();
  assert.deepEqual(standard.map((paper) => getRetestSchemeScores(legacy, standard)[examSubjectKey(paper)]), [0, 78, 111, 129]);
  const next = saveRetestSchemeScores(legacy, actualScheme, report!.scores);
  assert.equal(getRetestSchemeScores(next, actualScheme)["204"], 0);
  assert.equal(getRetestSchemeScores(next, standard)[examSubjectKey(standard[1])], 78);
  assert.equal(getRetestSchemeScores(saveRetestSchemeScores(next, actualScheme, { "204": null }), actualScheme)["204"], null);
  const email = generateMentorEmailTemplate({
    profile: createEmptyStudyState().userProfile,
    totalScore: 0,
    scores: [{ name: "管理类综合能力", fullScore: 200, score: 0 }, { name: "外国语", fullScore: 100, score: null }],
  });
  assert.match(email, /初试总分 0 分/);
  assert.match(email, /管理类综合能力 0、外国语 【请填写】/);
  assert.doesNotMatch(email, /业务一|政治 XX/);
});

test("题库沿真实科目推断满分，手选可用 200 或 300，且草稿保留满分", () => {
  const management = syncSubjectsForMajor(targetMajor("125300"), []).subjects;
  const med = syncSubjectsForMajor(targetMajor("105100", { examMath: "不考数学", examMajor: "306 临床医学综合" }), []).subjects;
  assert.equal(resolveBankExam(management, "数学", "历年 199 真题").fullScore, 200);
  assert.equal(resolveBankExam(med, "专业课", "诊断模拟").fullScore, 300);
  assert.equal(resolveBankExam(med, "专业课", "任意", { examSubjectId: med[1].id }).fullScore, 100);
  assert.equal(resolveBankExam(med, "专业课", "任意", { examFullScore: 200 }).fullScore, 200);
  assert.deepEqual(EXAM_FULL_SCORE_OPTIONS, [100, 150, 200, 300]);
});

test("2027 和 2028 初试计划带动次年里程碑，保留按阶段匹配的旧完成态", () => {
  const legacy = createEmptyStudyState().milestones.map((item) =>
    item.id === "ms-2" ? { ...item, id: "legacy-preregister", done: true } : item);
  const current = syncExamMilestones({ label: "2027 考研", date: "2026-12-19" }, legacy);
  assert.equal(current.find((item) => item.id === "legacy-preregister")?.date, "2026-10-09");
  assert.equal(current.find((item) => item.id === "legacy-preregister")?.completed, true);
  assert.equal(current.find((item) => item.id === "exam-adjustment")?.date, "2027-04-01");
  const next = syncExamMilestones({ label: "2028 考研", date: "2027-12-25" }, current);
  assert.equal(next.find((item) => item.id === "ms-6")?.date, "2027-12-25");
  assert.equal(next.find((item) => item.id === "ms-7")?.date.slice(0, 7), "2028-02");
  assert.equal(next.find((item) => item.id === "exam-retest")?.date.slice(0, 7), "2028-03");
  assert.equal(next.find((item) => item.id === "exam-adjustment")?.date.slice(0, 7), "2028-04");
  assert.equal(next.find((item) => item.id === "legacy-preregister")?.completed, true);
});

test("推荐书单按来源文本、网址和真实本机路径分类", () => {
  for (const source of ["/Users/考生/真题.pdf", "~/Downloads/真题.pdf", "C:\\资料\\书.pdf", "D:/资料/书.pdf", "\\\\server\\share\\题.pdf", "//server/share/题.pdf"]) {
    assert.equal(classifyMaterialLocation(source).kind, "path");
    assert.equal(recommendedMaterialSource(source).location, source);
  }
  for (const source of ["http://example.edu.cn", "https://example.edu.cn/syllabus.pdf"]) {
    assert.equal(classifyMaterialLocation(source).kind, "url");
    assert.equal(recommendedMaterialSource(source).location, source);
  }
  for (const source of ["目标院校研招网参考资料", "ftp://example.edu.cn", "https://", "https:///test.example", "file:///tmp/a", "", "资料/真题.pdf"]) {
    assert.equal(recommendedMaterialSource(source).location, "");
  }
  const list = buildStudyMaterialsFromMajor({ majorQuery: "035101 法律（非法学）", existingMaterials: [] });
  assert.ok(list.some((item) => item.note.includes("来源：")));
  assert.ok(list.every((item) => item.location === "" || ["url", "path"].includes(classifyMaterialLocation(item.location).kind)));
  assert.ok(list.every((item) => item.subjectCategory !== "数学"));
  const managementBooks = buildStudyMaterialsFromMajor({ majorQuery: "125300 会计", existingMaterials: [] });
  assert.ok(managementBooks.some((item) => item.subjectCategory === "专业课" && item.title.includes("199")));
  assert.ok(managementBooks.every((item) => item.subjectCategory !== "数学" && item.subjectCategory !== "政治"));
});

test("调剂目录排序分清六位、四位、门类、院校画像与缺资料", () => {
  const target = { code: "085404", name: "计算机技术" };
  const record = (majorCode: string, majorName: string, isExact = true) => ({ majorCode, majorName, isExact });
  const catalog = CHINA_UNIVERSITY_CATALOG.slice(0, 7);
  const rows = [
    [], [record("081200", "计算机科学与技术")], [record("085405", "软件工程")],
    [record("085404", "计算机技术")], [record("085404", "计算机技术", false)],
    [record("100201", "内科学")], [record("081201", "计算机技术（学硕）")],
  ];
  const candidates = searchAdjustmentCandidates({
    keyword: "", regionFilter: "all", tierFilter: "all", target,
    excludeNames: CHINA_UNIVERSITY_CATALOG.slice(7).map((item) => item.name),
    getDirectory: (schoolCode) => rows[catalog.findIndex((item) => item.schoolCode === schoolCode)],
  });
  assert.deepEqual(candidates.map((item) => item.verification.rank), [4, 3, 2, 2, 1, 0, 0]);
  assert.match(candidates[0].verification.label, /六位代码/);
  assert.match(candidates[1].verification.label, /四位代码.*核查/);
  assert.match(candidates.at(-1)!.verification.label, /目录未详录/);
  assert.match(verifyAdjustmentMajor(target, rows[5], "comprehensive")!.label, /目录未详录/);
  assert.equal(verifyAdjustmentMajor({ code: "010101" }, rows[5], "medical"), null);
  assert.match(verifyAdjustmentMajor({ name: "计算机技术" }, rows[6])!.label, /名称相近/);
});

test("换本科专业自动切换手选和旧档目标，其他背景变动保留选择", () => {
  const profile = createEmptyStudyState().userProfile;
  const auto = applyBackgroundProfileChange(profile, { undergradMajor: "会计学" });
  assert.ok(auto.targetMajorQuery);
  const unchanged = applyBackgroundProfileChange(auto, { gpaText: "3.8", undergradTier: "985", englishLevel: "cet6_550", highlights: ["科研"] });
  assert.deepEqual(unchanged.automaticGoal, auto.automaticGoal);
  for (const key of ["targetMajorQuery", "degreePreference", "mathPreference"] as const) assert.equal(unchanged[key], auto[key]);
  const autoChanged = applyBackgroundProfileChange(auto, { undergradMajor: "临床医学" });
  assert.notEqual(autoChanged.targetMajorQuery, auto.targetMajorQuery);
  const manual = applyManualProfileChange(auto, { targetMajorQuery: "081200 计算机科学与技术", degreePreference: "academic", mathPreference: "hardcore_math1_408" });
  assert.equal(applyBackgroundProfileChange(manual, { undergradSchool: "南京大学" }).targetMajorQuery, manual.targetMajorQuery);
  assert.equal(applyBackgroundProfileChange(manual, { undergradMajor: " 会计学 " }).targetMajorQuery, manual.targetMajorQuery);
  const manualChanged = applyBackgroundProfileChange(manual, { undergradMajor: "临床医学" });
  assert.deepEqual(manualChanged, autoChanged);
  const old = { ...profile, undergradMajor: "法学", targetMajorQuery: "140100 集成电路科学与工程", mathPreference: "avoid_math" as const };
  assert.equal(applyBackgroundProfileChange(old, { undergradMajor: "会计" }).targetMajorQuery, auto.targetMajorQuery);
});

test("跨考模式和旧档自动联动，切换时目标、学位、考纲和首张推荐卡一致", () => {
  const initial = applyBackgroundProfileChange(createEmptyStudyState().userProfile, { undergradMajor: "软件工程" });
  const cross = applyBackgroundProfileChange(initial, { crossMajorMode: "cross" });
  const details = deriveStep2FromProfile(cross);
  assert.notEqual(cross.targetMajorQuery, initial.targetMajorQuery);
  assert.equal(cross.targetMajorQuery, details.suggestedGroups[0].query);
  assert.equal(cross.degreePreference, details.suggestedGroups[0].recommendedDegree);
  assert.equal(cross.mathPreference, details.suggestedGroups[0].recommendedMath);
  assert.deepEqual(deriveStep2FromProfile(cross, false).suggestedGroups.map(g => g.examBrief),
    details.suggestedGroups.map(g => g.examBrief));

  const pinned = applyManualProfileChange(initial, { targetMajorQuery: "081200 计算机科学与技术" });
  assert.deepEqual(applyBackgroundProfileChange(pinned, { crossMajorMode: "cross" }), cross);
  const old = { ...initial, automaticGoal: undefined };
  const changed = applyBackgroundProfileChange(old, { undergradMajor: "能源与动力工程" });
  assert.match(changed.targetMajorQuery, /085802/);
  assert.equal(applyBackgroundProfileChange(changed, { undergradMajor: "软件工程" }).targetMajorQuery, initial.targetMajorQuery);
});

test("本地择校按指定的六位代码匹配，院校不足时不混入其他专业和 408", async () => {
  const state = createEmptyStudyState();
  const recommend = (targetMajorQuery: string) => generateSchoolRecommendations({
    ...state, preferAi: false,
    profile: { ...state.userProfile, targetMajorQuery, mathPreference: "hardcore_math1_408" },
  });
  const control = await recommend("085406 控制工程");
  assert.ok(control.recommendations.length > 0);
  assert.ok(control.recommendations.every(r => r.majorCode === "085406" && !r.examMajor.includes("408")));
  const sparse = await recommend("080700 动力工程及工程热物理");
  assert.ok(sparse.recommendations.length > 0);
  assert.ok(sparse.recommendations.every(r => r.majorCode === "080700" && !r.examMajor.includes("408")));
  const missing = await recommend("999999 不存在的专业");
  assert.equal(missing.recommendations.length, 0);
  assert.match(missing.warnings.join(""), /999999/);
});

test("跨页搜索使用显式院校，手动可清除或重选主目标", () => {
  const query = (explicit: string | undefined, includeGoal: boolean) => buildExamSearchQuery({
    subject: "199 管理类综合能力", schoolName: resolveSearchSchool(explicit, includeGoal, "浙江大学"),
    category: "past_paper", yearRange: "all", onlyTrusted: false, preferPdf: false,
  }, "github");
  assert.match(query(" 南京大学 ", false), /^南京大学 199/);
  assert.match(query(" 南京大学 ", true), /^南京大学 199/);
  assert.doesNotMatch(query("", true), /浙江大学/);
  assert.doesNotMatch(query(undefined, false), /浙江大学|南京大学/);
  assert.match(query(undefined, true), /^浙江大学 199/);
});

test("首页与复试共享当前 2/3/4 科、0 分、更新、清空及旧档兼容", () => {
  const legacy = { ...createEmptyStudyState().retestPrep, politicsScore: 70, englishScore: 71, pro1Score: 140, pro2Score: 142 };
  for (const [code, count] of [["125300", 2], ["060200", 3], ["085404", 4]] as const) {
    const major = targetMajor(code);
    const context = resolveRetestContext([], "", "", major);
    const { scheme, effectiveDisciplineKey } = context;
    assert.equal(scheme.length, count);
    const keys = scheme.map(examSubjectKey);
    const stored = saveRetestSchemeScores(legacy, scheme, Object.fromEntries(keys.map((key) => [key, 0])));
    const scores = getRetestScoreRows(stored, scheme);
    assert.deepEqual(summarizeRetestScores(scores), { allEntered: true, totalScore: 0 });
    assert.equal(evaluatePreliminaryScore({ scores, disciplineKey: effectiveDisciplineKey }).totalScore, 0);

    const updated = saveRetestSchemeScores(stored, scheme, { [keys[0]]: 20 });
    assert.equal(summarizeRetestScores(getRetestScoreRows(updated, scheme)).totalScore, 20);
    const cleared = saveRetestSchemeScores(updated, scheme, { [keys[0]]: null });
    assert.equal(getRetestScoreRows(cleared, scheme)[0].score, null);
    assert.deepEqual(summarizeRetestScores(getRetestScoreRows(cleared, scheme)), { allEntered: false, totalScore: 0 });
  }
  const legacyScheme = resolveRetestContext([], "", "").scheme;
  assert.deepEqual(summarizeRetestScores(getRetestScoreRows(legacy, legacyScheme)), { allEntered: true, totalScore: 423 });
});

test("三校 055101 精确档案及旧档重复 211 均构建独立 101、211、357、448", () => {
  for (const name of ["北京外国语大学", "上海外国语大学", "广东外语外贸大学"]) {
    const exact = getUniversityMajorRecords(name).find((row) => row.majorCode === "055101")!;
    assert.equal(exact.isExact, true, name);
    const clean = buildMajorExamScheme({ ...exact, code: exact.majorCode });
    assert.deepEqual(clean.map((paper) => paper.code), ["101", "211", "357", "448"], name);
    const old = buildMajorExamScheme({
      ...exact, code: exact.majorCode,
      examMajor: `101 政治 + 211 翻译硕士英语 + ${exact.examMajor}`,
    });
    assert.deepEqual(old.map((paper) => paper.code), ["101", "211", "357", "448"]);
    assert.deepEqual(old.map((paper) => paper.fullScore), [100, 100, 150, 150]);
    assert.equal(new Set(old.map(examSubjectKey)).size, 4);
  }
});

test("125800 按 300 分制识别但不套用其他管理类国家线", () => {
  const context = resolveRetestContext([], "", "", targetMajor("125800"));
  assert.deepEqual(context.scheme.map((paper) => [paper.code, paper.fullScore]), [["204", 100], ["199", 200]]);
  assert.equal(context.effectiveDisciplineKey, "1258");
  assert.equal(resolveScoreLineKey("125800", context.scheme, "1251"), "1258");
  const manual = resolveRetestContext([], "085404 人工智能方向", "1258");
  assert.deepEqual(manual.scheme.map((paper) => paper.fullScore), [100, 200]);
  assert.equal(manual.effectiveDisciplineKey, "1258");
  assert.equal(getNationalScoreLine("1258"), undefined);
  const result = evaluatePreliminaryScore({
    disciplineKey: "1258",
    scores: context.scheme.map((paper) => ({ ...paper, score: paper.fullScore })),
  });
  assert.equal(result.level, "unavailable");
  assert.match(result.advice, /未单列.*核查/);
});

test("对应实考满分使用官方原值或 100 分线比例参考，保留历史双业务课", () => {
  const line = getNationalScoreLine("14")!;
  assert.deepEqual(getSingleSubjectThreshold(line, 100, "A"), { score: 35, official: true });
  assert.deepEqual(getSingleSubjectThreshold(line, 150, "A"), { score: 53, official: true });
  assert.deepEqual(getSingleSubjectThreshold(line, 300, "A"), { score: 105, official: false });
  assert.deepEqual(getSingleSubjectThreshold(line, 300, "B"), { score: 96, official: false });
  assert.deepEqual(getSingleSubjectThreshold(getNationalScoreLine("06")!, 150, "A"), { score: 68, official: false });
  assert.deepEqual(getSingleSubjectThreshold(getNationalScoreLine("0651")!, 300, "A"), { score: 135, official: true });
  assert.deepEqual(getSingleSubjectThreshold(getNationalScoreLine("1253")!, 200, "B"), { score: 92, official: true });
  for (const code of ["145100", "145101"]) {
    const major = code === "145100" ? targetMajor(code) : targetMajor(code, {
      examPolitics: "101 政治", examEnglish: "204 英语二", examMath: "—", examMajor: "348 文博综合",
    });
    const scheme = buildMajorExamScheme(major);
    assert.deepEqual(scheme.map((paper) => [paper.code, paper.fullScore]), [["101", 100], ["204", 100], ["348", 300]]);
    const scores = scheme.map((paper) => ({ ...paper, score: paper.fullScore === 300 ? 104 : 90 }));
    const below = evaluatePreliminaryScore({ disciplineKey: "14", scores });
    assert.equal(below.passAreaA, false);
    assert.match(below.singleIssuesA[0], /折算参考.*105/);
    scores[2].score = 105;
    assert.equal(evaluatePreliminaryScore({ disciplineKey: "14", scores }).passAreaA, true);
  }

  for (const code of ["060102", "060104", "060105", "060204", "060205", "060303", "145101"]) {
    const scheme = buildMajorExamScheme(targetMajor(code));
    assert.deepEqual(scheme.map((paper) => paper.fullScore), [100, 100, 150, 150], code);
    assert.equal(scheme[2].category, "专业课");
    assert.equal(scheme[3].category, "专业课");
    assert.notEqual(scheme[2].name, scheme[3].name);
  }
  for (const code of ["306", "307", "308", "311", "312", "313", "346", "347", "348", "349", "350", "352", "353"]) {
    const raw = `${code} 综合`;
    assert.equal(inferMajorFullScore(raw), 300);
    assert.equal(buildMajorExamScheme(targetMajor("040100", { examMath: "—", examMajor: raw }))[2].fullScore, 300);
  }
});

test("无主目标的手选科类按本身代表考纲，转回教育专硕或工学恢复四科", () => {
  const unrelated = "085404 人工智能方向";
  for (const [key, paperCode] of [["06", "313"], ["10", "306"], ["105", "349"], ["0452", "346"]]) {
    const context = resolveRetestContext([], unrelated, key);
    assert.equal(context.effectiveDisciplineKey, key);
    assert.deepEqual(context.scheme.map((paper) => paper.fullScore), [100, 100, 300]);
    assert.equal(context.scheme[2].code, paperCode);
  }
  for (const key of ["0451", "08"]) {
    const subjects = syncSubjectsForMajor(targetMajor("060200"), []).subjects;
    assert.deepEqual(resolveRetestContext(subjects, "060200 中国史", key).scheme.map((paper) => paper.fullScore),
      [100, 100, 150, 150]);
  }
  assert.deepEqual(parseRetestTarget(unrelated), { code: "085404", name: "人工智能方向", degreeType: "专硕" });
  assert.equal(parseRetestTarget("1401z1 交叉方向").code, "1401Z1");
  assert.equal(parseRetestTarget("1401z1 交叉方向").name, "交叉方向");
});

test("主目标推荐书单沿实际导入参数保留 396、数一、英一与不考数学", () => {
  for (const [math, expected] of [["396 经济类综合能力", /396/], ["301 数学（一）", /数一真题/], ["—（不考数学）", null]] as const) {
    const major = targetMajor("025100", {
      degreeType: "专硕", examEnglish: "201 英语（一）", examPolitics: "101 政治",
      examMath: math, examMajor: math.startsWith("—") ? "431 金融学综合 + 801 经济史" : "431 金融学综合",
      referenceBooks: "《自定义专业课指定教材》",
    });
    const params = getGoalMaterialParameters("测试大学", major);
    assert.equal(params.examMath, math);
    assert.equal(params.examMajor, major.examMajor);
    assert.equal(params.examPolitics, "101 政治");
    assert.equal(params.examEnglish, "201 英语（一）");
    assert.equal(params.degreeType, "专硕");
    const items = buildStudyMaterialsFromMajor({ ...params, existingMaterials: [] });
    assert.ok(items.some((item) => item.title.includes("自定义专业课指定教材")));
    assert.ok(items.some((item) => item.subjectCategory === "英语" && /英一|英语一|英语（一）/.test(item.title)));
    if (expected) assert.ok(items.some((item) => expected.test(item.title)), math);
    else assert.ok(items.every((item) => item.subjectCategory !== "数学"));
    assert.ok(items.every((item) => !/英语二|英二|英语（二）/.test(item.title)));
  }
});

test("无当前科目时只按自命题代码和名称折算阶段测验", () => {
  const scheme = buildMajorExamScheme(targetMajor("035101", {
    examMath: "701 中国法制史", examMajor: "801 法理学基础",
  }));
  const papers = [
    examPaper({ id: "matching", paperName: "801 法理学基础 阶段小测", fullScore: 100, score: 70 }),
    examPaper({ id: "wrong", date: "2026-10-05", paperName: "801 刑法总论 新阶段小测", fullScore: 100, score: 89 }),
  ];
  assert.deepEqual(latestRetestExamScores(aggregateExamScores([], papers), scheme)?.scores, {
    [examSubjectKey(scheme[3])]: 105,
  });
});

test("复位画像重新允许联动，旧初试标题迁移保留完成态", () => {
  const profile = applyManualProfileChange(
    applyBackgroundProfileChange(createEmptyStudyState().userProfile, { undergradMajor: "会计学" }),
    { targetMajorQuery: "085404 人工智能方向", mathPreference: "hardcore_math1_408" },
  );
  const reset = resetProfileGoalToAutomatic(profile);
  assert.deepEqual(reset.manualGoalFields, []);
  assert.equal(reset.targetMajorQuery, reset.automaticGoal?.targetMajorQuery);
  assert.notEqual(applyBackgroundProfileChange(reset, { undergradMajor: "临床医学" }).targetMajorQuery, reset.targetMajorQuery);
  const milestones = syncExamMilestones({ label: "2028 考研", date: "2027-12-18" }, [{
    id: "old", title: "全国硕士研究生招生初试（两天四科）", date: "2026-12-19", category: "官方节点", completed: false, done: true, note: "",
  }]);
  assert.equal(milestones.find((item) => item.id === "old")?.date, "2027-12-18");
  assert.equal(milestones.find((item) => item.id === "old")?.completed, true);
  assert.ok(!milestones.some((item) => item.id === "ms-6"));
});

test("科目码限定格式，并遍历内置专业和精确档案检查方案身份唯一", () => {
  for (const name of ["GIS 地理信息系统", "MBA 概论", "2026 备考大纲", "101思想政治", "abc 自命题"]) {
    assert.deepEqual(splitExamSubject(name, "fallback"), { code: "fallback", name });
  }
  assert.deepEqual(splitExamSubject("8xx：综合业务课", ""), { code: "8XX", name: "综合业务课" });
  assert.deepEqual(splitExamSubject("357 英语翻译基础", ""), { code: "357", name: "英语翻译基础" });
  const check = (input: Parameters<typeof buildMajorExamScheme>[0]) => {
    const scheme = buildMajorExamScheme(input);
    assert.equal(scheme.length, new Set(scheme.map(examSubjectKey)).size, input.code);
    const full = scheme.reduce((sum, paper) => sum + paper.fullScore, 0);
    assert.ok(full === 300 || full === 500, input.code);
    assert.ok(scheme.every((paper) => paper.name.trim()), input.code);
  };
  assert.ok(FLAT_MAJOR_DIRECTORY.length >= 833);
  for (const item of FLAT_MAJOR_DIRECTORY) check(targetMajor(item.code));
  const exact = CHINA_UNIVERSITY_CATALOG.flatMap((school) => getUniversityMajorRecords(school.schoolCode)).filter((row) => row.isExact);
  assert.equal(exact.length, getUniversityMajorDbStats().exactRecordCount);
  assert.ok(exact.length >= 417);
  for (const row of exact) check({ ...row, code: row.majorCode });
});

test("综合大学目录覆盖有限时保留 01/09/11，明确单科院校才按门类排除", () => {
  const medical = [{ majorCode: "100201", majorName: "内科学", isExact: true }];
  for (const code of ["010101", "090100", "110100"]) {
    assert.equal(verifyAdjustmentMajor({ code }, medical, "comprehensive")?.rank, 0);
    assert.equal(verifyAdjustmentMajor({ code }, medical, "regional")?.rank, 0);
  }
  assert.equal(verifyAdjustmentMajor({ code: "010101" }, medical, "medical"), null);
  assert.equal(verifyAdjustmentMajor({ code: "100201" }, medical, "medical")?.rank, 4);
  const sports = [{ majorCode: "045201", majorName: "体育教学", isExact: true }];
  assert.equal(verifyAdjustmentMajor({ code: "090100" }, sports, "sport"), null);
});

test("命令搜索支持旧名称、全角字符和多关键词，优先匹配完整标题", () => {
  const items = [
    { group: "目标院校", title: "示例学校", subtitle: "计算机 408", keywords: "数学" },
    { group: "学习资料", title: "408", subtitle: "数学", keywords: "计算机" },
    { group: "快捷操作", title: "真题与模考台账", subtitle: "成绩", keywords: "历年真题台账" },
  ];
  assert.deepEqual(filterCommandItems(items, "４０８"), [items[1], items[0]]);
  assert.deepEqual(filterCommandItems(items, "历年真题台账"), [items[2]]);
  assert.deepEqual(filterCommandItems(items, "计算机   学校"), [items[0]]);
});

test("命令面板使用全国学校与标准专业代码，支持别名、数字前缀及每组截断", () => {
  assert.equal(CHINA_UNIVERSITY_CATALOG.length, 573);
  assert.equal(FLAT_MAJOR_DIRECTORY.length, 834);
  assert.deepEqual(searchCommandPaletteDirectory("大"), { schools: [], majors: [] });
  assert.deepEqual(searchCommandPaletteDirectory("  "), { schools: [], majors: [] });
  assert.ok(searchCommandPaletteDirectory("pku").schools.some((school) => school.name === "北京大学"));
  assert.equal(searchCommandPaletteDirectory("10001").schools[0]?.name, "北京大学");
  assert.equal(searchCommandPaletteDirectory("081200").majors[0]?.name, "计算机科学与技术（一级学科）");
  const schools = searchCommandPaletteDirectory("大学").schools;
  assert.equal(schools.length, 6);
  const majors = searchCommandPaletteDirectory("０").majors;
  assert.equal(majors.length, 6);
  assert.ok(majors.every((major) => major.code.startsWith("0")));
});

test("命令面板匹配数字统考科目，并优先显示去重后的标准专业代码前缀", () => {
  for (const examCode of ["408", "431", "199", "306"]) {
    const { majors } = searchCommandPaletteDirectory(examCode);
    assert.ok(majors.length > 0 && majors.length <= 6, examCode);
    assert.equal(new Set(majors.map((major) => major.code)).size, majors.length, examCode);
    assert.ok(majors.some((major) => major.examPattern.includes(examCode)), examCode);
  }

  const { majors } = searchCommandPaletteDirectory("0854");
  assert.equal(majors.length, 6);
  assert.deepEqual(majors.map((major) => major.code), ["085400", "085401", "085402", "085403", "085404", "085405"]);
  assert.deepEqual(searchCommandPaletteDirectory("４３１").majors, searchCommandPaletteDirectory("431").majors);
});

test("院校对比专业选择独立并从同一个专业取最新招生数据", () => {
  const school = SEED_UNIVERSITIES.find((item) => item.majors.some((major) => major.stats.length > 0))!;
  const original = school.majors.find((major) => major.stats.length > 0)!;
  const older = { ...original.stats[0], year: 2023, retestScore: 310 };
  const newer = { ...older, year: 2025, retestScore: 385, applyAdmitRatio: "6:1" };
  const other = { ...original, id: "other", examMajor: "408", tuition: "9000 元", duration: "3 年", stats: [older, newer] };
  const university = { ...school, majors: [original, other] };

  assert.equal(selectUniversityComparisonMajor(university).major, original);
  assert.equal(selectUniversityComparisonMajor(university, "deleted").major, original);
  assert.deepEqual(selectUniversityComparisonMajor(university, "other"), { major: other, latestStat: newer });
  assert.deepEqual(selectUniversityComparisonMajor({ ...university, majors: [] }, "other"), { major: null, latestStat: null });
  assert.deepEqual(selectUniversityComparisonMajor({ ...university, majors: [{ ...other, stats: [] }] }).latestStat, null);
  assert.equal(other.stats[0], older);
});

test("章节重命名去除空白并保留章节状态、备注和 ID", () => {
  const subject = createSeedStudyState(SEED_UNIVERSITIES).subjects.find((item) => item.topics.length > 0)!;
  const topic = subject.topics[0];
  assert.equal(renameSubjectTopic(subject, topic.id, "　 "), subject);
  assert.equal(renameSubjectTopic(subject, "missing", "新章节"), subject);
  assert.equal(renameSubjectTopic(subject, topic.id, topic.title), subject);
  const renamed = renameSubjectTopic(subject, topic.id, "  新章节 ");
  assert.deepEqual(renamed.topics[0], { ...topic, title: "新章节" });
  assert.notEqual(subject.topics[0].title, renamed.topics[0].title);
  assert.equal(subject.topics[1], renamed.topics[1]);
});

test("桌面导出保留取消，透传写入错误并可重试", async (t) => {
  const expected = new Error("无法保存导出文件：目录不可写");
  const results = [null, expected, "自定义.JSON"];
  const captured: string[] = [];
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: {
      invoke: async (command: string, payload: Uint8Array) => {
        assert.equal(command, "write_exported_file");
        captured.push(new TextDecoder().decode(payload));
        const result = results.shift();
        if (result instanceof Error) throw result;
        return result;
      },
    },
  });

  await assert.rejects(nativeSaveFile("wrong.sh", "x"), /扩展名/);
  await assert.rejects(nativeSaveFile("bad/name.json", "x"), /扩展名/);
  const pending = nativeSaveFile("试卷.PDF", new TextEncoder().encode("%PDF-test"));
  await assert.rejects(nativeSaveFile("parallel.json", "x"), /已有保存对话框/);
  assert.deepEqual(await pending, { status: "cancelled" });
  await assert.rejects(nativeSaveFile("题库.json", "{}"), (error) => error === expected);
  assert.deepEqual(await nativeSaveFile("题库.json", "{}"), { status: "saved", fileName: "自定义.JSON" });
  assert.deepEqual(captured, ["试卷.PDF\u0000%PDF-test", "题库.json\u0000{}", "题库.json\u0000{}"]);
});

test("Web 导出使用浏览器下载并回收对象 URL", async (t) => {
  const actions: string[] = [];
  const anchor = {
    href: "",
    download: "",
    click() { actions.push(`click ${this.download} ${this.href}`); },
    remove() { actions.push("remove"); },
  };
  const create = t.mock.method(URL, "createObjectURL", () => "blob:test");
  const revoke = t.mock.method(URL, "revokeObjectURL", () => actions.push("revoke"));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  withGlobals(t, {
    window: {},
    document: {
      createElement(tag: string) {
        assert.equal(tag, "a");
        return anchor;
      },
      body: { appendChild: () => actions.push("append") },
    },
  });
  assert.deepEqual(await nativeSaveFile("备份.json", "{}"), { status: "saved", fileName: "备份.json" });
  const blob = create.mock.calls[0].arguments[0] as Blob;
  assert.equal(blob.type, "application/json;charset=utf-8");
  assert.equal(await blob.text(), "{}");
  assert.deepEqual(actions, ["append", "click 备份.json blob:test", "remove"]);
  t.mock.timers.tick(10_000);
  assert.equal(revoke.mock.calls[0].arguments[0], "blob:test");
});

const planningDate = "2026-12-04";
const planId = (prefix = "plan") => {
  let index = 0;
  return () => prefix + "-" + ++index;
};

function planningTask(id: string, overrides: Partial<ScheduleTask> = {}): ScheduleTask {
  return { id, date: planningDate, title: id, subjectCategory: "数学",
    priority: "high", completed: false, estimatedMinutes: 45, note: "", ...overrides };
}

function planningBlock(id: string, startTime: string, endTime: string, overrides: Partial<DailyTimeBlock> = {}): DailyTimeBlock {
  return { id, date: planningDate, title: id, startTime, endTime, subjectCategory: "数学",
    source: "manual", completed: false, note: "", ...overrides };
}

test("周视图只移动未完成且未绑定的待办，保留原内容和时间块", () => {
  const state = {
    tasks: [planningTask("open"), planningTask("done", { completed: true }), planningTask("linked")],
    dailyBlocks: [planningBlock("block", "09:00", "10:00", { linkedTaskId: "linked" })],
  };
  const tomorrow = shiftPlanningDate(planningDate, 1);
  for (const id of ["missing", "linked", "done"]) assert.equal(movePendingTask(state, id, tomorrow), state);
  assert.equal(movePendingTask(state, "open", "2026-02-30"), state);
  const next = movePendingTask(state, "open", tomorrow);
  assert.deepEqual(next.tasks[0], { ...state.tasks[0], date: tomorrow });
  assert.equal(state.tasks[0].date, planningDate);
  assert.equal(next.dailyBlocks, state.dailyBlocks);
});

test("逾期任务按优先级分摊，考虑已有负担并避开初试及绑定任务", () => {
  const date = shiftPlanningDate(planningDate, -1);
  const tomorrow = shiftPlanningDate(planningDate, 1);
  const tasks = [
    planningTask("low", { date, priority: "low" }),
    planningTask("high", { date, estimatedMinutes: 90 }),
    planningTask("linked", { date }),
    planningTask("done", { date, completed: true }),
    planningTask("today", { estimatedMinutes: 20 }),
  ];
  const dailyBlocks = [planningBlock("b", "08:00", "09:00", { linkedTaskId: "linked" })];
  const plan = (days: number) => buildPlanningContext({ tasks, subjects: [], dailyBlocks,
    examTarget: { label: "初试", date: shiftPlanningDate(planningDate, days) } }, planningDate);
  assert.deepEqual(spreadOverdue(plan(2), dailyBlocks).map((day) =>
    [day.date, day.minutes, day.tasks.map((task) => task.id)]), [
    [planningDate, 125, ["low"]], [tomorrow, 90, ["high"]],
  ]);
  assert.deepEqual(spreadOverdue(plan(0), dailyBlocks), []);
  assert.equal(spreadOverdue(plan(1), dailyBlocks)[0].tasks.length, 2);
});

test("专注日历跨年连续超过 30 天，不重复累计当日记录，不把昨日时长计入今天", () => {
  const today = "2027-01-01";
  const history = Object.fromEntries(Array.from({ length: 93 }, (_, i) => [shiftPlanningDate(today, -i - 1), 10]));
  const stats = { todayDate: "2026-12-31", todayMinutes: 15, totalSessions: 100, totalMinutes: 1000 };
  const calendar = focusCalendar(today, history, stats);
  assert.equal(calendar.streak, 93);
  assert.equal(calendar.days.length, 84);
  assert.deepEqual(calendar.days.at(-1), { date: today, minutes: 0 });
  assert.equal(calendar.last7DaysMin, 65);
  const active = focusCalendar(today, { ...history, [today]: 20 }, { ...stats, todayDate: today });
  assert.equal(active.streak, 94);
  assert.equal(active.last7DaysMin, 80);
  assert.equal(focusCalendar(today, { ...history, "2026-12-30": 0 }, stats).streak, 1);
});

function planningRequest(overrides: Partial<DailyScheduleRequest> = {}): DailyScheduleRequest {
  return { date: planningDate, wakeTime: "07:30", sleepTime: "23:00", lunchBreakStart: "12:15", lunchBreakEnd: "13:45",
    intensity: "balanced", userNote: "", subjects: [], tasks: [], ...overrides };
}

function assertNonOverlapping(blocks: DailyTimeBlock[]) {
  for (const [index, block] of blocks.entries()) {
    assert.ok(blocks.slice(index + 1).every((other) =>
      other.date !== block.date || !overlaps(blockRange(block), blockRange(other))));
  }
}

test("时间块与待办 1:1 和 1:N 双向完成、取消和删除清关联", () => {
  const one = planningBlock("first", "08:00", "09:00", { linkedTaskId: "task" });
  const two = planningBlock("second", "09:10", "10:10", { linkedTaskId: "task" });
  const task = planningTask("task");
  const start = { tasks: [task], dailyBlocks: [one] };
  const single = setBlockCompleted(start, one.id);
  assert.equal(single.tasks[0].completed, true);
  assert.equal(setBlockCompleted(single, one.id).tasks[0].completed, false);
  assert.equal(setTaskCompleted(start, task.id).dailyBlocks[0].completed, true);
  const multiple = { ...start, dailyBlocks: [one, two] };
  const partly = setBlockCompleted(multiple, one.id);
  assert.equal(partly.tasks[0].completed, false);
  const done = setBlockCompleted(partly, two.id);
  assert.equal(done.tasks[0].completed, true);
  assert.equal(setBlockCompleted(done, two.id).tasks[0].completed, false);
  assert.deepEqual(setTaskCompleted(done, task.id).dailyBlocks.map((block) => block.completed), [false, false]);
  assert.deepEqual(setTaskCompleted(multiple, task.id).dailyBlocks.map((block) => block.completed), [true, true]);
  const removed = removeScheduleTask(done, task.id);
  assert.deepEqual(removed.tasks, []);
  assert.deepEqual(removed.dailyBlocks.map((block) => [block.id, block.linkedTaskId, block.completed]),
    [[one.id, undefined, true], [two.id, undefined, true]]);
  assert.equal(updateScheduleBlocks(partly, [partly.dailyBlocks[0]]).tasks[0].completed, true);
  assert.deepEqual(updateScheduleBlocks(partly, []).tasks, [task]);
  assert.deepEqual(multiple.dailyBlocks, [one, two]);
});

test("绑定番茄归零只认领一次，手动完成或已删除仍计专注但跳过打卡", () => {
  const task = planningTask("todo");
  const block = planningBlock("bound", "08:00", "09:00", { linkedTaskId: task.id });
  const binding = { blockId: block.id, title: block.title };
  const focus = { endAt: 2000 };
  const active: { current: typeof focus | null } = { current: focus };
  const initial = { ...createEmptyStudyState([]), tasks: [task], dailyBlocks: [block] };
  assert.equal(claimCompletedPomodoro(active, focus, 1999), false);
  assert.equal(claimCompletedPomodoro(active, { ...focus }, 2000), false);
  assert.equal(claimCompletedPomodoro(active, focus, 2000), true);
  const result = finishFocusSession(initial, 25, "数学", planningDate, binding);
  assert.equal(claimCompletedPomodoro(active, focus, 2100), false);
  assert.equal(result.state.focusStats.totalSessions, 1);
  assert.equal(result.state.focusMinutesBySubject?.数学, 25);
  assert.deepEqual(result.checked, [block.title, task.title]);
  assert.equal(result.state.dailyBlocks[0].completed && result.state.tasks[0].completed, true);
  for (const inactive of [result.state, { ...initial, dailyBlocks: [] }]) {
    const skipped = finishFocusSession(inactive, 25, "数学", planningDate, binding);
    assert.deepEqual(skipped.checked, []);
    assert.equal(skipped.state.dailyBlocks, inactive.dailyBlocks);
    assert.equal(skipped.state.tasks, inactive.tasks);
    assert.equal(skipped.state.focusStats.totalSessions, inactive.focusStats.totalSessions + 1);
  }
});

test("待办一键排期保留未来日期、逾期回今天，避开完成及未完成时段并保证不重复", () => {
  const overdue = planningTask("overdue", { date: "2026-12-01", estimatedMinutes: 0 });
  const tomorrow = planningTask("tomorrow", { date: "2026-12-05", estimatedMinutes: 5 });
  const state = { tasks: [overdue, tomorrow], dailyBlocks: [
    planningBlock("done", "08:00", "09:00", { completed: true }),
    planningBlock("working", "09:55", "11:55"),
    planningBlock("other-day", "08:00", "22:30", { date: "2026-12-06" }),
  ] };
  const created = scheduleTaskInFirstSlot(state, overdue.id, planningDate, planId());
  assert.equal(created.kind, "created");
  if (created.kind !== "created") return;
  assert.deepEqual([created.block.date, created.block.startTime, created.block.endTime, created.block.linkedTaskId],
    [planningDate, "13:55", "14:40", overdue.id]);
  const withLink = { ...state, dailyBlocks: [...state.dailyBlocks, created.block] };
  assert.deepEqual(scheduleTaskInFirstSlot(withLink, overdue.id, planningDate, () => assert.fail("不可重复建块")),
    { kind: "existing", block: created.block });
  const future = scheduleTaskInFirstSlot(state, tomorrow.id, planningDate, planId());
  assert.equal(future.kind === "created" && future.block.date, tomorrow.date);
  assert.equal(future.kind === "created" && blockMinutes(future.block), 15);
  const full = { ...state, dailyBlocks: [...state.dailyBlocks, planningBlock("full", "08:00", "22:30")] };
  assert.deepEqual(scheduleTaskInFirstSlot(full, overdue.id, planningDate, () => assert.fail("满档不可建块")),
    { kind: "full", date: planningDate });
});

test("规划上下文由目标日、真实章节台账、错题、分差、题库覆盖和当天完成分钟组成", () => {
  for (const [days, stage] of [[181, "基础"], [180, "强化"], [91, "强化"], [90, "提升"],
    [31, "提升"], [30, "冲刺"], [-1, "冲刺"]] as const) {
    assert.deepEqual(getPlanningStage(shiftPlanningDate(planningDate, days), planningDate), {
      stage, daysLeft: Math.max(0, days),
    });
  }
  assert.equal(getPlanningStage("2026-02-30", planningDate).daysLeft, null);
  assert.equal(shiftPlanningDate("2027-03-14", 1), "2027-03-15");
  const [first, second] = syncSubjectsForMajor(targetMajor("035101"), []).subjects
    .filter((subject) => subject.category === "专业课").map((subject, index) => ({
      ...subject, targetScore: 115, topics: index ? [{ id: "got", title: "已掌握", status: "mastered" as const, note: "" }] : [
        { id: "todo", title: "下一章", status: "todo" as const, note: "" },
        { id: "doing", title: "当前章", status: "in_progress" as const, note: "" },
        { id: "done", title: "已完成", status: "mastered" as const, note: "" },
      ],
    }));
  const bank = { ...practiceBank(["done", "new"].map((id) => practiceQuestion(id, { subjectCategory: "专业课" }))),
    examSubjectId: first.id, subjectCategory: "专业课" as const };
  const ctx = buildPlanningContext({
    subjects: [first, second], examTarget: { date: "2026-12-20", label: "2027 考研" },
    tasks: [planningTask("old", { date: "2026-12-01" }), planningTask("done", { date: "2026-12-01", completed: true }),
      planningTask("same-day")],
    dailyBlocks: [
      planningBlock("specific", "09:00", "09:45", { subjectCategory: "专业课", subjectId: first.id, completed: true }),
      planningBlock("unassigned", "10:00", "10:30", { subjectCategory: "专业课", completed: true }),
      planningBlock("planned", "11:00", "11:25", { subjectCategory: "专业课", subjectId: second.id }),
    ],
    milestones: [
      { id: "near", title: "准考证", date: "2026-12-18", category: "官方节点", completed: false, note: "" },
      { id: "far", title: "大纲", date: "2026-12-19", category: "官方节点", completed: false, note: "" },
      { id: "done", title: "已办理", date: planningDate, category: "官方节点", completed: false, done: true, note: "" },
    ],
    mistakes: [
      reviewMistake("due", { chapter: "当前章", subjectCategory: "专业课", nextReviewDate: planningDate }),
      reviewMistake("ambiguous", { subjectCategory: "专业课", nextReviewDate: "", updatedAt: "2026-12-01", reviewStage: 1 }),
      reviewMistake("mastered", { mastery: "mastered" }),
      reviewMistake("future", { nextReviewDate: "2026-12-05" }),
    ],
    pastPapers: [
      examPaper({ id: "recent", subjectId: first.id, score: 54, fullScore: 75, date: "2026-12-03" }),
      examPaper({ id: "old", subjectId: first.id, score: 100, date: "2026-11-29" }),
      examPaper({ id: "ambiguous", paperName: "匿名练习卷", date: planningDate }),
    ],
    questionBanks: [bank],
    questionAttempts: { done: { questionId: "done", bankId: bank.id, attemptCount: 1, wrongCount: 1,
      isCorrect: false, updatedAt: planningDate, lastUserAnswer: "B" } },
    materials: [{ id: "mat", title: first.name + " 讲义", subjectCategory: "专业课", type: "教材讲义",
      status: "学习中", progress: 38, starred: false, location: "", tags: [], note: "", updatedAt: planningDate }],
    focusMinutesBySubject: { 专业课: 120 },
  }, planningDate);
  assert.equal(ctx.daysLeft, 16);
  assert.deepEqual(ctx.milestones.map((item) => item.id), ["near"]);
  assert.deepEqual(ctx.days.map((day) => day.date), Array.from({ length: 8 }, (_, index) => shiftPlanningDate(planningDate, index)));
  assert.deepEqual([ctx.days[0].blockMinutes, ctx.days[0].taskCount, ctx.categoryCompletedMinutes.专业课], [100, 1, 75]);
  assert.deepEqual(ctx.overdueTasks.map((item) => item.id), ["old"]);
  assert.deepEqual(ctx.dueMistakes.map((item) => item.id), ["due", "ambiguous"]);
  assert.deepEqual(ctx.dueByReason, { 概念不清: 2 });
  assert.deepEqual(ctx.dueByCategory, { 专业课: 2 });
  const [a, b] = ctx.bySubject;
  assert.deepEqual([a.subject.id, a.nextTopic?.id, a.mastered, a.inProgress, a.todo], [first.id, "doing", 1, 1, 1]);
  assert.deepEqual([a.actualScore, a.scoreGap, a.completedMinutes, a.dueMistakes, a.accuracy, a.unpracticed], [108, 7, 45, 1, 0, 1]);
  assert.equal(a.inProgressMaterials.length, 1);
  assert.deepEqual([b.subject.id, b.maintain, b.actualScore, b.completedMinutes, b.dueMistakes], [second.id, true, null, 0, 0]);
  assert.equal(ctx.focusMinutesBySubject.专业课, 120);
  const management = buildPlanningContext({ subjects: syncSubjectsForMajor(targetMajor("125300"), []).subjects, tasks: [] }, planningDate);
  assert.deepEqual(management.bySubject.map(({ subject }) => subject.code), ["204", "199"]);
});

test("本地排程按实际科目偏好窗口落位，追加与覆盖分别避让，链接当天和高优逾期", () => {
  const subjects = syncSubjectsForMajor(targetMajor("035101"), []).subjects;
  const [politics, english, first, second] = subjects;
  const done = planningBlock("done", "08:00", "08:25", { completed: true });
  const pending = planningBlock("pending", "14:00", "15:30", { linkedTaskId: "assigned" });
  const existingElsewhere = planningBlock("elsewhere", "13:00", "13:45", { date: "2026-12-05", linkedTaskId: "linked-future" });
  const request = planningRequest({
    subjects, intensity: "light", examTarget: { date: "2027-07-01", label: "初试" },
    dailyBlocks: [done, pending, existingElsewhere], applyMode: "append",
    tasks: [planningTask("assigned"), planningTask("linked-future"), planningTask("today-task", { subjectCategory: "通用" }),
      planningTask("overdue-a", { date: "2026-11-01", estimatedMinutes: 20 }),
      planningTask("overdue-b", { date: "2026-11-02", estimatedMinutes: 20 }),
      planningTask("overdue-c", { date: "2026-11-03", estimatedMinutes: 20 }),
      planningTask("overdue-low", { date: "2026-11-01", priority: "low", estimatedMinutes: 20 })],
  });
  const appended = buildLocalDailySchedule(request).blocks;
  assertNonOverlapping([...request.dailyBlocks!, ...appended]);
  assert.deepEqual(new Set(appended.flatMap((block) => block.linkedTaskId ? [block.linkedTaskId] : [])),
    new Set(["today-task", "overdue-a", "overdue-b", "overdue-c"]));
  assert.ok(appended.find((b) => b.subjectId === english.id)!.startTime < "12:00");
  assert.ok(appended.find((b) => b.subjectId === politics.id)!.startTime >= "19:00");
  assert.ok(appended.find((b) => b.subjectId === first.id)!.startTime >= "15:40");
  assert.ok(appended.some((b) => b.subjectId === second.id));
  assert.ok(appended.every((b) => !b.title.includes("错题")));
  const replaced = buildLocalDailySchedule({ ...request, applyMode: "replace_uncompleted",
    mistakes: [reviewMistake("actual", { nextReviewDate: planningDate, subjectCategory: "专业课" })] }).blocks;
  assertNonOverlapping([done, ...replaced]);
  assert.ok(replaced.some((b) => b.linkedTaskId === "assigned"));
  assert.match(replaced.find((b) => b.title.includes("到期错题"))!.note, /专业课 1 道/);
  const withCompletedEnglish = buildLocalDailySchedule({ ...request, dailyBlocks: [
    planningBlock("eng", "08:00", "10:30", { completed: true, subjectId: english.id, subjectCategory: "英语" }),
  ] }).blocks;
  assert.ok(withCompletedEnglish.every((b) => b.subjectId !== english.id));
  const fallback = buildLocalDailySchedule(planningRequest({ subjects: [politics], sleepTime: "17:30" })).blocks;
  assert.ok(fallback[0].startTime < "18:00");
});

test("模型排程只采纳真实候选编号并在提交时重查最新关联、已完成块和新并发块", async (t) => {
  const task = planningTask("a", { title: "真实任务" });
  const other = planningTask("b", { title: "另一项真实任务" });
  const pending = planningBlock("pending", "11:00", "12:00");
  const request = planningRequest({ tasks: [task, other], dailyBlocks: [pending], applyMode: "replace_uncompleted",
    examTarget: { date: "2026-12-19", label: "合成初试" }, userNote: "14:00-15:00 有事" });
  let prompt = "";
  withGlobals(t, { fetch: async (_url: string, init: { body: string }) => {
    prompt = JSON.parse(init.body).messages[1].content;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ blocks: [
      { ref: "unknown", startTime: "09:45", endTime: "10:30", title: "虚构错题" },
      { ref: "T1", startTime: "08:00", endTime: "08:45" },
      { ref: "T1", startTime: "09:00", endTime: "09:45" },
      { ref: "T2", startTime: "14:00", endTime: "14:45" },
    ] }) } }] }), { status: 200 });
  } });
  const result = await generateDailySchedule(request, {
    enabled: true, apiKey: "", baseUrl: "http://127.0.0.1:19021/v1", providerLabel: "合成", model: "synthetic",
  });
  assert.match(prompt, /合成初试.*冲刺/);
  assert.match(prompt, /T1.*真实任务/);
  assert.equal(result.engine, "ai");
  assert.deepEqual(result.blocks.map((b) => b.linkedTaskId), [task.id, other.id]);
  assert.ok(result.blocks.every((b) => b.title !== "虚构错题" && b.startTime < "14:00"));
  const current = { tasks: [{ ...task, completed: true }, other], dailyBlocks: [
    { ...pending, completed: true },
    planningBlock("concurrent", "09:00", "12:00", { date: "2026-12-05", linkedTaskId: other.id }),
    planningBlock("new", "08:00", "08:30"),
  ] };
  const apply = applyGeneratedSchedule(current, planningDate, result.blocks, "replace_uncompleted",
    dailyScheduleConstraints(request), request.dailyBlocks!);
  assert.equal(apply.added, 0);
  assert.equal(apply.skipped, 2);
  assert.equal(apply.blocks, current.dailyBlocks);
  const changed = { ...current, tasks: [task, other], dailyBlocks: [current.dailyBlocks[2], pending] };
  const partial = applyGeneratedSchedule(changed, planningDate, result.blocks, "replace_uncompleted",
    dailyScheduleConstraints(request), request.dailyBlocks!);
  assert.equal(partial.added, 1);
  assert.equal(partial.blocks[0].id, "new");
  assert.ok(!partial.blocks.some((block) => block.id === "pending"));
  assertNonOverlapping(partial.blocks);
  const fullState = { ...createEmptyStudyState([]), ...changed, examTarget: request.examTarget!,
    tasks: [task, { ...other, title: "生成后改名" }] };
  const stale = applyDailySchedulePreview(fullState, result.blocks, request);
  assert.equal(stale.added, 0);
  assert.equal(stale.blocks, fullState.dailyBlocks);
});

test("三种模板覆盖实际考试结构并绕开已完成块，复制跳过满档且不会把待办跨日复制", () => {
  for (const [code, codes] of [["125300", ["204", "199"]], ["035101", ["101", "201", "398", "498"]],
    ["105100", ["101", "201", "306"]], ["085405", ["101", "204", "302", "408"]]] as const) {
    const major = code === "105100" ? targetMajor(code, { examMath: "不考数学", examMajor: "306 临床医学综合" }) :
      code === "085405" ? targetMajor(code, { examPolitics: "101 思想政治理论", examEnglish: "204 英语二", examMath: "302 数学二", examMajor: "408 计算机学科专业基础" }) :
      targetMajor(code);
    const subjects = syncSubjectsForMajor(major, []).subjects.map((subject) => ({
      ...subject, topics: [{ id: "chapter", title: "优先章", status: "in_progress" as const, note: "" }],
    }));
    const context = buildPlanningContext({ subjects, tasks: [] }, planningDate);
    for (const template of ["intensive", "balanced", "light"] as const) {
      const fixed = planningBlock("fixed", "08:00", "11:50", { completed: true });
      const candidates = buildDailyTemplate(context, template, planId(template));
      assert.deepEqual(new Set(candidates.map((block) => subjects.find((subject) => subject.id === block.subjectId)?.code)), new Set(codes));
      assert.ok(candidates.every((block) => block.title.includes("优先章")));
      const result = replaceWithNearestBlocks([fixed], planningDate, candidates);
      assert.equal(result.blocks[0], fixed);
      assert.ok(result.added > 0);
      assertNonOverlapping(result.blocks);
    }
  }
  const previous = planningBlock("previous", "08:00", "09:00", { date: "2026-12-03", linkedTaskId: "keep", completed: true });
  const fixed = planningBlock("fixed", "08:00", "09:30", { completed: true });
  const copied = copyPreviousSchedule([previous, fixed], planningDate, planId());
  assert.equal(copied.added, 1);
  assert.deepEqual(copied.blocks.slice(0, 2), [previous, fixed]);
  assert.deepEqual([copied.blocks[2].startTime, copied.blocks[2].completed, copied.blocks[2].linkedTaskId], ["09:40", false, undefined]);
  const full = planningBlock("full", "08:00", "22:30", { completed: true });
  const skipped = copyPreviousSchedule([previous, full], planningDate, planId());
  assert.deepEqual([skipped.added, skipped.skipped], [0, 1]);
  assert.deepEqual(skipped.blocks, [previous, full]);
});

test("周计划按真实负载分散、重复生成去重，只有实际到期才安排错题", () => {
  const subjects = syncSubjectsForMajor(targetMajor("125300"), []).subjects;
  const tasks = [planningTask("busy", { date: "2026-12-05", estimatedMinutes: 180 })];
  const data = { subjects, tasks, dailyBlocks: [planningBlock("busy", "08:00", "17:00")] };
  const first = buildWeeklyTasks(buildPlanningContext(data, planningDate), tasks, planId());
  assert.ok(first.every((task) => task.date !== planningDate && task.date !== "2026-12-05"));
  assert.ok(new Set(first.map((task) => task.date)).size > 1);
  assert.ok(first.every((task) => !task.title.includes("错题")));
  const second = buildWeeklyTasks(buildPlanningContext({ ...data, tasks: [...tasks, ...first] }, planningDate),
    [...tasks, ...first], planId());
  assert.deepEqual(second, []);
  const real = buildWeeklyTasks(buildPlanningContext({ ...data, mistakes: [reviewMistake("due", { nextReviewDate: planningDate })] },
    planningDate), tasks, planId());
  assert.match(real.find((task) => task.title.includes("错题"))!.note, /1 道/);
});

test("目标同步的新科目采用目标日期阶段，恢复归档与现有科目保留阶段和进度", () => {
  const management = targetMajor("125300");
  const base = syncSubjectsForMajor(management, [], [], 15, "2027-12-04", planningDate);
  assert.ok(base.subjects.every((subject) => subject.stage === "基础"));
  const [english, comprehensive] = base.subjects;
  const coursework: SubjectItem = { ...comprehensive, stage: "强化",
    topics: comprehensive.topics.map((topic, index) => index === 0 ? { ...topic, status: "mastered" } : topic) };
  const restored = syncSubjectsForMajor(management, [english], [coursework], 15, "2026-12-24", planningDate);
  assert.deepEqual(restored.subjects.map((subject) => subject.stage), ["基础", "强化"]);
  assert.equal(restored.subjects[1].id, coursework.id);
  assert.equal(restored.subjects[1].topics[0].status, "mastered");
  assert.ok(syncSubjectsForMajor(management, [], [], 15, "2027-01-22", planningDate).subjects.every((subject) => subject.stage === "真题"));
});

test("备份、云同步和存储归一化保留待办关联，旧字段缺省有效且错误类型拒绝", () => {
  const task = planningTask("linked", { subjectId: "actual-subject" });
  const newBlock = planningBlock("new", "08:00", "08:45", { linkedTaskId: task.id, subjectId: task.subjectId });
  const legacy = planningBlock("legacy", "09:00", "09:45");
  const state = { ...createEmptyStudyState([]), tasks: [task], dailyBlocks: [newBlock, legacy] };
  const envelope = buildSyncEnvelope([], state, "合成设备");
  const exported = JSON.stringify(envelope);
  const imported = parseSyncPayload(exported)?.workspace;
  assert.deepEqual(imported?.dailyBlocks, [newBlock, legacy]);
  assert.deepEqual(imported?.tasks, [task]);
  const backup = parseBackupImport(JSON.stringify(envelope.workspace));
  assert.equal(backup?.kind, "workspace");
  assert.deepEqual(backup?.kind === "workspace" && backup.workspace.dailyBlocks, [newBlock, legacy]);
  assert.equal(parseSyncPayload(JSON.stringify({ ...envelope, workspace: { ...envelope.workspace,
    dailyBlocks: [{ ...newBlock, linkedTaskId: 12 }] } })), null);
  assert.deepEqual(normalizeStudyState({ ...state, tasks: [] }).dailyBlocks.map((block) => block.linkedTaskId), [undefined, undefined]);
});

test("届次公式与顶栏草稿双向联动使用本地日历", () => {
  const dates = ["2026-12-19", "2027-12-18", "2028-12-23", "2029-12-22"];
  assert.deepEqual([2027, 2028, 2029, 2030].map((year) => defaultExamTarget(year).date), dates);
  assert.equal(defaultExamTarget(1000).date.slice(0, 4), "0999");
  assert.equal(examCohortFromDate(defaultExamTarget(9999).date), 9999);
  assert.equal(examCohortFromDate("2027-02-29"), undefined);
  assert.equal(examCohortFromDate("2028-02-29"), 2029);
  const presets = recentExamTargets(new Date(2026, 11, 4));
  const start = { label: "2027 考研", date: "2026-12-20" };
  const next = cycleExamTarget(start, presets);
  assert.equal(next.date, dates[1]);
  assert.equal(cycleExamTarget({ label: "我的规划", date: dates[2] }, presets).date, dates[0]);
  assert.equal(recentExamTargets(new Date(2026, 11, 20))[0].date, dates[1]);
  assert.equal(editExamTargetLabel(start, "2027 届冲刺").date, start.date);
  assert.equal(editExamTargetLabel(start, "2029 届冲刺").date, dates[2]);
  assert.equal(editExamTargetLabel(start, "参考 2030 页").date, start.date);
  assert.equal(editExamTargetDate(start, dates[3]).label, "2030 考研");
  assert.equal(editExamTargetDate(start, "2028-02-31").label, start.label);
  assert.equal(editExamTargetDate({ ...start, label: "我的计划" }, dates[3]).label, "我的计划");
});

test("九节点按稳定语义迁移，日程编辑官方初试反向更新目标", () => {
  const initial = createEmptyStudyState();
  const old = buildOfficialMilestones(initial.examTarget).map((row, index) => ({
    ...row, id: `ms-official-${officialMilestoneKey(row)}-${row.date.slice(0, 4)}`,
    completed: index === 2,
  }));
  const custom = { ...old[0], id: "custom", title: "考前调整设备", category: "复习里程碑" as const };
  assert.equal(countMissingOfficialMilestones([...old, custom]), 0);
  const merged = syncExamMilestones(defaultExamTarget(2029), [...old, ...initial.milestones, custom]);
  assert.equal(merged.length, 10);
  assert.equal(merged.find((row) => row.id === old[2].id)?.completed, true);
  assert.deepEqual(merged.find((row) => row.id === custom.id), custom);
  const exam = old.find((row) => officialMilestoneKey(row) === "prelim-exam")!;
  const state = { ...initial, milestones: [...old, custom] };
  const date = "2029-12-23";
  const edited = applyMilestoneEdit(state, state.milestones.map((row) => row.id === exam.id ? { ...row, date } : row), exam.id);
  assert.deepEqual(edited.examTarget, { label: "2030 考研", date });
  assert.equal(edited.examMilestoneDate, date);
  assert.match(edited.milestones.find((row) => officialMilestoneKey(row) === "score-release")!.date, /^2030/);
  assert.equal(applyMilestoneEdit(state, state.milestones.map((row) => row.id === custom.id ? { ...row, date } : row), custom.id).examTarget, initial.examTarget);
  assert.match(generateMentorEmailTemplate({ profile: initial.userProfile, examDate: date }), /2030届/);
});

test("目标签名跳过空复试线，科目同步仍保留参考书和院校政策变更", () => {
  const school = SEED_UNIVERSITIES[0];
  const base = school.majors[0];
  const major = { ...base, stats: [{ ...base.stats[0], year: 2025, retestScore: 0 }, { ...base.stats[0], year: 2026, retestScore: null }] };
  assert.equal(getLatestValidRetestScore(major.stats)?.retestScore, 0);
  assert.equal(major.stats[0].year, 2025);
  const signature = computeGoalSignature(school, major);
  assert.notEqual(signature, computeGoalSignature(school, { ...major, name: "改名" }));
  assert.notEqual(signature, computeGoalSignature({ ...school, shortName: "新简称" }, major));
  const state = buildSyncedPlanForGoal({ university: school, major, currentStudyState: createEmptyStudyState(), safetyMargin: 15, regenerateTodayBlocks: false }).nextStudyState;
  const changed = { ...major, examEnglish: "204 英语二" };
  const goal = { ...state.activeGoal!, syncedSubjectSignature: computeGoalSubjectSignature(changed) };
  assert.equal(goalNeedsPlanSync(goal, school, changed), false);
  assert.equal(goalNeedsPlanSync(goal, school, { ...changed, referenceBooks: "新版" }), true);
  assert.equal(goalNeedsPlanSync(goal, { ...school, policy: { ...school.policy, scoreWeight: "调整" } }, changed), true);
});

test("科目编辑按 ID 更新记录，删除归档且保留业务条目与旧评分", () => {
  const base = createSeedStudyState(SEED_UNIVERSITIES);
  const { subjects } = syncSubjectsForMajor(targetMajor("125300"), []);
  const subject = subjects[1];
  const state = { ...base, activeGoal: null, userProfile: { ...base.userProfile, targetMajorQuery: "" }, subjects,
    retestPrep: saveRetestSchemeScores({ ...base.retestPrep, disciplineKey: "" }, subjects, { [examSubjectKey(subject)]: 0 }),
    tasks: [{ ...base.tasks[0], subjectId: subject.id, subjectCategory: subject.category }],
    dailyBlocks: [{ ...base.dailyBlocks[0], subjectId: subject.id, subjectCategory: subject.category }],
    pastPapers: [{ ...base.pastPapers[0], subjectId: subject.id, subjectCategory: subject.category }],
    questionBanks: [{ ...practiceBank([]), examSubjectId: subject.id }],
  };
  const updated = { ...subject, category: "数学" as const, code: "999", name: "自命题综合" };
  const edited = applySubjectChanges(state, [subjects[0], updated]);
  assert.ok([edited.tasks[0], edited.dailyBlocks[0], edited.pastPapers[0]].every((row) => row.subjectCategory === "数学"));
  assert.equal(getRetestSchemeScores(edited.retestPrep, edited.subjects)[examSubjectKey(updated)], 0);
  const removed = applySubjectChanges(edited, [subjects[0]]);
  assert.deepEqual(removed.archivedExamSubjects?.find((row) => row.id === subject.id), updated);
  assert.ok([removed.tasks[0], removed.dailyBlocks[0], removed.pastPapers[0]].every((row) => !row.subjectId));
  assert.equal(removed.questionBanks[0].examSubjectId, undefined);
  assert.equal(resolvePlanningSubject(edited.subjects, "数学", "gone")?.id, subject.id);
  assert.equal(resolveBankExam(edited.subjects, "数学", updated.name, { examSubjectId: "gone" }).subject?.id, subject.id);
});

test("提交重练更新错题，移除错题和题库联结清理并正确统计首页", () => {
  const date = "2026-12-04";
  const base = createSeedStudyState(SEED_UNIVERSITIES);
  const mistake = { ...base.mistakes[0], id: "mistake-r7", mastery: "reviewing" as const, reviewStage: 3, sourceBankId: "practice", sourceQuestionId: "origin" };
  const original = { ...practiceBank([practiceQuestion("origin")]), subjectCategory: "通用" as const };
  const derived = { ...practiceBank([practiceQuestion("derived", { sourceMistakeId: mistake.id })]), id: "derived-pack" };
  const duplicate = { ...original, id: "duplicate" };
  const attempt: QuestionAttempt = { questionId: "origin", bankId: original.id, attemptCount: 1, wrongCount: 1, isCorrect: false, lastUserAnswer: "B", updatedAt: date };
  const state = { ...base, mistakes: [mistake], questionBanks: [original, derived, duplicate], questionAttempts: { origin: attempt, orphan: { ...attempt, questionId: "orphan" } } };
  const mastered = applyQuestionAttempts(state, [{ ...attempt, bankId: derived.id, questionId: "derived", isCorrect: true, updatedAt: `${date}T01:00:00Z` }], date);
  assert.equal(mastered.mistakes[0].mastery, "mastered");
  assert.equal(mastered.mistakes[0].lastReviewedAt, date);
  const missed = applyQuestionAttempts(mastered, [{ ...attempt, updatedAt: `${date}T02:00:00Z` }], date);
  assert.equal(missed.mistakes[0].reviewStage, 0);
  assert.equal(missed.mistakes[0].nextReviewDate, date);
  assert.equal(updateMistakes(missed, [{ ...missed.mistakes[0], mastery: "mastered" }], `${date}T03:00:00Z`).questionAttempts.origin.isCorrect, true);
  const removed = updateMistakes(missed, [], `${date}T03:00:00Z`);
  assert.equal(removed.questionBanks[1].questions.length, 0);
  assert.equal(removed.questionAttempts.derived, undefined);
  assert.equal(removed.questionAttempts.origin.isCorrect, true);
  assert.equal(updateQuestionBanks(removed, [duplicate]).questionAttempts.origin, undefined);
  const metric = buildQuestionAccuracy(removed.questionBanks, { ...removed.questionAttempts, orphan: attempt }).find((row) => row.cat === "通用")!;
  assert.deepEqual([metric.totalQuestions, metric.attempted, metric.correct, metric.coveragePct], [2, 1, 1, 50]);
});

test("未命中导入院校专业清除目标节点，跨门类重置复试口径", () => {
  const school = SEED_UNIVERSITIES[0];
  const previous = buildSyncedPlanForGoal({ university: school, major: targetMajor("081200"), currentStudyState: createEmptyStudyState(), safetyMargin: 15, regenerateTodayBlocks: false }).nextStudyState;
  const chosen = { ...previous, retestPrep: { ...previous.retestPrep, disciplineKey: "08" } };
  const sync = (major: Major) => buildSyncedPlanForGoal({ university: school, major, currentStudyState: chosen, safetyMargin: 15, regenerateTodayBlocks: false }).nextStudyState;
  assert.equal(sync(targetMajor("085404")).retestPrep.disciplineKey, "08");
  assert.equal(sync(targetMajor("125300")).retestPrep.disciplineKey, "");
  assert.equal(reconcileActiveGoal(chosen, [{ ...school, majors: [targetMajor("081200")] }]), chosen);
  const removed = reconcileActiveGoal(chosen, [{ ...school, majors: [] }]);
  assert.equal(removed.activeGoal, null);
  assert.ok(removed.milestones.every((row) => row.id !== "goal-syllabus" && row.id !== "goal-retest"));
});

test("待办编辑更新所有关联块且保留日期，强度按日均投入推荐", () => {
  const base = createSeedStudyState(SEED_UNIVERSITIES);
  const task = base.tasks[0];
  const blocks = base.dailyBlocks.slice(0, 2).map((row) => ({ ...row, linkedTaskId: task.id }));
  const state = editLinkedScheduleTask({ ...base, dailyBlocks: blocks }, { ...task, title: "改题", subjectCategory: "英语", subjectId: "english", note: "先复盘" });
  assert.deepEqual(state.dailyBlocks.map(({ title, subjectId, note, date }) => [title, subjectId, note, date]),
    blocks.map(({ date }) => ["改题", "english", "先复盘", date]));
  assert.deepEqual([5, 6, 9, 10].map(recommendScheduleIntensity), ["light", "balanced", "balanced", "intensive"]);
});

test("调剂区域按诊断推荐 B 区，手动选择优先", () => {
  assert.equal(resolveAdjustmentRegion("adjust_b"), "B区");
  assert.equal(resolveAdjustmentRegion("incomplete"), "all");
  assert.equal(resolveAdjustmentRegion("adjust_b", "A区"), "A区");
  assert.equal(resolveAdjustmentRegion("adjust_b", "all"), "all");
});

test("院校资料独立变更触发主目标同步，旧种子和改名节点沿用官方语义", () => {
  const school = SEED_UNIVERSITIES[0];
  const major = school.majors[0];
  const seed = createSeedStudyState(SEED_UNIVERSITIES);
  const state = buildSyncedPlanForGoal({ university: school, major, currentStudyState: seed, safetyMargin: 15, regenerateTodayBlocks: false }).nextStudyState;
  const goal = state.activeGoal!;
  assert.equal(goalNeedsPlanSync(goal, school, major), false);
  for (const updated of [
    { ...school, name: "改名" },
    { ...school, shortName: "新简称" },
    { ...school, policy: { ...school.policy, scoreWeight: "调整" } },
  ]) {
    assert.equal(updated.majors, school.majors);
    assert.equal(goalNeedsPlanSync(goal, updated, major), true);
  }
  const seedMilestones = seed.milestones.filter((item) => /^(ms-\d+|exam-)/.test(item.id));
  assert.equal(countMissingOfficialMilestones(seedMilestones), 0);
  const renamed = seedMilestones.map((item) => item.id === "ms-6"
    ? { ...item, title: "我的初试提醒", id: "ms-official-prelim-exam-2026" } : item);
  assert.equal(officialMilestoneKey(renamed.find((item) => item.title === "我的初试提醒")!), "prelim-exam");
  assert.equal(countMissingOfficialMilestones(renamed), 0);
});

test("原题与重练题答错后手动攻克，首页和重练口径一致且跳过旧提交", () => {
  const today = "2026-12-04";
  const [t1, t2, t3] = [1, 2, 3].map((hour) => `${today}T0${hour}:00:00Z`);
  const question = practiceQuestion("shared");
  const original = practiceBank([question]);
  const sameTitle = { ...original, id: "other-pack", questions: [question, { ...question, id: "unrelated" }] };
  const mistake = reviewMistake("source", { sourceBankId: original.id, sourceQuestionId: question.id });
  const review = {
    id: "review-major-2", scope: "all-review", title: "重练", subjectCategory: "数学" as const,
    updatedAt: t1, questions: buildMistakeReviewQuestions([mistake], [original, sameTitle]),
  };
  const banks = upsertMistakeReviewBank([original, sameTitle], review).banks;
  const pack = banks[0];
  const wrong = (bankId: string, questionId: string, updatedAt: string): QuestionAttempt => ({
    bankId, questionId, updatedAt, attemptCount: 1, wrongCount: 1, isCorrect: false, lastUserAnswer: "B",
  });
  const originalWrong = wrong(original.id, question.id, t1);
  const derivedWrong = wrong(pack.id, pack.questions[0].id, t2);
  const unrelated = wrong(sameTitle.id, "unrelated", t1);
  const initial = { ...createEmptyStudyState(), questionBanks: banks, mistakes: [mistake], questionAttempts: { unrelated } };
  const first = applyQuestionAttempts(initial, [originalWrong], today);
  const second = applyQuestionAttempts(first, [derivedWrong, derivedWrong], today);
  assert.equal(second.questionAttempts.shared.updatedAt, t2);
  assert.equal(second.questionAttempts.shared.attemptCount, 1);
  assert.equal(second.questionAttempts[derivedWrong.questionId].attemptCount, 1);
  assert.equal(second.mistakes[0].reviewCount, mistake.reviewCount + 2);
  const completed = updateMistakes(second, [{ ...second.mistakes[0], mastery: "mastered" }], t3);
  assert.equal(completed.mistakes.length, 1);
  assert.deepEqual(completed.questionAttempts.shared, { ...originalWrong, isCorrect: true, updatedAt: t3,
    lastAnsweredAt: t1, roundHistory: [{ round: 1, isCorrect: false, answeredAt: t1 }] });
  assert.deepEqual(completed.questionAttempts[derivedWrong.questionId], { ...derivedWrong, isCorrect: true, updatedAt: t3,
    lastAnsweredAt: t2, roundHistory: [{ round: 1, isCorrect: false, answeredAt: t2 }] });
  assert.equal(completed.questionAttempts.unrelated, unrelated);
  assert.equal(selectPracticeQuestions(pack, completed.questionAttempts, "wrong_only").length, 0);
  const metric = buildQuestionAccuracy(banks, completed.questionAttempts, completed.mistakes).find(({ cat }) => cat === "数学")!;
  assert.deepEqual([metric.attempted, metric.correct], [2, 1]);
  const late = applyQuestionAttempts(completed, [derivedWrong, originalWrong], today);
  assert.deepEqual(late.questionAttempts, completed.questionAttempts);
  assert.deepEqual(late.mistakes, completed.mistakes);
  const olderFromAnotherPack = { ...pack, id: "older-pack", questions: [{ ...pack.questions[0], id: "older-copy" }] };
  const withOlder = applyQuestionAttempts({ ...completed, questionBanks: [...banks, olderFromAnotherPack] },
    [wrong(olderFromAnotherPack.id, "older-copy", t2)], today);
  assert.deepEqual(withOlder.questionAttempts.shared, completed.questionAttempts.shared);
  assert.deepEqual(withOlder.mistakes, completed.mistakes);
  const otherSameId = wrong(sameTitle.id, question.id, t2);
  const otherState = { ...second, questionAttempts: { ...second.questionAttempts, shared: otherSameId } };
  assert.equal(updateMistakes(otherState, completed.mistakes, t3).questionAttempts.shared, otherSameId);

  const custom = { ...pack, id: "custom", description: "我的自定义描述" };
  const deleted = updateMistakes({ ...completed, questionBanks: [...banks, custom] }, [], t3);
  assert.equal(deleted.questionBanks[0].description, "从错题本精选 0 道错题生成");
  assert.equal(deleted.questionBanks[3].description, custom.description);
  assert.equal(deleted.questionAttempts[derivedWrong.questionId], undefined);
});

test("首次规划同步保留迁移的估分，修订过标题的目标节点不重复", () => {
  const school = SEED_UNIVERSITIES[0];
  const major = targetMajor("081200");
  const base = createEmptyStudyState();
  const subjects = syncSubjectsForMajor(major, []).subjects.map((subject, index) =>
    index === 0 ? { ...subject, fullScore: subject.fullScore - 10 } : subject);
  const key = examSubjectKey(subjects[0]);
  const prior = {
    ...base, subjects, userProfile: { ...base.userProfile, targetMajorQuery: "" },
    retestPrep: saveRetestSchemeScores({ ...base.retestPrep, disciplineKey: "" }, subjects, { [key]: 83 }),
    milestones: [...base.milestones, ...["goal-syllabus", "goal-retest"].map((id) => ({
      id, title: "自定义标题", date: "2026-12-01", completed: true, category: "复习里程碑" as const, note: "",
    }))],
  };
  const state = buildSyncedPlanForGoal({ university: school, major, currentStudyState: prior, safetyMargin: 15, regenerateTodayBlocks: false }).nextStudyState;
  assert.equal(getRetestSchemeScores(state.retestPrep, state.subjects)[key], 83);
  for (const id of ["goal-syllabus", "goal-retest"]) {
    assert.deepEqual(state.milestones.filter((item) => item.id === id).map((item) => item.completed), [true]);
  }
});

test("备份校验可选同步签名、门类和调剂区域", () => {
  const state = createSeedStudyState(SEED_UNIVERSITIES);
  const read = (activeGoal: unknown, retestPrep: unknown) =>
    parseBackupImport(JSON.stringify({ ...state, universities: SEED_UNIVERSITIES, version: 1, activeGoal, retestPrep }));
  assert.equal(read(state.activeGoal, state.retestPrep)?.kind, "workspace");
  const goal = { ...state.activeGoal, syncedSubjectSignature: "subject", syncedMajorDiscipline: "08" };
  for (const adjustmentRegion of ["all", "A区", "B区"]) {
    const backup = read(goal, { ...state.retestPrep, adjustmentRegion });
    assert.equal(backup?.kind, "workspace");
    if (backup?.kind === "workspace") {
      assert.equal(backup.workspace.retestPrep.adjustmentRegion, adjustmentRegion);
      assert.equal(backup.workspace.activeGoal?.syncedSubjectSignature, "subject");
      assert.equal(backup.workspace.activeGoal?.syncedMajorDiscipline, "08");
    }
  }
  assert.equal(read({ ...goal, syncedSubjectSignature: 12 }, state.retestPrep), null);
  assert.equal(read({ ...goal, syncedMajorDiscipline: {} }, state.retestPrep), null);
  assert.equal(read(goal, { ...state.retestPrep, adjustmentRegion: "C区" }), null);
});

test("统一台账编辑与删除会处理旧记录去重关系，科目迁移只保留一份原始 ID", () => {
  const subjects = ledgerSubjects();
  const [politics, , , major] = subjects;
  major.mockExams = [examMock({ id: "mock-original", sourcePastPaperId: "duplicate", sourceSessionId: "session" })];
  const state = {
    subjects,
    pastPapers: [examPaper({ id: "duplicate", subjectId: major.id, sourceBankId: "bank", sourceSessionId: "session" })],
  };
  const [existing] = aggregateExamScores(state.subjects, state.pastPapers);
  assert.equal(existing.pastPaper?.id, "duplicate");
  const identity = { key: existing.id, id: "new-unneeded", recordedAt: "2026-10-04T00:00:00.000Z" };
  const edit: LedgerDraft = {
    type: "mock", subjectId: politics.id, category: "政治", title: "政治模考",
    date: "2026-10-04", score: 80, fullScore: 100, durationMin: 105, note: "复盘",
  };
  const moved = saveLedgerEntry(state, edit, identity);
  assert.deepEqual(moved.pastPapers, []);
  assert.equal(moved.subjects.find(({ id }) => id === major.id)?.mockExams.length, 0);
  const [movedEntry] = aggregateExamScores(moved.subjects, moved.pastPapers);
  assert.equal(movedEntry.subjectId, politics.id);
  assert.equal(movedEntry.localMock?.id, "mock-original");
  assert.equal(movedEntry.localMock?.sourceBankId, "bank");
  assert.equal(movedEntry.localMock?.sourceSessionId, "session");
  assert.equal(movedEntry.localMock?.sourcePastPaperId, undefined);
  const changedType = saveLedgerEntry(moved, { ...edit, type: "past_paper" }, { ...identity, key: movedEntry.id });
  assert.equal(changedType.pastPapers.length, 1);
  assert.equal(changedType.pastPapers[0].id, "mock-original");
  assert.equal(changedType.pastPapers[0].sourceBankId, "bank");
  assert.equal(aggregateExamScores(changedType.subjects, changedType.pastPapers)[0].source, "past_paper");

  const removed = deleteLedgerEntry(state, existing.id);
  assert.deepEqual(aggregateExamScores(removed.subjects, removed.pastPapers), []);
  assert.equal(state.pastPapers.length, 1);
  assert.equal(major.mockExams.length, 1);
});

test("题库成绩和未匹配历史成绩可编辑和删除，旧来源与录入时间随记录保留", () => {
  const subjects = ledgerSubjects();
  const state = normalizeStudyState({
    subjects,
    pastPapers: [
      examPaper({ id: "bank-paper", paperName: "整卷 · 专项题库", sourceBankId: "bank-123", sourceSessionId: "session-123",
        year: 2024, round: "二刷", recordedAt: "2026-10-03T00:00:00.000Z" }),
      examPaper({ id: "unmatched", paperName: "历史自命题", subjectCategory: "其他", fullScore: 300 }),
    ],
  });
  const original = aggregateExamScores(state.subjects, state.pastPapers);
  assert.equal(original.find(({ id }) => id === "paper:unmatched")?.subjectId, null);
  const draft: LedgerDraft = {
    type: "bank_exam", subjectId: subjects[3].id, category: "专业课", title: "重命名的试卷",
    date: "2026-10-04", score: 130, fullScore: 150, durationMin: 115, note: "继续复习",
  };
  const identity = { key: "paper:bank-paper", id: "unused", recordedAt: "2026-10-04T00:00:00.000Z" };
  const edited = saveLedgerEntry(state, draft, identity);
  assert.deepEqual(edited.pastPapers[0], {
    ...state.pastPapers[0], recordType: "bank_exam", subjectId: subjects[3].id,
    paperName: draft.title, date: draft.date, score: draft.score, durationMin: draft.durationMin, note: draft.note,
  });
  const migrated = saveLedgerEntry(edited, { ...draft, type: "mock" }, identity);
  assert.equal(migrated.subjects[3].mockExams[0].id, "bank-paper");
  assert.equal(migrated.subjects[3].mockExams[0].sourceSessionId, "session-123");
  assert.deepEqual(deleteLedgerEntry(edited, identity.key).pastPapers.map(({ id }) => id), ["unmatched"]);
  const rebound = saveLedgerEntry(edited, { ...draft, type: "past_paper" }, { ...identity, key: "paper:unmatched" });
  assert.equal(rebound.pastPapers.find(({ id }) => id === "unmatched")?.subjectId, subjects[3].id);
});

test("套卷默认名称与满分取实际科目，覆盖 199、306 和法硕", () => {
  for (const [code, name, fullScore] of [
    ["199", "管理类综合能力", 200],
    ["306", "临床医学综合能力（西医）", 300],
    ["398", "法律硕士专业基础（非法学）", 150],
    ["498", "498 法律硕士综合（非法学）", 150],
  ] as const) {
    assert.deepEqual(getLedgerDefaults({ code, name, fullScore }, "past_paper"), {
      title: `${name.startsWith(code) ? name : `${code} ${name}`} · 真题`, fullScore,
    });
  }
});

test("全科台账可以编辑、转移或删除已归档科目的旧模考", () => {
  const [politics, , , major] = ledgerSubjects();
  const mock = examMock({ id: "retired-mock", sourceBankId: "source-bank" });
  const archive = { ...major, mockExams: [mock] };
  const state = { subjects: [politics], archivedExamSubjects: [archive], pastPapers: [] };
  const [record] = aggregateExamScores([politics, archive], state.pastPapers);
  const identity = { key: record.id, id: "unused", recordedAt: "2026-10-04T00:00:00.000Z" };
  const draft: LedgerDraft = {
    type: "mock", subjectId: archive.id, category: archive.category, title: "历史模考",
    date: "2026-10-04", score: 95, fullScore: 150, durationMin: 120, note: "归档后补录",
  };
  const edited = saveLedgerEntry(state, draft, identity);
  assert.equal(edited.archivedExamSubjects[0].mockExams[0].title, draft.title);
  const migrated = saveLedgerEntry(edited, { ...draft, type: "bank_exam", subjectId: politics.id }, identity);
  assert.equal(migrated.archivedExamSubjects[0].mockExams.length, 0);
  assert.equal(migrated.pastPapers[0].id, mock.id);
  assert.equal(migrated.pastPapers[0].sourceBankId, mock.sourceBankId);
  assert.equal(migrated.pastPapers[0].subjectId, politics.id);
  assert.equal(deleteLedgerEntry(state, record.id).archivedExamSubjects[0].mockExams.length, 0);
  assert.deepEqual(state.archivedExamSubjects[0].mockExams, [mock]);
});

test("官方直达完整覆盖研招网、学信网、国家线和考试院且无重复", () => {
  assert.deepEqual(OFFICIAL_PORTALS.map(({ id }) => id), [
    "chsi-home", "chsi-zsml", "chsi-zyk", "chsi-verification", "chsi-score-lines", "neea-home",
  ]);
  for (const field of ["id", "title", "url"] as const) {
    assert.equal(new Set(OFFICIAL_PORTALS.map((portal) => portal[field])).size, OFFICIAL_PORTALS.length);
  }
  assert.ok(OFFICIAL_PORTALS.every(({ url, title, subtitle }) => url.startsWith("https://") && title.trim() && subtitle.trim()));
});

test("院校旧路由归入志愿池或全国库，目录子页优先采用命令面板预填", () => {
  assert.equal(universitySubTabForRoute("overview"), "pool");
  assert.equal(universitySubTabForRoute("directory"), "catalog");
  assert.equal(universitySubTabForRoute("profile"), undefined);
  assert.equal(directorySubTabForRequest(), "universities");
  assert.equal(directorySubTabForRequest(undefined, "majors"), "majors");
  assert.equal(directorySubTabForRequest("universities", "majors"), "universities");
  assert.equal(directorySubTabForRequest("majors", "universities"), "majors");
});

test("设置快捷操作打开对应页签，待处理状态优先于常规入口", () => {
  assert.deepEqual(["ai_config", "search_config", "backup", "theme", "update", "guide", "target", "toString"].map(settingsTabForAction),
    ["ai", "search", "sync", "appearance", "appearance", "guide", undefined, undefined]);
  const clean = { syncPending: false, syncError: false, updateVersion: null, updateError: false, aiError: false, searchError: false };
  assert.deepEqual(getDefaultSettingsTab(clean), { tab: "appearance" });
  for (const [overrides, tab] of [
    [{ updateVersion: "1.2.3" }, "appearance"], [{ updateError: true }, "appearance"],
    [{ syncPending: true, updateVersion: "1.2.3" }, "sync"], [{ syncError: true }, "sync"],
    [{ aiError: true }, "ai"], [{ searchError: true }, "search"],
  ] as const) {
    const route = getDefaultSettingsTab({ ...clean, ...overrides });
    assert.equal(route.tab, tab);
    assert.ok(route.notice);
  }
});

test("复试清单恢复、排入日程、备份和合并保留自定义记录与本机顺序", () => {
  const state = createEmptyStudyState([]);
  const [first, second] = state.retestPrep.checklist;
  const at = "2026-12-07T01:00:00Z";
  const custom = { ...first, id: "custom-a", title: "合成准备", dueDate: "2026-12-10", done: true, note: "已预审", updatedAt: at };
  const checklist = [custom, { ...second, done: true, note: "保留修改" }];
  const restored = restoreRetestChecklist(checklist);
  assert.equal(restored.length, 9);
  assert.equal(restoreRetestChecklist(restored), restored);
  assert.equal(moveRetestChecklistItem(restored, custom.id, -1), restored);
  assert.deepEqual(moveRetestChecklistItem(restored, custom.id, 1).slice(0, 2), [checklist[1], custom]);
  assert.deepEqual(normalizeStudyState({ retestPrep: { ...state.retestPrep, checklist: [] } }).retestPrep.checklist, []);

  const prepared = { ...state, retestPrep: { ...state.retestPrep, checklist } };
  const scheduled = scheduleRetestChecklist(prepared, new Set([custom.id]), "2026-12-07", at);
  const linked = scheduled.retestPrep.checklist[0].linkedMilestoneId;
  assert.ok(linked);
  assert.deepEqual(scheduled.milestones.find((row) => row.id === linked)?.date, custom.dueDate);
  assert.equal(scheduleRetestChecklist(scheduled, new Set([custom.id]), "2026-12-07", at), scheduled);

  const local = { ...scheduled, version: 1 as const, universities: [], aiConfig: { ...state.aiConfig, apiKey: "local-fixture" } };
  const remote = { ...local, aiConfig: { ...state.aiConfig, apiKey: "remote-fixture" }, retestPrep: { ...local.retestPrep,
    checklist: [{ ...first, id: "custom-b" }, { ...local.retestPrep.checklist[0], note: "远端更新", updatedAt: "2026-12-07T03:00:00Z" }],
  } };
  const merged = mergeWorkspaces(local, remote);
  assert.deepEqual(merged.retestPrep.checklist.map(({ id }) => id), [custom.id, second.id, "custom-b"]);
  assert.equal(merged.retestPrep.checklist[0].note, "远端更新");
  assert.equal(merged.retestPrep.checklist[0].linkedMilestoneId, linked);
  assert.equal(merged.aiConfig.apiKey, "local-fixture");
  const wire = parseSyncPayload(JSON.stringify(buildSyncEnvelope([], merged, "合成设备")));
  assert.equal(wire.workspace?.retestPrep.checklist[0].linkedMilestoneId, linked);
  assert.equal(wire.workspace?.retestPrep.checklist[0].dueDate, custom.dueDate);
  assert.equal(validateBackupWorkspace({ ...local, retestPrep: { ...local.retestPrep,
    checklist: [{ ...custom, dueDate: 123 }],
  } }), null);
  assert.equal(normalizeStudyState({ retestPrep: { ...state.retestPrep,
    checklist: [{ ...custom, updatedAt: 1 as unknown as string }],
  } }).retestPrep.checklist[0].updatedAt, undefined);
});

test("作息偏好随学习状态进出备份和同步，相邻时间块只安全互换未完成块", () => {
  const state = createEmptyStudyState([]);
  const schedulePreferences = { wakeTime: "06:45", sleepTime: "23:15", lunchStart: "12:00",
    lunchEnd: "13:00", intensity: "intensive" as const };
  const active = { ...state, schedulePreferences };
  const workspace = { ...active, version: 1 as const, universities: [] };
  assert.deepEqual(normalizeStudyState(active).schedulePreferences, schedulePreferences);
  assert.deepEqual(validateBackupWorkspace(workspace)?.schedulePreferences, schedulePreferences);
  assert.deepEqual(parseSyncPayload(JSON.stringify(buildSyncEnvelope([], active, "合成设备"))).workspace?.schedulePreferences, schedulePreferences);
  assert.equal(validateBackupWorkspace({ ...workspace, schedulePreferences: { ...schedulePreferences, intensity: 4 } }), null);
  assert.equal(validateBackupWorkspace({ ...workspace, schedulePreferences: { ...schedulePreferences, wakeTime: "25:00" } }), null);
  assert.equal(isSchedulePreferences(Object.assign([], schedulePreferences)), false);
  assert.equal(isSchedulePreferences({ ...schedulePreferences, sleepTime: "07:45" }), false);
  assert.equal(isSchedulePreferences({ ...schedulePreferences, lunchEnd: "12:00" }), false);
  assert.equal(isSchedulePreferences({ wakeTime: "06:45", sleepTime: "07:46", lunchStart: "12:00", lunchEnd: "13:00" }), true);
  assert.deepEqual(mergeWorkspaces({ ...workspace, schedulePreferences: undefined }, workspace).schedulePreferences, schedulePreferences);

  const date = "2026-12-07";
  const block = { id: "one", title: "第一块", date, startTime: "08:30", endTime: "09:00",
    completed: false, subjectCategory: "数学" as const, source: "manual" as const, note: "" };
  const second = { ...block, id: "two", startTime: "09:10", endTime: "10:00" };
  const complete = { ...block, id: "three", startTime: "10:15", endTime: "11:00", completed: true };
  const anotherDay = { ...block, id: "four", date: "2026-12-08" };
  const blocks = [complete, anotherDay, block, second];
  const swapped = swapAdjacentTimeBlocks(blocks, block.id, 1);
  assert.equal(swapped[0], complete);
  assert.equal(swapped[1], anotherDay);
  assert.deepEqual(swapped.slice(2).map((row) => [row.startTime, row.endTime]), [["09:30", "10:00"], ["08:30", "09:20"]]);
  assert.equal(swapAdjacentTimeBlocks(blocks, second.id, 1), blocks);
  const overlap = [...blocks, { ...complete, id: "clash", startTime: "09:50", endTime: "10:05" }];
  assert.equal(swapAdjacentTimeBlocks(overlap, block.id, 1), overlap);
});

test("错题批量保留原有内容，翻卡逐步原样恢复受影响记录", () => {
  const base = createEmptyStudyState([]);
  const date = "2026-12-07";
  const at = date + "T09:00:00Z";
  const first = { id: "first", subjectCategory: "数学" as const, chapter: "章节", source: "来源", question: "合成",
    analysis: "分析", note: "保留", reasonTags: ["概念不清" as const], mastery: "unmastered" as const, reviewStage: 0,
    reviewCount: 0, nextReviewDate: date, createdAt: date, updatedAt: date, sourceBankId: "practice", sourceQuestionId: "original" };
  const second = { ...first, id: "second", sourceQuestionId: "another" };
  const original = practiceBank([practiceQuestion("original"), practiceQuestion("another")]);
  const derived = { ...practiceBank([practiceQuestion("related", { sourceMistakeId: first.id })]), id: "derived" };
  const attempts = Object.fromEntries([["practice", "original"], ["practice", "another"], ["derived", "related"]].map(([bankId, questionId]) => [
    attemptKey(bankId, questionId), { bankId, questionId, isCorrect: false, lastUserAnswer: "B", attemptCount: 2, wrongCount: 2, updatedAt: date },
  ]));
  const state = { ...base, mistakes: [first, second], questionBanks: [original, derived], questionAttempts: attempts };
  const selected = new Set([first.id]);
  const annotated = editMistakeBatch(state.mistakes, selected, { kind: "knowledge", point: " 数列极限 " }, date, at);
  assert.equal(annotated[0].note, first.note);
  assert.deepEqual(annotated[0].knowledgePoints, ["数列极限"]);
  assert.equal(annotated[1], second);
  const deleted = updateMistakes(state, editMistakeBatch(state.mistakes, selected, { kind: "delete" }, date, at), at);
  assert.deepEqual(deleted.mistakes, [second]);
  assert.equal(deleted.questionBanks[1].questions.length, 0);

  const one = applyMistakeReview(state, first, { ...first, mastery: "mastered", updatedAt: at }, at)!;
  assert.equal(one.state.questionAttempts[attemptKey("practice", "original")].isCorrect, true);
  assert.equal(one.state.questionAttempts[attemptKey("derived", "related")].isCorrect, true);
  const two = applyMistakeReview(one.state, second, { ...second, reviewCount: 1, updatedAt: at }, at)!;
  const unrelated = { ...two.state, tasks: [{ id: "extra" }] as StudyState["tasks"] };
  const undoneTwo = undoMistakeReview(unrelated, two.undo);
  assert.equal(undoneTwo.mistakes[1], second);
  const undoneOne = undoMistakeReview(undoneTwo, one.undo);
  assert.deepEqual(undoneOne.questionAttempts, attempts);
  assert.equal(undoneOne.mistakes[0], first);
  assert.equal(undoneOne.tasks, unrelated.tasks);
  assert.equal(questionOptionShortcut("2", 2), "B");
  assert.equal(questionOptionShortcut("D", 2), undefined);
  assert.equal(questionOptionShortcut("a", 4), "A");
});

test("副驾 SSE 解码拆分的 UTF-8、CRLF 和多行事件，凭据前缀未被渲染", async (t) => {
  const state = createEmptyStudyState([]);
  const secret = "fixture-split-key";
  const config = { ...state.aiConfig, enabled: true, baseUrl: "http://127.0.0.1:1234/v1", model: "fixture", apiKey: secret };
  const payload = (content: string) => JSON.stringify({ choices: [{ delta: { content } }] });
  const fence = String.fromCharCode(96).repeat(3);
  const content = [
    ": heartbeat", "", "data: " + payload("## 数学复盘\n保留 "),
    "", 'data: {"choices":', 'data: [{"delta":{"content":"fixture-sp"}}]}', "",
    "data: " + payload("lit-key\n公式 $x^2$。"),
    "", "data: " + payload("\n" + fence + 'gradpath-actions\n{"recommendedTabs":["schedule","constructor",7]}\n' + fence),
    "", "data: [DONE]", "", "data: " + payload("晚到内容"), "", "",
  ].join("\r\n");
  const input = new TextEncoder().encode(content);
  let calls = 0;
  withGlobals(t, { fetch: async (url: string, args: RequestInit) => {
    calls++;
    assert.match(url, /\/v1\/chat\/completions$/);
    assert.equal(JSON.parse(String(args.body)).stream, true);
    const reader = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let offset = 0; offset < input.length; offset += 7) controller.enqueue(input.slice(offset, offset + 7));
        controller.close();
      },
    });
    return new Response(reader, { headers: { "Content-Type": "text/event-stream" } });
  } });
  const delta: string[] = [];
  const result = await runCopilotTurn({ userInput: "解释学习方法与复习节奏", history: [], studyState: state, aiConfig: config,
    searchConfig: state.searchConfig, onDelta: (value) => delta.push(value) });
  assert.equal(calls, 1);
  assert.ok(delta[0].includes("数学复盘"));
  assert.ok(delta.every((value) => !value.includes("fixture-") && !value.includes("gradpath-actions")));
  assert.match(result.reply, /保留 \[已隐藏\]\n公式 \$x\^2\$。/);
  assert.doesNotMatch(result.reply, /gradpath-actions|晚到内容/);
  assert.deepEqual(result.actions.map((item) => item.kind), ["tab"]);
  assert.deepEqual(splitMathText(String.raw`行内 \(x^2\)，另起 \[y^2\]`).flatMap((token) =>
    "formula" in token ? [[token.formula, token.display]] : []), [["x^2", false], ["y^2", true]]);
  assert.equal(previewCopilotReply("前文 " + "fixture-sp", [secret]), "前文 ");
  assert.equal(parseCopilotReply("前文 fixture-sp", [secret]).reply, "前文 fixture-sp");
  assert.equal(parseCopilotReply("前文 fixture-sp", [secret], true).reply, "前文 ");
  const bad = "正文\n" + fence + "gradpath-actions\n{bad}\n" + fence;
  assert.equal(parseCopilotReply(bad, []).reply, bad);
});

test("副驾兼容普通 JSON，停止后同一网络包的余下事件不再回调", async (t) => {
  const config = { ...createEmptyStudyState([]).aiConfig, enabled: true, baseUrl: "http://127.0.0.1:1234/v1", model: "fixture" };
  const answer = "普通兼容回答";
  let response = new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }));
  withGlobals(t, { fetch: async () => response });
  const parts: string[] = [];
  await streamChatCompletion(config, "system", "question", { onContent: (part) => parts.push(part) });
  assert.deepEqual(parts, [answer]);
  response = new Response(["甲", "晚到"].map((part) =>
    'data: ' + JSON.stringify({ choices: [{ delta: { content: part } }] }) + "\n\n").join(""));
  const stop = new AbortController();
  await assert.rejects(streamChatCompletion(config, "system", "question", {
    signal: stop.signal,
    onContent: (part) => { parts.push(part); stop.abort(); },
  }), /取消/);
  assert.deepEqual(parts, [answer, "甲"]);
  const incomplete: string[] = [];
  const parser = createChatCompletionStream((text) => incomplete.push(text));
  parser.write('data: {"choices":[{"delta":{"content":"保留"}}]}\n\ndata: {"cho');
  parser.finish();
  assert.deepEqual(incomplete, ["保留"]);
});

test("桌面流在注册回执前停止，回执到达后精确取消一次", async (t) => {
  let registered!: () => void;
  let channel: { onmessage: (event: { type: string; bytes?: number[] }) => void } | undefined;
  const cancelIds: string[] = [];
  let startedId = "";
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: { invoke: (command: string, args: {
      requestId: string; events?: typeof channel;
    }) => {
      if (command === "http_proxy_stream") {
        startedId = args.requestId;
        channel = args.events;
        return new Promise<void>((resolve) => { registered = resolve; });
      }
      assert.equal(command, "cancel_http_proxy_stream");
      cancelIds.push(args.requestId);
    } },
  });
  const controller = new AbortController();
  const texts: string[] = [];
  const request = requestHttpStream("http://127.0.0.1:1234", { signal: controller.signal }, (text) => { texts.push(text); });
  controller.abort();
  await assert.rejects(request, /取消/);
  assert.deepEqual(cancelIds, []);
  registered();
  await nextTurn();
  channel?.onmessage({ type: "chunk", bytes: [65] });
  assert.deepEqual(cancelIds, [startedId]);
  assert.deepEqual(texts, []);
});

test("恢复的刷题按会话状态解析键盘，模考只在到期未交卷时锁答题和收错题", () => {
  const startedAt = 1_000_000;
  const question = practiceQuestion("first");
  const mock = {
    mode: "mock_exam" as const, startedAt, examEndAt: startedAt + 60_000, timeLimitSec: 60,
    checkedIds: {}, submitted: false, instantFeedback: false,
  };
  const end = mock.examEndAt;
  assert.deepEqual(getPracticeShortcut("a", false, mock, question, end - 1), { kind: "option", option: "A" });
  assert.deepEqual(getPracticeShortcut("f", false, mock, question, end - 1), { kind: "flag" });
  for (const key of ["a", "1", "f", "m", "Enter"]) {
    assert.equal(getPracticeShortcut(key, false, mock, question, end), undefined);
  }
  assert.deepEqual(getPracticeShortcut("ArrowRight", true, mock, question, end), { kind: "move", direction: 1 });
  const submitted = { ...mock, submitted: true };
  assert.deepEqual(getPracticeShortcut("m", false, submitted, question, end), { kind: "mistake" });
  assert.deepEqual(getPracticeShortcut("Enter", false, submitted, question, end), { kind: "move", direction: 1 });
  assert.equal(getPracticeShortcut("a", false, submitted, question, end), undefined);
  const resumed = { ...mock, mode: "sequential" as const, examEndAt: null, timeLimitSec: null, instantFeedback: true };
  assert.deepEqual(getPracticeShortcut("Enter", false, resumed, question, end), { kind: "check" });
});

test("键盘守卫尊重 IME、编辑区和控件的 Enter 与 Space，同时接受 body 焦点", (t) => {
  class TestElement {
    isContentEditable = false;
    constructor(private selector = "") {}
    closest(query: string) { return this.selector && query.includes(this.selector) ? this : null; }
  }
  withGlobals(t, { Element: TestElement, HTMLElement: TestElement });
  const testKey = (key: string, element?: TestElement, overrides = {}) =>
    isStudyShortcut({ key, target: element, ...overrides } as unknown as KeyboardEvent);
  assert.equal(testKey("Enter", new TestElement("button")), false);
  assert.equal(testKey(" ", new TestElement("summary")), false);
  assert.equal(testKey("z", new TestElement("button")), true);
  assert.equal(testKey("m", new TestElement("textarea")), false);
  assert.equal(testKey("f", new TestElement("[role='combobox']")), false);
  assert.equal(testKey("z", new TestElement(), { isComposing: true }), false);
  assert.equal(testKey("3", new TestElement(), { keyCode: 229 }), false);
  assert.equal(testKey("Enter", new TestElement()), true);
});

test("副驾中断终态释放短尾，隐藏完整凭据、长前缀与半截动作协议", () => {
  const secrets = ["synthetic-fixture", "12345-fixture"];
  const mark = String.fromCharCode(96).repeat(3);
  assert.equal(previewCopilotReply("analysis", secrets), "analysi");
  assert.equal(previewCopilotReply("步骤1", secrets), "步骤");
  assert.equal(parseCopilotReply("analysis", secrets, true).reply, "analysis");
  assert.equal(parseCopilotReply("步骤1", secrets, true).reply, "步骤1");
  assert.equal(parseCopilotReply("保留synthetic-fixture", secrets, true).reply, "保留[已隐藏]");
  assert.equal(parseCopilotReply("保留synt", secrets, true).reply, "保留");
  assert.equal(parseCopilotReply("保留synt", secrets).reply, "保留synt");
  for (const tail of [mark.slice(0, 2), mark + "gradpath-act", mark + 'gradpath-actions\r\n{"recommendedTabs":']) {
    assert.equal(parseCopilotReply("步骤1\r\n" + tail, secrets, true).reply, "步骤1");
    assert.doesNotMatch(previewCopilotReply("步骤1\r\n" + tail, secrets), /gradpath|recommended/);
  }
  const malformed = "正文\n" + mark + "gradpath-actions\n{坏内容}\n" + mark;
  assert.equal(parseCopilotReply(malformed, secrets, true).reply, malformed);
  const valid = "正文\n" + mark + 'gradpath-actions\n{"recommendedTabs":["bank"]}\n' + mark;
  assert.deepEqual(parseCopilotReply(valid, secrets, true).actions.map((action) => action.kind), ["tab"]);
});

test("SSE 断连保留并收口正文，显式取消可用相同的已接收正文收口", { timeout: 2_000 }, async (t) => {
  const state = createEmptyStudyState([]);
  const config = { ...state.aiConfig, enabled: true, baseUrl: "http://127.0.0.1:1234/v1",
    model: "fixture", apiKey: "12345-fixture" };
  const raw = "原文步骤1\n" + String.fromCharCode(96).repeat(3) + 'gradpath-actions\n{"recommendedTabs":';
  let end: () => void = () => {};
  withGlobals(t, { fetch: async (_url: string, options: RequestInit) => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      options.signal?.addEventListener("abort", () => controller.error(options.signal?.reason), { once: true });
      const event = { choices: [{ delta: { content: raw } }] };
      controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(event) + "\n\n"));
      end = () => controller.error(new Error("synthetic disconnect"));
    },
  })) });
  const props = { userInput: "解释本周学习如何安排", history: [], studyState: state,
    aiConfig: config, searchConfig: state.searchConfig };
  const result = await runCopilotTurn({ ...props, onDelta: () => end() });
  assert.equal(result.reply, "原文步骤1");
  assert.equal(result.interrupted, true);

  const aborter = new AbortController();
  let settle: () => string = () => "";
  await assert.rejects(runCopilotTurn({ ...props, signal: aborter.signal,
    onDelta: (_text, finalize) => { settle = finalize; aborter.abort(); },
  }));
  assert.equal(settle(), "原文步骤1");
});

test("桌面流收到终止事件后不会额外取消，即使注册回执稍晚", async (t) => {
  let acknowledge: () => void = () => {};
  let cancellations = 0;
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: { invoke: (command: string, args: { events: { onmessage: (event: object) => void } }) => {
      if (command === "http_proxy_stream") {
        args.events.onmessage({ type: "headers", status: 200 });
        args.events.onmessage({ type: "chunk", bytes: [65] });
        args.events.onmessage({ type: "done" });
        return new Promise<void>((resolve) => { acknowledge = resolve; });
      }
      cancellations++;
    } },
  });
  const parts: string[] = [];
  await requestHttpStream("http://127.0.0.1:1234", {}, (text) => { parts.push(text); });
  acknowledge();
  await nextTurn();
  assert.deepEqual(parts, ["A"]);
  assert.equal(cancellations, 0);
});

test("背诵卡从 CSV、Tab、双冒号和问答行解析，保留引号、换行与公式，过滤重复与无效输入", () => {
  const source = [
    "\uFEFFfront,back,hint", '"A, B","双""引号","口诀"', '"公式 $x$","首行',
    '末行",提示', "Tab 问\tTab 答\tTab 提示", "正面 :: 背面 :: 口诀",
    "Q: 单独", "A: 回答", " Q：坏行", "没分隔符", " tab 问\tTab 答",
    "", "行首 :: ", ":: 行末", '"坏字段"x,弃用',
  ].join("\r\n");
  const parsed = parseMemorizeCards(source);
  assert.deepEqual(parsed.cards, [
    { front: "A, B", back: '双"引号', hint: "口诀" },
    { front: "公式 $x$", back: "首行\n末行", hint: "提示" },
    { front: "Tab 问", back: "Tab 答", hint: "Tab 提示" },
    { front: "正面", back: "背面", hint: "口诀" },
    { front: "单独", back: "回答", hint: "" },
  ]);
  assert.equal(parsed.duplicates, 1);
  assert.equal(parsed.invalid, 5);
  assert.deepEqual(parseMemorizeCards('"带""引号"\t"Tab, 仍是答案"').cards,
    [{ front: '带"引号', back: "Tab, 仍是答案", hint: "" }]);
  assert.equal(parseMemorizeCards("x".repeat(MEMORIZE_INPUT_LIMIT + 1)).overLimit, true);
  assert.equal(parseMemorizeCards(`x :: ${"x".repeat(MEMORIZE_FIELD_LIMIT + 1)}`).invalid, 1);
  const many = parseMemorizeCards(Array.from({ length: MEMORIZE_CARD_LIMIT + 3 }, (_, i) => `问题 ${i} :: 答案`).join("\n"));
  assert.equal(many.cards.length, MEMORIZE_CARD_LIMIT);
  assert.equal(many.limited, 3);
  const existing = reviewMistake("mem", { cardType: "memorize", question: "正面", analysis: "背面" });
  assert.equal(validateMemorizeCandidates(parsed.cards, [existing], "数学").duplicates, 1);
  assert.equal(validateMemorizeCandidates(parsed.cards, [existing], "英语").duplicates, 0);
  assert.deepEqual(validateMemorizeCandidates([null, {}, { front: "a", back: "b", hint: 1 }]).accepted, []);
  const aiCandidates = validateMemorizeCandidates([
    { front: "术语", back: "定义", hint: null },
    { front: "术语", back: "定义", hint: "" },
    { front: "无效", back: 42, hint: null },
  ]);
  assert.deepEqual(aiCandidates.cards, [{ front: "术语", back: "定义", hint: "" }]);
  assert.deepEqual([aiCandidates.duplicates, aiCandidates.invalid], [1, 1]);
});

test("背诵卡复习和删除不写回题库，错题重练排除旧链接相同的背诵卡", () => {
  const today = "2026-12-07";
  const moment = today + "T12:00:00Z";
  const question = practiceQuestion("shared");
  const bank = practiceBank([question]);
  const link = { sourceBankId: bank.id, sourceQuestionId: question.id };
  const memorize = reviewMistake("memorize", { ...link, cardType: "memorize", clozeHint: "<b>记忆提示</b>" });
  const mistake = reviewMistake("mistake", link);
  const state = { ...createEmptyStudyState(), questionBanks: [bank], mistakes: [memorize, mistake] };
  const ids = new Set([memorize.id, mistake.id]);
  const reason = editMistakeBatch(state.mistakes, ids, { kind: "reason", reason: "审题偏差" }, today, moment);
  assert.equal(reason[0], memorize);
  assert.ok(reason[1].reasonTags.includes("审题偏差"));
  const knowledge = editMistakeBatch(state.mistakes, ids, { kind: "knowledge", point: "术语" }, today, moment);
  assert.deepEqual(knowledge.map((card) => card.knowledgePoints), [["术语"], ["术语"]]);
  assert.deepEqual(buildMistakeReviewQuestions(state.mistakes, [bank]).map((item) => item.sourceMistakeId), ["mistake"]);
  const reviewed = applyQuestionAttempts(state, [{
    questionId: question.id, bankId: bank.id, lastUserAnswer: "A", isCorrect: true, attemptCount: 1, wrongCount: 0, updatedAt: moment,
  }], today);
  assert.equal(reviewed.mistakes[0], memorize);
  assert.equal(reviewed.mistakes[1].reviewCount, 1);
  const rated = applyMistakeReview(reviewed, memorize, { ...memorize, mastery: "mastered", lastProgressAt: moment }, moment)!;
  assert.equal(rated.state.questionAttempts, reviewed.questionAttempts);
  assert.equal(undoMistakeReview(rated.state, rated.undo).mistakes[0], memorize);
  assert.equal(updateMistakes(reviewed, [reviewed.mistakes[1]], moment).questionAttempts, reviewed.questionAttempts);
  assert.equal(validateBackupWorkspace({ ...state, universities: [] })?.mistakes[0].clozeHint, memorize.clozeHint);
  assert.equal(validateBackupWorkspace({ ...state, universities: [], mistakes: [{ ...memorize, cardType: "invalid" }] }), null);
});

test("真实轮次去重、保留最近十条并合并两端独立记录，二刷包含曾错已订正题", () => {
  const bank = practiceBank([practiceQuestion("q")]);
  const day = "2026-12-07";
  const input = (minute: number, isCorrect: boolean): QuestionAttempt => ({
    bankId: bank.id, questionId: "q", lastUserAnswer: isCorrect ? "A" : "B", isCorrect,
    attemptCount: 100, wrongCount: 100, updatedAt: `${day}T01:${String(minute).padStart(2, "0")}:00Z`,
  });
  const seed = { ...createEmptyStudyState(), version: 1 as const, universities: [], questionBanks: [bank] };
  const one = input(1, false);
  const first = applyQuestionAttempts(seed, [one, one, input(2, false), input(3, true)], day);
  const firstAttempt = first.questionAttempts.q;
  assert.deepEqual([firstAttempt.attemptCount, firstAttempt.wrongCount], [3, 2]);
  const summary = questionRoundSummary(firstAttempt);
  assert.deepEqual(summary.rounds.map((row) => row?.isCorrect), [false, false, true]);
  assert.equal(summary.improved, true);
  assert.equal(summary.consecutiveWrong, true);
  assert.equal(selectPracticeQuestions(bank, first.questionAttempts, "wrong_only").length, 0);
  assert.equal(selectPracticeQuestions(bank, first.questionAttempts, "second_round").length, 1);
  const old = questionRoundSummary({ ...input(4, true), attemptCount: 3 });
  assert.deepEqual(old.rounds.map((row) => row?.isCorrect), [undefined, undefined, true]);
  const repeated = applyQuestionAttempts(first, Array.from({ length: 10 }, (_, i) => input(i + 5, true)), day);
  assert.deepEqual(repeated.questionAttempts.q.roundHistory?.map((row) => row.round), [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  const local = { ...seed, ...first };
  const remote = { ...seed, ...applyQuestionAttempts(seed, [one, input(4, false)], day) };
  const merged = mergeWorkspaces(local, remote).questionAttempts[attemptKey(bank.id, "q")];
  assert.equal(merged.attemptCount, 4);
  assert.deepEqual(merged.roundHistory?.map((row) => row.answeredAt), [1, 2, 3, 4].map((n) => input(n, true).updatedAt));
  const truncated = mergeWorkspaces({ ...seed, ...repeated }, remote).questionAttempts[attemptKey(bank.id, "q")];
  assert.equal(truncated.roundHistory?.length, 10);
  const draft = { id: "sec", bankId: bank.id, mode: "second_round" as const, questionIds: ["q"],
    currentIndex: 0, instantFeedback: true, answers: { q: "A" }, checkedIds: {}, shortMastered: {}, flaggedIds: {},
    notes: {}, startedAt: 1, examEndAt: null, timeLimitSec: null };
  assert.deepEqual(readPracticeDraft(serializePracticeDraft(draft), [bank])?.draft, draft);
  assert.equal(validateBackupWorkspace({ ...seed, questionAttempts: { q: { ...firstAttempt, roundHistory: [{ round: 0, answeredAt: day, isCorrect: false }] } } }), null);
});

test("合并保留获胜侧的计数下限和被截断历史中的曾错证据", () => {
  const bank = practiceBank([practiceQuestion("shared")]);
  const day = "2026-12-07";
  const at = (minute: number) => `${day}T01:${String(minute).padStart(2, "0")}:00Z`;
  const seed = { ...createEmptyStudyState(), version: 1 as const, universities: [], questionBanks: [bank] };
  const base: QuestionAttempt = {
    bankId: bank.id, questionId: "shared", lastUserAnswer: "A", isCorrect: true,
    attemptCount: 1, wrongCount: 0, updatedAt: at(11),
  };
  const winner = { ...base, roundHistory: Array.from({ length: 10 }, (_, index) =>
    ({ round: index + 1, answeredAt: at(index + 2), isCorrect: true })) };
  const older = { ...base, attemptCount: 27, updatedAt: at(1), roundHistory: [{ round: 1, answeredAt: at(1), isCorrect: false }] };
  const from = (row: QuestionAttempt) => ({ ...seed, questionAttempts: { shared: row } });
  const key = attemptKey(bank.id, "shared");
  const merged = mergeWorkspaces(from(winner), from(older));
  assert.deepEqual(merged.questionAttempts[key], { ...winner, attemptCount: 10, wrongCount: 1 });
  assert.deepEqual(mergeWorkspaces(from(older), from(winner)).questionAttempts[key], merged.questionAttempts[key]);
  assert.equal(selectPracticeQuestions(bank, merged.questionAttempts, "second_round").length, 1);
  const subsequent = mergeWorkspaces(merged, from({ ...winner, attemptCount: 34, updatedAt: at(12) })).questionAttempts[key];
  assert.equal(subsequent.attemptCount, 34);
  assert.equal(subsequent.wrongCount, 1);
  assert.equal(subsequent.roundHistory?.length, 10);
});

function round12Subject(id: string, name: string, chapters: string[], category: SubjectItem["category"] = "数学"): SubjectItem {
  return { id, name, category, stage: "基础", code: "", fullScore: 150, targetScore: 120, color: "#123456",
    topics: chapters.map((title, index) => ({ id: `chapter-${index}`, title, status: "todo", note: "" })), mockExams: [] };
}

test("章节灯按实际科目和证据运算，补漏优先曾错和未练并复用题包，来源保真", () => {
  const subject = round12Subject("math1", "数学一", ["第一章：微积分", "级数", "概率", "无证据"]);
  const other = round12Subject("math2", "数学二", ["微积分"]);
  const questions = [practiceQuestion("wrong", { chapter: "微积分" }), practiceQuestion("new", { chapter: "微积分" }),
    ...[1, 2, 3, 4, 5].map((i) => practiceQuestion(`series-${i}`, { chapter: "级数" })),
    practiceQuestion("prob", { chapter: "概率" }), practiceQuestion("dupe", { chapter: "微积分", stem: "题干 new" })];
  const bank = { ...practiceBank(questions), examSubjectId: subject.id };
  const note = reviewMistake("card", { chapter: "第 ２ 节 — 微积分", question: "保留原题 LaTeX $x$", analysis: "答案：旧版长文本" });
  const missed = reviewMistake("mem", { chapter: "微积分", cardType: "memorize" });
  const day = "2026-12-07";
  const moment = day + "T08:00:00Z";
  const answer = (id: string, correct: boolean): QuestionAttempt => ({
    questionId: id, bankId: bank.id, lastUserAnswer: correct ? "A" : "B",
    isCorrect: correct, attemptCount: 1, wrongCount: Number(!correct), updatedAt: moment,
  });
  const state = { ...createEmptyStudyState(), subjects: [subject, other], questionBanks: [bank], mistakes: [note, missed],
    questionAttempts: Object.fromEntries([
      answer("wrong", false), answer("prob", true), ...[1, 2, 3, 4, 5].map((i) => answer(`series-${i}`, i <= 3)),
    ].map((row) => [row.questionId, row])) };
  const rows = buildTopicPractice(state);
  assert.deepEqual(rows.map((row) => row.light), ["red", "yellow", "green", "none", "none"]);
  assert.equal(rows[0].unmastered, 0); // The unlinked card cannot be assigned between two identically named topics.
  const unambiguous = { ...state, subjects: [subject] };
  const pack = buildTopicPracticePack(unambiguous, subject.id, subject.topics[0].id, "new-id", moment)!;
  assert.equal(pack.questions.length, 3);
  assert.deepEqual(pack.questions.map((q) => q.practiceSource?.questionId ?? q.sourceMistakeId), ["wrong", "new", "card"]);
  assert.equal(pack.questions[2].stem, note.question);
  assert.equal(pack.questions[2].answer, "旧版长文本");
  const again = buildTopicPracticePack({ ...unambiguous, questionBanks: [pack, bank] }, subject.id, subject.topics[0].id, "unused", moment)!;
  assert.equal(again.id, pack.id);
  assert.deepEqual(again.questions.map((row) => row.id), pack.questions.map((row) => row.id));
  assert.equal(buildTopicPracticePack(unambiguous, subject.id, subject.topics[2].id, "unused", moment), null);
  const crowded = { ...unambiguous, questionBanks: [{ ...bank, questions: [...bank.questions,
    ...Array.from({ length: 12 }, (_, i) => practiceQuestion(`extra-${i}`, { chapter: "微积分" })),
  ] }] };
  assert.equal(buildTopicPracticePack(crowded, subject.id, subject.topics[0].id, "crowded", moment)?.questions.length, 10);
  const combined = { ...unambiguous, questionBanks: [pack, bank] };
  const answered = applyQuestionAttempts(combined, [{
    ...answer(pack.questions[0].id, true), bankId: pack.id, updatedAt: day + "T09:00:00Z",
  }], day);
  assert.equal(answered.questionAttempts.wrong.attemptCount, 2);
  assert.equal(answered.questionAttempts.wrong.isCorrect, true);
  const derived = pack.questions.find((row) => row.sourceMistakeId === note.id)!;
  const redone = applyQuestionAttempts(answered, [{
    ...answer(derived.id, true), bankId: pack.id, updatedAt: day + "T10:00:00Z",
  }], day);
  const afterDerived = buildTopicPractice(redone).find((row) => row.topic.id === subject.topics[0].id)!;
  assert.equal(afterDerived.practiced, 2);
  assert.equal(afterDerived.accuracy, 1);
});

test("首页题库统计按补漏原题归类，交卷前后去重且隔离跨库同号和孤儿", () => {
  const day = "2026-12-07";
  const subject = round12Subject("math", "数学", ["第一章：微积分", "第二章"]);
  const source = { ...practiceBank([
    practiceQuestion("shared", { chapter: "微积分" }), practiceQuestion("blank", { chapter: "第二章" }),
  ]), id: "mixed:pack", examSubjectId: subject.id, subjectCategory: "通用" as const };
  const other = { ...practiceBank([practiceQuestion("shared", { subjectCategory: "英语" })]),
    id: "another-pack", subjectCategory: "英语" as const };
  const submit = (bankId: string, questionId: string, minute: string, isCorrect: boolean): QuestionAttempt => ({
    bankId, questionId, isCorrect, lastUserAnswer: isCorrect ? "A" : "B", attemptCount: 1,
    wrongCount: Number(!isCorrect), updatedAt: `${day}T08:${minute}:00Z`,
  });
  const initial = { ...createEmptyStudyState(), subjects: [subject], questionBanks: [source, other] };
  const practiced = applyQuestionAttempts(initial, [
    submit(source.id, "shared", "00", false), submit(other.id, "shared", "00", false),
  ], day);
  assert.equal(buildTopicPractice(practiced)[1].pool[0]?.question.id, "blank");
  const pack = buildTopicPracticePack(practiced, subject.id, subject.topics[0].id, "topic", `${day}T08:01:00Z`)!;
  assert.equal(pack.questions.length, 1);
  const alias = pack.questions[0];
  assert.deepEqual(alias.practiceSource, { bankId: source.id, questionId: "shared" });
  const withPack = { ...practiced, questionBanks: [pack, source, other] };
  const metrics = (state: StudyState, category: string) => {
    const row = buildQuestionAccuracy(state.questionBanks, state.questionAttempts, state.mistakes).find((item) => item.cat === category)!;
    return [row.totalQuestions, row.attempted, row.correct, row.coveragePct, row.accuracy];
  };
  assert.deepEqual(metrics(withPack, "通用"), [2, 1, 0, 50, 0]);
  assert.deepEqual(metrics(withPack, "数学"), [0, 0, 0, 0, null]);
  const finished = applyQuestionAttempts(withPack, [submit(pack.id, alias.id, "02", true)], day);
  assert.deepEqual(metrics(finished, "通用"), [2, 1, 1, 50, 100]);
  assert.deepEqual(metrics(finished, "数学"), [0, 0, 0, 0, null]);
  assert.deepEqual(metrics(finished, "英语"), [1, 1, 0, 100, 0]);
  const dangling = { ...practiceBank([practiceQuestion("orphan", { practiceSource: { bankId: pack.id, questionId: alias.id } })]),
    id: "orphan-pack", subjectCategory: "政治" as const };
  const missingOriginal = { ...finished, questionBanks: [pack, other, dangling] };
  assert.deepEqual(metrics(missingOriginal, "数学"), [1, 1, 1, 100, 100]);
  assert.deepEqual(metrics(missingOriginal, "政治"), [1, 0, 0, 0, null]);
});

test("导师定制草稿排除带入的模考估分，志愿时间、旧字段、严格校验与跨端合并", () => {
  const at = "2026-12-07T03:00:00Z";
  const later = "2026-12-07T06:00:00Z";
  const mentor: MentorContact = { id: "m1", name: "赵教授", schoolName: "合成大学", department: "数学系", researchArea: "数值计算",
    email: "maya@example.test", homepageUrl: "https://example.test/teacher", status: "pending", lastContactDate: "2026-12-07", updatedAt: at };
  const slot: AdjustmentSlot = { id: "s1", slotIndex: 1, schoolName: "合成学校", majorName: "调剂专业",
    appliedAt: at, lockHours: 12, status: "locked", updatedAt: at };
  const initial = createEmptyStudyState();
  const scheme = [{ id: "m", code: "301", name: "数学", fullScore: 150, category: "数学" as const }];
  const paper = examSubjectKey(scheme[0]);
  const estimated = saveRetestScoreSource(initial.retestPrep, scheme, { [paper]: 99 }, true);
  assert.equal(getConfirmedRetestScoreRows(estimated, scheme)[0].score, null);
  const confirmed = saveRetestScoreSource(estimated, scheme, { [paper]: 105 }, false);
  const draft = generateMentorContactDraft(mentor, "2027 届", getConfirmedRetestScoreRows(confirmed, scheme), 105);
  for (const expected of ["尊敬的赵教授", "合成大学数学系", "数值计算", "2027 届", "数学 105 分", "总分 105 分"]) assert.ok(draft.includes(expected));
  assert.ok(!draft.includes("99"));
  assert.equal(getAdjustmentSlotClock(slot, Date.parse(at) + 12 * 3_600_000 - 1).remainingMs, 1);
  assert.deepEqual(getAdjustmentSlotClock(slot, Date.parse(at) + 12 * 3_600_000), { status: "unlocked", remainingMs: 0 });
  assert.equal(getAdjustmentSlotClock({ ...slot, lockHours: 36 }, Date.parse(at)).remainingMs, 36 * 3_600_000);
  for (const value of [{ ...mentor, status: "bad" }, { ...mentor, lastContactDate: "2026-02-30" }, { ...mentor, role: "external" },
    { ...mentor, updatedAt: "yesterday" }, { ...mentor, homepageUrl: "javascript:alert(1)" }, { ...mentor, email: "not an email" }]) {
    assert.equal(isMentorContact(value), false);
  }
  assert.equal(safeMentorHomepage("https://u:p@example.test/"), undefined);
  for (const value of [{ ...slot, slotIndex: 4 }, { ...slot, lockHours: 73 }, { ...slot, lockHours: 1.5 },
    { ...slot, appliedAt: "2026-02-30T03:00:00Z" }, { ...slot, status: "absent" }, { ...slot, status: "empty" }]) {
    assert.equal(isAdjustmentSlot(value), false);
  }
  const workspace = { ...initial, version: 1 as const, universities: [] };
  assert.deepEqual(validateBackupWorkspace({ ...workspace, retestPrep: undefined })?.retestPrep.mentorContacts, []);
  assert.deepEqual(validateBackupWorkspace({ ...workspace, retestPrep: undefined })?.retestPrep.adjustmentSlots, []);
  const local = { ...workspace, retestPrep: { ...initial.retestPrep, mentorContacts: [mentor], adjustmentSlots: [slot] } };
  const clear: AdjustmentSlot = { ...slot, status: "empty", schoolName: "", majorName: "", appliedAt: undefined, updatedAt: later };
  const remote = { ...local, retestPrep: { ...local.retestPrep, mentorContacts: [{ ...mentor, status: "interview" as const, updatedAt: later }],
    adjustmentSlots: [clear, { ...slot, id: "slot2", slotIndex: 2 as const }] } };
  assert.ok(validateBackupWorkspace(local));
  const sync = buildSyncEnvelope([], local, "合成跟进设备");
  const pulled = parseSyncPayload(JSON.stringify(sync))?.workspace;
  assert.deepEqual(pulled?.retestPrep.mentorContacts, [mentor]);
  assert.deepEqual(pulled?.retestPrep.adjustmentSlots, [slot]);
  assert.equal(validateBackupWorkspace({ ...local, retestPrep: { ...local.retestPrep, adjustmentSlots: [slot, clear] } }), null);
  assert.deepEqual(mergeWorkspaces(local, remote).retestPrep.adjustmentSlots, remote.retestPrep.adjustmentSlots);
  assert.equal(mergeWorkspaces(local, remote).retestPrep.mentorContacts?.[0].status, "interview");
  const deleted = { ...local, retestPrep: { ...local.retestPrep, mentorContacts: [], mentorContactDeletions: { [mentor.id]: later } } };
  assert.deepEqual(mergeWorkspaces(deleted, local).retestPrep.mentorContacts, []);
});

test("周报近七天按本地日期对比上一周期，保守计入旧作答，展示实考与复试线并完整转义 HTML", () => {
  const now = new Date(2026, 11, 7, 12);
  const at = (day: number) => new Date(2026, 11, day, 9).toISOString();
  const subject = round12Subject("math-1", "<数学&>", ["<导数>"]);
  const question = practiceQuestion("q", { chapter: "<导数>" });
  const legacy = practiceQuestion("legacy");
  const bank = { ...practiceBank([question, legacy]), examSubjectId: subject.id };
  const task = (id: string, date: string, completed: boolean): ScheduleTask => ({
    id, date, title: id, completed, estimatedMinutes: 30, priority: "medium", note: "", subjectCategory: "数学",
  });
  const block = (id: string, date: string, completed: boolean): DailyTimeBlock => ({
    id, date, title: id, completed, startTime: "09:00", endTime: "09:30", source: "manual", note: "", subjectCategory: "数学",
  });
  const record = (questionId: string, updatedAt: string, isCorrect: boolean, attemptCount = 1): QuestionAttempt => ({
    questionId, updatedAt, isCorrect, attemptCount, lastUserAnswer: "A", bankId: bank.id, wrongCount: 2,
  });
  const fixture = {
    ...createEmptyStudyState(), subjects: [subject], questionBanks: [bank],
    focusHistory: { "2026-11-24": 30, "2026-11-30": 20, "2026-12-01": 45, "2026-12-07": 25, "2026-12-08": 88 },
    dailyBlocks: [block("a", "2026-12-07", true), block("b", "2026-12-01", false), block("c", "2026-11-24", true)],
    tasks: [task("a", "2026-12-07", true), task("b", "2026-12-01", false), task("c", "2026-11-24", true)],
    mistakes: [reviewMistake("solve", { mastery: "mastered", masteredAt: at(3) }),
      reviewMistake("progress", { cardType: "memorize", lastProgressAt: at(2) }),
      reviewMistake("a", { chapter: "<导数>" }), reviewMistake("b", { chapter: "<导数>" })],
    questionAttempts: {
      q: { ...record("q", at(7), true, 8), roundHistory: [
        { round: 6, isCorrect: false, answeredAt: at(0) }, { round: 7, isCorrect: false, answeredAt: at(1) },
        { round: 8, isCorrect: true, answeredAt: at(7) },
      ] },
      legacy: record("legacy", "2026-12-07", true, 20),
    },
  };
  const empty = buildWeeklyReport(createEmptyStudyState(), [], [], now);
  assert.equal(empty.latest, undefined);
  assert.match(weeklyReportMarkdown(empty), /请先录入模考/);
  const school = SEED_UNIVERSITIES.find(({ majors }) => majors.length)!;
  const major = { ...school.majors[0], name: "<em>目标专业</em>", stats: [
    { ...school.majors[0].stats[0], year: 2026, retestScore: 110 },
    { ...school.majors[0].stats[0], year: 2025, retestScore: 100 },
    { ...school.majors[0].stats[0], year: 2024, retestScore: null },
  ] };
  const records = [{ id: "realA", source: "subject_mock" as const, subjectId: subject.id,
    subjectName: subject.name, subjectCategory: subject.category, date: "2026-11-29", score: 60, fullScore: 100,
    title: "小测", durationMin: 60, note: "" }];
  records.push({ ...records[0], id: "realB", date: "2026-12-05", score: 80 });
  const goal = { universityId: school.id, majorId: major.id, autoSyncEnabled: false, lastSyncedAt: "", syncedSignature: "", safetyMargin: 10 };
  const report = buildWeeklyReport({ ...fixture, activeGoal: goal }, records, [{ ...school, majors: [major] }], now);
  assert.deepEqual([report.thisWeek.start, report.thisWeek.end, report.lastWeek.start, report.lastWeek.end],
    ["2026-12-01", "2026-12-07", "2026-11-24", "2026-11-30"]);
  assert.deepEqual([report.thisWeek.focusMinutes, report.lastWeek.focusMinutes, report.focusChangeRate], [70, 50, .4]);
  assert.deepEqual([report.thisWeek.completedBlocks, report.thisWeek.blocks, report.thisWeek.completedTasks], [1, 2, 1]);
  assert.deepEqual([report.thisWeek.solvedMistakes, report.thisWeek.advancedCards], [1, 1]);
  assert.deepEqual([report.thisWeek.answers, report.thisWeek.correctAnswers, report.lastWeek.answers], [3, 2, 1]);
  assert.equal(report.actualScores[0].scaled, 120);
  assert.equal(report.latest?.projectedTotal, 120);
  assert.deepEqual(report.benchmarks.map((row) => row.gap), [10, 20]);
  assert.equal(report.recentChange?.delta, 30);
  assert.match(report.priorities[0], /<导数>.*15 分钟/);
  const payload = `Robin's R&D "A" +2 &amp; <strong>笔记</strong>\n[讲义](notes.md)\n+ 行首文本`;
  const html = weeklyReportHtml(report, payload);
  assert.ok(html.startsWith("<!doctype html>"));
  assert.ok(html.includes("&lt;数学&amp;&gt;") && html.includes("&lt;em&gt;目标专业&lt;/em&gt;"));
  assert.ok(html.includes("Robin&#39;s R&amp;D &quot;A&quot; +2") && html.includes("&lt;strong&gt;笔记&lt;/strong&gt;"));
  assert.ok(!html.includes("<em>") && !html.includes("<strong>"));
  const markdown = weeklyReportMarkdown(report, payload);
  assert.ok(markdown.includes(`Robin's R&D "A" +2 &amp; &lt;strong&gt;笔记&lt;/strong&gt;`));
  assert.ok(markdown.includes("折算参考总分 +30 分"));
  assert.ok(markdown.includes("\\[讲义\\]\\(notes.md\\)\n  \\+ 行首文本"));
  assert.doesNotMatch(markdown, /&amp;amp;|&#39;|&quot;|<strong>|\]\(notes\.md\)/);
});

test("周报排除重开与降级卡片，撤回评分恢复原攻克日期", () => {
  const now = new Date(2026, 11, 7, 12);
  const day = "2026-12-07";
  const masteredAt = new Date(2026, 11, 5, 9).toISOString();
  const updatedAt = now.toISOString();
  const parent = { mastery: "mastered" as const, masteredAt, reviewStage: 4 };
  const reopen = reviewMistake("reopen", parent);
  const downgrade = reviewMistake("downgrade", parent);
  const stale = reviewMistake("old-reopened", { ...parent, mastery: "reviewing", updatedAt, lastReviewedAt: day });
  const staleForgot = reviewMistake("old-forgot", { ...parent, mastery: "unmastered", updatedAt, lastReviewedAt: day });
  const legacy = reviewMistake("old-mastered", { ...parent, masteredAt: undefined, updatedAt, lastReviewedAt: day });
  const memorize = reviewMistake("mem", { ...parent, cardType: "memorize" });
  const initial = { ...createEmptyStudyState(), mistakes: [reopen, downgrade, stale, staleForgot, legacy, memorize] };
  const count = (state: StudyState) => buildWeeklyReport(state, [], [], now).thisWeek.solvedMistakes;
  assert.equal(count(initial), 3);
  assert.equal(getMistakeMasteredAt(downgrade, "mastered", updatedAt), masteredAt);
  const reopened = { ...reopen, mastery: "reviewing" as const, masteredAt: getMistakeMasteredAt(reopen, "reviewing", updatedAt) };
  const reopenedState = updateMistakes(initial, [reopened, ...initial.mistakes.slice(1)], updatedAt);
  const forgotten = { ...downgrade, mastery: "unmastered" as const, masteredAt: getMistakeMasteredAt(downgrade, "unmastered", updatedAt) };
  assert.equal(reopened.masteredAt, undefined);
  assert.equal(forgotten.masteredAt, undefined);
  assert.equal(getMistakeMasteredAt(reopened, "mastered", updatedAt), updatedAt);
  const rated = applyMistakeReview(reopenedState, downgrade, forgotten, updatedAt)!;
  assert.equal(count(rated.state), 1);
  const undone = undoMistakeReview(rated.state, rated.undo);
  assert.equal(undone.mistakes[1].masteredAt, masteredAt);
  assert.equal(count(undone), 2);
});

test("211 均衡择校以同层为主，本校优先但不降线，拒绝跨多档凑数", async () => {
  const state = createEmptyStudyState();
  const recommend = (undergradSchool: string) => generateSchoolRecommendations({
    ...state, preferAi: false, profile: { ...state.userProfile, undergradTier: "211", undergradSchool, targetMajorQuery: "085404 计算机技术" },
  });
  const { recommendations: list } = await recommend("合工大");
  assert.ok(list.length >= 16);
  assert.equal(new Set(list.map(r => r.universityName)).size, list.length);
  const peers = list.filter(r => r.tags.includes("211") && !r.tags.includes("985"));
  assert.ok(peers.length >= 10);
  assert.ok(peers.filter(r => r.tier === "target").length >= 8);
  assert.ok(list.every(r => r.tags.some(tag => ["985", "211", "双一流", "双非强势"].includes(tag))));
  assert.ok(list.every(r => !["清华大学", "北京大学", "浙江大学"].includes(r.universityName)));
  assert.equal(list[0].universityName, "合肥工业大学");
  assert.ok(list[0].specialBadges.includes("本校"));
  assert.equal(list[0].publishedLine, 358);
  assert.equal(list[0].publishedLine, (await recommend("")).recommendations.find(r => r.universityName === list[0].universityName)?.publishedLine);
  assert.ok(list[0].risks.some(r => r.includes("同比上升 32")));
  assert.ok(list.every(r => r.estimatedRetestScore === null && (r.tier === "reference" || r.publishedYear === 2026)));
  const hot = (await recommend("北京邮电大学")).recommendations.find(r => r.universityName === "北京邮电大学");
  assert.equal(hot?.tier, "reference");
  assert.equal(hot?.publishedLine, undefined);
  assert.equal(buildUniversityFromRecommendation(hot!).targetLevel, "none");
  assert.ok(list.some(r => r.tier === "reach" && r.tags.includes("985")));
  assert.ok(hot?.specialBadges.includes("本校"));
  assert.ok(!(await recommend("北京")).recommendations.some(r => r.specialBadges.includes("本校")));
});

test("本校和同档推荐仍受分区、专业代码约束，意向区域可改变排序", async () => {
  const state = createEmptyStudyState();
  const recommend = (targetMajorQuery: string, preferredRegions: string[]) => generateSchoolRecommendations({
    ...state, preferAi: false, profile: { ...state.userProfile, undergradTier: "211", undergradSchool: "云南大学",
      regionZonePreference: "a_only", targetMajorQuery, preferredRegions },
  });
  for (const region of ["yangtze", "beijing_tianjin"]) {
    const { recommendations: list } = await recommend("计算机技术", [region]);
    assert.ok(list[0].inPreferredRegion);
    assert.ok(list.every(r => r.regionZone === "A区" && r.majorCode === "085404"));
  }
  const { recommendations: energy } = await recommend("080700", []);
  assert.ok(energy.length >= 6 && energy.every(r => r.majorCode === "080700" && !r.examMajor.includes("408")));
  assert.ok(energy.some(r => r.universityName === "华北电力大学" && r.tier === "target"));
  const { recommendations: empty } = await recommend("999999 计算机技术", []);
  assert.equal(empty.length, 0);
});

test("AI 仅能在已有候选中排序，不覆盖分区、本校、分档或专业；备份和导入保留来源和公示年份", async t => {
  const state = createEmptyStudyState();
  const profile = { ...state.userProfile, undergradSchool: "合肥工业大学", undergradTier: "211" as const,
    regionZonePreference: "a_only" as const, targetMajorQuery: "085404 计算机技术" };
  const aiConfig = { ...state.aiConfig, enabled: true, baseUrl: "https://example.test/v1", model: "fixture", apiKey: "test-secret" };
  const payload = [
    { universityName: "云南大学", reason: "区外" },
    { universityName: "南京航空航天大学", tier: "safety", majorCode: "999999", reason: "对照真题" },
    { universityName: "南京航空航天大学", reason: "重复" },
    { universityName: "合肥工业大学", tier: "safety", reason: "专项练习" },
  ];
  withGlobals(t, { fetch: async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ recommendations: payload }) } }],
  })) });
  const { recommendations, engine } = await generateSchoolRecommendations({ ...state, profile, aiConfig, preferAi: true });
  assert.equal(engine, "ai");
  assert.equal(recommendations[0].universityName, "合肥工业大学");
  assert.match(recommendations[0].examMajor, /408/);
  assert.equal(recommendations[1].universityName, "南京航空航天大学");
  assert.equal(recommendations[1].tier, "target");
  assert.equal(recommendations.filter(r => r.universityName === "南京航空航天大学").length, 1);
  assert.ok(recommendations.every(r => r.majorCode === "085404" && r.regionZone === "A区"));
  const restored = validateBackupWorkspace({ ...state, universities: [], recommendations });
  assert.ok(restored?.recommendations[0].directorySource?.url.includes("hfut.edu.cn"));
  const imported = buildUniversityFromRecommendation(recommendations[0]);
  assert.deepEqual(imported.majors[0].stats.map(s => [s.year, s.retestScore, s.admitted]), [[2026, 358, null], [2025, 326, null]]);
  assert.match(imported.majors[0].stats[0].notes, /统考计划41人/);
  assert.equal(restored?.recommendations[0].publishedLine, 358);
  assert.ok(!recommendations.some(r => r.universityName === "上海大学"));
  payload.length = 0;
  const fallback = await generateSchoolRecommendations({ ...state, profile, aiConfig, preferAi: true });
  assert.equal(fallback.engine, "offline");
  assert.equal(fallback.recommendations.length, recommendations.length);
});

test("不同本科层次、备考情况、风险及分区偏好影响梯队，稀缺方向不调换梯队凑数", async () => {
  const state = createEmptyStudyState();
  const recommend = async (patch: Partial<typeof state.userProfile>) => (await generateSchoolRecommendations({
    ...state, preferAi: false, profile: { ...state.userProfile, targetMajorQuery: "085404", undergradTier: "211", ...patch },
  })).recommendations;
  const first = await recommend({ undergradTier: "985" });
  assert.ok(first.slice(0, 3).every(r => r.tier === "target" && r.tags.includes("985") && r.publishedYear));
  assert.ok(first.filter(r => r.tags.includes("985")).length >= 8);
  const normal = await recommend({ undergradTier: "public_first" });
  assert.ok(normal.every(r => !r.tags.includes("985")));
  const aggressive = await recommend({ riskPreference: "aggressive", gpaRank: "top10", englishLevel: "cet6_550" });
  const conservative = await recommend({ riskPreference: "conservative", gpaRank: "after50", crossMajorMode: "cross" });
  assert.ok(aggressive.filter(r => r.tier === "reach").length > conservative.filter(r => r.tier === "reach").length);
  assert.equal(aggressive.find(r => r.universityName === "合肥工业大学")?.tier, "target");
  assert.equal(conservative.find(r => r.universityName === "合肥工业大学")?.tier, "reach");
  assert.ok(conservative.every(r => r.tier !== "safety"));
  const west = await recommend({ regionZonePreference: "b_preferred" });
  assert.ok(west.slice(0, 2).every(r => r.regionZone === "B区" && r.publishedYear === 2026 && r.tier === "target"));
  assert.ok(west.every(r => r.regionZone !== "B区" || r.publishedYear || r.tier === "reference"));
  const sparse = await recommend({ targetMajorQuery: "080700", undergradTier: "public_first" });
  assert.ok(sparse.length < 10 && sparse.every(r => r.tier !== "safety"));
});

test("招录库每条公示可追溯、同项目年度唯一，每个项目都能精确定位院校和专业", () => {
  assert.ok(admissionRows.length >= 2562);
  assert.ok(admissionRows.filter(r => r.admitted != null || r.total != null).length >= 846);
  for (const p of admissionProjects) {
    assert.ok(p.college && p.name && getUniversityMajorRecords(p.school).some(r => r.majorCode === p.code), p.key);
    assert.equal(new Set(p.years.map(r => r.source.year)).size, p.years.length, p.key);
    for (const r of p.years) {
      for (const url of [r.source.url, r.source.planUrl].filter(Boolean)) {
        assert.ok(new URL(url!).hostname.endsWith(".edu.cn"));
      }
      assert.ok(r.line == null || (r.line >= 100 && r.line <= 500), p.key);
      if (r.first != null && r.transfer != null) assert.equal(r.total, r.first + r.transfer + (r.exempt ?? 0));
    }
  }
});

test("相同专业分院系、学习方式及方向，名额少、计划下调、跨年缺口均不评保底", () => {
  const projects = schoolProjects("南京航空航天大学", "081200").filter(p => p.years[0].source.year === 2026);
  assert.deepEqual(projects.map(p => p.years[0].line).sort(), [264, 267, 340]);
  assert.equal(selectProject(projects, "全日制", "no")?.years[0].line, 340);
  const hfut = schoolProjects("合肥工业大学", "085404");
  assert.equal(hfut.length, 2);
  assert.ok(hfut.every(p => !assessProject(p).canBeSafety));
  const [main, small] = hfut;
  assert.ok(assessProject(small).warnings.some(s => s.includes("仅 8 人")));
  const [latest, previous] = main.years;
  const stable = { ...main, years: [{ ...latest, line: previous.line }, previous] };
  assert.ok(assessProject(stable).canBeSafety);
  assert.ok(!assessProject({ ...stable, years: [{ ...stable.years[0], plan: 20 }, previous] }).canBeSafety);
  assert.ok(!assessProject({ ...stable, years: [latest] }).canBeSafety);
  assert.ok(!assessProject({ ...stable, years: [{ ...latest, plan: 0 }] }).canRate);
  const sh = schoolProjects("上海大学", "085404");
  assert.equal(selectProject(sh, "全日制", "yes"), undefined);
  assert.equal(selectProject(sh, "非全日制", "yes")?.years[0].plan, 80);
});

test("只用统考口径计算报录比，区分未公布、录取总数和零录取", () => {
  const ujs = schoolProjects("江苏大学", "085404");
  const full = selectProject(ujs, "全日制", "no")!;
  const part = selectProject(ujs, "非全日制", "no")!;
  assert.equal(unifiedRatio(full.years[0]), "6.5:1");
  assert.equal(part.years[0].admitted, 5);
  assert.equal(unifiedRatio({ ...full.years[0], admitted: 0 }), "");
  const njupt = selectProject(schoolProjects("南京邮电大学", "085404"), "全日制", "no")!;
  const stat = projectStats(njupt, "m", () => "s")[0];
  assert.equal(stat.admitted, null);
  assert.equal(stat.applyAdmitRatio, "");
  assert.equal(stat.exemptAdmitted, 27);
  assert.match(stat.notes, /录取人数243人/);
});

test("重复导入仅补年度，保留手工分数和原专业标识，院系和学习方式不同分开入库", async () => {
  const state = createEmptyStudyState();
  const { recommendations } = await generateSchoolRecommendations({
    ...state, preferAi: false, profile: { ...state.userProfile, undergradSchool: "合工大", undergradTier: "211", targetMajorQuery: "085404" },
  });
  const incoming = buildUniversityFromRecommendation(recommendations[0]).majors[0];
  const mine = { ...incoming, id: "saved", notes: "手记", stats: [{ ...incoming.stats[0], majorId: "saved", retestScore: 357 }] };
  assert.ok(sameProgram(mine, incoming));
  assert.ok(!sameProgram(mine, { ...incoming, college: "卓越工程师学院" }));
  assert.ok(!sameProgram(mine, { ...incoming, studyMode: "非全日制" }));
  const updated = supplementProgram(mine, incoming);
  assert.deepEqual(updated.stats.map(s => s.retestScore), [357, 326]);
  assert.equal(updated.notes, "手记");
  assert.ok(updated.stats.every(s => s.majorId === "saved"));
  assert.deepEqual(supplementProgram(updated, incoming), updated);
});

test("海南大学的拟录取汇总与实际录取分开，广西大学按培养方式区分复试线", () => {
  const projects = schoolProjects("海南大学", "085404");
  assert.deepEqual(projects[0].years.map(r => [r.source.year, r.provisional]), [[2026, 28], [2025, 10]]);
  const stat = projectStats(projects[0], "m", () => "s")[0];
  assert.equal(stat.admitted, null);
  assert.equal(stat.retestEnterCount, 37);
  assert.match(stat.notes, /拟录取（不含推免）28人/);
  assert.match(stat.notes, /计划含推免30人/);
  for (const [year, count] of [[2025, 3757], [2026, 3777]]) {
    const summary = admissionRows.filter(r => r.source.school === "海南大学" && r.source.year === year);
    assert.equal(summary.reduce((total, r) => total + (r.provisional ?? 0), 0), count);
  }
  const gx = schoolProjects("广西大学", "085801");
  assert.equal(selectProject(gx, "全日制", "yes")?.years[0].line, 270);
  assert.equal(selectProject(gx, "非全日制", "yes")?.years[0].line, 254);
});

test("意向院校离线生成和无原文的 AI 补全不写入历史估分，简章提取只保留可查数值", async t => {
  const state = createEmptyStudyState();
  const input = { universityName: "合肥工业大学", majorQuery: "085404 计算机技术" };
  const offline = await acquireTargetUniversityInfo(input, { ...state.aiConfig, enabled: false });
  assert.deepEqual(offline.university.majors[0].stats, []);
  assert.equal(offline.university.majors[0].studyMode, "待核实");
  const aiConfig = { ...state.aiConfig, enabled: true, baseUrl: "https://example.test/v1", model: "fixture", apiKey: "test-secret" };
  const payload = { stats: [{ year: 2025, retestScore: 326 }, { year: 2024, retestScore: 377 },
    { year: 2026, retestScore: 358, admitted: 42, applyAdmitRatio: "8:1" }, { year: 2026, retestScore: 380 }] };
  withGlobals(t, { fetch: async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(payload) } }],
  })) });
  const knowledge = await acquireTargetUniversityInfo(input, aiConfig);
  assert.equal(knowledge.sourceMode, "ai_knowledge");
  assert.deepEqual(knowledge.university.majors[0].stats, []);
  const guide = await acquireTargetUniversityInfo({
    ...input, rawGuideText: "计算机技术复试线，2025 年 326 分，2026 年 358 分。",
  }, aiConfig);
  assert.equal(guide.sourceMode, "guide_ai");
  assert.deepEqual(guide.university.majors[0].stats.map(s => [s.year, s.retestScore, s.admitted, s.applyAdmitRatio]),
    [[2026, 358, null, ""], [2025, 326, null, ""]]);
});

test("报录比随人数重算，缺项与零录取清空，拒绝联培时排除中外合作项目", () => {
  assert.equal(admissionRatio(489, 50), "9.8:1");
  assert.equal(admissionRatio(489, 0), "");
  assert.equal(admissionRatio(489, null), "");
  const programs = schoolProjects("杭州电子科技大学", "085400");
  assert.match(selectProject(programs, "全日制", "yes")!.college, /中外合作/);
  assert.equal(selectProject(programs, "全日制", "no"), undefined);
});

test("离线自动切分一两道原题，单题行内答案不会被当作文末答案表", async () => {
  const first = "1. 以下哪种数据结构遵循先进先出原则？\nA. 栈\nB. 队列\nC. 树\nD. 图\n答案：B\n解析：队列先进先出。";
  const second = "2. 二分查找的时间复杂度是？\nA. O(1)\nB. O(n)\nC. O(log n)\n答案：C";
  const generate = (referenceText: string) => generateBankFromMaterial({
    title: "随测", subjectCategory: "专业课", sourceSummary: "", selectedChapters: [], referenceText,
    referenceImages: [], questionCount: 10, types: ["single"], difficulty: "medium",
    aiConfig: createEmptyStudyState().aiConfig, preferAi: false,
  });
  const one = await generate(first);
  assert.deepEqual(one.pack.questions.map(q => q.answer), ["B"]);
  assert.equal(one.pack.questions[0].analysis, "队列先进先出。");
  const two = await generate(first + "\n" + second);
  assert.deepEqual(two.pack.questions.map(q => q.answer), ["B", "C"]);
  for (const answer of ["", "答案：F"]) {
    const missing = await generate(second.replace("答案：C", answer));
    const [q] = missing.pack.questions;
    assert.equal(q.type, "short");
    assert.match(q.stem, /C\. O\(log n\)/);
    assert.match(q.answer, /自评/);
    assert.match(missing.warnings.join(""), /自评/);
  }
});

test("同步后各科合计等于目标总分，自动书单覆盖所有考试类别，旧简称书目不会再次导入", () => {
  const university = { ...SEED_UNIVERSITIES[0], name: "合肥工业大学", shortName: "合工大" };
  const stat = SEED_UNIVERSITIES.flatMap(u => u.majors).flatMap(m => m.stats)[0];
  const major = targetMajor("085404", { referenceBooks: "408 统考大纲", stats: [{ ...stat, year: 2026, retestScore: 358 }] });
  const { subjects, materials } = buildSyncedPlanForGoal({
    university, major, currentStudyState: createEmptyStudyState(), safetyMargin: 15, regenerateTodayBlocks: false,
  }).nextStudyState;
  assert.equal(subjects.reduce((sum, s) => sum + s.targetScore, 0), 373);
  assert.deepEqual(new Set(materials.map(m => m.subjectCategory)), new Set(["政治", "英语", "数学", "专业课"]));
  const book = materials.find(m => m.title.includes("参考书目："))!;
  assert.ok(book.title.startsWith(university.name));
  assert.doesNotMatch(book.note, /指定书目/);
  const old = { ...book, title: book.title.replace(university.name, university.shortName).replace("参考书目：", "指定参考书：") };
  const imported = buildStudyMaterialsFromMajor({ ...getGoalMaterialParameters(university.name, major), existingMaterials: [old] });
  assert.ok(!imported.some(m => m.title === book.title));
});

test("当日待办、模板和智能排程避开已过时段，次日不受影响，同章节只安排一次", () => {
  const now = new Date(2026, 11, 4, 21, 18);
  const notBefore = earliestStudyMinute(planningDate, now);
  assert.equal(notBefore, 1280);
  assert.equal(earliestStudyMinute("2026-12-05", now), 0);
  const [subject] = syncSubjectsForMajor(targetMajor("085404"), []).subjects;
  const title = subject.name + " · " + subject.topics[0].title;
  const task = planningTask("today", { title, subjectId: subject.id, subjectCategory: subject.category });
  const state = { tasks: [task], dailyBlocks: [] };
  const scheduled = scheduleTaskInFirstSlot(state, task.id, planningDate, planId(), notBefore);
  assert.equal(scheduled.kind, "created");
  assert.equal(scheduled.block.startTime, "21:20");
  const template = planningBlock("early", "08:00", "08:45");
  assert.equal(replaceWithNearestBlocks([], planningDate, [template], notBefore).blocks[0].startTime, "21:20");
  const request = planningRequest({ subjects: [subject], tasks: [task] });
  const blocks = buildLocalDailySchedule(request).blocks;
  assert.equal(blocks.filter(b => b.title === title).length, 1);
  assert.equal(blocks.find(b => b.title === title)?.linkedTaskId, task.id);
  assert.equal(buildLocalDailySchedule({ ...request, notBefore }).blocks[0].startTime, "21:20");
  const late = buildLocalDailySchedule({ ...request, notBefore: 1430 });
  assert.equal(late.blocks.length, 0);
  assert.match(late.warning ?? "", /明天/);
});

test("换专业后智能排程不再推荐归档章节，保留手动任务和原时间块", () => {
  const archived = syncSubjectsForMajor(targetMajor("085404"), []).subjects.find(s => s.category === "数学")!;
  const subjects = syncSubjectsForMajor(targetMajor("125300"), []).subjects;
  const title = archived.name + " · " + archived.topics[0].title;
  const old = planningTask("old", { title });
  const manual = planningTask("manual", { title: "整理初等数学笔记" });
  const request = planningRequest({ subjects, archivedExamSubjects: [archived], tasks: [old, manual],
    dailyBlocks: [planningBlock("earlier", "08:00", "08:45", { title })] });
  const { blocks } = buildLocalDailySchedule(request);
  assert.ok(blocks.some(b => b.linkedTaskId === manual.id));
  assert.ok(!blocks.some(b => b.linkedTaskId === old.id));
  assert.equal(request.dailyBlocks?.[0].title, title);
});

test("考试当天新建工作区默认下一届，周任务只安排在初试之前", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 19, 9) });
  const fresh = createEmptyStudyState();
  assert.deepEqual(fresh.examTarget, defaultExamTarget(2028));
  assert.equal(fresh.examMilestoneDate, fresh.examTarget.date);
  const subjects = syncSubjectsForMajor(targetMajor("125300"), []).subjects;
  const makeTasks = (date: string) => buildWeeklyTasks(buildPlanningContext({
    subjects, tasks: [], examTarget: defaultExamTarget(2027),
  }, date), [], planId());
  const lastWeek = makeTasks("2026-12-17");
  assert.ok(lastWeek.length > 0 && lastWeek.every(task => task.date < "2026-12-19"));
  assert.deepEqual(makeTasks("2026-12-19"), []);
  assert.deepEqual(makeTasks("2026-12-20"), []);
});

test("中文和新闻本专业分开推荐，历史分数标年份，院校画像不充当招录证据", async () => {
  const state = createEmptyStudyState();
  const profile = applyBackgroundProfileChange(state.userProfile, {
    undergradSchool: "安徽师范大学", undergradTier: "public_first", undergradMajor: "汉语言文学",
  });
  assert.match(profile.targetMajorQuery, /^050100/);
  assert.match(applyBackgroundProfileChange(profile, { undergradMajor: "新闻学" }).targetMajorQuery, /^055200/);
  const { recommendations } = await generateSchoolRecommendations({ ...state, preferAi: false, profile });
  assert.ok(recommendations.length > 1 && recommendations.every(item => item.majorCode === "050100"));
  assert.equal(recommendations.find(item => item.schoolMatch === "home")?.tier, "reference");
  const jiangsu = recommendations.find(item => item.universityName === "江苏大学")!;
  assert.equal(jiangsu.publishedYear, 2026);
  assert.equal(jiangsu.publishedLine, undefined);
  assert.match(jiangsu.reasons.join(" "), /2025 年复试线 380 分/);
  assert.equal(getLedgerDefaults({ code: "biz1", name: "业务课一", fullScore: 150 }, "mock").title, "业务课一 · 模考");
});

test("本科快选与目标方向一致，学校名和未识别输入不生成虚构考纲", () => {
  const profile = createEmptyStudyState().userProfile;
  const directions = [["电子科学与技术", "080900"], ["广播电视工程", "081000"],
    ["应用物理学", "070200"], ["信息与计算科学", "070100"]];
  const catalog = mergeSchoolUndergradMajors("南京邮电大学", {
    offlineMajors: directions.map(([name]) => ({ name, disciplineName: "", categoryName: "", categoryCode: "", isFeatured: false })),
  });
  for (const [name, code] of directions) {
    assert.equal(catalog.find(item => item.name === name)?.majorCode, code);
    const auto = applyBackgroundProfileChange(profile, { undergradMajor: name });
    assert.equal(auto.targetMajorQuery.slice(0, 6), code);
    assert.equal(auto.degreePreference, "academic");
  }
  const valid = applyBackgroundProfileChange(profile, { undergradMajor: "软件工程" });
  for (const undergradMajor of ["南京邮电大学", "南京软件学院", "随意填写", "计算机测试abc", ""]) {
    const invalid = applyBackgroundProfileChange(valid, { undergradMajor });
    assert.equal(invalid.targetMajorQuery, "");
    if (undergradMajor) assert.deepEqual(deriveStep2FromProfile(invalid).suggestedGroups, []);
    assert.equal(applyBackgroundProfileChange(invalid, { undergradMajor: "软件工程" }).targetMajorQuery, valid.targetMajorQuery);
  }
});

test("多代码科目保留旧成绩标识，GitHub 首词无结果时再查第二门", async t => {
  const subject = "811 数据结构 / 812 操作系统";
  const paper = { ...splitExamSubject(subject, "biz2"), category: "专业课" as const, fullScore: 150 };
  assert.equal(examSubjectName(paper), subject);
  assert.equal(examSubjectKey(paper), "811:数据结构/812操作系统");
  const params = { subject, category: "past_paper", yearRange: "all", onlyTrusted: false, preferPdf: false } as const;
  assert.equal(buildExamSearchQuery({ ...params, subject: "811数据结构或812操作系统" }, "github"), "数据结构 考研");
  assert.equal(buildExamSearchQuery({ ...params, subject: "408 计算机" }, "github"), "408 计算机 考研 真题");
  const queries: string[] = [];
  withGlobals(t, {
    window: { __TAURI_INTERNALS__: {} },
    __gradpathTestSqlite: { invoke: async (_command: string, args: { req: { url: string } }) => {
      queries.push(new URL(args.req.url).searchParams.get("q")!);
      return { ok: true, status: 200, body: JSON.stringify({ items: [] }) };
    } },
  });
  await executeResourceSearch({ ...createEmptyStudyState().searchConfig, provider: "github", apiKey: "" }, params);
  assert.deepEqual(queries, ["数据结构 考研", "操作系统 考研"]);
});

test("零进度不推断弱项，基础期周计划优先安排非政治科目，深夜改排保留明天原计划", () => {
  const subjects = syncSubjectsForMajor(targetMajor("085404"), []).subjects;
  const ctx = buildPlanningContext({ subjects, tasks: [], examTarget: { date: "2027-12-18", label: "初试" } }, planningDate);
  assert.deepEqual(ctx.weakSubjects, []);
  const tasks = buildWeeklyTasks(ctx, [], planId(), 0);
  const late = buildWeeklyTasks(ctx, [], planId(), 1430);
  assert.equal(late.length, tasks.length);
  assert.ok(late.every(task => task.date > planningDate));
  assert.deepEqual(buildWeeklyTasks({ ...ctx, daysLeft: 1 }, [], planId(), 1430), []);
  assert.notEqual(tasks[0].subjectCategory, "政治");
  assert.ok(tasks.some(item => item.subjectCategory === "政治"));
  const candidates = buildDailyTemplate(ctx, "balanced", planId());
  assert.equal(replaceWithNearestBlocks([], planningDate, candidates, 1430).added, 0);
  const existing = planningBlock("saved", "08:00", "09:00");
  const result = replaceWithNearestBlocks([existing], planningDate, candidates, 0, "append");
  assert.ok(result.added > 0);
  assert.ok(result.blocks.includes(existing));
  assertNonOverlapping(result.blocks);
  assert.equal(milestoneCountdown(0), "今天");
});

test("志愿池展示原表录取人数，不用总录取人数折算统考报录比", () => {
  const stat = { applicants: 1496, admitted: null, applyAdmitRatio: "", notes: "校方公示 · 录取人数243人 · 参考" };
  assert.equal(admissionSummary(stat), "报 1496 / 录 243");
  assert.equal(admissionSummary({ ...stat, admitted: 160 }), "报 1496 / 统考录 160");
  assert.equal(admissionSummary({ ...stat, applyAdmitRatio: "9.4:1" }), "报录比 9.4:1");
});

test("副驾在复试页就地解释调剂流程，其他页面仍提供跳转", async () => {
  const state = createEmptyStudyState();
  const params = { userInput: "如何制定调剂预案？", history: [], studyState: state,
    aiConfig: state.aiConfig, searchConfig: state.searchConfig };
  const here = await runCopilotTurn({ ...params, activeTab: "retest" });
  assert.match(here.reply, /调剂公告/);
  assert.deepEqual(here.actions, []);
  const other = await runCopilotTurn({ ...params, activeTab: "schedule" });
  assert.ok(other.actions.some(a => a.kind === "tab" && a.tab === "retest"));
});

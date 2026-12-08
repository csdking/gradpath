import { resolveBankExam } from "../utils/examScheme";
import { errorMessage } from "../utils/errorMessage";
import {
  ClipboardList,
  Download,
  FileDown,
  Play,
  RotateCcw,
  Shuffle,
  Timer,
  Trash2,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type {
  QuestionBankOrigin,
  QuestionBankPack,
} from "../types/questionBank";
import {
  SUBJECT_CATEGORIES,
  type StudyMaterial,
  type SubjectCategory,
} from "../types/study";
import { findAttempt } from "../utils/questionAttempts";
import {
  PRACTICE_DRAFT_KEY,
  readPracticeDraft,
} from "../utils/questionPractice";
import { QuestionBankManageModal } from "./QuestionBankManageModal";
import { LazyOverlay } from "./ErrorBoundary";
import { updateQuestionBanks } from "../utils/questionReview";
const ExamPaperComposerPanel = lazy(() => import("./ExamPaperComposerPanel").then((module) => ({ default: module.ExamPaperComposerPanel })));
const QuestionRoundMatrix = lazy(() => import("./QuestionRoundMatrix").then((module) => ({ default: module.QuestionRoundMatrix })));

import type { QuestionBankViewProps, BankSubTab } from "./questionBank/bankTypes";
import { useBankPractice } from "./questionBank/BankPracticeRunner";
import { BankGeneratePanel } from "./questionBank/BankGeneratePanel";
import { BankSyncPanel, useBankPackExport } from "./questionBank/BankSyncPanel";
import { BankActionModals, type MockSetup, type PdfSetup } from "./questionBank/BankActionModals";
import { getRecommendedMockMinutes, ORIGIN_META } from "./questionBank/bankPresentation";
export type { BankSubTab } from "./questionBank/bankTypes";

export function QuestionBankView({
  shortcutsBlocked,
  questionBanks,
  questionAttempts,
  remoteBankSources,
  materials,
  mistakes,
  aiConfig,
  incomingDraft,
  onConsumeIncomingDraft,
  pendingSubTabToken,
  onConsumeSubTabToken,
  onUpdateStudy,
  onChangeRemoteSources,
  onRequestDeleteBank,
  onAddMistakeFromQuestion,
  onBatchAddMistakes,
  onRecordMockExamPaper,
  onOpenAiConfig,
  onNotify,
  subjects,
}: QuestionBankViewProps) {
  const onChangeQuestionBanks = (update: QuestionBankPack[] | ((current: QuestionBankPack[]) => QuestionBankPack[]), message?: string) =>
    onUpdateStudy((state) => updateQuestionBanks(state, typeof update === "function" ? update(state.questionBanks) : update), message);
  const [subTab, setSubTab] = useState<BankSubTab>("practice");
  const [studioMode, setStudioMode] = useState<"generate" | "compose">("generate");
  const [composerOpened, setComposerOpened] = useState(false);
  const inStudio = subTab === "generate" || subTab === "compose";
  const openStudio = (mode: "generate" | "compose") => {
    setStudioMode(mode);
    setSubTab(mode);
    if (mode === "compose") setComposerOpened(true);
  };
  const [subjectFilter, setSubjectFilter] = useState<SubjectCategory | "通用" | "全部">(
    "全部",
  );
  const [originFilter, setOriginFilter] = useState<QuestionBankOrigin | "全部">("全部");
  const [instantFeedbackDefault, setInstantFeedbackDefault] = useState(true);

  const [managedBankId, setManagedBankId] = useState<string | null>(null);
  const managedBank = questionBanks.find((pack) => pack.id === managedBankId);
  const [matrixBankId, setMatrixBankId] = useState<string | null>(null);
  const matrixBank = questionBanks.find((pack) => pack.id === matrixBankId);
  const consumedToken = useRef<string | null>(null);

  const [mockSetupModal, setMockSetupModal] = useState<MockSetup | null>(null);
  const [pdfExportModal, setPdfExportModal] = useState<PdfSetup | null>(null);
  const [requestedMaterial, setRequestedMaterial] = useState<{ id: string; material: StudyMaterial } | null>(null);
  const { runner, draftBanner, draft, startSession } = useBankPractice({
    subjects, questionBanks, questionAttempts, mistakes, onUpdateStudy, onNotify, onAddMistakeFromQuestion,
    onBatchAddMistakes, onRecordMockExamPaper, instantFeedbackDefault,
    shortcutsBlocked: shortcutsBlocked || Boolean(managedBank || matrixBank || mockSetupModal || pdfExportModal),
    onStart: () => setSubTab("practice"),
  });
  const { exportingPackJson, handleExportPackJson } = useBankPackExport(onNotify);

  useEffect(() => {
    if (incomingDraft) openStudio("generate");
  }, [incomingDraft?.id]);

  const [incomingComposerPdf, setIncomingComposerPdf] = useState<{
    id: string;
    filePath: string;
    title?: string;
  } | null>(null);

  useEffect(() => {
    if (!pendingSubTabToken || consumedToken.current === pendingSubTabToken.id) return;
    const { tab, material, localPdfPath, id, startPracticeBankId } = pendingSubTabToken;
    consumedToken.current = id;
    if (tab === "compose" || tab === "generate") openStudio(tab);
    else setSubTab(tab);
    if (tab === "compose") {
      setIncomingComposerPdf(localPdfPath || material ? { id, filePath: localPdfPath ?? "", title: material?.title } : null);
    } else if (tab === "generate" && material) {
      setRequestedMaterial({ id, material });
    }
    if (startPracticeBankId) {
      const pack = questionBanks.find((bank) => bank.id === startPracticeBankId);
      if (pack) {
        try {
          const raw = window.localStorage.getItem(PRACTICE_DRAFT_KEY);
          if (raw && readPracticeDraft(raw, questionBanks)) onNotify("已有进行中的草稿，请先继续或放弃");
          else startSession(pack, "mock_exam", 15, false);
        } catch (error) {
          onNotify(errorMessage("无法核对已有草稿，请从题库开启小卷", error));
        }
      }
    }
    onConsumeSubTabToken?.();
  }, [pendingSubTabToken?.id]);
  const filteredBanks = useMemo(() => {
    return questionBanks.filter((b) => {
      if (subjectFilter !== "全部" && b.subjectCategory !== subjectFilter) return false;
      if (originFilter !== "全部" && b.origin !== originFilter) return false;
      return true;
    });
  }, [questionBanks, subjectFilter, originFilter]);

  const getBankStats = (pack: QuestionBankPack) => {
    let attempted = 0;
    let correct = 0;
    let wrong = 0;
    for (const q of pack.questions) {
      const att = findAttempt(questionAttempts, pack.id, q.id).item;
      if (att?.bankId === pack.id && att.attemptCount > 0) {
        attempted += 1;
        if (att.isCorrect) correct += 1;
        else wrong += 1;
      }
    }
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : null;
    return { attempted, wrong, accuracy };
  };


  return (
    <div className={runner ? undefined : "mx-auto max-w-7xl space-y-6 px-6 py-5 lg:px-8"}>
      {runner ?? <>
      {/* 页头 */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-indigo-600" />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              刷题题库中心
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            在线刷题与错题本闭环，支持以你自己的考研 PDF / 照片 / 目录单独生成专属题库，并支持导入或订阅远程题库网站。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1 shadow-xs">
          {(
            [
              { id: "practice", label: "题库与刷题" },
              { id: "studio", label: "制题与组卷中心" },
              { id: "sync", label: "订阅与导入" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={(t.id === "studio" ? inStudio : subTab === t.id) ? "page" : undefined}
              onClick={() => t.id === "studio" ? openStudio(studioMode) : setSubTab(t.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition ${
                (t.id === "studio" ? inStudio : subTab === t.id)
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {draftBanner}
      {managedBank && (
        <QuestionBankManageModal
          pack={managedBank}
          onClose={() => setManagedBankId(null)}
          onSave={(update, message) => onChangeQuestionBanks(
            (banks) => banks.map((pack) => pack.id === managedBank.id ? update(pack) : pack),
            message,
          )}
        />
      )}

      {/* Tab 1：我的题库 & 刷题 */}
      {subTab === "practice" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(["全部", ...SUBJECT_CATEGORIES, "通用"] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSubjectFilter(sub)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition ${
                      subjectFilter === sub
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>

              <select
                value={originFilter}
                onChange={(e) =>
                  setOriginFilter(e.target.value as QuestionBankOrigin | "全部")
                }
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 focus:outline-none"
              >
                <option value="全部">全部来源</option>
                <option value="seed">内置示范</option>
                <option value="material_generated">个人资料生成</option>
                <option value="imported">本地导入</option>
                <option value="remote">在线订阅</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={instantFeedbackDefault}
                onChange={(e) => setInstantFeedbackDefault(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
              <span>单题即时核对解析（不勾选则交卷后统一判分）</span>
            </label>
          </div>

          {filteredBanks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              当前筛选下暂无题库包，你可以切换筛选、点击「从个人资料生成专属题库」或去导入 JSON。
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {filteredBanks.map((pack) => {
                const stats = getBankStats(pack);
                const originMeta = ORIGIN_META[pack.origin];
                const progressPct =
                  pack.questions.length > 0
                    ? Math.round((stats.attempted / pack.questions.length) * 100)
                    : 0;

                return (
                  <div
                    key={pack.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${originMeta.cls}`}
                            >
                              {originMeta.label}
                            </span>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                              {pack.subjectCategory}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {pack.questions.length} 题
                            </span>
                          </div>
                          <h3 className="mt-2 text-base font-bold text-slate-900">
                            {pack.title}
                          </h3>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setPdfExportModal({
                                pack,
                                includeAnswers: true,
                                durationMinutes: getRecommendedMockMinutes(
                                  pack.questions.length,
                                ),
                              })
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                            title="导出 A4 笔试试卷（PDF）"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={exportingPackJson}
                            onClick={() => void handleExportPackJson(pack)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                            title="导出为标准 .json 题库包"
                          >
                            <Download className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteBank(pack)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="删除题库包"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                        {pack.description}
                      </p>

                      {pack.materialSourceNote && (
                        <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] text-slate-500">
                          参考资料：{pack.materialSourceNote}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {pack.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                          >
                            {t}
                          </span>
                        ))}
                      </div>

                      {/* 进度与正确率 */}
                      <div className="mt-4 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            已刷 {stats.attempted} / {pack.questions.length} 题（{progressPct}%）
                          </span>
                          <span>
                            {stats.accuracy !== null
                              ? `当前正确率 ${stats.accuracy}%`
                              : "尚未开始练习"}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-600 transition-all"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => setManagedBankId(pack.id)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        管理题目
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatrixBankId(pack.id)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
                        多刷热力矩阵
                      </button>
                      <button
                        type="button"
                        onClick={() => startSession(pack, "second_round")}
                        className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                        二刷提分（曾错重点题）
                      </button>
                      <button
                        type="button"
                        onClick={() => startSession(pack, "sequential")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-indigo-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        顺序刷题
                      </button>
                      <button
                        type="button"
                        onClick={() => startSession(pack, "random")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap hover:bg-slate-50"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        随机抽题
                      </button>
                      <button
                        type="button"
                        onClick={() => startSession(pack, "wrong_only")}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap hover:bg-amber-100"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        错题重练 ({stats.wrong})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!pack.questions.length) {
                            onNotify("当前题库没有题目，请先添加题目");
                            return;
                          }
                          if (draft) {
                            onNotify("已有进行中的草稿，请先继续或放弃");
                            return;
                          }
                          const scoring = resolveBankExam(subjects, pack.subjectCategory, pack.title, pack);
                          setMockSetupModal({
                            pack, minutes: getRecommendedMockMinutes(pack.questions.length), shuffle: false,
                            examSubjectId: scoring.subject?.id ?? "",
                            examFullScore: scoring.fullScore,
                          });
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap hover:bg-rose-100"
                      >
                        <Timer className="h-3.5 w-3.5" />
                        限时模考
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {matrixBank && <LazyOverlay title="多刷热力矩阵" onClose={() => setMatrixBankId(null)}>
        <QuestionRoundMatrix pack={matrixBank} attempts={questionAttempts} onClose={() => setMatrixBankId(null)} />
      </LazyOverlay>}
      {inStudio && (
        <div className="flex flex-wrap gap-2" aria-label="制题与组卷模式">
          <button type="button" aria-pressed={studioMode === "generate"} onClick={() => openStudio("generate")}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
            资料/PDF/图片生题库
          </button>
          <button type="button" aria-pressed={studioMode === "compose"} onClick={() => openStudio("compose")}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700">
            跨年真题拼卷 / AI 仿写组卷
          </button>
        </div>
      )}

      {/* Tab 2：智能组卷（真题抽题拼卷 & AI 规律仿真模拟卷） */}
      {composerOpened && (
        <div hidden={subTab !== "compose"}>
          <Suspense fallback={<p role="status" className="text-sm text-slate-500">正在加载组卷工具…</p>}>
        <ExamPaperComposerPanel
          subjects={subjects}
          questionBanks={questionBanks}
          questionAttempts={questionAttempts}
          aiConfig={aiConfig}
          incomingLocalPdf={incomingComposerPdf}
          onConsumeIncomingLocalPdf={() => setIncomingComposerPdf(null)}
          onSavePaperPack={(pack, toastMsg) => {
            onChangeQuestionBanks(
              [pack, ...questionBanks],
              toastMsg || `已保存模拟试卷「${pack.title}」`,
            );
          }}
          onSaveAndStartMock={(pack, minutes) => {
            if (draft || !pack.questions.length) {
              onNotify(draft ? "已有进行中的草稿，请先继续或放弃" : "当前试卷没有题目，无法开启限时模考");
              return;
            }
            onChangeQuestionBanks(
              [pack, ...questionBanks],
              `已保存模拟卷「${pack.title}」并开启 ${minutes} 分钟限时模考`,
            );
            startSession(pack, "mock_exam", minutes, false);
          }}
          onOpenAiConfig={onOpenAiConfig}
          onNotify={onNotify}
        />
          </Suspense>
        </div>
      )}
      </>}
      <BankGeneratePanel visible={!runner && subTab === "generate"} aiConfig={aiConfig} materials={materials}
        incomingDraft={incomingDraft} onConsumeIncomingDraft={onConsumeIncomingDraft}
        requestedMaterial={requestedMaterial} onChangeQuestionBanks={onChangeQuestionBanks}
        startSession={startSession} onOpenAiConfig={onOpenAiConfig} onNotify={onNotify} />
      <BankSyncPanel visible={!runner && subTab === "sync"} questionBanks={questionBanks}
        remoteBankSources={remoteBankSources} onChangeQuestionBanks={onChangeQuestionBanks}
        onChangeRemoteSources={onChangeRemoteSources} onNotify={onNotify} />
      <BankActionModals subjects={subjects} mockSetupModal={mockSetupModal} setMockSetupModal={setMockSetupModal}
        pdfExportModal={pdfExportModal} setPdfExportModal={setPdfExportModal} startSession={startSession} onNotify={onNotify} />
    </div>
  );
}

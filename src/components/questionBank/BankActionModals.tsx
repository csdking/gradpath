import { EXAM_FULL_SCORE_OPTIONS, resolveBankExam } from "../../utils/examScheme";
import { errorMessage } from "../../utils/errorMessage";
import {
  FileDown,
  Timer,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { useModalEscape } from "../../hooks/useModalEscape";
import type {
  QuestionBankPack,
} from "../../types/questionBank";
import {
  type SubjectItem,
} from "../../types/study";
import { ExamExportButtons } from "../ExamExportButtons";
import { exportExamPaper } from "../../utils/examPaperPdfExport";
import type { StartBankPractice } from "./bankTypes";

export interface MockSetup {
  pack: QuestionBankPack;
  minutes: number;
  shuffle: boolean;
  examSubjectId: string;
  examFullScore: number;
}
export interface PdfSetup {
  pack: QuestionBankPack;
  includeAnswers: boolean;
  durationMinutes: number;
}

interface Props {
  subjects: SubjectItem[];
  mockSetupModal: MockSetup | null;
  setMockSetupModal: React.Dispatch<React.SetStateAction<MockSetup | null>>;
  pdfExportModal: PdfSetup | null;
  setPdfExportModal: React.Dispatch<React.SetStateAction<PdfSetup | null>>;
  startSession: StartBankPractice;
  onNotify: (message: string) => void;
}

export function BankActionModals({ subjects, mockSetupModal, setMockSetupModal, pdfExportModal, setPdfExportModal,
  startSession, onNotify }: Props) {
  const [exportingCardPdf, setExportingCardPdf] = useState(false);
  const cardPdfExportInProgress = useRef(false);

  const mockLayer = useModalEscape<HTMLDivElement>(() => setMockSetupModal(null), Boolean(mockSetupModal));
  const closePdf = () => {
    if (!cardPdfExportInProgress.current) setPdfExportModal(null);
  };
  const pdfLayer = useModalEscape<HTMLDivElement>(closePdf, Boolean(pdfExportModal));
  return (
    <>
      {/* 限时模考配置弹窗 */}
      {mockSetupModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setMockSetupModal(null)}
        >
          <div ref={mockLayer} role="dialog" aria-modal="true" aria-label="配置全真限时模考"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Timer className="h-5 w-5 text-rose-600" />
                  <h3 className="text-base font-bold text-slate-900">配置全真限时模考</h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {mockSetupModal.pack.title} · 共 {mockSetupModal.pack.questions.length} 题
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMockSetupModal(null)}
                aria-label="关闭模考配置"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-700">
                  选择模考限时（分钟）
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[15, 30, 60, 90, 120, 180].map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() =>
                        setMockSetupModal({ ...mockSetupModal, minutes: min })
                      }
                      className={`rounded-xl border py-2 text-xs font-semibold transition ${
                        mockSetupModal.minutes === min
                          ? "border-rose-500 bg-rose-50 text-rose-700"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {min} 分钟
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-600">
                  <span>自定义时长：</span>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={mockSetupModal.minutes}
                    onChange={(e) =>
                      setMockSetupModal({
                        ...mockSetupModal,
                        minutes: Math.max(
                          5,
                          Math.min(240, Number.parseInt(e.target.value, 10) || 15),
                        ),
                      })
                    }
                    className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                  <span className="text-slate-400">分钟（5–240）</span>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={mockSetupModal.shuffle}
                  onChange={(e) =>
                    setMockSetupModal({
                      ...mockSetupModal,
                      shuffle: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>随机打乱试题顺序（考前防背题序干扰）</span>
              </label>

              <div className="rounded-xl bg-amber-50/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800">
                模考统一在交卷后判分。倒计时归零会锁定答案，交卷后可查看折算分、导入错题或计入套卷与模考台账。
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-700">
                台账科目
                <select value={mockSetupModal.examSubjectId} className="mt-1 block w-full rounded-lg border p-1.5"
                  onChange={(event) => {
                    const examSubjectId = event.target.value;
                    const subject = subjects.find((item) => item.id === examSubjectId);
                    setMockSetupModal({ ...mockSetupModal, examSubjectId, examFullScore: subject?.fullScore ?? mockSetupModal.examFullScore });
                  }}>
                  <option value="">未指定科目</option>
                  {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-700">
                模考满分
                <select value={mockSetupModal.examFullScore} className="mt-1 block w-full rounded-lg border p-1.5"
                  onChange={(event) => setMockSetupModal({ ...mockSetupModal, examFullScore: Number(event.target.value) })}>
                  {[...new Set([...EXAM_FULL_SCORE_OPTIONS, mockSetupModal.examFullScore])].map((score) => <option key={score}>{score}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMockSetupModal(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setMockSetupModal(null);
                  startSession(
                    mockSetupModal.pack,
                    "mock_exam",
                    mockSetupModal.minutes,
                    mockSetupModal.shuffle,
                    mockSetupModal,
                  );
                }
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Timer className="h-3.5 w-3.5" />
                开始计时模考
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 导出 A4 笔试试卷（PDF）弹窗 */}
      {pdfExportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={closePdf}
        >
          <div ref={pdfLayer} role="dialog" aria-modal="true" aria-label="导出 A4 笔试试卷"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <FileDown className="h-5 w-5 text-indigo-600" />
                  <h3 className="text-base font-bold text-slate-900">
                    导出 A4 笔试试卷（PDF）
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {pdfExportModal.pack.title} · 共 {pdfExportModal.pack.questions.length} 题
                </p>
              </div>
              <button
                type="button"
                onClick={closePdf}
                disabled={exportingCardPdf}
                aria-label="关闭导出弹窗"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800">
                <input
                  type="checkbox"
                  checked={pdfExportModal.includeAnswers}
                  onChange={(e) =>
                    setPdfExportModal({
                      ...pdfExportModal,
                      includeAnswers: e.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 rounded accent-indigo-600"
                />
                <span>末尾独立分页附带参考答案与解析（不勾选则输出纯空白笔试卷）</span>
              </label>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700">
                <span>卷头标注建议时长（分钟）</span>
                <input
                  type="number"
                  min={10}
                  max={240}
                  value={pdfExportModal.durationMinutes}
                  onChange={(e) =>
                    setPdfExportModal({
                      ...pdfExportModal,
                      durationMinutes: Math.max(
                        10,
                        Math.min(240, Number.parseInt(e.target.value, 10) || 60),
                      ),
                    })
                  }
                  className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-center font-mono font-bold text-slate-900"
                />
              </div>

              <div className="rounded-xl bg-indigo-50 px-3.5 py-2.5 text-[11px] leading-relaxed text-indigo-800">
                A4 试卷保留原题截图和手写作答区。打印时可在系统对话框另存为文字可选的 PDF。
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={closePdf}
                disabled={exportingCardPdf}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                取消
              </button>
              <ExamExportButtons busy={exportingCardPdf} onExport={async (format) => {
                  if (cardPdfExportInProgress.current) return;
                  const { fullScore, subject } = resolveBankExam(subjects, pdfExportModal.pack.subjectCategory, pdfExportModal.pack.title, pdfExportModal.pack);
                  cardPdfExportInProgress.current = true;
                  setExportingCardPdf(true);
                  try {
                    const res = await exportExamPaper(pdfExportModal.pack.questions, {
                      title: pdfExportModal.pack.title,
                      subjectLabel: subject?.name ?? pdfExportModal.pack.subjectCategory,
                      durationMinutes: pdfExportModal.durationMinutes,
                      fullScore,
                      includeAnswersSection: pdfExportModal.includeAnswers,
                      subtitleNote: pdfExportModal.pack.description,
                    }, format);
                    onNotify(res.message);
                    if (res.ok) setPdfExportModal((current) => current === pdfExportModal ? null : current);
                  } catch (error) {
                    onNotify(errorMessage("导出试卷失败", error));
                  } finally {
                    cardPdfExportInProgress.current = false;
                    setExportingCardPdf(false);
                  }
                }} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

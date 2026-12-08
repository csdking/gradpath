import { useModalEscape } from "../hooks/useModalEscape";
import type { QuestionAttempt, QuestionBankPack } from "../types/questionBank";
import { questionRoundSummary } from "../utils/multiRoundPractice";
import { findAttempt } from "../utils/questionAttempts";

export function QuestionRoundMatrix({ pack, attempts, onClose }: {
  pack: QuestionBankPack;
  attempts: Record<string, QuestionAttempt>;
  onClose: () => void;
}) {
  const layer = useModalEscape(onClose);
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={onClose}>
    <section ref={layer} role="dialog" aria-modal="true" aria-label="多刷热力矩阵" onClick={(event) => event.stopPropagation()}
      className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-2xl bg-white p-6">
      <header className="flex justify-between gap-3"><h2 className="text-lg font-bold">多刷热力矩阵</h2><button type="button" onClick={onClose}>关闭</button></header>
      <p className="mt-1 text-sm text-slate-500">{pack.title} · — 表示没有该轮记录</p>
      <table className="mt-4 w-full text-left text-sm">
        <thead><tr className="border-b"><th scope="col" className="p-2">题目</th>{[1, 2, 3].map((round) => <th scope="col" key={round} className="whitespace-nowrap p-2">{round} 刷</th>)}<th scope="col" className="p-2">变化</th></tr></thead>
        <tbody>{pack.questions.map((question, index) => {
          const attempt = findAttempt(attempts, pack.id, question.id).item;
          const summary = questionRoundSummary(attempt);
          return <tr key={question.id} className="border-b border-slate-100">
            <th scope="row" className="max-w-72 truncate p-2 font-medium" title={question.stem}>{index + 1}. {question.stem}</th>
            {summary.rounds.map((row, round) => <td key={round} className="p-2">
              <span className={`rounded px-2 py-1 ${!row ? "bg-slate-100 text-slate-500" : row.isCorrect ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                {row ? row.isCorrect ? "对" : "错" : "—"}
              </span>
            </td>)}
            <td className="p-2 text-xs">{[
              summary.improved && "曾错后答对", summary.consecutiveWrong && "曾连续错 ≥2",
              attempt && summary.total > 3 && !attempt.roundHistory?.length && summary.hasData &&
                `旧记录最近一次${attempt.isCorrect ? "答对" : "答错"}（${attempt.updatedAt.slice(0, 10)}）`,
              summary.total > 3 && `已练 ${summary.total} 次`,
            ].filter(Boolean).join(" · ") || "—"}</td>
          </tr>;
        })}</tbody>
      </table>
    </section>
  </div>;
}

import { examSubjectLabel } from "../utils/examScheme";
import { BookMarked, BookOpen, Brain, Timer, TrendingUp } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { focusCalendar } from "../utils/focusSession";
import { MISTAKE_REASON_TAGS } from "../types/study";
import { buildExamScoreTrend, EXAM_SCORE_ESTIMATE_FACTOR } from "../utils/examScoreLedger";
import { buildQuestionAccuracy } from "../utils/questionReview";
import type { DashboardViewProps } from "./DashboardView";

type Props = Pick<DashboardViewProps, "subjects" | "examScores" | "mistakes" | "questionBanks" | "questionAttempts" |
  "focusStats" | "focusHistory" | "onNavigateTab" | "onOpenExamLedger" | "onQuickOpenMockExam" | "onQuickStartDueFlashcards"> & {
  today: string;
  latestRetestScore: number | null;
  safetyTargetScore: number | null;
};

const dayOffsets: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };

function getHeatmapColor(minutes: number): string {
  if (minutes <= 0) return "bg-slate-100";
  if (minutes < 45) return "bg-indigo-100";
  if (minutes < 90) return "bg-indigo-300";
  if (minutes < 150) return "bg-indigo-500";
  return "bg-indigo-700";
}

export default function DashboardAnalysis({
  subjects, examScores, mistakes, questionBanks, questionAttempts, focusStats, focusHistory,
  today, latestRetestScore, safetyTargetScore, onNavigateTab, onOpenExamLedger,
  onQuickOpenMockExam, onQuickStartDueFlashcards,
}: Props) {
  const dueMistakes = mistakes.filter((mistake) => mistake.mastery !== "mastered" && mistake.nextReviewDate <= today);
  // 错题归因诊断统计
  const mistakeReasonStats = useMemo(() => {
    const counts = MISTAKE_REASON_TAGS.map((tag) => {
      const count = mistakes.filter((m) => m.reasonTags.includes(tag)).length;
      return { tag, count };
    }).sort((a, b) => b.count - a.count);
    const maxCount = Math.max(1, ...counts.map((c) => c.count));
    const topTag = counts[0]?.count > 0 ? counts[0] : null;
    return { counts, maxCount, topTag };
  }, [mistakes]);

  // 各科题库覆盖与正确率对比
  const subjectBankMetrics = useMemo(() => buildQuestionAccuracy(questionBanks, questionAttempts, mistakes), [questionBanks, questionAttempts, mistakes]);

  const mockTrendPoints = useMemo(
    () => buildExamScoreTrend(subjects, examScores),
    [subjects, examScores],
  );
  const latestMock = mockTrendPoints[mockTrendPoints.length - 1];
  const latestMockTotal = latestMock?.projectedTotal ?? null;
  const estimatePercentage = Math.round(EXAM_SCORE_ESTIMATE_FACTOR * 100);
  const unassignedExamCount = examScores.filter((record) => record.subjectId === null).length;

  const totalFullScore = useMemo(
    () => subjects.reduce((acc, s) => acc + s.fullScore, 0) || 500,
    [subjects],
  );

  // 12 周（84天）热力图矩阵：12列 × 7行
  const heatmapData = useMemo(() => focusCalendar(today, focusHistory, focusStats), [today, focusHistory, focusStats]);
  const [pickedDay, setPickedDay] = useState(heatmapData.days.length - 1);
  const selected = heatmapData.days[pickedDay];
  const trendRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const chart = trendRef.current;
    if (chart) chart.scrollLeft = chart.scrollWidth;
  }, [mockTrendPoints.length]);
  const dayLabels = "日一二三四五六";
  const weekday = (date: string) => dayLabels[new Date(date + "T00:00:00Z").getUTCDay()];

  // SVG 模考折线图几何计算
  const chartGeometry = useMemo(() => {
    const W = Math.max(340, mockTrendPoints.length * 40 + 26);
    const H = 190;
    const padL = 42;
    const padR = 22;
    const padT = 22;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allYValues = [
      ...mockTrendPoints.flatMap((p) => [p.projectedTotal, p.actualTotal]),
      latestRetestScore ?? totalFullScore * 0.7,
      safetyTargetScore ?? totalFullScore * 0.74,
    ];
    const minVal = Math.max(0, Math.floor((Math.min(...allYValues) - 25) / 10) * 10);
    const maxVal = Math.ceil((Math.max(...allYValues) + 20) / 10) * 10;
    const range = Math.max(40, maxVal - minVal);

    const toY = (val: number) =>
      padT + plotH - ((val - minVal) / range) * plotH;

    const coords = mockTrendPoints.map((p, idx) => {
      const x =
        mockTrendPoints.length === 1
          ? padL + plotW / 2
          : padL + (idx / (mockTrendPoints.length - 1)) * plotW;
      return { ...p, x, y: toY(p.projectedTotal), actualY: toY(p.actualTotal) };
    });

    const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");
    const areaPoints =
      coords.length > 0
        ? `${coords[0].x},${padT + plotH} ${polylinePoints} ${coords[coords.length - 1].x},${padT + plotH}`
        : "";

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      minVal,
      maxVal,
      toY,
      coords,
      polylinePoints,
      areaPoints,
    };
  }, [mockTrendPoints, latestRetestScore, safetyTargetScore, totalFullScore]);

  return (
    <>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>模考折算 vs 复试线</span>
            <TrendingUp className="h-4 w-4 text-violet-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900">
              {latestMockTotal ?? "—"}
              {latestMock && <span className="ml-1 text-xs font-medium text-slate-500">分 · {latestMock.estimates.length ? "预估折算" : "全科实考"}</span>}
            </span>
            {latestRetestScore !== null && latestMockTotal !== null && (
              <span
                className={`text-xs font-semibold ${
                  latestMockTotal >= latestRetestScore ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {latestMockTotal >= latestRetestScore
                  ? `+${latestMockTotal - latestRetestScore}`
                  : `${latestMockTotal - latestRetestScore}`}{" "}
                分
              </span>
            )}
          </div>
          {latestMock && (
            <div className="mt-1 text-[11px] text-slate-600">
              实考累计 {latestMock.actualTotal} 分 · 已考 {latestMock.coveredSubjects}/{subjects.length} 科
              {latestMock.estimates.length > 0 && (
                <div>按目标分 {estimatePercentage}% 补齐 {latestMock.estimates.map((item) => item.subjectName).join("、")}</div>
              )}
            </div>
          )}
          <div className="mt-1 text-[11px] text-slate-400">
            {latestRetestScore !== null
              ? `对标复试线 ${latestRetestScore} 分（满分 ${totalFullScore}）`
              : "设置目标院校后可查看参考复试线"}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs text-slate-500">连续专注 {heatmapData.streak} 天</p>
          <button type="button" onClick={onOpenExamLedger}
            className="mt-2 rounded-lg text-sm font-semibold text-indigo-700">打开套卷与模考台账</button>
        </div>
      </div>
      {/* 第二区：模考走势与专注热力图 */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左：模考总分趋势折线图 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">模考总分走势与目标线</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                汇总每个日期各科最新实考成绩，按目标分 {estimatePercentage}% 估算缺考科目。
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              {latestRetestScore !== null && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-rose-500" />
                  复试线 {latestRetestScore}
                </span>
              )}
              {safetyTargetScore !== null && (
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-emerald-500" />
                  冲刺线 {safetyTargetScore}
                </span>
              )}
            </div>
          </div>
          {unassignedExamCount > 0 && (
            <button type="button" onClick={onOpenExamLedger} className="mt-2 text-xs font-semibold text-amber-800 underline">
              {unassignedExamCount} 条成绩待匹配科目 · 打开套卷与模考台账
            </button>
          )}

          {mockTrendPoints.length === 0 ? (
            <div className="mt-6 flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
              暂无模考记录，前往「考试科目」登记一次模考即可生成走势图
            </div>
          ) : (
            <div className="mt-3">
              <div ref={trendRef} className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                className="h-48 w-full"
                style={{ minWidth: chartGeometry.W }}
                role="img"
                aria-label="实考累计和折算总分走势"
              >
                <defs>
                  <linearGradient id="gradMockFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* 水平参考网格 */}
                {[0, 0.5, 1].map((ratio) => {
                  const val = Math.round(
                    chartGeometry.minVal +
                      (chartGeometry.maxVal - chartGeometry.minVal) * ratio,
                  );
                  const y = chartGeometry.toY(val);
                  return (
                    <g key={ratio}>
                      <line
                        x1={chartGeometry.padL}
                        x2={chartGeometry.W - chartGeometry.padR}
                        y1={y}
                        y2={y}
                        stroke="#e2e8f0"
                        strokeWidth="1"
                      />
                      <text
                        x={chartGeometry.padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="10"
                        fill="#94a3b8"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* 复试线 */}
                {latestRetestScore !== null && (
                  <line
                    x1={chartGeometry.padL}
                    x2={chartGeometry.W - chartGeometry.padR}
                    y1={chartGeometry.toY(latestRetestScore)}
                    y2={chartGeometry.toY(latestRetestScore)}
                    stroke="#f43f5e"
                    strokeWidth="1.5"
                    strokeDasharray="5 4"
                  />
                )}

                {/* 安全目标线 */}
                {safetyTargetScore !== null && (
                  <line
                    x1={chartGeometry.padL}
                    x2={chartGeometry.W - chartGeometry.padR}
                    y1={chartGeometry.toY(safetyTargetScore)}
                    y2={chartGeometry.toY(safetyTargetScore)}
                    stroke="#10b981"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                )}

                {/* 填充与折线 */}
                {chartGeometry.coords.length > 1 && (
                  <polygon points={chartGeometry.areaPoints} fill="url(#gradMockFill)" />
                )}
                {chartGeometry.coords.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#4f46e5"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={chartGeometry.polylinePoints}
                  />
                )}

                {chartGeometry.coords.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#64748b"
                    strokeWidth="2"
                    strokeDasharray="3 4"
                    points={chartGeometry.coords.map((point) => `${point.x},${point.actualY}`).join(" ")}
                  />
                )}

                {/* 节点与分数标注 */}
                {chartGeometry.coords.map((pt) => (
                  <g key={pt.date}>
                    <title>{`${pt.date} · 实考 ${pt.actualTotal} 分（${pt.coveredSubjects}/${subjects.length} 科） · 折算 ${pt.projectedTotal} 分${pt.estimates.length ? ` · 预估 ${pt.estimates.map((item) => `${item.subjectName} ${item.score} 分`).join("、")}` : ""}`}</title>
                    {pt.estimates.length > 0 && <circle cx={pt.x} cy={pt.actualY} r="3" fill="#64748b" />}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="4.5"
                      fill="#ffffff"
                      stroke="#4f46e5"
                      strokeWidth="2.5"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill="#312e81"
                    >
                      {pt.projectedTotal}
                    </text>
                    <text
                      x={pt.x}
                      y={chartGeometry.H - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#64748b"
                    >
                      {pt.date.slice(5)}
                    </text>
                  </g>
                ))}
              </svg>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">紫色实线为折算总分，灰色虚线为实考累计分。全科覆盖后两条线重合。</p>
              <details className="mt-2 text-xs text-slate-600">
                <summary className="cursor-pointer font-semibold">查看各日期成绩</summary>
                <ul className="mt-2 space-y-1">
                  {[...mockTrendPoints].reverse().map((point) => (
                    <li key={point.date}>
                      {point.date} · 已考 {point.coveredSubjects}/{subjects.length} 科 · 实考 {point.actualTotal} 分 · 折算 {point.projectedTotal} 分
                      {point.estimates.length > 0 && ` · 预估补齐 ${point.estimates.map((item) => `${item.subjectName} ${item.score} 分`).join("、")}`}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </div>

        {/* 右：近 12 周专注学习热力图 */}
        <div className="study-panel flex min-w-0 flex-col justify-between p-4 lg:col-span-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-base font-bold text-slate-900">近 12 周专注热力图</h2>
              <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                近 7 天 {heatmapData.last7DaysMin} 分钟
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              点击日期查看时长，方向键切换日期
            </p>
          </div>

          <div className="focus-grid" role="group" aria-label="每日专注时长">
            {heatmapData.days.slice(0, 7).map(({ date }) => (
              <span key={date} className="text-center text-[10px] text-slate-500">{weekday(date)}</span>
            ))}
            {heatmapData.days.map((cell, i) => (
              <button key={cell.date} type="button" tabIndex={pickedDay === i ? 0 : -1}
                title={`${cell.date} · ${cell.minutes} 分钟`}
                aria-label={`${cell.date} 周${weekday(cell.date)} 专注 ${cell.minutes} 分钟`}
                aria-pressed={pickedDay === i} onClick={() => setPickedDay(i)}
                onKeyDown={(event) => {
                  const offset = dayOffsets[event.key];
                  if (!offset) return;
                  event.preventDefault();
                  const next = Math.min(heatmapData.days.length - 1, Math.max(0, i + offset));
                  setPickedDay(next);
                  event.currentTarget.parentElement?.querySelectorAll("button")[next].focus();
                }}
                className={getHeatmapColor(cell.minutes)} />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500">
            <span>{heatmapData.days[0].date.slice(5)}</span>
            <div className="flex items-center gap-1">
              少 {[0, 1, 45, 90, 150].map((minutes) => (
                <span key={minutes} className={`h-3 w-3 rounded-sm ${getHeatmapColor(minutes)}`} />
              ))} 多
            </div>
            <button type="button" onClick={() => setPickedDay(heatmapData.days.length - 1)} className="text-indigo-600">今天 {today.slice(5)}</button>
          </div>
          <div role="status" className="mt-3 flex items-center justify-between rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
            <span>{selected.date} · 周{weekday(selected.date)}</span>
            <strong>{selected.minutes ? `专注 ${selected.minutes} 分钟` : "暂无专注记录"}</strong>
          </div>
        </div>
      </div>

      {/* 第三区：各科进度与刷题正确率双栏 */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 各科进度 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">各科复习进度总览</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab("subjects")}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              管理章节与模考 →
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {subjects.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
                <p className="text-xs text-slate-500">
                  尚未生成个人考试科目（设定目标院校后按真实考纲自动生成）
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab("profile")}
                  className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  完善个人信息并匹配科目
                </button>
              </div>
            ) : (
              subjects.map((sub) => {
                const mastered = sub.topics.filter((t) => t.status === "mastered").length;
                const pct =
                  sub.topics.length > 0
                    ? Math.round((mastered / sub.topics.length) * 100)
                    : 0;
                const latestMock = examScores.find((record) => record.subjectId === sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onNavigateTab("subjects")}
                    className="block w-full rounded-xl border border-slate-200/80 p-3.5 text-left transition hover:border-indigo-200 hover:bg-slate-50/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: sub.color }}
                        />
                        <span className="text-xs font-bold text-slate-900">
                          {examSubjectLabel(sub)}
                        </span>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                          {sub.stage}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-slate-700">
                        目标 {sub.targetScore}/{sub.fullScore}
                        {latestMock && (
                          <span className="ml-2 text-slate-400">
                            · 最新模考 {latestMock.score}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: sub.color,
                          }}
                        />
                      </div>
                      <span className="w-20 text-right text-[11px] font-medium text-slate-500">
                        {mastered}/{sub.topics.length} 章 ({pct}%)
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* 各科题库覆盖与正确率对比 */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                各科刷题覆盖与正确率
              </h2>
            </div>
            <button
              type="button"
              onClick={onQuickOpenMockExam}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Timer className="h-3.5 w-3.5" />
              进入限时模考
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {subjectBankMetrics.map((m) => (
              <div
                key={m.cat}
                className="rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{m.cat}</span>
                    <span className="text-[11px] text-slate-500">
                      已刷 {m.attempted} / {m.totalQuestions} 题（覆盖 {m.coveragePct}%）
                    </span>
                  </div>
                  <span
                    className={`font-bold ${
                      m.accuracy === null
                        ? "text-slate-400"
                        : m.accuracy >= 80
                          ? "text-emerald-600"
                          : m.accuracy >= 60
                            ? "text-indigo-600"
                            : "text-rose-600"
                    }`}
                  >
                    {m.accuracy !== null ? `正确率 ${m.accuracy}%` : "未开始刷题"}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className={`h-full rounded-full transition-all ${
                      m.accuracy === null
                        ? "bg-slate-300"
                        : m.accuracy >= 80
                          ? "bg-emerald-500"
                          : m.accuracy >= 60
                            ? "bg-indigo-500"
                            : "bg-rose-500"
                    }`}
                    style={{
                      width: `${m.accuracy !== null ? m.accuracy : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 第四区：错题归因分布诊断（桌面端双列紧凑展示） */}
      <div className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-rose-600" />
            <h2 className="text-base font-bold text-slate-900">错题归因分布诊断</h2>
            {mistakeReasonStats.topTag && (
              <span className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-800">
                头号丢分：{mistakeReasonStats.topTag.tag}（{mistakeReasonStats.topTag.count} 题）
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onQuickStartDueFlashcards}
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            <Brain className="h-3.5 w-3.5" />
            {dueMistakes.length > 0
              ? `沉浸刷到期卡 (${dueMistakes.length})`
              : "沉浸翻卡背诵"}
          </button>
        </div>

        {mistakes.length === 0 ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-8 text-center">
            <p className="text-xs text-slate-500">
              暂无收录错题，完成刷题或模考后可一键批量导入错题本
            </p>
            <button
              type="button"
              onClick={onQuickOpenMockExam}
              className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              去做一套题检验薄弱点
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {mistakeReasonStats.counts.map((item) => {
              const barWidth =
                item.count > 0
                  ? Math.max(8, Math.round((item.count / mistakeReasonStats.maxCount) * 100))
                  : 0;
              return (
                <div key={item.tag} className="flex items-center gap-3 text-xs">
                  <span className="w-16 shrink-0 font-medium text-slate-600">
                    {item.tag}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-rose-500 transition-all"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono text-[11px] font-semibold text-slate-600">
                    {item.count} 题
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

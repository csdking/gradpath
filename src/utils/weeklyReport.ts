import { examSubjectName } from "./examScheme";
import type { StudyState } from "../types/study";
import type { University } from "../types/university";
import { buildExamScoreTrend, type ExamScoreRecord } from "./examScoreLedger";
import { attemptKey, findAttempt, visibleQuestionRounds } from "./questionAttempts";
import { buildTopicPractice } from "./multiRoundPractice";
import { isDay, isInstant } from "./recordDates";
import { escapeHtml } from "./mathText";

type ReportData = Pick<StudyState, "focusHistory" | "dailyBlocks" | "tasks" | "mistakes" |
  "questionAttempts" | "questionBanks" | "subjects" | "activeGoal">;

function localDay(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function recordedDay(value?: string) {
  if (isDay(value)) return value;
  return isInstant(value) ? localDay(new Date(value)) : "";
}

export function buildWeeklyReport(data: ReportData, examScores: ExamScoreRecord[], universities: University[], now: Date) {
  const daysBack = (offset: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() - offset);
    return localDay(date);
  };
  const current = { start: daysBack(6), end: daysBack(0) };
  const previous = { start: daysBack(13), end: daysBack(7) };
  const results = new Map<string, { day: string; correct: boolean }>();
  const missed = new Map<string, { correct: number; total: number }>();
  for (const bank of data.questionBanks) {
    for (const question of bank.questions) {
      const attempt = findAttempt(data.questionAttempts, bank.id, question.id).item;
      const source = question.practiceSource ?? { bankId: bank.id, questionId: question.id };
      for (const row of visibleQuestionRounds(attempt)) {
        const timestamp = isInstant(row.answeredAt) ? Date.parse(row.answeredAt) : row.answeredAt;
        const key = JSON.stringify([attemptKey(source.bankId, source.questionId), timestamp]);
        if (results.has(key)) continue;
        const day = recordedDay(row.answeredAt);
        results.set(key, { day, correct: row.isCorrect });
        if (day >= current.start && day <= current.end) {
          const subject = data.subjects.find((item) => item.id === bank.examSubjectId);
          const candidates = data.subjects.filter((item) => item.category === question.subjectCategory);
          const name = subject?.name ?? (candidates.length === 1 ? candidates[0].name : question.subjectCategory);
          const bucket = missed.get(name) ?? { correct: 0, total: 0 };
          bucket.correct += Number(row.isCorrect);
          bucket.total++;
          missed.set(name, bucket);
        }
      }
    }
  }

  const metrics = (range: typeof current) => {
    const within = (date: string) => date >= range.start && date <= range.end;
    const focusMinutes = Object.entries(data.focusHistory).reduce((sum, [day, minutes]) =>
      within(day) && isDay(day) && Number.isFinite(minutes) && minutes > 0 ? sum + minutes : sum, 0);
    const blocks = data.dailyBlocks.filter((block) => within(block.date));
    const completedBlocks = blocks.filter((block) => block.completed).length;
    const completedTasks = data.tasks.filter((task) => task.completed && within(task.date)).length;
    const solvedMistakes = data.mistakes.filter((card) => {
      if (card.cardType === "memorize" || card.mastery !== "mastered") return false;
      if (card.masteredAt) return within(recordedDay(card.masteredAt));
      return card.reviewStage >= 4 && !!card.lastReviewedAt &&
        recordedDay(card.updatedAt) === recordedDay(card.lastReviewedAt) && within(recordedDay(card.lastReviewedAt));
    }).length;
    const advancedCards = data.mistakes.filter((card) => card.cardType === "memorize" && within(recordedDay(card.lastProgressAt))).length;
    const answers = [...results.values()].filter((row) => within(row.day));
    const correctAnswers = answers.filter((row) => row.correct).length;
    return { ...range, focusMinutes, blocks: blocks.length, completedBlocks, completedTasks, solvedMistakes, advancedCards,
      answers: answers.length, correctAnswers, accuracy: answers.length ? correctAnswers / answers.length : null };
  };
  const thisWeek = metrics(current);
  const lastWeek = metrics(previous);
  const focusChange = thisWeek.focusMinutes - lastWeek.focusMinutes;

  const examRecords = examScores.filter((row) => {
    const day = recordedDay(row.date);
    return day && day <= current.end && Number.isFinite(row.score) && Number.isFinite(row.fullScore) &&
      row.fullScore > 0 && row.score >= 0 && row.score <= row.fullScore;
  });
  const trend = buildExamScoreTrend(data.subjects, examRecords);
  const latest = trend[trend.length - 1];
  const thisWeekTrend = trend.filter((row) => row.date >= current.start);
  const earlier = trend.filter((row) => row.date < current.start).slice(-1)[0] ??
    (thisWeekTrend.length > 1 ? thisWeekTrend[0] : undefined);
  const school = universities.find((item) => item.id === data.activeGoal?.universityId);
  const major = school?.majors.find((item) => item.id === data.activeGoal?.majorId);
  const lines = new Map<number, number>();
  const examMax = data.subjects.reduce((sum, subject) => sum + subject.fullScore, 0);
  for (const stat of major?.stats ?? []) {
    if (Number.isInteger(stat.year) && stat.year >= 1900 && stat.year <= now.getFullYear() &&
      stat.retestScore !== null && Number.isFinite(stat.retestScore) && stat.retestScore > 0 &&
      (!examMax || stat.retestScore <= examMax) && !lines.has(stat.year)) lines.set(stat.year, stat.retestScore);
  }
  const benchmarks = [...lines.entries()].sort(([first], [second]) => second - first)
    .map(([year, line]) => ({ year, line, gap: latest ? latest.projectedTotal - line : null,
      actualGap: latest && latest.coveredSubjects === data.subjects.length ? latest.actualTotal - line : null }));
  const actualScores = data.subjects.flatMap((subject) => {
    const score = examRecords.filter((row) => row.subjectId === subject.id).sort((a, b) =>
      b.date.localeCompare(a.date) || (b.localMock?.recordedAt ?? b.pastPaper?.recordedAt ?? "")
        .localeCompare(a.localMock?.recordedAt ?? a.pastPaper?.recordedAt ?? ""))[0];
    return score ? [{ subjectName: examSubjectName(subject), score: score.score, fullScore: score.fullScore,
      scaled: score.fullScore > 0 && subject.fullScore > 0 ? Math.round(score.score / score.fullScore * subject.fullScore) : score.score,
      scaledFull: subject.fullScore, date: recordedDay(score.date) }] : [];
  });

  const redTopics = buildTopicPractice(data).filter((item) => item.light === "red")
    .sort((a, b) => b.unmastered - a.unmastered || (a.accuracy ?? 1) - (b.accuracy ?? 1));
  const priorities = redTopics.map(({ subject, topic, practiced, unmastered }) => {
    const action = unmastered ? `先复盘 ${Math.min(3, unmastered)} 张未攻克错题卡，再做 15 分钟定向补漏小卷`
      : "做一份 15 分钟定向补漏小卷，交卷后逐题订正";
    return `${examSubjectName(subject)} · ${topic.title}：${action}。已练 ${practiced} 题。`;
  });
  const weak = [...missed.entries()].filter(([, row]) => row.correct / row.total < .8)
    .sort(([, a], [, b]) => a.correct / a.total - b.correct / b.total || b.total - a.total);
  for (const [name, row] of weak) {
    if (redTopics.some(({ subject }) => examSubjectName(subject) === name)) continue;
    priorities.push(`${name}：用 20 分钟二刷本周曾错题（本周 ${row.correct}/${row.total} 答对），写下每道题的错因。`);
  }
  const weakScores = actualScores.filter((row) => row.fullScore > 0 && row.score / row.fullScore < .8)
    .sort((a, b) => a.score / a.fullScore - b.score / b.fullScore);
  for (const row of weakScores) {
    if (redTopics.some(({ subject }) => examSubjectName(subject) === row.subjectName) || weak.some(([name]) => name === row.subjectName)) continue;
    priorities.push(`${row.subjectName}：复盘最近一套模考（${row.score}/${row.fullScore}），挑两个失分知识点各重做一题。`);
  }
  if (!latest) priorities.push("录入一场已完成的模考及单科满分，建立复试线对比基线。");
  const dueCards = data.mistakes.filter((card) => card.mastery !== "mastered" &&
    isDay(card.nextReviewDate) && card.nextReviewDate <= current.end).length;
  if (dueCards) priorities.push(`打开到期卡片队列，先复习 ${Math.min(dueCards, 10)} 张卡片并逐张评分。`);
  if (!thisWeek.answers) priorities.push("按当前复习章节完成一组题并提交，记录本周作答正确率。");
  if (!thisWeek.focusMinutes) priorities.push("为下一次复习安排一段 25 分钟专注，并在结束后完成打卡。");

  return { thisWeek, lastWeek, focusChange, focusChangeRate: lastWeek.focusMinutes ? focusChange / lastWeek.focusMinutes : null,
    target: school && major ? `${school.name} · ${major.name}` : null, benchmarks, latest, actualScores,
    recentChange: thisWeekTrend.length && latest && earlier && latest.date !== earlier.date
      ? { from: earlier.date, to: latest.date, delta: latest.projectedTotal - earlier.projectedTotal } : null,
    priorities: priorities.slice(0, 3),
  };
}

export type WeeklyReport = ReturnType<typeof buildWeeklyReport>;

export const percentage = (value: number | null) => value === null ? "—" : `${Math.round(value * 100)}%`;
const signed = (number: number) => `${number > 0 ? "+" : ""}${number}`;

export function weeklyReportSections(report: WeeklyReport, aiComment?: string) {
  const { thisWeek, lastWeek } = report;
  const week = (row: typeof thisWeek) => [
    `时段 ${row.start} 至 ${row.end}`,
    `专注 ${row.focusMinutes} 分钟`,
    `日程块完成 ${row.completedBlocks}/${row.blocks}（${percentage(row.blocks ? row.completedBlocks / row.blocks : null)}） · 按计划日统计已完成任务 ${row.completedTasks} 项`,
    `攻克错题卡 ${row.solvedMistakes} 张 · 推进背诵卡 ${row.advancedCards} 张`,
    `作答 ${row.answers} 次，答对 ${row.correctAnswers} 次（${percentage(row.accuracy)}）`,
  ];
  const scores = [
    ...(report.target ? [`目标 ${report.target}`] : []),
    ...(report.latest ? [
      ...report.actualScores.map((row) => `${row.subjectName}实考 ${row.score}/${row.fullScore}${row.fullScore !== row.scaledFull ? `，折算 ${row.scaled}/${row.scaledFull}` : ""}（${row.date}）`),
      `实考科目折算小计 ${report.latest.actualTotal} · 折算参考总分 ${report.latest.projectedTotal}${report.latest.estimates.length
        ? `（${report.latest.estimates.length} 科按目标分的 90% 估算）` : ""}`,
      report.recentChange ? `${report.recentChange.from} 至 ${report.recentChange.to} 折算参考总分 ${signed(report.recentChange.delta)} 分` : "近 7 天暂无可比较的成绩变化。",
    ] : ["暂无可归入当前科目的成绩，请先录入模考。"]),
    ...report.benchmarks.map(({ year, line, gap, actualGap }) => `${year} 年复试线 ${line} 分${gap === null ? "" :
      ` · 折算参考差距 ${signed(gap)} 分${actualGap === null ? "" : ` · 实考折算差距 ${signed(actualGap)} 分`}`}`),
    ...(report.target && !report.benchmarks.length ? ["目标专业暂无有效历年复试线。"] : []),
  ];
  return [
    { title: "近 7 天", lines: [...week(thisWeek), `专注环比 ${signed(report.focusChange)} 分钟${report.focusChangeRate === null
      ? "（上一周期无专注分钟）" : `（${percentage(report.focusChangeRate)}）`}`] },
    { title: "上一周期", lines: week(lastWeek) },
    { title: "模考与复试线", lines: scores },
    { title: "下周优先行动", lines: report.priorities.length ? report.priorities : ["保持当前节奏，按日程完成下一轮复习。"] },
    ...(aiComment ? [{ title: "AI 点评", lines: [aiComment] }] : []),
  ];
}

function markdownText(value: string) {
  return value.replace(/\r\n?/g, "\n")
    .replace(/[<>\\`*_\[\]()|~]/g, (char) => {
      if (char === "<") return "&lt;";
      if (char === ">") return "&gt;";
      return "\\" + char;
    })
    .replace(/^([ \t]*)([#+=-]|\d{1,9}\.)(?=\s|[#+=-]|$)/gm, (_, indent: string, marker: string) =>
      indent + marker.replace(/[#+=.-]/, "\\$&"))
    .replace(/\n/g, "\n  ");
}

export function weeklyReportMarkdown(report: WeeklyReport, aiComment?: string) {
  return "# 研路备考周报\n\n" + weeklyReportSections(report, aiComment).map(({ title, lines }) =>
    `## ${title}\n\n${lines.map((line) => "- " + markdownText(line)).join("\n")}`).join("\n\n") + "\n";
}

export function weeklyReportHtml(report: WeeklyReport, aiComment?: string) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>研路备考周报</title><style>body{font:16px/1.65 system-ui,sans-serif;color:#172033;background:#f5f7fb;margin:0}main{max-width:760px;margin:2rem auto;padding:0 1rem}section{background:white;border:1px solid #dce2ee;border-radius:12px;padding:1rem 1.25rem;margin:1rem 0}h2{font-size:1.2rem;margin:0 0 .6rem}ul{padding-left:1.4rem;margin:0}li{white-space:pre-wrap;overflow-wrap:anywhere}</style></head>
<body><main><h1>研路备考周报</h1>${weeklyReportSections(report, aiComment).map(({ title, lines }) =>
    `<section><h2>${escapeHtml(title)}</h2><ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul></section>`).join("")}</main></body></html>`;
}

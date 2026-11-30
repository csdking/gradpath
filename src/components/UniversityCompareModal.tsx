import { Scale, X } from "lucide-react";
import { useModalEscape } from "../hooks/useModalEscape";
import { TARGET_LEVEL_META, type AdmissionStat, type Major, type University } from "../types/university";
import { UniversityLogo } from "./UniversityLogo";

interface UniversityCompareModalProps {
  universities: University[];
  onRemove: (id: string) => void;
  onClose: () => void;
}

function getPrimaryMajorInfo(u: University): {
  major: Major | null;
  latestStat: AdmissionStat | null;
} {
  const major = u.majors[0] ?? null;
  if (!major || major.stats.length === 0) {
    return { major, latestStat: null };
  }
  const latestStat = [...major.stats].sort((a, b) => b.year - a.year)[0] ?? null;
  return { major, latestStat };
}

export function UniversityCompareModal({
  universities,
  onRemove,
  onClose,
}: UniversityCompareModalProps) {
  useModalEscape(onClose);

  const enriched = universities.map((u) => ({
    u,
    ...getPrimaryMajorInfo(u),
  }));

  const rows: Array<{
    group: string;
    label: string;
    render: (item: (typeof enriched)[number]) => string;
    highlight?: boolean;
  }> = [
    {
      group: "基础定位",
      label: "地区与考研分区",
      render: ({ u }) => `${u.province} · ${u.city}（${u.regionZone}）`,
    },
    {
      group: "基础定位",
      label: "层次标签",
      render: ({ u }) => (u.tags.length > 0 ? u.tags.join(" / ") : "—"),
    },
    {
      group: "基础定位",
      label: "志愿梯队",
      render: ({ u }) => TARGET_LEVEL_META[u.targetLevel].label,
    },
    {
      group: "考研政策全景",
      label: "初复试成绩占比",
      render: ({ u }) => u.policy.scoreWeight || "—",
      highlight: true,
    },
    {
      group: "考研政策全景",
      label: "差额复试比例",
      render: ({ u }) => u.policy.retestRatio || "—",
    },
    {
      group: "考研政策全景",
      label: "学制与学费政策",
      render: ({ u }) => u.policy.tuitionPolicy || "—",
    },
    {
      group: "考研政策全景",
      label: "奖助学金体系",
      render: ({ u }) => u.policy.scholarshipPolicy || "—",
    },
    {
      group: "考研政策全景",
      label: "研究生住宿政策",
      render: ({ u }) => u.policy.dormitoryPolicy || "—",
    },
    {
      group: "考研政策全景",
      label: "调剂与一志愿保护",
      render: ({ u }) => u.policy.transferPolicy || "—",
    },
    {
      group: "考研政策全景",
      label: "跨考与同等学力",
      render: ({ u }) => u.policy.crossMajorPolicy || "—",
    },
    {
      group: "考研政策全景",
      label: "外语 / 四六级要求",
      render: ({ u }) => u.policy.englishRequirement || "—",
    },
    {
      group: "代表专业与最新报录比",
      label: "代表专业",
      render: ({ major }) =>
        major ? `${major.code} ${major.name}（${major.degreeType}）` : "暂未录入专业",
    },
    {
      group: "代表专业与最新报录比",
      label: "业务课（数学/专业课）",
      render: ({ major }) =>
        major ? `${major.examMath} / ${major.examMajor}` : "—",
    },
    {
      group: "代表专业与最新报录比",
      label: "最新年份报录比",
      render: ({ latestStat }) =>
        latestStat ? `${latestStat.year}年 · ${latestStat.applyAdmitRatio || "—"}` : "—",
      highlight: true,
    },
    {
      group: "代表专业与最新报录比",
      label: "最新复试总分线",
      render: ({ latestStat }) =>
        latestStat?.retestScore ? `${latestStat.year}年 · ${latestStat.retestScore} 分` : "—",
      highlight: true,
    },
    {
      group: "代表专业与最新报录比",
      label: "统考拟录取 / 推免",
      render: ({ latestStat }) =>
        latestStat
          ? `${latestStat.admitted ?? "—"} 人 / 推免 ${latestStat.exemptAdmitted ?? "—"} 人`
          : "—",
    },
    {
      group: "代表专业与最新报录比",
      label: "拟录最低分 / 平均分",
      render: ({ latestStat }) =>
        latestStat
          ? `${latestStat.minAdmitScore ?? "—"} 分 / ${latestStat.avgAdmitScore ?? "—"} 分`
          : "—",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Scale className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                目标院校横向对比（{universities.length} 所）
              </h3>
              <p className="text-xs text-slate-500">
                政策明细、代表专业科目与最新年份报录比同屏并排对照（按 Esc 可关闭）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-6">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="w-40 pb-4 pr-4 font-semibold text-slate-500">对比维度</th>
                {enriched.map(({ u }) => (
                  <th key={u.id} className="min-w-[220px] pb-4 px-3">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                      <div className="flex items-center gap-2.5">
                        <UniversityLogo
                          name={u.name}
                          shortName={u.shortName}
                          logoUrl={u.logoUrl}
                          badgeColor={u.badgeColor}
                          size="sm"
                        />
                        <div>
                          <div className="text-sm font-bold text-slate-900">{u.name}</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            {u.city} · {u.regionZone}
                          </div>
                        </div>
                      </div>
                      {universities.length > 2 && (
                        <button
                          type="button"
                          onClick={() => onRemove(u.id)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-rose-600"
                          title="移出对比"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, idx) => {
                const prevGroup = idx > 0 ? rows[idx - 1].group : "";
                const showGroup = row.group !== prevGroup;
                return (
                  <tr key={row.label} className="hover:bg-slate-50/60">
                    <td className="py-3 pr-4 align-top">
                      {showGroup && (
                        <div className="mb-1 text-[10px] font-bold tracking-wider text-indigo-600 uppercase">
                          {row.group}
                        </div>
                      )}
                      <div className="font-semibold text-slate-600">{row.label}</div>
                    </td>
                    {enriched.map((item) => (
                      <td
                        key={item.u.id}
                        className={`px-3 py-3 align-top leading-relaxed ${
                          row.highlight
                            ? "font-semibold text-indigo-900"
                            : "text-slate-700"
                        }`}
                      >
                        {row.render(item)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

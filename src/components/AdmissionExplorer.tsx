import { useMemo, useRef, useState } from "react";
import { Check, Database, ExternalLink, Plus, Scale, Search, X } from "lucide-react";
import {
  admissionFacts, unifiedRatio, admissionProjects, admissionRows, admissionSchools, admissionYears,
  type AdmissionProject, type AdmissionRow,
} from "../db/admissionHistory";
import { findExactCatalogUniversity, type CatalogUniversityEntry } from "../db/chinaUniversityCatalog";
import { getUniversityMajorRecords, withPublishedProject, type SchoolMajorRecord } from "../db/universityMajorDb";
import { openExternalUrl } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import { errorMessage } from "../utils/errorMessage";
import type { University } from "../types/university";

interface Props {
  query: string;
  universities: University[];
  onClose: () => void;
  onAdd: (entry: CatalogUniversityEntry, record: SchoolMajorRecord) => Promise<void>;
}

function Sources({ row }: { row: AdmissionRow }) {
  const { label, url, planUrl } = row.source;
  return <div className="flex flex-wrap items-center gap-2 text-xs text-indigo-600">
    <button type="button" className="inline-flex items-center gap-1" onClick={() => void openExternalUrl(url)}>
      {label}<ExternalLink size={12} />
    </button>
    {planUrl && <button type="button" onClick={() => void openExternalUrl(planUrl)}>招生计划 ↗</button>}
  </div>;
}

function PublishedYear({ row }: { row: AdmissionRow }) {
  const ratio = unifiedRatio(row);
  return <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-bold">{row.source.year} 年</span>
      <Sources row={row} />
    </div>
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-slate-600">
      <span>复试线 <b className="text-base text-indigo-600">{row.line ?? "—"}</b></span>
      {row.single && <span>单科 {row.single}</span>}
      {admissionFacts(row).map(([k,v]) => <span key={k}>{k} <b className="text-slate-900">{v}</b> 人</span>)}
      {ratio && <span>统考报录比 <b>{ratio}</b>（计算值）</span>}
    </div>
    {(row.note || row.source.note) && <p className="leading-relaxed text-slate-500">{row.note} {row.source.note}</p>}
  </div>;
}

export default function AdmissionExplorer({ query, universities, onClose, onAdd }: Props) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const [search, setSearch] = useState(query);
  const [year, setYear] = useState(0);
  const [school, setSchool] = useState("");
  const [resultType, setResultType] = useState("");
  const [selected, setSelected] = useState<AdmissionProject[]>([]);
  const [compare, setCompare] = useState(false);
  const [limit, setLimit] = useState(16);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const matchesYear = (r: AdmissionRow) => (!year || r.source.year === year) &&
    (resultType === "admitted" ? r.admitted != null || r.total != null :
      resultType === "provisional" ? r.provisional != null : true);
  const results = useMemo(() => {
    const terms = search.trim().toLowerCase().split(/\s+/).map(t => findExactCatalogUniversity(t)?.name ?? t);
    const visible = admissionProjects.filter(p => {
      if (school && p.school !== school) return false;
      if (!p.years.some(matchesYear)) return false;
      return terms.every(t => t === "全日制" || t === "非全日制" ? p.mode === t : p.key.toLowerCase().includes(t));
    });
    return visible.sort((a,b) => b.years[0].source.year - a.years[0].source.year ||
      b.years.length - a.years.length || a.school.localeCompare(b.school, "zh-CN"));
  }, [search, school, year, resultType]);

  const comparisonYears = admissionYears.filter(y => selected.some(v => v.years.some(r => r.source.year === y)));

  function resetList() {
    setLimit(16);
    setMessage("");
    body.current?.scrollTo(0,0);
  }
  function toggle(p: AdmissionProject) {
    const next = selected.includes(p) ? selected.filter(item => item !== p) : [...selected, p];
    setSelected(next);
    if (next.length < 2) setCompare(false);
  }
  async function add(p: AdmissionProject) {
    if (busy) return;
    const entry = findExactCatalogUniversity(p.school);
    const record = getUniversityMajorRecords(p.school).find(r => r.majorCode === p.code);
    if (!entry || !record) {
      setMessage("暂未匹配到对应专业，未导入其他方向。");
      return;
    }
    setBusy(true);
    try {
      await onAdd(entry, withPublishedProject(record, p));
      setMessage(`已加入 ${p.school} · ${p.college}，保留已有年份和手动编辑内容。`);
    } catch (error) {
      setMessage(errorMessage("导入失败", error));
    } finally {
      setBusy(false);
    }
  }
  const button = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:border-indigo-400 disabled:opacity-45";
  const input = "min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm";
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/40 p-2 backdrop-blur-sm sm:p-6"
    onClick={onClose}>
    <div ref={layer} role="dialog" aria-modal="true" aria-label="高校招录数据" onClick={e => e.stopPropagation()}
      className="admission-browser flex max-h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
      <header className="space-y-3 border-b border-slate-200 p-4 sm:px-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold"><Database size={19} className="text-indigo-600" />高校招录数据</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {admissionSchools.length} 所高校 · {admissionRows.length.toLocaleString()} 条年度记录 · 部分院系收录。缺项用 — 表示，往年数据仅供参考。
            </p>
          </div>
          <button type="button" className="rounded-xl p-2 hover:bg-slate-100" aria-label="关闭招录数据" onClick={onClose}><X size={18}/></button>
        </div>
        {!compare && <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-[1_1_240px]">
            <Search size={15} className="absolute left-3 top-3 text-slate-400" />
            <input autoFocus value={search} onChange={e => { setSearch(e.target.value); resetList(); }}
              placeholder="搜院校、院系、方向或专业代码" className={input + " w-full pl-9"} />
          </label>
          <select aria-label="招录院校" value={school} onChange={e => { setSchool(e.target.value); resetList(); }} className={input + " max-w-44"}>
            <option value="">全部院校</option>{admissionSchools.map(s => <option key={s}>{s}</option>)}
          </select>
          <select aria-label="招录年份" value={year} onChange={e => { setYear(Number(e.target.value)); resetList(); }} className={input}>
            <option value={0}>全部年份</option>{admissionYears.map(y => <option key={y}>{y}</option>)}
          </select>
          <select aria-label="录取口径" value={resultType} onChange={e => { setResultType(e.target.value); resetList(); }} className={input}>
            <option value="">全部数据</option>
            <option value="admitted">有录取人数</option>
            <option value="provisional">有拟录取人数</option>
          </select>
          <button type="button" className={button} onClick={() => {
            setSearch(""); setSchool(""); setYear(0); setResultType(""); resetList();
          }}>清除筛选</button>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600">{compare ? "按年度对齐，计划数与实际录取分列" : `${results.length} 个项目 · 同校不同学院可分别勾选`}</span>
          <div className="flex items-center gap-2">
            {selected.length > 0 && <button type="button" className={button} onClick={() => {setSelected([]); setCompare(false);}}>清空对比</button>}
            <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white disabled:opacity-50"
              disabled={selected.length < 2} onClick={() => { resetList(); setCompare(!compare); }}>
              <Scale size={14}/>{compare ? "返回列表" : `对比项目 (${selected.length}/3)`}
            </button>
          </div>
        </div>
        {message && <div role="status" className="text-xs text-indigo-600">{message}</div>}
      </header>
      <div ref={body} className="min-h-0 overflow-auto overscroll-contain p-3 sm:p-5">
        <div className={compare ? "grid gap-x-3" : "grid gap-3 lg:grid-cols-2"}
          style={compare ? { gridTemplateColumns: `repeat(${selected.length}, minmax(314px, 1fr))` } : undefined}>
          {(compare ? selected : results.slice(0,limit)).map(p => {
            const checked = selected.includes(p);
            const saved = universities.find(u => u.name === p.school)?.majors.find(m =>
              m.code === p.code && m.college === p.college && m.name === p.name && m.studyMode === p.mode);
            const missing = p.years.filter(r => !saved?.stats.some(s => s.year === r.source.year)).length;
            const years = compare ? comparisonYears
              : p.years.filter(matchesYear).map(r => r.source.year);
            return <article key={p.key} style={compare ? { gridRow: `1 / span ${comparisonYears.length + 2}` } : undefined}
              className={`min-w-0 rounded-2xl border bg-white p-3 ${checked ? "border-indigo-400 ring-2 ring-indigo-500/10" : "border-slate-200"} ${compare ? "grid grid-rows-subgrid justify-items-start" : ""}`}>
              <div className="flex w-full items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold">{p.school}</h3>
                  <p className="mt-1 text-xs font-medium text-slate-600">{p.college} · {p.mode === "待核实" ? "学习方式待核" : p.mode}</p>
                  <p className="mt-1 text-sm font-semibold text-indigo-600">{p.code} {p.name}</p>
                </div>
                <button type="button" aria-pressed={checked} disabled={!checked && selected.length >= 3} className={button + " shrink-0"}
                  onClick={() => toggle(p)}>{checked ? <><Check size={13} className="inline"/> 已选</> : "对比"}</button>
              </div>
              {years.map(y => {
                const row = p.years.find(r => r.source.year === y);
                return <div className="mt-2 w-full" key={y}>
                  {row ? <PublishedYear row={row} /> : <p className="p-3 text-xs text-slate-500">{y} 年 · 未收录</p>}
                </div>;
              })}
              <button type="button" className={button + " mt-3 text-indigo-600"} disabled={busy || missing === 0} onClick={() => void add(p)}>
                {missing ? <><Plus size={13} className="inline" /> {saved ? "补充缺失年份" : "加入院校库"} · {missing} 年</>
                  : <><Check size={13} className="inline" /> 已入库 · {p.years.length} 年</>}
              </button>
            </article>;
          })}
        </div>
        {!compare && !results.length && <p className="p-8 text-center text-sm text-slate-500">未收录符合条件的公示。可清除筛选或查阅当年招生目录。</p>}
        {!compare && results.length > limit && <button type="button" className={button + " mt-4 w-full"} onClick={() => setLimit(limit + 16)}>查看更多项目</button>}
      </div>
    </div>
  </div>;
}

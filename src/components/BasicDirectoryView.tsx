import { schoolProjects } from "../db/admissionHistory";
import { directorySubTabForRequest } from "../utils/universityNavigation";
import { OfficialPortalMenu } from "./OfficialPortalMenu";
import { readBasicDirectoryCache, saveBasicDirectoryCache, type DirectorySubTab, type UnivFilterKey } from "../utils/basicDirectoryCache";
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderPlus,
  Globe,
  GraduationCap,
  Layers,
  LayoutList,
  MapPin,
  Search,
  Sparkles,
} from "lucide-react";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import {
  CHINA_UNIVERSITY_CATALOG,
  type CatalogUniversityEntry,
} from "../db/chinaUniversityCatalog";
import {
  DISCIPLINE_CATEGORIES,
  getMajorDirectoryStats,
  MAJOR_GROUP_DIRECTORY,
  type MajorGroupEntry,
} from "../db/majorDirectory";
import { buildRecommendedMaterialsForMajor } from "../db/majorKnowledgeBase";
import {
  findUniversitiesOfferingMajor,
  getUniversityMajorRecords,
  type SchoolMajorRecord,
} from "../db/universityMajorDb";
import { openExternalUrl } from "../db/storage";
import type { SearchResourceCategory } from "../types/study";
import {
  UNIVERSITY_TAGS,
  type DegreeType,
  type University,
} from "../types/university";
import type { DirectorySearchRequest } from "../utils/commandPaletteDirectory";
import { UniversityLogo } from "./UniversityLogo";

interface BasicDirectoryViewProps {
  onShowAdmissions: (query: string) => void;
  universities: University[];
  searchRequest?: DirectorySearchRequest | null;
  onSearchRequestApplied?: () => void;
  onSelectLocalUniversity: (universityId: string) => void;
  onAddCatalogUniversity: (entry: CatalogUniversityEntry) => void;
  onAddSchoolMajorToLocal?: (
    entry: CatalogUniversityEntry,
    record: SchoolMajorRecord,
  ) => void;
  planBusy: boolean;
  onImportRecommendedMaterials?: (params: {
    majorQuery: string;
    degreeType?: DegreeType;
    schoolName?: string;
    customReferenceBooks?: string;
    examMajor?: string;
  }) => void;
  onSearchResources: (
    query: string,
    schoolName?: string,
    category?: SearchResourceCategory,
  ) => void;
  onUseMajorForProfile: (majorLabel: string) => void;
  onNotify: (msg: string) => void;
}

interface MergedSchoolRow {
  entry: CatalogUniversityEntry;
  localUniversity?: University;
  isCustomOnly: boolean;
}

function ProvinceSchoolGroup({ province, rows, initiallyOpen, renderSchool }: {
  province: string;
  rows: MergedSchoolRow[];
  initiallyOpen: boolean;
  renderSchool: (row: MergedSchoolRow) => ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [limit, setLimit] = useState(12);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-2">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50"
          onClick={() => setOpen((previous) => !previous)}>
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          {province}
          <span className="text-xs font-medium text-slate-500">{rows.length} 所</span>
        </button>
      </h3>
      <div id={id} hidden={!open} className="space-y-2.5 px-1 py-2">
        {open && rows.slice(0, limit).map(renderSchool)}
        {open && rows.length > limit && (
          <button type="button" onClick={() => setLimit((previous) => previous + 12)}
            className="rounded-lg px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
            再展示 {Math.min(12, rows.length - limit)} 所（已展示 {limit} / {rows.length}）
          </button>
        )}
      </div>
    </section>
  );
}

function admissionLabel(r: SchoolMajorRecord) {
  const projects = schoolProjects(r.schoolName, r.majorCode);
  return projects.length ? `${projects.length} 个招录项目` : r.isExact ? "校库档案 · 待核" : "待查招生目录";
}

export function BasicDirectoryView({
  onShowAdmissions,
  universities,
  searchRequest,
  onSearchRequestApplied,
  onSelectLocalUniversity,
  onAddCatalogUniversity,
  onAddSchoolMajorToLocal,
  planBusy,
  onImportRecommendedMaterials,
  onSearchResources,
  onUseMajorForProfile,
  onNotify,
}: BasicDirectoryViewProps) {
  const directoryCache = readBasicDirectoryCache();
  const [subTab, setSubTab] = useState<DirectorySubTab>(
    directorySubTabForRequest(searchRequest?.tab, directoryCache?.subTab),
  );
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [expandedSchoolCodes, setExpandedSchoolCodes] = useState<Record<string, boolean>>({});
  const [expandedSchoolShowAll, setExpandedSchoolShowAll] = useState<Record<string, boolean>>({});
  const [expandedMajorPanel, setExpandedMajorPanel] = useState<{
    code: string;
    tab: "schools" | "books";
  } | null>(null);

  // 高校官网与代码库筛选状态
  const [schoolQuery, setSchoolQuery] = useState(
    directoryCache?.schoolQuery ?? "",
  );
  const [provinceFilter, setProvinceFilter] = useState<string>(
    directoryCache?.provinceFilter ?? "all",
  );
  const [tagFilter, setTagFilter] = useState<UnivFilterKey>(
    directoryCache?.tagFilter ?? "all",
  );
  const [groupByProvince, setGroupByProvince] = useState(
    directoryCache?.groupByProvince ?? true,
  );
  const [visibleSchoolLimit, setVisibleSchoolLimit] = useState(36);

  useEffect(() => {
    setVisibleSchoolLimit(36);
  }, [schoolQuery, provinceFilter, tagFilter, groupByProvince]);

  // 专业组与代码总表筛选状态
  const [majorQuery, setMajorQuery] = useState(
    directoryCache?.majorQuery ?? "",
  );
  const [disciplineFilter, setDisciplineFilter] = useState<string>(
    directoryCache?.disciplineFilter ?? "all",
  );
  const [degreeFilter, setDegreeFilter] = useState<"all" | DegreeType>(
    directoryCache?.degreeFilter ?? "all",
  );
  const [unifiedOnly, setUnifiedOnly] = useState(
    directoryCache?.unifiedOnly ?? false,
  );
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(
    directoryCache?.collapsedGroups ?? {},
  );

  useEffect(() => {
    if (!searchRequest) return;
    setSubTab(directorySubTabForRequest(searchRequest.tab));
    if (searchRequest.tab === "universities") {
      setSchoolQuery(searchRequest.query);
      setProvinceFilter("all");
      setTagFilter("all");
    } else {
      setMajorQuery(searchRequest.query);
      setDisciplineFilter("all");
      setDegreeFilter("all");
      setUnifiedOnly(false);
      setCollapsedGroups({});
      setExpandedMajorPanel(null);
    }
    onSearchRequestApplied?.();
  }, [searchRequest, onSearchRequestApplied]);

  useEffect(() => {
    saveBasicDirectoryCache({
      subTab,
      schoolQuery,
      provinceFilter,
      tagFilter,
      groupByProvince,
      majorQuery,
      disciplineFilter,
      degreeFilter,
      unifiedOnly,
      collapsedGroups,
    });
  }, [
    subTab,
    schoolQuery,
    provinceFilter,
    tagFilter,
    groupByProvince,
    majorQuery,
    disciplineFilter,
    degreeFilter,
    unifiedOnly,
    collapsedGroups,
  ]);

  const hasActiveSchoolFilters =
    schoolQuery.trim().length > 0 ||
    provinceFilter !== "all" ||
    tagFilter !== "all";

  const hasActiveMajorFilters =
    majorQuery.trim().length > 0 ||
    disciplineFilter !== "all" ||
    degreeFilter !== "all" ||
    unifiedOnly;

  const localByNameMap = useMemo(() => {
    const map = new Map<string, University>();
    for (const u of universities) {
      map.set(u.name.trim(), u);
    }
    return map;
  }, [universities]);

  // 整合内置全国目录 + 用户自行新增的目录外院校
  const mergedSchools = useMemo<MergedSchoolRow[]>(() => {
    const rows: MergedSchoolRow[] = CHINA_UNIVERSITY_CATALOG.map((entry) => ({
      entry,
      localUniversity: localByNameMap.get(entry.name.trim()),
      isCustomOnly: false,
    }));
    const catalogNames = new Set(CHINA_UNIVERSITY_CATALOG.map((c) => c.name));
    for (const u of universities) {
      if (!catalogNames.has(u.name)) {
        rows.push({
          entry: {
            schoolCode: "自建",
            name: u.name,
            shortName: u.shortName,
            aliases: [],
            province: u.province,
            city: u.city,
            regionZone: u.regionZone,
            tags: u.tags,
            homepageUrl: u.officialUrl,
            officialUrl: u.officialUrl,
            admissionGuideUrl: u.admissionGuideUrl || u.officialUrl,
            badgeColor: u.badgeColor,
            logoUrl: u.logoUrl,
          },
          localUniversity: u,
          isCustomOnly: true,
        });
      }
    }
    return rows;
  }, [universities, localByNameMap]);

  const provinceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of mergedSchools) {
      if (r.entry.province) set.add(r.entry.province);
    }
    return Array.from(set);
  }, [mergedSchools]);

  const schoolStats = useMemo(() => {
    const c985 = mergedSchools.filter((r) => r.entry.tags.includes("985")).length;
    const c211 = mergedSchools.filter((r) => r.entry.tags.includes("211")).length;
    const inLocal = mergedSchools.filter((r) => Boolean(r.localUniversity)).length;
    return {
      total: mergedSchools.length,
      provinces: provinceOptions.length,
      c985,
      c211,
      inLocal,
    };
  }, [mergedSchools, provinceOptions.length]);

  const filteredSchools = useMemo(() => {
    const q = schoolQuery.trim().toLowerCase();
    return mergedSchools.filter(({ entry }) => {
      if (provinceFilter !== "all" && entry.province !== provinceFilter) return false;
      if (tagFilter === "A区" || tagFilter === "B区") {
        if (entry.regionZone !== tagFilter) return false;
      } else if (tagFilter !== "all") {
        if (!entry.tags.includes(tagFilter)) return false;
      }
      if (!q) return true;
      return (
        entry.schoolCode.toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        entry.shortName.toLowerCase().includes(q) ||
        entry.province.toLowerCase().includes(q) ||
        entry.city.toLowerCase().includes(q) ||
        entry.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [mergedSchools, schoolQuery, provinceFilter, tagFilter]);

  const groupedSchools = useMemo(() => {
    const groups = new Map<string, MergedSchoolRow[]>();
    for (const row of filteredSchools) {
      const prov = row.entry.province || "其他";
      const list = groups.get(prov) ?? [];
      list.push(row);
      groups.set(prov, list);
    }
    return Array.from(groups.entries());
  }, [filteredSchools]);

  const majorStats = useMemo(() => getMajorDirectoryStats(), []);

  const filteredMajorGroups = useMemo<MajorGroupEntry[]>(() => {
    const q = majorQuery.trim().toLowerCase();
    const out: MajorGroupEntry[] = [];
    for (const group of MAJOR_GROUP_DIRECTORY) {
      if (disciplineFilter !== "all" && group.disciplineCode !== disciplineFilter) {
        continue;
      }
      if (degreeFilter !== "all" && group.degreeType !== degreeFilter) {
        continue;
      }
      const groupHit =
        !q ||
        group.groupCode.toLowerCase().includes(q) ||
        group.groupName.toLowerCase().includes(q) ||
        group.disciplineName.toLowerCase().includes(q) ||
        group.summary.toLowerCase().includes(q);

      const matchedMajors = group.majors.filter((m) => {
        if (unifiedOnly && !m.isUnifiedMajor) return false;
        if (!q || groupHit) return true;
        return (
          m.code.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.examPattern.toLowerCase().includes(q) ||
          m.mathTag.toLowerCase().includes(q)
        );
      });

      if (matchedMajors.length > 0) {
        out.push({
          ...group,
          majors: matchedMajors,
        });
      }
    }
    return out;
  }, [majorQuery, disciplineFilter, degreeFilter, unifiedOnly]);

  const filteredMajorCount = useMemo(
    () => filteredMajorGroups.reduce((acc, g) => acc + g.majors.length, 0),
    [filteredMajorGroups],
  );

  const handleCopyText = async (codeId: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCode(codeId);
      onNotify(`已复制「${label}」`);
      setTimeout(() => setCopiedCode((c) => (c === codeId ? null : c)), 1600);
    } catch {
      onNotify("剪贴板复制失败，请手动选中复制");
    }
  };

  const toggleGroupCollapse = (groupCode: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupCode]: !prev[groupCode],
    }));
  };

  const handleCollapseAll = (collapsed: boolean) => {
    const next: Record<string, boolean> = {};
    for (const g of filteredMajorGroups) {
      next[g.groupCode] = collapsed;
    }
    setCollapsedGroups(next);
  };

  const renderSchoolRowCard = ({ entry, localUniversity, isCustomOnly }: MergedSchoolRow) => {
    const codeKey = `school-${entry.name}`;
    const schoolExpandKey = `${entry.schoolCode}-${entry.name}`;
    const isSchoolMajorsExpanded = Boolean(expandedSchoolCodes[schoolExpandKey]);
    const showAllMajors = Boolean(expandedSchoolShowAll[schoolExpandKey]);
    const schoolMajors = isSchoolMajorsExpanded ? getUniversityMajorRecords(entry.name) : [];
    const visibleMajors = showAllMajors ? schoolMajors : schoolMajors.slice(0, 8);

    return (
      <div
        key={schoolExpandKey}
        data-school-card={entry.schoolCode}
        className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-xs transition hover:border-indigo-200"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-start gap-3">
            <UniversityLogo
              name={entry.name}
              shortName={entry.shortName}
              logoUrl={entry.logoUrl}
              badgeColor={entry.badgeColor}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      codeKey,
                      entry.schoolCode,
                      `${entry.schoolCode} ${entry.name}`,
                    )
                  }
                  title="点击复制 5 位院校代码"
                  className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 transition hover:bg-indigo-100 hover:text-indigo-700"
                >
                  {copiedCode === codeKey ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-400" />
                  )}
                  {entry.schoolCode}
                </button>

                <span className="text-sm font-bold text-slate-900">{entry.name}</span>
                <span className="text-xs text-slate-400">({entry.shortName})</span>

                {localUniversity && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    我的院校库已收录
                  </span>
                )}
                {isCustomOnly && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                    自定义校
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-slate-400" />
                  {entry.province} · {entry.city}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    entry.regionZone === "A区"
                      ? "bg-sky-50 text-sky-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {entry.regionZone}
                </span>
                {entry.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 右侧官网直达 + 本校专业库展开 + 联动按钮 */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-expanded={isSchoolMajorsExpanded}
              onClick={() =>
                setExpandedSchoolCodes((prev) => ({
                  ...prev,
                  [schoolExpandKey]: !prev[schoolExpandKey],
                }))
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                isSchoolMajorsExpanded
                  ? "border-indigo-500 bg-indigo-600 text-white"
                  : "border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100"
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              本校专业库
              {isSchoolMajorsExpanded ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
            </button>
            {entry.homepageUrl && (
              <button
                type="button"
                onClick={() => void openExternalUrl(entry.homepageUrl)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <Globe className="h-3 w-3 text-slate-500" />
                学校官网
              </button>
            )}
            <button
              type="button"
              onClick={() => void openExternalUrl(entry.officialUrl)}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              研招官网
              <ExternalLink className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => void openExternalUrl(entry.admissionGuideUrl || entry.officialUrl)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              招生简章
              <ArrowUpRight className="h-3 w-3 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() =>
                onSearchResources("研究生 招生专业目录", entry.name, "syllabus")
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
              title="调用全网搜索检索该校简章与专业目录"
            >
              <Search className="h-3 w-3" />
              搜目录
            </button>
            {localUniversity ? (
              <button
                type="button"
                onClick={() => onSelectLocalUniversity(localUniversity.id)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-600"
              >
                查看详情
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onAddCatalogUniversity(entry)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
              >
                <FolderPlus className="h-3 w-3" />
                加入院校库
              </button>
            )}
          </div>
        </div>

        {/* 本校开设专业数据库展开区 */}
        {isSchoolMajorsExpanded && (
          <div className="mt-3.5 border-t border-slate-100 pt-3">
            <div className="mb-2 mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-700">
                {entry.name} · 开设考研专业库（共 {schoolMajors.length} 个专业档案）
              </div>
              {schoolMajors.length > 8 && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSchoolShowAll((prev) => ({
                      ...prev,
                      [schoolExpandKey]: !prev[schoolExpandKey],
                    }))
                  }
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  {showAllMajors ? "收起多余专业" : `展开全部 ${schoolMajors.length} 个专业`}
                </button>
              )}
            </div>

            {schoolMajors.length === 0 ? (
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
                该自定义院校暂未绑定预设专业档案，请点击右侧“搜目录”检索当年招生目录。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                {visibleMajors.map((rec) => (
                  <div
                    key={`${entry.name}-${rec.majorCode}-${rec.degreeType}`}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200/80">
                            {rec.majorCode}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {rec.majorName}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              rec.degreeType === "专硕"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-sky-50 text-sky-700"
                            }`}
                          >
                            {rec.degreeType}
                          </span>
                          {rec.strengthLevel !== "常规招生" && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              {rec.strengthLevel}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-semibold text-indigo-600">
                          {admissionLabel(rec)}
                        </span>
                      </div>

                      <div className="mt-1 text-[11px] text-slate-500">
                        院系参考：{rec.college} · 初试参考：{rec.examMath} / {rec.examMajor}
                      </div>
                      <div className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                        <span className="font-semibold text-slate-700">参考书：</span>
                        {rec.referenceBooks}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-200/60 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUseMajorForProfile(`${rec.majorCode} ${rec.majorName}`)
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        设为意向匹配
                      </button>
                      {onImportRecommendedMaterials && (
                        <button
                          type="button"
                          disabled={planBusy}
                          onClick={() =>
                            onImportRecommendedMaterials({
                              majorQuery: `${rec.majorCode} ${rec.majorName}`,
                              degreeType: rec.degreeType,
                              schoolName: entry.name,
                              customReferenceBooks: rec.referenceBooks,
                              examMajor: rec.examMajor,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <BookOpen className="h-3 w-3" />
                          {planBusy ? "正在导入书单…" : "导入书单"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          schoolProjects(entry.name, rec.majorCode).length
                            ? onShowAdmissions(`${entry.name} ${rec.majorCode}`)
                            : onAddSchoolMajorToLocal
                            ? onAddSchoolMajorToLocal(entry, rec)
                            : onAddCatalogUniversity(entry)
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                      >
                        <FolderPlus className="h-3 w-3" />
                        {schoolProjects(entry.name, rec.majorCode).length ? "选院系并导入" : "加入院校库"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题与模式说明 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            全国院校与专业库
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            一站式汇总全国 {schoolStats.provinces} 省市高校 5 位院校代码、学校与研招官网，以及教育部全 {majorStats.disciplineCount} 大学科门类考研专业组与 6 位专业代码
          </p>
        </div>

        <button type="button" onClick={() => onShowAdmissions("")}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">查招录数据</button>
        <OfficialPortalMenu />

        {/* 主子栏切换 */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab("universities")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              subTab === "universities"
                ? "bg-indigo-600 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            全国高校官网与代码（{schoolStats.total}）
          </button>
          <button
            type="button"
            onClick={() => setSubTab("majors")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              subTab === "majors"
                ? "bg-indigo-600 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            专业组与 6 位代码总表（{majorStats.majorCount}）
          </button>
        </div>
      </div>

      {/* ==================== 子栏一：全国高校官网与代码 ==================== */}
      {subTab === "universities" ? (
        <div className="mt-6 space-y-4">
          {/* 统计概览条 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
              <div className="text-[11px] font-medium text-slate-500">收录高校总计</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {schoolStats.total}{" "}
                <span className="text-xs font-normal text-slate-400">
                  所（{schoolStats.provinces} 省市）
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
              <div className="text-[11px] font-medium text-slate-500">985 / 34所自划线覆盖</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {schoolStats.c985} <span className="text-xs font-normal text-slate-400">所</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
              <div className="text-[11px] font-medium text-slate-500">211 工程高校</div>
              <div className="mt-1 text-xl font-bold text-slate-900">
                {schoolStats.c211} <span className="text-xs font-normal text-slate-400">所</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
              <div className="text-[11px] font-medium text-slate-500">已加入「院校总览」</div>
              <div className="mt-1 text-xl font-bold text-indigo-600">
                {schoolStats.inLocal} <span className="text-xs font-normal text-slate-400">所</span>
              </div>
            </div>
          </div>

          {/* 检索与多维筛选 */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={schoolQuery}
                  onChange={(e) => setSchoolQuery(e.target.value)}
                  placeholder="搜索校名、简称、拼音缩写（如 zju / pku / hdu）、5 位代码（如 10335）或城市..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-4 pl-10 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <select
                aria-label="按省份筛选"
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">全部省市（{provinceOptions.length}）</option>
                {provinceOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setGroupByProvince((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  groupByProvince
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <LayoutList className="h-3.5 w-3.5" />
                {groupByProvince ? "按省份分组中" : "切换按省份分组"}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "all", label: "全部院校" },
                  { key: "A区", label: "A 区" },
                  { key: "B区", label: "B 区" },
                  ...UNIVERSITY_TAGS.map((t) => ({ key: t as UnivFilterKey, label: t })),
                ] as Array<{ key: UnivFilterKey; label: string }>
              ).map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setTagFilter(chip.key)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    tagFilter === chip.key
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              <span className="ml-auto flex items-center gap-2 text-xs text-slate-400">
                {hasActiveSchoolFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSchoolQuery("");
                      setProvinceFilter("all");
                      setTagFilter("all");
                    }}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                  >
                    重置筛选
                  </button>
                )}
                <span>命中 {filteredSchools.length} 所高校 · 点击 5 位代码可复制</span>
              </span>
            </div>
          </div>

          {/* 高校列表或省份分组 */}
          {filteredSchools.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              未检索到匹配的高校，请尝试更换省份、层次标签或清空搜索词。
            </div>
          ) : groupByProvince ? (
            <div className="space-y-5">
              {groupedSchools.map(([province, rows], index) => (
                <ProvinceSchoolGroup
                  key={JSON.stringify([province, schoolQuery, provinceFilter, tagFilter])}
                  province={province}
                  rows={rows}
                  initiallyOpen={index === 0}
                  renderSchool={renderSchoolRowCard}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSchools
                .slice(0, visibleSchoolLimit)
                .map((row) => renderSchoolRowCard(row))}
              {filteredSchools.length > visibleSchoolLimit && (
                <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                  <span>
                    已展示 {visibleSchoolLimit} / {filteredSchools.length} 所高校（分批加载以减轻校徽并发请求）
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleSchoolLimit((n) => n + 36)}
                    className="rounded-xl bg-indigo-600 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-700"
                  >
                    再加载 {Math.min(36, filteredSchools.length - visibleSchoolLimit)} 所
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleSchoolLimit(filteredSchools.length)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    展开全部 {filteredSchools.length} 所
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ==================== 子栏二：专业组与 6 位代码总表 ==================== */
        <div className="mt-6 space-y-4">
          {/* 代码规则速查提示 */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-900">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 shrink-0 text-indigo-600" />
              <span>
                <strong>6 位专业代码速读规则：</strong>前 2 位为学科门类（如 <code className="font-mono font-bold">08</code> 工学），第 3-4 位为专业组/一级学科（<strong>第 3 位为 <code className="font-mono font-bold">5</code> 即为专业学位/专硕</strong>，其余为学硕），后 2 位为具体方向。
              </span>
            </div>
            <span className="text-[11px] font-medium text-indigo-700">
              当前展示 {filteredMajorGroups.length} 个专业组 · {filteredMajorCount} 个专业代码
            </span>
          </div>

          {/* 14 学科门类切换条 */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDisciplineFilter("all")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  disciplineFilter === "all"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                全 14 门类
              </button>
              {DISCIPLINE_CATEGORIES.map((disc) => (
                <button
                  key={disc.code}
                  type="button"
                  onClick={() => setDisciplineFilter(disc.code)}
                  title={disc.shortDesc}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    disciplineFilter === disc.code
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {disc.code} {disc.name}
                </button>
              ))}
            </div>

            {/* 搜索框 + 过滤条件 */}
            <div className="mt-3.5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3.5">
              <div className="relative min-w-[260px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={majorQuery}
                  onChange={(e) => setMajorQuery(e.target.value)}
                  placeholder="搜索专业组/6位代码/名称或统考科目代码（如 0854、408、431、333、199、306、金融）..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-4 pl-10 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                {(["all", "学硕", "专硕"] as const).map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => setDegreeFilter(deg)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      degreeFilter === deg
                        ? "bg-white text-indigo-700 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {deg === "all" ? "全部学位" : `仅${deg}`}
                  </button>
                ))}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={unifiedOnly}
                  onChange={(e) => setUnifiedOnly(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                />
                仅看全国统考 / 联考专业
              </label>

              <div className="flex items-center gap-1.5">
                {hasActiveMajorFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setMajorQuery("");
                      setDisciplineFilter("all");
                      setDegreeFilter("all");
                      setUnifiedOnly(false);
                    }}
                    className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    重置筛选
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCollapseAll(false)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  全部展开
                </button>
                <button
                  type="button"
                  onClick={() => handleCollapseAll(true)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  全部收起
                </button>
              </div>
            </div>
          </div>

          {/* 专业组列表 */}
          {filteredMajorGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              未找到匹配的专业组或专业代码，请调整关键词或门类筛选。
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMajorGroups.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.groupCode]);
                const groupKey = `grp-${group.groupCode}`;
                return (
                  <div
                    key={group.groupCode}
                    className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-xs"
                  >
                    {/* 专业组头部 */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleGroupCollapse(group.groupCode)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleGroupCollapse(group.groupCode);
                        }
                      }}
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-2 bg-slate-50/70 px-4 py-3 transition hover:bg-slate-100/70"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isCollapsed ? (
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCopyText(
                              groupKey,
                              group.groupCode,
                              `${group.groupCode} ${group.groupName}`,
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-xs font-bold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                          title="复制 4 位专业组代码"
                        >
                          {copiedCode === groupKey ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3 text-indigo-400" />
                          )}
                          {group.groupCode}
                        </button>

                        <h3 className="text-sm font-bold text-slate-900">
                          {group.groupName}
                        </h3>

                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {group.disciplineCode} {group.disciplineName}
                        </span>

                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            group.degreeType === "专硕"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                          }`}
                        >
                          {group.degreeType}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="hidden md:inline max-w-md truncate">
                          {group.summary}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                          {group.majors.length} 个代码
                        </span>
                      </div>
                    </div>

                    {/* 下属 6 位专业代码明细 */}
                    {!isCollapsed && (
                      <div className="divide-y divide-slate-100">
                        {group.majors.map((m) => {
                          const mKey = `maj-${m.code}`;
                          const fullLabel = `${m.code} ${m.name}`;
                          const activeTab =
                            expandedMajorPanel?.code === m.code
                              ? expandedMajorPanel.tab
                              : null;
                          const offeringSchools =
                            activeTab === "schools"
                              ? findUniversitiesOfferingMajor(m.code, 12)
                              : [];
                          const recommendedBooks =
                            activeTab === "books"
                              ? buildRecommendedMaterialsForMajor({
                                  majorQuery: fullLabel,
                                  degreeType: group.degreeType,
                                })
                              : [];

                          return (
                            <div
                              key={m.code}
                              className="px-4 py-3 transition hover:bg-slate-50/70"
                            >
                              <div className="flex flex-col justify-between gap-2.5 md:flex-row md:items-center">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyText(mKey, m.code, fullLabel)
                                      }
                                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800 hover:bg-indigo-100 hover:text-indigo-700"
                                      title="点击复制 6 位专业代码"
                                    >
                                      {copiedCode === mKey ? (
                                        <Check className="h-3 w-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="h-3 w-3 text-slate-400" />
                                      )}
                                      {m.code}
                                    </button>
                                    <span className="text-sm font-semibold text-slate-900">
                                      {m.name}
                                    </span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                        m.mathTag === "不考数学"
                                          ? "bg-emerald-50 text-emerald-700"
                                          : m.mathTag === "管综/经综"
                                            ? "bg-violet-50 text-violet-700"
                                            : "bg-sky-50 text-sky-700"
                                      }`}
                                    >
                                      {m.mathTag}
                                    </span>
                                    {m.isUnifiedMajor && (
                                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                        统考 / 联考大纲
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    常见初试组合：{m.examPattern}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedMajorPanel(
                                        activeTab === "schools"
                                          ? null
                                          : { code: m.code, tab: "schools" },
                                      )
                                    }
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                      activeTab === "schools"
                                        ? "border-emerald-600 bg-emerald-600 text-white"
                                        : "border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100"
                                    }`}
                                  >
                                    <Building2 className="h-3 w-3" />
                                    开设高校
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedMajorPanel(
                                        activeTab === "books"
                                          ? null
                                          : { code: m.code, tab: "books" },
                                      )
                                    }
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                      activeTab === "books"
                                        ? "border-amber-600 bg-amber-600 text-white"
                                        : "border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100"
                                    }`}
                                  >
                                    <BookOpen className="h-3 w-3" />
                                    推荐书目
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSearchResources(fullLabel, undefined, "past_paper")
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                                  >
                                    <Search className="h-3 w-3" />
                                    搜真题 / 大纲
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onUseMajorForProfile(fullLabel)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                                  >
                                    <Sparkles className="h-3 w-3" />
                                    去择校匹配
                                  </button>
                                </div>
                              </div>

                              {/* 专业反查开设高校面板 */}
                              {activeTab === "schools" && (
                                <div className="mt-3 rounded-xl border border-emerald-200/70 bg-emerald-50/30 p-3">
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-slate-800">
                                      开设「{fullLabel}」的代表高校（展示匹配度前{" "}
                                      {offeringSchools.length} 所）
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setExpandedMajorPanel(null)}
                                      className="text-[11px] font-medium text-slate-500 hover:text-slate-700"
                                    >
                                      收起
                                    </button>
                                  </div>
                                  {offeringSchools.length === 0 ? (
                                    <div className="text-xs text-slate-500">
                                      当前高校库暂未检索到精确匹配记录，可点击上方“去择校匹配”按大类生成推荐。
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                                      {offeringSchools.map(({ university, record }) => (
                                        <div
                                          key={`${m.code}-${university.name}`}
                                          className="flex flex-col justify-between gap-1.5 rounded-lg border border-slate-200/80 bg-white p-2.5"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <div className="flex items-center gap-1.5">
                                              <span className="text-xs font-bold text-slate-900">
                                                {university.name}
                                              </span>
                                              <span className="text-[10px] text-slate-500">
                                                {university.city} ·{" "}
                                                {university.tags.slice(0, 2).join("/")}
                                              </span>
                                            </div>
                                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                              {admissionLabel(record)}
                                            </span>
                                          </div>
                                          <div className="text-[11px] text-slate-500">
                                            {record.college} · {record.examMath} ·{" "}
                                            {record.examMajor}
                                          </div>
                                          <div className="flex items-center justify-between gap-2 pt-1">
                                            <span className="truncate text-[10px] text-slate-500">
                                              参考书：{record.referenceBooks}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                schoolProjects(university.name, record.majorCode).length
                                                  ? onShowAdmissions(`${university.name} ${record.majorCode}`)
                                                  : onAddSchoolMajorToLocal
                                                  ? onAddSchoolMajorToLocal(university, record)
                                                  : onAddCatalogUniversity(university)
                                              }
                                              className="shrink-0 rounded-md bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-indigo-700"
                                            >
                                              {schoolProjects(university.name, record.majorCode).length ? "选院系并导入" : "加入院校库"}
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* 专业推荐书目与资料展开面板 */}
                              {activeTab === "books" && (
                                <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/30 p-3">
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-slate-800">
                                      「{fullLabel}」权威推荐书目与核心备考资料（共{" "}
                                      {recommendedBooks.length} 份）
                                    </span>
                                    <div className="flex items-center gap-2">
                                      {onImportRecommendedMaterials && (
                                        <button
                                          type="button"
                                          disabled={planBusy}
                                          onClick={() =>
                                            onImportRecommendedMaterials({
                                              majorQuery: fullLabel,
                                              degreeType: group.degreeType,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                                        >
                                          <FolderPlus className="h-3 w-3" />
                                          {planBusy ? "正在导入书单…" : "一键导入学习资料库"}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setExpandedMajorPanel(null)}
                                        className="text-[11px] font-medium text-slate-500 hover:text-slate-700"
                                      >
                                        收起
                                      </button>
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                    {recommendedBooks.map((item) => (
                                      <div
                                        key={`${m.code}-${item.title}`}
                                        className="rounded-lg border border-slate-200/80 bg-white p-2.5 text-xs"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                                          <span className="font-bold text-slate-900">
                                            {item.title}
                                          </span>
                                          <div className="flex items-center gap-1">
                                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                              {item.category}
                                            </span>
                                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                              {item.stage}
                                            </span>
                                          </div>
                                        </div>
                                        <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                                          {item.reason}
                                        </p>
                                        <div className="mt-1 text-[10px] text-slate-400">
                                          来源/配套：{item.sourceHint}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

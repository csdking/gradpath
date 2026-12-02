import {
  BookMarked,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  FolderPlus,
  Globe,
  NotebookPen,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  getMajorDirectoryStats,
  searchMajorDirectory,
  type FlatMajorDirectoryItem,
} from "../db/majorDirectory";
import {
  generateId,
  isTauriRuntime,
  openExternalUrl,
  openLocalPath,
  pickLocalFile,
} from "../db/storage";
import { getTodayStr } from "../db/studySeed";
import { useModalEscape } from "../hooks/useModalEscape";
import {
  MATERIAL_STATUSES,
  MATERIAL_TYPES,
  SUBJECT_CATEGORIES,
  type MaterialStatus,
  type MaterialType,
  type StudyMaterial,
  type SubjectCategory,
} from "../types/study";

interface MaterialsViewProps {
  materials: StudyMaterial[];
  onChangeMaterials: (next: StudyMaterial[], toastMsg?: string) => void;
  onRequestDeleteMaterial: (material: StudyMaterial) => void;
  onOpenResourceSearch?: () => void;
  onOpenSmartComposer?: (localPdfPath?: string, materialTitle?: string) => void;
  activeGoalLabel?: string;
  activeGoalMajorQuery?: string;
  activeGoalSchoolName?: string;
  activeGoalReferenceBooks?: string;
  activeGoalExamMajor?: string;
  onImportRecommendedMaterials?: (params: {
    majorQuery: string;
    degreeType?: "学硕" | "专硕";
    schoolName?: string;
    customReferenceBooks?: string;
    examMajor?: string;
  }) => void;
  onNotify?: (msg: string) => void;
}

const TYPE_ICON_MAP: Record<MaterialType, { icon: typeof BookMarked; color: string }> = {
  教材讲义: { icon: BookMarked, color: "bg-indigo-50 text-indigo-600" },
  历年真题: { icon: FileText, color: "bg-rose-50 text-rose-600" },
  网课视频: { icon: Film, color: "bg-sky-50 text-sky-600" },
  错题笔记: { icon: NotebookPen, color: "bg-amber-50 text-amber-600" },
  在线资源: { icon: Globe, color: "bg-emerald-50 text-emerald-600" },
  考试大纲: { icon: FolderOpen, color: "bg-violet-50 text-violet-600" },
};

const STATUS_BADGE_MAP: Record<MaterialStatus, string> = {
  未开始: "bg-slate-100 text-slate-600",
  学习中: "bg-indigo-50 text-indigo-700",
  已完成: "bg-emerald-50 text-emerald-700",
};

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

function isHttpUrl(loc: string): boolean {
  return /^https?:\/\//i.test(loc.trim());
}

export function MaterialsView({
  materials,
  onChangeMaterials,
  onRequestDeleteMaterial,
  onOpenResourceSearch,
  onOpenSmartComposer,
  activeGoalLabel,
  activeGoalMajorQuery,
  activeGoalSchoolName,
  activeGoalReferenceBooks,
  activeGoalExamMajor,
  onImportRecommendedMaterials,
  onNotify,
}: MaterialsViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [modalState, setModalState] = useState<{
    open: boolean;
    editing?: StudyMaterial;
  }>({ open: false });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [importPanelOpen, setImportPanelOpen] = useState(false);
  const [importMajorQuery, setImportMajorQuery] = useState(activeGoalMajorQuery ?? "");

  const majorStats = useMemo(() => getMajorDirectoryStats(), []);
  const importMajorSuggestions = useMemo<FlatMajorDirectoryItem[]>(
    () => searchMajorDirectory(importMajorQuery, 8),
    [importMajorQuery],
  );

  const summary = useMemo(() => {
    const learning = materials.filter((m) => m.status === "学习中").length;
    const completed = materials.filter((m) => m.status === "已完成").length;
    const starred = materials.filter((m) => m.starred).length;
    return {
      total: materials.length,
      learning,
      completed,
      starred,
    };
  }, [materials]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...materials]
      .filter((m) => {
        if (subjectFilter !== "all" && m.subjectCategory !== subjectFilter) return false;
        if (statusFilter === "starred") {
          if (!m.starred) return false;
        } else if (statusFilter !== "all" && m.status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          m.note.toLowerCase().includes(q) ||
          m.location.toLowerCase().includes(q) ||
          m.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => Number(b.starred) - Number(a.starred));
  }, [materials, searchQuery, subjectFilter, statusFilter]);

  const handleToggleStar = (id: string) => {
    const next = materials.map((m) =>
      m.id === id ? { ...m, starred: !m.starred, updatedAt: getTodayStr() } : m,
    );
    onChangeMaterials(next);
  };

  const handleBumpProgress = (id: string, delta: number) => {
    const next = materials.map((m) => {
      if (m.id !== id) return m;
      const progress = Math.min(100, Math.max(0, m.progress + delta));
      const status: MaterialStatus =
        progress >= 100 ? "已完成" : progress > 0 ? "学习中" : "未开始";
      return { ...m, progress, status, updatedAt: getTodayStr() };
    });
    onChangeMaterials(next, "已更新资料学习进度");
  };

  const handleCopyLocation = async (id: string, location: string) => {
    try {
      await navigator.clipboard.writeText(location);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // 忽略剪贴板权限拒绝
    }
  };

  const handleOpenLocal = async (location: string) => {
    const res = await openLocalPath(location);
    if (res.message) {
      onNotify?.(res.message);
    }
  };

  const subjectChips = ["all", ...SUBJECT_CATEGORIES, "通用"];

  return (
    <div className="mx-auto max-w-7xl px-6 py-5 lg:px-8">
      {/* 顶部标题 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">学习资料库</h1>
          <p className="mt-1 text-sm text-slate-500">
            集中整理各科教材、真题卷、视频讲义、错题本与官方网盘/网页入口，追踪复习完成度
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onImportRecommendedMaterials && (
            <button
              type="button"
              onClick={() => {
                if (activeGoalMajorQuery && !importPanelOpen) {
                  onImportRecommendedMaterials({
                    majorQuery: activeGoalMajorQuery,
                    schoolName: activeGoalSchoolName,
                    customReferenceBooks: activeGoalReferenceBooks,
                    examMajor: activeGoalExamMajor,
                  });
                } else {
                  setImportPanelOpen((prev) => !prev);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
            >
              <BookMarked className="h-4 w-4" />
              {activeGoalMajorQuery
                ? `一键导入推荐书单（${activeGoalLabel || activeGoalMajorQuery}）`
                : "一键导入专业推荐书单"}
            </button>
          )}
          {onImportRecommendedMaterials && activeGoalMajorQuery && (
            <button
              type="button"
              onClick={() => setImportPanelOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              按其他专业导入
            </button>
          )}
          {onOpenSmartComposer && (
            <button
              type="button"
              onClick={() => onOpenSmartComposer()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
            >
              <Sparkles className="h-4 w-4" />
              去智能组卷 / 导出 PDF
            </button>
          )}
          {onOpenResourceSearch && (
            <button
              type="button"
              onClick={onOpenResourceSearch}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <Globe className="h-4 w-4" />
              全网搜真题 / 资料
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalState({ open: true })}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            新增资料
          </button>
        </div>
      </div>

      {/* 按专业定位一键导入推荐书单内联面板 */}
      {onImportRecommendedMaterials && importPanelOpen && (
        <div className="mt-4 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900">
                按考研专业一键生成核心推荐书单（含公共课 + 专业课参考书，自动去重）
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                支持从 {majorStats.majorCount} 个标准 6 位考研专业代码中搜索定位后一键导入
              </div>
            </div>
            <button
              type="button"
              onClick={() => setImportPanelOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              value={importMajorQuery}
              onChange={(e) => setImportMajorQuery(e.target.value)}
              placeholder="输入 6 位代码或专业名，如 085404 计算机技术、085801 电气工程、025100 金融"
              className="min-w-[260px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (!importMajorQuery.trim()) {
                  onNotify?.("请先输入或点选下方的目标考研专业代码");
                  return;
                }
                onImportRecommendedMaterials({
                  majorQuery: importMajorQuery.trim(),
                });
                setImportPanelOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              立即导入该专业书单
            </button>
          </div>
          {importMajorSuggestions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {importMajorSuggestions.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    onImportRecommendedMaterials({
                      majorQuery: `${item.code} ${item.name}`,
                      degreeType: item.degreeType,
                    });
                    setImportPanelOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  <span className="font-mono font-bold text-indigo-600">{item.code}</span>
                  <span className="font-medium">{item.name}</span>
                  <span className="text-[10px] text-slate-400">({item.degreeType})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4 个核心统计卡 */}
      <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">收录资料总数</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {summary.total} <span className="text-xs font-normal text-slate-400">份</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">正在进行中</div>
          <div className="mt-2 text-2xl font-bold text-indigo-700">
            {summary.learning} <span className="text-xs font-normal text-slate-400">份</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">已完成刷完</div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {summary.completed} <span className="text-xs font-normal text-slate-400">份</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">重点星标资料</div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {summary.starred} <span className="text-xs font-normal text-slate-400">份</span>
          </div>
        </div>
      </div>

      {/* 搜索与筛选区 */}
      <div className="mt-5 space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索资料名称、标签、本地路径或复习备注..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "all", label: "全部状态" },
              { key: "starred", label: "仅看星标" },
              ...MATERIAL_STATUSES.map((s) => ({ key: s, label: s })),
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === item.key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400">关联科目：</span>
          {subjectChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setSubjectFilter(chip)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                subjectFilter === chip
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              {chip === "all" ? "全部科目" : chip}
            </button>
          ))}
        </div>
      </div>

      {/* 资料卡片列表 */}
      {filtered.length === 0 ? (
        <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <Sparkles className="h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">没有匹配的资料记录</p>
          <p className="mt-1 text-xs text-slate-400">尝试切换筛选条件或点击右上角「新增资料」</p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((mat) => {
            const typeMeta = TYPE_ICON_MAP[mat.type];
            const TypeIcon = typeMeta.icon;
            const isUrl = isHttpUrl(mat.location);
            return (
              <div
                key={mat.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-indigo-200"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${typeMeta.color}`}
                      >
                        <TypeIcon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {mat.subjectCategory}
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                            {mat.type}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGE_MAP[mat.status]
                            }`}
                          >
                            {mat.status}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-sm font-bold text-slate-900">{mat.title}</h3>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleStar(mat.id)}
                      className={`rounded-lg p-1.5 transition ${
                        mat.starred
                          ? "bg-amber-50 text-amber-500"
                          : "text-slate-300 hover:bg-slate-100 hover:text-amber-500"
                      }`}
                      title={mat.starred ? "取消星标" : "星标置顶"}
                    >
                      <Star className={`h-4 w-4 ${mat.starred ? "fill-amber-400" : ""}`} />
                    </button>
                  </div>

                  {mat.note && (
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{mat.note}</p>
                  )}

                  {mat.tags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {mat.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-indigo-50/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {mat.location && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <span className="truncate font-mono text-[11px]">{mat.location}</span>
                      {isUrl ? (
                        <button
                          type="button"
                          onClick={() => openExternalUrl(mat.location)}
                          className="inline-flex shrink-0 items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                          打开
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      ) : (
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleOpenLocal(mat.location)}
                            className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700"
                            title="用本机默认应用直接打开（如预览/PDF阅读器）"
                          >
                            系统打开
                            <ExternalLink className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyLocation(mat.id, mat.location)}
                            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                          >
                            {copiedId === mat.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                已复制
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                复制路径
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 进度条与快捷操作 */}
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-500">复习进度：{mat.progress}%</span>
                    <div className="flex items-center gap-1.5">
                      {(mat.type === "历年真题" || /\.pdf$/i.test(mat.location)) &&
                        onOpenSmartComposer && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSmartComposer(mat.location, mat.title)
                            }
                            className="rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                          >
                            去组卷
                          </button>
                        )}
                      {mat.progress < 100 && (
                        <button
                          type="button"
                          onClick={() => handleBumpProgress(mat.id, 20)}
                          className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          +20%
                        </button>
                      )}
                      {mat.status !== "已完成" && (
                        <button
                          type="button"
                          onClick={() => handleBumpProgress(mat.id, 100)}
                          className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          标为已完成
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setModalState({ open: true, editing: mat })}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="编辑资料"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDeleteMaterial(mat)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="删除资料"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${
                        mat.progress >= 100 ? "bg-emerald-500" : "bg-indigo-600"
                      }`}
                      style={{ width: `${mat.progress}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalState.open && (
        <MaterialModal
          initial={modalState.editing}
          onClose={() => setModalState({ open: false })}
          onSave={(mat) => {
            const exists = materials.some((m) => m.id === mat.id);
            const next = exists
              ? materials.map((m) => (m.id === mat.id ? mat : m))
              : [mat, ...materials];
            setModalState({ open: false });
            onChangeMaterials(
              next,
              exists ? `已更新资料「${mat.title}」` : `已添加资料「${mat.title}」`,
            );
          }}
        />
      )}
    </div>
  );
}

function MaterialModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: StudyMaterial;
  onClose: () => void;
  onSave: (item: StudyMaterial) => void;
}) {
  useModalEscape(onClose);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [subjectCategory, setSubjectCategory] = useState<SubjectCategory | "通用">(
    initial?.subjectCategory ?? "专业课",
  );
  const [type, setType] = useState<MaterialType>(initial?.type ?? "教材讲义");
  const [status, setStatus] = useState<MaterialStatus>(initial?.status ?? "未开始");
  const [progress, setProgress] = useState(String(initial?.progress ?? 0));
  const [location, setLocation] = useState(initial?.location ?? "");
  const [tagsText, setTagsText] = useState(initial?.tags.join(", ") ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [starred, setStarred] = useState(initial?.starred ?? false);
  const [pickerHint, setPickerHint] = useState<string | null>(null);
  const inTauri = isTauriRuntime();

  const handlePickNativeFile = async () => {
    setPickerHint(null);
    const chosen = await pickLocalFile();
    if (!chosen) return;
    setLocation(chosen);
    if (!title.trim()) {
      const base = chosen.split(/[\\/]/).pop() ?? "";
      const cleanTitle = base.replace(/\.[^.]+$/, "");
      if (cleanTitle) setTitle(cleanTitle);
    }
  };

  const handlePickBrowserFile = (file: File) => {
    setLocation(`~/Documents/考研资料/${file.name}`);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ""));
    }
    setPickerHint("浏览器预览受沙箱限制，无法读取磁盘绝对路径；桌面版可获取完整真实路径并一键打开。");
  };

  const handleProgressChange = (rawVal: string) => {
    setProgress(rawVal);
    if (rawVal.trim() === "") return;
    const num = Math.min(100, Math.max(0, Number.parseInt(rawVal, 10) || 0));
    if (num >= 100) setStatus("已完成");
    else if (num > 0) setStatus("学习中");
    else setStatus("未开始");
  };

  const handleStatusChange = (nextStatus: MaterialStatus) => {
    setStatus(nextStatus);
    const currProg = Number.parseInt(progress, 10) || 0;
    if (nextStatus === "未开始") setProgress("0");
    else if (nextStatus === "已完成") setProgress("100");
    else if (nextStatus === "学习中" && (currProg <= 0 || currProg >= 100)) {
      setProgress("20");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const parsedProg = Math.min(100, Math.max(0, Number.parseInt(progress, 10) || 0));
    const resolvedStatus: MaterialStatus =
      parsedProg >= 100 ? "已完成" : parsedProg > 0 ? "学习中" : "未开始";
    const tags = tagsText
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    onSave({
      id: initial?.id ?? generateId("mat"),
      title: title.trim(),
      subjectCategory,
      type,
      status: resolvedStatus,
      progress: parsedProg,
      location: location.trim(),
      starred,
      tags,
      note: note.trim(),
      updatedAt: getTodayStr(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-base font-bold text-slate-900">
            {initial ? "编辑学习资料" : "新增学习资料"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 px-6 py-5">
          <div>
            <label className="text-xs font-medium text-slate-700">资料名称 *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：408 错题本汇总 / 李林六套卷"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-slate-700">关联科目</label>
              <select
                value={subjectCategory}
                onChange={(e) =>
                  setSubjectCategory(e.target.value as SubjectCategory | "通用")
                }
                className={inputCls}
              >
                {[...SUBJECT_CATEGORIES, "通用"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">资料类型</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as MaterialType)}
                className={inputCls}
              >
                {MATERIAL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">学习状态</label>
              <select
                value={status}
                onChange={(e) => handleStatusChange(e.target.value as MaterialStatus)}
                className={inputCls}
              >
                {MATERIAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">完成进度（0–100%）</label>
              <input
                type="number"
                min={0}
                max={100}
                value={progress}
                onChange={(e) => handleProgressChange(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700">本地文件路径或网址 URL</label>
              {inTauri ? (
                <button
                  type="button"
                  onClick={() => void handlePickNativeFile()}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  选择本地文件
                </button>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100">
                  <FolderPlus className="h-3.5 w-3.5" />
                  选择本地文件
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePickBrowserFile(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              )}
            </div>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="例如：D:\考研资料\xxx.pdf、~/Documents/考研资料/xxx.pdf 或 https://..."
              className={inputCls}
            />
            {pickerHint && (
              <p className="mt-1 text-[11px] text-amber-700">{pickerHint}</p>
            )}
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">标签（逗号或空格分隔）</label>
            <input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="例如：二刷, 高频考点, 错题"
              className={inputCls}
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">复习要点备注</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputCls}
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={starred}
              onChange={(e) => setStarred(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            星标置顶此资料
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存资料
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

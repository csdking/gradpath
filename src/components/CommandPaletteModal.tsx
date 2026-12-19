import { examSubjectLabel } from "../utils/examScheme";
import type { CommandDestination } from "../hooks/useCommandTarget";
import type { LedgerRequest } from "../utils/examLedgerEditing";
import type { ExamScoreRecord } from "../utils/examScoreLedger";
import {
  ArrowUpCircle,
  Award,
  BookMarked,
  BookOpen,
  Bot,
  CalendarDays,
  ClipboardList,
  Compass,
  FolderKanban,
  Globe,
  HardDriveDownload,
  HelpCircle,
  Library,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Target,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useModalEscape } from "../hooks/useModalEscape";
import type { StudyState } from "../types/study";
import { filterCommandItems, searchCommandPaletteDirectory, type DirectorySearchRequest } from "../utils/commandPaletteDirectory";
import type { University } from "../types/university";
import type { NavTab } from "./Sidebar";

interface CommandItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  icon: typeof Search;
  keywords: string;
  action: () => void;
}

interface CommandPaletteModalProps {
  universities: University[];
  studyState: StudyState;
  onSelectUniversity: (id: string) => void;
  onNavigateTab: (tab: NavTab) => void;
  onSearchDirectory: (request: DirectorySearchRequest) => void;
  onOpenBeginnerGuide?: () => void;
  onOpenCopilot?: () => void;
  onOpenTargetAcquire: () => void;
  onOpenAiConfig: () => void;
  onOpenSearchConfig?: () => void;
  onOpenBackupModal: () => void;
  onOpenAppearance: () => void;
  onOpenUpdateModal?: () => void;
  onLocate: (destination: CommandDestination) => void;
  examScores: ExamScoreRecord[];
  onOpenLedger: (request: LedgerRequest) => void;
  onOpenScheduleDate: (date: string) => void;
  onOpenExamComposer: () => void;
  onOpenWeeklyReport: () => void;
  onOpenQuickCapture: () => void;
  onClose: () => void;
}

export function CommandPaletteModal({
  universities,
  studyState,
  onSelectUniversity,
  onNavigateTab,
  onSearchDirectory,
  onOpenBeginnerGuide,
  onOpenCopilot,
  onOpenTargetAcquire,
  onOpenAiConfig,
  onOpenSearchConfig,
  onOpenBackupModal,
  onOpenAppearance,
  onOpenUpdateModal,
  onLocate,
  examScores,
  onOpenLedger,
  onOpenScheduleDate,
  onOpenExamComposer,
  onOpenWeeklyReport,
  onOpenQuickCapture,
  onClose,
}: CommandPaletteModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      { id: "act-quick-capture", group: "快捷操作", title: "快速记录错题或背诵卡", subtitle: "Ctrl / ⌘ + Shift + M",
        icon: ClipboardList, keywords: "快记 截图 艾宾浩斯 便签",
        action: () => { onClose(); onOpenQuickCapture(); } },
      { id: "act-weekly-report", group: "快捷操作", title: "备考周报", subtitle: "近 7 天学习记录和下周行动",
        icon: CalendarDays, keywords: "周报 学习 学情 复盘 统计 weekly report",
        action: () => { onClose(); onOpenWeeklyReport(); } },
      { id: "act-ledger", group: "快捷操作", title: "真题与模考台账", subtitle: "查看各科真题、模考和题库整卷成绩",
        icon: BookMarked, keywords: "历年真题台账 历年真题与模考台账 套卷与模考台账 错题与真题 考试科目",
        action: () => { onClose(); onOpenLedger({}); } },
      { id: "act-mock", group: "快捷操作", title: "记录模考成绩", subtitle: "按科目登记考试分数与用时",
        icon: ClipboardList, keywords: "新增模考 登记成绩 录入成绩 登记套卷成绩",
        action: () => { onClose(); onOpenLedger({ create: "mock" }); } },
      { id: "act-paper", group: "快捷操作", title: "登记真题套卷", subtitle: "录入历年真题成绩",
        icon: ClipboardList, keywords: "真题登记 记录真题成绩 真题台账",
        action: () => { onClose(); onOpenLedger({ create: "past_paper" }); } },
      { id: "act-books", group: "快捷操作", title: "导入推荐书单", subtitle: "按目标专业或其他专业导入学习资料",
        icon: Library, keywords: "一键导入专业推荐书单 一键导入推荐书单 按其他专业导入 参考书",
        action: () => { onClose(); onLocate({ tab: "materials", openBooks: true }); } },
      { id: "act-overview", group: "快捷操作", title: "我的志愿池", subtitle: "管理、对比目标院校，补充内置参考院校",
        icon: Compass, keywords: "院校总览 院校对比 导入新增内置高校",
        action: () => { onClose(); onNavigateTab("overview"); } },
      { id: "act-mistakes", group: "快捷操作", title: "错题与翻卡", subtitle: "复习到期卡片，管理错题与背诵卡",
        icon: BookMarked, keywords: "错题本 错题库 艾宾浩斯 沉浸背诵到期",
        action: () => { onClose(); onNavigateTab("mistakes"); } },
      ...(onOpenCopilot
        ? [
            {
              id: "act-copilot",
              group: "快捷操作",
              title: "打开「研路 AI 副驾」悬浮聊天助手",
              subtitle:
                "询问软件操作、搜外部公开题库并抓取导入，或粘贴题目直接建库",
              icon: Bot,
              keywords:
                "ai 副驾 聊天 助手 问答 搜题 外部题库 导入 copilot chat",
              action: () => {
                onClose();
                onOpenCopilot();
              },
            },
          ]
        : []),
      ...(onOpenBeginnerGuide
        ? [
            {
              id: "act-beginner-guide",
              group: "快捷操作",
              title: "考研新手村 · 零基础扫盲与全年 9 大时间节点",
              subtitle:
                "看懂学硕/专硕、A/B区与500分结构，并一键把预报名/网报/确认/复试节点导入日程",
              icon: HelpCircle,
              keywords:
                "新手村 零基础 入门 扫盲 路线图 时间轴 报名 确认 学硕 专硕 国家线 beginner guide",
              action: () => {
                onClose();
                onOpenBeginnerGuide();
              },
            },
          ]
        : []),
      {
        id: "act-profile",
        group: "快捷操作",
        title: "我的信息与多梯队智能择校推荐",
        subtitle: "填写本科资历、意向区域与调剂/联培态度，获取冲/稳/保院校专业组",
        icon: UserRound,
        keywords: "我的 信息 本科 专业快选 联网核验最新专业 GPA 本科专业排名 画像 择校 推荐 调剂 联培 profile",
        action: () => {
          onClose();
          onNavigateTab("profile");
        },
      },
      {
        id: "act-directory",
        group: "快捷操作",
        title: "全国院校与专业库 · 全国高校官网与专业组代码总表",
        subtitle: "查看全国各省市大学官网、5 位院校代码及 14 大学科门类考研专业代码",
        icon: Library,
        keywords: "院校基础资料 官网 院校代码 专业代码 专业组 学科门类 目录 directory",
        action: () => {
          onClose();
          onNavigateTab("directory");
        },
      },
      {
        id: "act-search",
        group: "快捷操作",
        title: "全网真题与学习资料搜索",
        subtitle: "输入科目自动查找近年可靠真题、官网大纲与 GitHub 开源笔记",
        icon: Globe,
        keywords: "搜索 真题 资料 搜索引擎 开源 大纲 search",
        action: () => {
          onClose();
          onNavigateTab("search");
        },
      },
      {
        id: "act-bank",
        group: "快捷操作",
        title: "刷题题库 · 智能组卷（真题拼卷 / AI 仿写 / 导出 PDF）",
        subtitle: "支持限时模考、上传多份真题 PDF 拼卷或由 AI 按规律仿真生成并导出 PDF 试卷",
        icon: ClipboardList,
        keywords: "题库 刷题 组卷 拼卷 模拟卷 pdf 规律 仿写 生成 导入 bank",
        action: () => {
          onClose();
          onOpenExamComposer();
        },
      },
      {
        id: "act-target",
        group: "快捷操作",
        title: "设定 / 自动获取意向院校与专业",
        subtitle: "输入目标学校与专业，自动拉取政策并同步更新学习规划",
        icon: Target,
        keywords: "意向 院校 目标 获取 规划 sync",
        action: () => {
          onClose();
          onOpenTargetAcquire();
        },
      },
      {
        id: "act-schedule",
        group: "快捷操作",
        title: "打开每日安排表与 AI 智能排程",
        subtitle: "规划今日时间块、查看周视图/月历或开启番茄钟",
        icon: Sparkles,
        keywords: "每日 安排 AI 排程 日程 时间块 番茄",
        action: () => {
          onClose();
          onNavigateTab("schedule");
        },
      },
      {
        id: "act-retest",
        group: "快捷操作",
        title: "复试与调剂冲刺工作台",
        subtitle: "初试查分诊断、A/B 区参考国家线、导师邮件/英文自我介绍及调剂选校",
        icon: Award,
        keywords: "复试 调剂 查分 国家线 导师 邮件 自我介绍 retest adjustment",
        action: () => {
          onClose();
          onNavigateTab("retest");
        },
      },
      {
        id: "act-theme",
        group: "快捷操作",
        title: "外观与主题设置",
        subtitle: "选择浅色、深色或跟随系统",
        icon: Sun,
        keywords: "深色 浅色 暗黑 dark light theme 主题 设置",
        action: () => {
          onClose();
          onOpenAppearance();
        },
      },
      {
        id: "act-ai",
        group: "快捷操作",
        title: "配置 AI 大模型服务（DeepSeek / 通义 / Ollama）",
        subtitle: "设置接口地址与密钥，支持本地测试连接",
        icon: Bot,
        keywords: "ai deepseek ollama 模型 key 设置",
        action: () => {
          onClose();
          onOpenAiConfig();
        },
      },
      ...(onOpenSearchConfig
        ? [
            {
              id: "act-search-config",
              group: "快捷操作",
              title: "配置全网搜索引擎 API（博查 / Tavily / Serper / GitHub）",
              subtitle: "切换搜索源、配置 Key 或开启高可信源防广告过滤",
              icon: Settings2,
              keywords: "搜索 api 博查 tavily serper brave searxng key 设置",
              action: () => {
                onClose();
                onOpenSearchConfig();
              },
            },
          ]
        : []),
      {
        id: "act-backup",
        group: "快捷操作",
        title: "云同步与数据备份（WebDAV / 云盘目录 / JSON）",
        subtitle: "配置坚果云 / AList / NAS 或同步文件夹跨机同步，或导入导出脱敏 JSON",
        icon: HardDriveDownload,
        keywords:
          "同步 webdav 坚果云 alist onedrive icloud 云盘 备份 导出 导入 json 恢复 撤销上次拉取 拉取前快照 加载示范 清空引导",
        action: () => {
          onClose();
          onOpenBackupModal();
        },
      },
      ...(onOpenUpdateModal
        ? [
            {
              id: "act-check-update",
              group: "快捷操作",
              title: "检查应用更新 / 查看版本推送",
              subtitle: "联网检查 GitHub 最新版本并支持一键下载、签名校验与重启覆盖更新",
              icon: ArrowUpCircle,
              keywords: "更新 检查 版本 升级 推送 下载 重启 update release version",
              action: () => {
                onClose();
                onOpenUpdateModal();
              },
            },
          ]
        : []),
    ];

    for (const u of universities) {
      const majorSummary = u.majors.map((m) => `${m.code} ${m.name}`).join(" / ");
      items.push({
        id: `univ-${u.id}`,
        group: "目标院校",
        title: `${u.name}（${u.shortName}）`,
        subtitle: `${u.province}·${u.city} · ${u.tags.join("/")} ${majorSummary ? `· ${majorSummary}` : ""}`,
        icon: Compass,
        keywords: `${u.name} ${u.shortName} ${u.province} ${u.city} ${majorSummary}`,
        action: () => {
          onClose();
          onSelectUniversity(u.id);
        },
      });
    }

    for (const b of studyState.questionBanks) {
      items.push({
        id: `bank-${b.id}`,
        group: "刷题题库",
        title: b.title,
        subtitle: `${b.subjectCategory} · ${b.questions.length} 题 · ${b.author}`,
        icon: ClipboardList,
        keywords: `${b.title} ${b.subjectCategory} ${b.tags.join(" ")} 题库`,
        action: () => {
          onClose();
          onLocate({ tab: "bank", id: b.id });
        },
      });
    }

    for (const s of studyState.subjects) {
      const topicsText = s.topics.map((t) => t.title).join(" ");
      items.push({
        id: `sub-${s.id}`,
        group: "考试科目",
        title: examSubjectLabel(s),
        subtitle: `阶段：${s.stage} · 目标 ${s.targetScore}/${s.fullScore} · ${s.topics.length} 个知识点`,
        icon: BookOpen,
        keywords: `${examSubjectLabel(s)} ${s.category} ${topicsText}`,
        action: () => {
          onClose();
          onLocate({ tab: "subjects", id: s.id });
        },
      });
    }

    for (const m of studyState.mistakes) {
      items.push({
        id: `mis-${m.id}`,
        group: "错题本",
        title: `[${m.subjectCategory}] ${m.chapter}`,
        subtitle: `${m.source || "错题记录"} · ${m.question.slice(0, 48)}`,
        icon: BookMarked,
        keywords: `${m.subjectCategory} ${m.chapter} ${m.source} ${m.question} ${m.reasonTags.join(" ")}`,
        action: () => {
          onClose();
          onLocate({ tab: "mistakes", id: m.id });
        },
      });
    }

    for (const record of examScores) {
      items.push({
        id: `score-${record.id}`,
        group: "套卷与模考台账",
        title: record.title,
        subtitle: `${record.date} · ${record.subjectName} · 得分 ${record.score}/${record.fullScore}`,
        icon: BookMarked,
        keywords: `${record.subjectCategory} ${record.pastPaper?.year ?? ""} ${record.pastPaper?.round ?? ""} ${record.note}`,
        action: () => { onClose(); onOpenLedger({ recordId: record.id }); },
      });
    }

    for (const mat of studyState.materials) {
      items.push({
        id: `mat-${mat.id}`,
        group: "学习资料",
        title: mat.title,
        subtitle: `${mat.subjectCategory} · ${mat.type} · ${mat.progress}%`,
        icon: FolderKanban,
        keywords: `${mat.title} ${mat.subjectCategory} ${mat.type} ${mat.tags.join(" ")} ${mat.location} ${mat.note}`,
        action: () => {
          onClose();
          onLocate({ tab: "materials", id: mat.id });
        },
      });
    }

    for (const blk of studyState.dailyBlocks) {
      items.push({
        id: `blk-${blk.id}`,
        group: "每日安排",
        title: `${blk.date} ${blk.startTime}–${blk.endTime} ${blk.title}`,
        subtitle: `${blk.subjectCategory} · ${blk.completed ? "已完成" : "待执行"}`,
        icon: CalendarDays,
        keywords: `${blk.title} ${blk.subjectCategory} ${blk.date} ${blk.note}`,
        action: () => {
          onClose();
          onOpenScheduleDate(blk.date);
        },
      });
    }

    return items;
  }, [
    universities,
    studyState,
    onSelectUniversity,
    onNavigateTab,
    onOpenTargetAcquire,
    onOpenBeginnerGuide,
    onOpenCopilot,
    onOpenSearchConfig,
    onOpenUpdateModal,
    onOpenAppearance,
    onLocate,
    examScores,
    onOpenLedger,
    onOpenScheduleDate,
    onOpenExamComposer,
    onOpenWeeklyReport,
    onOpenQuickCapture,
    onOpenAiConfig,
    onOpenBackupModal,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // 默认展示快捷操作 + 前 4 所院校
      const shortcuts = allItems.filter((i) => i.group === "快捷操作");
      const topUnivs = allItems.filter((i) => i.group === "目标院校").slice(0, 4);
      return [...shortcuts, ...topUnivs];
    }
    const localItems = filterCommandItems(allItems, q).slice(0, 18);

    const { schools, majors } = searchCommandPaletteDirectory(q);
    const openDirectory = (request: DirectorySearchRequest) => {
      onClose();
      onSearchDirectory(request);
    };
    const schoolItems = schools.map((school): CommandItem => ({
      id: `catalog-school-${school.schoolCode}`,
      group: "全国院校",
      title: `${school.name} · ${school.schoolCode}`,
      subtitle: `${school.province} · ${school.city}`,
      icon: Globe,
      keywords: "",
      action: () => openDirectory({ tab: "universities", query: school.name }),
    }));
    const majorItems = majors.map((major): CommandItem => ({
      id: `catalog-major-${major.code}`,
      group: "标准专业代码",
      title: `${major.code} ${major.name}`,
      subtitle: `${major.disciplineName} · ${major.groupName}`,
      icon: BookOpen,
      keywords: "",
      action: () => openDirectory({ tab: "majors", query: major.code }),
    }));
    const directoryItems = [...schoolItems, ...majorItems];
    return /^\d{5,6}$/.test(q.normalize("NFKC"))
      ? [...directoryItems, ...localItems]
      : [...localItems, ...directoryItems];
  }, [allItems, query, onClose, onSearchDirectory]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const selectedRow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRow.current?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      filtered[activeIndex]?.action();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/35 px-3 pt-[10vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-label="命令面板"
        className="command-panel w-full max-w-2xl overflow-hidden rounded-3xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 搜索框 */}
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
          <Search className="h-5 w-5 shrink-0 text-indigo-600" />
          <input
            ref={inputRef}
            onKeyDown={handleKeyDown}
            aria-label="搜索功能与学习记录"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索院校、专业代码、功能、成绩、错题或资料…"
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button type="button" aria-label="清空搜索" className="shrink-0 text-xs text-indigo-700"
              onClick={() => { setQuery(""); inputRef.current?.focus(); }}>清空</button>
          )}
          <button
            type="button"
            aria-label="关闭命令面板"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 结果列表 */}
        <div className="max-h-[min(60vh,calc(85vh-110px))] overflow-y-auto scroll-py-2 p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              未找到匹配「{query}」的院校、科目、资料或指令
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  ref={active ? selectedRow : undefined}
                  aria-current={active ? "true" : undefined}
                  type="button"
                  onMouseMove={() => setActiveIndex(idx)}
                  onClick={item.action}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active ? "bg-indigo-50" : "hover:bg-slate-50"
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      active
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {item.title}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {item.group}
                      </span>
                    </div>
                    <div className="truncate text-xs text-slate-500">{item.subtitle}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* 底部操作提示 */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-400">
          <span>↑ ↓ 选择 · Enter 确认直达 · Esc 关闭</span>
          <span className="hidden sm:inline">⌘K / Ctrl+K 随时呼出</span>
        </div>
      </div>
    </div>
  );
}

import {
  BookMarked,
  BookOpen,
  Bot,
  CalendarDays,
  ClipboardList,
  Compass,
  FolderKanban,
  HardDriveDownload,
  Moon,
  Search,
  Sparkles,
  Sun,
  Target,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useModalEscape } from "../hooks/useModalEscape";
import type { StudyState, ThemeMode } from "../types/study";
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
  onOpenTargetAcquire: () => void;
  onOpenAiConfig: () => void;
  onOpenBackupModal: () => void;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onClose: () => void;
}

export function CommandPaletteModal({
  universities,
  studyState,
  onSelectUniversity,
  onNavigateTab,
  onOpenTargetAcquire,
  onOpenAiConfig,
  onOpenBackupModal,
  onChangeThemeMode,
  onClose,
}: CommandPaletteModalProps) {
  useModalEscape(onClose);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allItems = useMemo<CommandItem[]>(() => {
    const nextTheme: ThemeMode = studyState.themeMode === "dark" ? "light" : "dark";
    const items: CommandItem[] = [
      {
        id: "act-profile",
        group: "快捷操作",
        title: "我的信息与多梯队智能择校推荐",
        subtitle: "填写本科资历、意向区域与调剂/联培态度，获取冲/稳/保院校专业组",
        icon: UserRound,
        keywords: "我的 信息 本科 画像 择校 推荐 调剂 联培 profile",
        action: () => {
          onClose();
          onNavigateTab("profile");
        },
      },
      {
        id: "act-bank",
        group: "快捷操作",
        title: "刷题题库 · 做题与从个人资料生成专属题库",
        subtitle: "内置 4 科示范题库，支持 PDF/图片/目录出题、JSON 导入及远程订阅",
        icon: ClipboardList,
        keywords: "题库 刷题 pdf 图片 目录 生成 导入 下载 bank",
        action: () => {
          onClose();
          onNavigateTab("bank");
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
        id: "act-theme",
        group: "快捷操作",
        title:
          nextTheme === "dark"
            ? "切换为深色模式 (Dark Mode)"
            : "切换为浅色模式 (Light Mode)",
        subtitle: "全局主题即刻切换并持久化到本地",
        icon: nextTheme === "dark" ? Moon : Sun,
        keywords: "深色 浅色 暗黑 dark light theme 主题",
        action: () => {
          onChangeThemeMode(nextTheme);
          onClose();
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
      {
        id: "act-backup",
        group: "快捷操作",
        title: "数据备份与恢复 (JSON)",
        subtitle: "导出工作台全量脱敏 JSON 或从文件恢复",
        icon: HardDriveDownload,
        keywords: "备份 导出 导入 json 恢复",
        action: () => {
          onClose();
          onOpenBackupModal();
        },
      },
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
          onNavigateTab("bank");
        },
      });
    }

    for (const s of studyState.subjects) {
      const topicsText = s.topics.map((t) => t.title).join(" ");
      items.push({
        id: `sub-${s.id}`,
        group: "考试科目",
        title: `${s.code} ${s.name}`,
        subtitle: `阶段：${s.stage} · 目标 ${s.targetScore}/${s.fullScore} · ${s.topics.length} 个知识点`,
        icon: BookOpen,
        keywords: `${s.code} ${s.name} ${s.category} ${topicsText}`,
        action: () => {
          onClose();
          onNavigateTab("subjects");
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
          onNavigateTab("mistakes");
        },
      });
    }

    for (const pp of studyState.pastPapers) {
      items.push({
        id: `pp-${pp.id}`,
        group: "历年真题",
        title: `${pp.year}年 ${pp.paperName}（${pp.round}）`,
        subtitle: `${pp.subjectCategory} · 得分 ${pp.score}/${pp.fullScore}`,
        icon: BookMarked,
        keywords: `${pp.year} ${pp.paperName} ${pp.subjectCategory} 真题`,
        action: () => {
          onClose();
          onNavigateTab("mistakes");
        },
      });
    }

    for (const mat of studyState.materials) {
      items.push({
        id: `mat-${mat.id}`,
        group: "学习资料",
        title: mat.title,
        subtitle: `${mat.subjectCategory} · ${mat.type} · ${mat.progress}%`,
        icon: FolderKanban,
        keywords: `${mat.title} ${mat.subjectCategory} ${mat.type} ${mat.tags.join(" ")} ${mat.location}`,
        action: () => {
          onClose();
          onNavigateTab("materials");
        },
      });
    }

    for (const blk of studyState.dailyBlocks.slice(0, 15)) {
      items.push({
        id: `blk-${blk.id}`,
        group: "每日安排",
        title: `${blk.date} ${blk.startTime}–${blk.endTime} ${blk.title}`,
        subtitle: `${blk.subjectCategory} · ${blk.completed ? "已完成" : "待执行"}`,
        icon: CalendarDays,
        keywords: `${blk.title} ${blk.subjectCategory} ${blk.date} ${blk.note}`,
        action: () => {
          onClose();
          onNavigateTab("schedule");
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
    onOpenAiConfig,
    onOpenBackupModal,
    onChangeThemeMode,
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
    const tokens = q.split(/\s+/).filter(Boolean);
    return allItems
      .filter((item) => {
        const hay = `${item.group} ${item.title} ${item.subtitle} ${item.keywords}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 18);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (filtered.length === 0) return;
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
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* 搜索框 */}
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
          <Search className="h-5 w-5 shrink-0 text-indigo-600" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索院校、专业代码、科目章节、错题、资料或快速指令..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 结果列表 */}
        <div className="max-h-[55vh] overflow-y-auto p-2">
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
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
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
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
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
          <span>⌘K / Ctrl+K 随时呼出</span>
        </div>
      </div>
    </div>
  );
}

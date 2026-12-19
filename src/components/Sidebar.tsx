import { universitySubTabForRoute } from "../utils/universityNavigation";
import {
  Award,
  BookMarked,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Compass,
  Database,
  FolderKanban,
  Globe,
  GraduationCap,
  LayoutDashboard,
  UserRound,
} from "lucide-react";

export type NavTab =
  | "dashboard"
  | "profile"
  | "overview"
  | "directory"
  | "subjects"
  | "materials"
  | "search"
  | "bank"
  | "mistakes"
  | "schedule"
  | "retest";

export interface ActiveGoalSummary {
  universityId: string;
  name: string;
  shortName: string;
  logoUrl?: string;
  badgeColor: string;
  majorLabel: string;
}

interface SidebarProps {
  collapsed: boolean;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  recommendationCount: number;
  universityCount: number;
  subjectCount: number;
  materialCount: number;
  questionBankCount: number;
  dueMistakeCount: number;
  pendingTaskCount: number;
  isTauri: boolean;
  appVersion?: string;
}

interface NavGroup {
  title: string;
  items: Array<{
    id: NavTab;
    label: string;
    icon: typeof Compass;
    badge?: number;
  }>;
}

export function Sidebar({
  collapsed,
  activeTab,
  onSelectTab,
  recommendationCount,
  universityCount,
  subjectCount,
  materialCount,
  questionBankCount,
  dueMistakeCount,
  pendingTaskCount,
  isTauri,
  appVersion,
}: SidebarProps) {
  const navGroups: NavGroup[] = [
    {
      title: "备考中心",
      items: [
        {
          id: "dashboard",
          label: "备考总览",
          icon: LayoutDashboard,
        },
        {
          id: "profile",
          label: "我的信息",
          icon: UserRound,
          badge: recommendationCount > 0 ? recommendationCount : undefined,
        },
        {
          id: "schedule",
          label: "复习日程",
          icon: CalendarDays,
          badge: pendingTaskCount > 0 ? pendingTaskCount : undefined,
        },
      ],
    },
    {
      title: "升学准备",
      items: [
        {
          id: "overview",
          label: "院校与择校",
          icon: Compass,
          badge: universityCount,
        },
        {
          id: "retest",
          label: "复试与调剂",
          icon: Award,
        },
      ],
    },
    {
      title: "复习与实战",
      items: [
        {
          id: "subjects",
          label: "考试科目",
          icon: BookOpen,
          badge: subjectCount,
        },
        {
          id: "materials",
          label: "学习资料",
          icon: FolderKanban,
          badge: materialCount,
        },
        {
          id: "search",
          label: "资料搜索",
          icon: Globe,
        },
        {
          id: "bank",
          label: "刷题题库",
          icon: ClipboardList,
          badge: questionBankCount,
        },
        {
          id: "mistakes",
          label: "错题与翻卡",
          icon: BookMarked,
          badge: dueMistakeCount > 0 ? dueMistakeCount : undefined,
        },
      ],
    },
  ];

  return (
    <aside
      className={`study-nav flex h-dvh shrink-0 flex-col max-md:fixed max-md:z-50 motion-safe:transition-[width] duration-200 ${
        collapsed ? "w-[68px]" : "w-56"
      }`}
    >
      {/* 品牌标识（与顶栏 h-14 等高对齐） */}
      <div
        className={`flex h-14 shrink-0 items-center ${
          collapsed ? "justify-center px-2" : "gap-2.5 px-4"
        }`}
      >
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-200"
          title="研路 GradPath"
        >
          <GraduationCap className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-lg font-bold tracking-tight text-slate-900">研路</span>
              <span className="text-sm font-semibold text-indigo-600">GradPath</span>
            </div>
          </div>
        )}
      </div>

      {/* 分组导航菜单（常规桌面屏一屏直达，无需滚动） */}
      <nav className="flex-1 space-y-3 overflow-y-auto px-2.5 py-3">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-0.5">
            {!collapsed ? (
              <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wider text-slate-500 uppercase">
                {group.title}
              </div>
            ) : (
              <div className="mx-2 my-1 h-px bg-slate-100 first:hidden" />
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id || (item.id === "overview" && universitySubTabForRoute(activeTab) === "catalog");
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onSelectTab(item.id)}
                  title={
                    collapsed
                      ? `${item.label}${item.badge !== undefined ? ` (${item.badge})` : ""}`
                      : undefined
                  }
                  className={`relative flex w-full items-center rounded-xl text-[13px] font-medium transition ${
                    collapsed ? "justify-center px-2 py-2.5" : "justify-between px-2.5 py-2"
                  } ${
                    active
                      ? "nav-active"
                      : "text-slate-600 hover:bg-indigo-50/70 hover:text-indigo-700"
                  }`}
                >
                  <span className={`flex items-center ${collapsed ? "" : "min-w-0 gap-2.5"}`}>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-white" : "text-slate-500"
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>

                  {!collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                        active ? "bg-white/20 text-white" : "bg-indigo-100/50 dark:bg-indigo-400/15 text-slate-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}

                  {collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                        active ? "bg-white" : "bg-indigo-400"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        ))}

      </nav>

      {!collapsed && <div className="nav-landscape" aria-hidden="true" />}
      <div className="p-2.5">
        <div
          title={isTauri ? "SQLite 本地库已连接" : "浏览器预览存储已连接"}
          className={`flex items-center rounded-xl text-[11px] text-slate-500 ${collapsed ? "mx-auto h-7 w-8 justify-center" : "justify-between px-2.5 py-1.5"}`}
        >
          <span className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-emerald-600" />
            {!collapsed && (isTauri ? "SQLite 本地库" : "浏览器预览存储")}
          </span>
          {!collapsed && <span>v{appVersion}</span>}
          {!collapsed && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
        </div>
      </div>
    </aside>
  );
}

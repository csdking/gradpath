import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Compass,
  FolderKanban,
  GraduationCap,
  HelpCircle,
  Layers,
  ListChecks,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useModalEscape } from "../hooks/useModalEscape";
import type { ExamMilestone, ExamTarget } from "../types/study";
import type { NavTab } from "./Sidebar";

export type GuideTabKey = "basics" | "timeline" | "roadmap";

interface BeginnerGuideModalProps {
  examTarget: ExamTarget;
  existingMilestones: ExamMilestone[];
  hasGoal: boolean;
  subjectCount: number;
  materialCount: number;
  bankCount: number;
  taskCount: number;
  initialTab?: GuideTabKey;
  onImportMilestones: (items: ExamMilestone[]) => number;
  onNavigateTab: (tab: NavTab) => void;
  onOpenTargetAcquire: () => void;
  onClose: () => void;
}

interface TimelineTemplate {
  key: string;
  monthOffsetYear: 0 | 1;
  monthDay: string;
  useExactExamDate?: boolean;
  title: string;
  phaseLabel: string;
  pitfall: string;
  note: string;
}

const TIMELINE_TEMPLATES: TimelineTemplate[] = [
  {
    key: "syllabus",
    monthOffsetYear: 0,
    monthDay: "09-01",
    title: "考研大纲与目标院校招生简章发布",
    phaseLabel: "9 月初",
    pitfall: "自命题院校可能更换专业课参考书或调整科目代码，务必去目标院校研招网核对最新专业目录。",
    note: "核对目标院校招生简章、专业目录、初试/复试科目及推免名额变化。",
  },
  {
    key: "pre-signup",
    monthOffsetYear: 0,
    monthDay: "09-24",
    title: "研招网预报名（应届生建议先占报考点）",
    phaseLabel: "9 月下旬",
    pitfall: "热门城市/高校报考点名额秒光，预报名信息有效且可直接转为正式报名。",
    note: "登录中国研究生招生信息网（yz.chsi.com.cn）核对学籍学历校验并抢占报考点。",
  },
  {
    key: "formal-signup",
    monthOffsetYear: 0,
    monthDay: "10-10",
    title: "研招网正式网上报名与缴费",
    phaseLabel: "10 月中旬",
    pitfall: "生成报名号后必须完成网上缴费才算成功；往届生需提前准备社保或户籍证明。",
    note: "确认最终报考院校与专业，完成网报缴费并截图保存报名号。",
  },
  {
    key: "online-confirm",
    monthOffsetYear: 0,
    monthDay: "11-01",
    title: "报考点网上确认（最容易漏的关键关口）",
    phaseLabel: "11 月初",
    pitfall: "只网报不确认等于报名作废！各省确认窗口仅 3-5 天，未通过审核需立即补传材料。",
    note: "按报考点公告上传证件照、身份证、学生证/学历证明并盯紧审核通过状态。",
  },
  {
    key: "admit-card",
    monthOffsetYear: 0,
    monthDay: "12-12",
    title: "下载打印《准考证》并订考场周边酒店",
    phaseLabel: "考前约 10 天",
    pitfall: "准考证正反面均不得涂改或写字（部分考场当草稿纸查处），建议多打印 2 份电子版备份。",
    note: "登录研招网下载 PDF 准考证，确认考场地址并提前踩点或订房。",
  },
  {
    key: "prelim-exam",
    monthOffsetYear: 0,
    monthDay: "12-19",
    useExactExamDate: true,
    title: "全国硕士研究生招生初试（两天四科）",
    phaseLabel: "12 月倒数第二周末",
    pitfall: "带齐身份证+准考证+规定文具；第一天考政治/英语，第二天考数学或专业课一/二，切忌考完一科对答案影响心态。",
    note: "按准考证时间赴考：Day1 上午政治 / 下午英语；Day2 上午数学或业务课一 / 下午业务课二。",
  },
  {
    key: "score-release",
    monthOffsetYear: 1,
    monthDay: "02-24",
    title: "初试成绩公布与复核窗口",
    phaseLabel: "次年 2 月下旬",
    pitfall: "查分后立刻对照目标院校往年院线与国家线：擦线考生需同时准备复试和调剂 B 计划。",
    note: "记录初试总分与单科分数，评估是否需要申请成绩复核并启动复试准备。",
  },
  {
    key: "retest-line",
    monthOffsetYear: 1,
    monthDay: "03-15",
    title: "国家线公布 & 34 所自划线复试启动",
    phaseLabel: "次年 3 月中旬",
    pitfall: "总分和单科（政治/英语/专业课）必须同时过线；复试占比通常 30%-50%，千万不能轻敌。",
    note: "备好中英文自我介绍、成绩单、简历、导师邮件联系及复试专业课笔试/面试。",
  },
  {
    key: "adjustment",
    monthOffsetYear: 1,
    monthDay: "04-08",
    title: "研招网全国调剂服务系统开放",
    phaseLabel: "次年 3 月底 - 4 月",
    pitfall: "调剂必须同时过报考学科门类的 A/B 区国家线；注意一次可填 3 个平行志愿且锁定时间（一般 24-36 小时）。",
    note: "若一志愿待定或未进复试，及时盯紧研招网调剂系统及 B 区/降档院校缺额公告。",
  },
];

const CORE_CONCEPTS: Array<{
  title: string;
  tag: string;
  summary: string;
  detail: string;
}> = [
  {
    title: "学硕 vs 专硕",
    tag: "选型核心",
    summary: "学术型硕士偏科研/读博，专业型硕士偏就业/实践，二者国家线和考题往往不同。",
    detail:
      "专业代码第 3 位为「5」或「6」通常是专硕（如 0854 电子信息），其余多为学硕（如 0812 计算机科学与技术）。学硕一般考英语一、数学一（理工科），学制多为 3 年；部分专硕考英语二、数学二，学制 2-3 年但学费通常略高。",
  },
  {
    title: "A区 vs B区 & 34所自划线",
    tag: "分数线规则",
    summary: "B 区国家线通常比 A 区低 10 分（单科低 3-5 分）；34 所顶尖高校可自行划定复试线。",
    detail:
      "A 区含北京、上海、江苏、浙江、广东、湖北等 21 省市；B 区含广西、云南、贵州、甘肃、宁夏、青海、西藏、新疆、内蒙古、海南 10 省区。34 所自主划线高校（如清北复交浙南等）复试线通常高于国家线且公布更早。",
  },
  {
    title: "英语一 vs 英语二",
    tag: "公共课",
    summary: "英语一词汇和长难句更难，英语二相对友好；部分顶尖专硕也会要求考英语一。",
    detail:
      "满分均为 100 分。传统学硕基本考英语一；大部分专硕考英语二（但如部分高校金融专硕、计算机专硕也考英语一）。过线要求：总分过线的同时，英语单科也必须过国家线（通常 35-55 分不等）。",
  },
  {
    title: "数一 / 数二 / 数三 vs 396",
    tag: "数学科目",
    summary: "覆盖范围与难度不同：数一最广（高数+线代+概率），数二不考概率，数三偏经管。",
    detail:
      "工科热门专业多考数一或数二（数二高数占比高达 ~80%，不考概率论与三重积分等）；经管类多考数三或 396 经济类联考（含数学基础+逻辑+写作）。部分文科、医学或特定专业不考数学，改考两门专业课。",
  },
  {
    title: "统考 vs 自命题",
    tag: "专业课",
    summary: "统考由教育部统一命题（如 408、311、306），自命题由报考院校自己出题。",
    detail:
      "统考科目（如计算机 408、教育学 311）考纲透明、真题公开且方便调剂；自命题由各校自主命题，参考书目、题型风格和压分情况差异很大，选校时务必查看目标院校官网招生简章和历年真题。",
  },
  {
    title: "初试过线 ≠ 拟录取",
    tag: "上岸公式",
    summary: "总成绩 = 初试折算分 + 复试折算分，初试考高分的同时复试也要稳住。",
    detail:
      "一般高校采用差额复试（如 1:1.2 ~ 1:1.5），复试占比通常在 30%~50%。另外要注意“单科线”一票否决：即使总分很高，只要政治或英语单科差 1 分没过线，也会失去一志愿复试资格。",
  },
];

export function BeginnerGuideModal({
  examTarget,
  existingMilestones,
  hasGoal,
  subjectCount,
  materialCount,
  bankCount,
  taskCount,
  initialTab = "basics",
  onImportMilestones,
  onNavigateTab,
  onOpenTargetAcquire,
  onClose,
}: BeginnerGuideModalProps) {
  useModalEscape(onClose);

  const [activeTab, setActiveTab] = useState<GuideTabKey>(initialTab);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const examYear = useMemo(() => {
    const parsed = Number.parseInt(examTarget.date.slice(0, 4), 10);
    return Number.isFinite(parsed) && parsed >= 2024 ? parsed : 2026;
  }, [examTarget.date]);

  const generatedMilestones = useMemo<ExamMilestone[]>(() => {
    return TIMELINE_TEMPLATES.map((tpl) => {
      const year = examYear + tpl.monthOffsetYear;
      const date = tpl.useExactExamDate ? examTarget.date : `${year}-${tpl.monthDay}`;
      return {
        id: `ms-official-${tpl.key}-${year}`,
        title: tpl.title,
        date,
        category: "官方节点",
        completed: false,
        note: `${tpl.note} 避坑提示：${tpl.pitfall}`,
      };
    });
  }, [examYear, examTarget.date]);

  const missingCount = useMemo(() => {
    const existingTitleSet = new Set(
      existingMilestones.map((m) => m.title.trim()),
    );
    return generatedMilestones.filter((m) => !existingTitleSet.has(m.title.trim()))
      .length;
  }, [existingMilestones, generatedMilestones]);

  const roadmapSteps = useMemo(
    () => [
      {
        step: 1,
        title: "评估个人背景，筛选冲 / 稳 / 保梯队院校",
        desc: "在「我的信息」填写本科层次、英语/数学水平、意向区域与跨考态度，系统即刻生成多梯队推荐；若已有心仪院校，也可直接点击「设定意向院校」。",
        done: hasGoal,
        doneLabel: "已设定主目标院校",
        ctaLabel: "去填写我的信息",
        onAction: () => {
          onClose();
          onNavigateTab("profile");
        },
        secondaryLabel: "直接选校",
        onSecondary: () => {
          onClose();
          onOpenTargetAcquire();
        },
      },
      {
        step: 2,
        title: "拆解考纲科目，确认全年报名与考试节点",
        desc: "选定主目标后同步生成你的初/复试科目与复试线目标；同时把本指南第 2 页的「全年 9 大官方节点」一键导入复习日程，防止错过报名确认。",
        done: subjectCount > 0 && missingCount === 0,
        doneLabel: `已建 ${subjectCount} 门科目 · 节点已同步`,
        ctaLabel: "查看考试科目",
        onAction: () => {
          onClose();
          onNavigateTab("subjects");
        },
        secondaryLabel: missingCount > 0 ? "去导入时间轴" : undefined,
        onSecondary: missingCount > 0 ? () => setActiveTab("timeline") : undefined,
      },
      {
        step: 3,
        title: "搜索真题大纲，搭建个人电子资料库",
        desc: "研路不内置盗版网课或版权题库。通过「资料搜索」查找官方大纲、开源笔记与历年真题，再上传 PDF 到「学习资料」管理复习进度。",
        done: materialCount > 0,
        doneLabel: `已收录 ${materialCount} 份学习资料`,
        ctaLabel: "去资料搜索",
        onAction: () => {
          onClose();
          onNavigateTab("search");
        },
        secondaryLabel: "管理资料库",
        onSecondary: () => {
          onClose();
          onNavigateTab("materials");
        },
      },
      {
        step: 4,
        title: "刷题练习、真题拼卷模考与翻卡背错题",
        desc: "上传 PDF 真题即可自动切片建库，支持限时模考、跨年真题拼卷/AI 仿写与导出 A4 笔试 PDF；错题自动进入艾宾浩斯翻卡复习。",
        done: bankCount > 0,
        doneLabel: `已建 ${bankCount} 套题库`,
        ctaLabel: "进入刷题题库",
        onAction: () => {
          onClose();
          onNavigateTab("bank");
        },
        secondaryLabel: "错题翻卡本",
        onSecondary: () => {
          onClose();
          onNavigateTab("mistakes");
        },
      },
      {
        step: 5,
        title: "按备考阶段自动周规划 + 番茄钟每日打卡",
        desc: "在「复习日程」一键按剩余天数生成基础/强化/真题/冲刺周任务，搭配左侧番茄钟与白噪音自习室稳步推进。",
        done: taskCount > 0,
        doneLabel: `已有 ${taskCount} 条日程任务`,
        ctaLabel: "进入复习日程",
        onAction: () => {
          onClose();
          onNavigateTab("schedule");
        },
      },
    ],
    [
      bankCount,
      hasGoal,
      materialCount,
      missingCount,
      onClose,
      onNavigateTab,
      onOpenTargetAcquire,
      subjectCount,
      taskCount,
    ],
  );

  const completedRoadmapCount = roadmapSteps.filter((s) => s.done).length;

  const handleImportClick = () => {
    const added = onImportMilestones(generatedMilestones);
    if (added > 0) {
      setImportFeedback(`已成功导入 ${added} 个官方关键节点到「复习日程 · 关键里程碑」！`);
    } else {
      setImportFeedback("所有官方关键节点均已在日程里程碑中，无需重复添加。");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* 头部 */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  考研新手村 · 零基础全路线指南
                </h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  当前目标：{examTarget.label}（{examTarget.date}）
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                5 分钟看懂考研规则、全年不能漏的 9 大时间关口，以及如何一步步用好本软件上岸
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭考研新手村"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 页签切换 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              {
                key: "basics" as const,
                label: "1. 考研 5 分钟扫盲",
                icon: HelpCircle,
              },
              {
                key: "timeline" as const,
                label: "2. 全年 9 大关键节点",
                icon: CalendarClock,
              },
              {
                key: "roadmap" as const,
                label: `3. 从零实操路线（${completedRoadmapCount}/5）`,
                icon: ListChecks,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-slate-500">
            按 <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd> 可随时关闭
          </span>
        </div>

        {/* 主体内容区 */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {activeTab === "basics" && (
            <div className="space-y-5">
              {/* 初试 500 分总分结构图解 */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-indigo-900">
                    <Layers className="h-4 w-4 text-indigo-600" />
                    先搞懂考研初试考什么？（绝大多数专业满分 500 分）
                  </div>
                  <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                    管理类联考等部分专业为 300 分制
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    {
                      name: "思想政治理论",
                      score: "100 分",
                      day: "Day1 上午 · 全国统考",
                      tip: "所有常见学术/专业硕士必考（管理类联考除外），9 月后重点背诵即可",
                    },
                    {
                      name: "外国语（英一 / 英二）",
                      score: "100 分",
                      day: "Day1 下午 · 全国统考",
                      tip: "学硕多考英一、专硕多考英二；单词与真题阅读占大头，必须提前启动",
                    },
                    {
                      name: "业务课一（数学 / 专业基础）",
                      score: "150 分",
                      day: "Day2 上午 · 统考或自命题",
                      tip: "理工经管多考数一/数二/数三或 396；不考数学的专业则为专业课一",
                    },
                    {
                      name: "业务课二（专业核心课）",
                      score: "150 分",
                      day: "Day2 下午 · 多为自命题",
                      tip: "报考院校自主出题或 408 等全国统考，拉分最明显，决定上限",
                    },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="rounded-xl border border-indigo-100 bg-white p-3"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900">{item.name}</span>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                          {item.score}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-indigo-600">
                        {item.day}
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                        {item.tip}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 6 大高频名词扫盲卡片 */}
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                  <BookOpen className="h-4 w-4 text-indigo-600" />
                  零基础必看：6 个最容易搞混的考研核心概念
                </h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {CORE_CONCEPTS.map((concept) => (
                    <div
                      key={concept.title}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900">{concept.title}</h4>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                          {concept.tag}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs font-medium text-indigo-700">
                        {concept.summary}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {concept.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 下一步行动条 */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <div className="text-xs text-emerald-900">
                  看完基础规则后，建议先看「全年 9 大关键节点」并导入日程，或直接开始第 1 步智能择校。
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("timeline")}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    查看全年时间轴
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab("profile");
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    去「我的信息」选方向
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "timeline" && (
            <div className="space-y-4">
              {/* 顶部导入操作栏 */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-indigo-900">
                    <CalendarCheck2 className="h-4 w-4 text-indigo-600" />
                    {examTarget.label} 全年关键节点时间轴（{examYear}–{examYear + 1}）
                  </div>
                  <p className="mt-1 text-xs text-indigo-800">
                    已根据你在左下角设置的初试日期（{examTarget.date}）自动推算各环节参考日期，一键同步到「复习日程 · 关键里程碑」防漏报。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleImportClick}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5" />
                  {missingCount > 0
                    ? `一键导入 ${missingCount} 个节点到日程`
                    : "已全部同步到日程（点击复检）"}
                </button>
              </div>

              {importFeedback && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {importFeedback}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab("schedule");
                    }}
                    className="font-semibold text-emerald-700 underline hover:text-emerald-900"
                  >
                    去复习日程查看
                  </button>
                </div>
              )}

              {/* 时间轴列表 */}
              <div className="space-y-2.5">
                {TIMELINE_TEMPLATES.map((tpl, idx) => {
                  const item = generatedMilestones[idx];
                  const alreadyExists = existingMilestones.some(
                    (m) => m.title.trim() === item.title.trim(),
                  );
                  return (
                    <div
                      key={tpl.key}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
                            {idx + 1}
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {item.title}
                              </span>
                              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                                {tpl.phaseLabel} · 参考 {item.date}
                              </span>
                            </div>
                          </div>
                        </div>
                        {alreadyExists ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            已在日程中
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                            待导入
                          </span>
                        )}
                      </div>
                      <p className="mt-2 pl-8.5 text-xs text-slate-600">{tpl.note}</p>
                      <div className="mt-2 ml-8.5 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>
                          <strong>避坑提示：</strong>
                          {tpl.pitfall}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "roadmap" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    你的 5 步从零上岸实操路线（已完成 {completedRoadmapCount} / 5 步）
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    按顺序走完下面 5 步，即可把“一无所知”变成清晰可执行的每日刷题与复盘闭环
                  </p>
                </div>
                <div className="h-2.5 w-36 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${(completedRoadmapCount / 5) * 100}%` }}
                  />
                </div>
              </div>

              <div className="space-y-3">
                {roadmapSteps.map((s) => (
                  <div
                    key={s.step}
                    className={`rounded-2xl border p-4 transition ${
                      s.done
                        ? "border-emerald-200 bg-emerald-50"
                        : "border-slate-200 bg-white shadow-xs"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            s.done
                              ? "bg-emerald-600 text-white"
                              : "bg-indigo-600 text-white"
                          }`}
                        >
                          {s.done ? <CheckCircle2 className="h-4 w-4" /> : s.step}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-slate-900">{s.title}</h4>
                            {s.done && (
                              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                {s.doneLabel}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {s.desc}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pl-10 sm:pl-0">
                        {s.secondaryLabel && s.onSecondary && (
                          <button
                            type="button"
                            onClick={s.onSecondary}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {s.secondaryLabel}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={s.onAction}
                          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          {s.ctaLabel}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                <span className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-indigo-600" />
                  <span>
                    还可通过左侧「院校基础资料」查看全国高校官网与 14 大学科门类代码，或点击「学习资料」上传讲义。
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateTab("directory");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <FolderKanban className="h-3.5 w-3.5 text-indigo-600" />
                    查院校与专业代码
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTargetAcquire();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Target className="h-3.5 w-3.5" />
                    直接设定院校
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

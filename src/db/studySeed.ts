import type {
  ActiveGoalLink,
  AiConfig,
  DailyTimeBlock,
  ExamMilestone,
  ExamTarget,
  FocusStats,
  MistakeItem,
  PastPaperRecord,
  RetestPrepState,
  ScheduleTask,
  SearchConfig,
  StudyMaterial,
  StudyState,
  SubjectItem,
  SyncConfig,
  UserProfile,
} from "../types/study";
import { createSeedQuestionBanks } from "./questionBankSeed";
import { SEED_UNIVERSITIES } from "./seed";

export function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysStr(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function createSeedSubjects(): SubjectItem[] {
  return [
    {
      id: "sub-politics",
      code: "101",
      name: "思想政治理论",
      category: "政治",
      fullScore: 100,
      targetScore: 72,
      stage: "冲刺",
      color: "#e11d48",
      topics: [
        { id: "top-pol-1", title: "马原唯物辩证法与认识论", status: "mastered", note: "分析题模板已整理" },
        { id: "top-pol-2", title: "毛中特与新思想核心专题", status: "mastered", note: "重点关注周年会议考点" },
        { id: "top-pol-3", title: "中国近现代史纲要时间轴", status: "in_progress", note: "易混会议需二次巩固" },
        { id: "top-pol-4", title: "思修法基与时政热点背诵", status: "in_progress", note: "配合肖四/腿姐冲刺背诵" },
      ],
      mockExams: [
        { id: "mock-pol-1", title: "肖八第1套（客观题折算）", score: 74, fullScore: 100, durationMin: 45, date: addDaysStr(-10), note: "多选错3道马原概念" },
        { id: "mock-pol-2", title: "肖八第2套（客观题折算）", score: 78, fullScore: 100, durationMin: 40, date: addDaysStr(-4), note: "时政与史纲稳步提升" },
      ],
    },
    {
      id: "sub-english",
      code: "204",
      name: "英语（二）",
      category: "英语",
      fullScore: 100,
      targetScore: 78,
      stage: "真题",
      color: "#0284c7",
      topics: [
        { id: "top-eng-1", title: "考研核心 5500 词汇二轮", status: "mastered", note: "高频熟词僻义重点复习" },
        { id: "top-eng-2", title: "阅读理解 A 节历年真题精翻", status: "mastered", note: "2015-2024 已刷完一轮" },
        { id: "top-eng-3", title: "新题型与完形填空专项技巧", status: "in_progress", note: "控制完形用时在15分钟内" },
        { id: "top-eng-4", title: "小作文与图表大作文模板打磨", status: "in_progress", note: "柱状图/折线图双语料整理" },
      ],
      mockExams: [
        { id: "mock-eng-1", title: "2022年英语（二）真题模考", score: 76, fullScore: 100, durationMin: 165, date: addDaysStr(-14), note: "阅读错2个，翻译扣分偏多" },
        { id: "mock-eng-2", title: "2023年英语（二）真题模考", score: 79, fullScore: 100, durationMin: 160, date: addDaysStr(-7), note: "节奏稳定，提前20分钟交卷" },
        { id: "mock-eng-3", title: "2024年英语（二）真题模考", score: 81, fullScore: 100, durationMin: 158, date: addDaysStr(-2), note: "新题型满分，作文尚可精简" },
      ],
    },
    {
      id: "sub-math",
      code: "302",
      name: "数学（二）",
      category: "数学",
      fullScore: 150,
      targetScore: 125,
      stage: "真题",
      color: "#4f46e5",
      topics: [
        { id: "top-math-1", title: "高数极限、导数与微分中值定理", status: "mastered", note: "中值定理构造辅助函数专题" },
        { id: "top-math-2", title: "一元与多元函数积分学（二重积分）", status: "mastered", note: "极坐标与对称性化简熟练" },
        { id: "top-math-3", title: "常微分方程与反常积分判敛", status: "in_progress", note: "物理应用题计算容易粗心" },
        { id: "top-math-4", title: "线代矩阵、方程组与二次型正交变换", status: "mastered", note: "大题步骤规范性训练完成" },
        { id: "top-math-5", title: "选填 80 分防粗心与特殊值速算", status: "todo", note: "每日限时45分钟一套选填" },
      ],
      mockExams: [
        { id: "mock-math-1", title: "2022年数学（二）全真模拟", score: 118, fullScore: 150, durationMin: 175, date: addDaysStr(-12), note: "线代证明题丢6分，计算失误1道填空" },
        { id: "mock-math-2", title: "2023年数学（二）全真模拟", score: 126, fullScore: 150, durationMin: 170, date: addDaysStr(-6), note: "选填75分，大题全拿步骤分" },
        { id: "mock-math-3", title: "2024年数学（二）全真模拟", score: 122, fullScore: 150, durationMin: 178, date: addDaysStr(-1), note: "难度较高，压轴中值定理仅拿一半" },
      ],
    },
    {
      id: "sub-major",
      code: "408",
      name: "计算机学科专业基础",
      category: "专业课",
      fullScore: 150,
      targetScore: 115,
      stage: "真题",
      color: "#059669",
      topics: [
        { id: "top-408-1", title: "数据结构（树、图、查找与排序算法）", status: "mastered", note: "算法代码题双指针/DFS模板" },
        { id: "top-408-2", title: "计算机组成原理（Cache、流水线、指令）", status: "in_progress", note: "页式存储与TLB关联计算再刷" },
        { id: "top-408-3", title: "操作系统（PV同步、页面置换、文件系统）", status: "mastered", note: "PV大题已总结常见经典模型" },
        { id: "top-408-4", title: "计算机网络（TCP拥塞控制、子网划分）", status: "in_progress", note: "ARP/DHCP/HTTP报文流程易忘" },
      ],
      mockExams: [
        { id: "mock-408-1", title: "2022年 408 统考真题", score: 109, fullScore: 150, durationMin: 170, date: addDaysStr(-11), note: "计组综合题时间偏紧" },
        { id: "mock-408-2", title: "2023年 408 统考真题", score: 116, fullScore: 150, durationMin: 165, date: addDaysStr(-5), note: "数据结构算法题拿13/15" },
      ],
    },
  ];
}

export function createSeedMaterials(): StudyMaterial[] {
  const today = getTodayStr();
  return [
    {
      id: "mat-1",
      title: "408 王道四件套单科书（数据结构/计组/OS/计网）",
      subjectCategory: "专业课",
      type: "教材讲义",
      status: "学习中",
      progress: 82,
      location: "~/Documents/考研资料/408专业课/王道单科书笔记.pdf",
      starred: true,
      tags: ["408", "核心教材", "二刷"],
      note: "重点重刷计组第3章存储系统与OS第2章进程同步错题。",
      updatedAt: today,
    },
    {
      id: "mat-2",
      title: "2009–2025 考研数学（二）历年真题全解析",
      subjectCategory: "数学",
      type: "历年真题",
      status: "学习中",
      progress: 75,
      location: "~/Documents/考研资料/数学二/2009-2025真题解析.pdf",
      starred: true,
      tags: ["数二", "真题", "限时模考"],
      note: "按年份整卷计时做，错题摘录至数二错题本。",
      updatedAt: today,
    },
    {
      id: "mat-3",
      title: "2027 肖秀荣八套卷 / 四套卷冲刺讲义",
      subjectCategory: "政治",
      type: "教材讲义",
      status: "学习中",
      progress: 60,
      location: "~/Documents/考研资料/政治/肖八重点梳理.md",
      starred: true,
      tags: ["肖八", "冲刺背诵"],
      note: "选择题保证二刷吃透每道干扰项解析。",
      updatedAt: today,
    },
    {
      id: "mat-4",
      title: "英语（二）2010–2025 真题逐句精翻与长难句笔记",
      subjectCategory: "英语",
      type: "错题笔记",
      status: "已完成",
      progress: 100,
      location: "~/Documents/考研资料/英语二/阅读真题精翻.pdf",
      starred: false,
      tags: ["阅读理解", "精翻"],
      note: "所有生词和熟词僻义已导入背词卡片。",
      updatedAt: addDaysStr(-2),
    },
    {
      id: "mat-5",
      title: "中国研究生招生信息网（研招网）官方公告入口",
      subjectCategory: "通用",
      type: "在线资源",
      status: "学习中",
      progress: 50,
      location: "https://yz.chsi.com.cn/",
      starred: false,
      tags: ["报名", "官方政策", "调剂"],
      note: "关注报名公告、准考证下载与调剂系统开放通知。",
      updatedAt: addDaysStr(-5),
    },
    {
      id: "mat-6",
      title: "408 操作系统 PV 信号量经典题型视频精讲",
      subjectCategory: "专业课",
      type: "网课视频",
      status: "已完成",
      progress: 100,
      location: "~/Videos/考研网课/OS-PV专题精讲.mp4",
      starred: false,
      tags: ["操作系统", "PV大题"],
      note: "生产者消费者、读者写者、哲学家变种均已整理。",
      updatedAt: addDaysStr(-8),
    },
    {
      id: "mat-7",
      title: "2027 全国硕士研究生招生考试大纲对照表",
      subjectCategory: "通用",
      type: "考试大纲",
      status: "未开始",
      progress: 0,
      location: "~/Documents/考研资料/2027考研大纲变化对比.pdf",
      starred: false,
      tags: ["考纲", "新增考点"],
      note: "重点核对政治时政与408是否微调考点。",
      updatedAt: addDaysStr(-12),
    },
  ];
}

export function createSeedTasks(): ScheduleTask[] {
  const today = getTodayStr();
  return [
    {
      id: "task-1",
      title: "限时完成 1 套数学（二）选填专练 + 错题订正",
      subjectCategory: "数学",
      date: today,
      estimatedMinutes: 60,
      priority: "high",
      completed: true,
      note: "控制用时 45 分钟，复盘二重积分交换积分次序",
    },
    {
      id: "task-2",
      title: "刷完 408 计组 Cache 与虚拟存储综合大题（5道）",
      subjectCategory: "专业课",
      date: today,
      estimatedMinutes: 90,
      priority: "high",
      completed: false,
      note: "注意组相联映射主存地址拆分位数计算",
    },
    {
      id: "task-3",
      title: "复盘肖八第2套多选题错题并背诵马原核心原理",
      subjectCategory: "政治",
      date: today,
      estimatedMinutes: 45,
      priority: "medium",
      completed: false,
      note: "重点记忆对立统一规律与实践标准",
    },
    {
      id: "task-4",
      title: "背诵英语（二）大作文模板句型 + 1 篇真题翻译",
      subjectCategory: "英语",
      date: today,
      estimatedMinutes: 40,
      priority: "medium",
      completed: false,
      note: "保证书写工整与无拼写错误",
    },
    {
      id: "task-5",
      title: "复习 408 数据结构快排与堆排序手写代码",
      subjectCategory: "专业课",
      date: addDaysStr(1),
      estimatedMinutes: 50,
      priority: "medium",
      completed: false,
      note: "默写代码并分析时间/空间复杂度",
    },
    {
      id: "task-6",
      title: "整理本周数学（二）错题本至 Anki / 笔记本",
      subjectCategory: "数学",
      date: addDaysStr(-1),
      estimatedMinutes: 35,
      priority: "low",
      completed: true,
      note: "已完成上周全部错题归档",
    },
  ];
}

export function createSeedMilestones(): ExamMilestone[] {
  return [
    {
      id: "ms-1",
      title: "考研大纲发布 & 一轮基础收尾",
      date: "2026-09-10",
      category: "官方节点",
      completed: true,
      note: "核对目标院校专业课考纲与科目代码是否变更",
    },
    {
      id: "ms-2",
      title: "全国研究生招生网上预报名",
      date: "2026-09-24",
      category: "官方节点",
      completed: true,
      note: "确认学籍学历校验通过，核对报考点要求",
    },
    {
      id: "ms-3",
      title: "正式网上报名截止",
      date: "2026-10-28",
      category: "官方节点",
      completed: true,
      note: "完成缴费并保存报名号与最终确认信息表",
    },
    {
      id: "ms-4",
      title: "网上确认（核对照片与材料）",
      date: "2026-11-05",
      category: "官方节点",
      completed: true,
      note: "关注报考点公告，及时补充材料直到审核通过",
    },
    {
      id: "ms-5",
      title: "下载并打印《准考证》（多打印2份备用）",
      date: "2026-12-10",
      category: "官方节点",
      completed: false,
      note: "提前查看考点位置并预订考场附近住宿",
    },
    {
      id: "ms-6",
      title: "2027 全国硕士研究生招生考试初试",
      date: "2026-12-19",
      category: "官方节点",
      completed: false,
      note: "12月19日政治/外语，12月20日数学/专业课",
    },
    {
      id: "ms-7",
      title: "初试成绩公布 & 复试/机试冲刺准备",
      date: "2027-02-24",
      category: "复习里程碑",
      completed: false,
      note: "提前打磨简历、项目介绍与复试机试/专业面试",
    },
  ];
}

export function createSeedFocusStats(): FocusStats {
  return {
    todayDate: getTodayStr(),
    todayMinutes: 75,
    totalSessions: 18,
    totalMinutes: 450,
  };
}

export function createSeedExamTarget(): ExamTarget {
  return {
    label: "2027 考研",
    date: "2026-12-19",
  };
}

export function computeGoalSignature(
  universityId: string,
  major: {
    id: string;
    examPolitics: string;
    examEnglish: string;
    examMath: string;
    examMajor: string;
    retestSubjects: string;
    stats: Array<{ year: number; retestScore: number | null }>;
  },
): string {
  const latest =
    major.stats.length > 0
      ? [...major.stats].sort((a, b) => b.year - a.year)[0]
      : null;
  return [
    universityId,
    major.id,
    major.examPolitics,
    major.examEnglish,
    major.examMath,
    major.examMajor,
    major.retestSubjects,
    latest?.retestScore ?? "",
  ].join("::");
}

export function createSeedDailyBlocks(): DailyTimeBlock[] {
  const today = getTodayStr();
  return [
    {
      id: "blk-1",
      date: today,
      startTime: "08:00",
      endTime: "09:00",
      title: "考研核心词汇默写 + 英语（二）长难句精翻",
      subjectCategory: "英语",
      completed: true,
      source: "template",
      note: "晨间黄金记忆时段，完成 2 篇阅读生词复盘",
    },
    {
      id: "blk-2",
      date: today,
      startTime: "09:10",
      endTime: "11:40",
      title: "数学（二）选填专练 1 套 + 错题推导订正",
      subjectCategory: "数学",
      completed: true,
      source: "template",
      note: "严格计时 45 分钟做题，剩余时间逐题复盘",
    },
    {
      id: "blk-3",
      date: today,
      startTime: "14:00",
      endTime: "16:30",
      title: "408 计组 Cache 映射与虚拟存储大题专项",
      subjectCategory: "专业课",
      completed: false,
      source: "template",
      note: "重点突破组相联地址划分与缺页中断计算",
    },
    {
      id: "blk-4",
      date: today,
      startTime: "16:45",
      endTime: "18:00",
      title: "英语（二）图表作文模板默写 + 新题型练习",
      subjectCategory: "英语",
      completed: false,
      source: "template",
      note: "控制新题型在 15 分钟内完成",
    },
    {
      id: "blk-5",
      date: today,
      startTime: "19:30",
      endTime: "20:45",
      title: "政治肖八选择题复盘 + 马原分析题背诵",
      subjectCategory: "政治",
      completed: false,
      source: "template",
      note: "整理错题对应知识点到政治手册",
    },
    {
      id: "blk-6",
      date: today,
      startTime: "21:00",
      endTime: "22:00",
      title: "当日错题回顾 + 明日时间块微调",
      subjectCategory: "通用",
      completed: false,
      source: "template",
      note: "梳理明日薄弱章节优先级",
    },
  ];
}

export function createSeedFocusHistory(): Record<string, number> {
  const history: Record<string, number> = {};
  const pattern = [0, 50, 75, 100, 125, 60, 90, 150, 75, 0, 100, 125, 80, 110];
  for (let i = 59; i >= 1; i--) {
    const val = pattern[(59 - i) % pattern.length];
    if (val > 0) {
      history[addDaysStr(-i)] = val;
    }
  }
  history[getTodayStr()] = 75;
  return history;
}

export function createSeedAiConfig(): AiConfig {
  return {
    enabled: false,
    providerLabel: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    apiKey: "",
  };
}

export function createSeedActiveGoal(): ActiveGoalLink | null {
  const firstUniv = SEED_UNIVERSITIES[0];
  const firstMajor = firstUniv?.majors[0];
  if (!firstUniv || !firstMajor) return null;
  return {
    universityId: firstUniv.id,
    majorId: firstMajor.id,
    safetyMargin: 15,
    autoSyncEnabled: true,
    lastSyncedAt: getTodayStr(),
    syncedSignature: computeGoalSignature(firstUniv.id, firstMajor),
  };
}

export const EBBINGHAUS_INTERVALS = [1, 2, 4, 7, 15, 30] as const;

export function calcNextReviewDate(stage: number, fromDateStr = getTodayStr()): string {
  const idx = Math.max(0, Math.min(EBBINGHAUS_INTERVALS.length - 1, stage));
  const days = EBBINGHAUS_INTERVALS[idx];
  const base = new Date(`${fromDateStr}T00:00:00`);
  if (Number.isNaN(base.getTime())) return addDaysStr(days);
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, "0");
  const d = String(base.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createSeedMistakes(): MistakeItem[] {
  const today = getTodayStr();
  return [
    {
      id: "mis-1",
      subjectCategory: "数学",
      chapter: "中值定理与微分应用",
      source: "2023年数学（二）第18题",
      question:
        "设 f(x) 在 [0,1] 上连续，在 (0,1) 内可导，证明存在 ξ ∈ (0,1) 使得 f'(ξ) + 2ξ f(ξ) = ...",
      analysis:
        "构造函数 g(x) = e^{x^2} · f(x)，求导得 g'(x) = e^{x^2}(f'(x) + 2xf(x))，再验证两端点函数值或利用罗尔定理即可。",
      note: "一阶线性微分形式 y' + p(x)y 的积分因子构造套路易忘，需直接背下 e^{∫p(x)dx}。",
      reasonTags: ["思路盲区", "记忆遗漏"],
      mastery: "reviewing",
      reviewStage: 1,
      reviewCount: 2,
      nextReviewDate: today,
      createdAt: addDaysStr(-5),
      updatedAt: addDaysStr(-2),
    },
    {
      id: "mis-2",
      subjectCategory: "专业课",
      chapter: "计算机组成原理 · 存储系统",
      source: "408 2022年真题综合题",
      question:
        "按字节编址的 32 位机器中，4路组相联 Cache 共 64 行、主存块大小 64B，求主存地址 Tag / Index / Offset 各占多少位及总容量。",
      analysis:
        "块大小 64B = 2^6 -> Offset = 6 位；4 路组相联 64 行共 64/4 = 16 组 = 2^4 -> Index = 4 位；Tag = 32 - 6 - 4 = 22 位；每行需含有效位 1 + 脏位 1 + LRU 2 位。",
      note: "做题时忘了扣除脏位（写回法）与替换算法位，且易把“总行数”直接当成“组数”。",
      reasonTags: ["审题偏差", "概念不清"],
      mastery: "unmastered",
      reviewStage: 0,
      reviewCount: 0,
      nextReviewDate: addDaysStr(-1),
      createdAt: addDaysStr(-2),
      updatedAt: addDaysStr(-2),
    },
    {
      id: "mis-3",
      subjectCategory: "英语",
      chapter: "阅读理解 · 态度与推理题",
      source: "2023年英语（二）Text 3 Q33",
      question:
        "作者在第三段引用经济学家观点的真正目的（干扰项含过度肯定 vs 局部保留态度）。",
      analysis:
        "题干问引用作用，需看该例证紧邻的前后句主旨句；原文含转折词 yet 后才是作者真实立场，干扰项放大了原文修饰语。",
      note: "做题太快没看清段落首尾转折词。",
      reasonTags: ["审题偏差"],
      mastery: "reviewing",
      reviewStage: 2,
      reviewCount: 3,
      nextReviewDate: addDaysStr(2),
      createdAt: addDaysStr(-9),
      updatedAt: addDaysStr(-2),
    },
    {
      id: "mis-4",
      subjectCategory: "政治",
      chapter: "马原 · 唯物辩证法与实践论",
      source: "肖八第2套多选第19题",
      question: "关于真理的绝对性与相对性辩证关系，漏选“任何真理都包含谬误的成分”辨析。",
      analysis:
        "真理和谬误有原则界限，不能说真理本身包含谬误（只能说真理在一定条件下可以向谬误转化）。",
      note: "高频概念陷阱，绝对不能混淆“相对性”和“含谬误”。",
      reasonTags: ["概念不清"],
      mastery: "mastered",
      reviewStage: 4,
      reviewCount: 5,
      nextReviewDate: addDaysStr(12),
      createdAt: addDaysStr(-18),
      updatedAt: addDaysStr(-3),
    },
    {
      id: "mis-5",
      subjectCategory: "数学",
      chapter: "二重积分交换积分次序",
      source: "2024年数学（二）填空题",
      question: "极坐标系下将 r·cosθ 的边界积分转化为直角坐标时上下限写反。",
      analysis: "先画出积分区域草图（圆心在 (1,0) 半径为 1 的圆与直线 y=x 交界），分段确定 θ 范围。",
      note: "不画草图直接心算必错！",
      reasonTags: ["计算失误"],
      mastery: "reviewing",
      reviewStage: 1,
      reviewCount: 1,
      nextReviewDate: addDaysStr(1),
      createdAt: addDaysStr(-4),
      updatedAt: addDaysStr(-3),
    },
  ];
}

export function createSeedPastPapers(): PastPaperRecord[] {
  return [
    {
      id: "pp-1",
      subjectCategory: "数学",
      paperName: "全国统考 数学（二）真题",
      year: 2020,
      round: "一刷",
      score: 112,
      fullScore: 150,
      durationMin: 175,
      date: addDaysStr(-28),
      mistakeCount: 7,
      note: "选填丢分较多，线代基础较稳",
    },
    {
      id: "pp-2",
      subjectCategory: "数学",
      paperName: "全国统考 数学（二）真题",
      year: 2021,
      round: "一刷",
      score: 121,
      fullScore: 150,
      durationMin: 170,
      date: addDaysStr(-21),
      mistakeCount: 5,
      note: "高数物理应用题漏掉单位换算思路",
    },
    {
      id: "pp-3",
      subjectCategory: "数学",
      paperName: "全国统考 数学（二）真题",
      year: 2022,
      round: "二刷",
      score: 128,
      fullScore: 150,
      durationMin: 165,
      date: addDaysStr(-14),
      mistakeCount: 4,
      note: "二刷计算准确率明显提升",
    },
    {
      id: "pp-4",
      subjectCategory: "数学",
      paperName: "全国统考 数学（二）真题",
      year: 2023,
      round: "一刷",
      score: 125,
      fullScore: 150,
      durationMin: 172,
      date: addDaysStr(-8),
      mistakeCount: 5,
      note: "中值定理第18题构造卡壳，已入错题本",
    },
    {
      id: "pp-5",
      subjectCategory: "数学",
      paperName: "全国统考 数学（二）真题",
      year: 2024,
      round: "一刷",
      score: 122,
      fullScore: 150,
      durationMin: 178,
      date: addDaysStr(-3),
      mistakeCount: 6,
      note: "偶数年计算量较大，须守住选填 70+",
    },
    {
      id: "pp-6",
      subjectCategory: "专业课",
      paperName: "全国统考 408 计算机专业基础",
      year: 2022,
      round: "一刷",
      score: 109,
      fullScore: 150,
      durationMin: 170,
      date: addDaysStr(-12),
      mistakeCount: 9,
      note: "计组 Cache 综合题超时，已专题复盘",
    },
    {
      id: "pp-7",
      subjectCategory: "专业课",
      paperName: "全国统考 408 计算机专业基础",
      year: 2023,
      round: "一刷",
      score: 116,
      fullScore: 150,
      durationMin: 165,
      date: addDaysStr(-6),
      mistakeCount: 7,
      note: "算法大题思路清晰拿下 13/15",
    },
    {
      id: "pp-8",
      subjectCategory: "英语",
      paperName: "全国统考 英语（二）真题",
      year: 2023,
      round: "一刷",
      score: 80,
      fullScore: 100,
      durationMin: 160,
      date: addDaysStr(-9),
      mistakeCount: 4,
      note: "阅读错 2 题，作文留够 50 分钟",
    },
  ];
}

export function createDefaultUserProfile(): UserProfile {
  return {
    undergradSchool: "",
    undergradTier: "public_first",
    undergradMajor: "",
    gpaText: "",
    gpaRank: "top30",
    englishLevel: "cet4_pass",
    highlights: [],
    crossMajorMode: "same",
    targetMajorQuery: "",
    degreePreference: "either",
    studyModePreference: "full_time",
    mathPreference: "balanced_math2_self",
    preferredRegions: [],
    regionZonePreference: "a_first_b_safety",
    tuitionBudget: "medium",
    requireDormitory: false,
    acceptTransfer: "if_needed",
    acceptJointProgram: "yes",
    careerGoal: "employment",
    candidateStatus: "fresh_first",
    dailyHours: "5to8",
    prepStage: "强化",
    selfRatings: {
      politics: 3,
      english: 3,
      math: 3,
      major: 3,
    },
    riskPreference: "balanced",
    extraNotes: "",
    completedSteps: 0,
    updatedAt: "",
  };
}

export function createDefaultSearchConfig(): SearchConfig {
  return {
    provider: "github",
    providerLabel: "GitHub 开源考研库（免 Key）",
    endpoint: "https://api.github.com/search/repositories",
    apiKey: "",
    extraParam: "",
    maxResults: 12,
    onlyTrustedDefault: false,
    preferPdfDefault: false,
  };
}

function inferDefaultDeviceName(): string {
  if (typeof navigator === "undefined") return "研路桌面端";
  const ua = `${navigator.platform || ""} ${navigator.userAgent || ""}`;
  if (/Mac/i.test(ua)) return "Mac 研路端";
  if (/Win/i.test(ua)) return "Windows 研路端";
  if (/Linux/i.test(ua)) return "Linux 研路端";
  return "研路桌面端";
}

export function createDefaultSyncConfig(): SyncConfig {
  return {
    mode: "off",
    provider: "jianguoyun",
    webdavUrl: "https://dav.jianguoyun.com/dav/",
    webdavDir: "/GradPath",
    webdavUsername: "",
    webdavPassword: "",
    folderPath: "",
    deviceName: inferDefaultDeviceName(),
    autoPushOnChange: false,
    checkOnStartup: true,
    lastSyncedAt: "",
    lastSyncedRev: "",
    lastSyncedDirection: "",
  };
}

/** 通用全国考研官方时间节点（初始全部未勾选，由用户自主追踪） */
export function createEmptyMilestones(): ExamMilestone[] {
  return createSeedMilestones().map((m) => ({
    ...m,
    completed: false,
  }));
}

/** 全新安装首次启动的干净空白个人状态（无任何预设目标、假刷题记录或硬编码个人画像） */
export function createDefaultRetestPrepState(): RetestPrepState {
  return {
    disciplineKey: "",
    politicsScore: null,
    englishScore: null,
    pro1Score: null,
    pro2Score: null,
    mentorEmailDraft: "",
    selfIntroEnDraft: "",
    checklist: [
      {
        id: "rc-id-card",
        title: "身份证、准考证电子版与纸质备份",
        category: "资格证件",
        done: false,
        tip: "复试资格审查与报道必带，建议云盘+本地同时保存准考证 PDF。",
      },
      {
        id: "rc-transcript",
        title: "本科成绩单（加盖教务处红章）",
        category: "资格证件",
        done: false,
        tip: "往届生可联系本科学校档案馆或毕业院系开具；有挂科记录需准备诚恳复盘说明。",
      },
      {
        id: "rc-cet",
        title: "四六级成绩单 / 获奖证书 / 论文专利整理成 PDF",
        category: "资格证件",
        done: false,
        tip: "合并为 1 份不超过 10MB 的 PDF 个人能力附件，联系导师时随简历一并发送。",
      },
      {
        id: "rc-resume",
        title: "制作 1 页纸科研与项目经历简历",
        category: "联系导师",
        done: false,
        tip: "突出本科毕设、大创、竞赛、代码/实验技能与报考方向契合点，忌堆砌无关学生会头衔。",
      },
      {
        id: "rc-mentor-email",
        title: "检索目标院系官网导师研究方向并发送自荐邮件",
        category: "联系导师",
        done: false,
        tip: "出分后即可联系；严禁群发或写错老师姓名与研究方向。",
      },
      {
        id: "rc-en-intro",
        title: "背熟 1.5–2 分钟英文自我介绍与常规英文问答",
        category: "面试与专业课",
        done: false,
        tip: "重点准备家乡/本科院校、毕设内容、为何报考本校、读研规划 4 段式表达。",
      },
      {
        id: "rc-pro-retest",
        title: "完成目标专业复试笔试/机试与核心专业课梳理",
        category: "面试与专业课",
        done: false,
        tip: "对照目标院校复试科目大纲复习；工科重点练手写代码/实验设计，文科关注近年学术热点。",
      },
      {
        id: "rc-adj-plan",
        title: "准备 3-5 所 B 计划调剂备选院校与缺额关注清单",
        category: "调剂预案",
        done: false,
        tip: "擦线考生务必出分即建好调剂池，提前电话/邮件确认往年是否接收调剂及专业课要求。",
      },
    ],
  };
}

export function createEmptyStudyState(): StudyState {
  return {
    subjects: [],
    materials: [],
    tasks: [],
    milestones: createEmptyMilestones(),
    focusStats: {
      todayDate: getTodayStr(),
      todayMinutes: 0,
      totalSessions: 0,
      totalMinutes: 0,
    },
    examTarget: createSeedExamTarget(),
    dailyBlocks: [],
    focusHistory: {},
    aiConfig: createSeedAiConfig(),
    activeGoal: null,
    mistakes: [],
    pastPapers: [],
    themeMode: "light",
    userProfile: createDefaultUserProfile(),
    recommendations: [],
    recommendationsUpdatedAt: "",
    questionBanks: createSeedQuestionBanks(),
    questionAttempts: {},
    remoteBankSources: [],
    searchConfig: createDefaultSearchConfig(),
    searchHistory: [],
    syncConfig: createDefaultSyncConfig(),
    retestPrep: createDefaultRetestPrepState(),
  };
}

/** 仅供“加载示范数据体验”使用的完整 408 样例状态 */
export function createSeedStudyState(): StudyState {
  return {
    subjects: createSeedSubjects(),
    materials: createSeedMaterials(),
    tasks: createSeedTasks(),
    milestones: createSeedMilestones(),
    focusStats: createSeedFocusStats(),
    examTarget: createSeedExamTarget(),
    dailyBlocks: createSeedDailyBlocks(),
    focusHistory: createSeedFocusHistory(),
    aiConfig: createSeedAiConfig(),
    activeGoal: createSeedActiveGoal(),
    mistakes: createSeedMistakes(),
    pastPapers: createSeedPastPapers(),
    themeMode: "light",
    userProfile: {
      ...createDefaultUserProfile(),
      undergradSchool: "示例院校 · 计算机相关本科",
      undergradMajor: "软件工程",
      targetMajorQuery: "085404 计算机技术",
      preferredRegions: ["yangtze", "pearl_river"],
      completedSteps: 4,
      updatedAt: new Date().toISOString(),
    },
    recommendations: [],
    recommendationsUpdatedAt: "",
    questionBanks: createSeedQuestionBanks(),
    questionAttempts: {},
    remoteBankSources: [],
    searchConfig: createDefaultSearchConfig(),
    searchHistory: [],
    syncConfig: createDefaultSyncConfig(),
    retestPrep: createDefaultRetestPrepState(),
  };
}

export interface OfficialPortal {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  badge: string;
}

export const OFFICIAL_PORTALS: readonly OfficialPortal[] = [
  {
    id: "chsi-home",
    title: "中国研究生招生信息网（研招网）",
    subtitle: "报名入口、国家线、招考政策与权威资讯发布平台",
    url: "https://yz.chsi.com.cn/",
    badge: "官方总站",
  },
  {
    id: "chsi-zsml",
    title: "研招网 · 硕士专业目录查询",
    subtitle: "按省市、院校、学科门类核验当年最新招生专业及初试科目",
    url: "https://yz.chsi.com.cn/zsml/",
    badge: "科目核验",
  },
  {
    id: "chsi-zyk",
    title: "研招网 · 全国硕士专业库",
    subtitle: "官方学科专业代码、培养院校列表与专业介绍总览",
    url: "https://yz.chsi.com.cn/zyk/",
    badge: "专业代码库",
  },
  {
    id: "chsi-verification",
    title: "学信网 · 学籍学历查询与验证",
    subtitle: "核验学籍、学历与学位信息，申请在线验证报告",
    url: "https://www.chsi.com.cn/",
    badge: "学籍学历",
  },
  {
    id: "chsi-score-lines",
    title: "研招网 · 历年考研国家线",
    subtitle: "查阅历年学硕、专硕国家线与自划线高校分数线",
    url: "https://yz.chsi.com.cn/yzzt/lnfsx",
    badge: "国家线",
  },
  {
    id: "neea-home",
    title: "中国教育考试院（考研统考大纲）",
    subtitle: "全国统考公共课与 408/311/312/306 等统一命题考试公告",
    url: "https://www.neea.edu.cn/",
    badge: "考试院",
  },
];

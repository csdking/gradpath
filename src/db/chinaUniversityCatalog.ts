import type { SubjectCategory, UndergradTier } from "../types/study";
import type { DegreeType, RegionZone, UniversityTag } from "../types/university";
import { EXTRA_RAW_CATALOG } from "./chinaUniversityCatalogExtra";
import { matchMajorKnowledge } from "./majorKnowledgeBase";
import { getUniversityNetworkLogoUrl } from "./universityLogos";

export interface CatalogUniversityEntry {
  schoolCode: string;
  name: string;
  shortName: string;
  aliases: string[];
  province: string;
  city: string;
  regionZone: RegionZone;
  tags: UniversityTag[];
  homepageUrl: string;
  officialUrl: string;
  admissionGuideUrl: string;
  badgeColor: string;
  logoUrl?: string;
}

export type RawCatalogTuple = [
  schoolCode: string,
  name: string,
  shortName: string,
  aliases: string[],
  province: string,
  city: string,
  regionZone: RegionZone,
  tags: UniversityTag[],
  officialUrl: string,
  admissionGuideUrl: string,
  badgeColor: string,
];

const SPECIAL_HOMEPAGE_URLS: Record<string, string> = {
  中国科学院大学: "https://www.ucas.ac.cn/",
  国防科技大学: "https://www.nudt.edu.cn/",
  海军军医大学: "https://www.smmu.edu.cn/",
  空军军医大学: "https://www.fmmu.edu.cn/",
  南方科技大学: "https://www.sustech.edu.cn/",
  桂林电子科技大学: "https://www.guet.edu.cn/",
  香港中文大学: "https://www.cuhk.edu.hk/",
  "香港中文大学（深圳）": "https://www.cuhk.edu.cn/",
  北京协和医学院: "https://www.pumc.edu.cn/",
  中央美术学院: "https://www.cafa.edu.cn/",
  中央戏剧学院: "https://www.zhongxi.cn/",
  北京电影学院: "https://www.bfa.edu.cn/",
  上海科技大学: "https://www.shanghaitech.edu.cn/",
  西湖大学: "https://www.westlake.edu.cn/",
  中国社会科学院大学: "https://www.ucass.edu.cn/",
};

const GRAD_SUBDOMAIN_PREFIXES = new Set([
  "yz",
  "yzb",
  "gs",
  "grs",
  "pgs",
  "grd",
  "yjsy",
  "yjszs",
  "yjs",
  "yjsc",
  "grad",
  "graduate",
  "admission",
  "zs",
  "zsb",
  "zsjyc",
  "yzw",
  "yanzhao",
  "gszs",
  "gschool",
  "gra",
  "gd",
  "gr",
  "yzxc",
]);

function deriveHomepageUrl(officialUrl: string, name: string): string {
  if (SPECIAL_HOMEPAGE_URLS[name]) return SPECIAL_HOMEPAGE_URLS[name];
  try {
    const parsed = new URL(officialUrl);
    const parts = parsed.hostname.toLowerCase().split(".");
    if (parts.length >= 4 && GRAD_SUBDOMAIN_PREFIXES.has(parts[0])) {
      return `https://www.${parts.slice(1).join(".")}/`;
    }
    if (parts[0] === "www") {
      return `https://${parsed.hostname}/`;
    }
    return `https://www.${parts.join(".")}/`;
  } catch {
    return officialUrl;
  }
}

const RAW_CATALOG: RawCatalogTuple[] = [
  // 北京
  ["10003", "清华大学", "清华", ["tsinghua", "thu"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.tsinghua.edu.cn/", "https://yz.tsinghua.edu.cn/", "#7c3aed"],
  ["10001", "北京大学", "北大", ["pku", "peking"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://admission.pku.edu.cn/", "https://admission.pku.edu.cn/zsxx/sszs/", "#e11d48"],
  ["10002", "中国人民大学", "人大", ["ruc"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://pgs.ruc.edu.cn/", "https://pgs.ruc.edu.cn/", "#e11d48"],
  ["10006", "北京航空航天大学", "北航", ["buaa"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.buaa.edu.cn/", "https://yzb.buaa.edu.cn/", "#0284c7"],
  ["10007", "北京理工大学", "北理", ["bit"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://grd.bit.edu.cn/", "https://grd.bit.edu.cn/zsgz/", "#059669"],
  ["10027", "北京师范大学", "北师大", ["bnu"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.bnu.edu.cn/", "https://yz.bnu.edu.cn/", "#0284c7"],
  ["10019", "中国农业大学", "中农", ["cau"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.cau.edu.cn/", "https://yz.cau.edu.cn/", "#059669"],
  ["10052", "中央民族大学", "民大", ["muc"], "北京", "北京", "A区", ["985", "211", "双一流"], "https://grs.muc.edu.cn/", "https://grs.muc.edu.cn/", "#d97706"],
  ["10013", "北京邮电大学", "北邮", ["bupt"], "北京", "北京", "A区", ["211", "双一流"], "https://yzb.bupt.edu.cn/", "https://yzb.bupt.edu.cn/", "#4f46e5"],
  ["10004", "北京交通大学", "北交", ["bjtu"], "北京", "北京", "A区", ["211", "双一流"], "https://gs.bjtu.edu.cn/", "https://gs.bjtu.edu.cn/", "#0284c7"],
  ["10008", "北京科技大学", "北科", ["ustb"], "北京", "北京", "A区", ["211", "双一流"], "https://yzxc.ustb.edu.cn/", "https://yzxc.ustb.edu.cn/", "#4f46e5"],
  ["10005", "北京工业大学", "北工大", ["bjut"], "北京", "北京", "A区", ["211", "双一流"], "https://yanzhao.bjut.edu.cn/", "https://yanzhao.bjut.edu.cn/", "#0284c7"],
  ["10036", "对外经济贸易大学", "贸大", ["uibe"], "北京", "北京", "A区", ["211", "双一流"], "https://yjsy.uibe.edu.cn/", "https://yjsy.uibe.edu.cn/", "#d97706"],
  ["10034", "中央财经大学", "央财", ["cufe"], "北京", "北京", "A区", ["211", "双一流"], "https://gs.cufe.edu.cn/", "https://gs.cufe.edu.cn/", "#4f46e5"],
  ["10053", "中国政法大学", "法大", ["cupl"], "北京", "北京", "A区", ["211", "双一流"], "https://yjsy.cupl.edu.cn/", "https://yjsy.cupl.edu.cn/", "#e11d48"],
  ["10054", "华北电力大学", "华电", ["ncepu"], "北京", "北京", "A区", ["211", "双一流"], "https://yjsy.ncepu.edu.cn/", "https://yjsy.ncepu.edu.cn/", "#0284c7"],
  ["10010", "北京化工大学", "北化", ["buct"], "北京", "北京", "A区", ["211", "双一流"], "https://graduate.buct.edu.cn/", "https://graduate.buct.edu.cn/", "#059669"],
  ["10022", "北京林业大学", "北林", ["bjfu"], "北京", "北京", "A区", ["211", "双一流"], "https://graduate.bjfu.edu.cn/", "https://graduate.bjfu.edu.cn/", "#059669"],
  ["10026", "北京中医药大学", "北中医", ["bucm"], "北京", "北京", "A区", ["211", "双一流"], "https://yz.bucm.edu.cn/", "https://yz.bucm.edu.cn/", "#d97706"],
  ["10030", "北京外国语大学", "北外", ["bfsu"], "北京", "北京", "A区", ["211", "双一流"], "https://graduate.bfsu.edu.cn/", "https://graduate.bfsu.edu.cn/", "#0284c7"],
  ["10033", "中国传媒大学", "中传", ["cuc"], "北京", "北京", "A区", ["211", "双一流"], "https://yz.cuc.edu.cn/", "https://yz.cuc.edu.cn/", "#e11d48"],
  ["10043", "北京体育大学", "北体", ["bsu"], "北京", "北京", "A区", ["211", "双一流"], "https://zs.bsu.edu.cn/", "https://zs.bsu.edu.cn/", "#0284c7"],
  ["11414", "中国石油大学（北京）", "中石大(京)", ["cup", "cupb"], "北京", "北京", "A区", ["211", "双一流"], "https://grs.cup.edu.cn/", "https://grs.cup.edu.cn/", "#059669"],
  ["11415", "中国地质大学（北京）", "地大(京)", ["cugb"], "北京", "北京", "A区", ["211", "双一流"], "https://yz.cugb.edu.cn/", "https://yz.cugb.edu.cn/", "#0284c7"],
  ["11413", "中国矿业大学（北京）", "矿大(京)", ["cumtb"], "北京", "北京", "A区", ["211", "双一流"], "https://yz.cumtb.edu.cn/", "https://yz.cumtb.edu.cn/", "#4f46e5"],
  ["14430", "中国科学院大学", "国科大", ["ucas"], "北京", "北京", "A区", ["双一流"], "https://admission.ucas.ac.cn/", "https://admission.ucas.ac.cn/", "#4f46e5"],
  ["10028", "首都师范大学", "首师大", ["cnu"], "北京", "北京", "A区", ["双一流", "双非强势"], "https://grad.cnu.edu.cn/", "https://grad.cnu.edu.cn/", "#0284c7"],
  ["10011", "北京工商大学", "北工商", ["btbu"], "北京", "北京", "A区", ["省属一本", "公办本科"], "https://yz.btbu.edu.cn/", "https://yz.btbu.edu.cn/", "#4f46e5"],
  ["11232", "北京信息科技大学", "北信息", ["bistu"], "北京", "北京", "A区", ["省属一本", "公办本科"], "https://yzb.bistu.edu.cn/", "https://yzb.bistu.edu.cn/", "#0284c7"],

  // 上海
  ["10246", "复旦大学", "复旦", ["fudan", "fdu"], "上海", "上海", "A区", ["985", "211", "双一流", "34所自划线"], "https://gsao.fudan.edu.cn/", "https://gsao.fudan.edu.cn/", "#0284c7"],
  ["10248", "上海交通大学", "上交", ["sjtu"], "上海", "上海", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.sjtu.edu.cn/", "https://yzb.sjtu.edu.cn/", "#e11d48"],
  ["10247", "同济大学", "同济", ["tongji"], "上海", "上海", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.tongji.edu.cn/", "https://yz.tongji.edu.cn/", "#0284c7"],
  ["10269", "华东师范大学", "华师大", ["ecnu"], "上海", "上海", "A区", ["985", "211", "双一流"], "https://yjszs.ecnu.edu.cn/", "https://yjszs.ecnu.edu.cn/", "#e11d48"],
  ["10251", "华东理工大学", "华理", ["ecust"], "上海", "上海", "A区", ["211", "双一流"], "https://gschool.ecust.edu.cn/", "https://gschool.ecust.edu.cn/", "#4f46e5"],
  ["10280", "上海大学", "上大", ["shu"], "上海", "上海", "A区", ["211", "双一流"], "https://yjszs.shu.edu.cn/", "https://yjszs.shu.edu.cn/", "#0284c7"],
  ["10272", "上海财经大学", "上财", ["sufe"], "上海", "上海", "A区", ["211", "双一流"], "https://gs.sufe.edu.cn/", "https://gs.sufe.edu.cn/", "#d97706"],
  ["10255", "东华大学", "东华", ["dhu"], "上海", "上海", "A区", ["211", "双一流"], "https://yjszs.dhu.edu.cn/", "https://yjszs.dhu.edu.cn/", "#7c3aed"],
  ["10271", "上海外国语大学", "上外", ["sisu"], "上海", "上海", "A区", ["211", "双一流"], "https://yz.shisu.edu.cn/", "https://yz.shisu.edu.cn/", "#0284c7"],
  ["91003", "海军军医大学", "海医大", ["smmu"], "上海", "上海", "A区", ["211", "双一流"], "https://yjszs.smmu.edu.cn/", "https://yjszs.smmu.edu.cn/", "#0284c7"],
  ["10276", "华东政法大学", "华政", ["ecupl"], "上海", "上海", "A区", ["双非强势"], "https://yjsy.ecupl.edu.cn/", "https://yjsy.ecupl.edu.cn/", "#e11d48"],
  ["10252", "上海理工大学", "上理", ["usst"], "上海", "上海", "A区", ["双非强势"], "https://yjszs.usst.edu.cn/", "https://yjszs.usst.edu.cn/", "#4f46e5"],
  ["10270", "上海师范大学", "上师大", ["shnu"], "上海", "上海", "A区", ["省属一本", "公办本科"], "https://yjsc.shnu.edu.cn/", "https://yjsc.shnu.edu.cn/", "#059669"],

  // 浙江 & 江苏
  ["10335", "浙江大学", "浙大", ["zju"], "浙江", "杭州", "A区", ["985", "211", "双一流", "34所自划线"], "https://yjsy.zju.edu.cn/", "http://www.grs.zju.edu.cn/yjszs/", "#4f46e5"],
  ["10336", "杭州电子科技大学", "杭电", ["hdu"], "浙江", "杭州", "A区", ["双非强势"], "https://grs.hdu.edu.cn/", "https://grs.hdu.edu.cn/", "#0284c7"],
  ["10337", "浙江工业大学", "浙工大", ["zjut"], "浙江", "杭州", "A区", ["双非强势"], "https://www.yz.zjut.edu.cn/", "https://www.yz.zjut.edu.cn/", "#059669"],
  ["11646", "宁波大学", "宁大", ["nbu"], "浙江", "宁波", "A区", ["双一流", "双非强势"], "https://yz.nbu.edu.cn/", "https://yz.nbu.edu.cn/", "#0284c7"],
  ["10346", "杭州师范大学", "杭师大", ["hznu"], "浙江", "杭州", "A区", ["省属一本", "公办本科"], "https://yjs.hznu.edu.cn/", "https://yjs.hznu.edu.cn/", "#059669"],
  ["10353", "浙江工商大学", "浙商大", ["zjgsu"], "浙江", "杭州", "A区", ["省属一本", "公办本科"], "https://yjszs.zjgsu.edu.cn/", "https://yjszs.zjgsu.edu.cn/", "#d97706"],
  ["10338", "浙江理工大学", "浙理工", ["zstu"], "浙江", "杭州", "A区", ["省属一本", "公办本科"], "https://gradschool.zstu.edu.cn/", "https://gradschool.zstu.edu.cn/", "#4f46e5"],
  ["10343", "温州医科大学", "温医大", ["wmu"], "浙江", "温州", "A区", ["双非强势", "省属一本"], "https://yjsy.wmu.edu.cn/", "https://yjsy.wmu.edu.cn/", "#0284c7"],
  ["10284", "南京大学", "南大", ["nju"], "江苏", "南京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.nju.edu.cn/", "https://yzb.nju.edu.cn/", "#7c3aed"],
  ["10286", "东南大学", "东大", ["seu"], "江苏", "南京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.seu.edu.cn/", "https://yzb.seu.edu.cn/", "#d97706"],
  ["10287", "南京航空航天大学", "南航", ["nuaa"], "江苏", "南京", "A区", ["211", "双一流"], "http://www.graduate.nuaa.edu.cn/", "http://www.graduate.nuaa.edu.cn/", "#7c3aed"],
  ["10288", "南京理工大学", "南理", ["njust"], "江苏", "南京", "A区", ["211", "双一流"], "https://gs.njust.edu.cn/", "https://gs.njust.edu.cn/", "#7c3aed"],
  ["10285", "苏州大学", "苏大", ["suda"], "江苏", "苏州", "A区", ["211", "双一流"], "https://yjs.suda.edu.cn/", "https://yjs.suda.edu.cn/", "#e11d48"],
  ["10294", "河海大学", "河海", ["hhu"], "江苏", "南京", "A区", ["211", "双一流"], "https://gs.hhu.edu.cn/", "https://gs.hhu.edu.cn/", "#0284c7"],
  ["10319", "南京师范大学", "南师大", ["njnu"], "江苏", "南京", "A区", ["211", "双一流"], "https://yz.njnu.edu.cn/", "https://yz.njnu.edu.cn/", "#059669"],
  ["10295", "江南大学", "江大", ["jiangnan"], "江苏", "无锡", "A区", ["211", "双一流"], "https://yz.jiangnan.edu.cn/", "https://yz.jiangnan.edu.cn/", "#0284c7"],
  ["10290", "中国矿业大学", "矿大", ["cumt"], "江苏", "徐州", "A区", ["211", "双一流"], "https://yz.cumt.edu.cn/", "https://yz.cumt.edu.cn/", "#4f46e5"],
  ["10307", "南京农业大学", "南农", ["njau"], "江苏", "南京", "A区", ["211", "双一流"], "https://grasch.njau.edu.cn/", "https://grasch.njau.edu.cn/", "#059669"],
  ["10316", "中国药科大学", "中国药科", ["cpu"], "江苏", "南京", "A区", ["211", "双一流"], "https://yjsy.cpu.edu.cn/", "https://yjsy.cpu.edu.cn/", "#0284c7"],
  ["10293", "南京邮电大学", "南邮", ["njupt"], "江苏", "南京", "A区", ["双一流", "双非强势"], "https://yzb.njupt.edu.cn/", "https://yzb.njupt.edu.cn/", "#0284c7"],
  ["10300", "南京信息工程大学", "南信大", ["nuist"], "江苏", "南京", "A区", ["双一流", "双非强势"], "https://yjs.nuist.edu.cn/", "https://yjs.nuist.edu.cn/", "#0284c7"],
  ["10298", "南京林业大学", "南林", ["njfu"], "江苏", "南京", "A区", ["双一流", "双非强势"], "https://yz.njfu.edu.cn/", "https://yz.njfu.edu.cn/", "#059669"],
  ["10299", "江苏大学", "江大", ["ujs"], "江苏", "镇江", "A区", ["双非强势"], "https://yz.ujs.edu.cn/", "https://yz.ujs.edu.cn/", "#059669"],
  ["10291", "南京工业大学", "南工大", ["njtech"], "江苏", "南京", "A区", ["省属一本", "公办本科"], "https://gra.njtech.edu.cn/", "https://gra.njtech.edu.cn/", "#4f46e5"],
  ["11117", "扬州大学", "扬大", ["yzu"], "江苏", "扬州", "A区", ["双非强势", "省属一本"], "https://yjsy.yzu.edu.cn/", "https://yjsy.yzu.edu.cn/", "#0284c7"],

  // 安徽、福建、江西、山东
  ["10358", "中国科学技术大学", "中科大", ["ustc"], "安徽", "合肥", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.ustc.edu.cn/", "https://yz.ustc.edu.cn/", "#0284c7"],
  ["10359", "合肥工业大学", "合工大", ["hfut"], "安徽", "合肥", "A区", ["211", "双一流"], "https://yjszs.hfut.edu.cn/", "https://yjszs.hfut.edu.cn/", "#e11d48"],
  ["10357", "安徽大学", "安大", ["ahu"], "安徽", "合肥", "A区", ["211", "双一流"], "https://yz.ahu.edu.cn/", "https://yz.ahu.edu.cn/", "#4f46e5"],
  ["10370", "安徽师范大学", "安师大", ["ahnu"], "安徽", "芜湖", "A区", ["省属一本", "公办本科"], "https://yz.ahnu.edu.cn/", "https://yz.ahnu.edu.cn/", "#059669"],
  ["10384", "厦门大学", "厦大", ["xmu"], "福建", "厦门", "A区", ["985", "211", "双一流", "34所自划线"], "https://zs.xmu.edu.cn/", "https://zs.xmu.edu.cn/", "#0284c7"],
  ["10386", "福州大学", "福大", ["fzu"], "福建", "福州", "A区", ["211", "双一流"], "https://yjsy.fzu.edu.cn/", "https://yjsy.fzu.edu.cn/", "#e11d48"],
  ["10394", "福建师范大学", "福师大", ["fjnu"], "福建", "福州", "A区", ["双非强势", "省属一本"], "https://yjsy.fjnu.edu.cn/", "https://yjsy.fjnu.edu.cn/", "#059669"],
  ["10403", "南昌大学", "昌大", ["ncu"], "江西", "南昌", "A区", ["211", "双一流"], "https://yjsy.ncu.edu.cn/", "https://yjsy.ncu.edu.cn/", "#0284c7"],
  ["10421", "江西财经大学", "江财", ["jxufe"], "江西", "南昌", "A区", ["双非强势", "省属一本"], "https://grs.jxufe.edu.cn/", "https://grs.jxufe.edu.cn/", "#d97706"],
  ["10422", "山东大学", "山大", ["sdu"], "山东", "济南", "A区", ["985", "211", "双一流", "34所自划线"], "https://www.yz.sdu.edu.cn/", "https://www.yz.sdu.edu.cn/", "#e11d48"],
  ["10423", "中国海洋大学", "海大", ["ouc"], "山东", "青岛", "A区", ["985", "211", "双一流"], "https://yz.ouc.edu.cn/", "https://yz.ouc.edu.cn/", "#0284c7"],
  ["10425", "中国石油大学（华东）", "石大(华东)", ["upc"], "山东", "青岛", "A区", ["211", "双一流"], "https://zs.gs.upc.edu.cn/", "https://zs.gs.upc.edu.cn/", "#059669"],
  ["11065", "青岛大学", "青大", ["qdu"], "山东", "青岛", "A区", ["双非强势", "省属一本"], "https://grad.qdu.edu.cn/", "https://grad.qdu.edu.cn/", "#0284c7"],
  ["10445", "山东师范大学", "山师大", ["sdnu"], "山东", "济南", "A区", ["省属一本", "公办本科"], "https://www.yjszs.sdnu.edu.cn/", "https://www.yjszs.sdnu.edu.cn/", "#059669"],
  ["10456", "山东财经大学", "山财", ["sdufe"], "山东", "济南", "A区", ["省属一本", "公办本科"], "https://yjszs.sdufe.edu.cn/", "https://yjszs.sdufe.edu.cn/", "#d97706"],
  ["10446", "曲阜师范大学", "曲师大", ["qfnu"], "山东", "济宁", "A区", ["公办本科"], "https://yjs.qfnu.edu.cn/", "https://yjs.qfnu.edu.cn/", "#059669"],
  ["11066", "烟台大学", "烟大", ["ytu"], "山东", "烟台", "A区", ["省属一本", "公办本科"], "https://yjs.ytu.edu.cn/", "https://yjs.ytu.edu.cn/", "#0284c7"],

  // 广东、海南、湖北、湖南、河南
  ["10558", "中山大学", "中大", ["sysu"], "广东", "广州", "A区", ["985", "211", "双一流", "34所自划线"], "https://graduate.sysu.edu.cn/", "https://graduate.sysu.edu.cn/zsw/", "#059669"],
  ["10561", "华南理工大学", "华工", ["scut"], "广东", "广州", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.scut.edu.cn/", "https://yz.scut.edu.cn/", "#0284c7"],
  ["10559", "暨南大学", "暨大", ["jnu"], "广东", "广州", "A区", ["211", "双一流"], "https://yz.jnu.edu.cn/", "https://yz.jnu.edu.cn/", "#059669"],
  ["10574", "华南师范大学", "华南师大", ["scnu"], "广东", "广州", "A区", ["211", "双一流"], "https://yz.scnu.edu.cn/", "https://yz.scnu.edu.cn/", "#4f46e5"],
  ["10564", "华南农业大学", "华农", ["scau"], "广东", "广州", "A区", ["双一流", "双非强势"], "https://yzb.scau.edu.cn/", "https://yzb.scau.edu.cn/", "#059669"],
  ["10570", "广州医科大学", "广医", ["gzhmu"], "广东", "广州", "A区", ["双一流", "双非强势"], "https://yjs.gzhmu.edu.cn/", "https://yjs.gzhmu.edu.cn/", "#0284c7"],
  ["10590", "深圳大学", "深大", ["szu"], "广东", "深圳", "A区", ["双非强势"], "https://yz.szu.edu.cn/", "https://yz.szu.edu.cn/", "#e11d48"],
  ["11845", "广东工业大学", "广工", ["gdut"], "广东", "广州", "A区", ["双非强势"], "https://yzw.gdut.edu.cn/", "https://yzw.gdut.edu.cn/", "#0284c7"],
  ["14325", "南方科技大学", "南科大", ["sustech"], "广东", "深圳", "A区", ["双一流", "双非强势"], "https://gs.sustech.edu.cn/", "https://gs.sustech.edu.cn/", "#d97706"],
  ["11078", "广州大学", "广大", ["gzhu"], "广东", "广州", "A区", ["双非强势", "省属一本"], "https://yjsy.gzhu.edu.cn/", "https://yjsy.gzhu.edu.cn/", "#4f46e5"],
  ["10560", "汕头大学", "汕大", ["stu"], "广东", "汕头", "A区", ["省属一本", "公办本科"], "https://gs.stu.edu.cn/", "https://gs.stu.edu.cn/", "#0284c7"],
  ["10589", "海南大学", "海大(琼)", ["hainanu"], "海南", "海口", "B区", ["211", "双一流"], "https://ha.hainanu.edu.cn/gs/", "https://ha.hainanu.edu.cn/gs/", "#0284c7"],
  ["10486", "武汉大学", "武大", ["whu"], "湖北", "武汉", "A区", ["985", "211", "双一流", "34所自划线"], "https://gs.whu.edu.cn/", "https://gs.whu.edu.cn/", "#059669"],
  ["10487", "华中科技大学", "华科", ["hust"], "湖北", "武汉", "A区", ["985", "211", "双一流", "34所自划线"], "https://gszs.hust.edu.cn/", "https://gszs.hust.edu.cn/", "#059669"],
  ["10497", "武汉理工大学", "武理", ["whut"], "湖北", "武汉", "A区", ["211", "双一流"], "https://gd.whut.edu.cn/", "https://gd.whut.edu.cn/", "#0284c7"],
  ["10511", "华中师范大学", "华中师大", ["ccnu"], "湖北", "武汉", "A区", ["211", "双一流"], "https://gs.ccnu.edu.cn/", "https://gs.ccnu.edu.cn/", "#059669"],
  ["10520", "中南财经政法大学", "中南财", ["zuel"], "湖北", "武汉", "A区", ["211", "双一流"], "https://yzb.zuel.edu.cn/", "https://yzb.zuel.edu.cn/", "#d97706"],
  ["10491", "中国地质大学（武汉）", "地大(汉)", ["cug"], "湖北", "武汉", "A区", ["211", "双一流"], "https://yz.cug.edu.cn/", "https://yz.cug.edu.cn/", "#0284c7"],
  ["10504", "华中农业大学", "华农(鄂)", ["hzau"], "湖北", "武汉", "A区", ["211", "双一流"], "https://yjs.hzau.edu.cn/", "https://yjs.hzau.edu.cn/", "#059669"],
  ["10512", "湖北大学", "湖大(鄂)", ["hubu"], "湖北", "武汉", "A区", ["双非强势", "省属一本"], "https://yz.hubu.edu.cn/", "https://yz.hubu.edu.cn/", "#4f46e5"],
  ["10488", "武汉科技大学", "武科大", ["wust"], "湖北", "武汉", "A区", ["省属一本", "公办本科"], "https://ysxy.wust.edu.cn/", "https://ysxy.wust.edu.cn/", "#0284c7"],
  ["10533", "中南大学", "中南", ["csu"], "湖南", "长沙", "A区", ["985", "211", "双一流", "34所自划线"], "https://gra.csu.edu.cn/", "https://gra.csu.edu.cn/", "#0284c7"],
  ["10532", "湖南大学", "湖大", ["hnu"], "湖南", "长沙", "A区", ["985", "211", "双一流", "34所自划线"], "https://gra.hnu.edu.cn/", "https://gra.hnu.edu.cn/", "#e11d48"],
  ["91002", "国防科技大学", "国科大(军)", ["nudt"], "湖南", "长沙", "A区", ["985", "211", "双一流"], "https://yjszs.nudt.edu.cn/", "https://yjszs.nudt.edu.cn/", "#0284c7"],
  ["10542", "湖南师范大学", "湘师大", ["hunnu"], "湖南", "长沙", "A区", ["211", "双一流"], "https://yjsy.hunnu.edu.cn/", "https://yjsy.hunnu.edu.cn/", "#059669"],
  ["10530", "湘潭大学", "湘大", ["xtu"], "湖南", "湘潭", "A区", ["双一流", "双非强势"], "https://yz.xtu.edu.cn/", "https://yz.xtu.edu.cn/", "#e11d48"],
  ["10536", "长沙理工大学", "长理", ["csust"], "湖南", "长沙", "A区", ["省属一本", "公办本科"], "https://www.csust.edu.cn/yjsy/", "https://www.csust.edu.cn/yjsy/", "#4f46e5"],
  ["10459", "郑州大学", "郑大", ["zzu"], "河南", "郑州", "A区", ["211", "双一流"], "https://gs.zzu.edu.cn/", "https://gs.zzu.edu.cn/", "#e11d48"],
  ["10475", "河南大学", "河大", ["henu"], "河南", "开封", "A区", ["双一流", "双非强势"], "https://grs.henu.edu.cn/", "https://grs.henu.edu.cn/", "#0284c7"],

  // 天津、河北、山西、东北
  ["10055", "南开大学", "南开", ["nankai", "nku"], "天津", "天津", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.nankai.edu.cn/", "https://yzb.nankai.edu.cn/", "#7c3aed"],
  ["10056", "天津大学", "天大", ["tju"], "天津", "天津", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.tju.edu.cn/", "https://yzb.tju.edu.cn/", "#0284c7"],
  ["10062", "天津医科大学", "天医", ["tmu"], "天津", "天津", "A区", ["211", "双一流"], "https://gs.tmu.edu.cn/", "https://gs.tmu.edu.cn/", "#059669"],
  ["10080", "河北工业大学", "河工大", ["hebut"], "天津", "天津", "A区", ["211", "双一流"], "https://yjs.hebut.edu.cn/", "https://yjs.hebut.edu.cn/", "#4f46e5"],
  ["10058", "天津工业大学", "天工", ["tiangong"], "天津", "天津", "A区", ["双一流", "双非强势"], "https://yjsb.tiangong.edu.cn/", "https://yjsb.tiangong.edu.cn/", "#0284c7"],
  ["10065", "天津师范大学", "天师大", ["tjnu"], "天津", "天津", "A区", ["省属一本", "公办本科"], "https://yjsy.tjnu.edu.cn/", "https://yjsy.tjnu.edu.cn/", "#059669"],
  ["10216", "燕山大学", "燕大", ["ysu"], "河北", "秦皇岛", "A区", ["双非强势"], "https://zsjyc.ysu.edu.cn/", "https://zsjyc.ysu.edu.cn/", "#4f46e5"],
  ["10075", "河北大学", "冀大", ["hbu"], "河北", "保定", "A区", ["省属一本", "公办本科"], "https://yjsy.hbu.edu.cn/", "https://yjsy.hbu.edu.cn/", "#0284c7"],
  ["10112", "太原理工大学", "太理", ["tyut"], "山西", "太原", "A区", ["211", "双一流"], "https://yz.tyut.edu.cn/", "https://yz.tyut.edu.cn/", "#0284c7"],
  ["10108", "山西大学", "山大(晋)", ["sxu"], "山西", "太原", "A区", ["双一流", "双非强势"], "https://yjs.sxu.edu.cn/", "https://yjs.sxu.edu.cn/", "#4f46e5"],
  ["10125", "山西财经大学", "山财(晋)", ["sxufe"], "山西", "太原", "A区", ["省属一本", "公办本科"], "https://grs.sxufe.edu.cn/", "https://grs.sxufe.edu.cn/", "#d97706"],
  ["10213", "哈尔滨工业大学", "哈工大", ["hit"], "黑龙江", "哈尔滨", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.hit.edu.cn/", "https://yzb.hit.edu.cn/", "#4f46e5"],
  ["10217", "哈尔滨工程大学", "哈工程", ["hrbeu"], "黑龙江", "哈尔滨", "A区", ["211", "双一流"], "https://yzb.hrbeu.edu.cn/", "https://yzb.hrbeu.edu.cn/", "#0284c7"],
  ["10225", "东北林业大学", "东林", ["nefu"], "黑龙江", "哈尔滨", "A区", ["211", "双一流"], "https://yz.nefu.edu.cn/", "https://yz.nefu.edu.cn/", "#059669"],
  ["10224", "东北农业大学", "东农", ["neau"], "黑龙江", "哈尔滨", "A区", ["211", "双一流"], "https://yzb.neau.edu.cn/", "https://yzb.neau.edu.cn/", "#059669"],
  ["10212", "黑龙江大学", "黑大", ["hlju"], "黑龙江", "哈尔滨", "A区", ["省属一本", "公办本科"], "https://yjsy.hlju.edu.cn/", "https://yjsy.hlju.edu.cn/", "#4f46e5"],
  ["10226", "哈尔滨医科大学", "哈医大", ["hrbmu"], "黑龙江", "哈尔滨", "A区", ["省属一本", "公办本科"], "https://yjsy.hrbmu.edu.cn/", "https://yjsy.hrbmu.edu.cn/", "#0284c7"],
  ["10183", "吉林大学", "吉大", ["jlu"], "吉林", "长春", "A区", ["985", "211", "双一流", "34所自划线"], "https://zsb.jlu.edu.cn/", "https://zsb.jlu.edu.cn/", "#0284c7"],
  ["10200", "东北师范大学", "东师", ["nenu"], "吉林", "长春", "A区", ["211", "双一流"], "https://yz.nenu.edu.cn/", "https://yz.nenu.edu.cn/", "#059669"],
  ["10184", "延边大学", "延大", ["ybu"], "吉林", "延吉", "A区", ["211", "双一流"], "https://grad.ybu.edu.cn/", "https://grad.ybu.edu.cn/", "#4f46e5"],
  ["10141", "大连理工大学", "大工", ["dlut"], "辽宁", "大连", "A区", ["985", "211", "双一流", "34所自划线"], "https://gs.dlut.edu.cn/", "https://gs.dlut.edu.cn/", "#0284c7"],
  ["10145", "东北大学", "东大", ["neu"], "辽宁", "沈阳", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.neu.edu.cn/", "https://yz.neu.edu.cn/", "#4f46e5"],
  ["10140", "辽宁大学", "辽大", ["lnu"], "辽宁", "沈阳", "A区", ["211", "双一流"], "https://grs.lnu.edu.cn/", "https://grs.lnu.edu.cn/", "#0284c7"],
  ["10151", "大连海事大学", "海事", ["dlmu"], "辽宁", "大连", "A区", ["211", "双一流"], "https://grs.dlmu.edu.cn/", "https://grs.dlmu.edu.cn/", "#0284c7"],
  ["10173", "东北财经大学", "东财", ["dufe"], "辽宁", "大连", "A区", ["双非强势", "省属一本"], "https://graduate.dufe.edu.cn/", "https://graduate.dufe.edu.cn/", "#d97706"],

  // 西南 & 西北（含全部 B 区省份）
  ["10610", "四川大学", "川大", ["scu"], "四川", "成都", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.scu.edu.cn/", "https://yz.scu.edu.cn/", "#e11d48"],
  ["10614", "电子科技大学", "成电", ["uestc"], "四川", "成都", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.uestc.edu.cn/", "https://yz.uestc.edu.cn/", "#0284c7"],
  ["10613", "西南交通大学", "西南交大", ["swjtu"], "四川", "成都", "A区", ["211", "双一流"], "https://yz.swjtu.edu.cn/", "https://yz.swjtu.edu.cn/", "#4f46e5"],
  ["10651", "西南财经大学", "西财", ["swufe"], "四川", "成都", "A区", ["211", "双一流"], "https://yz.swufe.edu.cn/", "https://yz.swufe.edu.cn/", "#d97706"],
  ["10626", "四川农业大学", "川农", ["sicau"], "四川", "雅安", "A区", ["211", "双一流"], "https://yan.sicau.edu.cn/", "https://yan.sicau.edu.cn/", "#059669"],
  ["10616", "成都理工大学", "成理", ["cdut"], "四川", "成都", "A区", ["双一流", "双非强势"], "https://gra.cdut.edu.cn/", "https://gra.cdut.edu.cn/", "#0284c7"],
  ["10615", "西南石油大学", "西南石大", ["swpu"], "四川", "成都", "A区", ["双一流", "双非强势"], "https://gs.swpu.edu.cn/", "https://gs.swpu.edu.cn/", "#4f46e5"],
  ["10621", "成都信息工程大学", "成信大", ["cuit"], "四川", "成都", "A区", ["省属一本", "公办本科"], "https://yjsc.cuit.edu.cn/", "https://yjsc.cuit.edu.cn/", "#0284c7"],
  ["10611", "重庆大学", "重大", ["cqu"], "重庆", "重庆", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.cqu.edu.cn/", "https://yz.cqu.edu.cn/", "#0284c7"],
  ["10635", "西南大学", "西大", ["swu"], "重庆", "重庆", "A区", ["211", "双一流"], "https://yz.swu.edu.cn/", "https://yz.swu.edu.cn/", "#059669"],
  ["10617", "重庆邮电大学", "重邮", ["cqupt"], "重庆", "重庆", "A区", ["双非强势", "省属一本"], "https://yjs.cqupt.edu.cn/", "https://yjs.cqupt.edu.cn/", "#059669"],
  ["10652", "西南政法大学", "西政", ["swupl"], "重庆", "重庆", "A区", ["双非强势", "省属一本"], "https://yjsy.swupl.edu.cn/", "https://yjsy.swupl.edu.cn/", "#e11d48"],
  ["10637", "重庆师范大学", "重师", ["cqnu"], "重庆", "重庆", "A区", ["省属一本", "公办本科"], "https://yjszs.cqnu.edu.cn/", "https://yjszs.cqnu.edu.cn/", "#059669"],
  ["10698", "西安交通大学", "西交", ["xjtu"], "陕西", "西安", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.xjtu.edu.cn/", "https://yz.xjtu.edu.cn/", "#4f46e5"],
  ["10699", "西北工业大学", "西工大", ["nwpu"], "陕西", "西安", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.nwpu.edu.cn/", "https://yzb.nwpu.edu.cn/", "#0284c7"],
  ["10701", "西安电子科技大学", "西电", ["xidian"], "陕西", "西安", "A区", ["211", "双一流"], "https://gr.xidian.edu.cn/", "https://gr.xidian.edu.cn/", "#e11d48"],
  ["10712", "西北农林科技大学", "西农", ["nwafu"], "陕西", "咸阳", "A区", ["985", "211", "双一流"], "https://yz.nwafu.edu.cn/", "https://yz.nwafu.edu.cn/", "#059669"],
  ["10718", "陕西师范大学", "陕师大", ["snnu"], "陕西", "西安", "A区", ["211", "双一流"], "https://yz.snnu.edu.cn/", "https://yz.snnu.edu.cn/", "#d97706"],
  ["10697", "西北大学", "西大(陕)", ["nwu"], "陕西", "西安", "A区", ["211", "双一流"], "https://yzb.nwu.edu.cn/", "https://yzb.nwu.edu.cn/", "#4f46e5"],
  ["10710", "长安大学", "长大", ["chd"], "陕西", "西安", "A区", ["211", "双一流"], "https://yzb.chd.edu.cn/", "https://yzb.chd.edu.cn/", "#0284c7"],
  ["91030", "空军军医大学", "空医大", ["fmmu"], "陕西", "西安", "A区", ["211", "双一流"], "https://www.fmmu.edu.cn/", "https://www.fmmu.edu.cn/", "#0284c7"],
  ["10700", "西安理工大学", "西理工", ["xaut"], "陕西", "西安", "A区", ["双非强势", "省属一本"], "https://yjsy.xaut.edu.cn/", "https://yjsy.xaut.edu.cn/", "#0284c7"],
  ["10703", "西安建筑科技大学", "西建大", ["xauat"], "陕西", "西安", "A区", ["双非强势", "省属一本"], "https://yzb.xauat.edu.cn/", "https://yzb.xauat.edu.cn/", "#4f46e5"],
  ["11664", "西安邮电大学", "西邮", ["xupt"], "陕西", "西安", "A区", ["省属一本", "公办本科"], "https://gr.xupt.edu.cn/", "https://gr.xupt.edu.cn/", "#0284c7"],
  ["10730", "兰州大学", "兰大", ["lzu"], "甘肃", "兰州", "B区", ["985", "211", "双一流", "34所自划线"], "https://yz.lzu.edu.cn/", "https://yz.lzu.edu.cn/", "#0284c7"],
  ["10731", "兰州理工大学", "兰理工", ["lut"], "甘肃", "兰州", "B区", ["省属一本", "公办本科"], "https://ge.lut.edu.cn/", "https://ge.lut.edu.cn/", "#4f46e5"],
  ["10736", "西北师范大学", "西北师大", ["nwnu"], "甘肃", "兰州", "B区", ["省属一本", "公办本科"], "https://yjsy.nwnu.edu.cn/", "https://yjsy.nwnu.edu.cn/", "#059669"],
  ["10673", "云南大学", "云大", ["ynu"], "云南", "昆明", "B区", ["211", "双一流"], "http://www.grs.ynu.edu.cn/", "http://www.grs.ynu.edu.cn/", "#d97706"],
  ["10674", "昆明理工大学", "昆工", ["kust"], "云南", "昆明", "B区", ["双非强势"], "https://yjs.kust.edu.cn/", "https://yjs.kust.edu.cn/", "#0284c7"],
  ["10678", "昆明医科大学", "昆医", ["kmmu"], "云南", "昆明", "B区", ["省属一本", "公办本科"], "https://www.kmmu.edu.cn/", "https://www.kmmu.edu.cn/", "#059669"],
  ["10593", "广西大学", "西大(桂)", ["gxu"], "广西", "南宁", "B区", ["211", "双一流"], "https://yjsc.gxu.edu.cn/", "https://yjsc.gxu.edu.cn/", "#059669"],
  ["10595", "桂林电子科技大学", "桂电", ["guet"], "广西", "桂林", "B区", ["公办本科"], "https://www.guet.edu.cn/yjszs/", "https://www.guet.edu.cn/yjszs/", "#4f46e5"],
  ["10602", "广西师范大学", "桂师大", ["gxnu"], "广西", "桂林", "B区", ["省属一本", "公办本科"], "https://www.yz.gxnu.edu.cn/", "https://www.yz.gxnu.edu.cn/", "#059669"],
  ["10657", "贵州大学", "贵大", ["gzu"], "贵州", "贵阳", "B区", ["211", "双一流"], "https://gs.gzu.edu.cn/", "https://gs.gzu.edu.cn/", "#4f46e5"],
  ["10126", "内蒙古大学", "内大", ["imu"], "内蒙古", "呼和浩特", "B区", ["211", "双一流"], "https://gs.imu.edu.cn/", "https://gs.imu.edu.cn/", "#0284c7"],
  ["10749", "宁夏大学", "宁大", ["nxu"], "宁夏", "银川", "B区", ["211", "双一流"], "https://grad.nxu.edu.cn/", "https://grad.nxu.edu.cn/", "#059669"],
  ["10743", "青海大学", "青大(青)", ["qhu"], "青海", "西宁", "B区", ["211", "双一流"], "https://yjs.qhu.edu.cn/", "https://yjs.qhu.edu.cn/", "#0284c7"],
  ["10694", "西藏大学", "藏大", ["utibet"], "西藏", "拉萨", "B区", ["211", "双一流"], "https://yjsy.utibet.edu.cn/", "https://yjsy.utibet.edu.cn/", "#d97706"],
  ["10755", "新疆大学", "新大", ["xju"], "新疆", "乌鲁木齐", "B区", ["211", "双一流"], "https://gs.xju.edu.cn/", "https://gs.xju.edu.cn/", "#0284c7"],
  ["10759", "石河子大学", "石大", ["shzu"], "新疆", "石河子", "B区", ["211", "双一流"], "https://yz.shzu.edu.cn/", "https://yz.shzu.edu.cn/", "#059669"],
];

const MERGED_RAW_CATALOG: RawCatalogTuple[] = (() => {
  const seenCodes = new Set<string>();
  const seenNames = new Set<string>();
  const merged: RawCatalogTuple[] = [];
  for (const row of [...RAW_CATALOG, ...EXTRA_RAW_CATALOG]) {
    if (seenCodes.has(row[0]) || seenNames.has(row[1])) continue;
    seenCodes.add(row[0]);
    seenNames.add(row[1]);
    merged.push(row);
  }
  return merged;
})();

export const CHINA_UNIVERSITY_CATALOG: CatalogUniversityEntry[] = MERGED_RAW_CATALOG.map(
  ([
    schoolCode,
    name,
    shortName,
    aliases,
    province,
    city,
    regionZone,
    tags,
    officialUrl,
    admissionGuideUrl,
    badgeColor,
  ]) => ({
    schoolCode,
    name,
    shortName,
    aliases,
    province,
    city,
    regionZone,
    tags,
    homepageUrl: deriveHomepageUrl(officialUrl, name),
    officialUrl,
    admissionGuideUrl,
    badgeColor,
    logoUrl: getUniversityNetworkLogoUrl(name),
  }),
);

export function searchCatalogUniversities(
  query: string,
  limit = 8,
): CatalogUniversityEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return CHINA_UNIVERSITY_CATALOG.slice(0, limit);
  return CHINA_UNIVERSITY_CATALOG.filter((item) => {
    if (item.schoolCode.toLowerCase().includes(q)) return true;
    if (item.name.toLowerCase().includes(q)) return true;
    if (item.shortName.toLowerCase().includes(q)) return true;
    if (item.province.toLowerCase().includes(q) || item.city.toLowerCase().includes(q)) {
      return true;
    }
    return item.aliases.some((a) => a.toLowerCase().includes(q));
  }).slice(0, limit);
}

const C9_NAMES = new Set([
  "清华大学",
  "北京大学",
  "复旦大学",
  "上海交通大学",
  "浙江大学",
  "南京大学",
  "中国科学技术大学",
  "哈尔滨工业大学",
  "西安交通大学",
]);

export function inferTierFromCatalog(entry: CatalogUniversityEntry): UndergradTier {
  if (C9_NAMES.has(entry.name)) return "c9";
  if (entry.tags.includes("985")) return "985";
  if (entry.tags.includes("211") || entry.tags.includes("双一流")) return "211";
  return "public_first";
}

export function findExactCatalogUniversity(query: string): CatalogUniversityEntry | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const matches = CHINA_UNIVERSITY_CATALOG.filter(item =>
    item.name === q || item.schoolCode === q || item.shortName.toLowerCase() === q ||
    item.aliases.some(alias => alias.toLowerCase() === q),
  );
  return matches.find(item => item.name === q || item.schoolCode === q) ??
    (matches.length === 1 ? matches[0] : null);
}

export function findCatalogUniversity(nameOrQuery: string): CatalogUniversityEntry | null {
  const q = nameOrQuery.trim().toLowerCase();
  if (!q) return null;
  const exact = CHINA_UNIVERSITY_CATALOG.find(
    (item) =>
      item.schoolCode.toLowerCase() === q ||
      item.name.toLowerCase() === q ||
      item.shortName.toLowerCase() === q ||
      item.aliases.some((a) => a.toLowerCase() === q),
  );
  if (exact) return exact;
  return (
    CHINA_UNIVERSITY_CATALOG.find(
      (item) => item.name.toLowerCase().includes(q) || q.includes(item.name.toLowerCase()),
    ) ?? null
  );
}

export interface MajorRuleTemplate {
  key: string;
  code: string;
  name: string;
  college: string;
  degreeType: DegreeType;
  duration: string;
  tuition: string;
  examPolitics: string;
  examEnglish: string;
  examMath: string;
  examMajor: string;
  retestSubjects: string;
  referenceBooks: string;
  baseRetestScore: number;
  baseApplyAdmitRatio: string;
  singleSubjectLine: string;
  keywords: string[];
  topicsByCategory: Partial<Record<SubjectCategory, string[]>>;
}

export const POPULAR_MAJOR_SUGGESTIONS = [
  "085404 计算机技术",
  "081200 计算机科学与技术",
  "085402 通信工程",
  "081100 控制科学与工程",
  "025100 金融",
  "035101 法律（非法学）",
  "125300 会计（MPAcc）",
  "045100 教育硕士",
];

export function matchMajorRule(
  majorQuery: string,
  preferredDegree?: DegreeType,
): MajorRuleTemplate {
  return matchMajorKnowledge(majorQuery, preferredDegree);
}

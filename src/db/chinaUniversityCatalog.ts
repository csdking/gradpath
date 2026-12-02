import type { SubjectCategory } from "../types/study";
import type { DegreeType, RegionZone, UniversityTag } from "../types/university";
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

type RawCatalogTuple = [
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
  ["10003", "清华大学", "清华", ["tsinghua", "thu"], "北京", "北京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yz.tsinghua.edu.cn/", "https://yz.tsinghua.edu.cn/zsjz.htm", "#7c3aed"],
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
  ["10335", "浙江大学", "浙大", ["zju"], "浙江", "杭州", "A区", ["985", "211", "双一流", "34所自划线"], "https://www.grs.zju.edu.cn/", "https://www.grs.zju.edu.cn/yjszs/", "#4f46e5"],
  ["10336", "杭州电子科技大学", "杭电", ["hdu"], "浙江", "杭州", "A区", ["双非强势"], "https://grs.hdu.edu.cn/", "https://grs.hdu.edu.cn/", "#0284c7"],
  ["10337", "浙江工业大学", "浙工大", ["zjut"], "浙江", "杭州", "A区", ["双非强势"], "https://www.yz.zjut.edu.cn/", "https://www.yz.zjut.edu.cn/", "#059669"],
  ["11646", "宁波大学", "宁大", ["nbu"], "浙江", "宁波", "A区", ["双一流", "双非强势"], "https://yz.nbu.edu.cn/", "https://yz.nbu.edu.cn/", "#0284c7"],
  ["10346", "杭州师范大学", "杭师大", ["hznu"], "浙江", "杭州", "A区", ["省属一本", "公办本科"], "https://yjs.hznu.edu.cn/", "https://yjs.hznu.edu.cn/", "#059669"],
  ["10353", "浙江工商大学", "浙商大", ["zjgsu"], "浙江", "杭州", "A区", ["省属一本", "公办本科"], "https://yjszs.zjgsu.edu.cn/", "https://yjszs.zjgsu.edu.cn/", "#d97706"],
  ["10338", "浙江理工大学", "浙理工", ["zstu"], "浙江", "杭州", "A区", ["省属一本", "公办本科"], "https://gradschool.zstu.edu.cn/", "https://gradschool.zstu.edu.cn/", "#4f46e5"],
  ["10343", "温州医科大学", "温医大", ["wmu"], "浙江", "温州", "A区", ["双非强势", "省属一本"], "https://yjsy.wmu.edu.cn/", "https://yjsy.wmu.edu.cn/", "#0284c7"],
  ["10284", "南京大学", "南大", ["nju"], "江苏", "南京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.nju.edu.cn/", "https://yzb.nju.edu.cn/", "#7c3aed"],
  ["10286", "东南大学", "东大", ["seu"], "江苏", "南京", "A区", ["985", "211", "双一流", "34所自划线"], "https://yzb.seu.edu.cn/", "https://yzb.seu.edu.cn/", "#d97706"],
  ["10287", "南京航空航天大学", "南航", ["nuaa"], "江苏", "南京", "A区", ["211", "双一流"], "https://www.graduate.nuaa.edu.cn/", "https://www.graduate.nuaa.edu.cn/", "#7c3aed"],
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
  ["10486", "武汉大学", "武大", ["whu"], "湖北", "武汉", "A区", ["985", "211", "双一流", "34所自划线"], "https://gs.whu.edu.cn/", "https://gs.whu.edu.cn/zsxx/", "#059669"],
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
  ["10673", "云南大学", "云大", ["ynu"], "云南", "昆明", "B区", ["211", "双一流"], "https://www.grs.ynu.edu.cn/", "https://www.grs.ynu.edu.cn/zsgz/sszs.htm", "#d97706"],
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

export const CHINA_UNIVERSITY_CATALOG: CatalogUniversityEntry[] = RAW_CATALOG.map(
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

const COMMON_POLITICS_TOPICS = [
  "马原唯物辩证法与认识论核心原理",
  "毛中特与新时代中国特色社会主义思想",
  "中国近现代史纲要关键事件时间轴",
  "思修法基与年度时政热点冲刺",
];

const COMMON_ENGLISH_TOPICS = [
  "考研核心 5500 词高频词与熟词僻义",
  "长难句语法切分与阅读理解 A 节精翻",
  "新题型、完形填空与翻译专项技巧",
  "小作文格式模板与大作文高分语料",
];

const COMMON_MATH_ONE_OR_TWO_TOPICS = [
  "极限、连续与一元函数微分学（中值定理）",
  "一元与多元函数积分学（二重积分）",
  "常微分方程与典型几何/物理应用",
  "线性代数矩阵、方程组与特征值二次型",
];

const MAJOR_RULE_TEMPLATES: MajorRuleTemplate[] = [
  {
    key: "cs-master",
    code: "085404",
    name: "计算机技术",
    college: "计算机科学与技术学院",
    degreeType: "专硕",
    duration: "3年",
    tuition: "8000~12000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "204 英语（二）",
    examMath: "302 数学（二）",
    examMajor: "408 计算机学科专业基础",
    retestSubjects: "上机编程测试 + 专业综合面试（数据结构/操作系统/项目经历）+ 英语口语",
    referenceBooks: "408统考大纲教材（严蔚敏数据结构、唐朔飞计组、汤小丹OS、谢希仁计网）+ 王道四件套",
    baseRetestScore: 345,
    baseApplyAdmitRatio: "9.2:1",
    singleSubjectLine: "政/英 50 · 数/专 80",
    keywords: ["085404", "计算机技术", "电子信息", "085400", "软件工程", "085405", "大数据", "人工智能", "085410", "专硕"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: COMMON_MATH_ONE_OR_TWO_TOPICS,
      专业课: [
        "数据结构：线性表、树与图、查找排序算法手写代码",
        "计算机组成原理：定浮点运算、Cache 映射、指令流水线与 CPU",
        "操作系统：进程同步 PV 操作、死锁、虚拟存储页面置换",
        "计算机网络：五层体系、TCP 拥塞控制、子网划分与路由协议",
      ],
    },
  },
  {
    key: "cs-academic",
    code: "081200",
    name: "计算机科学与技术",
    college: "计算机科学与技术学院",
    degreeType: "学硕",
    duration: "3年",
    tuition: "8000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "201 英语（一）",
    examMath: "301 数学（一）",
    examMajor: "408 计算机学科专业基础",
    retestSubjects: "上机编程测试 + 学术科研潜力与专业综合面试 + 专业外语听说",
    referenceBooks: "408统考大纲教材 + 王道四件套 + 算法竞赛/LeetCode 中等题库",
    baseRetestScore: 350,
    baseApplyAdmitRatio: "10.5:1",
    singleSubjectLine: "政/英 55 · 数/专 85",
    keywords: ["081200", "0812", "计算机科学与技术", "计算机科学", "学硕", "0835", "083500"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: [
        ...COMMON_MATH_ONE_OR_TWO_TOPICS,
        "无穷级数与曲线曲面积分（数一专项）",
        "概率论与数理统计：随机变量分布与参数估计",
      ],
      专业课: [
        "数据结构：树、图算法与复杂度分析",
        "计算机组成原理：存储体系与总线 I/O",
        "操作系统：进程调度、PV 信号量与文件系统",
        "计算机网络：TCP/IP 协议栈与路由算法",
      ],
    },
  },
  {
    key: "ee-comm",
    code: "085402",
    name: "通信工程（含宽带网络、移动通信等）",
    college: "信息与通信工程学院",
    degreeType: "专硕",
    duration: "3年",
    tuition: "8000~10000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "204 英语（二）",
    examMath: "302 数学（二）",
    examMajor: "801 信号与系统（或通信原理，以目标校大纲为准）",
    retestSubjects: "数字信号处理/通信原理笔试 + 实验与综合面试 + 英语口语",
    referenceBooks: "郑君里《信号与系统》 / 奥本海姆《信号与系统》 / 樊昌信《通信原理》",
    baseRetestScore: 335,
    baseApplyAdmitRatio: "7.8:1",
    singleSubjectLine: "政/英 48 · 数/专 75",
    keywords: ["通信", "信息与通信", "085402", "081000", "085401", "电子信息", "集成电路", "085403", "信号"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: COMMON_MATH_ONE_OR_TWO_TOPICS,
      专业课: [
        "连续时间信号与系统的时域/频域（傅里叶）分析",
        "拉普拉斯变换与系统函数 s 域分析",
        "离散时间系统与 Z 变换及系统稳定性",
        "模拟与数字调制解调、信道容量与纠错编码",
      ],
    },
  },
  {
    key: "control-auto",
    code: "081100",
    name: "控制科学与工程",
    college: "自动化学院",
    degreeType: "学硕",
    duration: "3年",
    tuition: "8000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "201 英语（一）",
    examMath: "301 数学（一）",
    examMajor: "815 自动控制原理（以目标校代码为准）",
    retestSubjects: "微机原理/现代控制理论笔试 + 综合面试 + 英语听说",
    referenceBooks: "胡寿松《自动控制原理》、现代控制理论补充讲义",
    baseRetestScore: 340,
    baseApplyAdmitRatio: "8.0:1",
    singleSubjectLine: "政/英 50 · 数/专 80",
    keywords: ["控制", "自动化", "0811", "085406", "电气", "0808", "机械", "0802", "机器人"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: [
        ...COMMON_MATH_ONE_OR_TWO_TOPICS,
        "无穷级数与曲线曲面积分（数一专项）",
        "概率论与数理统计基础",
      ],
      专业课: [
        "控制系统数学模型、结构图等效变换与梅森公式",
        "时域分析：稳定性判据、稳态误差与根轨迹绘制",
        "频域分析：奈奎斯特曲线、伯德图与系统校正设计",
        "离散控制系统与非线性相平面/描述函数分析",
      ],
    },
  },
  {
    key: "finance-431",
    code: "025100",
    name: "金融",
    college: "经济与金融学院",
    degreeType: "专硕",
    duration: "2年",
    tuition: "20000~50000 元/年（各校差异大）",
    examPolitics: "101 思想政治理论",
    examEnglish: "204 英语（二）",
    examMath: "303 数学（三）",
    examMajor: "431 金融学综合",
    retestSubjects: "金融专业笔试与热点案例分析 + 综合面试 + 英文问答",
    referenceBooks: "黄达《金融学》、罗斯《公司理财》、米什金《货币金融学》、姜波克《国际金融》",
    baseRetestScore: 375,
    baseApplyAdmitRatio: "12.5:1",
    singleSubjectLine: "政/英 55 · 数/专 90",
    keywords: ["金融", "025100", "431", "经济", "0202", "应用经济", "国际商务", "保险", "税务", "396"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: [
        "微积分核心计算与经济边际弹性应用",
        "线性代数矩阵与线性方程组",
        "概率论随机变量分布、数字特征与大数定律",
        "数理统计参数估计与假设检验",
      ],
      专业课: [
        "货币金融学：货币供求、利率决定、通胀与货币政策传导",
        "国际金融：汇率决定理论、国际收支调节与内外均衡",
        "公司理财：NPV/IRR 资本预算、MM 定理与资本结构",
        "投资学：CAPM 模型、APT 与债券久期/期权定价",
      ],
    },
  },
  {
    key: "applied-stats",
    code: "025200",
    name: "应用统计",
    college: "统计与数据科学学院",
    degreeType: "专硕",
    duration: "2年",
    tuition: "12000~28000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "204 英语（二）",
    examMath: "303 数学（三）",
    examMajor: "432 统计学",
    retestSubjects: "统计建模与数据分析上机/笔试 + 综合面试 + 英语听说",
    referenceBooks: "贾俊平《统计学》、茆诗松《概率论与数理统计教程》",
    baseRetestScore: 368,
    baseApplyAdmitRatio: "9.8:1",
    singleSubjectLine: "政/英 55 · 数/专 85",
    keywords: ["统计", "025200", "432", "数据科学"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: COMMON_MATH_ONE_OR_TWO_TOPICS,
      专业课: [
        "描述统计、概率分布与抽样分布",
        "参数点估计（矩估计/极大似然）与区间估计",
        "参数假设检验、方差分析与卡方检验",
        "一元与多元线性回归模型及时间序列分析",
      ],
    },
  },
  {
    key: "law-master",
    code: "035101",
    name: "法律（非法学）",
    college: "法学院",
    degreeType: "专硕",
    duration: "3年",
    tuition: "12000~24000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "201 英语（一）",
    examMath: "398 法律硕士专业基础（非法学）",
    examMajor: "498 法律硕士综合（非法学）",
    retestSubjects: "专业法学案例分析笔试 + 综合面试 + 英语口语测试",
    referenceBooks: "《全国硕士研究生招生考试法律硕士专业学位联考考试分析》（官方指南）",
    baseRetestScore: 350,
    baseApplyAdmitRatio: "10.0:1",
    singleSubjectLine: "政/英 50 · 专基/专综 85",
    keywords: ["法律", "法硕", "035101", "035102", "法学", "398", "498"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: [
        "刑法总则：犯罪构成、共同犯罪与刑罚裁量",
        "刑法分则：重点罪名辨析与案例分析",
        "民法物权、债权合同与侵权责任体系",
      ],
      专业课: [
        "法理学：法的本体、运行与法治核心原理",
        "中国宪法学：基本权利、国家机构与合宪性审查",
        "中国法制史：历代重要法典与司法制度演变",
      ],
    },
  },
  {
    key: "mgmt-199",
    code: "125300",
    name: "会计",
    college: "管理学院 / 商学院",
    degreeType: "专硕",
    duration: "2年",
    tuition: "28000~78000 元/年（各校差异大）",
    examPolitics: "—（管理类联考复试加试政治）",
    examEnglish: "204 英语（二）",
    examMath: "199 管理类综合能力（满分200）",
    examMajor: "—（包含于 199 管综：初数75 + 逻辑60 + 写作65）",
    retestSubjects: "财务会计/审计/财管专业课笔试 + 思想政治理论笔试 + 综合面试",
    referenceBooks: "《管理类联考综合能力历年真题》、人大版《财务会计学》《财务管理学》",
    baseRetestScore: 220,
    baseApplyAdmitRatio: "14.0:1",
    singleSubjectLine: "英语二 55 · 管综 120",
    keywords: ["会计", "mpacc", "125300", "199", "mba", "工商管理", "125100", "审计", "125700", "图书情报", "125500"],
    topicsByCategory: {
      英语: COMMON_ENGLISH_TOPICS,
      数学: [
        "管综初数：算术代数、应用题、几何与排列组合概率",
        "管综逻辑：形式逻辑推理、加强削弱与综合推理速解",
        "管综写作：论证有效性分析套路与论说文审题立意",
      ],
    },
  },
  {
    key: "education",
    code: "045100",
    name: "教育（学科教学/教育管理）",
    college: "教育学部 / 教师教育学院",
    degreeType: "专硕",
    duration: "2~3年",
    tuition: "8000~12000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "204 英语（二）",
    examMath: "333 教育综合（全国统考/自命题）",
    examMajor: "学科专业基础课（8xx/9xx，按具体方向）",
    retestSubjects: "试讲/说课与教学设计 + 教育热点问答 + 英语口语",
    referenceBooks: "王道俊《教育学》、孙培青《中国教育史》、吴式颖《外国教育史》、陈琦《教育心理学》",
    baseRetestScore: 358,
    baseApplyAdmitRatio: "8.5:1",
    singleSubjectLine: "政/英 52 · 教育综合/专二 85",
    keywords: ["教育", "0451", "333", "311", "0401", "学科教学", "心理", "347", "312"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: [
        "教育学原理：教育目的、课程与教学论、德育",
        "中外教育史核心人物思想与教育制度改革",
        "当代教育心理学：学习动机、迁移与建构主义",
      ],
      专业课: [
        "学科专业核心知识体系与课标解读",
        "教学设计与历年论述真题专题训练",
      ],
    },
  },
  {
    key: "medicine-306",
    code: "105101",
    name: "内科学（临床医学专硕）",
    college: "医学院",
    degreeType: "专硕",
    duration: "3年",
    tuition: "10000 元/年（含规培）",
    examPolitics: "101 思想政治理论",
    examEnglish: "201 英语（一）",
    examMath: "—（不考数学）",
    examMajor: "306 临床医学综合能力（西医，满分300）",
    retestSubjects: "临床技能考核 + 病历分析与综合面试 + 专业外语听说",
    referenceBooks: "人卫第九/十版《生理学》《生物化学》《病理学》《内科学》《外科学》",
    baseRetestScore: 325,
    baseApplyAdmitRatio: "9.0:1",
    singleSubjectLine: "政/英 48 · 306西综 165",
    keywords: ["医学", "临床", "1051", "1002", "306", "西综", "口腔", "护理", "药学"],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      专业课: [
        "生理学与生物化学：物质代谢与器官调节机制",
        "病理学：常见炎症、肿瘤与各系统病理特征",
        "内科学：循环、呼吸、消化与泌尿系统核心病症",
        "外科学与人文医学：围手术期处理、普外与骨科病例",
      ],
    },
  },
  {
    key: "news-humanities",
    code: "055200",
    name: "新闻与传播",
    college: "新闻传播学院 / 人文学院",
    degreeType: "专硕",
    duration: "2~3年",
    tuition: "10000~22000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "204 英语（二）",
    examMath: "—（不考数学，考334新闻与传播专业综合能力）",
    examMajor: "440 新闻与传播专业基础",
    retestSubjects: "热点评述与采写实务笔试 + 专业综合面试 + 外语口语",
    referenceBooks: "彭兰《网络传播概论》、郭庆光《传播学教程》、李良荣《新闻学概论》",
    baseRetestScore: 368,
    baseApplyAdmitRatio: "11.5:1",
    singleSubjectLine: "政/英 55 · 334/440 88",
    keywords: [
      "新闻",
      "传播",
      "中文",
      "汉语言",
      "翻译",
      "mti",
      "英语笔译",
      "历史",
      "哲学",
      "社会工作",
      "公共管理",
      "0552",
      "0501",
      "0551",
      "0352",
      "1204",
    ],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      专业课: [
        "新闻学理论：新闻真实性、舆论引导与融合新闻",
        "传播学基础：传播效果理论、受众分析与新媒体传播",
        "新闻采写编评与热点案例综合分析实务",
      ],
    },
  },
  {
    key: "mech-energy",
    code: "085501",
    name: "机械工程",
    college: "机械工程学院",
    degreeType: "专硕",
    duration: "3年",
    tuition: "8000~10000 元/年",
    examPolitics: "101 思想政治理论",
    examEnglish: "204 英语（二）",
    examMath: "302 数学（二）",
    examMajor: "8xx 机械设计基础 / 理论力学（以目标校专业目录为准）",
    retestSubjects: "机械制造工艺/测试技术笔试 + 工程实践与综合面试 + 英语口语",
    referenceBooks: "濮良贵《机械设计》、孙桓《机械原理》、哈工大《理论力学》",
    baseRetestScore: 318,
    baseApplyAdmitRatio: "6.5:1",
    singleSubjectLine: "政/英 45 · 数/专 70",
    keywords: [
      "机械",
      "0855",
      "0802",
      "车辆",
      "动力",
      "0858",
      "材料",
      "0856",
      "土木",
      "0859",
      "电气",
      "0808",
    ],
    topicsByCategory: {
      政治: COMMON_POLITICS_TOPICS,
      英语: COMMON_ENGLISH_TOPICS,
      数学: COMMON_MATH_ONE_OR_TWO_TOPICS,
      专业课: [
        "机构自由度计算、平面连杆机构与齿轮传动设计",
        "轴系结构设计、滚动轴承寿命计算与连接强度校核",
        "静力学平衡、运动学合成与动力学典型综合计算",
      ],
    },
  },
];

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
  const q = majorQuery.trim().toLowerCase();
  const inferredDegree: DegreeType | undefined =
    preferredDegree ??
    (q.includes("学硕") ? "学硕" : q.includes("专硕") ? "专硕" : undefined);

  let best = MAJOR_RULE_TEMPLATES[0];
  let bestScore = -1;

  for (const tpl of MAJOR_RULE_TEMPLATES) {
    let score = 0;
    if (q.includes(tpl.code.toLowerCase())) score += 100;
    if (q.includes(tpl.name.toLowerCase())) score += 80;
    for (const kw of tpl.keywords) {
      if (q.includes(kw.toLowerCase())) score += 20;
    }
    if (inferredDegree && tpl.degreeType === inferredDegree) score += 15;
    if (score > bestScore) {
      bestScore = score;
      best = tpl;
    }
  }

  // 如果用户输入的既不像任何已知门类，也无关键词命中，返回通用工科/学科模板并保留用户输入名
  if (bestScore <= 0 && q.length > 0) {
    const codeMatch = majorQuery.match(/\b(\d{6})\b/);
    const cleanName = majorQuery.replace(/\b\d{6}\b/, "").trim() || majorQuery.trim();
    const degree = inferredDegree ?? "专硕";
    const isAcademic = degree === "学硕";
    return {
      key: "generic",
      code: codeMatch?.[1] ?? (isAcademic ? "080000" : "085400"),
      name: cleanName,
      college: "相关招生学院（请核对官网目录）",
      degreeType: degree,
      duration: "3年",
      tuition: "8000~12000 元/年（以简章为准）",
      examPolitics: "101 思想政治理论",
      examEnglish: isAcademic ? "201 英语（一）" : "204 英语（二）",
      examMath: isAcademic ? "301 数学（一）" : "302 数学（二）",
      examMajor: `8xx ${cleanName}专业基础综合（请核对目标校自命题科目）`,
      retestSubjects: `${cleanName}专业综合面试 + 专业外语听说 + 专业笔试/实践考核`,
      referenceBooks: `请以目标院校研究生院官网公布的 ${cleanName} 最新参考书目为准`,
      baseRetestScore: 335,
      baseApplyAdmitRatio: "8.0:1",
      singleSubjectLine: "参照当年国家线 / 自划线",
      keywords: [],
      topicsByCategory: {
        政治: COMMON_POLITICS_TOPICS,
        英语: COMMON_ENGLISH_TOPICS,
        数学: COMMON_MATH_ONE_OR_TWO_TOPICS,
        专业课: [
          `${cleanName}核心概念与基础理论框架`,
          `${cleanName}高频考点与重点章节精讲`,
          `${cleanName}历年真题题型归类与答题模板`,
        ],
      },
    };
  }

  // 若用户指定了具体名称且与模板不完全相同，保留用户输入的 code/name 以便精准展示
  const codeMatch = majorQuery.match(/\b(\d{6})\b/);
  const cleanName = majorQuery.replace(/\b\d{6}\b/, "").trim();
  const finalDegree = inferredDegree ?? best.degreeType;
  return {
    ...best,
    code: codeMatch?.[1] ?? best.code,
    name: cleanName && cleanName.length >= 2 && bestScore < 80 ? cleanName : best.name,
    degreeType: finalDegree,
  };
}

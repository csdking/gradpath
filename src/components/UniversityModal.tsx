import { Upload, X } from "lucide-react";
import { useState } from "react";
import { generateId } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import { UniversityLogo } from "./UniversityLogo";
import {
  BADGE_COLORS,
  TARGET_LEVEL_META,
  UNIVERSITY_TAGS,
  type RegionZone,
  type TargetLevel,
  type University,
  type UniversityPolicy,
  type UniversityTag,
} from "../types/university";

interface UniversityModalProps {
  initial?: University;
  onClose: () => void;
  onSave: (univ: University) => void;
}

const EMPTY_POLICY: UniversityPolicy = {
  retestRatio: "1:1.2 ~ 1:1.4",
  scoreWeight: "初试 60% + 复试 40%",
  tuitionPolicy: "学硕 8000 元/年；专硕 10000 元/年",
  scholarshipPolicy: "学业奖学金 + 国家助学金 6000 元/年",
  dormitoryPolicy: "全日制研究生提供校内宿舍",
  transferPolicy: "优先保护一志愿",
  crossMajorPolicy: "允许相关专业跨考，需具备基础课程背景",
  englishRequirement: "无四六级硬性门槛，复试考查英文听说",
  specialNotes: "",
};

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

export function UniversityModal({ initial, onClose, onSave }: UniversityModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const [name, setName] = useState(initial?.name ?? "");
  const [shortName, setShortName] = useState(initial?.shortName ?? "");
  const [province, setProvince] = useState(initial?.province ?? "");
  const [city, setCity] = useState(initial?.city ?? "");
  const [regionZone, setRegionZone] = useState<RegionZone>(initial?.regionZone ?? "A区");
  const [tags, setTags] = useState<UniversityTag[]>(initial?.tags ?? ["双一流"]);
  const [targetLevel, setTargetLevel] = useState<TargetLevel>(initial?.targetLevel ?? "target");
  const [badgeColor, setBadgeColor] = useState(initial?.badgeColor ?? BADGE_COLORS[0]);
  const [logoUrl, setLogoUrl] = useState(initial?.logoUrl ?? "");
  const [officialUrl, setOfficialUrl] = useState(initial?.officialUrl ?? "");
  const [admissionGuideUrl, setAdmissionGuideUrl] = useState(initial?.admissionGuideUrl ?? "");
  const [policy, setPolicy] = useState<UniversityPolicy>(initial?.policy ?? EMPTY_POLICY);

  const toggleTag = (tag: UniversityTag) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleUploadLogo = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      if (file.type === "image/svg+xml") {
        setLogoUrl(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setLogoUrl(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        setLogoUrl(canvas.toDataURL("image/png"));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    onSave({
      id: initial?.id ?? generateId("univ"),
      name: name.trim(),
      shortName: (shortName.trim() || name.trim().slice(0, 2)).slice(0, 4),
      province: province.trim() || "未填",
      city: city.trim() || "未填",
      regionZone,
      tags,
      targetLevel,
      badgeColor,
      logoUrl: logoUrl.trim(),
      officialUrl: officialUrl.trim(),
      admissionGuideUrl: admissionGuideUrl.trim(),
      policy,
      majors: initial?.majors ?? [],
      updatedAt: today,
    });
  };

  const policyFields: Array<{ key: keyof UniversityPolicy; label: string; fullWidth?: boolean }> = [
    { key: "retestRatio", label: "差额复试比例" },
    { key: "scoreWeight", label: "初复试成绩占比" },
    { key: "tuitionPolicy", label: "学制与学费政策" },
    { key: "scholarshipPolicy", label: "奖助学金政策" },
    { key: "dormitoryPolicy", label: "住宿政策" },
    { key: "transferPolicy", label: "调剂与一志愿保护" },
    { key: "crossMajorPolicy", label: "跨考与同等学力要求" },
    { key: "englishRequirement", label: "外语 / 四六级要求" },
    { key: "specialNotes", label: "补充政策与个人调研备注", fullWidth: true },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-label="院校编辑"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-lg font-bold text-slate-900">
            {initial ? `编辑院校与考研政策 · ${initial.name}` : "新增目标院校"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5">
          {/* 基本信息 */}
          <div className="text-xs font-bold tracking-wider text-slate-400 uppercase">基础信息</div>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-700">院校全称 *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：浙江大学"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">简称（用于徽标展示）</label>
              <input
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="例如：浙大"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">所在省份</label>
              <input
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                placeholder="例如：浙江"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">所在城市</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="例如：杭州"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">考研分区</label>
              <select
                value={regionZone}
                onChange={(e) => setRegionZone(e.target.value as RegionZone)}
                className={inputCls}
              >
                <option value="A区">A区</option>
                <option value="B区">B区</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">志愿梯队</label>
              <select
                value={targetLevel}
                onChange={(e) => setTargetLevel(e.target.value as TargetLevel)}
                className={inputCls}
              >
                {(Object.keys(TARGET_LEVEL_META) as TargetLevel[]).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {TARGET_LEVEL_META[lvl].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">研招网官网 URL</label>
              <input
                value={officialUrl}
                onChange={(e) => setOfficialUrl(e.target.value)}
                placeholder="https://..."
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">招生简章页 URL</label>
              <input
                value={admissionGuideUrl}
                onChange={(e) => setAdmissionGuideUrl(e.target.value)}
                placeholder="https://..."
                className={inputCls}
              />
            </div>
          </div>

          {/* 标签与主题色 */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">院校层次标签</label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {UNIVERSITY_TAGS.map((tag) => {
                  const active = tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">回退徽标色</label>
              <div className="mt-1.5 flex items-center gap-2">
                {BADGE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBadgeColor(c)}
                    className={`h-6 w-6 rounded-full transition ${
                      badgeColor === c ? "ring-2 ring-slate-900 ring-offset-2" : ""
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* 校徽设置（实时预览 + 上传 + URL） */}
          <div className="mt-4 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
            <label className="block text-xs font-medium text-slate-700">
              院校校徽（支持上传 PNG/SVG 图片或粘贴校徽图片 URL）
            </label>
            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              <UniversityLogo
                name={name.trim() || "校徽预览"}
                shortName={shortName.trim() || name.trim().slice(0, 2) || "校徽"}
                logoUrl={logoUrl}
                badgeColor={badgeColor}
                size="md"
              />
              <input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://.../logo.png"
                className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                <Upload className="h-3.5 w-3.5" />
                上传校徽
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadLogo(file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl("")}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  清除
                </button>
              )}
            </div>
          </div>

          {/* 考研政策明细 */}
          <div className="mt-6 border-t border-slate-100 pt-5 text-xs font-bold tracking-wider text-slate-400 uppercase">
            考研政策全景明细
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {policyFields.map((field) => (
              <div key={field.key} className={field.fullWidth ? "sm:col-span-2" : ""}>
                <label className="text-xs font-medium text-slate-700">{field.label}</label>
                {field.fullWidth ? (
                  <textarea
                    rows={2}
                    value={policy[field.key]}
                    onChange={(e) =>
                      setPolicy((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className={inputCls}
                  />
                ) : (
                  <input
                    value={policy[field.key]}
                    onChange={(e) =>
                      setPolicy((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className={inputCls}
                  />
                )}
              </div>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              保存院校信息
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

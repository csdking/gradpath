import { Sparkles, X } from "lucide-react";
import { useState } from "react";
import { MAJOR_FORM_TEMPLATES, type MajorFormTemplate } from "../db/majorTemplates";
import { generateId } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import type { DegreeType, Major, StudyMode } from "../types/university";

interface MajorModalProps {
  universityId: string;
  initial?: Major;
  onClose: () => void;
  onSave: (major: Major) => void;
}

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none";

export function MajorModal({ universityId, initial, onClose, onSave }: MajorModalProps) {
  const layer = useModalEscape<HTMLDivElement>(onClose);
  const [college, setCollege] = useState(initial?.college ?? "");
  const [code, setCode] = useState(initial?.code ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [degreeType, setDegreeType] = useState<DegreeType>(initial?.degreeType ?? "专硕");
  const [studyMode, setStudyMode] = useState<StudyMode>(initial?.studyMode ?? "全日制");
  const [duration, setDuration] = useState(initial?.duration ?? "3年");
  const [tuition, setTuition] = useState(initial?.tuition ?? "10000 元/年");
  const [examPolitics, setExamPolitics] = useState(initial?.examPolitics ?? "101 思想政治理论");
  const [examEnglish, setExamEnglish] = useState(initial?.examEnglish ?? "204 英语（二）");
  const [examMath, setExamMath] = useState(initial?.examMath ?? "302 数学（二）");
  const [examMajor, setExamMajor] = useState(
    initial?.examMajor ?? "408 计算机学科专业基础",
  );
  const [retestSubjects, setRetestSubjects] = useState(initial?.retestSubjects ?? "");
  const [referenceBooks, setReferenceBooks] = useState(initial?.referenceBooks ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [appliedTemplateId, setAppliedTemplateId] = useState("");

  const applyTemplate = (tpl: MajorFormTemplate) => {
    setAppliedTemplateId(tpl.id);
    setCode(tpl.code);
    setName(tpl.name);
    setCollege(tpl.college);
    setDegreeType(tpl.degreeType);
    setDuration(tpl.duration);
    setTuition(tpl.tuition);
    setExamPolitics(tpl.examPolitics);
    setExamEnglish(tpl.examEnglish);
    setExamMath(tpl.examMath);
    setExamMajor(tpl.examMajor);
    setRetestSubjects(tpl.retestSubjects);
    setReferenceBooks(tpl.referenceBooks);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    onSave({
      id: initial?.id ?? generateId("major"),
      universityId,
      college: college.trim() || "未填学院",
      code: code.trim(),
      name: name.trim(),
      degreeType,
      studyMode,
      duration: duration.trim() || "3年",
      tuition: tuition.trim() || "见招生简章",
      examPolitics: examPolitics.trim(),
      examEnglish: examEnglish.trim(),
      examMath: examMath.trim(),
      examMajor: examMajor.trim(),
      retestSubjects: retestSubjects.trim(),
      referenceBooks: referenceBooks.trim(),
      notes: notes.trim(),
      stats: initial?.stats ?? [],
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div ref={layer} role="dialog" aria-modal="true" aria-label="专业编辑"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h3 className="text-lg font-bold text-slate-900">
            {initial ? `编辑专业 · ${initial.code} ${initial.name}` : "新增考研目标专业"}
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
          {!initial && (
            <div className="mb-4 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                常见考研专业一键填充模板（可再手动微调）
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {MAJOR_FORM_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      appliedTemplateId === tpl.id
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-indigo-200/80 bg-white text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-700">专业代码 *</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="例如：085404"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">专业名称 *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：计算机技术"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">招生学院</label>
              <input
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                placeholder="例如：计算机科学与技术学院"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">学位类型</label>
              <select
                value={degreeType}
                onChange={(e) => setDegreeType(e.target.value as DegreeType)}
                className={inputCls}
              >
                <option value="专硕">专硕</option>
                <option value="学硕">学硕</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">学习方式</label>
              <select
                value={studyMode}
                onChange={(e) => setStudyMode(e.target.value as StudyMode)}
                className={inputCls}
              >
                <option value="全日制">全日制</option>
                <option value="非全日制">非全日制</option>
                <option value="待核实">待核实</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">学制</label>
              <input
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">学费标准</label>
              <input
                value={tuition}
                onChange={(e) => setTuition(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4 text-xs font-bold tracking-wider text-slate-400 uppercase">
            初试与复试科目
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-700">思想政治理论</label>
              <input
                value={examPolitics}
                onChange={(e) => setExamPolitics(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">外国语</label>
              <input
                value={examEnglish}
                onChange={(e) => setExamEnglish(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">业务课一（数学/联考）</label>
              <input
                value={examMath}
                onChange={(e) => setExamMath(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">业务课二（专业课）</label>
              <input
                value={examMajor}
                onChange={(e) => setExamMajor(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">复试考核科目</label>
              <input
                value={retestSubjects}
                onChange={(e) => setRetestSubjects(e.target.value)}
                placeholder="例如：上机编程 + 专业综合面试 + 英语口语"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">参考书目与复习备注</label>
              <textarea
                rows={2}
                value={referenceBooks}
                onChange={(e) => setReferenceBooks(e.target.value)}
                placeholder="填写官方指定参考书目或核心资料..."
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">补充说明</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputCls}
              />
            </div>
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
              保存专业信息
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

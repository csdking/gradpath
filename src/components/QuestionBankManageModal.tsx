import { MathEditor, MathText } from "./MathText";
import { MediaImage } from "./MediaImage";
import { Edit3, Plus, Trash2, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { generateId } from "../db/storage";
import { useModalEscape } from "../hooks/useModalEscape";
import type { BankQuestion, QuestionBankPack, QuestionDifficulty, QuestionType } from "../types/questionBank";
import { SUBJECT_CATEGORIES, type SubjectCategory } from "../types/study";
import { ConfirmModal } from "./ConfirmModal";
import { extractChoiceLetters, keepFirstChoice } from "../utils/questionPractice";
import { compressImageToDataUrl } from "../utils/imageCompression";
import { retainImage } from "../utils/mediaStore";
import { errorMessage } from "../utils/errorMessage";

const inputClass = "mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm";
const buttonClass = "rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50";
const letter = (index: number) => String.fromCharCode(65 + index);
const optionText = (option: string) => option.replace(/^[A-Z][.．、)）]\s*/iu, "");
const judgmentOptions = ["A. 正确", "B. 错误"];
type EditorType = QuestionType | "judgment";

function editorType(question?: BankQuestion): EditorType {
  const options = question?.options?.map(optionText);
  return question?.type === "single" && options?.length === 2
    && /^(正确|对|true|√)$/i.test(options[0]) && /^(错误|错|false|×)$/i.test(options[1])
    ? "judgment"
    : question?.type ?? "single";
}

interface Props {
  pack: QuestionBankPack;
  onClose: () => void;
  onSave: (update: (pack: QuestionBankPack) => QuestionBankPack, message: string) => void;
}

export function QuestionBankManageModal({ pack, onClose, onSave }: Props) {
  const [editing, setEditing] = useState<{ question?: BankQuestion } | null>(null);
  const [deleting, setDeleting] = useState<BankQuestion | null>(null);
  const layer = useModalEscape(() => {
    if (editing) setEditing(null);
    else onClose();
  }, deleting === null);

  const save = (question: BankQuestion) => {
    const existing = editing?.question;
    const updatedAt = new Date().toISOString();
    onSave((current) => {
      if (existing && !current.questions.some(({ id }) => id === question.id)) return current;
      const questions = existing ? current.questions.map((item) => item.id === question.id ? question : item)
        : [...current.questions, question];
      return { ...current, questions, updatedAt };
    }, existing ? "已更新题目" : "已新增题目");
    setEditing(null);
  };

  if (deleting) {
    return (
      <ConfirmModal
        title="删除这道题"
        description={deleting.stem.slice(0, 100)}
        confirmText="确认删除题目"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const updatedAt = new Date().toISOString();
          onSave((current) => ({
            ...current,
            questions: current.questions.filter((question) => question.id !== deleting.id),
            updatedAt,
          }), "已删除题目");
          setDeleting(null);
        }}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/45 p-4" onClick={onClose}>
      <section ref={layer}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-bank-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 id="manage-bank-title" className="font-bold text-slate-900">
            {editing ? editing.question ? "编辑题目" : "新增题目" : "管理题目"} · {pack.title}
          </h2>
          <button type="button" aria-label="关闭题库管理" onClick={onClose}><X className="h-5 w-5 text-slate-500" /></button>
        </header>
        {editing ? (
          <QuestionForm
            initial={editing.question}
            defaultSubject={pack.subjectCategory === "通用" ? "其他" : pack.subjectCategory}
            onCancel={() => setEditing(null)}
            onSave={save}
          />
        ) : (
          <>
            <button type="button" onClick={() => setEditing({})} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white">
              <Plus className="h-4 w-4" /> 新增单题
            </button>
            <ul className="mt-4 divide-y divide-slate-100">
              {pack.questions.map((question) => (
                <li key={question.id} className="flex items-center gap-2 py-2.5">
                  <p className="min-w-0 flex-1 truncate text-sm text-slate-700"><MathText text={question.stem} /></p>
                  <button type="button" className={buttonClass} onClick={() => setEditing({ question })}>
                    <Edit3 className="mr-1 inline h-3.5 w-3.5" />编辑
                  </button>
                  <button type="button" className={buttonClass + " text-rose-700"} onClick={() => setDeleting(question)}>
                    <Trash2 className="mr-1 inline h-3.5 w-3.5" />删除
                  </button>
                </li>
              ))}
            </ul>
            {pack.questions.length === 0 && <p className="py-3 text-sm text-slate-500">这个题库还没有题目。</p>}
          </>
        )}
      </section>
    </div>
  );
}

function QuestionForm({
  initial,
  defaultSubject,
  onCancel,
  onSave,
}: {
  initial?: BankQuestion;
  defaultSubject: SubjectCategory;
  onCancel: () => void;
  onSave: (question: BankQuestion) => void;
}) {
  const [type, setType] = useState(() => editorType(initial));
  const [stem, setStem] = useState(initial?.stem ?? "");
  const [subjectCategory, setSubjectCategory] = useState(initial?.subjectCategory ?? defaultSubject);
  const [chapter, setChapter] = useState(initial?.chapter ?? "");
  const [tags, setTags] = useState(initial?.tags?.join("、") ?? "");
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>(initial?.difficulty ?? "medium");
  const [shortAnswer, setShortAnswer] = useState(initial?.type === "short" ? initial.answer : "");
  const [analysis, setAnalysis] = useState(initial?.analysis ?? "");
  const [choices, setChoices] = useState(() => {
    const answer = !initial || initial.type === "short" ? "" : extractChoiceLetters(initial.answer);
    const choices = (initial?.options?.length ? initial.options : ["", ""]).map((option, index) => ({
      id: index,
      text: optionText(option),
      correct: answer.includes(letter(index)),
    }));
    return initial?.type === "single" ? keepFirstChoice(choices) : choices;
  });
  const [nextChoiceId, setNextChoiceId] = useState(choices.length);
  const [judgmentAnswer, setJudgmentAnswer] = useState(() => {
    const answer = initial?.answer.trim().toUpperCase();
    return editorType(initial) === "judgment" && (answer === "A" || answer === "B") ? answer : "";
  });
  const [error, setError] = useState("");
  const [image, setImage] = useState(initial?.imageDataUrl);
  const [loadingImage, setLoadingImage] = useState(false);
  const imageRequest = useRef({ revision: 0, loading: false, source: initial?.imageDataUrl });
  useLayoutEffect(() => () => { imageRequest.current.revision++; }, []);

  const loadImage = async (file: Blob) => {
    const request = ++imageRequest.current.revision;
    imageRequest.current.loading = true;
    setLoadingImage(true);
    setError("");
    try {
      if (!/^image\/(?:png|jpe?g|webp|gif|bmp|heic|heif|avif)$/i.test(file.type) || file.size > 20 * 1024 * 1024) {
        throw new Error("请使用不超过 20 MiB 的位图图片");
      }
      const compressed = await compressImageToDataUrl(file, { maxWidth: 1400, quality: 0.86 });
      if (request !== imageRequest.current.revision) return;
      const stored = await retainImage(compressed);
      if (request !== imageRequest.current.revision) return;
      imageRequest.current.source = stored;
      setImage(stored);
    } catch (issue) {
      if (request === imageRequest.current.revision) setError(errorMessage("图片处理失败", issue));
    } finally {
      if (request === imageRequest.current.revision) {
        imageRequest.current.loading = false;
        setLoadingImage(false);
      }
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (imageRequest.current.loading) return;
    const selected = choices.flatMap((choice, index) => choice.correct ? [letter(index)] : []);
    const answer = type === "short" ? shortAnswer.trim() : type === "judgment" ? judgmentAnswer : selected.join("");
    if (!stem.trim() || !chapter.trim() || !answer) {
      setError("请填写题干、章节和标准答案。");
      return;
    }
    if ((type === "single" || type === "multiple") && (choices.length < 2
      || choices.some((choice) => !choice.text.trim()) || (type === "single" && selected.length !== 1)
      || (type === "multiple" && selected.length < 2))) {
      setError("请填写至少两个有效选项，并为单选题选一个答案、多选题选至少两个答案。");
      return;
    }
    onSave({
      ...initial,
      id: initial?.id ?? generateId("q"),
      type: type === "judgment" ? "single" : type,
      stem: stem.trim(),
      subjectCategory,
      chapter: chapter.trim(),
      tags: [...new Set(tags.split(/[、,，\n]/).map((tag) => tag.trim()).filter(Boolean))],
      difficulty,
      answer,
      analysis: analysis.trim(),
      imageDataUrl: imageRequest.current.source,
      options: type === "short" ? undefined : type === "judgment" ? judgmentOptions
        : choices.map((choice, index) => `${letter(index)}. ${choice.text.trim()}`),
    });
  };

  return (
    <form className="space-y-3 text-sm text-slate-700" onSubmit={submit} onPaste={(event) => {
      const imageFile = Array.from(event.clipboardData.items).find((item) => item.type.startsWith("image/"))?.getAsFile();
      if (!imageFile) return;
      event.preventDefault();
      void loadImage(imageFile);
    }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>题型
          <select className={inputClass} value={type} onChange={(event) => {
            const nextType = event.target.value as EditorType;
            setType(nextType);
            if (nextType === "single") setChoices(keepFirstChoice);
          }}>
            <option value="single">单选题</option><option value="multiple">多选题</option>
            <option value="judgment">判断题</option><option value="short">简答题</option>
          </select>
        </label>
        <label>科目
          <select className={inputClass} value={subjectCategory} onChange={(event) => setSubjectCategory(event.target.value as SubjectCategory)}>
            {SUBJECT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        <label>难度
          <select className={inputClass} value={difficulty} onChange={(event) => setDifficulty(event.target.value as QuestionDifficulty)}>
            <option value="easy">基础</option><option value="medium">中等</option><option value="hard">拔高</option>
          </select>
        </label>
      </div>
      <div>题干<MathEditor aria-label="题干" required rows={3} className={inputClass} value={stem} onValue={setStem} /></div>
      <div className="space-y-2">
        {image && <MediaImage source={image} alt="题目截图" className="max-h-48 rounded-lg border border-slate-200 object-contain" />}
        <label className="block">题目图片（也可粘贴）
          <input type="file" accept="image/*" className={inputClass} onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void loadImage(file);
          }} />
        </label>
        {(image || loadingImage) && <button type="button" className={buttonClass} onClick={() => {
          imageRequest.current = { revision: imageRequest.current.revision + 1, loading: false, source: undefined };
          setLoadingImage(false);
          setImage(undefined);
          setError("");
        }}>移除图片</button>}
        {loadingImage && <p role="status" className="text-xs text-slate-500">图片处理中…</p>}
      </div>
      {type === "short" ? (
        <div>标准答案<MathEditor aria-label="标准答案" required rows={2} className={inputClass} value={shortAnswer} onValue={setShortAnswer} /></div>
      ) : type === "judgment" ? (
        <label className="block">标准答案
          <select required className={inputClass} value={judgmentAnswer} onChange={(event) => setJudgmentAnswer(event.target.value)}>
            <option value="">请选择</option><option value="A">正确</option><option value="B">错误</option>
          </select>
        </label>
      ) : (
        <fieldset className="space-y-2">
          <legend>选项与标准答案</legend>
          {choices.map((choice, index) => (
            <div key={choice.id} className="flex items-center gap-2">
              <input aria-label={`选项 ${letter(index)} 为正确答案`} type={type === "single" ? "radio" : "checkbox"} name="correct-option"
                checked={choice.correct} onChange={(event) => {
                  const checked = event.target.checked;
                  setChoices(choices.map((item) => item.id === choice.id
                    ? { ...item, correct: checked }
                    : type === "single" ? { ...item, correct: false } : item));
                }} />
              <div className="min-w-0 flex-1"><MathEditor aria-label={`选项 ${letter(index)}`} required rows={1} value={choice.text} className={inputClass}
                onValue={(text) => setChoices(choices.map((item) => item.id === choice.id ? { ...item, text } : item))} /></div>
              <button type="button" className={buttonClass} aria-label={`移除选项 ${letter(index)}`} disabled={choices.length <= 2}
                onClick={() => setChoices(choices.filter((item) => item.id !== choice.id))}>移除</button>
            </div>
          ))}
          {choices.length < 26 && <button type="button" className={buttonClass} onClick={() => {
            setChoices([...choices, { id: nextChoiceId, text: "", correct: false }]);
            setNextChoiceId(nextChoiceId + 1);
          }}>添加选项</button>}
        </fieldset>
      )}
      <div>解析<MathEditor aria-label="解析" rows={2} className={inputClass} value={analysis} onValue={setAnalysis} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>章节<input required className={inputClass} value={chapter} onChange={(event) => setChapter(event.target.value)} /></label>
        <label>知识点标签<input className={inputClass} placeholder="用逗号分隔" value={tags} onChange={(event) => setTags(event.target.value)} /></label>
      </div>
      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={buttonClass} onClick={onCancel}>取消</button>
        <button type="submit" disabled={loadingImage} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">保存题目</button>
      </div>
    </form>
  );
}

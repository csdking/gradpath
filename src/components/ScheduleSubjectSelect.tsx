import { examSubjectLabel } from "../utils/examScheme";
import type { SubjectItem } from "../types/study";

export function ScheduleSubjectSelect<T extends string>({
  categories, subjects, value, onChange, className,
}: {
  categories: readonly T[];
  subjects: SubjectItem[];
  value: { subjectCategory: T; subjectId?: string };
  onChange: (value: { subjectCategory: T; subjectId?: string }) => void;
  className: string;
}) {
  const actual = subjects.flatMap((subject) => {
    const category = categories.find((item) => item === subject.category);
    return category ? [{ subject, category }] : [];
  });
  const selected = actual.find(({ subject }) => subject.id === value.subjectId && subject.category === value.subjectCategory);
  return (
    <select aria-label="所属科目" className={className}
      value={selected ? "subject:" + selected.subject.id : value.subjectCategory}
      onChange={(event) => {
        const next = event.target.value;
        const specific = actual.find(({ subject }) => "subject:" + subject.id === next);
        if (specific) {
          onChange({ subjectCategory: specific.category, subjectId: specific.subject.id });
          return;
        }
        const category = categories.find((item) => item === next);
        if (category) onChange({ subjectCategory: category });
      }}>
      {actual.length > 0 && (
        <optgroup label="当前考试科目">
          {actual.map(({ subject }) => <option key={subject.id} value={"subject:" + subject.id}>
            {examSubjectLabel(subject)}
          </option>)}
        </optgroup>
      )}
      <optgroup label="通用分类">
        {categories.map((category) => <option key={category} value={category}>{category}</option>)}
      </optgroup>
    </select>
  );
}

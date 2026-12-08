import type { SubjectItem } from "../types/study";

export function renameSubjectTopic(subject: SubjectItem, topicId: string, draft: string): SubjectItem {
  const title = draft.trim();
  const topic = subject.topics.find((item) => item.id === topicId);
  if (!title || !topic || topic.title === title) return subject;

  return {
    ...subject,
    topics: subject.topics.map((item) => item.id === topicId ? { ...item, title } : item),
  };
}

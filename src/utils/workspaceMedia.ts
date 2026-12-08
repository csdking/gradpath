import type { StudyState } from "../types/study";
import { resolveImage, restorePortableImage, retainImage } from "./mediaStore";

type ImageOwner = { imageDataUrl?: string };
type StudyImages = Pick<StudyState, "mistakes" | "questionBanks">;

async function transformStudyMedia<T extends StudyImages>(study: T, convert: (source: string) => Promise<string>): Promise<T> {
  const seen = new Map<string, string>();
  const transform = async <Item extends ImageOwner>(item: Item): Promise<Item> => {
    const source = item.imageDataUrl;
    if (!source) return item;
    const converted = seen.get(source) ?? await convert(source);
    seen.set(source, converted);
    return converted === source ? item : { ...item, imageDataUrl: converted };
  };
  let changed = false;
  const mistakes: T["mistakes"] = [];
  for (const mistake of study.mistakes) {
    const item = await transform(mistake);
    const snapshot = item.sourceQuestionSnapshot;
    const updated = snapshot && await transform(snapshot);
    const result = updated === snapshot ? item : { ...item, sourceQuestionSnapshot: updated };
    changed ||= result !== mistake;
    mistakes.push(result);
  }
  const questionBanks: T["questionBanks"] = [];
  for (const bank of study.questionBanks) {
    const questions = [];
    let bankChanged = false;
    for (const question of bank.questions) {
      const result = await transform(question);
      bankChanged ||= result !== question;
      questions.push(result);
    }
    changed ||= bankChanged;
    questionBanks.push(bankChanged ? { ...bank, questions } : bank);
  }
  return changed ? { ...study, mistakes, questionBanks } : study;
}

export function externalizeStudyMedia<T extends StudyImages>(study: T): Promise<T> {
  return transformStudyMedia(study, (source) => /^data:image\//i.test(source)
    ? retainImage(source).catch(() => source) : Promise.resolve(source));
}

// Embed validated originals in the existing backup shape so older clients can still read it.
export const makeWorkspaceMediaPortable = <T extends StudyImages>(study: T) =>
  transformStudyMedia(study, (source) => resolveImage(source, true));

export const restoreWorkspaceMedia = <T extends StudyImages>(study: T) =>
  transformStudyMedia(study, restorePortableImage);

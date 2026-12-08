/**
 * The Spanish a reviewer is working on in the TranslationPanel, before saving.
 *
 * A draft is "confirmed" when it was made or edited for the English text as it
 * is now. Only confirmed drafts are saved as current; an untouched draft whose
 * English changed stays outdated, so the client keeps seeing English for it.
 */
import {
  hashText,
  type StoredTranslation,
  type TranslatableText,
  type TranslationEntry,
  type TranslationState,
} from '../../../lib/proposalTranslation.ts';
import type { TextToTranslate } from '../store.ts';

export interface Draft {
  text: string;
  confirmed: boolean;
}

export type Drafts = Record<string, Draft>;

const MAX_TEXTS_PER_REQUEST = 8;
const MAX_CHARACTERS_PER_REQUEST = 8_000;

const EMPTY_DRAFT: Draft = { text: '', confirmed: false };

function savedEntry(text: TranslatableText, translations: Array<StoredTranslation | null>): TranslationEntry | null {
  for (const translation of translations) {
    const entry = translation?.entries?.[text.key];
    if (entry?.text) return entry;
  }
  return null;
}

/** `translations` are tried in order: the document's own Spanish, then one it inherits. */
export function draftsFrom(texts: TranslatableText[], translations: Array<StoredTranslation | null>): Drafts {
  return Object.fromEntries(
    texts.map((text) => {
      const entry = savedEntry(text, translations);
      const draft = entry ? { text: entry.text, confirmed: entry.sourceHash === hashText(text.text) } : EMPTY_DRAFT;
      return [text.key, draft];
    }),
  );
}

export function draftState(draft: Draft | undefined): TranslationState {
  if (!draft || draft.text.trim() === '') return 'missing';
  return draft.confirmed ? 'translated' : 'outdated';
}

export function pendingTexts(texts: TranslatableText[], drafts: Drafts): TranslatableText[] {
  return texts.filter((text) => draftState(drafts[text.key]) !== 'translated');
}

/** True when two sets of texts would get exactly the same translation. */
export function sameTexts(first: TranslatableText[], second: TranslatableText[]): boolean {
  const signature = (texts: TranslatableText[]) => JSON.stringify(texts.map(({ key, text }) => [key, text]));
  return signature(first) === signature(second);
}

/** Groups texts into requests small enough for one reliable answer from the model. */
export function translationBatches(texts: TranslatableText[]): TextToTranslate[][] {
  const batches: TextToTranslate[][] = [];
  let batch: TextToTranslate[] = [];
  let characters = 0;
  for (const { key, kind, text } of texts) {
    const full = batch.length >= MAX_TEXTS_PER_REQUEST || characters + text.length > MAX_CHARACTERS_PER_REQUEST;
    if (batch.length > 0 && full) {
      batches.push(batch);
      batch = [];
      characters = 0;
    }
    batch.push({ key, kind, text });
    characters += text.length;
  }
  return batch.length > 0 ? [...batches, batch] : batches;
}

export function translationToSave(
  texts: TranslatableText[],
  drafts: Drafts,
  saved: StoredTranslation | null,
  now: Date,
): StoredTranslation {
  const entries: Record<string, TranslationEntry> = {};
  for (const text of texts) {
    const draft = drafts[text.key];
    const state = draftState(draft);
    if (state === 'translated') entries[text.key] = { text: draft.text, sourceHash: hashText(text.text) };
    if (state === 'outdated' && saved?.entries?.[text.key]) entries[text.key] = saved.entries[text.key];
  }
  return { entries, updatedAt: now.toISOString() };
}

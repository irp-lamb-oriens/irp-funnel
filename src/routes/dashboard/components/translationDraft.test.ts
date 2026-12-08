import { describe, expect, it } from 'vitest';
import { hashText, type StoredTranslation, type TranslatableText } from '../../../lib/proposalTranslation.ts';
import { draftsFrom, draftState, pendingTexts, sameTexts, translationBatches, translationToSave } from './translationDraft.ts';

const text = (key: string, english: string): TranslatableText => ({ key, kind: 'plain', text: english, label: key });
const entry = (english: string, spanish: string) => ({ text: spanish, sourceHash: hashText(english) });

const TEXTS = [text('title', 'Move to Costa Rica'), text('group__g1__title', '20ft container'), text('group__g2__title', 'Insurance')];
const SAVED: StoredTranslation = {
  entries: {
    title: entry('Move to Costa Rica', 'Mudanza a Costa Rica'),
    group__g1__title: entry('40ft container', 'Contenedor de 40 pies'),
  },
};
const NOW = new Date('2026-12-07T18:00:00.000Z');

describe('translation drafts', () => {
  it('starts from the saved Spanish and knows which texts changed in English since', () => {
    const drafts = draftsFrom(TEXTS, [SAVED]);

    expect(TEXTS.map((each) => draftState(drafts[each.key]))).toEqual(['translated', 'outdated', 'missing']);
    expect(pendingTexts(TEXTS, drafts).map((each) => each.key)).toEqual(['group__g1__title', 'group__g2__title']);
  });

  it('falls back to inherited Spanish for texts the document has none for', () => {
    const inherited: StoredTranslation = { entries: { group__g2__title: entry('Insurance', 'Seguro') } };
    const drafts = draftsFrom(TEXTS, [SAVED, inherited]);

    expect(drafts.group__g2__title).toEqual({ text: 'Seguro', confirmed: true });
  });

  it('saves a reviewed draft as current and leaves an untouched outdated one outdated', () => {
    const drafts = { ...draftsFrom(TEXTS, [SAVED]), group__g2__title: { text: 'Seguro', confirmed: true } };

    expect(translationToSave(TEXTS, drafts, SAVED, NOW)).toEqual({
      updatedAt: '2026-12-07T18:00:00.000Z',
      entries: {
        title: entry('Move to Costa Rica', 'Mudanza a Costa Rica'),
        group__g1__title: entry('40ft container', 'Contenedor de 40 pies'),
        group__g2__title: entry('Insurance', 'Seguro'),
      },
    });
  });

  it('drops the Spanish of texts that no longer exist', () => {
    const withoutOptions = [TEXTS[0]];

    expect(Object.keys(translationToSave(withoutOptions, draftsFrom(withoutOptions, [SAVED]), SAVED, NOW).entries)).toEqual(['title']);
  });

  it('treats texts as unchanged when only their labels or order of fields differ', () => {
    const relabelled = TEXTS.map((each) => ({ label: 'other', kind: each.kind, text: each.text, key: each.key }));

    expect(sameTexts(TEXTS, relabelled)).toBe(true);
    expect(sameTexts(TEXTS, [text('title', 'Move to Panama'), ...TEXTS.slice(1)])).toBe(false);
  });

  it('splits a long document into several requests and keeps every text', () => {
    const long = Array.from({ length: 20 }, (_, index) => text(`block__b${index}`, 'x'.repeat(3_000)));
    const batches = translationBatches(long);

    expect(batches.flat().map((each) => each.key)).toEqual(long.map((each) => each.key));
    expect(batches.every((batch) => batch.length <= 8 && batch.reduce((sum, each) => sum + each.text.length, 0) <= 8_000)).toBe(true);
    expect(translationBatches([])).toEqual([]);
  });
});

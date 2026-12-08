import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  blockTexts,
  hashText,
  localizeBlocks,
  localizeQuote,
  parseClientLanguage,
  quoteTexts,
  sectionLabel,
  translationState,
  type StoredTranslation,
} from './proposalTranslation.ts';

const SERVER_COPY = resolve(process.cwd(), '../irp-funnel-server/helper/proposalTranslation.ts');
const withoutMirrorNote = (path: string) =>
  readFileSync(path, 'utf8').split('\n').filter((line) => !line.includes('Mirrored in')).join('\n');

const entry = (english: string, spanish: string) => ({ text: spanish, sourceHash: hashText(english) });
const translationFor = (entries: StoredTranslation['entries']): StoredTranslation => ({ entries });

const quoteWithOptions = {
  title: 'Move to Costa Rica',
  clientDescription: 'Door to door.',
  lineGroups: [
    { groupId: 'g1', role: 'required', title: '20ft container', description: 'Shared space', lineItems: [{ lineId: 'l1', label: 'Freight' }] },
    { groupId: 'g2', role: 'optional', title: 'Insurance', description: null, lineItems: [] },
  ],
  lineItems: [{ lineId: 'l1', label: 'Freight' }],
};

describe('proposal translation', () => {
  it.skipIf(!existsSync(SERVER_COPY))('is the same file as the server copy', () => {
    expect(withoutMirrorNote('src/lib/proposalTranslation.ts')).toBe(withoutMirrorNote(SERVER_COPY));
  });

  it('reads the client language as English unless the record says Spanish', () => {
    expect(['es', ' Spanish ', 'español'].map(parseClientLanguage)).toEqual(['es', 'es', 'es']);
    expect([undefined, null, '', 'English', 'fr'].map(parseClientLanguage)).toEqual(['en', 'en', 'en', 'en', 'en']);
  });

  it('offers the options of a quote for translation, never their lines', () => {
    expect(quoteTexts(quoteWithOptions).map((text) => text.key)).toEqual([
      'title',
      'clientDescription',
      'group__g1__title',
      'group__g1__description',
      'group__g2__title',
    ]);
  });

  it('offers each tab name once and only the blocks shown as text', () => {
    const blocks = [
      { id: 'b1', type: 'html', html: '<p>Hello</p>', section: 'Welcome' },
      { id: 'b2', type: 'quoteTable', html: null, section: 'Welcome' },
      { id: 'b3', type: 'image', html: '<img src="x">', section: null },
    ];
    expect(blockTexts(blocks).map((text) => text.text)).toEqual(['Welcome', '<p>Hello</p>']);
  });

  it('shows Spanish only while the English text is unchanged', () => {
    const translations = { es: translationFor({
      title: entry('Move to Costa Rica', 'Mudanza a Costa Rica'),
      group__g1__title: entry('40ft container', 'Contenedor de 40 pies'),
    }) };
    const spanish = localizeQuote({ ...quoteWithOptions, translations }, 'es');

    expect(spanish.title).toBe('Mudanza a Costa Rica');
    expect(spanish.lineGroups[0].title).toBe('20ft container');
    expect(translationState({ key: 'group__g1__title', text: '20ft container' }, translations.es)).toBe('outdated');
    expect(translationState({ key: 'clientDescription', text: 'Door to door.' }, translations.es)).toBe('missing');
  });

  it('prefers the Spanish made for one client over the shared template', () => {
    const blocks = [{ id: 'b1', type: 'html', html: '<p>Hi Ana</p>', section: 'Welcome' }, { id: 'b2', type: 'html', html: '<p>Terms</p>', section: 'Welcome' }];
    const own = translationFor({ block__b1: entry('<p>Hi Ana</p>', '<p>Hola Ana</p>') });
    const shared = translationFor({
      block__b1: entry('<p>Hi</p>', '<p>Hola</p>'),
      block__b2: entry('<p>Terms</p>', '<p>Términos</p>'),
      [`section__${hashText('Welcome')}`]: entry('Welcome', 'Bienvenida'),
    });

    expect(localizeBlocks(blocks, [own, shared], 'es').map((block) => block.html)).toEqual(['<p>Hola Ana</p>', '<p>Términos</p>']);
    expect(localizeBlocks(blocks, [own, shared], 'en')).toBe(blocks);
    expect(sectionLabel('Welcome', [own, shared], 'es')).toBe('Bienvenida');
  });
});

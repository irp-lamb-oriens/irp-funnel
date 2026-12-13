import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashText, type StoredTranslation, type TranslatableText } from '../../../lib/proposalTranslation.ts';
import TranslationPanel from './TranslationPanel.svelte';
import { translateTexts } from '../store.ts';
import { createLeaseSession } from '../translationLease.ts';
import { noteLeaseBroadcast, translationLeaseHolders } from '../translationLeaseHolders.ts';

vi.mock('../store.ts', async () => {
  const { writable } = await import('svelte/store');
  return { translateTexts: vi.fn(), authEmail: writable('luis@irp') };
});
vi.mock('../translationLease.ts', () => ({ createLeaseSession: vi.fn() }));

const LOCK_KEY = 'quote:c1:q1';
const lease = { ensure: vi.fn(), end: vi.fn() };

const TEXTS: TranslatableText[] = [
  { key: 'title', kind: 'plain', text: 'Move to Costa Rica', label: 'Quote title' },
  { key: 'group__g1__title', kind: 'plain', text: '20ft container', label: 'Option name' },
];
const SAVED: StoredTranslation = {
  entries: { title: { text: 'Mudanza a Costa Rica', sourceHash: hashText('Move to Costa Rica') } },
};

const modelAnswers = (translations: Record<string, string>, failed: string[] = []) =>
  vi.mocked(translateTexts).mockResolvedValue({ translations, failed });

describe('TranslationPanel', () => {
  beforeEach(() => {
    vi.mocked(translateTexts).mockReset();
    lease.ensure.mockReset().mockResolvedValue('lease-1');
    lease.end.mockReset().mockResolvedValue(undefined);
    vi.mocked(createLeaseSession).mockReturnValue(lease);
    translationLeaseHolders.set({});
  });

  it('translates only the texts without current Spanish and saves what the reviewer leaves', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    modelAnswers({ group__g1__title: 'Contenedor de 20 pies' });
    render(TranslationPanel, { props: { lockKey: LOCK_KEY, texts: TEXTS, saved: SAVED, save } });

    expect(screen.getByText('1 of 2 texts still show in English')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Spanish version' })).toBeDisabled();

    await fireEvent.click(screen.getByRole('button', { name: 'Translate 1 text' }));
    await waitFor(() => expect(screen.getByLabelText('Spanish for Option name')).toHaveValue('Contenedor de 20 pies'));
    expect(translateTexts).toHaveBeenCalledWith([{ key: 'group__g1__title', kind: 'plain', text: '20ft container' }]);
    expect(save).not.toHaveBeenCalled();

    await fireEvent.input(screen.getByLabelText('Spanish for Option name'), { target: { value: 'Contenedor de 20 pies (compartido)' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save Spanish version' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][1]).toBe('lease-1');
    expect(save.mock.calls[0][0].entries).toEqual({
      title: SAVED.entries.title,
      group__g1__title: { text: 'Contenedor de 20 pies (compartido)', sourceHash: hashText('20ft container') },
    });
    expect(screen.getByText('Spanish version saved.')).toBeInTheDocument();
    expect(createLeaseSession).toHaveBeenCalledWith(LOCK_KEY);
    expect(lease.end).toHaveBeenCalled();
  });

  it('does not translate while someone else holds the lease, and says who', async () => {
    lease.ensure.mockRejectedValue(new Error('ana@irp is editing this Spanish version. Try again when they finish.'));
    render(TranslationPanel, { props: { lockKey: LOCK_KEY, texts: TEXTS, saved: SAVED, save: vi.fn() } });

    await fireEvent.click(screen.getByRole('button', { name: 'Translate 1 text' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('ana@irp is editing this Spanish version');
    expect(translateTexts).not.toHaveBeenCalled();
  });

  it('shows who is editing and holds translating and saving until they finish', async () => {
    render(TranslationPanel, { props: { lockKey: LOCK_KEY, texts: TEXTS, saved: SAVED, save: vi.fn() } });

    noteLeaseBroadcast({ key: LOCK_KEY, holder: 'ana@irp', expiresAt: Date.now() + 60_000 });

    expect(await screen.findByText(/ana@irp is editing this Spanish version/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Translate 1 text' })).toBeDisabled();

    noteLeaseBroadcast({ key: LOCK_KEY, holder: null, expiresAt: null });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Translate 1 text' })).toBeEnabled());
  });

  it('does not show my own lease as someone else editing', async () => {
    render(TranslationPanel, { props: { lockKey: LOCK_KEY, texts: TEXTS, saved: SAVED, save: vi.fn() } });

    noteLeaseBroadcast({ key: LOCK_KEY, holder: 'luis@irp', expiresAt: Date.now() + 60_000 });

    await waitFor(() => expect(screen.queryByText(/is editing this Spanish version/)).not.toBeInTheDocument());
  });

  it('says which texts the model could not translate so they are written by hand', async () => {
    modelAnswers({}, ['group__g1__title']);
    render(TranslationPanel, { props: { lockKey: LOCK_KEY, texts: TEXTS, saved: SAVED, save: vi.fn() } });

    await fireEvent.click(screen.getByRole('button', { name: 'Translate 1 text' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('1 text could not be translated automatically');
    expect(screen.getByLabelText('Spanish for Option name')).toHaveValue('');
  });

  it('warns when a Spanish-language client would get texts in English', () => {
    render(TranslationPanel, { props: { lockKey: LOCK_KEY, texts: TEXTS, saved: SAVED, save: vi.fn(), clientReadsSpanish: true } });

    expect(screen.getByRole('alert')).toHaveTextContent('This client reads Spanish. 1 text would reach them in English.');
  });

  it('offers nothing to translate while the English is not saved', () => {
    render(TranslationPanel, {
      props: { lockKey: LOCK_KEY, texts: TEXTS, saved: SAVED, save: vi.fn(), blockedReason: 'Save your changes first. The Spanish is made from the saved quote.' },
    });

    expect(screen.getByText('Save your changes first. The Spanish is made from the saved quote.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Translate/ })).not.toBeInTheDocument();
  });
});

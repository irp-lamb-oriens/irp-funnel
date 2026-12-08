import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it } from 'vitest';
import { hashText, localizeBlocks, localizeQuote, type StoredTranslation } from '../../../lib/proposalTranslation.ts';
import BlockRenderer from './BlockRenderer.svelte';
import LanguageToggle from './LanguageToggle.svelte';
import { project, templateTranslation } from './store.ts';

const entry = (english: string, spanish: string) => ({ text: spanish, sourceHash: hashText(english) });

const BLOCKS = [
  { id: 'b1', type: 'html', html: '<p>Welcome to your proposal</p>', data: null, section: null },
  { id: 'b2', type: 'quoteTable', html: null, data: null, section: null },
  { id: 'b3', type: 'accept', html: null, data: null, section: null },
] as any[];

const SPANISH: StoredTranslation = {
  entries: {
    block__b1: entry('<p>Welcome to your proposal</p>', '<p>Bienvenido a su propuesta</p>'),
    group__g1__title: entry('20ft container', 'Contenedor de 20 pies'),
  },
};

const QUOTE = {
  quoteId: 'q1',
  title: 'Move to Costa Rica',
  status: 'sent_to_client',
  currency: 'USD',
  lineItems: [],
  lineGroups: [
    { groupId: 'g1', role: 'required', title: '20ft container', description: null, lineItems: [{ lineId: 'l1', label: 'Freight', clientPrice: 9000, currency: 'USD' }] },
    { groupId: 'g2', role: 'required', title: '40ft container', description: null, lineItems: [{ lineId: 'l2', label: 'Freight', clientPrice: 13000, currency: 'USD' }] },
  ],
  translations: { es: SPANISH },
} as any;

function showProposal(language: 'en' | 'es') {
  return render(BlockRenderer, {
    props: {
      blocks: localizeBlocks(BLOCKS, [SPANISH], language),
      quote: localizeQuote(QUOTE, language),
      accepted: false,
      accepting: false,
      acceptError: '',
    },
  });
}

describe('the proposal a client reads', () => {
  beforeEach(() => {
    localStorage.clear();
    templateTranslation.set(null);
  });

  it('is in Spanish when the client record says Spanish', () => {
    project.set({ id: 'p1', preferredLanguage: 'Spanish' });
    showProposal('es');

    expect(screen.getByText('Bienvenido a su propuesta')).toBeInTheDocument();
    expect(screen.getByText('Elija su paquete')).toBeInTheDocument();
    expect(screen.getByText('Contenedor de 20 pies')).toBeInTheDocument();
    expect(screen.getByText('Total seleccionado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '✅ Aceptar cotización' })).toBeInTheDocument();
    expect(screen.queryByText('Choose your package')).not.toBeInTheDocument();
  });

  it('keeps a text without Spanish in English, and the prices as they are', () => {
    project.set({ id: 'p1', preferredLanguage: 'Spanish' });
    showProposal('es');

    expect(screen.getByText('40ft container')).toBeInTheDocument();
    expect(screen.getByText('$9,000.00 USD')).toBeInTheDocument();
    expect(screen.getByText('$13,000.00 USD')).toBeInTheDocument();
  });

  it('is in English when the record does not say Spanish', () => {
    project.set({ id: 'p1', preferredLanguage: null });
    showProposal('en');

    expect(screen.getByText('Welcome to your proposal')).toBeInTheDocument();
    expect(screen.getByText('Choose your package')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '✅ Accept quote' })).toBeInTheDocument();
  });
});

describe('the EN/ES button', () => {
  beforeEach(() => {
    localStorage.clear();
    templateTranslation.set(null);
  });

  it('is not offered when there is no Spanish to switch to', () => {
    project.set({ id: 'p1', preferredLanguage: null });
    render(LanguageToggle, { props: { projectId: 'p1' } });

    expect(screen.queryByRole('button', { name: 'ES' })).not.toBeInTheDocument();
  });

  it('lets a Spanish-language client switch to the English original and back', async () => {
    project.set({ id: 'p1', preferredLanguage: 'Spanish' });
    render(LanguageToggle, { props: { projectId: 'p1' } });
    showProposal('es');

    expect(screen.getByRole('button', { name: 'ES' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Elija su paquete')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByText('Choose your package')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'ES' }));
    expect(screen.getByText('Elija su paquete')).toBeInTheDocument();
  });

  it('is offered to an English-language client once the template has Spanish', () => {
    project.set({ id: 'another-client', preferredLanguage: null });
    templateTranslation.set(SPANISH);
    render(LanguageToggle, { props: { projectId: 'another-client' } });

    expect(screen.getByRole('button', { name: 'ES' })).toHaveAttribute('aria-pressed', 'false');
  });
});

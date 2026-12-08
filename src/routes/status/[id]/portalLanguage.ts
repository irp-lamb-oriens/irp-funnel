/**
 * The language the proposal is shown in on the status page.
 *
 * It starts as the language on the client's record. The EN/ES button changes
 * it for this client in this browser only; the record is not touched.
 */
import { derived, writable } from 'svelte/store';
import {
  localizeBlocks,
  parseClientLanguage,
  sectionLabel,
  type Language,
  type StoredTranslation,
} from '../../../lib/proposalTranslation.ts';
import { PROPOSAL_STRINGS } from '../../../lib/proposalStrings.ts';
import { effectiveTemplateBlocks, project, proposalOverrides, selectedTemplateId, templateTranslation } from './store.ts';

const STORAGE_KEY = 'irp_portal_language';

type ChoiceByProject = Record<string, Language>;

function readChoices(): ChoiceByProject {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return stored && typeof stored === 'object' ? stored : {};
  } catch {
    return {};
  }
}

const choices = writable<ChoiceByProject>(readChoices());

export const recordLanguage = derived(project, ($project): Language => parseClientLanguage($project?.preferredLanguage));

export const portalLanguage = derived(
  [choices, project, recordLanguage],
  ([$choices, $project, $recordLanguage]): Language => $choices[$project?.id] ?? $recordLanguage,
);

export const proposalStrings = derived(portalLanguage, ($language) => PROPOSAL_STRINGS[$language]);

export function choosePortalLanguage(projectId: string, language: Language): void {
  choices.update((current) => {
    const next = { ...current, [projectId]: language };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private browsing: the choice lasts for this visit only.
    }
    return next;
  });
}

/** The client's own Spanish first, then the shared template's. */
export const proposalTranslations = derived(
  [proposalOverrides, selectedTemplateId, templateTranslation],
  ([$overrides, $templateId, $templateTranslation]): Array<StoredTranslation | null> => [
    ($templateId ? $overrides[$templateId]?.translations?.es : null) ?? null,
    $templateTranslation,
  ],
);

export const localizedTemplateBlocks = derived(
  [effectiveTemplateBlocks, proposalTranslations, portalLanguage],
  ([$blocks, $translations, $language]) => localizeBlocks($blocks, $translations, $language),
);

export const sectionLabelOf = derived(
  [proposalTranslations, portalLanguage],
  ([$translations, $language]) => (section: string) => sectionLabel(section, $translations, $language),
);

const quoteHasSpanish = writable(false);

/** QuoteView reports whether the quote on screen has a Spanish version. */
export function reportQuoteSpanish(available: boolean): void {
  quoteHasSpanish.set(available);
}

const hasEntries = (translation: StoredTranslation | null) => Object.keys(translation?.entries ?? {}).length > 0;

/** The EN/ES button is offered only when there is Spanish to switch to. */
export const languageChoiceOffered = derived(
  [recordLanguage, proposalTranslations, quoteHasSpanish],
  ([$recordLanguage, $translations, $quoteHasSpanish]) =>
    $recordLanguage === 'es' || $quoteHasSpanish || $translations.some(hasEntries),
);

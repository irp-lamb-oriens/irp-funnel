/**
 * The Spanish version of the texts a client reads in a proposal: the quote
 * (title, options, description) and the proposal document (blocks, tab names).
 *
 * A translation is stored next to the English text it was made from, as
 * `translations.es.entries[key] = { text, sourceHash }`. It is shown only while
 * the English text still has that hash; after an edit in English the client
 * sees English for that text until it is translated again.
 *
 * Mirrored in irp-funnel-server/helper/proposalTranslation.ts. Keep both identical.
 */

export type Language = "en" | "es";
export type TextKind = "html" | "markdown" | "plain";
export type TranslationState = "translated" | "outdated" | "missing";

export interface TranslatableText {
  key: string;
  kind: TextKind;
  text: string;
  label: string;
}

export interface TranslationEntry {
  text: string;
  sourceHash: string;
}

export interface StoredTranslation {
  entries: Record<string, TranslationEntry>;
  updatedAt?: string;
  updatedBy?: string;
}

export interface Translations {
  es?: StoredTranslation;
}

type Source = Pick<TranslatableText, "key" | "text">;
type MaybeTranslation = StoredTranslation | null | undefined;

const SPANISH_NAMES = new Set(["es", "spanish", "español", "espanol"]);
const BLOCK_TYPES_SHOWN_AS_HTML = new Set(["html", "heading", "banner", "accordion"]);
const MAX_ENTRIES = 500;
const MAX_ENTRY_LENGTH = 200_000;

export function parseClientLanguage(value: unknown): Language {
  return SPANISH_NAMES.has(String(value ?? "").trim().toLowerCase()) ? "es" : "en";
}

export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function listOf(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

const sectionKey = (section: string) => `section__${hashText(section)}`;
const blockKey = (blockId: string) => `block__${blockId}`;
const groupKey = (groupId: string, field: "title" | "description") => `group__${groupId}__${field}`;
const lineKey = (lineId: string, field: "label" | "notes") => `line__${lineId}__${field}`;

export function blockTexts(blocks: unknown): TranslatableText[] {
  const texts: TranslatableText[] = [];
  const sections = new Set<string>();
  listOf(blocks).forEach((block, index) => {
    if (hasText(block?.section) && !sections.has(block.section)) {
      sections.add(block.section);
      texts.push({ key: sectionKey(block.section), kind: "plain", text: block.section, label: "Tab name" });
    }
    if (hasText(block?.html) && BLOCK_TYPES_SHOWN_AS_HTML.has(block.type)) {
      const place = hasText(block.section) ? block.section : "Document";
      texts.push({ key: blockKey(block.id), kind: "html", text: block.html, label: `${place} · block ${index + 1}` });
    }
  });
  return texts;
}

export function quoteTexts(quote: any): TranslatableText[] {
  const texts: TranslatableText[] = [];
  const add = (key: string, kind: TextKind, text: unknown, label: string) => {
    if (hasText(text)) texts.push({ key, kind, text, label });
  };

  add("title", "plain", quote?.title, "Quote title");
  add("clientDescription", "markdown", quote?.clientDescription, "Client description");

  const groups = listOf(quote?.lineGroups);
  for (const group of groups) {
    add(groupKey(group.groupId, "title"), "plain", group.title, "Option name");
    add(groupKey(group.groupId, "description"), "markdown", group.description, `Description of "${group.title ?? ""}"`);
  }
  // A quote with options shows the client each option, never its lines.
  for (const line of groups.length ? [] : listOf(quote?.lineItems)) {
    add(lineKey(line.lineId, "label"), "plain", line.label, "Service");
    add(lineKey(line.lineId, "notes"), "markdown", line.notes, `Note on "${line.label ?? ""}"`);
  }

  return [...texts, ...blockTexts(quote?.blocks)];
}

export function translationState(source: Source, translation: MaybeTranslation): TranslationState {
  const entry = translation?.entries?.[source.key];
  if (!entry || !hasText(entry.text)) return "missing";
  return entry.sourceHash === hashText(source.text) ? "translated" : "outdated";
}

export function translationOf(source: Source, translation: MaybeTranslation): string | null {
  return translationState(source, translation) === "translated" ? translation!.entries[source.key].text : null;
}

function firstTranslation(source: Source, translations: MaybeTranslation[]): string | null {
  for (const translation of translations) {
    const text = translationOf(source, translation);
    if (text !== null) return text;
  }
  return null;
}

/** `translations` are tried in order, so a client's own version wins over the shared template's. */
export function localizeBlocks<Block extends { id: string; html?: string | null }>(
  blocks: Block[],
  translations: MaybeTranslation[],
  language: Language,
): Block[] {
  if (language !== "es") return blocks;
  return blocks.map((block) => {
    if (!hasText(block.html)) return block;
    const html = firstTranslation({ key: blockKey(block.id), text: block.html }, translations);
    return html === null ? block : { ...block, html };
  });
}

export function sectionLabel(section: string, translations: MaybeTranslation[], language: Language): string {
  if (language !== "es") return section;
  return firstTranslation({ key: sectionKey(section), text: section }, translations) ?? section;
}

export function localizeQuote<Quote extends Record<string, any>>(quote: Quote, language: Language): Quote {
  if (language !== "es" || !quote) return quote;
  const spanish: MaybeTranslation = quote.translations?.es;
  const inSpanish = <Value>(key: string, text: Value): Value | string =>
    hasText(text) ? translationOf({ key, text }, spanish) ?? text : text;
  const line = (item: any) => ({
    ...item,
    label: inSpanish(lineKey(item.lineId, "label"), item.label),
    notes: inSpanish(lineKey(item.lineId, "notes"), item.notes),
  });

  return {
    ...quote,
    title: inSpanish("title", quote.title),
    clientDescription: inSpanish("clientDescription", quote.clientDescription),
    lineItems: Array.isArray(quote.lineItems) ? quote.lineItems.map(line) : quote.lineItems,
    lineGroups: Array.isArray(quote.lineGroups)
      ? quote.lineGroups.map((group: any) => ({
          ...group,
          title: inSpanish(groupKey(group.groupId, "title"), group.title),
          description: inSpanish(groupKey(group.groupId, "description"), group.description),
        }))
      : quote.lineGroups,
    blocks: Array.isArray(quote.blocks) ? localizeBlocks(quote.blocks, [spanish], language) : quote.blocks,
  };
}

/** What may be stored or sent to a client: well-formed entries, and only for `allowedTexts` when given. */
export function normalizeTranslations(raw: unknown, allowedTexts?: TranslatableText[]): Translations | null {
  const spanish = (raw as Translations | null)?.es;
  if (!spanish || typeof spanish.entries !== "object" || spanish.entries === null) return null;
  const allowedKeys = allowedTexts ? new Set(allowedTexts.map((text) => text.key)) : null;

  const entries: Record<string, TranslationEntry> = {};
  for (const [key, entry] of Object.entries(spanish.entries).slice(0, MAX_ENTRIES)) {
    const wellFormed = hasText(entry?.text) && typeof entry.sourceHash === "string" && entry.text.length <= MAX_ENTRY_LENGTH;
    if (wellFormed && (!allowedKeys || allowedKeys.has(key))) {
      entries[key] = { text: entry.text, sourceHash: entry.sourceHash };
    }
  }

  return {
    es: {
      entries,
      ...(typeof spanish.updatedAt === "string" ? { updatedAt: spanish.updatedAt } : {}),
      ...(typeof spanish.updatedBy === "string" ? { updatedBy: spanish.updatedBy } : {}),
    },
  };
}

/**
 * What to store when someone saves Spanish: what was there, with each saved
 * entry replaced by the incoming one. Entries the save does not carry are kept,
 * so two people saving different texts never erase each other's work.
 */
export function mergeTranslations(saved: unknown, incoming: unknown): Translations | null {
  const before = normalizeTranslations(saved)?.es;
  const after = normalizeTranslations(incoming)?.es;
  if (!after) return before ? { es: before } : null;
  return { es: { ...after, entries: { ...(before?.entries ?? {}), ...after.entries } } };
}

/** The document a Spanish version is saved on. */
export type TranslationTarget =
  | { kind: "template"; templateId: string }
  | { kind: "proposal"; clientId: string; templateId: string }
  | { kind: "quote"; clientId: string; quoteId: string };

/** The one name for a document's Spanish, used to lock it while someone edits it. */
export function translationLockKey(target: TranslationTarget): string {
  switch (target.kind) {
    case "template":
      return `template:${target.templateId}`;
    case "proposal":
      return `proposal:${target.clientId}:${target.templateId}`;
    case "quote":
      return `quote:${target.clientId}:${target.quoteId}`;
  }
}

/** The request header a save of Spanish carries its lease token in. */
export const TRANSLATION_LEASE_HEADER = "x-translation-lease";

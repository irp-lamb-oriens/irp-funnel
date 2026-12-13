<script lang="ts">
  /**
   * TranslationPanel — the Spanish version of a quote, a template or one
   * client's proposal: generate it, review it text by text, then save it.
   *
   * Nothing reaches a client until it is saved here. A text with no saved
   * Spanish, or whose English changed afterwards, is shown to the client in English.
   *
   * One person edits a document's Spanish at a time: the first edit or
   * translation takes the document's lease, the save sends it, and everyone
   * else sees who is editing until they finish (translationLease.ts).
   */
  import { onDestroy, onMount } from 'svelte';
  import type { StoredTranslation, TranslatableText, TranslationState } from '../../../lib/proposalTranslation.ts';
  import { authEmail, translateTexts } from '../store.ts';
  import { createLeaseSession, type LeaseSession } from '../translationLease.ts';
  import { otherEditor, translationLeaseHolders } from '../translationLeaseHolders.ts';
  import { sanitizeHtml } from '../../status/[id]/sanitizeHtml.ts';
  import {
    draftState,
    draftsFrom,
    pendingTexts,
    translationBatches,
    translationToSave,
    type Drafts,
  } from './translationDraft.ts';

  /** The English texts as they are saved right now. */
  export let texts: TranslatableText[];
  export let saved: StoredTranslation | null = null;
  /** Spanish to start from where `saved` has none, e.g. the shared template's. */
  export let inherited: StoredTranslation | null = null;
  /** The document's lock key (translationLockKey). */
  export let lockKey: string;
  /** Saves the Spanish; `leaseToken` goes in the LEASE_HEADER of the request. */
  export let save: (translation: StoredTranslation, leaseToken: string) => Promise<void>;
  export let clientReadsSpanish = false;
  /** Why the Spanish cannot be worked on right now; empty when it can. */
  export let blockedReason = '';

  const STATE_LABEL: Record<TranslationState, string> = {
    translated: 'Translated',
    outdated: 'English changed',
    missing: 'Not translated',
  };
  const headingId = `tp-${Math.random().toString(36).slice(2, 9)}`;

  let drafts: Drafts = {};
  let open = false;
  let dirty = false;
  let busy = false;
  let progress = '';
  let problem = '';

  const SESSION_CHECK_MS = 15_000;
  let session: LeaseSession = createLeaseSession(lockKey);
  let sessionKey = lockKey;
  let claiming = false;
  let now = Date.now();
  let clock: ReturnType<typeof setInterval>;

  $: if (lockKey !== sessionKey) {
    endSession(session);
    session = createLeaseSession(lockKey);
    sessionKey = lockKey;
  }
  $: editingNow = otherEditor($translationLeaseHolders, lockKey, $authEmail, now);

  onMount(() => {
    clock = setInterval(() => (now = Date.now()), SESSION_CHECK_MS);
  });
  onDestroy(() => {
    clearInterval(clock);
    endSession(session);
  });

  function endSession(ending: LeaseSession) {
    ending.end().catch((error) => console.warn('[TranslationPanel] lease release failed', error));
  }

  /** Takes this document's lease; false (and says why) when someone else edits it. */
  async function claim(): Promise<boolean> {
    try {
      await session.ensure();
      return true;
    } catch (error: any) {
      problem = error?.message ?? 'Someone else is editing this Spanish version.';
      return false;
    }
  }

  $: startFrom(texts, saved, inherited);
  $: pending = pendingTexts(texts, drafts);
  $: summary = pending.length === 0
    ? `All ${texts.length} texts are in Spanish`
    : `${pending.length} of ${texts.length} texts still show in English`;

  function startFrom(englishTexts: TranslatableText[], own: StoredTranslation | null, fallback: StoredTranslation | null) {
    drafts = draftsFrom(englishTexts, [own, fallback]);
    dirty = false;
  }

  function edit(key: string, text: string) {
    drafts = { ...drafts, [key]: { text, confirmed: true } };
    dirty = true;
    progress = '';
    if (!claiming) {
      claiming = true;
      claim().then((held) => (claiming = held));
    }
  }

  async function translatePending() {
    if (!(await claim())) return;
    const batches = translationBatches(pending);
    const failed: string[] = [];
    busy = true;
    problem = '';
    try {
      for (const [index, batch] of batches.entries()) {
        progress = `Translating… part ${index + 1} of ${batches.length}`;
        const result = await translateTexts(batch);
        for (const [key, text] of Object.entries(result.translations)) edit(key, text);
        failed.push(...result.failed);
      }
      open = true;
      progress = 'Review the Spanish below, then save it.';
      if (failed.length > 0) {
        problem = `${failed.length} ${failed.length === 1 ? 'text' : 'texts'} could not be translated automatically. Write the Spanish by hand below.`;
      }
    } catch (error: any) {
      progress = '';
      problem = error?.message ?? 'The translation did not finish. Try again.';
    } finally {
      busy = false;
    }
  }

  async function saveReviewed() {
    busy = true;
    problem = '';
    try {
      const leaseToken = await session.ensure();
      await save(translationToSave(texts, drafts, saved, new Date()), leaseToken);
      dirty = false;
      progress = 'Spanish version saved.';
      await session.end();
      claiming = false;
    } catch (error: any) {
      problem = error?.message ?? 'The Spanish version was not saved. Try again.';
    } finally {
      busy = false;
    }
  }

  /** Shows HTML for editing in place and reports each change as HTML. */
  function editableHtml(node: HTMLElement, params: { html: string; onInput: (html: string) => void }) {
    let current = params;
    let shown: string | null = null;
    const show = () => {
      if (current.html === shown) return;
      shown = current.html;
      node.innerHTML = sanitizeHtml(current.html);
    };
    const report = () => {
      shown = node.innerHTML;
      current.onInput(shown);
    };
    show();
    node.addEventListener('input', report);
    return {
      update(next: typeof params) {
        current = next;
        show();
      },
      destroy() {
        node.removeEventListener('input', report);
      },
    };
  }
</script>

<section class="tp" aria-labelledby={headingId}>
  <header class="tp__head">
    <div class="tp__titles">
      <h4 class="tp__title" id={headingId}>Spanish version</h4>
      <p class="tp__desc">
        Clients whose language is Spanish read these texts. Generate the Spanish, review it and save it.
        A text with no saved Spanish is shown in English.
      </p>
    </div>
    {#if !blockedReason && texts.length > 0}
      <span class="tp__summary" class:tp__summary--done={pending.length === 0} role="status">{summary}</span>
    {/if}
  </header>

  {#if blockedReason}
    <p class="tp__note" role="status">{blockedReason}</p>
  {:else if texts.length === 0}
    <p class="tp__note" role="status">There is no client-facing text to translate yet.</p>
  {:else}
    {#if editingNow}
      <p class="tp__warning" role="status">
        {editingNow} is editing this Spanish version. You can read it; translating and saving wait until they finish.
      </p>
    {/if}
    {#if clientReadsSpanish && pending.length > 0}
      <p class="tp__warning" role="alert">
        This client reads Spanish. {pending.length === 1 ? '1 text' : `${pending.length} texts`} would reach them in English.
      </p>
    {/if}

    <div class="tp__actions">
      <button
        type="button"
        class="tp__btn"
        on:click={translatePending}
        disabled={busy || pending.length === 0 || !!editingNow}
        title={pending.length === 0 ? 'Every text already has current Spanish' : undefined}
      >Translate {pending.length === 1 ? '1 text' : `${pending.length} texts`}</button>
      <button type="button" class="tp__btn" on:click={() => (open = !open)} aria-expanded={open}>
        {open ? 'Hide the texts' : 'Review the texts'}
      </button>
      <button
        type="button"
        class="tp__btn tp__btn--primary"
        on:click={saveReviewed}
        disabled={busy || !dirty || !!editingNow}
        title={!dirty ? 'Nothing new to save' : undefined}
      >Save Spanish version</button>
      {#if progress}<span class="tp__progress" role="status">{progress}</span>{/if}
    </div>

    {#if problem}<p class="tp__problem" role="alert">{problem}</p>{/if}

    {#if open}
      <ol class="tp__rows">
        {#each texts as text (text.key)}
          {@const state = draftState(drafts[text.key])}
          <li class="tp__row">
            <div class="tp__row-head">
              <span class="tp__label">{text.label}</span>
              <span class="tp__state tp__state--{state}">{STATE_LABEL[state]}</span>
            </div>
            <div class="tp__pair">
              <div class="tp__side">
                <span class="tp__lang">English</span>
                {#if text.kind === 'html'}
                  <div class="tp__preview">{@html sanitizeHtml(text.text)}</div>
                {:else}
                  <p class="tp__preview tp__preview--plain">{text.text}</p>
                {/if}
              </div>
              <div class="tp__side">
                <span class="tp__lang">Spanish</span>
                {#if text.kind === 'html'}
                  <div
                    class="tp__editor"
                    contenteditable="true"
                    role="textbox"
                    aria-multiline="true"
                    aria-label="Spanish for {text.label}"
                    use:editableHtml={{ html: drafts[text.key]?.text ?? '', onInput: (html) => edit(text.key, html) }}
                  ></div>
                {:else if text.kind === 'markdown'}
                  <textarea
                    class="tp__editor"
                    rows="4"
                    aria-label="Spanish for {text.label}"
                    value={drafts[text.key]?.text ?? ''}
                    on:input={(event) => edit(text.key, event.currentTarget.value)}
                  ></textarea>
                {:else}
                  <input
                    class="tp__editor"
                    type="text"
                    aria-label="Spanish for {text.label}"
                    value={drafts[text.key]?.text ?? ''}
                    on:input={(event) => edit(text.key, event.currentTarget.value)}
                  />
                {/if}
              </div>
            </div>
          </li>
        {/each}
      </ol>
    {/if}
  {/if}
</section>

<style>
  .tp {
    display: flex;
    flex-direction: column;
    gap: var(--irp-sp-3);
    padding: var(--irp-sp-4);
    border: 1px solid var(--irp-line);
    border-radius: var(--irp-r-lg);
    background: var(--irp-surface);
    color: var(--irp-text);
  }

  .tp__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--irp-sp-3);
  }

  .tp__titles {
    flex: 1 1 260px;
    min-width: 0;
  }

  .tp__title {
    margin: 0;
    font-size: var(--irp-fs-md);
    font-weight: 700;
  }

  .tp__desc {
    margin: 0.2rem 0 0;
    font-size: var(--irp-fs-sm);
    line-height: 1.5;
    color: var(--irp-text-dim);
  }

  .tp__summary,
  .tp__state {
    padding: 0.2em 0.65em;
    border: 1px solid var(--irp-warning-line);
    border-radius: var(--irp-r-full);
    background: var(--irp-warning-bg);
    color: var(--irp-warning-ink);
    font-size: var(--irp-fs-xs);
    font-weight: 700;
    white-space: nowrap;
  }

  .tp__summary--done,
  .tp__state--translated {
    border-color: var(--irp-success-line);
    background: var(--irp-success-bg);
    color: var(--irp-success-ink);
  }

  .tp__note,
  .tp__warning,
  .tp__problem {
    margin: 0;
    padding: var(--irp-sp-3);
    border: 1px solid var(--irp-line);
    border-radius: var(--irp-r-md);
    background: var(--irp-surface-2);
    font-size: var(--irp-fs-sm);
    line-height: 1.5;
    color: var(--irp-text-2);
  }

  .tp__warning {
    border-color: var(--irp-warning-line);
    background: var(--irp-warning-bg);
    color: var(--irp-warning-ink);
  }

  .tp__problem {
    border-color: var(--irp-danger-line);
    background: var(--irp-danger-bg);
    color: var(--irp-danger-ink);
  }

  .tp__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--irp-sp-2);
  }

  .tp__btn {
    min-height: var(--irp-control-md);
    padding: 0 0.95rem;
    border: 1px solid var(--irp-line);
    border-radius: var(--irp-r-md);
    background: var(--irp-surface);
    color: var(--irp-text-2);
    font: inherit;
    font-size: var(--irp-fs-sm);
    font-weight: 700;
    cursor: pointer;
  }

  .tp__btn:hover:not(:disabled) {
    border-color: var(--irp-line-strong);
    background: var(--irp-surface-3);
  }

  .tp__btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .tp__btn--primary {
    border-color: var(--irp-accent);
    background: var(--irp-accent);
    color: var(--irp-text-inverse);
  }

  .tp__btn--primary:hover:not(:disabled) {
    border-color: var(--irp-accent-hover);
    background: var(--irp-accent-hover);
  }

  .tp__progress {
    font-size: var(--irp-fs-sm);
    color: var(--irp-text-dim);
  }

  .tp__rows {
    display: flex;
    flex-direction: column;
    gap: var(--irp-sp-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .tp__row {
    display: flex;
    flex-direction: column;
    gap: var(--irp-sp-2);
    padding-top: var(--irp-sp-3);
    border-top: 1px solid var(--irp-line);
  }

  .tp__row-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--irp-sp-2);
  }

  .tp__label {
    font-size: var(--irp-fs-sm);
    font-weight: 700;
  }

  .tp__pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: var(--irp-sp-3);
  }

  .tp__side {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
  }

  .tp__lang {
    font-size: var(--irp-fs-2xs);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--irp-text-dim);
  }

  .tp__preview,
  .tp__editor {
    box-sizing: border-box;
    width: 100%;
    max-height: 420px;
    margin: 0;
    padding: var(--irp-sp-3);
    overflow: auto;
    border: 1px solid var(--irp-line);
    border-radius: var(--irp-r-md);
    font: inherit;
    font-size: var(--irp-fs-sm);
    line-height: 1.5;
    color: var(--irp-text);
  }

  .tp__preview {
    background: var(--irp-surface-2);
  }

  .tp__preview--plain {
    white-space: pre-wrap;
  }

  .tp__editor {
    background: var(--irp-surface);
  }

  .tp__editor:focus-visible {
    outline: 2px solid var(--irp-focus);
    outline-offset: 2px;
  }
</style>

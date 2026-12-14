<script lang="ts">
  /**
   * AdditionalEmailsEditor.svelte — the people on the client's project besides
   * the client, listed under the client's email on the Overview.
   *
   * Every contact can open the client portal with its own login code and is
   * copied on every email the client receives. They come from three places:
   * added here by hand (removable here), invited to a call (removed from the
   * invite) or written in an Overview email field (edited in that field).
   * The client's own email stays the one identity (ClientEmailEditor).
   */
  import { addAdditionalEmail, removeAdditionalEmail, type ProjectContact } from '../store.ts';

  export let clientId: string;
  export let contacts: ProjectContact[] = [];

  let adding = false;
  let draft = '';
  let saving = false;
  let error = '';

  // Reset when the panel switches to another client.
  let lastClientId = clientId;
  $: if (clientId !== lastClientId) {
    lastClientId = clientId;
    adding = false; draft = ''; error = '';
  }

  $: canAdd = !saving && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.trim());

  async function run(action: () => Promise<unknown>) {
    saving = true;
    error = '';
    try {
      await action();
      return true;
    } catch (err: any) {
      error = err?.message || 'Could not save. Try again.';
      return false;
    } finally {
      saving = false;
    }
  }

  async function add() {
    if (!canAdd) return;
    if (await run(() => addAdditionalEmail(clientId, draft.trim()))) {
      adding = false;
      draft = '';
    }
  }

  function remove(email: string) {
    if (!confirm(`Remove ${email} from this project? They will no longer open the portal or get copies of the client's emails.`)) return;
    run(() => removeAdditionalEmail(clientId, email));
  }
</script>

<div class="extra-emails">
  {#if contacts.length}
    <ul class="extra-emails__list" aria-label="People on this project">
      {#each contacts as contact (contact.email)}
        <li class="extra-emails__item">
          <span class="extra-emails__value">{contact.email}</span>
          <span class="extra-emails__tag" title="Opens the portal and gets a copy of the client's emails">{contact.label} · portal + CC</span>
          {#if contact.source === 'added'}
            <button type="button" class="extra-emails__link" disabled={saving} on:click={() => remove(contact.email)} aria-label="Remove {contact.email}">Remove</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if adding}
    <form class="extra-emails__form" on:submit|preventDefault={add}>
      <label class="extra-emails__label" for="extra-email-{clientId}">Another email for this project (e.g. a spouse)</label>
      <input
        id="extra-email-{clientId}"
        class="extra-emails__input"
        type="email"
        bind:value={draft}
        placeholder="name@example.com"
        autocomplete="off"
      />
      <span class="extra-emails__hint">They can open the client portal and get a copy of every email sent to the client.</span>
      <div class="extra-emails__actions">
        <button type="button" class="extra-emails__btn" on:click={() => { adding = false; draft = ''; error = ''; }}>Cancel</button>
        <button type="submit" class="extra-emails__btn extra-emails__btn--primary" disabled={!canAdd}>{saving ? 'Adding…' : 'Add email'}</button>
      </div>
    </form>
  {:else}
    <button type="button" class="extra-emails__link" on:click={() => { adding = true; error = ''; }}>+ Add another email</button>
  {/if}

  {#if error}<p class="extra-emails__error" role="alert">{error}</p>{/if}
</div>

<style>
  /* Matches ClientEmailEditor: part of the Overview row, not a separate widget. */
  .extra-emails { display: flex; flex-direction: column; gap: 0.3rem; margin-top: 0.35rem; min-width: 0; }
  .extra-emails__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.2rem; }
  .extra-emails__item { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.25rem 0.6rem; }
  .extra-emails__value { overflow-wrap: anywhere; }
  .extra-emails__tag { font-size: 0.72em; font-weight: 600; letter-spacing: 0.02em; opacity: 0.6; }
  .extra-emails__link {
    align-self: flex-start;
    font: inherit;
    font-size: 0.82em;
    font-weight: 600;
    padding: 0;
    border: 0;
    background: none;
    color: var(--color-highlight-2, var(--irp-accent-ink));
    cursor: pointer;
  }
  .extra-emails__link:hover { text-decoration: underline; }
  .extra-emails__link:disabled { opacity: 0.5; cursor: not-allowed; }
  .extra-emails__form { display: flex; flex-direction: column; gap: 0.3rem; max-width: 28rem; }
  .extra-emails__label { font-size: 0.75em; font-weight: 600; opacity: 0.7; }
  .extra-emails__hint { font-size: 0.75em; opacity: 0.65; }
  .extra-emails__input {
    font: inherit;
    padding: 0.4rem 0.6rem;
    border-radius: var(--irp-r-xs);
    border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
    background: transparent;
    color: inherit;
  }
  .extra-emails__input:focus-visible,
  .extra-emails__btn:focus-visible,
  .extra-emails__link:focus-visible {
    outline: 2px solid var(--color-highlight-2, var(--irp-accent));
    outline-offset: 2px;
  }
  .extra-emails__actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.3rem; }
  .extra-emails__btn {
    font: inherit;
    font-size: 0.85em;
    font-weight: 600;
    padding: 0.4rem 0.9rem;
    border-radius: var(--irp-r-xs);
    border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .extra-emails__btn--primary {
    background: var(--color-highlight-2, var(--irp-accent));
    border-color: var(--color-highlight-2, var(--irp-accent));
    color: var(--irp-text);
  }
  .extra-emails__btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .extra-emails__error { margin: 0; font-size: var(--irp-fs-sm); color: var(--irp-danger-ink); font-weight: 600; }
</style>

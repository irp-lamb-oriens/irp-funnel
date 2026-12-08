<script lang="ts">
  import type { Language } from '../../../lib/proposalTranslation.ts';
  import { choosePortalLanguage, languageChoiceOffered, portalLanguage, proposalStrings } from './portalLanguage.ts';

  export let projectId: string;

  const LANGUAGES: { id: Language; label: string; name: string }[] = [
    { id: 'en', label: 'EN', name: 'English' },
    { id: 'es', label: 'ES', name: 'Español' },
  ];
</script>

{#if $languageChoiceOffered}
  <div class="lt">
    <div class="lt__switch" role="group" aria-label={$proposalStrings.languageLabel}>
      {#each LANGUAGES as language (language.id)}
        <button
          type="button"
          class="lt__option"
          class:lt__option--active={$portalLanguage === language.id}
          aria-pressed={$portalLanguage === language.id}
          title={language.name}
          on:click={() => choosePortalLanguage(projectId, language.id)}
        >{language.label}</button>
      {/each}
    </div>
    {#if $proposalStrings.translatedNote}
      <p class="lt__note">{$proposalStrings.translatedNote}</p>
    {/if}
  </div>
{/if}

<style>
  .lt {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 0.75rem;
    max-width: 820px;
    margin: 0 auto 1rem;
    padding: 0 1rem;
  }

  .lt__switch {
    display: inline-flex;
    order: 2;
    padding: 3px;
    border: 1px solid #cbd5e1;
    border-radius: 999px;
    background: #ffffff;
  }

  .lt__option {
    min-width: 44px;
    min-height: 32px;
    padding: 0 0.75rem;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: #475569;
    font: inherit;
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    cursor: pointer;
  }

  .lt__option--active {
    background: #0f172a;
    color: #ffffff;
  }

  .lt__option:focus-visible {
    outline: 2px solid #02b5bb;
    outline-offset: 2px;
  }

  .lt__note {
    order: 1;
    margin: 0;
    color: #475569;
    font-size: 0.82rem;
    line-height: 1.4;
  }
</style>

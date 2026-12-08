<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import type { Quote } from '../../dashboard/store.ts';
  import { fetchQuoteByToken, acceptQuoteAsClient, fetchClientQuoteDescription, QUOTE_STATUS_LABEL } from '../../dashboard/store.ts';

  import BlockRenderer from './BlockRenderer.svelte';
  import QuoteOptionsPicker from './QuoteOptionsPicker.svelte';
  import PaymentStep from './PaymentStep.svelte';
  import { renderMarkdown } from './renderMarkdown.ts';
  import { project } from './store.ts';
  import { localizeQuote } from '../../../lib/proposalTranslation.ts';
  import { portalLanguage, proposalStrings, reportQuoteSpanish } from './portalLanguage.ts';
  import { irpStaffIsAuthenticated } from '../../../lib/auth/irpStaff.ts';

  export let consultationId: string;

  const LEGAL_URL = '/legal/quote-acceptance';

  let quote: Quote | null = null;
  // What the client reads: the quote with its texts in the chosen language.
  // Ids, prices and status are the same as in `quote`.
  $: shownQuote = quote ? localizeQuote(quote, $portalLanguage) : null;
  $: reportQuoteSpanish(Object.keys(quote?.translations?.es?.entries ?? {}).length > 0);
  let loading = true;
  let loadError = '';
  let accepting = false;
  let acceptedBy = '';
  let consent = false;
  let accepted = false;
  let acceptError = '';
  // True when an IRP staff member is viewing via the dashboard bypass — they
  // must never be able to accept a quote on the client's behalf.
  $: isStaff = $irpStaffIsAuthenticated;
  // Staff-only: the exact quote status (Draft / Sent to client / etc.) so IRP
  // staff can tell the real state on the status page. Clients still see the
  // simple "Pending acceptance" / "Accepted" badge. Colors/labels come from the
  // centralized QUOTE_STATUS_LABEL map (single source of truth for statuses).
  $: statusMeta = quote
    ? (QUOTE_STATUS_LABEL[quote.status] ?? { label: quote.status, color: '#64748b' })
    : { label: '', color: '#64748b' };
  // Phase 3 — selections captured from BlockRenderer's accept event

  let selectedLineItemIds: string[] = [];

  // Phase D — AI client description shown below the title, with a loading state
  // while it is lazily generated on first view.
  let clientDesc = '';
  let descLoading = false;
  $: shownDescription = quote?.clientDescription ? (shownQuote?.clientDescription ?? '') : clientDesc;

  // ── Phase 5 — line-item group selection (status-page packages + add-ons) ──
  //   required groups → ONE is chosen via radio (most expensive auto-selected)
  //   optional groups → each toggled via checkbox (UNCHECKED by default; the
  //                     client ticks only the add-ons they want)
  let selectedRequiredGroupId = '';
  let selectedOptionalGroupIds: Set<string> = new Set();
  let groupSelectionInit = false;

  $: groups = (Array.isArray((shownQuote as any)?.lineGroups) ? (shownQuote as any).lineGroups : []) as any[];
  $: hasGroups = groups.length > 0;
  // A 'fixed' group is always billed and NEVER shown as a choice — it renders
  // as a plain "included in every quote" line. Required groups are the radio
  // packages; optional groups are the checkbox add-ons.
  $: requiredGroups = groups.filter((g) => g.role === 'required');
  $: optionalGroups = groups.filter((g) => g.role === 'optional');
  $: fixedGroups = groups.filter((g) => g.role === 'fixed');


  // Auto-select the MOST EXPENSIVE required group exactly once after the quote
  // loads. Optional add-ons start UNCHECKED — the client ticks only the ones
  // they want, so the running total reflects their real selection rather than
  // every option pre-billed.
  $: if (hasGroups && !groupSelectionInit) {
    selectedRequiredGroupId = mostExpensiveRequiredGroupId();
    selectedOptionalGroupIds = new Set();
    groupSelectionInit = true;
  }

  /** The groupId of the priciest required block (by client price). '' when none. */
  function mostExpensiveRequiredGroupId(): string {
    if (requiredGroups.length === 0) return '';
    return requiredGroups.reduce(
      (best, g) => (groupClientTotal(g) > groupClientTotal(best) ? g : best),
      requiredGroups[0],
    ).groupId;
  }

  function groupClientTotal(g: any): number {
    return (Array.isArray(g?.lineItems) ? g.lineItems : []).reduce(
      (sum: number, li: any) => sum + (li.clientPrice ?? li.amount ?? 0),
      0,
    );
  }

  // The set of groups the client is billed for = the always-included FIXED
  // groups + the chosen required package + any checked optional add-ons.
  $: selectedGroups = hasGroups
    ? [
        ...fixedGroups,
        ...requiredGroups.filter((g) => g.groupId === selectedRequiredGroupId),
        ...optionalGroups.filter((g) => selectedOptionalGroupIds.has(g.groupId)),
      ]
    : [];

  $: selectedGroupIds = selectedGroups.map((g) => g.groupId);
  // Expand the chosen groups to their line-item ids — the server bills off these.
  $: groupSelectedLineItemIds = selectedGroups.flatMap((g) =>
    (Array.isArray(g.lineItems) ? g.lineItems : []).map((li: any) => li.lineId),
  );
  // A package must be chosen before signing when the quote has required groups.
  $: requiredSelectionOk = requiredGroups.length === 0 || !!selectedRequiredGroupId;


  const token = $page.url.searchParams.get('quoteToken') ?? '';


  onMount(() => {
    void loadQuote();
  });

  /**
   * Load the token-gated quote with bounded retries + backoff.
   *
   * `fetchQuoteByToken` collapses every failure (network blip, cold-start
   * timeout, transient 5xx) into `null`, so a SINGLE failed request used to
   * permanently show "Quote not found" and hide the accept form — the exact
   * cross-browser fetch race we hit (one browser rendered the form, another
   * didn't). Retrying a few times before surfacing the error makes the accept
   * form resilient to those transient races; a manual "Try again" is the
   * graceful fallback if every attempt fails.
   */
  async function loadQuote() {
    if (!token) { loading = false; return; }
    loading = true;
    loadError = '';
    const MAX_ATTEMPTS = 4;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const q = await fetchQuoteByToken(consultationId, token);
      if (q) { applyQuote(q); loading = false; return; }
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 300 * 2 ** (attempt - 1)));
      }
    }
    loadError = $proposalStrings.loadFailed;
    loading = false;
  }

  /** Apply a loaded quote to component state (status, AI description, prior selection). */
  function applyQuote(q: Quote) {
    quote = q;
    if (q.status === 'client_accepted') accepted = true;

    // Phase D — surface the AI client description; lazily generate it on first
    // view when the quote doesn't have one yet (a brief loading state shows).
    clientDesc = (q as any)?.clientDescription ?? '';
    const qAny = q as any;
    const hasScope =
      (Array.isArray(qAny?.lineGroups) && qAny.lineGroups.length > 0) ||
      (Array.isArray(qAny?.lineItems) && qAny.lineItems.length > 0);
    if (!clientDesc && hasScope) {
      descLoading = true;
      fetchClientQuoteDescription(consultationId, token)
        .then((t) => { if (t) clientDesc = t; })
        .finally(() => { descLoading = false; });
    }

    // Phase 5 — if the quote was already accepted, restore the exact packages /
    // add-ons the client picked (server returns `selectedGroupIds`) so the cards
    // reflect their real choice rather than resetting to the auto-default.
    const acc = q as any;
    if (Array.isArray(acc?.selectedGroupIds) && acc.selectedGroupIds.length > 0) {
      const selIds: string[] = acc.selectedGroupIds;
      const gs: any[] = Array.isArray(acc.lineGroups) ? acc.lineGroups : [];
      const reqSel = gs.find((g) => g.role === 'required' && selIds.includes(g.groupId));
      if (reqSel) selectedRequiredGroupId = reqSel.groupId;
      selectedOptionalGroupIds = new Set(
        gs.filter((g) => g.role === 'optional' && selIds.includes(g.groupId)).map((g) => g.groupId),
      );
      groupSelectionInit = true; // lock so the auto-default reactive can't overwrite it
    }
  }


  async function handleAccept() {
    if (!quote || !token) return;
    // ── Client-only, name + binding consent required (applies to BOTH the
    //    modern BlockRenderer accept block and the legacy accept section). ──
    if (isStaff) {
      acceptError = 'Quotes can only be accepted by the client named on this project — not IRP staff.';
      return;
    }
    if (!acceptedBy.trim()) {
      acceptError = $proposalStrings.nameRequired;
      return;
    }
    if (!consent) {
      acceptError = $proposalStrings.consentRequired;
      return;
    }
    if (hasGroups && !requiredSelectionOk) {
      acceptError = $proposalStrings.packageRequired;
      return;
    }
    accepting = true;
    acceptError = '';
    try {

      // Phase 5: grouped quotes bill off the chosen groups' line items; legacy
      // flat quotes keep using whatever BlockRenderer captured (selectedLineItemIds).
      const lineItemIds = hasGroups ? groupSelectedLineItemIds : selectedLineItemIds;
      // Phase 3/5: pass the final services + chosen groups so the server records
      // exactly what the client agreed to (and bills finalBilledTotal accordingly).
      await acceptQuoteAsClient(
        consultationId,
        token,
        acceptedBy,
        lineItemIds.length > 0 ? lineItemIds : undefined,
        hasGroups && selectedGroupIds.length > 0 ? selectedGroupIds : undefined,
      );

      accepted = true;
      if (quote) quote = { ...quote, status: 'client_accepted' };
    } catch (e: any) {
      acceptError = e.message ?? $proposalStrings.acceptFailed;
    } finally {
      accepting = false;
    }
  }

  function formatCurrency(amount: number, currency: string): string {
    return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
  }

  /** Client price for a line item. Server pre-computes `clientPrice` on the public endpoint.
   *  Falls back to `item.amount` for backward compat with old quotes in transition. */
  function lineDisplayPrice(item: any): number {
    return item.clientPrice ?? item.amount ?? 0;
  }
</script>

{#if !token}
  <!-- No quoteToken in URL — don't render anything -->
{:else if loading}
  <div class="qv-loading">{$proposalStrings.loadingQuote}</div>
{:else if loadError}
  <div class="qv-error">
    <p class="qv-error__msg">{loadError}</p>
    <button class="qv-error__retry" type="button" on:click={loadQuote}>{$proposalStrings.tryAgain}</button>
  </div>
{:else if quote && shownQuote}

  {#if Array.isArray(shownQuote.blocks) && shownQuote.blocks.length > 0}
    <!-- ── Block-based Qwilr-style document renderer (Phase 1) ──────────
         BlockRenderer owns the accept block state and dispatches the
         `accept` event back up so we can orchestrate via acceptQuoteAsClient.
         Legacy quotes without `blocks` are unaffected — they fall through
         to the qv-container path below. -->
    {#if isStaff}
      <!-- Staff-only status pill — clients never see this. -->
      <div class="qv-staff-status-bar">
        <span
          class="qv-badge"
          style="background: {statusMeta.color}18; color: {statusMeta.color}; border-color: {statusMeta.color}44;"
        >{statusMeta.label}</span>
      </div>
    {/if}
    <BlockRenderer
      blocks={shownQuote.blocks}
      bind:selectedRequiredGroupId
      bind:selectedOptionalGroupIds

      quote={shownQuote}
      {accepted}
      {accepting}
      {acceptError}
      {isStaff}
      legalUrl={LEGAL_URL}
      clientSummary={$project ?? {}}
      on:accept={async (e) => {
        acceptedBy = e.detail.acceptedBy;
        consent = e.detail.consent ?? false;
        // Phase 3 — capture the client's service selection from BlockRenderer
        selectedLineItemIds = e.detail.selectedLineItemIds ?? [];
        await handleAccept();
      }}
    />

  {:else}
    <!-- ── Legacy line-items render — backward compatible ──────────────── -->
    <div class="qv-container">
      <div class="qv-header">
        <h2 class="qv-title">{shownQuote.title || $proposalStrings.untitledQuote}</h2>
      {#if quote.status === 'client_accepted'}
        <span class="qv-badge qv-badge-accepted">{$proposalStrings.acceptedBadge}</span>
      {:else if isStaff}
        <!-- Staff-only: real status (Draft / Ready to send / Sent to client / …) -->
        <span
          class="qv-badge"
          style="background: {statusMeta.color}18; color: {statusMeta.color}; border-color: {statusMeta.color}44;"
        >{statusMeta.label}</span>
      {:else}
        <span class="qv-badge qv-badge-pending">{$proposalStrings.pendingBadge}</span>
      {/if}

    </div>

    {#if hasGroups}
      <!-- ── Packages (choose one) + add-ons, each with its own price; the running
           total is only what is selected, never the sum of every option. ── -->
      <QuoteOptionsPicker
        {groups}
        currency={quote.currency}
        bind:selectedRequiredGroupId
        bind:selectedOptionalGroupIds
        locked={accepted || quote.status === 'client_accepted'}
      />
    {:else if Array.isArray(quote.lineItems) && quote.lineItems.length > 0}
      <table class="qv-table">
        <thead>
          <tr>
            <th>{$proposalStrings.service}</th>
            <th class="qv-amount">{$proposalStrings.amount}</th>
          </tr>
        </thead>
        <tbody>
          <!-- {#each quote.lineItems as item (item.lineId)}
            <tr>
              <td>
                <span class="qv-label">{item.label}</span>
                {#if item.notes}
                  <span class="qv-item-notes">{item.notes}</span>
                {/if}
              </td>
              <td class="qv-amount">{formatCurrency(lineDisplayPrice(item), item.currency)}</td>
            </tr>
          {/each} -->
        </tbody>
        <tfoot>
          <tr class="qv-total-row">
            <td><strong>{$proposalStrings.total}</strong></td>
            <td class="qv-amount"><strong>{formatCurrency(quote.total, quote.currency)}</strong></td>
          </tr>
        </tfoot>
      </table>
    {/if}

    <!-- Providers intentionally hidden — clients never see provider names or cost detail -->

    {#if shownDescription}
      <div class="qv-notes">
        <p class="qv-notes-label">{$proposalStrings.aboutService}</p>
        <div class="qv-notes-text md-prose">{@html renderMarkdown(shownDescription)}</div>
      </div>
    {:else if descLoading}
      <div class="qv-notes qv-notes--loading" aria-live="polite">
        <p class="qv-notes-label">{$proposalStrings.aboutService}</p>
        <div class="qv-desc-skeleton" aria-hidden="true">
          <span class="qv-skel-line"></span>
          <span class="qv-skel-line"></span>
          <span class="qv-skel-line qv-skel-line--short"></span>
        </div>
        <p class="qv-desc-loading-hint">{$proposalStrings.preparingSummary}</p>
      </div>
    {/if}

    {#if !accepted && quote.status !== 'client_accepted'}
      <div class="qv-accept-section">
        {#if isStaff}
          <div class="qv-staff-notice">
            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
            <span>You're viewing this as IRP staff. Only the client named on this project can accept the quote.</span>
          </div>
        {:else}
          <p class="qv-accept-intro">
            {$proposalStrings.acceptIntroStart.before}<strong>{$proposalStrings.acceptIntroStart.highlight}</strong>{$proposalStrings.acceptIntroStart.after}<a href={LEGAL_URL} target="_blank" rel="noopener noreferrer" class="qv-legal-link">{$proposalStrings.acceptIntroEnd.highlight}</a>{$proposalStrings.acceptIntroEnd.after}
          </p>
          <input
            class="qv-name-input"
            type="text"
            bind:value={acceptedBy}
            placeholder={$proposalStrings.namePlaceholder}
            autocomplete="name"
          />
          <label class="qv-consent" class:qv-consent--checked={consent}>
            <input type="checkbox" class="qv-consent__check" bind:checked={consent} />
            <span class="qv-consent__text">{$proposalStrings.consent.before}<a href={LEGAL_URL} target="_blank" rel="noopener noreferrer" class="qv-legal-link">{$proposalStrings.consent.highlight}</a>{$proposalStrings.consent.after}</span>
          </label>
          {#if acceptError}
            <p class="qv-error-msg">{acceptError}</p>
          {/if}
          <button class="qv-accept-btn" on:click={handleAccept} disabled={accepting || !acceptedBy.trim() || !consent || (hasGroups && !requiredSelectionOk)}>
            {accepting ? $proposalStrings.processing : $proposalStrings.acceptButton}
          </button>
        {/if}

      </div>
    {:else}

      <div class="qv-accepted">
        <p>🎉 <strong>{$proposalStrings.acceptedTitle}</strong></p>
        <p class="qv-accepted-sub">{$proposalStrings.acceptedNext.before}<a href="#payment" class="qv-legal-link">{$proposalStrings.acceptedNext.highlight}</a>{$proposalStrings.acceptedNext.after}</p>
      </div>
    {/if}
  </div>
  {/if}

  <!-- Payment — the step right after signing (both renderers). -->
  {#if accepted || quote.status === 'client_accepted'}
    <PaymentStep consultationId={consultationId} {token} {isStaff} />
  {/if}
{/if}

<style>
  /* ── QuoteView — Ultra-Premium Client-Facing Light Theme ─────────────── */
  @keyframes slideUp {
    from { opacity: 0; transform: translateY(14px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  @keyframes celebrationPop {
    0%   { opacity: 0; transform: scale(0.92) translateY(8px); }
    60%  { transform: scale(1.02) translateY(-2px); }
    100% { opacity: 1; transform: scale(1) translateY(0); }
  }

  /* ── Loading / Error ──────────────────────────────────────────────────── */
  .qv-loading,
  .qv-error {
    padding: 32px;
    text-align: center;
    color: #64748b;   /* raised from #94a3b8 (~2.5:1) → #64748b (~4.8:1) */
    font-size: 14px;
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
      'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  }
  .qv-error { color: #dc2626; }
  .qv-error__msg { margin: 0 0 14px; }
  .qv-error__retry {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 10px 22px;
    background: linear-gradient(135deg, #02b5bb 0%, #0a8a8e 100%);
    color: #fff;
    border: none;
    border-radius: 999px;
    font-size: 14px;
    font-weight: 700;
    font-family: inherit;
    cursor: pointer;
    box-shadow: 0 4px 14px rgba(2, 181, 187, 0.4);
    transition: box-shadow 0.2s, filter 0.2s;
  }
  .qv-error__retry:hover {
    filter: brightness(1.07);
    box-shadow: 0 8px 28px rgba(2, 181, 187, 0.52);
  }


  /* ── Main container ───────────────────────────────────────────────────── */
  .qv-container {
    max-width: 680px;
    margin: 40px auto;
    padding: 36px 40px;
    background: #ffffff;
    border-radius: 20px;
    box-shadow:
      0 4px 6px -1px rgba(0,0,0,0.07),
      0 20px 60px -8px rgba(0,0,0,0.13);
    font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
      'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    font-feature-settings: 'cv02','cv03','cv04','cv11';
    animation: slideUp 0.4s cubic-bezier(0.22, 0.61, 0.36, 1) both;
    color: #0f172a;
  }

  /* ── Header row ───────────────────────────────────────────────────────── */
  .qv-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 30px;
    flex-wrap: wrap;
    gap: 14px;
  }

  .qv-title {
    font-size: 26px;
    font-weight: 800;
    color: #0f172a;
    margin: 0;
    letter-spacing: -0.03em;
    line-height: 1.2;
    flex: 1;
  }

  /* ── Status badges ────────────────────────────────────────────────────── */
  .qv-badge {
    display: inline-flex;
    align-items: center;
    font-size: 12px;
    font-weight: 700;
    padding: 5px 14px;
    border-radius: 999px;
    letter-spacing: 0.03em;
    border: 1px solid transparent;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .qv-badge-accepted {
    background: #f0fdf4;
    color: #059669;
    border-color: #6ee7b7;
  }
  .qv-badge-pending {
    background: #fffbeb;
    color: #d97706;
    border-color: #fde68a;
  }
  /* Staff-only status pill — colors come from QUOTE_STATUS_LABEL via inline style. */
  .qv-staff-status-bar {
    display: flex;
    justify-content: flex-end;
    max-width: 820px;
    margin: 0 auto 12px;
    padding: 0 8px;
  }


  /* ── Line items table ─────────────────────────────────────────────────── */
  .qv-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 24px;
  }
  .qv-table thead tr {
    background: #f8fafc;
  }
  .qv-table th {
    text-align: left;
    font-size: 11px;
    font-weight: 700;
    color: #475569;   /* raised from #94a3b8 (~2.5:1) → #475569 (~7.5:1) on #f8fafc */
    padding: 10px 16px;
    border-bottom: 2px solid #f1f5f9;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    background: #f8fafc;
  }
  .qv-table th:first-child { border-radius: 8px 0 0 8px; }
  .qv-table th:last-child  { border-radius: 0 8px 8px 0; }

  .qv-table td {
    padding: 13px 16px;
    border-bottom: 1px solid #f1f5f9;
    vertical-align: top;
  }
  .qv-table tbody tr:last-child td { border-bottom: 1px solid #e2e8f0; }

  .qv-amount {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .qv-label {
    display: block;
    color: #1e293b;
    font-size: 15px;
    font-weight: 500;
  }

  .qv-item-notes {
    display: block;
    color: #64748b;   /* raised from #94a3b8 (~2.5:1) → #64748b (~4.8:1) */
    font-size: 12px;
    margin-top: 3px;
    line-height: 1.4;
  }

  /* ── Total row ────────────────────────────────────────────────────────── */
  .qv-total-row td {
    padding-top: 16px;
    padding-bottom: 10px;
    font-size: 19px;
    font-weight: 800;
    color: #0f172a;
    border-top: 2px solid #e2e8f0;
    border-bottom: none;
    letter-spacing: -0.02em;
  }



  /* ── Notes card ───────────────────────────────────────────────────────── */

  .qv-notes {
    background: #f8fafc;
    border-radius: 12px;
    padding: 16px 20px;
    margin-bottom: 24px;
    border-left: 3px solid #02b5bb;
  }
  .qv-notes-label {
    font-size: 11px;
    font-weight: 700;
    color: #64748b;   /* raised from #94a3b8 (~2.5:1) → #64748b (~4.8:1) on #f8fafc */
    text-transform: uppercase;
    letter-spacing: 0.08em;
    margin: 0 0 7px;
  }
  .qv-notes-text {
    margin: 0;
    color: #334155;
    font-size: 14px;
    line-height: 1.65;
  }

  /* ── Phase D — AI description loading state (shimmer) ─────────────────────── */
  .qv-notes--loading { position: relative; }
  .qv-desc-skeleton { display: flex; flex-direction: column; gap: 8px; margin: 2px 0 10px; }
  .qv-skel-line {
    height: 11px;
    border-radius: 6px;
    background: linear-gradient(90deg, #e2e8f0 25%, #eef2f7 37%, #e2e8f0 63%);
    background-size: 400% 100%;
    animation: qvShimmer 1.3s ease-in-out infinite;
  }
  .qv-skel-line--short { width: 55%; }
  @keyframes qvShimmer {
    0%   { background-position: 100% 0; }
    100% { background-position: 0 0; }
  }
  .qv-desc-loading-hint {
    margin: 0;
    font-size: 12.5px;
    font-weight: 600;
    color: #0a7e82;
    letter-spacing: 0.01em;
  }

  /* ── Accept section ───────────────────────────────────────────────────── */
  .qv-accept-section {
    border-top: 2px solid #e2e8f0;
    padding-top: 24px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    background: #fafbff;
    margin: 0 -40px -36px;
    padding: 24px 40px 36px;
    border-radius: 0 0 20px 20px;
    border-top: 2px solid #e2e8f0;
  }

  .qv-accept-intro {
    font-size: 13.5px;
    color: #475569;
    line-height: 1.65;
    margin: 0;
  }

  /* ── Staff notice ─────────────────────────────────────────────────────── */
  .qv-staff-notice {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    font-weight: 600;
    color: #9a3412;
    background: linear-gradient(135deg, #fff7ed 0%, #fffbf5 100%);
    border: 1px solid #fed7aa;
    border-radius: 12px;
    padding: 13px 15px;
    margin: 0;
    line-height: 1.5;
  }
  .qv-staff-notice svg { flex-shrink: 0; color: #ea8a3c; }

  /* ── Binding-consent row ──────────────────────────────────────────────── */
  .qv-consent {
    display: flex;
    align-items: flex-start;
    gap: 11px;
    padding: 13px 15px;
    background: #f8fafc;
    border: 1.5px solid #e2e8f0;
    border-radius: 12px;
    cursor: pointer;
    transition: border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
  }
  .qv-consent:hover { border-color: rgba(2, 181, 187, 0.45); background: #f0fdfe; }
  .qv-consent--checked {
    border-color: rgba(2, 181, 187, 0.55);
    background: linear-gradient(135deg, rgba(2, 181, 187, 0.07) 0%, #f0fdfe 100%);
    box-shadow: 0 0 0 3px rgba(2, 181, 187, 0.1);
  }
  .qv-consent__check {
    margin-top: 2px;
    width: 18px;
    height: 18px;
    accent-color: #02b5bb;
    flex-shrink: 0;
    cursor: pointer;
  }
  .qv-consent__text {
    font-size: 13px;
    color: #475569;
    line-height: 1.55;
  }
  .qv-legal-link {
    color: #0a7e82;   /* darkened from #02b5bb (~2.5:1) → #0a7e82 (~4.7:1) on white */
    font-weight: 700;
    text-decoration: none;
    border-bottom: 1px solid rgba(10, 126, 130, 0.32);
    transition: border-color 0.15s ease;
  }
  .qv-legal-link:hover { border-color: #0a7e82; }


  .qv-name-input {
    width: 100%;
    padding: 13px 16px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    font-size: 15px;
    box-sizing: border-box;
    background: #ffffff;
    color: #0f172a;
    font-family: inherit;
    outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .qv-name-input::placeholder { color: #64748b; }  /* raised from #94a3b8 (~2.5:1) → #64748b (~4.8:1) */
  .qv-name-input:focus {
    border-color: #02b5bb;
    box-shadow: 0 0 0 3px rgba(2,181,187,0.15);
  }

  /* ── Accept button ────────────────────────────────────────────────────── */
  .qv-accept-btn {
    background: linear-gradient(135deg, #02b5bb 0%, #0a8a8e 100%);
    color: #fff;
    border: none;
    padding: 0 32px;
    height: 56px;
    border-radius: 999px;
    font-size: 17px;
    font-weight: 800;
    cursor: pointer;
    width: 100%;
    letter-spacing: -0.01em;
    box-shadow: 0 4px 14px rgba(2,181,187,0.40);
    transition: box-shadow 0.2s, transform 0.2s, filter 0.2s;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  .qv-accept-btn:hover:not(:disabled) {
    box-shadow: 0 8px 28px rgba(2,181,187,0.52);
        filter: brightness(1.07);
  }
  .qv-accept-btn:active:not(:disabled) {
    transform: translateY(0);
    filter: brightness(0.97);
    box-shadow: 0 2px 8px rgba(2,181,187,0.32);
  }
  .qv-accept-btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }

  /* ── Error message ────────────────────────────────────────────────────── */
  .qv-error-msg {
    color: #dc2626;
    font-size: 13px;
    margin: 0;
    background: #fef2f2;
    border: 1px solid #fecaca;
    padding: 10px 14px;
    border-radius: 8px;
    font-weight: 600;
  }

  /* ── Accepted celebration card ────────────────────────────────────────── */
  .qv-accepted {
    text-align: center;
    padding: 32px 24px;
    background: linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%);
    border-radius: 14px;
    border: 1px solid #bbf7d0;
    animation: celebrationPop 0.5s cubic-bezier(0.22, 0.61, 0.36, 1) both;
    margin-top: 8px;
  }
  .qv-accepted p {
    margin: 0 0 6px;
    font-size: 20px;
    color: #059669;
    font-weight: 800;
    letter-spacing: -0.02em;
  }
  .qv-accepted-sub {
    font-size: 14px;
    color: #64748b;
    line-height: 1.55;
  }

  /* ── Mobile responsive ────────────────────────────────────────────────── */
  @media (max-width: 640px) {
    .qv-container {
      max-width: 100%;
      margin: 0;
      padding: 24px 18px;
      border-radius: 0;
      box-shadow: none;
      animation: none;
    }
    .qv-title { font-size: 21px; }
    .qv-table th,
    .qv-table td { padding: 10px 10px; }
    .qv-accept-section {
      margin: 0 -18px -24px;
      padding: 20px 18px 24px;
      border-radius: 0;
    }
    .qv-accept-btn { font-size: 15px; height: 50px; }
  }

</style>

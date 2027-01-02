// ─── CONFIG ────────────────────────────────────────────────────────────────
// Product direction note:
// Build changes as if SoloPrint may be sold to other small 3D print businesses.
// Prefer configurable settings, reusable wording, and owner-agnostic behavior
// over hardcoded assumptions tied to a single seller whenever practical.
const OWNER_EMAIL     = 'jeffsolo49@gmail.com';
const MAX_ITEMS       = 10;
const SUPA_URL        = 'https://xpssamjjyarajtwtrwqx.supabase.co';
const SUPA_KEY        = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhwc3NhbWpqeWFyYWp0d3Ryd3F4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUyMjIxNjMsImV4cCI6MjA5MDc5ODE2M30.nGzAlBtFxdGHLSMThRGTgGH4-0ijpStMSDy2UDApyaM';

// Prices, roll rules, reminder timing and the Venmo username are owner settings (Site Settings -> Prices
// and rules); the defaults and the pricing math are in email-templates.js (RULE_DEFAULTS, printPrice).
const FIL_LABEL = { black: 'Black', white: 'White', color: 'Color', special: 'Special Request', special_order: 'Special order (own roll)' };
const AUSTIN_TIMEZONE = 'America/Chicago';
const MODEL_LIBRARY_KEY = 'soloprint_model_library_v1';
const CLIENT_HISTORY_EMAIL_KEY = 'soloprint_client_history_email_v1';   // old key: customers used to be recognized by email alone
const ORDER_KEYS_KEY = 'soloprint_order_keys_v1';
// Each order has a random private key (12 characters, made by the database; earlier keys were longer). A customer's links carry it, and it
// is the only thing that opens an order: an email address alone shows nothing.
const ORDER_KEY = /^[A-Za-z0-9_-]{10,128}$/;
const OWNER_SESSION_KEY = 'soloprint_owner_session_v1';
const OWNER_SESSION_MS = 60 * 60 * 1000;
// Name of the customer tab that shows finished work with prices.
// The past work page's name (owner-editable in Settings -> Site text).
function galleryName() { return t('navGallery'); }
// Link-preview service used to pull a model's image and title (model sites block direct browser fetches).
const PREVIEW_API = 'https://api.microlink.io/?url=';
// The SoloPrint Google Apps Script (email/Code.gs) also looks up print time and grams for MakerWorld links.
const LOOKUP_API = 'https://script.google.com/macros/s/AKfycbxiOXN2535JUBDF_-Jvr7wF-X2rE5U34_BrC66Y8vEG5pFpokhBFImoHHQQZtJc3wGWIA/exec';
const NOTIF_READ_KEY = 'soloprint_notif_read_v1';
const NOTIF_ALERTED_KEY = 'soloprint_notif_alerted_v1';
const NOTIF_PREFS_KEY = 'soloprint_notif_prefs_v1';
const ORDER_PHASES = [
  { id: 'estimate', label: 'Reviewing' },
  { id: 'details_check', label: 'Reviewing' },   // same step as Reviewing: asking the customer to confirm details happens inside it
  { id: 'quote_sent', label: 'Quote Ready' },
  { id: 'order_received', label: 'Confirmed & Printing' },   // Printing ('production') is part of this step; old orders are read as this
  { id: 'final_payment_needed', label: 'Printing Complete' },
  { id: 'ready_to_ship', label: 'Ready to Ship' },
  { id: 'delivered', label: 'Shipped' }
];
const PAYMENT_PHASES = [
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'payment_requested', label: 'Payment Requested' },
  { id: 'deposit_received', label: 'Deposit Received' },   // sets their place in the order queue
  { id: 'payment_received', label: 'Payment Received' }
];
// ──────────────────────────────────────────────────────────────────────────

function blankOwnerCalculator() {
  return {
    link: '',
    name: '',
    hours: '',
    minutes: '',
    grams: '',
    qty: 1,
    filType: 'white',
    color: '',        // main color: a color id from Site Settings, or '' to use the filament type
    extras: [],       // more colors: [{ color: id or filament type, grams }]
    lastResult: null
  };
}

let state = {
  view: 'client', ownerUnlocked: false,
  batches: [], clientTab: 'gallery', ownerTab: 'dashboard', ordersTab: 'pending',
  gallery: [], galleryLoaded: false, galleryError: false, galleryForm: null, galleryOpen: '',
  draftItems: [blankItem()],
  clientName: '', clientEmail: '', historyEmail: '', tokens: [], linksEmail: '', linksNote: '', pendingOwnerOrder: '', pendingReview: false, deskOpen: false, deskTab: 'need', deskOrder: '', customerQuery: '', notesOpen: {}, overviewOpen: false,
  modelLibrary: {}, libraryEditingKey: '', analyticsQuery: '', ownerCalculator: blankOwnerCalculator(),
  synced: false, loading: true
};

let libraryAutoSaveTimer = null;
let librarySaveState = 'saved';

function blankItem() {
  return {
    link: '', name: '', grams: null, filType: 'black', qty: 1, notes: '', fetching: false,
    printHours: '', printMinutes: '',
    knownMinutes: null, knownFromLibrary: false, knownPrompted: false,
    previewImage: '', previewLoading: false, estimateSource: '', estimateNote: '',
    imageLinks: [], mode: '', color: '', colorId: '', specialColor: '', useLeftover: false, leftoverFrom: '', extraColors: [], showTime: false,
    galleryId: '', designParts: [], modeDrafts: {}
  };
}

// ── SUPABASE ──────────────────────────────────────────────────────────────
// Owner requests carry the signed-in owner's token; everyone else uses the public key,
// which the database rules (supabase/security.sql) limit to the customer RPCs.
async function supaFetch(path, opts = {}) {
  let ownerToken = state.ownerUnlocked ? getOwnerToken() : '';
  // The owner's login ran out while the page was open: renew it, or ask for the password again. Never carry on as a
  // logged-out visitor, which sees no orders or private data and would make everything look deleted.
  if (state.ownerUnlocked && !ownerToken) {
    if (await refreshOwnerSession()) ownerToken = getOwnerToken();
    if (!ownerToken) {
      clearOwnerSession();
      state.ownerUnlocked = false;
      render();
      throw new Error('Owner login expired');
    }
  }
  const res = await fetch(`${SUPA_URL}/rest/v1${path}`, {
    ...opts,
    headers: {
      'apikey': SUPA_KEY,
      'Authorization': `Bearer ${ownerToken || SUPA_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation',
      ...(opts.headers || {})
    }
  });
  if (res.status === 401 && ownerToken) {
    if (!opts._retried && await refreshOwnerSession()) return supaFetch(path, { ...opts, _retried: true });
    clearOwnerSession();
    state.ownerUnlocked = false;
    render();
  }
  if (!res.ok) throw new Error(`Supabase error ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// The owner dashboard loads open orders plus the last 90 days; Sales Data and "Load all" fetch everything.
const RECENT_ORDER_DAYS = 90;
function ownerJobsQuery() {
  if (state.ownerHistoryAll) return '/jobs?order=created_at.asc';
  const since = new Date(Date.now() - RECENT_ORDER_DAYS * 864e5).toISOString();
  return `/jobs?or=(data->>phase.is.null,data->>phase.neq.delivered,created_at.gte.${encodeURIComponent(since)})&order=created_at.asc`;
}

async function loadAllOrders() {
  state.ownerHistoryAll = true;
  await loadBatches();
  render();
}

// The owner's view loads every order. A customer's view (asCustomer) loads only the orders whose private keys this browser holds.
async function loadBatches(asCustomer = false) {
  try {
    const rows = asCustomer
      ? (state.tokens.length ? await supaFetch('/rpc/customer_orders', { method: 'POST', body: JSON.stringify({ p_tokens: state.tokens }) }) || [] : []).map(data => ({ data }))
      : await supaFetch(ownerJobsQuery());
    state.batches = (rows || []).map(r => normalizeBatch(r && r.data)).filter(Boolean);
    if (!asCustomer) { await Promise.all([loadOwnerPrivate(), loadOwnerMessages(), fetchColorIdeas(), fetchLeads(), loadCustomerReviews()]); applyPreview(); seedWikiNotes(); syncTopWork(); syncSoonCounts(); }
    else {
      // Forget keys whose order no longer exists, and remember whose requests these are (for the page heading and rolls).
      const keep = state.tokens.filter(t => state.batches.some(b => b.accessToken === t));
      if (keep.length !== state.tokens.length) { state.tokens = keep; persistOrderKeys(); }
      const last = state.batches[state.batches.length - 1];
      if (last && last.clientEmail) state.historyEmail = String(last.clientEmail).trim().toLowerCase();
      await loadCustomerMessages();
    }
    state.synced = true;
    state.loadFailed = false;
  } catch(e) {
    console.error('Load error:', e);
    state.synced = false;
    state.loadFailed = !asCustomer && state.ownerUnlocked;
  }
}

async function upsertBatch(batch) {
  try {
    const normalized = normalizeBatch(batch);
    await supaFetch('/jobs', {
      method: 'POST',
      headers: { 'Prefer': 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({ id: normalized.id, data: normalized })
    });
    if (state.ownerUnlocked && orderIsPreorder(normalized)) setTimeout(syncTopWork, 300);
    return true;
  } catch(e) {
    console.error('Upsert error:', e);
    alert("Couldn't save this change to the database. If you were logged out, log in again and retry.");
    return false;
  }
}

// Customers can only create new requests; returns the new order's private key, or false if the save failed.
async function submitBatchRemote(batch) {
  try {
    // The owner's own prices and charges are never set by a customer (the database drops them too).
    const job = normalizeBatch(batch);
    job.extraCharges = [];
    delete job.depositAt; delete job.depositAmount; delete job.paidAt;
    job.items.forEach(it => { it.ownerPrice = null; });
    const key = await supaFetch('/rpc/submit_job', { method: 'POST', body: JSON.stringify({ job }) });
    return typeof key === 'string' && ORDER_KEY.test(key) ? key : false;
  } catch (e) {
    console.error('Submit error:', e);
    return false;
  }
}

async function deleteBatchRemote(id) {
  try { await supaFetch(`/jobs?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' }); setTimeout(syncTopWork, 300); } catch(e) { console.error(e); }
}


// ── PRICING ───────────────────────────────────────────────────────────────
// Color name when the customer picked one of the owner's colors, otherwise Black / White / Special Request.
function filamentLabel(it) {
  const extras = (it && Array.isArray(it.extraColors) ? it.extraColors : [])
    .map(p => ` + ${p.name}${p.filType === 'leftover' ? ' (leftover roll)' : ''}`).join('');
  if (it && it.color) return it.color + extras;
  if (it && it.filType === 'special_order') return `Special order: ${it.specialColor || 'color/material not given'}${it.useLeftover ? ' (from their leftover roll)' : ''}${extras}`;
  return (FIL_LABEL[it && it.filType] || 'Black') + extras;
}

// Today's prices, or the prices an order was quoted with.
function currentRules() { return shopRules(state.settings); }
function rulesFor(batch) { return orderRules(batch, state.settings); }

// Pass an item to price all of its colors, or a filament type for a single-color price.
function calcPerPrint(mins, grams, filType, rules = currentRules()) {
  const fixed = filType && typeof filType === 'object' ? fixedPrice(filType) : null;
  if (fixed !== null) return saleAdjust(fixed + addOnCharge(filType, rules), filType);   // a sale or bundle discount comes off a set price too
  if (!mins || !grams) return null;
  return printPrice(mins, grams, filType, rules);
}

// Per-gram rate for an item (multi-color prints split the grams evenly between their colors).
function itemRate(it, rules = currentRules()) {
  return colorsRate(it, rules);
}
function byName(a, b) {
  return String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base', numeric: true });
}
// The lines under a price: base fee, print time and filament, each times the quantity.
function priceBreakdown(minutes, grams, rate, qty, rules) {
  const perPrint = rules.baseFee + minutes * rules.minuteRate + grams * rate;
  return [
    `$${rules.baseFee.toFixed(2)} flat × ${qty} = $${(rules.baseFee * qty).toFixed(2)}`,
    `${fmtMinutesWithHours(minutes)} × $${rules.minuteRate} × ${qty} = $${(minutes * rules.minuteRate * qty).toFixed(2)}`,
    `${Number(grams).toFixed(1)}g × $${rate.toFixed(3)} × ${qty} = $${(grams * rate * qty).toFixed(2)}`
  ].concat(qty > 1 ? [`$${perPrint.toFixed(2)} per print × ${qty}`] : []).join('\n');
}

function calcTotal(mins, grams, filType, qty, rules = currentRules()) {
  const pp = calcPerPrint(mins, grams, filType, rules);
  return pp !== null ? pp * qty : null;
}
function fmtTime(m) {
  const h = Math.floor(m / 60), mm = Math.round(m % 60);
  return h > 0 ? `${h}h ${mm}m` : `${mm}m`;
}
function fmtMinutesWithHours(m) {
  if (!m && m !== 0) return '';
  const mins = Number(m);
  if (!Number.isFinite(mins)) return '';
  return `${mins} min (${fmtTime(mins)})`;
}
function hoursFromMinutes(minutes) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return '';
  return String(Math.floor(Math.round(value) / 60));
}
function minuteRemainder(minutes) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return '';
  return String(Math.round(value) % 60);
}
function minutesFromHours(hours) {
  const value = Number(hours);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 60) : null;
}
function totalPrintMinutes(hours, minutes) {
  const hourValue = Number(hours) || 0;
  const minuteValue = Number(minutes) || 0;
  const total = Math.round(hourValue * 60 + minuteValue);
  return total > 0 ? total : null;
}
function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function phaseLabel(phaseId) {
  return (ORDER_PHASES.find(p => p.id === phaseId) || ORDER_PHASES[0]).label;
}

function phaseIndex(phaseId) {
  return ORDER_PHASES.findIndex(p => p.id === phaseId);
}

// Customer-facing wording for the order tracker on "My Requests".
// Customer step names and descriptions: SITE_TEXT (step_*, stepInfo_*) in features.js.

function stampPhase(batch, phase) {
  batch.phaseHistory = { ...(batch.phaseHistory || {}) };
  if (!batch.phaseHistory[phase]) batch.phaseHistory[phase] = new Date().toISOString();
}

function itemsSubtotal(batch) {
  const rules = rulesFor(batch);
  return batch.items.reduce((s, it) => s + (calcTotal(it.minutes, it.grams, it, it.qty, rules) || 0), 0);
}

// Cost of the special order roll; defaults to the usual roll price (or 0 when every special color comes
// from the customer's leftover roll) until the owner sets it.
function specialOrderCost(batch) {
  return rollCharge(batch, rulesFor(batch));
}

function orderSum(batch) {
  return itemsSubtotal(batch) + specialOrderCost(batch) + extraChargesTotal(batch);
}

function batchTotal(batch) {
  if (!isBatchQuoteReady(batch)) return null;
  return orderSum(batch);
}

function venmoPayUrl(batch, total, kind) {
  const note = venmoNote(batch, kind);
  return `https://venmo.com/${encodeURIComponent(currentRules().venmo)}?txn=pay&amount=${total.toFixed(2)}&note=${encodeURIComponent(note)}`;
}

// Pay at checkout: when a request has an automated price (every item priced, and it ships or is picked up), the customer can
// send that amount by Venmo right away: the print plus the shipping deposit when it ships. It is only a note on the order
// (`checkoutPay` { amount, at }); the owner matches it in Venmo and later refunds the difference or asks for more.
function checkoutAmount(batch) {
  if (!featureOn('checkoutPay') || !currentRules().venmo || !isBatchQuoteReady(batch) || !payUpFront(batch)) return 0;
  const sum = orderSum(batch);
  return sum > 0 ? Math.round((sum + shipDue(batch, rulesFor(batch))) * 100) / 100 : 0;
}
function cleanCheckoutPay(v) {
  const amount = v && Number(v.amount) > 0 ? Math.min(100000, Math.round(Number(v.amount) * 100) / 100) : 0;
  return amount ? { amount, at: cleanIso(v.at) } : undefined;
}
// The "pay the automated price now" button (before the owner has confirmed the order).
function renderCheckoutPay(batch, sent) {
  const amount = batch.checkoutPay && batch.checkoutPay.amount;
  if (!sent && state.sentNote && state.sentNote.orderId === batch.id) return '';   // the sent note shows it
  if (!amount || !featureOn('checkoutPay') || !currentRules().venmo || batch.paymentStatus !== 'unpaid' || phaseIndex(batch.phase || 'estimate') >= phaseIndex('order_received')) return '';
  const ship = shipDue(batch, rulesFor(batch));
  return `<div class="checkout-pay" id="checkout-pay${sent ? '-sent' : ''}">
    <a class="btn-venmo" href="${esc(venmoPayUrl(batch, amount, 'full'))}">${esc(t('checkoutPayButton').replace('{amount}', '$' + amount.toFixed(2)))}</a>
    <div class="order-action-sub">${esc(t('checkoutPayNote').replace('{amount}', '$' + amount.toFixed(2)))}${ship ? ` That includes a $${ship.toFixed(2)} shipping deposit.` : ''} Opens Venmo with the amount filled in.</div></div>`;
}

// Next step the customer can take on an order: approve the quote, then pay once the owner confirms.
function renderCustomerOrderAction(batch) {
  return renderCheckoutPay(batch) + renderCustomerOrderActionMain(batch);
}
function renderCustomerOrderActionMain(batch) {
  const phase = batch.phase || 'estimate';
  const total = batchTotal(batch);
  if (phase === 'quote_sent') {
    if (batch.customerApprovedAt) {
      return `<div class="order-action"><strong>Thanks!</strong> We got your go-ahead and will confirm your order soon.</div>`;
    }
    return `<div class="order-action">
      ${batch.designTerms ? `<div class="design-terms">
        <div class="design-terms-text" tabindex="0" role="region" aria-label="Custom design terms">${esc(batch.designTerms)}</div>
        <label class="special-order-check" style="font-size:14px;"><input type="checkbox" id="terms-agree-${esc(batch.id)}" /> I have read and agree to the custom design terms</label>
        <div class="alert error" id="terms-err-${esc(batch.id)}"></div>
      </div>` : ''}
      <button class="btn-primary" id="customer-approve-${esc(batch.id)}" type="button" onclick="customerApproveQuote('${esc(batch.id)}')">Looks good, I'd like to order</button>
      <div class="order-action-sub">${featureOn('autoDeposit') ? "Tapping this confirms your details, and I'll send you the payment request right away. Nothing is charged until you pay it." : "Nothing is charged yet. We'll confirm we can make your order before asking for payment."}</div>
    </div>`;
  }
  if (phaseIndex(phase) >= phaseIndex('order_received')) {
    if (batch.paymentStatus === 'payment_received') {
      return `<div class="order-action"><strong>Payment received.</strong> Thank you!</div>`;
    }
    const rules = rulesFor(batch);
    if (batch.paymentStatus === 'deposit_received' && currentRules().venmo && total) {
      const done = phaseIndex(phase) >= phaseIndex('final_payment_needed');
      const fp = finalPayment(batch, total, rules);
      const left = done ? fp.remainder : amountLeft(batch, total, rules);
      return `<div class="order-action"><strong>Deposit received ($${depositAmount(batch, total, rules).toFixed(2)}).</strong> Thank you!
        ${left > 0 ? `<a class="btn-venmo" href="${esc(venmoPayUrl(batch, left, 'balance'))}">Pay the rest${done ? ' and shipping deposit' : ''}, $${left.toFixed(2)}, with Venmo</a>
        <div class="order-action-sub">${done ? esc(shippingDepositNote(rules)) : `Due when your order is ready, as a second Venmo payment (you can pay it now if you like). A $${(Number(rules.shippingFee) || 0).toFixed(2)} shipping deposit is added then. It is partly refunded based on the actual postage cost.`}</div>` : ''}
      </div>`;
    }
    if (currentRules().venmo && total && phaseIndex(phase) >= phaseIndex('final_payment_needed')) {
      const owe = balanceDue(batch, total, rules);
      return `<div class="order-action">
        <a class="btn-venmo" href="${esc(venmoPayUrl(batch, owe, 'balance'))}">Pay the rest and shipping deposit, $${owe.toFixed(2)}, with Venmo</a>
        <div class="order-action-sub">${esc(shippingDepositNote(rules))} We'll mark it received once it comes through.</div>
      </div>`;
    }
    if (currentRules().venmo && total) {
      const deposit = depositAmount(batch, total, rules);
      const offerDeposit = !payUpFront(batch) && batch.phase === 'order_received' && deposit > 0 && deposit < total;
      const due = amountLeft(batch, total, rules), ship = shipDue(batch, rules), fee = (Number(rules.shippingFee) || 0).toFixed(2);
      const shipLine = payUpFront(batch)
        ? (ship ? `This includes a $${ship.toFixed(2)} shipping deposit. After I mail it, I refund the part that isn't spent on packaging and postage, based on the real cost.` : 'You chose pickup, so there is no shipping charge.')
        : `Shipping is extra: a $${fee} shipping deposit is collected with your final payment and partly refunded based on the actual postage cost.`;
      return `<div class="order-action">
        ${offerDeposit ? `<a class="btn-venmo" href="${esc(venmoPayUrl(batch, deposit, 'deposit'))}">Pay the ${Math.round(deposit / total * 100)}% deposit, $${deposit.toFixed(2)}, with Venmo</a>` : ''}
        <a class="${offerDeposit ? 'btn-secondary btn-venmo-full' : 'btn-venmo'}" href="${esc(venmoPayUrl(batch, due, 'full'))}">Pay ${offerDeposit ? 'in full, ' : ''}$${due.toFixed(2)} with Venmo</a>
        <div class="order-action-sub">${offerDeposit ? `Pay a deposit now and the rest when your print is done (two Venmo payments), or pay in full now (one Venmo payment). ` : ''}${shipLine} Opens Venmo with the amount filled in.${featureOn('queue') && batch.phase === 'order_received' ? ' Your place in line is set when your payment comes in.' : ''} We'll mark it received once it comes through.</div>
      </div>`;
    }
  }
  return '';
}

async function customerApproveQuote(batchId) {
  const agree = document.getElementById(`terms-agree-${batchId}`);
  if (agree && !agree.checked) {
    showAlert(`terms-err-${batchId}`, 'Please read the custom design terms and tick the box to agree before approving.', 'error');
    agree.focus();
    return;
  }
  const btn = document.getElementById(`customer-approve-${batchId}`);
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  await loadBatches(true);
  const b = state.batches.find(x => x.id === batchId);
  if (b && b.phase === 'quote_sent' && !b.customerApprovedAt) {
    try {
      await supaFetch('/rpc/customer_approve_quote', { method: 'POST', body: JSON.stringify({ p_token: b.accessToken }) });
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = "Looks good, I'd like to order"; }
      alert("We couldn't send your approval. Please try again in a moment.");
      return;
    }
    b.customerApprovedAt = new Date().toISOString();
    await loadBatches(true);   // the order may have moved on to the deposit request
  }
  const nb = state.batches.find(x => x.id === batchId);
  if (nb && nb.customerApprovedAt) state.approvedNotice = { id: batchId, sent: nb.phase !== 'quote_sent', email: nb.clientEmail || '' };   // what to tell them on screen
  render();
  if (state.approvedNotice) document.getElementById(`approved-note-${batchId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// The step bar ("pizza tracker") and, for customers, what the current step means.
function renderTrackerSteps(batch, withStatus = true) {
  const phase = batch.phase || 'estimate';
  const history = batch.phaseHistory || {};
  // Confirming details happens inside Reviewing, so it is not a step of its own.
  const phases = ORDER_PHASES.filter(p => p.id !== 'details_check');
  const currentIdx = Math.max(0, phases.findIndex(p => p.id === (phase === 'details_check' ? 'estimate' : phase)));
  const shortTime = iso => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const steps = phases.map((p, idx) => {
    const cls = idx < currentIdx || phase === 'delivered' ? 'done' : idx === currentIdx ? 'current' : '';
    const at = history[p.id] || (p.id === 'estimate' ? batch.createdAt : null);
    return `<div class="tracker-step ts-${idx + 1} ${cls}">
      <div class="tracker-dot">${cls === 'done' ? '✓' : idx + 1}</div>
      <div class="tracker-label">${esc(t('step_' + p.id))}</div>
      <div class="tracker-time">${cls && at ? shortTime(at) : idx === currentIdx + 1 && phase !== 'delivered' ? (p.id === 'delivered' && orderIsPreorder(batch) && preorderEtaText(batch) ? esc(preorderEtaText(batch)) : 'Next') : ''}</div>
    </div>`;
  }).join('');
  const deliveryInfo = [
    batch.deliveryDate && `Delivery: ${esc(batch.deliveryDate)}`,
    batch.deliveryTracking && `Tracking: ${esc(batch.deliveryTracking)}`
  ].filter(Boolean).join(' · ');
  return `<div class="tracker">${steps}</div>
    ${withStatus ? `<div class="tracker-status"><strong>${esc(t('step_' + phase))}:</strong> ${esc(t('stepInfo_' + phase))}${deliveryInfo ? `<div style="font-size:12px;color:var(--muted);margin-top:4px;">${deliveryInfo}</div>` : ''}</div>
    ${phase === 'details_check' && batch.detailsQuestions ? `<div class="details-questions"><strong>My questions for you:</strong><div style="white-space:pre-wrap;">${esc(batch.detailsQuestions)}</div><div class="field-help">Reply to my email with your answers.</div></div>` : ''}` : ''}`;
}

function renderOrderTracker(batch) {
  return `${renderTrackerSteps(batch)}
    ${renderOrderQueue(batch)}
    ${renderCustomerOrderAction(batch)}`;
}

function canAdvanceToPhase(currentPhase, nextPhase) {
  const currentIdx = phaseIndex(currentPhase || 'estimate');
  const nextIdx = phaseIndex(nextPhase || 'estimate');
  if (currentIdx < 0 || nextIdx < 0) return false;
  // Enforce sequential flow: stay on current phase or move exactly one step forward.
  return nextIdx === currentIdx || nextIdx === currentIdx + 1;
}

function paymentLabel(paymentStatus) {
  return t('pay_' + (PAYMENT_PHASES.find(p => p.id === paymentStatus) || PAYMENT_PHASES[0]).id);
}

function paymentIndex(paymentStatus) {
  return PAYMENT_PHASES.findIndex(p => p.id === (paymentStatus || 'unpaid'));
}

function canAdvancePayment(currentStatus, nextStatus) {
  const currentIdx = paymentIndex(currentStatus);
  const nextIdx = paymentIndex(nextStatus);
  if (currentIdx < 0 || nextIdx < 0) return false;
  // Only forward (a customer can skip the deposit and pay in full).
  return nextIdx >= currentIdx;
}

function isBatchQuoteReady(batch) {
  return !!(batch && Array.isArray(batch.items) && batch.items.length && batch.items.every(itemPriced));
}

// Orders come from a shared database, so coerce every field to the shape the UI
// expects before anything renders it (ids and filament types end up in HTML attributes).
function cleanText(value, max = 2000) {
  return typeof value === 'string' ? value.slice(0, max) : (typeof value === 'number' ? String(value) : '');
}
function cleanNumber(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function cleanIso(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : '';
}
function cleanFilType(value) {
  return Object.prototype.hasOwnProperty.call(FIL_LABEL, value) ? value : 'black';
}
function cleanImageLinks(list) {
  return (Array.isArray(list) ? list : []).map(u => safeImageUrl(cleanText(u, 500))).filter(Boolean).slice(0, 5);
}
function parseImageLinks(text) {
  return cleanImageLinks([...new Set(String(text || '').split(/[\s,]+/))]);
}

// Thumbnails for customer photo links; falls back to a text link when the URL isn't a direct image.
function renderPhotoLinks(links) {
  const list = cleanImageLinks(links);
  if (!list.length) return '';
  return `<div class="photo-links">${list.map((u, n) => `
    <a class="photo-link" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="Open photo ${n + 1}">
      <img src="${esc(u)}" alt="Photo ${n + 1}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('broken')" /><span>Photo ${n + 1} ↗</span>
    </a>`).join('')}</div>`;
}

function updateImageLinks(i, text) {
  if (!state.draftItems[i]) return;
  state.draftItems[i].imageLinks = parseImageLinks(text);
  const el = document.getElementById(`photo-previews-${i}`);
  if (el) el.innerHTML = renderPhotoLinks(state.draftItems[i].imageLinks);
}

function cleanItem(it) {
  it = it && typeof it === 'object' ? it : {};
  return {
    ...blankItem(),
    link: cleanText(it.link, 500),
    name: cleanText(it.name, 200),
    notes: cleanText(it.notes),
    // Special orders saved by the first version used 'special' with a typed color and no stocked color.
    filType: it.filType === 'special' && !it.colorId && it.specialColor ? 'special_order' : cleanFilType(it.filType),
    qty: Math.max(1, Math.min(999, parseInt(it.qty, 10) || 1)),
    minutes: cleanNumber(it.minutes),
    grams: cleanNumber(it.grams),
    printHours: cleanText(it.printHours, 10),
    printMinutes: cleanText(it.printMinutes, 10),
    knownMinutes: cleanNumber(it.knownMinutes),
    knownFromLibrary: it.knownFromLibrary === true,
    previewImage: safeImageUrl(it.previewImage),
    estimateSource: cleanText(it.estimateSource, 200),
    imageLinks: cleanImageLinks(it.imageLinks),
    mode: ['link', 'idea', 'gallery'].includes(it.mode) ? it.mode : '',
    color: cleanText(it.color, 40),
    colorId: /^[a-z0-9-]{1,40}$/.test(String(it.colorId)) ? it.colorId : '',
    specialColor: cleanText(it.specialColor, 60),
    useLeftover: it.useLeftover === true,
    leftoverFrom: /^[A-Za-z0-9_-]{1,64}$/.test(String(it.leftoverFrom)) ? it.leftoverFrom : '',
    mainParts: cleanText(it.mainParts, 200),
    logo: it.logo === true,   // "Add my company logo" add-on (rules.logoPrice per print)
    preorder: it.preorder === true,   // from a design marked Pre-order (made first come, first served)
    versionId: /^[A-Za-z0-9_-]{1,40}$/.test(String(it.versionId)) ? it.versionId : '',   // single / double...
    packIncluded: it.packIncluded === true,
    askOrder: it.askOrder === true,
    matchOrder: cleanText(it.matchOrder, 40).trim(),
    colorFeeIncluded: it.colorFeeIncluded === true,
    designFee: Math.min(1000, Math.max(0, Number(it.designFee) || 0)),
    editionId: /^[A-Za-z0-9_-]{1,40}$/.test(String(it.editionId)) ? it.editionId : '',
    editionName: cleanText(it.editionName, 40).trim(),
    groupMerge: Object.fromEntries(Object.entries(it.groupMerge && typeof it.groupMerge === 'object' ? it.groupMerge : {}).slice(0, 8).map(([k, v]) => [cleanText(k, 40), cleanText(v, 40)])),
    versionName: cleanText(it.versionName, 40).trim(),
    versionCount: Math.max(1, Math.min(4, parseInt(it.versionCount, 10) || 1)),
    needsPack: it.needsPack === true,
    packFor: /^[A-Za-z0-9_-]{1,64}$/.test(String(it.packFor)) ? it.packFor : '',   // a joining pack added with this design
    accessoryFor: /^[A-Za-z0-9_-]{1,64}$/.test(String(it.accessoryFor)) ? it.accessoryFor : '',   // an accessory picked on this design's page
    designParts: cleanDesignParts(it.designParts, true),
    basePrice: cleanNumber(it.basePrice),
    baseMinutes: cleanNumber(it.baseMinutes),   // a design's print time before add-ons   // a design's set price before add-ons (the owner re-reads it when quoting)
    extraColors: (Array.isArray(it.extraColors) ? it.extraColors : []).slice(0, 8).map(p => ({
      parts: cleanText(p && p.parts, 200),
      grams: cleanNumber(p && p.grams),
      name: cleanText(p && p.name, 60).trim(),
      filType: ['black', 'white', 'color', 'special', 'leftover'].includes(p && p.filType) ? p.filType : 'color',
      colorId: /^[a-z0-9-]{1,40}$/.test(String(p && p.colorId)) ? p.colorId : '',
      leftoverFrom: /^[A-Za-z0-9_-]{1,64}$/.test(String(p && p.leftoverFrom)) ? p.leftoverFrom : ''
    })).filter(p => p.name),
    galleryId: /^[A-Za-z0-9_-]{1,64}$/.test(String(it.galleryId)) ? it.galleryId : '',
    setPrice: cleanNumber(it.setPrice),
    salePct: Math.max(0, Math.min(90, Number(it.salePct) || 0)), saleOff: Math.max(0, Math.min(1000, Number(it.saleOff) || 0)), saleName: cleanText(it.saleName, 60),
    ownerPrice: it.ownerPrice !== null && it.ownerPrice !== undefined && it.ownerPrice !== '' && Number(it.ownerPrice) >= 0 && Number(it.ownerPrice) <= 100000 ? Number(it.ownerPrice) : null,
    modeDrafts: cleanModeDrafts(it.modeDrafts)
  };
}

// What a customer typed under each of the three choices, kept when they switch to another choice so
// switching back brings it back (and it's part of their saved draft).
const MODE_FIELDS = ['link', 'name', 'notes', 'imageLinks', 'previewImage', 'grams', 'printHours', 'printMinutes',
  'knownMinutes', 'knownFromLibrary', 'knownPrompted', 'estimateSource', 'estimateNote', 'showTime', 'galleryId', 'setPrice', 'designFee', 'salePct', 'saleOff', 'saleName'];
// The color choices belong to the choice they were made under: a past design's part colors must not be mixed up
// with the colors picked for "I have an idea", so they are kept and brought back with it.
const MODE_COLOR_FIELDS = ['filType', 'color', 'colorId', 'specialColor', 'useLeftover', 'leftoverFrom', 'extraColors', 'designParts', 'mainParts', 'basePrice', 'baseMinutes'];
function cleanModeDrafts(raw) {
  const out = {};
  ['link', 'idea', 'gallery'].forEach(mode => {
    const d = raw && typeof raw === 'object' && raw[mode];
    if (!d || typeof d !== 'object') return;
    const c = cleanItem({ ...d, modeDrafts: null });
    const kept = {};
    MODE_FIELDS.forEach(f => { kept[f] = f === 'printHours' || f === 'printMinutes' ? cleanText(d[f], 6) : c[f]; });
    MODE_COLOR_FIELDS.forEach(f => { if (c[f] !== undefined) kept[f] = c[f]; });
    if (hasModeContent(kept)) out[mode] = kept;
  });
  return out;
}
function hasModeContent(f) { return !!String(f.link || f.name || f.notes || '').trim() || !!(f.imageLinks && f.imageLinks.length); }

function normalizeBatch(batch) {
  if (!batch || typeof batch !== 'object') return null;
  const id = String(batch.id ?? '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  const phaseHistory = {};
  if (batch.phaseHistory && typeof batch.phaseHistory === 'object') {
    ORDER_PHASES.forEach(p => { const at = cleanIso(batch.phaseHistory[p.id]); if (at) phaseHistory[p.id] = at; });
  }
  batch = {
    ...batch,
    id,
    clientName: cleanText(batch.clientName, 120),
    clientEmail: cleanText(batch.clientEmail, 200),
    createdAt: cleanIso(batch.createdAt) || new Date(0).toISOString(),
    customerApprovedAt: cleanIso(batch.customerApprovedAt),
    deliveryNotes: cleanText(batch.deliveryNotes),
    checkoutPay: cleanCheckoutPay(batch.checkoutPay),   // what they were offered to pay by Venmo at checkout (the automated price)
    gift: cleanGift(batch.gift),   // "this is a gift": who for and a message
    delivery: batch.delivery === 'pickup' || batch.delivery === 'ship' ? batch.delivery : undefined,   // ship it (pays the shipping deposit) or pickup; missing = an older order
    shipAddress: cleanText(batch.shipAddress, 300).trim(),   // where to mail it (asked on the request form)
    preorderEta: cleanText(batch.preorderEta, 80).trim(),   // owner's expected print and ship time for a pre-order
    deliveryTracking: cleanText(batch.deliveryTracking, 200),
    deliveryDate: cleanText(batch.deliveryDate, 100),
    postageCost: batch.postageCost === '' || batch.postageCost === null || batch.postageCost === undefined || !(Number(batch.postageCost) >= 0) ? '' : Math.min(1000, Math.round(Number(batch.postageCost) * 100) / 100),
    finishedPhotos: (Array.isArray(batch.finishedPhotos) ? batch.finishedPhotos : []).map(safeImageUrl).filter(Boolean).slice(0, 6),
    stockTaken: batch.stockTaken === true,
    paidAt: cleanIso(batch.paidAt),
    depositAt: cleanIso(batch.depositAt),
    balancePaid: Number(batch.balancePaid) > 0 ? Math.round(Number(batch.balancePaid) * 100) / 100 : null,
    balancePaidAt: cleanIso(batch.balancePaidAt),
    shippingDepositPaid: Number(batch.shippingDepositPaid) > 0 ? Math.round(Number(batch.shippingDepositPaid) * 100) / 100 : null,
    refundSent: Number(batch.refundSent) > 0 ? Math.round(Number(batch.refundSent) * 100) / 100 : null,
    refundSentAt: cleanIso(batch.refundSentAt),
    manualEmail: batch.manualEmail && MANUAL_EMAILS.some(m => m.key === batch.manualEmail.key) && cleanIso(batch.manualEmail.at)
      ? { key: batch.manualEmail.key, at: cleanIso(batch.manualEmail.at),
          ...(String(batch.manualEmail.body || '').trim() ? { subject: cleanText(batch.manualEmail.subject, 200), body: cleanText(batch.manualEmail.body, 10000) } : {}) } : null,
    emailEdits: batch.emailEdits && cleanIso(batch.emailEdits.at) && batch.emailEdits.list && typeof batch.emailEdits.list === 'object'
      ? { at: cleanIso(batch.emailEdits.at), list: Object.fromEntries(Object.entries(batch.emailEdits.list).filter(([k, v]) => /^[a-z_]{1,40}$/.test(k) && v && String(v.body || '').trim()).slice(0, 4)
          .map(([k, v]) => [k, { subject: cleanText(v.subject, 200), body: cleanText(v.body, 10000) }])) } : null,
    manualEmails: (Array.isArray(batch.manualEmails) ? batch.manualEmails : []).filter(m => m && MANUAL_EMAILS.some(x => x.key === m.key) && cleanIso(m.at)).map(m => ({ key: m.key, at: cleanIso(m.at) })).slice(-30),
    depositAmount: Number(batch.depositAmount) > 0 ? Math.round(Number(batch.depositAmount) * 100) / 100 : null,
    rates: cleanQuoteRates(batch.rates),
    designTerms: cleanText(batch.designTerms, 4000),
    extraCharges: (Array.isArray(batch.extraCharges) ? batch.extraCharges : []).slice(0, 10)
      .map(c => ({ label: cleanText(c && c.label, 60).trim() || 'Special costs', amount: Math.max(0, Math.min(100000, Number(c && c.amount) || 0)) })),
    ownerEditedAt: cleanIso(batch.ownerEditedAt),
    owner_private: undefined,   // never in an order (customers can read their orders); client notes live in owner_private.clients
    detailsQuestions: cleanText(batch.detailsQuestions, 4000),
    detailsEmail: batch.detailsEmail && typeof batch.detailsEmail === 'object'
      ? { subject: cleanText(batch.detailsEmail.subject, 200), body: cleanText(batch.detailsEmail.body, 10000), at: cleanIso(batch.detailsEmail.at) } : null,
    specialOrderCost: Number.isFinite(Number(batch.specialOrderCost)) && batch.specialOrderCost !== null && batch.specialOrderCost !== '' && Number(batch.specialOrderCost) >= 0
      ? Math.min(Number(batch.specialOrderCost), 1000) : null,
    items: Array.isArray(batch.items) ? batch.items.slice(0, 50).map(cleanItem) : [],
    phaseHistory
  };
  const legacyStatus = batch.status;
  let phase = batch.phase;
  let paymentStatus = batch.paymentStatus;
  if (!phase) {
    phase = legacyStatus === 'quoted' ? 'quote_sent' : 'estimate';
  }
  if (phase === 'production') phase = 'order_received';
  if (!ORDER_PHASES.find(p => p.id === phase)) phase = 'estimate';
  // Old saved spellings of "paid": 'partial'/'paid' (first version) and 'payment_recieved' (until Oct 2026).
  if (paymentStatus === 'partial' || paymentStatus === 'paid' || paymentStatus === 'payment_recieved') paymentStatus = 'payment_received';
  if (!PAYMENT_PHASES.find(p => p.id === paymentStatus)) paymentStatus = 'unpaid';
  return {
    ...batch,
    phase,
    paymentStatus
  };
}

function orderTitle(batch) {
  if (!batch || !Array.isArray(batch.items) || !batch.items.length) return 'Untitled request';
  return batch.items.map(it => it.name || 'Unnamed').join(', ');
}

function normalizeModelKey(value) {
  return String(value || '').trim().toLowerCase();
}

function isOriginalDesignText(value) {
  const s = normalizeModelKey(value);
  return !!s && /(original\s*design|custom\s*design|my\s*design|own\s*design|designed\s*by\s*me|self\s*designed)/i.test(s);
}

function isSupportedModelLink(value) {
  const s = normalizeModelKey(value);
  return !!s && /(makerworld\.com|thingiverse\.com|printables\.com)/i.test(s);
}

function isDirectModelReference(value) {
  return isSupportedModelLink(value) || isOriginalDesignText(value);
}

function isWebUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

function titleCaseWords(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase());
}

function modelKeyFromItem(item) {
  const linkKey = normalizeModelKey(item.link);
  if (isSupportedModelLink(linkKey)) return `link:${linkKey}`;
  const nameKey = normalizeModelKey(item.name);
  return nameKey ? `name:${nameKey}` : '';
}

function loadModelLibrary() {
  try {
    const raw = localStorage.getItem(MODEL_LIBRARY_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    state.modelLibrary = parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    state.modelLibrary = {};
  }
}

// Saved Models live in Supabase (model_library table, supabase/library-and-backups.sql) so every device
// and every customer's browser sees them. localStorage is a cache and a fallback if Supabase is unreachable.
const LIBRARY_MIGRATED_KEY = 'soloprint_model_library_uploaded_v1';
let libraryRemote = null;      // key -> JSON of each entry as last seen in Supabase; null until loaded
let librarySyncTimer = null;

function persistModelLibrary() {
  try { localStorage.setItem(MODEL_LIBRARY_KEY, JSON.stringify(state.modelLibrary)); } catch (e) {}
  if (state.ownerUnlocked && libraryRemote) {
    clearTimeout(librarySyncTimer);
    librarySyncTimer = setTimeout(syncModelLibrary, 600);
  }
}

function cleanLibraryEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const minutes = cleanNumber(e.minutes), grams = cleanNumber(e.grams);
  if (!minutes || !grams) return null;
  return { link: cleanText(e.link, 500), name: cleanText(e.name, 200), minutes, grams, filType: cleanFilType(e.filType), updatedAt: cleanIso(e.updatedAt) };
}

async function loadRemoteLibrary() {
  let rows;
  try {
    rows = await supaFetch('/model_library?select=key,data');
  } catch (e) {
    return; // table not set up yet or offline: keep the local copy
  }
  const remote = {};
  (rows || []).forEach(r => {
    const entry = cleanLibraryEntry(r && r.data);
    if (entry && typeof r.key === 'string' && r.key.length <= 600) remote[r.key] = entry;
  });
  libraryRemote = Object.fromEntries(Object.entries(remote).map(([k, v]) => [k, JSON.stringify(v)]));
  let migrated = false;
  try { migrated = localStorage.getItem(LIBRARY_MIGRATED_KEY) === '1'; } catch (e) {}
  if (state.ownerUnlocked && !migrated) {
    // First time on this device: upload anything only saved in this browser, keeping the newer copy of each.
    Object.entries(state.modelLibrary || {}).forEach(([k, v]) => {
      const local = cleanLibraryEntry(v);
      if (local && (!remote[k] || (local.updatedAt || '') > (remote[k].updatedAt || ''))) remote[k] = local;
    });
    state.modelLibrary = remote;
    persistModelLibrary();
    await syncModelLibrary();
    try { localStorage.setItem(LIBRARY_MIGRATED_KEY, '1'); } catch (e) {}
  } else {
    state.modelLibrary = remote;
    try { localStorage.setItem(MODEL_LIBRARY_KEY, JSON.stringify(remote)); } catch (e) {}
  }
}

// Push the owner's changes: upsert entries that differ from Supabase, delete ones that were removed.
async function syncModelLibrary() {
  if (!state.ownerUnlocked || !libraryRemote) return;
  const upserts = [];
  Object.entries(state.modelLibrary || {}).forEach(([key, v]) => {
    const entry = cleanLibraryEntry(v);
    if (entry && libraryRemote[key] !== JSON.stringify(entry)) upserts.push({ key, data: entry });
  });
  const deletes = Object.keys(libraryRemote).filter(k => !state.modelLibrary[k]);
  try {
    if (upserts.length) {
      await supaFetch('/model_library', { method: 'POST', headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(upserts) });
      upserts.forEach(u => { libraryRemote[u.key] = JSON.stringify(u.data); });
    }
    for (const key of deletes) {
      await supaFetch(`/model_library?key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' });
      delete libraryRemote[key];
    }
  } catch (e) {
    console.error('Saved model sync error:', e);
  }
}

function loadOrderKeys() {
  state.historyEmail = '';
  try {
    localStorage.removeItem(CLIENT_HISTORY_EMAIL_KEY);   // an email alone no longer opens anything
    const saved = JSON.parse(localStorage.getItem(ORDER_KEYS_KEY) || '[]');
    state.tokens = (Array.isArray(saved) ? saved : []).filter(k => ORDER_KEY.test(String(k))).slice(0, 25);
  } catch (e) {
    state.tokens = [];
  }
}

function persistOrderKeys() {
  try {
    localStorage.setItem(ORDER_KEYS_KEY, JSON.stringify(state.tokens));
  } catch (e) {}
}

// Remembers an order's private key on this device, so My Requests shows it next time.
function addOrderKey(key) {
  key = String(key || '');
  if (!ORDER_KEY.test(key)) return;
  state.tokens = [key].concat(state.tokens.filter(k => k !== key)).slice(0, 25);
  persistOrderKeys();
}


// "Keep me logged in for 30 days": the browser keeps Supabase's refresh token (never the password) and quietly
// swaps it for a fresh one-hour login token. Logging out, or Log out everywhere, removes it.
const OWNER_REMEMBER_KEY = 'soloprint_owner_remember_v1';
const OWNER_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;

function persistOwnerSession(session, remember) {
  const expiresInMs = Math.min(OWNER_SESSION_MS, (Number(session.expires_in) || 3600) * 1000);
  ownerSession = { token: session.access_token, expiresAt: Date.now() + expiresInMs };
  try {
    localStorage.setItem(OWNER_SESSION_KEY, JSON.stringify(ownerSession));
    if (remember === true && session.refresh_token) {
      localStorage.setItem(OWNER_REMEMBER_KEY, JSON.stringify({ refresh: session.refresh_token, until: Date.now() + OWNER_REMEMBER_MS }));
    } else if (remember === false) {
      localStorage.removeItem(OWNER_REMEMBER_KEY);
    } else if (session.refresh_token && readOwnerRemember()) {
      // A refresh: keep the same 30-day window, use the newest refresh token.
      const r = readOwnerRemember();
      localStorage.setItem(OWNER_REMEMBER_KEY, JSON.stringify({ refresh: session.refresh_token, until: r.until }));
    }
  } catch (e) {}
}

function readOwnerRemember() {
  try {
    const r = JSON.parse(localStorage.getItem(OWNER_REMEMBER_KEY) || 'null');
    if (r && typeof r.refresh === 'string' && Number(r.until) > Date.now()) return r;
    if (r) localStorage.removeItem(OWNER_REMEMBER_KEY);
  } catch (e) {}
  return null;
}

let ownerRefreshing = null;
function refreshOwnerSession() {
  const r = readOwnerRemember();
  if (!r) return Promise.resolve(false);
  if (ownerRefreshing) return ownerRefreshing;
  ownerRefreshing = (async () => {
    try {
      const res = await fetch(`${SUPA_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { 'apikey': SUPA_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: r.refresh })
      });
      const session = await res.json().catch(() => ({}));
      if (!res.ok || !session.access_token) {
        if (res.status >= 400 && res.status < 500) { try { localStorage.removeItem(OWNER_REMEMBER_KEY); } catch (e) {} }
        return false;
      }
      persistOwnerSession(session);
      return true;
    } catch (e) { return false; } finally { ownerRefreshing = null; }
  })();
  return ownerRefreshing;
}

let ownerSession = null;
function getOwnerToken() {
  return ownerSession && ownerSession.expiresAt > Date.now() ? ownerSession.token : '';
}

function clearOwnerSession() {
  ownerSession = null;
  try { localStorage.removeItem(OWNER_SESSION_KEY); } catch (e) {}
}

function hasValidOwnerSession() {
  try {
    const raw = localStorage.getItem(OWNER_SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    const valid = !!(parsed && typeof parsed.token === 'string' && Number(parsed.expiresAt) > Date.now());
    if (!valid) { clearOwnerSession(); return false; }
    ownerSession = { token: parsed.token, expiresAt: Number(parsed.expiresAt) };
    return true;
  } catch (e) {
    clearOwnerSession();
    return false;
  }
}

function getKnownEstimate(item) {
  if (!item) return null;
  const linkKey = normalizeModelKey(item.link);
  if (linkKey && linkKey.includes('makerworld.com')) {
    const linkMatch = state.modelLibrary[`link:${linkKey}`];
    if (linkMatch) return linkMatch;
  }
  const nameKey = normalizeModelKey(item.name);
  if (nameKey) {
    const nameMatch = state.modelLibrary[`name:${nameKey}`];
    if (nameMatch) return nameMatch;
  }
  const key = modelKeyFromItem(item);
  return key ? (state.modelLibrary[key] || null) : null;
}

function saveKnownEstimate(item) {
  const key = modelKeyFromItem(item);
  if (!key || !item.minutes || !item.grams) return;
  state.modelLibrary[key] = {
    name: item.name || '',
    link: item.link || '',
    minutes: item.minutes,
    grams: item.grams,
    filType: item.filType || 'black',
    updatedAt: new Date().toISOString()
  };
  persistModelLibrary();
}

function saveModelLibraryEntry(entry) {
  const link = String(entry?.link || '').trim();
  const name = String(entry?.name || '').trim();
  const minutes = parseFloat(entry?.minutes);
  const grams = parseFloat(entry?.grams);
  const filType = cleanFilType(entry?.filType);

  const key = modelKeyFromItem({ link, name });
  if (!key) return { ok: false, error: 'Please enter a model link or model name.' };
  if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(grams) || grams <= 0) {
    return { ok: false, error: 'Please enter valid minutes and grams.' };
  }

  state.modelLibrary[key] = {
    link,
    name,
    minutes,
    grams,
    filType,
    updatedAt: new Date().toISOString()
  };
  persistModelLibrary();
  return { ok: true, key, entry: state.modelLibrary[key] };
}

function sortedLibraryEntries() {
  return Object.entries(state.modelLibrary || {})
    .sort((a, b) => {
      const aName = String(a[1]?.name || a[1]?.link || a[0] || '').toLowerCase();
      const bName = String(b[1]?.name || b[1]?.link || b[0] || '').toLowerCase();
      return aName.localeCompare(bName, 'en', { sensitivity: 'base' });
    });
}

function isSoldPhase(phase) {
  return ['order_received', 'production', 'final_payment_needed', 'ready_to_ship', 'delivered'].includes(phase || '');
}

function buildModelAnalyticsRows() {
  const rowsByKey = {};

  Object.entries(state.modelLibrary || {}).forEach(([key, entry]) => {
    rowsByKey[key] = {
      key,
      modelName: entry?.name || '',
      modelLink: entry?.link || '',
      quoteRequests: 0,
      quantityOrdered: 0,
      moneySold: 0,
      differentCustomers: new Set()
    };
  });

  (state.batches || []).forEach(batch => {
    (batch.items || []).forEach(item => {
      const key = modelKeyFromItem(item) || `fallback:${normalizeModelKey(item.name || item.link || '')}`;
      if (!rowsByKey[key]) {
        rowsByKey[key] = {
          key,
          modelName: item.name || '',
          modelLink: item.link || '',
          quoteRequests: 0,
          quantityOrdered: 0,
          moneySold: 0,
          differentCustomers: new Set()
        };
      }

      const row = rowsByKey[key];
      if (!row.modelName && item.name) row.modelName = item.name;
      if (!row.modelLink && item.link) row.modelLink = item.link;

      row.quoteRequests += 1;
      if (batch.clientEmail) row.differentCustomers.add(String(batch.clientEmail).toLowerCase());

      if (isSoldPhase(batch.phase)) {
        row.quantityOrdered += Number(item.qty) || 0;
        const total = calcTotal(item.minutes, item.grams, item, item.qty, rulesFor(batch));
        if (total !== null) row.moneySold += total;
      }
    });
  });

  return Object.values(rowsByKey)
    .map(row => ({ ...row, differentCustomers: row.differentCustomers.size }))
    .sort((a, b) =>
      String(a.modelName || a.modelLink || a.key).localeCompare(
        String(b.modelName || b.modelLink || b.key),
        'en',
        { sensitivity: 'base' }
      )
    );
}

function filteredModelAnalyticsRows() {
  const query = String(state.analyticsQuery || '').trim().toLowerCase();
  const rows = buildModelAnalyticsRows();
  if (!query) return rows;
  return rows.filter(row =>
    String(row.modelName || '').toLowerCase().includes(query) ||
    String(row.modelLink || '').toLowerCase().includes(query)
  );
}

function exportModelAnalyticsCSV() {
  const rows = filteredModelAnalyticsRows();
  const escCsv = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['Model Name', 'Model', 'Quote Requests', 'Orders', 'Money Sold', 'Customers'];
  const csv = [
    header.join(','),
    ...rows.map(row => [
      escCsv(row.modelName),
      escCsv(row.modelLink),
      row.quoteRequests,
      row.quantityOrdered,
      row.moneySold.toFixed(2),
      row.differentCustomers
    ].join(','))
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'soloprint-model-analytics.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

function normLibHeader(h) {
  return String(h || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseCSVLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { out.push(cur); cur = ''; }
      else cur += c;
    }
  }
  out.push(cur);
  return out.map(s => s.trim());
}

function parseCSVText(text) {
  let t = String(text || '');
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  const lines = t.split(/\r?\n/).filter(l => l.length);
  return lines.map(parseCSVLine);
}

function findLibColumnIndex(headers, patterns) {
  const nh = headers.map(normLibHeader);
  for (const pat of patterns) {
    const p = normLibHeader(pat);
    if (!p) continue;
    for (let i = 0; i < nh.length; i++) {
      if (nh[i] === p) return i;
    }
  }
  for (const pat of patterns) {
    const p = normLibHeader(pat);
    if (!p || p.length < 2) continue;
    for (let i = 0; i < nh.length; i++) {
      if (nh[i].includes(p)) return i;
    }
  }
  return -1;
}

function resolveFilamentFromImport(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'black';
  if (s.includes('special') || s === 's') return 'special';
  if (s.includes('white') || s === 'w') return 'white';
  if (s.includes('black') || s === 'b') return 'black';
  return 'black';
}

function importRowsIntoLibrary(rows) {
  const errors = [];
  if (!rows || rows.length < 2) {
    return { imported: 0, skipped: 0, errors: ['Need a header row and at least one data row.'] };
  }
  const headers = rows[0].map(c => String(c || ''));
  const li = findLibColumnIndex(headers, ['model link', 'makerworld link', 'url', 'link', 'makerworld']);
  const ni = findLibColumnIndex(headers, ['model name', 'name', 'title']);
  const mi = findLibColumnIndex(headers, ['minutes', 'min', 'print time (min)', 'print time', 'time (min)']);
  const gi = findLibColumnIndex(headers, ['grams', 'gram', 'weight', 'filament g', 'filament (g)', 'est grams', 'est. grams', 'g']);
  const fi = findLibColumnIndex(headers, ['filament type', 'fil type', 'material']);

  if (li < 0 && ni < 0) {
    return { imported: 0, skipped: 0, errors: ['Missing a Model Link or Model Name column.'] };
  }
  if (mi < 0 || gi < 0) {
    return { imported: 0, skipped: 0, errors: ['Missing Minutes and/or Grams columns.'] };
  }

  let imported = 0;
  let skipped = 0;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !row.length) { skipped++; continue; }
    const link = li >= 0 ? String(row[li] ?? '').trim() : '';
    const name = ni >= 0 ? String(row[ni] ?? '').trim() : '';
    const minutes = parseFloat(String(row[mi] ?? '').replace(/,/g, '').trim());
    const grams = parseFloat(String(row[gi] ?? '').replace(/,/g, '').trim());
    const filRaw = fi >= 0 ? row[fi] : '';
    const filType = resolveFilamentFromImport(filRaw);

    const key = modelKeyFromItem({ link, name });
    if (!key) {
      skipped++;
      errors.push(`Row ${r + 1}: need a model link or model name.`);
      continue;
    }
    if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(grams) || grams <= 0) {
      skipped++;
      errors.push(`Row ${r + 1}: invalid minutes or grams.`);
      continue;
    }

    state.modelLibrary[key] = {
      link,
      name,
      minutes,
      grams,
      filType,
      updatedAt: new Date().toISOString()
    };
    imported++;
  }
  persistModelLibrary();
  return { imported, skipped, errors };
}

function downloadLibraryTemplate() {
  const csv = 'Model Link,Model Name,Minutes,Grams,Filament Type\n' +
    'https://makerworld.com/en/models/123-example,,120,45.5,black\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'soloprint-model-library-template.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

function importModelLibrarySpreadsheet(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  if (input) input.value = '';
  if (!file) return;

  const lower = file.name.toLowerCase();
  const reader = new FileReader();
  reader.onerror = () => alert('Could not read that file.');
  reader.onload = (ev) => {
    try {
      let rows;
      if (lower.endsWith('.csv')) {
        rows = parseCSVText(ev.target.result);
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        if (typeof XLSX === 'undefined') {
          alert('Excel support did not load. Save as CSV or refresh the page.');
          return;
        }
        const data = new Uint8Array(ev.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
      } else {
        alert('Please upload a .csv or .xlsx file.');
        return;
      }

      const res = importRowsIntoLibrary(rows);
      let msg = `Imported ${res.imported} row(s). Skipped ${res.skipped}.`;
      if (res.errors.length) msg += '\n\n' + res.errors.slice(0, 12).join('\n');
      alert(msg);
      render();
    } catch (err) {
      alert('Import failed: ' + (err && err.message ? err.message : err));
    }
  };

  if (lower.endsWith('.csv')) reader.readAsText(file);
  else reader.readAsArrayBuffer(file);
}

function maybeOfferKnownEstimate(i) {
  const draft = state.draftItems[i];
  if (!draft || draft.knownFromLibrary || draft.knownPrompted) return;
  const known = getKnownEstimate(draft);
  if (!known) return;
  draft.knownPrompted = true;
  const accepted = window.confirm('Good news: we have printed this model before, so we can fill in an automated estimate of its print time and filament. This is not a final price; we will review your request and confirm your quote. Use the saved estimate?');
  if (!accepted) return;
  draft.knownFromLibrary = true;
  draft.knownMinutes = known.minutes;
  draft.grams = known.grams;
  if (!draft.name && known.name) draft.name = known.name;
  if (!draft.filType && known.filType) draft.filType = known.filType;
  render();
  showAlert('submit-ok', `Saved estimate filled in for "${draft.name || 'model'}". It's an automated estimate; we'll confirm your quote after reviewing your request.`, 'success');
}

function formatAustinTime(iso) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: AUSTIN_TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).format(new Date(iso));
}

// "Updated N min ago" in the header: when the live site was last published (Vercel's production deploy,
// as GitHub records it; the repo is public so no key is needed). Always shown once known: minutes, then hours, then days.
const DEPLOYS_URL = 'https://api.github.com/repos/jeffsolo49/soloprint/deployments?environment=Production&per_page=1';
let lastUpdateAt = 0;
function updateBadgeText(now = Date.now()) {
  const mins = Math.floor((now - lastUpdateAt) / 60000);
  if (!lastUpdateAt || mins < 0) return '';
  if (mins < 1) return 'Updated just now';
  if (mins < 60) return `Updated ${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Updated ${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `Updated ${days} day${days === 1 ? '' : 's'} ago`;
}
// Two copies: in the header on wide screens, a thin line under it on phones (styles.css).
function refreshUpdateBadge() {
  const text = updateBadgeText();
  document.querySelectorAll('.build-badge').forEach(el => { el.textContent = text; el.hidden = !text; });
}
async function loadLastUpdate() {
  try {
    const res = await fetch(DEPLOYS_URL, { cache: 'no-store' });
    const list = res.ok ? await res.json() : [];
    const at = Date.parse(list && list[0] && list[0].created_at);
    if (Number.isFinite(at)) {
      // The first time seen is the version this page is running; a later one means the page is out of date.
      if (!pageDeployAt) pageDeployAt = at;
      else if (at > pageDeployAt) showNewVersionBar();
      lastUpdateAt = at;
    }
  } catch (e) { /* offline: keep the last time we knew */ }
  refreshUpdateBadge();
}
// A page left open keeps running the code it opened with, so a newer version of the site asks to reload.
let pageDeployAt = 0;
function showNewVersionBar() {
  if (document.getElementById('new-version')) return;
  const bar = document.createElement('div');
  bar.id = 'new-version';
  bar.className = 'new-version-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<span>The site was just updated. Reload to get the newest version.</span> <button type="button" class="btn-sm">Reload now</button>';
  bar.querySelector('button').addEventListener('click', () => location.reload());
  document.body.appendChild(bar);
}
function startUpdateBadge() {
  loadLastUpdate();
  setInterval(refreshUpdateBadge, 30000);
  setInterval(() => { if (!document.hidden) loadLastUpdate(); }, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadLastUpdate(); });
}

// ── URL PARSING ───────────────────────────────────────────────────────────
function isNumericOnlySlug(url) {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    const seg = parts.find(p => /^\d/.test(p)) || parts[parts.length - 1];
    return /^\d+$/.test(seg);
  } catch(e) { return false; }
}

function nameFromUrl(url) {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    const slug = parts.find(p => /^\d+-[a-z]/i.test(p));
    if (!slug) return null;
    return slug
      .replace(/^\d+-/, '')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase())
      .trim();
  } catch(e) { return null; }
}

async function fetchNameFromServer(url) {
  // Netlify function removed; without a backend proxy, cross-origin fetches can fail.
  // Keep this async helper so existing flows still work and users can manually fill names.
  return null;
}

// ── INIT ──────────────────────────────────────────────────────────────────
async function init() {
  setupBackToTop();
  startUpdateBadge();
  loadPreviewDrafts();
  loadModelLibrary();
  loadOrderKeys();
  restoreDraft();
  const linked = handleRequestsLink();
  handleOwnerLink();
  const resumeId = handleResumeLink();
  handleDesignLink();
  { const pol = new URLSearchParams(location.search).get('policy'); if (typeof POLICY_DEFAULTS !== 'undefined' && pol && POLICY_DEFAULTS[pol]) { state.policyKey = pol; state.prevTab = 'submit'; state.clientTab = 'policy'; } }
  state.ownerUnlocked = hasValidOwnerSession();
  if (!state.ownerUnlocked && readOwnerRemember() && await refreshOwnerSession()) state.ownerUnlocked = true;
  handleAuthRedirect();
  await Promise.all([
    resumeId ? loadServerDraft(resumeId) : null,
    loadQueue(),
    loadSettings(),
    loadRemoteLibrary(),
    // The customer view only ever loads the looked-up customer's orders, even on the owner's device.
    state.ownerUnlocked && state.view === 'owner' ? loadBatches() : state.tokens.length ? loadBatches(true) : null
  ]);
  state.loading = false;
  render();
  if (linked) {
    const mine = state.batches.find(b => b.accessToken === linked.key);
    const id = mine ? mine.id : linked.legacyId;
    const toReview = !!(state.pendingReview && mine);
    if (toReview) { state.reviewFor = { id: typeof state.pendingReview === 'string' ? state.pendingReview : mine.id, sent: false, focus: true }; state.pendingReview = false; render(); }
    // The review link goes straight to the review form (highlighted in gold); any other link goes to the order.
    const reviewCard = toReview && document.getElementById('review-card');
    if (reviewCard) reviewCard.scrollIntoView({ block: 'start' });
    else if (id) document.getElementById(`order-${id}`)?.scrollIntoView({ block: 'start' });
  }
  if (state.pendingOwnerOrder) await showPendingOwnerOrder();
  if (state.resumedDraft) document.getElementById('resume-note')?.scrollIntoView({ block: 'start' });
  loadGallery().then(() => {
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (state.view === 'client' && !typing) render();
  });
}

// ── RENDER ────────────────────────────────────────────────────────────────
function render() {
  if (state.loading) return;
  // Owner mode has its own plain, calm colors (styles.css html.owner-mode), so it never looks like the shop.
  document.documentElement.classList.toggle('owner-mode', state.view === 'owner');
  document.getElementById('app-root').innerHTML = `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="header">
      <button class="logo" type="button" onclick="goHome()" aria-label="SoloPrint home">
        <span class="logo-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
        </span>
        <span class="logo-text">SOLO<span>PRINT</span></span>
      </button>
      <div class="header-actions">
        <div class="build-badge" id="build-badge" title="When the site was last updated" ${updateBadgeText() ? '' : 'hidden'}>${updateBadgeText()}</div>
        <span title="${state.synced ? 'Synced' : 'Offline'}"><span class="sync-dot ${state.synced?'':'offline'}"></span></span>
        ${renderNotifBell()}
        ${state.view === 'client'
          ? `<button class="btn-sm" onclick="switchToOwner()">Owner</button>`
          : `<button class="btn-sm" onclick="showClientView()">Client view</button>
             ${state.ownerUnlocked ? `<button class="btn-sm danger" onclick="logoutOwner()">Logout</button>` : ''}`}
      </div>
    </header>
    <div class="build-badge build-badge-phone" title="When the site was last updated" ${updateBadgeText() ? '' : 'hidden'}>${updateBadgeText()}</div>
    ${renderPreviewBar()}
    ${state.view === 'client' ? renderClientApp() : renderOwnerApp()}
  `;
  attachAll();
  paintColorPreviews();
  growMessageBoxes();
  driftReviews();
  if (state.view === 'client' && state.clientTab === 'submit') refreshSteps();
  if (state.view === 'client' && state.clientTab === 'submit') queueDraftSave();
}

function renderBubble(tab, label, shortLabel, sub, iconPaths, badge = 0, also = []) {
  const active = state.clientTab === tab || also.includes(state.clientTab);
  const name = `${label}: ${sub}${badge ? ` (${badge})` : ''}`;
  return `<button class="bubble ${active ? 'active' : ''}" type="button" onclick="setTab('${tab}')" aria-label="${esc(name)}" ${active ? 'aria-current="page"' : ''}>
    <span class="bubble-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${iconPaths}</svg></span>
    <span>
      <span class="bubble-label"><span class="long">${esc(label)}</span><span class="short">${esc(shortLabel)}</span></span>
      <span class="bubble-sub">${esc(sub)}</span>
    </span>
    ${badge ? `<span class="nav-badge">${badge}</span>` : ''}
  </button>`;
}

// While shopping, a bar at the bottom keeps the request in reach: how many items, and a way back to it.
function requestItemCount() { return (state.draftItems || []).filter(it => String(it.name || it.notes || it.link || '').trim()).length; }
function renderCartBar() {
  const n = requestItemCount();
  if (!n || state.clientTab === 'submit' || state.view !== 'client') return '';
  return `<div class="cart-bar" id="cart-bar"><button type="button" class="btn-primary" onclick="setTab('submit'); window.scrollTo(0, 0);">My request (${n} item${n === 1 ? '' : 's'}): finish and send &rarr;</button></div>`;
}

function renderClientApp() {
  const hasHistoryEmail = state.tokens.length > 0;
  return `
    <nav class="bubble-nav" aria-label="Main">
      ${renderBubble('gallery', galleryName(), galleryName(), t('navGallerySub'),
        '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>', 0, ['submit'])}
      ${renderBubble('jobs', t('navJobs'), t('navJobs'), t('navJobsSub'),
        '<path d="M9 5h11M9 12h11M9 19h11"/><path d="M4 5h.01M4 12h.01M4 19h.01"/>',
        hasHistoryEmail && state.batches.length ? state.batches.length : 0)}
    </nav>
    <main class="main" id="main" tabindex="-1">
      <h1 class="sr-only">SoloPrint: ${esc(state.clientTab === 'submit' ? t('navRequest') : state.clientTab === 'gallery' ? galleryName() : state.clientTab === 'faq' ? t('navFaq') : state.clientTab === 'policy' ? policyTitle(state.policyKey) : t('navJobs'))}</h1>
      ${previewNote()}
      ${state.clientTab === 'submit' ? renderSubmitTab() : state.clientTab === 'gallery' ? renderGalleryTab() : state.clientTab === 'faq' ? '' : state.clientTab === 'policy' ? renderPolicyPage() : renderMyJobsTab()}
      ${renderFaq()}
      ${renderCartBar()}
      ${renderFooter()}
    </main>`;
}

// Clients and Numbers live inside Orders; Calculator & Models inside Designs. Their tab ids still work.
function ownerSection() {
  const t = state.ownerTab;
  if (['clients', 'numbers', 'orders', 'etsytodo', 'inbox'].includes(t)) return 'dashboard';
  if (['calculator', 'library', 'newdesign', 'etsycalc'].includes(t)) return 'gallery';
  if (['practice', 'preview', 'newlook'].includes(t)) return 'help';   // Practice order and Preview sit under Help
  return t;
}
function renderOwnerSubNav() {
  const sec = ownerSection(), t = state.ownerTab;
  const moreTabs = sec === 'dashboard' ? [['etsytodo', 'To make'], ['numbers', 'Fix numbers']] : [];
  const tabs = sec === 'dashboard' ? [['dashboard', 'Orders'], ['inbox', 'Inbox']]
    : sec === 'gallery' ? [['gallery', 'Designs'], ['newdesign', 'Add a design (wizard)'], ['calculator', 'Calculator & Models'], ['etsycalc', 'Etsy calculator']]
    : sec === 'help' ? [['help', 'Help'], ['practice', 'Practice & preview'], ['newlook', 'New look preview']] : null;
  if (!tabs) return '';
  const libCount = sortedLibraryEntries().length;
  const cur = tabs.some(x => x[0] === (t === 'preview' ? 'practice' : t)) ? (t === 'preview' ? 'practice' : t) : (moreTabs.some(x => x[0] === t) ? 'more' : tabs[0][0]);
  const more = moreTabs.length ? `<span class="sub-more"><button type="button" class="sub-tab sub-more-btn ${cur === 'more' ? 'active' : ''}" id="sub-more" aria-haspopup="true" aria-expanded="${!!state.subMore}" onclick="state.subMore = !state.subMore; render(); document.getElementById('sub-more')?.focus();">${cur === 'more' ? esc((moreTabs.find(x => x[0] === t) || [0, 'More'])[1]) : 'More'}</button>
    ${state.subMore ? `<div class="sub-more-list" role="group" aria-label="More Orders pages">${moreTabs.map(([id, label]) => `<button type="button" class="btn-sm" id="more-${id}" onclick="state.subMore = false; ${id === 'numbers' ? "state.numbersOnly = ''; " : ''}setOwnerTab('${id}')">${esc(label)}</button>`).join('')}</div>` : ''}</span>` : '';
  return `<nav class="sub-nav" aria-label="${sec === 'dashboard' ? 'Orders' : sec === 'help' ? 'Help' : 'Designs'} sections">
    ${tabs.map(([id, label]) => `<button type="button" class="sub-tab ${cur === id ? 'active' : ''}" aria-current="${cur === id ? 'page' : 'false'}" onclick="${id === 'numbers' ? 'state.numbersOnly = \'\'; ' : ''}setOwnerTab('${id}')">${esc(label)}${id === 'calculator' && libCount ? `<span class="nav-badge">${libCount}</span>` : ''}${id === 'inbox' && inboxOpenCount() ? `<span class="nav-badge" aria-label="${inboxOpenCount()} waiting">${inboxOpenCount()}</span>` : ''}</button>`).join('')}${more}
  </nav>`;
}

function renderOwnerNav() {
  return `
    <nav class="nav" aria-label="Owner sections">
      <button class="nav-tab ${ownerSection() === 'dashboard' ? 'active' : ''}" onclick="setOwnerTab('dashboard')">Orders${ownerNeedCount() ? `<span class="nav-badge" aria-label="${ownerNeedCount()} need you">${ownerNeedCount()}</span>` : ''}</button>
      <button class="nav-tab ${ownerSection() === 'gallery' ? 'active' : ''}" onclick="setOwnerTab('gallery')">Designs</button>
      <button class="nav-tab ${state.ownerTab==='money'?'active':''}" onclick="setOwnerTab('money')">Money &amp; Sales</button>
      <button class="nav-tab ${state.ownerTab==='settings'?'active':''}" onclick="setOwnerTab('settings')">Settings${lowStockColors().length ? `<span class="nav-badge">${lowStockColors().length}</span>` : ''}</button>
      <button class="nav-tab ${ownerSection() === 'help' ? 'active' : ''}" onclick="setOwnerTab('help')">Help${previewActive() ? '<span class="nav-badge" aria-label="preview is on">on</span>' : ''}</button>
    </nav>
    ${renderQuickFind()}
  `;
}

// ── HOME PAGE: about, how it works, reviews, contact ─────────────────────
function renderContactButtons() {
  const { messenger, etsy } = state.settings.links;
  if (!messenger && !etsy) return '';
  return `<div class="contact-buttons">
    ${messenger ? `<a class="btn-contact" href="${esc(messenger)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2C6.4 2 2 6.1 2 11.4c0 2.9 1.4 5.5 3.7 7.2V22l3.4-1.9c.9.3 1.9.4 2.9.4 5.6 0 10-4.1 10-9.4S17.6 2 12 2zm1 12.6-2.6-2.7-5 2.7 5.5-5.8 2.6 2.7 4.9-2.7-5.4 5.8z"/></svg>Message me</a>` : ''}
    ${etsy ? `<a class="btn-contact etsy" href="${esc(etsy)}" target="_blank" rel="noopener noreferrer">Visit my Etsy shop</a>` : ''}
  </div>`;
}

function renderAboutCard() {
  const a = state.settings.about;
  return `<div class="card about-card">
    ${a.photo ? `<img class="about-photo" src="${esc(a.photo)}" alt="Photo of the SoloPrint owner" referrerpolicy="no-referrer" onerror="this.remove()" />` : ''}
    <div>
      <h2 class="section-title" style="font-size:20px;margin-bottom:8px;">${esc(t('aboutTitle'))}</h2>
      <p class="about-text">${esc(a.text)}</p>
      ${a.replyTime ? `<p class="about-reply">${esc(a.replyTime)}</p>` : ''}
      ${renderContactButtons()}
    </div>
  </div>`;
}

const DEFAULT_HOW_IT_WORKS = [
  { title: 'Tell me what you want', text: 'Paste a model link, describe an idea, or pick something I have made before.' },
  { title: 'I review it and send a quote', text: "I'll check the print time and material, then email you a price." },
  { title: 'You approve', text: 'Tap "Looks good" if you want to go ahead. You never have to pay before this.' },
  { title: 'I print it, you pay', text: 'I confirm the order, print it, and you pay by Venmo. Follow every step under My Requests.' }
];
function materialNote() { return state.settings.materialNote || DEFAULT_MATERIAL_NOTE; }
function colorDelayNote() { return t('colorDelayNote'); }
const DEFAULT_GALLERY_NOTE = 'Every order is made to your custom specifications.';
function galleryNote() { return state.settings.galleryNote || DEFAULT_GALLERY_NOTE; }
// The default terms before the deposit rules were added. A saved, unchanged copy of them follows the
// current default instead, so the owner's site picks up the new terms.
const PREVIOUS_DESIGN_TERMS = [
  'Custom design terms',
  '',
  '1. Free design work. I design your item without charging for the design time. You pay only for the print (print time, material and any special order roll), as quoted.',
  '2. Who owns what. I own the design and its files, including any changes I make to it later. You own the printed item(s) you buy.',
  '3. My right to sell it. In exchange for the free design work, I may make, sell and share prints of the design, and keep changing and improving it, now and in the future. Personal details you give me (like a name added to your print) are not included in anything I sell.',
  '4. How the item is used. You are responsible for how the item is used. 3D prints are not tested or certified for safety, food contact, heavy loads, medical use or use by young children. To the extent the law allows, I am not responsible for any injury, damage or loss caused by how the item is used.',
  '5. Agreeing. Approving your quote means you agree to these terms for this order.'
].join('\n');
function savedDesignTerms(text) { return text && text !== PREVIOUS_DESIGN_TERMS ? text : ''; }
function designTermsText() { return savedDesignTerms(state.settings.designTerms) || DEFAULT_DESIGN_TERMS; }
function hasCustomDesign(b) { return b.items.some(it => inferMode(it) === 'idea'); }

function renderHowItWorks() {
  const steps = (state.settings.howItWorks && state.settings.howItWorks.length ? state.settings.howItWorks : DEFAULT_HOW_IT_WORKS)
    .map(s => [s.title, s.text]);
  return `<div class="card">
    <h3 class="card-title">${esc(t('howTitle'))}</h3>
    <ol class="how-steps">${steps.map(([t, d], n) => `
      <li><span class="how-num" aria-hidden="true">${n + 1}</span><span><strong>${esc(t)}</strong><span class="how-desc">${esc(d)}</span></span></li>`).join('')}
    </ol>
  </div>`;
}

// Reviews as speech bubbles in one row: they get narrower as more are added, up to 4 across. With more than 4, they're
// in a random order (fixed for this visit), the row scrolls sideways (drag, swipe, arrows) and drifts slowly to show it
// can (`driftReviews`, paused while touched, hovered or focused, and off for people who ask for less motion).
// A one-line rating by the order button: average stars and how many reviews and customer photos this design has.
function renderReviewSummary(g) {
  if (!featureOn('reviews')) return '';
  const mine = state.settings.reviews.filter(r => r.designId === g.id);
  const rated = mine.filter(r => Number(r.rating) > 0);
  const photos = (state.settings.customerPhotos || []).filter(p => p.designId === g.id).length;
  if (!mine.length && !photos) return '';
  const avg = rated.length ? rated.reduce((n, r) => n + Number(r.rating), 0) / rated.length : 0;
  const bits = [];
  if (avg) bits.push(`<span class="review-stars-show" aria-hidden="true">★</span> <strong>${avg.toFixed(1)}</strong>`);
  if (mine.length) bits.push(`${mine.length} review${mine.length === 1 ? '' : 's'}`);
  if (photos) bits.push(`${photos} customer photo${photos === 1 ? '' : 's'}`);
  return `<div class="review-summary" id="review-summary" role="img" aria-label="${avg ? avg.toFixed(1) + ' out of 5 stars, ' : ''}${esc(bits.map(b => b.replace(/<[^>]+>/g, '')).join(', '))}">${bits.join(' · ')}</div>`;
}
// The product a review is about: its photo and name (taps open the design), so every review shows what was reviewed.
function renderReviewProduct(design) {
  if (!design) return '';
  const photo = (design.photos || [])[0];
  return `<button type="button" class="review-product" onclick="openWork('${esc(design.id)}')" aria-label="See ${esc(design.title)}">${photo ? thumbImg(photo, '', 'thumb') : ''}<span>${esc(design.title)}</span></button>`;
}
function renderReviews(reviews, title = t('reviewsTitle'), onDesign = false) {
  if (!reviews.length || !featureOn('reviews')) return '';
  const many = reviews.length > 4;
  const seed = state.reviewSeed || (state.reviewSeed = Math.random().toString(36).slice(2));
  const key = r => { let h = 2166136261; for (const ch of seed + (r.id || '') + r.text + (r.name || '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const list = many ? reviews.slice().sort((x, y) => key(x) - key(y)) : reviews;
  return `<div class="card">
    <h3 class="card-title">${esc(title)}</h3>
    <div class="reviews-wrap${many ? ' many' : ''}">
      ${many ? '<button class="btn-sm review-nav" type="button" aria-label="Earlier reviews" onclick="scrollReviews(this, -1)">‹</button>' : ''}
      <div class="reviews" style="--per:${Math.min(list.length, 4)}"${list.length > 1 ? ' tabindex="0" role="region" aria-label="Reviews. Drag or scroll sideways to see more."' : ''}>${list.map(r => {
      const design = r.designId && state.gallery.find(g => g.id === r.designId && g.published);
      return `<figure class="review">
        ${r.rating ? `<div class="review-stars-show" role="img" aria-label="${r.rating} out of 5 stars">${'★'.repeat(Math.floor(r.rating))}${r.rating % 1 ? '½' : ''}</div>` : ''}
        <blockquote>“${esc(r.text)}”</blockquote>
        ${(r.photos || []).length ? `<div class="review-photos">${r.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer"><img src="${esc(u)}" alt="Photo of the print from this review" loading="lazy" /></a>`).join('')}</div>` : ''}
        <figcaption>${esc(r.name || 'A customer')}${' · on ' + esc(reviewSourceName(r))}</figcaption>
        ${onDesign ? '' : renderReviewProduct(design)}
      </figure>`;
    }).join('')}</div>
      ${many ? '<button class="btn-sm review-nav" type="button" aria-label="More reviews" onclick="scrollReviews(this, 1)">›</button>' : ''}
    </div>
    ${many ? '<div class="field-help reviews-hint">Drag or swipe the reviews to see more.</div>' : ''}
  </div>`;
}
function scrollReviews(btn, dir) {
  const row = btn.parentElement.querySelector('.reviews');
  if (!row) return;
  row._pauseUntil = Date.now() + 8000;
  row.scrollBy({ left: dir * row.clientWidth * 0.8, behavior: 'smooth' });
}
// The slow drift and mouse dragging for review rows with more than 4 reviews.
function driftReviews() {
  if (window.__reviewDrift) return;
  window.__reviewDrift = true;
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = performance.now();
  const step = now => {
    const dt = Math.min(100, now - last);
    last = now;
    document.querySelectorAll('.reviews-wrap.many .reviews').forEach(row => {
      if (!row._ready) {
        row._ready = true;
        row._pos = row.scrollLeft;
        row.addEventListener('scroll', () => { if (Math.abs(row.scrollLeft - row._pos) > 3) { row._pos = row.scrollLeft; row._pauseUntil = Date.now() + 5000; } });
        row.addEventListener('pointerdown', e => {
          row._pauseUntil = Date.now() + 8000;
          if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('a,button')) return;
          const x0 = e.clientX, s0 = row.scrollLeft;
          let moved = false;
          const move = m => { if (Math.abs(m.clientX - x0) > 4) moved = true; row.scrollLeft = s0 - (m.clientX - x0); row._pos = row.scrollLeft; row._pauseUntil = Date.now() + 5000; };
          const up = () => {
            window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
            row.classList.remove('dragging');
            if (moved) row.addEventListener('click', c => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true });
          };
          row.classList.add('dragging');
          window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
          e.preventDefault();
        });
      }
      const end = row.scrollWidth - row.clientWidth;
      if (calm || end <= 1 || (row._pauseUntil || 0) > Date.now() || row.matches(':hover') || row.contains(document.activeElement)) return;
      if (row._pos >= end - 1) {   // reached the end: wait, then glide back to the start
        row._pauseUntil = Date.now() + 4000;
        setTimeout(() => { row._pos = 0; row.scrollTo({ left: 0, behavior: 'smooth' }); row._pauseUntil = Date.now() + 2500; }, 3000);
        return;
      }
      row._pos = Math.min(end, row._pos + dt * 0.015);   // about 15 pixels a second
      row.scrollLeft = row._pos;
    });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Colored, numbered steps: each fills in with a check once it is done (refreshSteps keeps them current while typing).
function stepDone(n) {
  const items = state.draftItems || [], named = items.length && items.every(it => String(it.name || it.notes || it.link || '').trim());
  if (n === 1) return !!named;
  if (n === 2) return !!(String(state.clientName || '').trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(state.clientEmail || '').trim()));
  if (n === 3) return !!named;
  return false;
}
function stepChip(n) { return `<span class="step-chip" data-step-chip="${n}" aria-hidden="true">${stepDone(n) ? '&#10003;' : n}</span>`; }
function refreshSteps() {
  document.querySelectorAll('[data-step]').forEach(el => {
    const n = Number(el.dataset.step), done = stepDone(n);
    el.classList.toggle('step-done', done);
    const chip = el.querySelector('[data-step-chip]');
    if (chip) chip.innerHTML = done ? '&#10003;' : String(n);
  });
  const total = requestTotalText();
  ['send-bar-total', 'send-total-text'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = total; });
}
function requestTotalText() {
  const items = state.draftItems || [];
  try {
    const rules = currentRules(), parts = items.map(it => calcTotal(it.minutes || it.knownMinutes, it.grams, it, it.qty, rules));
    if (items.length && items.every(it => String(it.name || it.notes || it.link || '').trim()) && parts.every(v => v > 0)) return 'Estimated total $' + parts.reduce((x, y) => x + y, 0).toFixed(2);
  } catch (e) { /* no estimate yet */ }
  return 'Price confirmed in your quote';
}
function renderSubmitTab() {
  const items = state.draftItems;
  return `
    ${renderVacationBanner()}
    <button type="button" class="btn-link keep-shopping" id="keep-shopping" onclick="setTab('gallery')">&larr; Keep shopping</button>
    <div class="section-header" id="request-form">
      <div class="section-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
      </div>
      <div>
        <h2 class="section-title">${esc(t('requestTitle'))}</h2>
        <div class="section-sub">${esc(t('requestSub'))}</div>
      </div>
    </div>
    ${state.resumedDraft ? `<div class="alert success" id="resume-note" style="display:block;margin:0 0 1rem;" role="status">Welcome back! Your request is filled in below, just as you left it. Finish it whenever you like.</div>` : ''}

    <div class="card request-card step-card step-1 ${stepDone(1) ? 'step-done' : ''}" data-step="1">
      <h3 class="card-title">${stepChip(1)} ${esc(t('itemsTitle'))}${items.length > 1 ? ` (${items.length}/${MAX_ITEMS})` : ''}</h3>
      ${items.map((item, i) => renderItemBlock(item, i)).join('')}
      ${items.length < MAX_ITEMS ? `
        <button class="next-link-row" type="button" onclick="addItem()"><span class="plus-circle" aria-hidden="true">+</span> ${esc(t('addItem'))}</button>`
        : `<div style="text-align:center;font-size:12px;color:var(--muted);padding:8px 0;">Maximum 10 items reached</div>`}
    </div>

    <div class="card request-card step-card step-2 ${stepDone(2) ? 'step-done' : ''}" data-step="2">
      <div class="field" style="margin-bottom:0;">
        <label for="client-name" id="client-label">${stepChip(2)} ${esc(t('nameLabel'))} <span class="req">*</span></label>
        <div class="info-inputs">
          <input type="text" id="client-name" value="${esc(state.clientName)}" placeholder="Jane Smith" autocomplete="name"
            oninput="state.clientName=this.value; clearErr(this,'err-name')" />
          <input type="email" id="client-email" value="${esc(state.clientEmail)}" placeholder="you@email.com" autocomplete="email" aria-label="Your email"
            oninput="state.clientEmail=this.value; clearErr(this,'err-email')" />
        </div>
        <div class="field-err" id="err-name">Please enter your name</div>
        <div class="field-err" id="err-email">Please enter a valid email</div>
        <div class="field-help">${esc(t('nameHelp'))}</div>
      </div>
    </div>

    ${renderBeforeSend()}
    <div class="card step-card step-4" data-step="4" id="send-card">
      <h3 class="card-title">${stepChip(4)} Check and send</h3>
      <div class="send-total" aria-live="polite"><strong id="send-total-text">${esc(requestTotalText())}</strong></div>
      ${renderDepositSteps()}
      <div class="field-help">${esc(t('submitNote'))}${state.settings.about.replyTime ? ` (${esc(state.settings.about.replyTime.replace(/^I\s+/i, '').replace(/\.$/, ''))})` : ''}.</div>
      <button class="btn-primary" id="submit-btn" onclick="submitBatch()">${esc(t('submitButton'))}</button>
      ${state.settings.links.messenger ? `<div class="field-help" style="text-align:center;margin-top:8px;">Questions first? <a class="btn-link" href="${esc(state.settings.links.messenger)}" target="_blank" rel="noopener noreferrer">Message me</a></div>` : ''}
      <div class="alert error" id="submit-err"></div>
      <div class="alert success" id="submit-ok"></div>
    </div>
    <div class="send-bar" id="send-bar"><span class="send-bar-total" id="send-bar-total">${esc(requestTotalText())}</span>
      <button type="button" class="btn-primary" onclick="submitBatch()">${esc(t('submitButton'))}</button></div>
  `;
}

// Special orders: a color or material the owner doesn't carry (e.g. Red TPU). The owner buys a whole
// roll for the order; the customer pays for the roll instead of per gram (see specialOrderPolicy).

// Leftover-roll logic (leftoverRolls, findRoll, itemParts...) is shared with the emails: see email-templates.js.

// Problems with an order's leftover-roll colors, for the owner to see before quoting: one list per item.
function leftoverChecks(b) {
  const rolls = leftoverRolls(state.batches, b.id, currentRules());
  const uses = {};
  b.items.forEach(it => rollParts(it).forEach(p => {
    const roll = findRoll(rolls, b.clientEmail, p);
    if (roll) uses[roll.orderId + roll.key] = (uses[roll.orderId + roll.key] || 0) + partGrams(it, p);
  }));
  return b.items.map(it => rollParts(it).map(p => {
    const roll = findRoll(rolls, b.clientEmail, p);
    if (!roll) return { ok: false, text: `No ${p.name || 'matching'} roll found for this customer${p.leftoverFrom ? ` from order ${p.leftoverFrom}` : ''}. Charge a new roll.` };
    if (new Date(b.createdAt) > new Date(roll.expiresAt)) return { ok: false, text: `Their ${roll.color} roll expired ${fmtShortDate(roll.expiresAt)}. Charge a new roll.` };
    const need = uses[roll.orderId + roll.key];
    if (need > roll.left) return { ok: false, text: `Needs ${need.toFixed(0)} g but their ${roll.color} roll has ${roll.left.toFixed(0)} g left. Charge a new roll.` };
    return { ok: true, text: `From their ${roll.color} roll (order ${roll.orderId}): ${roll.left.toFixed(0)} g left before this order, ${(roll.left - need).toFixed(0)} g after. Good until ${fmtShortDate(roll.expiresAt)}.` };
  }));
}

// Customer side: look up their rolls by the email on the form.
async function findLeftoverRolls(i, forExtras = false) {
  const email = colorKey(state.clientEmail);
  const msg = document.getElementById(`leftover-msg-${i}`);
  if (!email.includes('@')) { if (msg) msg.textContent = 'Enter your email at the top first, so I can find your roll.'; return; }
  if (msg) msg.textContent = 'Looking up your rolls...';
  try {
    if (!state.tokens.length) { if (msg) msg.textContent = 'Open the link in one of my emails about your order first. Then your leftover rolls show up here.'; return; }
    const rows = await supaFetch('/rpc/customer_orders', { method: 'POST', body: JSON.stringify({ p_tokens: state.tokens }) }) || [];
    const now = new Date();
    state.leftoverRolls = leftoverRolls(rows.map(normalizeBatch).filter(Boolean), '', currentRules())
      .filter(r => r.email === email && r.left > 0 && new Date(r.expiresAt) > now).sort((a, b) => byName({ name: a.color }, { name: b.color }));
    state.leftoverRollsFor = email;
    if (forExtras) state.draftItems[i].showExtras = true; else state.draftItems[i].showRolls = true;
  } catch (e) {
    if (msg) msg.textContent = "Couldn't look up your rolls right now. Please try again.";
    return;
  }
  rerenderPills(i, state.draftItems[i].filType);
}

function useLeftoverRoll(i, n) {
  const item = state.draftItems[i], roll = (state.leftoverRolls || [])[n];
  if (!item) return;
  item.useLeftover = !!roll;
  item.leftoverFrom = roll ? roll.orderId : '';
  if (roll) item.specialColor = roll.color;
  item.showRolls = false;
  rerenderPills(i, item.filType);
  updateCustomerPricePreview(i);
  queueDraftSave();
}

function draftRoll(part) {
  return part && part.filType === 'leftover' && state.leftoverRollsFor === colorKey(state.clientEmail)
    ? (state.leftoverRolls || []).find(r => r.orderId === part.leftoverFrom && r.key === colorKey(part.name)) : null;
}

function renderLeftoverPicker(item, i) {
  if (item.useLeftover) {
    const roll = draftRoll(itemParts(item)[0]);
    return `<div class="special-order-check">Printing from your ${esc(item.specialColor)} roll${roll ? ` (about ${roll.left.toFixed(0)} g left, until ${fmtShortDate(roll.expiresAt)})` : ''}. No roll or material charge.
      <button type="button" class="btn-sm" onclick="useLeftoverRoll(${i}, -1)">Order a new roll instead</button></div>`;
  }
  if (item.showRolls && state.leftoverRollsFor === colorKey(state.clientEmail)) {
    const rolls = state.leftoverRolls || [];
    return `<div class="special-order-check" role="group" aria-label="Your leftover rolls">
      ${rolls.length ? rolls.map((r, n) => item.extraColors.some(p => p.filType === 'leftover' && p.leftoverFrom === r.orderId && colorKey(p.name) === r.key) ? '' : `<button type="button" class="btn-sm" onclick="useLeftoverRoll(${i}, ${n})">${esc(r.color)}: about ${r.left.toFixed(0)} g left, until ${fmtShortDate(r.expiresAt)}</button>`).join('')
        : `<span>No leftover rolls found for this email. A roll can be used for ${currentRules().rollMonths} months after I order it, for the same color and material, up to ${currentRules().rollGrams} g in all.</span>`}
    </div>`;
  }
  return `<div class="special-order-check"><button type="button" class="btn-sm" id="special-leftover-${i}" onclick="findLeftoverRolls(${i})">Use my leftover roll</button>
    <span id="leftover-msg-${i}" role="status">Same color and material only, within ${currentRules().rollMonths} months, up to ${currentRules().rollGrams} g per roll in all.</span></div>`;
}

function renderSpecialOrderBox(item, i) {
  if (!isSpecialOrder(item)) return '';
  return `<div class="special-order">
    <div class="field" style="margin-bottom:8px;">
      <label for="special-color-${i}">Which color and material would you like?</label>
      <input type="text" id="special-color-${i}" value="${esc(item.specialColor || '')}" placeholder="e.g. Red TPU, translucent blue PLA"
        oninput="updateDraft(${i}, 'specialColor', this.value)" ${item.useLeftover ? 'readonly' : ''} />
    </div>
    ${renderLeftoverPicker(item, i)}
    <p class="special-order-note">${esc(specialOrderPolicy(currentRules()))}</p>
  </div>`;
}

// With owner colors set up, every item has one picked: White by default (else the first regular color).
// The starting color when nothing else says: Black, else White, else the first regular color.
function defaultColor(colors) {
  const named = nm => colors.find(x => String(x.name).trim().toLowerCase() === nm && !x.special);
  return named('black') || named('white') || colors.find(x => !x.special) || colors[0];
}
function ensureItemColor(item) {
  const colors = customerColors(item.galleryId);
  if (!colors.length || item.colorId || isSpecialOrder(item)) return;
  const c = defaultColor(colors);
  item.colorId = c.id;
  item.color = c.name;
  item.filType = c.special ? 'special' : (['black', 'white'].includes(item.filType) && c.name.toLowerCase() === item.filType ? item.filType : 'color');
}

function renderFilamentPills(i, current) {
  const item = state.draftItems[i] || {};
  const colors = customerColors(item.galleryId);
  ensureItemColor(item);
  // An extra color that is now the main color isn't an extra any more.
  const main = itemParts(item)[0];
  item.extraColors = (item.extraColors || []).filter(p => !sameColorPart(p, main));
  if (colors.length) {
    return `<div class="filament-pills" role="group" aria-label="Color">
      ${colors.map(c => `
        <button type="button" class="fil-pill swatch-pill color-pill ${item.colorId === c.id ? 'active-color' : ''}" style="${colorPillStyle(c.hex)}" aria-pressed="${item.colorId === c.id}" onclick="pickColor(${i}, '${esc(c.id)}')">
          ${esc(c.name)}${c.special ? ' <span class="swatch-note">special</span>' : ''}${c.description || c.link || c.photo ? ' <span class="info-mark" aria-hidden="true">ⓘ</span><span class="sr-only"> (has more info)</span>' : ''}
        </button>`).join('')}
      <button type="button" class="fil-pill ${isSpecialOrder(item) ? 'active-special' : ''}" aria-pressed="${isSpecialOrder(item)}" onclick="pickColor(${i}, '')">Special order (color or material I don't carry)</button>
    </div>
    ${renderColorInfo(item)}
    ${renderSpecialOrderBox(item, i)}
    ${renderExtraColors(item, i)}`;
  }
  return `<div class="filament-pills" role="group" aria-label="Filament">
    ${['black','white','special_order'].map(f => `
      <button type="button" class="fil-pill ${current===f?(f === 'special_order' ? 'active-special' : 'active-'+f):''}" aria-pressed="${current===f}"
        onclick="updateDraft(${i},'filType','${f}'); rerenderPills(${i},'${f}'); updateCustomerPricePreview(${i})">
        ${f === 'special_order' ? "Special order (color or material I don't carry)" : FIL_LABEL[f]}
      </button>`).join('')}
  </div>
  ${renderSpecialOrderBox(item, i)}
  ${renderExtraColors(item, i)}`;
}

// The owner's description and link for each picked color that has one.
function renderColorInfo(item) {
  const ids = itemParts(item).map(p => p.colorId).filter(Boolean);
  const shown = customerColors().filter(c => ids.includes(c.id) && (c.description || c.link || c.photo));
  if (!shown.length) return '';
  return `<div class="color-info">${shown.map(c => `<div class="color-info-row">
    ${c.photo ? `<button type="button" class="color-photo thumb-btn" onclick="openColorPhoto('${esc(c.id)}')" aria-label="Enlarge the example print in ${esc(c.name)}">${thumbImg(c.photo, `Example print in ${c.name} filament`, 'thumb')}</button>` : ''}
    <div>${swatchHtml(c)}<strong>${esc(c.name)}</strong>${c.description ? `: ${esc(c.description)}` : ''}
    ${c.link ? ` <a href="${esc(c.link)}" target="_blank" rel="noopener noreferrer">See this filament ↗</a>` : ''}
    ${c.photo ? `<div class="field-help" style="margin:2px 0 0;">${esc(colorPhotoNote(c))} Tap the photo to enlarge it.</div>` : ''}</div>
  </div>`).join('')}</div>`;
}
// A color choice is a pill filled with its own color; the text is whichever of white or dark reads better on it.
function colorPillStyle(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return `background:${esc(hex)};color:${(L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#14152b' : '#ffffff'}`;
}
// A color's dot: always the color itself (the real-life photo shows once the color is picked).
function swatchHtml(c) {
  return `<span class="swatch" style="background:${esc(c.hex)}" aria-hidden="true"></span>`;
}

// Colors a customer can add to a multi-color print: stocked colors, plus their leftover rolls.
function stockedColors(gid) {
  const colors = customerColors(gid);
  return colors.length
    ? colors.map(c => ({ name: c.name, colorId: c.id, filType: c.special ? 'special' : 'color', hex: c.hex }))
    : [{ name: 'Black', colorId: '', filType: 'black', hex: '#1e1e24' }, { name: 'White', colorId: '', filType: 'white', hex: '#f4f4f4' }];
}
function sameColorPart(a, b) {
  return a.filType === 'leftover' ? b.filType === 'leftover' && a.leftoverFrom === b.leftoverFrom && colorKey(a.name) === colorKey(b.name)
    : b.filType !== 'leftover' && colorKey(a.name) === colorKey(b.name);
}
function extraColorChoices(item) {
  const main = itemParts(item)[0];
  const rolls = state.leftoverRollsFor === colorKey(state.clientEmail) ? (state.leftoverRolls || []) : [];
  return [...stockedColors(), ...rolls.map(r => ({ name: r.color, filType: 'leftover', leftoverFrom: r.orderId, roll: r }))]
    .filter(c => !sameColorPart(c, main)).sort(byName);
}

function renderExtraColors(item, i) {
  const extras = item.extraColors || [];
  if (!item.showExtras && !extras.length) {
    return `<button type="button" class="btn-sm extra-colors-open" onclick="state.draftItems[${i}].showExtras = true; rerenderPills(${i}, state.draftItems[${i}].filType)">+ Add another color (multi-color print)</button>`;
  }
  const rollsLooked = state.leftoverRollsFor === colorKey(state.clientEmail);
  return `<div class="extra-colors">
    <div class="field-help" style="margin-top:0;">Other colors in this print (optional). You can mix colors I carry with your leftover roll.</div>
    ${colorFeeNote(item)}
    <div class="filament-pills" role="group" aria-label="Other colors in this print">
      ${extraColorChoices(item).map((c, n) => {
        const on = extras.some(p => sameColorPart(p, c));
        return `<button type="button" class="fil-pill swatch-pill ${c.hex ? 'color-pill' : ''} ${on ? 'active-color' : ''}" ${c.hex ? `style="${colorPillStyle(c.hex)}"` : ''} aria-pressed="${on}" onclick="toggleExtraColor(${i}, ${n})">
          ${esc(c.name)}${c.roll ? ` <span class="swatch-note">your roll, ${c.roll.left.toFixed(0)} g left</span>` : c.filType === 'special' ? ' <span class="swatch-note">special</span>' : ''}
        </button>`;
      }).join('')}
    </div>
    ${rollsLooked ? '' : `<button type="button" class="btn-sm" id="extra-leftover-${i}" onclick="findLeftoverRolls(${i}, true)">Add my leftover roll</button>
      <span id="leftover-msg-${i}" role="status"></span>`}
    ${extras.length ? renderColorPartsQuestion(item, i) : ''}
  </div>`;
}

// Multi-color prints: which parts go in which color.
function renderColorPartsQuestion(item, i) {
  const parts = itemParts(item);
  return `<fieldset class="color-parts">
    <legend>Which parts should be which color?</legend>
    ${parts.map((p, n) => `<div class="field">
      <label for="color-parts-${i}-${n}">${esc(p.name || 'Main color')}${n === 0 ? ' (main color)' : ''}</label>
      <input type="text" id="color-parts-${i}-${n}" maxlength="200" value="${esc((n === 0 ? item.mainParts : p.parts) || '')}"
        placeholder="${n === 0 ? 'e.g. the body' : 'e.g. the eyes and the lettering'}" oninput="setColorParts(${i}, ${n}, this.value)" />
    </div>`).join('')}
    <div class="field-help">For the estimate, the filament is split evenly between the colors. I'll confirm the price in your quote.</div>
  </fieldset>`;
}
function setColorParts(i, n, value) {
  const item = state.draftItems[i];
  if (!item) return;
  if (n === 0) item.mainParts = value;
  else if (item.extraColors[n - 1]) item.extraColors[n - 1].parts = value;
  queueDraftSave();
}

function toggleExtraColor(i, n) {
  const item = state.draftItems[i];
  const c = item && extraColorChoices(item)[n];
  if (!c) return;
  const at = item.extraColors.findIndex(p => sameColorPart(p, c));
  if (at >= 0) item.extraColors.splice(at, 1);
  else item.extraColors.push({ name: c.name, filType: c.filType, colorId: c.colorId || '', leftoverFrom: c.leftoverFrom || '' });
  item.extraColors.sort(byName);
  rerenderPills(i, item.filType);
  updateCustomerPricePreview(i);
  queueDraftSave();
}

function pickColor(i, colorId) {
  const item = state.draftItems[i];
  if (!item) return;
  const c = customerColors(item.galleryId).find(x => x.id === colorId);
  item.colorId = c ? c.id : '';
  item.color = c ? c.name : '';
  item.filType = c ? (c.special ? 'special' : 'color') : 'special_order';
  rerenderPills(i, item.filType);
  updateCustomerPricePreview(i);
  queueDraftSave();
  if (!c) document.getElementById(`special-color-${i}`)?.focus();
}

function renderCustomerPricePreview(item) {
  if (setPriceOf(item)) {
    const qty = Math.max(1, Number(item.qty) || 1);
    const logo = logoCharge(item, currentRules()), extra = colorCharge(item, currentRules()), each = setPriceOf(item) + logo + extra;
    return `<div class="price-preview-box" style="margin-top:12px;">
      <div class="price-big">$${(each * qty).toFixed(2)}</div>
      <div style="font-size:12px;color:var(--muted);margin-top:4px;">$${each.toFixed(2)} each${logo || extra ? ` (includes ${[logo ? `$${logo.toFixed(2)} for your logo` : '', extra ? `$${extra.toFixed(2)} for the extra colors` : ''].filter(Boolean).join(' and ')})` : ''}${qty > 1 ? ` · quantity ${qty}` : ''}. I'll confirm your order after reviewing your request.</div>
    </div>`;
  }
  const minutes = item.knownFromLibrary ? item.knownMinutes : totalPrintMinutes(item.printHours, item.printMinutes);
  const grams = Number(item.grams);
  const qty = Math.max(1, Number(item.qty) || 1);
  if (!minutes || !grams) {
    return `<div class="calc-hint">No need to know the price yet: I'll work it out when I review your request.${usesSpecialSpool(item) ? ` A special order roll usually adds about $${currentRules().rollCost}.` : ''}</div>`;
  }
  const rules = currentRules();
  const perPrint = calcPerPrint(minutes, grams, item, rules);
  const total = perPrint * qty;
  const allGrams = colorGrams(item, grams).reduce((s, g) => s + g, 0);
  return `<div class="price-preview-box" style="margin-top:12px;">
    <div class="card-title" style="margin-bottom:6px;">Automated Estimate</div>
    <div class="price-big">$${total.toFixed(2)}</div>
    <div style="font-size:12px;color:var(--muted);margin-top:4px;">$${perPrint.toFixed(2)} per print · ${fmtTime(minutes)} · ${allGrams.toFixed(1)}g · quantity ${qty}</div>
    <div class="price-breakdown">${priceBreakdown(minutes, allGrams, colorsRate(item, rules, grams), qty, rules)}</div>
    ${renderColorLines(item, grams, rules)}
    ${colorCharge(item, rules) ? `<div style="font-size:12px;font-weight:600;margin-top:8px;">Includes $${colorCharge(item, rules).toFixed(2)} per print for using more than ${rules.freeColors} colors.</div>` : ''}
    ${usesSpecialSpool(item) ? `<div style="font-size:12px;font-weight:600;margin-top:8px;">+ about $${rules.rollCost} for the ${fmtRoll(rules.rollGrams)} special order roll, instead of a material charge (confirmed in your quote)</div>` : ''}
    ${isSpecialOrder(item) && item.useLeftover ? `<div style="font-size:12px;font-weight:600;margin-top:8px;">No material charge: printed from your leftover roll.</div>` : ''}
    <div style="font-size:12px;color:var(--muted);margin-top:8px;">This is an automated estimate, not an exact cost. We'll review your request and confirm your quote.</div>
  </div>`;
}

// A new, empty item starts on "Something from my past work" (the first choice).
function inferMode(item) {
  if (item.mode) return item.mode;
  if (item.link && isWebUrl(item.link)) return 'link';
  if (item.link || item.notes || item.name) return 'idea';
  return 'gallery';
}

// Picking one of the three choices shows its form below the choices. Switching keeps what was typed under
// the old choice (item.modeDrafts) and brings back anything typed under the new one.
function setItemMode(i, mode) {
  const item = state.draftItems[i];
  if (!item) return;
  const current = inferMode(item);
  if (current === mode) return;
  item.modeDrafts = { ...(item.modeDrafts || {}) };
  if (current) {
    const saved = {};
    MODE_FIELDS.forEach(f => { saved[f] = item[f]; });
    const contentOnly = { ...saved };
    MODE_COLOR_FIELDS.forEach(f => { if (item[f] !== undefined) saved[f] = JSON.parse(JSON.stringify(item[f])); });
    if (hasModeContent(contentOnly)) item.modeDrafts[current] = saved; else delete item.modeDrafts[current];
  }
  const blank = blankItem();
  const restore = item.modeDrafts[mode];
  MODE_FIELDS.forEach(f => { item[f] = restore && f in restore ? restore[f] : blank[f]; });
  // An older saved draft has no colors of its own: leave the item as it was. Otherwise bring back this choice's colors, or start clean.
  const hadColors = restore && MODE_COLOR_FIELDS.some(f => f in restore);
  if (!restore || hadColors) MODE_COLOR_FIELDS.forEach(f => { if (restore && f in restore) item[f] = restore[f]; else if (f in blank) item[f] = blank[f]; else delete item[f]; });
  delete item.modeDrafts[mode];
  item.mode = mode;
  item.restoredDraft = !!restore;
  if (mode === 'gallery' && !state.galleryLoaded) loadGallery().then(render);
  render();
  queueDraftSave();
  const focusId = mode === 'link' ? `link-${i}` : mode === 'idea' ? `notes-${i}` : '';
  setTimeout(() => {
    const target = document.getElementById(`mode-form-${i}`);
    if (target && target.getBoundingClientRect().top > window.innerHeight * 0.8) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  }, 0);
}

// Inline picker for "Something from my past work".
function renderGalleryPicker(i) {
  const designs = state.gallery.filter(g => g.published && !isAccessory(g));
  if (!state.galleryLoaded) return `<div class="field-help">Loading designs...</div>`;
  if (!designs.length) return `<div class="field-help">No past designs to pick from yet. Choose "I have a link" or "I have an idea" instead.</div>`;
  return `<div class="field" style="margin-bottom:8px;">
    <span class="field-label" id="gallery-pick-label-${i}">Pick a design</span>
    <div class="gallery-pick" role="group" aria-labelledby="gallery-pick-label-${i}">
      ${designs.map(g => `<button type="button" class="gallery-pick-tile" onclick="pickGalleryForItem(${i}, '${esc(g.id)}')">
        ${g.photos[0] ? thumbImg(g.photos[0], '') : '<span class="gallery-pick-blank" aria-hidden="true"></span>'}
        <span>${esc(g.title)}</span>
      </button>`).join('')}
    </div>
  </div>`;
}

function galleryItemFields(g) {
  return {
    name: g.title, galleryId: g.id, filType: g.filType, grams: g.grams, knownMinutes: g.minutes,
    colorId: g.colorId || '', color: g.colorId ? ((state.settings.colors.find(c => c.id === g.colorId) || {}).name || '') : '',
    knownFromLibrary: !(g.price > 0) && !!(g.minutes && g.grams), knownPrompted: true, previewImage: g.photos[0] || '',
    estimateSource: `the ${galleryName()} gallery`, setPrice: g.price > 0 ? g.price : null,
    designParts: featureOn('designParts') ? (g.parts || []).map(p => ({ ...p, colorId: p.defaultColor || '', include: !p.optional })) : [], extraColors: [], mainParts: '',
    basePrice: g.price > 0 ? g.price : null, baseMinutes: g.minutes || null, preorder: !!g.preorder, colorFeeIncluded: !!g.colorFeeIncluded, designFee: g.flatFee > 0 ? g.flatFee : 0,
    ...saleFieldsFor(g)
  };
}

function pickGalleryForItem(i, id) {
  const item = state.draftItems[i];
  const g = state.gallery.find(x => x.id === id && x.published);
  if (!item || !g) return;
  if (g.preorder && !preorderLeadOk()) { openWork(id); setTimeout(() => document.getElementById('preorder-name')?.focus(), 50); return; }
  Object.assign(item, galleryItemFields(g), { mode: 'gallery' });
  applyPartColors(item);
  render();
  queueDraftSave();
}

function changeGalleryPick(i) {
  const item = state.draftItems[i];
  if (!item) return;
  const blank = blankItem();
  ['name', 'galleryId', 'grams', 'knownMinutes', 'knownFromLibrary', 'knownPrompted', 'previewImage', 'estimateSource', 'setPrice', 'salePct', 'saleOff', 'saleName'].forEach(f => { item[f] = blank[f]; });
  if ((item.designParts || []).length) { item.extraColors = []; item.mainParts = ''; }
  item.designParts = [];
  render();
}

function toggleItemTime(i) {
  const item = state.draftItems[i];
  if (!item) return;
  item.showTime = !item.showTime;
  render();
  if (item.showTime) setTimeout(() => document.getElementById(`hours-${i}`)?.focus(), 0);
}

function renderModeChooser(i, current) {
  const opt = (mode, title, sub, icon) => `
    <button type="button" class="mode-option ${current === mode ? 'selected' : ''}" aria-pressed="${current === mode}" onclick="setItemMode(${i}, '${mode}')">
      <span class="mode-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span>
      <span><span class="mode-title">${title}</span><span class="mode-sub">${sub}</span></span>
    </button>`;
  return `<div class="field" style="margin-bottom:4px;">
    <div class="mode-question" id="mode-question-${i}">${esc(t('modeQuestion'))}</div>
    <div class="mode-options">
      ${opt('link', esc(t('modeLink')), esc(t('modeLinkSub')), '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>')}
      ${opt('idea', esc(t('modeIdea')), esc(t('modeIdeaSub')), '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>')}
    </div>
  </div>`;
}

function renderPhotoField(item, i) {
  return `<div class="field" style="margin-bottom:8px;">
    <label>Photo links (optional)</label>
    <div class="field-help">Photos, sketches or examples help a lot. Paste links, one per line (up to 5). Google Photos, Imgur and Dropbox work; make sure each is shared publicly.</div>
    <textarea id="photos-${i}" placeholder="https://..." style="min-height:52px;"
      oninput="updateImageLinks(${i}, this.value)">${esc((item.imageLinks || []).join('\n'))}</textarea>
    <div id="photo-previews-${i}">${renderPhotoLinks(item.imageLinks)}</div>
  </div>`;
}

// Print time and grams: hidden behind a link until the customer opens it or a lookup fills them in.
function renderTimeSection(item, i) {
  const hasTime = !!(item.printHours || item.printMinutes || item.grams || item.knownFromLibrary);
  if (!(item.showTime || hasTime)) return `
          <button class="btn-sm time-toggle" type="button" onclick="toggleItemTime(${i})" aria-expanded="false">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
            I know the print time and weight (optional)
          </button>`;
  return `
          <div class="row3">
            <div class="field" style="margin-bottom:0;">
              <label>Hours (est.)</label>
              <input type="number" id="hours-${i}" value="${item.printHours || hoursFromMinutes(item.knownMinutes)}" placeholder="1"
                min="0" step="1" oninput="updateDraftPrintTime(${i}, 'hours', this.value)" />
            </div>
            <div class="field" style="margin-bottom:0;">
              <label>Minutes (est.)</label>
              <input type="number" id="minutes-${i}" value="${item.printMinutes || minuteRemainder(item.knownMinutes)}" placeholder="30"
                min="0" max="59" step="1" oninput="updateDraftPrintTime(${i}, 'minutes', this.value)" />
            </div>
            <div class="field" style="margin-bottom:0;">
              <label>Print Time (min.)</label>
              <input class="print-time-output" type="number" id="print-time-${i}" value="${item.knownFromLibrary ? item.knownMinutes : (totalPrintMinutes(item.printHours, item.printMinutes) || '')}" placeholder="Auto" readonly />
            </div>
          </div>
          <div class="field" style="margin:12px 0 0;max-width:220px;">
            <label>Grams (est.)</label>
            <input type="number" id="grams-${i}" value="${item.grams || ''}" placeholder="Auto"
              min="0" step="0.1" oninput="clearEstimateSource(${i}); takeOverSavedEstimate(${i}); updateDraft(${i},'grams',parseFloat(this.value)||null)" />
          </div>`;
}

function renderItemBlock(item, i) {
  const mode = inferMode(item);
  if (mode === 'gallery' && syncDesignParts(item)) queueDraftSave();
  const modeLabel = { link: 'Model link', idea: 'Custom idea', gallery: 'From my past work' }[mode];
  return `
    <div class="item-block" id="iblock-${i}">
      <div class="item-block-header">
        <span class="item-num-badge">Item ${i + 1}${modeLabel ? ` · ${modeLabel}` : ''}</span>
        <div style="display:flex;gap:8px;align-items:center;">
          ${item.fetching ? `<span class="fetching-badge">Looking up...</span>` : ''}
          ${state.draftItems.length > 1 ? `<button class="btn-sm danger" type="button" onclick="removeItem(${i})">Remove</button>` : ''}
        </div>
      </div>
      ${renderModeChooser(i, mode)}
      ${mode ? `<div class="mode-form" id="mode-form-${i}">
        ${item.restoredDraft ? `<div class="field-help draft-restored" role="status">Here's what you started earlier.</div>` : ''}` : ''}
      ${mode === 'link' ? `
        <div class="field" style="margin-bottom:8px;">
          <label>Model link</label>
          <input type="text" id="link-${i}" value="${esc(item.link)}" placeholder="https://makerworld.com/en/models/..."
            oninput="onLinkInput(${i}, this.value)" />
          <div id="preview-${i}">${renderModelPreview(item)}</div>
        </div>
        <div class="field" style="margin-bottom:8px;">
          <label>Model name</label>
          <input type="text" id="name-${i}" value="${esc(item.name)}" placeholder="Fills in from the link"
            oninput="updateDraft(${i},'name',this.value)" />
        </div>
        <div class="field" style="margin-bottom:8px;">
          <label>${esc(t('changesLabel'))}</label>
          <textarea id="notes-${i}" placeholder="Size, color, a name added, anything else" style="min-height:52px;" spellcheck="true"
            oninput="updateDraft(${i},'notes',this.value)">${esc(item.notes)}</textarea>
        </div>
        ${renderPhotoField(item, i)}` : ''}
      ${mode === 'idea' ? `
        <div class="field" style="margin-bottom:8px;">
          <label for="notes-${i}">${esc(t('ideaLabel'))}</label>
          <div class="field-help">What it's for, rough size or measurements, where it will be used, colors, and anything it has to fit, hold or attach to. Custom designs come with my design terms, which you'll see with your quote.</div>
          <textarea id="notes-${i}" placeholder="${state.startHint === 'part' ? 'The part you need: what it is, its size, what it attaches to or has to hold' : 'e.g. A wall holder for three paint brushes, about 6 inches wide, in white'}" spellcheck="true"
            oninput="updateDraft(${i},'notes',this.value)">${esc(item.notes)}</textarea>
        </div>
        ${renderPhotoField(item, i)}
        <div class="field" style="margin-bottom:8px;">
          <label>Short name (optional)</label>
          <input type="text" id="name-${i}" value="${esc(item.name)}" placeholder="e.g. Brush holder"
            oninput="updateDraft(${i},'name',this.value)" />
        </div>
        <div id="preview-${i}" hidden></div>` : ''}
      ${mode === 'gallery' && !item.name ? `<div class="field empty-pick" id="empty-pick-${i}"><div class="field-help">Nothing chosen yet. Pick a design in the Shop, or use a link or your own idea above.</div><button type="button" class="btn-sm btn-buy" onclick="setTab('gallery'); window.scrollTo(0, 0);">Browse the Shop</button></div>` : ''}
      ${mode === 'gallery' && item.name ? `
        <div class="field" style="margin-bottom:8px;">
          <div class="picked-design" id="design-name-${i}"><span class="field-label">Design</span> <strong>${esc(item.name)}</strong></div>
          <div id="preview-${i}">${renderModelPreview(item)}</div>
        </div>
        <details class="item-note-fold" ${item.notes ? 'open' : ''}><summary>Add a note about this item (optional)</summary>
          <div class="field" style="margin:8px 0;">
            <label for="notes-${i}">${esc(t('changesLabel'))}</label>
            <textarea id="notes-${i}" placeholder="Size, a name added, anything else" style="min-height:52px;" spellcheck="true"
              oninput="updateDraft(${i},'notes',this.value)">${esc(item.notes)}</textarea>
          </div></details>` : ''}
      ${mode && (mode !== 'gallery' || item.name) ? `
        <div class="field" style="margin-bottom:10px;">
          ${(item.designParts || []).length ? renderPartColors(item, i) : `<label>${state.settings.colors.length ? 'Color' : 'Filament'}</label>
          <div class="field-help">${esc(materialNote())}</div>
          <div class="field-help color-delay-note">${esc(colorDelayNote())}</div>
          <div id="pills-${i}">${renderFilamentPills(i, item.filType)}</div>`}
        </div>
        ${mode === 'gallery' && item.preorder ? renderPreorderNote(null, null, draftPreorderUnits()) : ''}
        ${mode === 'gallery' && item.galleryId ? renderEditionPicker(state.gallery.find(x => x.id === item.galleryId), item.editionId, eid => `setItemEdition(${i}, '${eid}')`) + renderVersionPicker(state.gallery.find(x => x.id === item.galleryId), item.versionId, vid => `setItemVersion(${i}, '${vid}')`) + joinHint(item, i) + (item.askOrder ? `<div class="field"><label for="match-order-${i}">Order number of the one you already own (optional)</label><input type="text" id="match-order-${i}" maxlength="40" value="${esc(item.matchOrder || '')}" oninput="state.draftItems[${i}].matchOrder = this.value; queueDraftSave();" /><div class="field-help">${item.matchOrder ? 'I will match your colors to that order.' : 'Pick the same edition and colors as your first one so the pair matches.'}</div></div>` : '') : ''}
        ${mode === 'gallery' && featureOn('logoAddOn') ? `<label class="special-order-check" style="margin-bottom:10px;"><input type="checkbox" id="logo-${i}" ${item.logo ? 'checked' : ''} onchange="updateDraft(${i},'logo',this.checked); updateCustomerPricePreview(${i})" />
          ${esc(logoText('logoCheckbox'))}</label>` : ''}
        <div class="field" style="margin-bottom:10px;max-width:160px;">
          <label>Quantity</label>
          <input type="number" id="qty-${i}" value="${item.qty}" min="1" max="999" step="1"
            oninput="updateDraft(${i},'qty',parseInt(this.value)||1)" />
        </div>
        ${item.knownFromLibrary ? `<div class="price-preview-box" id="saved-estimate-${i}" style="margin-bottom:10px;">
          <div class="card-title" style="margin-bottom:6px;">Saved Estimate</div>
          <div style="font-size:12px;color:var(--muted);">Filled in from a previous print: ${fmtMinutesWithHours(item.knownMinutes)}, ${item.grams}g. I'll still review your request before sending a quote.</div>
        </div>` : ``}
        <div id="time-${i}">${setPriceOf(item) ? '' : renderTimeSection(item, i)}</div>
        <div id="customer-price-preview-${i}">${renderCustomerPricePreview(item)}</div>` : ''}
      ${mode ? `</div>` : ''}
    </div>`;
}

// "Email me my links": the way back in for a customer whose browser doesn't hold their order links.
function renderLinksForm() {
  return `<div class="field">
      <label for="history-email">The email you used for your request</label>
      <input type="email" id="history-email" value="${esc(state.linksEmail)}" placeholder="you@email.com" oninput="state.linksEmail=this.value" />
    </div>
    <button class="btn-primary" id="links-send" onclick="sendMyLinks()">Email me my links</button>
    <div class="alert error" id="history-err"></div>
    ${state.linksNote === 'sent' ? `<div class="alert success" style="display:block;">If there are requests under that email, I've sent your links. Check your inbox, and your spam or junk folder too: if my email landed there, mark it "not spam". It can take a few minutes.</div>` : ''}`;
}

function renderMyJobsTab() {
  const header = `
    <div class="section-header">
      <div class="section-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16v12H4z"/><path d="m4 8 8 6 8-6"/></svg>
      </div>
      <div>
        <h2 class="section-title">${esc(t('navJobs'))}</h2>
        <div class="section-sub">${state.tokens.length ? 'Your requests on this device' : 'Your requests open from the private link in my emails'}</div>
      </div>
    </div>`;
  if (!state.tokens.length || !state.batches.length) return `${header}
    <div class="card">
      ${state.linksNote === 'old' ? `<div class="alert error" style="display:block;">That link is from before I made order links private, so it doesn't open anything. Enter your email and I'll send you a fresh one.</div>` : ''}
      <p class="field-help" style="margin-top:0;">Every email I send about your request has a private link to it. Open that link and your request shows up here. Lost the email? I'll send your links again.</p>
      ${renderLinksForm()}
    </div>`;

  return `${header}
    ${renderSentNote()}
    <div class="card">
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn-sm" onclick="refreshMyRequests()">Refresh</button>
        <button class="btn-sm danger" onclick="clearMyRequestsLookup()">Forget my requests on this device</button>
      </div>
      <details style="margin-top:10px;"><summary>Open my requests on another device</summary>
        <p class="field-help">I'll email you the private link to each request. Open one on the other device.</p>
        ${renderLinksForm()}
      </details>
    </div>
    ${featureOn('reviews') ? renderReviewForm() : ''}
    ${renderRollsCard()}
    ${[...state.batches].reverse().map(b => {
      const phase = b.phase || 'estimate';
      const allDone = b.items.every(itemPriced);
      const total = !beforeQuote(phase) && allDone ? orderSum(b) : null;
      return `<div class="job-card ${phase}" id="order-${b.id}">
        <div class="job-header">
          <div>
            <div class="job-title">${esc(b.clientName)}'s Request</div>
            <div class="job-meta">${b.items.length} item${b.items.length>1?'s':''} · ${new Date(b.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</div>
          </div>
          <span class="status ${phase}">${phaseLabel(phase)}</span>
        </div>
        <div class="job-divider"></div>
        ${renderOrderTracker(b)}
        ${renderCustomerConversation(b)}
        ${renderFinishedPhotos(b)}
        ${b.items.map(it => {
          const ip = it.minutes ? calcTotal(it.minutes, it.grams, it, it.qty, rulesFor(b)) : null;
          const pp = it.minutes ? calcPerPrint(it.minutes, it.grams, it, rulesFor(b)) : null;
          return `<div class="sub-item">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
              <div style="display:flow-root;min-width:0;">${renderModelThumb(it)}
                <div class="sub-item-name">${esc(it.name)||'Unnamed'}${it.qty>1?` <span style="color:var(--muted);font-weight:400;">× ${it.qty}</span>`:''}</div>
                <div class="sub-item-meta">
                  <span class="status ${it.filType}">${esc(filamentLabel(it))}</span>
                  ${it.grams ? `${parseFloat(it.grams).toFixed(1)}g` : ''}
                ${isWebUrl(it.link) ? `<a class="job-link" href="${esc(it.link)}" target="_blank">Model Link ↗</a>` : it.link ? `<span style="color:var(--muted);">${esc(it.link)}</span>` : ''}
                </div>
                ${it.notes?`<div style="font-size:12px;color:var(--muted);margin-top:4px;font-style:italic;">"${esc(it.notes)}"</div>`:''}
                ${colorPartsText(it) ? `<div style="font-size:12px;color:var(--muted);margin-top:4px;">Colors: ${esc(colorPartsText(it))}</div>` : ''}
                ${renderPhotoLinks(it.imageLinks)}
              </div>
              ${ip!==null
                ? `<div style="text-align:right;flex-shrink:0;">
                    <div class="sub-item-price">$${ip.toFixed(2)}</div>
                    ${it.qty>1?`<div style="font-size:11px;color:var(--muted);">$${pp.toFixed(2)} each</div>`:''}
                    ${beforeQuote(phase) ? `<div style="font-size:11px;color:var(--muted);">Automated estimate</div>` : ''}
                  </div>`
                : `<div style="font-size:12px;color:var(--muted);font-style:italic;">Pending</div>`}
            </div>
          </div>`;
        }).join('')}
        ${total!==null && specialOrderCost(b) ? `<div class="sub-item"><div style="display:flex;justify-content:space-between;gap:8px;"><div class="sub-item-name">Special order roll (${fmtRoll(currentRules().rollGrams)})</div><div class="sub-item-price">$${specialOrderCost(b).toFixed(2)}</div></div></div>` : ''}
        ${total!==null ? extraCharges(b).map(c => `<div class="sub-item"><div style="display:flex;justify-content:space-between;gap:8px;"><div class="sub-item-name">${esc(c.label)}</div><div class="sub-item-price">$${c.amount.toFixed(2)}</div></div></div>`).join('') : ''}
        ${total!==null?`<div class="total-box"><span class="total-label">Total estimate</span><span class="total-price">$${total.toFixed(2)}</span></div>`:''}
        ${renderCustomerOrderExtras(b)}
      </div>`;
    }).join('')}`;
}

function renderOwnerApp() {
  if (!state.ownerUnlocked) {
    return `<main class="main" id="main" tabindex="-1"><h1 class="sr-only">SoloPrint owner login</h1><div class="login-wrap">
      <div class="section-header">
        <div class="section-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </div>
        <div><h2 class="section-title">Owner Login</h2><div class="section-sub">Access your dashboard</div></div>
      </div>
      <div class="card">
        <div class="field"><label>Email</label>
          <input type="email" id="owner-email" value="${esc(OWNER_EMAIL)}" autocomplete="username" />
        </div>
        <div class="field"><label>Password</label>
          <input type="password" id="owner-pw" placeholder="Enter your password" autocomplete="current-password" />
        </div>
        <label class="remember-row"><input type="checkbox" id="owner-remember" /> Keep me logged in on this device for 30 days</label>
        <div class="field-help">Only tick this on your own phone or computer. Logging out turns it off.</div>
        <div class="alert error" id="pw-err" style="margin-bottom:10px;${state.authNotice ? 'display:block;' : ''}">${esc(state.authNotice || '')}</div>
        <div class="alert success" id="pw-ok" style="margin-bottom:10px;"></div>
        <button class="btn-primary" id="owner-login-btn" onclick="checkPw()">Login</button>
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:14px;">
          <button class="btn-link" type="button" onclick="sendOwnerAuthEmail('recover')">Forgot password?</button>
          <button class="btn-link" type="button" onclick="sendOwnerAuthEmail('otp')">Email me a login link</button>
        </div>
      </div>
    </div></main>`;
  }

  return `
    ${renderOwnerNav()}
    <main class="main owner-main" id="main" tabindex="-1">
      <h1 class="sr-only">SoloPrint owner: ${esc({ dashboard: 'Orders', practice: 'Practice order', calculator: 'Calculator and saved models', etsycalc: 'Etsy calculator', gallery: 'Designs', settings: 'Settings', money: 'Money and sales', numbers: 'Numbers' }[MERGED_TABS[state.ownerTab] || state.ownerTab] || 'Orders')}</h1>
      ${state.showPasswordForm && !(state.ownerTab === 'settings' && (SETTINGS_TAB_ALIASES[state.settingsTab] || state.settingsTab) === 'account') ? renderSetPasswordCard() : ''}
      ${renderOwnerSubNav()}
      ${state.loadFailed ? `<div class="alert error" style="display:block;" role="alert" id="load-failed">Your orders and money info didn't load, so pages may look empty. Nothing is deleted. <button type="button" class="btn-sm" onclick="loadBatches().then(render)">Try again</button> If it keeps happening, tap Logout and log back in.</div>` : ''}
      ${['settings', 'emails', 'filament'].includes(state.ownerTab)
        ? renderOwnerSettingsPage()
        : state.ownerTab === 'practice' || state.ownerTab === 'preview'
        ? renderPracticePage() + renderPreviewPage()
        : state.ownerTab === 'newlook'
        ? renderNewLookPage()
        : state.ownerTab === 'help'
        ? renderWikiPage()
        : state.ownerTab === 'inbox'
        ? renderInboxPage()
        : state.ownerTab === 'etsytodo'
        ? renderEtsyTodoPage()
        : state.ownerTab === 'numbers'
        ? renderNumbersPage()
        : state.ownerTab === 'money' || state.ownerTab === 'analytics'
        ? renderMoneyFolds(renderOwnerMoneyPage() + renderVenmoLinkCard() + renderOwnerOrdersList() + renderOwnerAnalyticsPage())
        : state.ownerTab === 'gallery'
        ? renderOwnerGalleryPage()
        : state.ownerTab === 'etsycalc'
          ? renderEtsyCalcPage()
        : state.ownerTab === 'newdesign'
          ? renderDesignWizard()
        : state.ownerTab === 'calculator' || state.ownerTab === 'library'
          ? renderOwnerCalculatorPage() + renderLinkCompare() + renderOwnerLibraryPage()
          : renderOwnerDashboard()}
    </main>`;
}

// ── ORDERS (owner: the Orders tab, "order desk") ──────────────────────────
// A list of orders in three tabs (Needs me, Waiting on them, Done); tap one to open it. On a wide screen the
// chosen order sits beside the list, on a phone they are separate screens. Each order shows one next step
// with one button (renderNextStep), one feed of messages, emails and steps, and folded details.
function ownerClientKey(b) { return String(b.clientEmail || '').trim().toLowerCase() || `no-email-${b.id}`; }
// [label, tone] for what an order is waiting on. 'red' needs you; 'slate' is waiting on the customer.
function orderNeeds(b) {
  const phase = b.phase || 'estimate', paid = isPaidInFull(b), out = [];
  if (isTimedOut(b)) return [['Timed out', 'slate']];
  if (isMarkedDone(b)) return [];
  if (phase === 'estimate') out.push(['New request', 'red']);
  else if (phase === 'details_check') out.push(['Waiting for answers', 'slate']);
  else if (phase === 'quote_sent') out.push(b.customerApprovedAt ? ['Confirm order', 'red'] : ['Quote sent', 'slate']);
  else if (phase === 'order_received') out.push(b.paymentStatus === 'deposit_received' || paid || b.printWithoutDeposit ? ['Print it', 'red'] : ['Waiting for deposit', 'slate']);
  else if (phase === 'final_payment_needed') out.push(paid ? ['Ship it', 'red'] : ['Waiting for final payment', 'slate']);
  else if (phase === 'ready_to_ship') out.push(['Ship it', 'red']);
  if (conversationStatus(b.id) === 'you') out.push(['Customer wrote', 'red']);
  return out;
}
// "Mark as done": the owner closes an order by hand (it goes to the Done tab, needs nothing). It reopens by itself if the customer writes again after that.
function isMarkedDone(b) { return !!(b.doneAt && conversationStatus(b.id) !== 'you'); }
function renderDoneButton(b) {
  if (isTimedOut(b)) return '';
  const id = esc(b.id);
  if (isMarkedDone(b)) return `<div class="field-help done-note" id="done-note-${id}"><strong>Marked done ${fmtShort(b.doneAt)}.</strong> <button type="button" class="btn-sm" id="undo-done-${id}" onclick="deskUndone('${id}')">Not done: put it back</button></div>`;
  if (canTimeOut(b)) return '';
  return `<div class="done-row"><button type="button" class="btn-sm btn-done" id="mark-done-${id}" onclick="deskDone('${id}')">Mark as done</button> <span class="field-help">Moves it to the Done tab. Nothing is emailed.</span></div>`;
}
async function deskDone(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  b.doneAt = new Date().toISOString();
  await upsertBatch(b);
  state.deskTab = 'done'; state.deskOpen = false;
  render();
  softNote('Marked done. It is in the Done tab.');
}
async function deskUndone(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  delete b.doneAt;
  await upsertBatch(b);
  state.deskTab = deskTone(b); state.deskOrder = id;
  render();
}
// An order the owner archived because the customer went quiet. It comes back by itself if they approve the quote or write again.
function isTimedOut(b) {
  const at = b.timedOut && b.timedOut.at;
  if (!at) return false;
  if (b.customerApprovedAt && new Date(b.customerApprovedAt) > new Date(at)) return false;
  return conversationStatus(b.id) !== 'you';
}
function canTimeOut(b) {
  const p = b.phase || 'estimate';
  return !isTimedOut(b) && (beforeQuote(p) || p === 'quote_sent' || (p === 'order_received' && b.paymentStatus !== 'deposit_received' && !isPaidInFull(b)));
}
async function deskTimeOut(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b || !canTimeOut(b)) return;
  if (!confirm('Mark this order as timed out? It moves to the Timed out tab, no more reminder emails go out, and you can restore it any time. The customer is not emailed.')) return;
  b.timedOut = { at: new Date().toISOString() };
  await upsertBatch(b);
  state.deskTab = 'timed'; state.deskOpen = false;
  render();
}
async function deskRestore(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  delete b.timedOut;
  await upsertBatch(b);
  state.deskTab = deskTone(b); state.deskOrder = id;
  render();
}
// Which tab an order sits in.
function deskTone(b) {
  if (isTimedOut(b)) return 'timed';
  if (isMarkedDone(b)) return 'done';
  if ((b.phase || 'estimate') === 'delivered') return conversationStatus(b.id) === 'you' ? 'need' : 'done';
  return orderNeeds(b).some(n => n[1] === 'red') ? 'need' : 'wait';
}
function ownerNeedCount() { return state.batches.filter(b => deskTone(b) === 'need').length; }
// Every order of one customer, newest first (for "Their other orders").
function customerOrders(b) {
  const key = ownerClientKey(b);
  return state.batches.filter(x => ownerClientKey(x) === key).sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt));
}
const DESK_TABS = [['need', 'Needs me'], ['wait', 'Waiting on them'], ['done', 'Done'], ['timed', 'Timed out']];

function openDeskOrder(id) { state.deskOrder = id; state.deskOpen = true; state.ownerEdit = null; render(); window.scrollTo(0, 0); }
function setDeskTab(tab) { state.deskTab = tab; state.deskOpen = false; render(); }
// Opens an order in owner mode (used by ?admin= links, notifications and Money & Sales).
function focusOwnerOrder(id) {
  const b = state.batches.find(x => x.id === id);
  if (b && state.view === 'owner' && state.ownerUnlocked) {
    state.ownerTab = 'dashboard';
    state.deskOrder = id;
    state.deskOpen = true;
    state.deskTab = deskTone(b);
  }
  render();
  const el = document.getElementById(`order-${id}`);
  if (el) el.scrollIntoView({ block: 'start' });
}

function renderDeskRow(b, selected) {
  const tone = { red: 'cust-red', slate: 'cust-slate' };
  const chips = ((b.phase || 'estimate') === 'delivered' && !orderNeeds(b).length ? [['Finished', 'slate']] : orderNeeds(b)).concat(orderIsPreorder(b) ? [['Pre-order', 'slate']] : []).concat(joinSuggestion(b) ? [['Joining pack?', 'slate']] : []);
  return `<button type="button" class="desk-row tone-${deskTone(b)} ${selected ? 'active' : ''}" aria-pressed="${selected}" onclick="openDeskOrder('${esc(b.id)}')">
    <span class="desk-name">${esc(b.clientName || b.clientEmail || 'No name')}</span>
    <span class="desk-when">${esc(new Date(b.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</span>
    <span class="desk-item">${esc(orderTitle(b))} · ${esc(b.clientEmail || 'No email')}</span>
    <span class="cust-chips">${chips.map(ch => `<span class="cust-chip ${tone[ch[1]]}">${esc(ch[0])}</span>`).join('')}</span>
  </button>`;
}

function renderOwnerDashboard() {
  const q = String(state.customerQuery || '').trim().toLowerCase();
  const sorted = state.batches.slice().sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt));
  const count = tab => sorted.filter(b => deskTone(b) === tab).length;
  const tab = DESK_TABS.some(t => t[0] === state.deskTab) ? state.deskTab : 'need';
  // Searching looks through every order, whatever the tab.
  const shown = q ? sorted.filter(b => `${b.clientName} ${b.clientEmail} ${orderTitle(b)} ${b.items.map(it => it.name).join(' ')}`.toLowerCase().includes(q))
    : sorted.filter(b => deskTone(b) === tab);
  const sel = state.batches.find(b => b.id === state.deskOrder) || shown[0] || null;
  const need = count('need');
  const estimate = state.batches.filter(b => beforeQuote(b.phase));
  const production = state.batches.filter(b => (b.phase || 'estimate') === 'order_received');
  const delivered = state.batches.filter(b => (b.phase || 'estimate') === 'delivered');
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 13h6v7H4zM14 4h6v16h-6zM9 9h6v11H9z"/></svg>
        </div>
        <div><h2 class="section-title">Orders</h2><div class="section-sub">${need ? `${need} order${need === 1 ? '' : 's'} need${need === 1 ? 's' : ''} you` : 'Nothing needs you right now'}</div></div>
      </div>
      <div class="owner-page-meta">${state.batches.length} request${state.batches.length === 1 ? '' : 's'}${state.ownerHistoryAll ? '' : ` · open orders and the last ${RECENT_ORDER_DAYS} days · <button class="btn-link" type="button" onclick="loadAllOrders()">Load all orders</button>`}</div>
    </div>
    ${renderStockAlerts()}
    ${renderTodayCard()}
    <details class="card overview" ${state.overviewOpen ? 'open' : ''} ontoggle="state.overviewOpen = this.open">
      <summary><strong>Overview</strong> · queue, counts and the email guide</summary>
      ${renderOwnerQueue()}
      <div class="stats-row">
        <div class="stat-card"><div class="stat-val orange">${estimate.length}</div><div class="stat-label">Estimate</div></div>
        <div class="stat-card"><div class="stat-val">${production.length}</div><div class="stat-label">Production</div></div>
        <div class="stat-card"><div class="stat-val green">${delivered.length}</div><div class="stat-label">Delivered</div></div>
      </div>
      ${renderEmailGuide()}
    </details>
    ${!state.batches.length
      ? `<div class="empty-state"><div class="empty-state-icon">📭</div><div class="empty-state-text">No requests yet</div></div>`
      : `<div class="desk-layout ${state.deskOpen ? 'open' : ''}">
        <div class="desk-list">
          <div class="cust-filters desk-tabs" role="group" aria-label="Which orders">
            ${DESK_TABS.map(([id, label]) => `<button type="button" class="cust-filter ${!q && tab === id ? 'on' : ''}" aria-pressed="${!q && tab === id}" onclick="setDeskTab('${id}')">${label} (${count(id)})</button>`).join('')}
          </div>
          <div class="field"><label for="cust-q">Search name, email or item</label>
            <input type="search" id="cust-q" value="${esc(state.customerQuery || '')}" oninput="state.customerQuery = this.value; clearTimeout(window.custT); window.custT = setTimeout(() => { render(); const el = document.getElementById('cust-q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 250)" /></div>
          ${shown.length ? shown.map(b => renderDeskRow(b, !!sel && b.id === sel.id)).join('')
            : `<p class="field-help">${q ? 'No orders match.' : tab === 'need' ? 'Nothing needs you right now.' : tab === 'timed' ? 'Nothing timed out. Orders you archive when a customer goes quiet wait here.' : 'No orders here.'}</p>`}
        </div>
        <div class="desk-detail">${sel ? `<button type="button" class="btn-sm desk-back" onclick="state.deskOpen = false; render(); window.scrollTo(0, 0);">← All orders</button>${renderOwnerBatch(sel)}` : ''}</div>
      </div>`}
  `;
}

// Designs on the site, with the part-by-part breakdown whenever the owner filled it in on the design.
function designLibraryName(g) { return String(g.title || '').trim(); }
function designInLibrary(g) {
  const key = modelKeyFromItem({ link: '', name: designLibraryName(g) });
  return !!(key && state.modelLibrary[key]);
}
function designPartsBreakdown(g) {
  const parts = (g.parts || []).filter(p => p && p.name);
  if (!parts.length) return '';
  return `<ul class="lib-parts">${parts.map(p => `<li><strong>${esc(p.name)}</strong>${p.optional ? ' (optional add-on)' : ''}${p.grams > 0 ? ` · ${p.grams} g` : ''}${p.minutes > 0 ? ` · ${fmtMinutesWithHours(p.minutes)}` : ''}</li>`).join('')}</ul>`;
}
function addDesignsToLibrary() {
  let added = 0;
  state.gallery.forEach(g => {
    const name = designLibraryName(g);
    if (!name || !(g.minutes > 0) || !(g.grams > 0) || designInLibrary(g)) return;
    const res = saveModelLibraryEntry({ name, link: '', minutes: g.minutes, grams: g.grams, filType: g.filType });
    if (res.ok) added++;
  });
  showAlert('lib-ok', added ? `Added ${added} design${added === 1 ? '' : 's'} to Saved Models.` : 'Every design with a time and weight is already in Saved Models.', 'success');
  render();
}
function renderLibraryDesigns() {
  const designs = (state.gallery || []).filter(g => designLibraryName(g)).sort((a, b) => designLibraryName(a).localeCompare(designLibraryName(b), 'en', { sensitivity: 'base' }));
  if (!designs.length) return '';
  const missing = designs.filter(g => !designInLibrary(g) && g.minutes > 0 && g.grams > 0).length;
  return `<div class="card">
    <h3 class="card-title">Your designs (${designs.length})</h3>
    <div class="field-help">Every design from the Designs page, with its print time and weight. Parts show underneath when you filled them in on the design.</div>
    ${missing ? `<button type="button" class="btn-sm" onclick="addDesignsToLibrary()">Add ${missing} missing design${missing === 1 ? '' : 's'} to Saved Models</button>` : '<div class="field-help"><strong>All designs with a time and weight are in Saved Models.</strong></div>'}
    <div class="lib-designs">${designs.map(g => `<div class="lib-design">
      <div><strong>${esc(designLibraryName(g))}</strong>${g.published ? '' : ' <span class="field-help">(hidden)</span>'}${designInLibrary(g) ? '' : ' <span class="field-help">(not in Saved Models)</span>'}</div>
      <div class="field-help">${g.minutes > 0 ? fmtMinutesWithHours(g.minutes) : 'no print time yet'} · ${g.grams > 0 ? g.grams + ' g' : 'no weight yet'}</div>
      ${designPartsBreakdown(g)}
    </div>`).join('')}</div>
  </div>`;
}

function renderOwnerLibraryPage() {
  const libEntries = sortedLibraryEntries();
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
        </div>
        <div><h2 class="section-title">Saved Models</h2><div class="section-sub">Manage reusable estimate data in one place</div></div>
      </div>
      <div class="save-indicator ${librarySaveState === 'pending' ? 'pending' : ''}">
        <span class="save-indicator-dot"></span>
        <span>${librarySaveState === 'pending' ? 'Saving changes...' : 'All changes saved automatically'}</span>
      </div>
    </div>
    ${renderLibraryDesigns()}
    <div class="card">
      <h3 class="card-title">Add Model</h3>
      <div class="lib-grid">
        <div class="field"><label>Model link</label><input type="text" id="lib-link" placeholder="https://makerworld.com/en/models/..." /></div>
        <div class="field"><label>Model name</label><input type="text" id="lib-name" placeholder="Model name" /></div>
        <div class="field"><label>Minutes</label><input type="number" id="lib-mins" min="0" step="1" placeholder="120" /></div>
        <div class="field"><label>Filament (g)</label><input type="number" id="lib-grams" min="0" step="0.1" placeholder="85.4" /></div>
        <button class="btn-sm" onclick="addLibraryEntry()">Add Model</button>
      </div>
      <div class="lib-import-row">
        <input type="file" id="lib-import-file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="display:none" onchange="importModelLibrarySpreadsheet(event)" />
        <button type="button" class="btn-sm" onclick="document.getElementById('lib-import-file').click()">Import spreadsheet</button>
        <button type="button" class="btn-sm" onclick="downloadLibraryTemplate()">Download CSV template</button>
        <span style="font-size:12px;color:var(--muted);">Use .csv or .xlsx. Header row required. Columns: <strong>Model Link</strong> (or Name), <strong>Minutes</strong>, and <strong>Grams</strong>. Imports merge into your library automatically.</span>
      </div>
      <div class="alert error" id="lib-err"></div>
      <div class="alert success" id="lib-ok"></div>
      ${!libEntries.length ? `<div style="font-size:12px;color:var(--muted);margin-top:10px;">No saved models yet.</div>` : `
        <div class="owner-sheet-wrap" tabindex="0" role="region" aria-label="Scrollable table">
          <table class="lib-table">
            <thead><tr><th>Model Name</th><th>Model Link</th><th>Minutes (Hours)</th><th>Grams</th><th><span class="sr-only">Actions</span></th></tr></thead>
            <tbody>
              ${libEntries.map(([key, e], idx) => {
                const rowId = `lib-row-${idx}`;
                const encodedKey = encodeURIComponent(key);
                const isEditingLink = state.libraryEditingKey === key;
                return `<tr>
                  <td data-label="Name"><input type="text" id="${rowId}-name" value="${esc(e.name || '')}" placeholder="Name" oninput="queueLibraryRowSave('${encodedKey}', '${rowId}')" /></td>
                  <td data-label="Link">
                    <div class="lib-link-cell">
                      ${isEditingLink
                        ? `<input class="lib-link-edit" type="text" id="${rowId}-link" value="${esc(e.link || '')}" placeholder="https://makerworld.com/en/models/..." oninput="queueLibraryRowSave('${encodedKey}', '${rowId}')" />`
                        : `<input type="hidden" id="${rowId}-link" value="${esc(e.link || '')}" />
                           ${e.link ? `<a class="lib-link-chip" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer" title="${esc(e.link)}">Model Link</a>` : `<span class="lib-link-empty">No Link</span>`}`
                      }
                      <button class="btn-sm" type="button" onclick="toggleLibraryLinkEdit('${encodedKey}')">${isEditingLink ? 'Done' : 'Edit'}</button>
                    </div>
                  </td>
                  <td data-label="Minutes">
                    <input type="number" id="${rowId}-mins" value="${e.minutes || ''}" min="0" step="1" placeholder="mins" oninput="queueLibraryRowSave('${encodedKey}', '${rowId}')" />
                    <div style="font-size:11px;color:var(--muted);margin-top:4px;">${e.minutes ? fmtMinutesWithHours(e.minutes) : ''}</div>
                  </td>
                  <td data-label="Grams"><input type="number" id="${rowId}-grams" value="${e.grams || ''}" min="0" step="0.1" placeholder="grams" oninput="queueLibraryRowSave('${encodedKey}', '${rowId}')" /></td>
                  <td><button class="btn-sm danger btn-icon" type="button" aria-label="Remove saved model" onclick="deleteLibraryEntry('${encodedKey}')">&times;<span class="lib-remove-text"> Remove</span></button></td>
                </tr>${(() => { const dg = (state.gallery || []).find(g => normalizeModelKey(designLibraryName(g)) === normalizeModelKey(e.name)); const bd = dg ? designPartsBreakdown(dg) : ''; return bd ? `<tr class="lib-parts-row"><td colspan="5">Parts of ${esc(e.name)}:${bd}</td></tr>` : ''; })()}`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderOwnerCalculatorLivePreview(calc) {
  const minutes = totalPrintMinutes(calc.hours, calc.minutes);
  const grams = parseFloat(calc.grams);
  const qty = Math.max(1, parseInt(calc.qty, 10) || 1);
  if (!minutes || !grams) {
    return `<div style="font-size:12px;color:var(--muted);line-height:1.8;">Fill in print time and filament weight to see the quote update live here.</div>`;
  }
  const item = calcItem(calc);
  const perPrint = calcPerPrint(minutes, grams, item);
  const total = perPrint * qty;
  const allGrams = colorGrams(item, grams).reduce((s, g) => s + g, 0);
  return `
    <div class="price-big">$${total.toFixed(2)}</div>
    <div style="font-size:12px;color:var(--muted);margin-top:6px;">Owner price for ${qty} print${qty === 1 ? '' : 's'} using ${esc(itemParts(item).map(p => p.name).join(' + '))}.</div>
    <div class="calc-stat-grid">
      <div class="calc-stat"><div class="calc-stat-label">Per Print</div><div class="calc-stat-value accent">$${perPrint.toFixed(2)}</div></div>
      <div class="calc-stat"><div class="calc-stat-label">Quantity</div><div class="calc-stat-value">${qty}</div></div>
      <div class="calc-stat"><div class="calc-stat-label">Print Time</div><div class="calc-stat-value">${fmtTime(minutes)}</div></div>
      <div class="calc-stat"><div class="calc-stat-label">Filament</div><div class="calc-stat-value green">${allGrams.toFixed(1)}g</div></div>
    </div>
    <div class="price-preview-box" style="margin-top:16px;">
      <div class="card-title" style="margin-bottom:8px;">Breakdown</div>
      <div class="price-breakdown">${priceBreakdown(minutes, allGrams, colorsRate(item, currentRules(), grams), qty, currentRules())}</div>
      ${(calc.extras || []).length ? `<div class="price-breakdown" style="margin-top:8px;">${itemParts(item).map((p, n) => `${esc(p.name)}: ${colorGrams(item, grams)[n].toFixed(1)}g × $${partRate(p, currentRules()).toFixed(3)}`).join('<br>')}</div>` : ''}
    </div>`;
}

function renderOwnerCalculatorPage() {
  const calc = state.ownerCalculator || blankOwnerCalculator();
  const minutes = totalPrintMinutes(calc.hours, calc.minutes);
  const grams = parseFloat(calc.grams);
  const qty = Math.max(1, parseInt(calc.qty, 10) || 1);
  const hasNumbers = Number.isFinite(minutes) && minutes > 0 && Number.isFinite(grams) && grams > 0;
  const saved = calc.lastResult;
  const modelMatch = getKnownEstimate({ link: calc.link, name: calc.name });
  const canSave = !!modelKeyFromItem({ link: calc.link, name: calc.name }) && hasNumbers;

  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3h14v18H5z"/><path d="M8 7h8M8 11h3M8 15h8"/></svg>
        </div>
        <div><h2 class="section-title">Owner Calculator</h2><div class="section-sub">Price a model instantly, then save it into your reusable model data</div></div>
      </div>
      <div class="owner-page-meta">${sortedLibraryEntries().length} saved model${sortedLibraryEntries().length === 1 ? '' : 's'}</div>
    </div>
    <div class="card">
      <h3 class="card-title">Calculate And Save</h3>
      <div class="calc-shell">
        <div class="calc-form-card">
          <div class="lib-grid">
            <div class="field"><label>Model link</label><input type="text" id="owner-calc-link" value="${esc(calc.link)}" placeholder="https://makerworld.com/en/models/..." oninput="updateOwnerCalculatorField('link', this.value)" /></div>
            <div class="field"><label>Model name</label><input type="text" id="owner-calc-name" value="${esc(calc.name)}" placeholder="Model name" oninput="updateOwnerCalculatorField('name', this.value)" /></div>
            <div class="field"><label>Hours</label><input type="number" id="owner-calc-hours" value="${esc(calc.hours)}" min="0" step="1" placeholder="2" oninput="updateOwnerCalculatorField('hours', this.value)" /></div>
            <div class="field"><label>Minutes</label><input type="number" id="owner-calc-mins" value="${esc(calc.minutes)}" min="0" max="59" step="1" placeholder="30" oninput="updateOwnerCalculatorField('minutes', this.value)" /></div>
            <div class="field"><label>Print Time (min.)</label><input class="print-time-output" type="number" id="owner-calc-print-time" value="${minutes || ''}" placeholder="Auto" readonly /></div>
            <div class="field"><label>Filament (g)${(calc.extras || []).length ? ', first color' : ''}</label><input type="number" id="owner-calc-grams" value="${esc(calc.grams)}" min="0" step="0.1" placeholder="85.4" oninput="updateOwnerCalculatorField('grams', this.value)" /></div>
            <div class="field">
              <label>${(calc.extras || []).length ? 'First color' : 'Color'}</label>
              <select id="owner-calc-fil" onchange="setCalcColor(this.value)">${calcColorOptions(calc.color || calc.filType)}</select>
            </div>
            <div class="field"><label>Quantity</label><input type="number" id="owner-calc-qty" value="${qty}" min="1" step="1" oninput="updateOwnerCalculatorField('qty', this.value)" /></div>
          </div>
          ${renderCalcExtras(calc)}
          ${modelMatch ? `
            <div class="calc-match">
              <strong>Saved model found</strong>
              <div style="font-size:12px;color:var(--muted);">This model already exists in your library with ${fmtMinutesWithHours(modelMatch.minutes)}, ${modelMatch.grams}g, ${FIL_LABEL[modelMatch.filType] || modelMatch.filType}. Saving here will update it with the values in this calculator.</div>
            </div>
          ` : ``}
          <div class="calc-actions">
            <button class="btn-sm" id="owner-calc-save" type="button" onclick="calculateAndSaveOwnerModel()" ${canSave ? '' : 'disabled'}>Calculate &amp; Save Model</button>
            <button class="btn-sm" type="button" onclick="resetOwnerCalculator()">Clear</button>
          </div>
          <div class="alert error" id="owner-calc-err"></div>
          <div class="alert success" id="owner-calc-ok"></div>
          <div class="calc-hint">${canSave ? 'Press Enter in any calculator field to save this model.' : 'Add a model name or link, plus minutes and grams, to enable saving.'}</div>
        </div>
        <div class="calc-summary-card">
          <h3 class="card-title">Live Quote Preview</h3>
          <div id="owner-calc-live-preview">${renderOwnerCalculatorLivePreview(calc)}</div>
          ${saved ? `
            <div class="total-box">
              <span class="total-label">Last saved model</span>
              <span class="total-price">$${saved.total.toFixed(2)}</span>
            </div>
            <div style="font-size:12px;color:var(--muted);margin-top:10px;">
              Saved ${esc(saved.name || 'Unnamed model')} with ${fmtMinutesWithHours(saved.minutes)}, ${saved.grams}g, ${FIL_LABEL[saved.filType] || saved.filType}, qty ${saved.qty}.
            </div>
          ` : ``}
        </div>
      </div>
    </div>
  `;
}

function renderOwnerAnalyticsPage() {
  const rows = filteredModelAnalyticsRows();
  const totalQuotes = rows.reduce((sum, row) => sum + row.quoteRequests, 0);
  const totalSoldQty = rows.reduce((sum, row) => sum + row.quantityOrdered, 0);
  const totalSoldRevenue = rows.reduce((sum, row) => sum + row.moneySold, 0);

  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19h16M7 16V8M12 16V5M17 16v-3"/></svg>
        </div>
        <div><h2 class="section-title">Sales Data</h2><div class="section-sub">Search quote demand and order performance by model</div></div>
      </div>
      <div class="owner-page-meta">${rows.length} model${rows.length === 1 ? '' : 's'} shown</div>
    </div>
    <div class="stats-row">
      <div class="stat-card"><div class="stat-val orange">${totalQuotes}</div><div class="stat-label">Quote Requests</div></div>
      <div class="stat-card"><div class="stat-val">${totalSoldQty}</div><div class="stat-label">Units Ordered</div></div>
      <div class="stat-card"><div class="stat-val green">$${totalSoldRevenue.toFixed(0)}</div><div class="stat-label">Money Sold</div></div>
    </div>
    <div class="card">
      <h3 class="card-title">Searchable Model Data</h3>
      <div class="analytics-toolbar">
        <div class="field">
          <label>Search models</label>
          <input type="text" id="analytics-query" value="${esc(state.analyticsQuery)}" placeholder="Search by model name or link" oninput="updateAnalyticsQuery(this.value)" />
        </div>
        <button type="button" class="btn-sm" onclick="exportModelAnalyticsCSV()">Export CSV</button>
      </div>
      ${!rows.length ? `<div style="font-size:12px;color:var(--muted);">No models match that search yet.</div>` : `
        <div class="owner-sheet-wrap" tabindex="0" role="region" aria-label="Scrollable table">
          <table class="analytics-table">
            <thead>
              <tr>
                <th>Model Name</th>
                <th>Model</th>
                <th>Quote Requests</th>
                <th>Orders</th>
                <th>Money Sold</th>
                <th>Customers</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(row => `
                <tr>
                  <td>${esc(row.modelName || 'Unnamed')}</td>
                  <td>${row.modelLink ? `<a href="${esc(row.modelLink)}" target="_blank" rel="noopener noreferrer">Open</a>` : `<span style="color:var(--muted);">No link</span>`}</td>
                  <td class="num">${row.quoteRequests}</td>
                  <td class="num">${row.quantityOrdered}</td>
                  <td class="num">$${row.moneySold.toFixed(2)}</td>
                  <td class="num">${row.differentCustomers}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

// Where an order is: step n of 6, what it's waiting on, and whether that's you.
const DESK_STEPS = ['New request', 'Quote', 'Payment', 'Printing', 'Final payment', 'Ship'];
function deskStep(b) {
  const p = b.phase || 'estimate', paid = isPaidInFull(b);
  if (beforeQuote(p)) return { n: 1, key: 'quote', mine: true, label: p === 'details_check' ? 'Waiting for their answers (you can still send the quote)' : 'New request: price it and send the quote' };
  if (p === 'quote_sent') return b.customerApprovedAt ? { n: 2, key: 'confirm', mine: true, label: 'They approved: confirm the order' } : { n: 2, key: 'approve', mine: false, label: 'Waiting for them to approve the quote' };
  if (p === 'order_received') return b.paymentStatus === 'deposit_received' || paid || b.printWithoutDeposit ? { n: 4, key: 'print', mine: true, label: 'Print it' } : { n: 3, key: 'deposit', mine: false, label: 'Waiting for deposit' };
  if (p === 'final_payment_needed' && !paid) return { n: 5, key: 'final', mine: false, label: 'Waiting for final payment' };
  if (p !== 'delivered') return { n: 6, key: 'ship', mine: true, label: 'Ship it or hand it over' };
  return { n: 7, key: 'done', mine: false, label: 'Finished' };
}
// One line about the money: what's paid so far.
function deskMoneyLine(b) {
  if (beforeQuote(b.phase || 'estimate') || !b.items.every(itemPriced)) return '';
  const total = orderSum(b);
  if (isPaidInFull(b)) return `$${total.toFixed(2)} · paid in full`;
  if (b.paymentStatus === 'deposit_received') return `$${total.toFixed(2)} · $${(Number(b.depositAmount) || 0).toFixed(2)} deposit paid`;
  return `$${total.toFixed(2)} · nothing paid yet`;
}
const firstNameOf = b => esc(String(b.clientName || '').trim().split(/\s+/)[0] || 'the customer');
const fmtShort = iso => iso ? esc(new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : '';

function renderOwnerBatch(b) {
  const phase = b.phase || 'estimate', st = deskStep(b);
  const editing = state.ownerEdit && state.ownerEdit.id === b.id;
  return `<div class="job-card desk-order ${phase} ${conversationStatus(b.id) === 'you' ? 'waiting-you' : ''}" id="order-${b.id}">
    <div class="desk-head">
      <div class="desk-head-top">
        <div style="min-width:0;">
          <div class="job-title">${esc(b.clientName)} ${conversationChip(b.id)}</div>
          <div class="job-meta">${esc(orderTitle(b))} · <a href="mailto:${esc(b.clientEmail)}">${esc(b.clientEmail)}</a> · ${fmtShort(b.createdAt)}</div>
        </div>
        ${renderOrderMenu(b, st)}
      </div>
      ${renderPayMarks(b)}
      ${renderStageButtons(b)}
      ${renderDoneButton(b)}
      <div class="desk-bar" aria-hidden="true">${DESK_STEPS.map((s, i) => `<i class="${i + 1 < st.n ? 'done' : i + 1 === st.n ? 'now' : ''}"></i>`).join('')}</div>
      ${b.designTerms && !beforeQuote(phase) ? `<div><span class="status quoted">${b.customerApprovedAt ? `Agreed to design terms ${esc(formatAustinTime(b.customerApprovedAt))}` : 'Design terms: waiting for them to agree'}</span></div>` : ''}
      ${joinSuggestion(b) ? `<div class="field-help"><strong>Joining pack?</strong> ${esc(joinSuggestion(b))}</div>` : ''}
      ${orderIsPreorder(b) ? `<div><span class="preorder-badge">Pre-order</span> <span class="field-help">${esc(preorderPlace(b))}</span></div>${renderPreorderEta(b, 'desk')}` : ''}
      <div class="desk-stepname">${st.n > 6 ? 'Finished' : `Step ${st.n} of 6 · ${esc(st.label)}`}${deskMoneyLine(b) ? ` · ${deskMoneyLine(b)}` : ''}</div>
    </div>
    ${isTimedOut(b) ? `<div class="alert timed-out-note" id="timed-out-note" style="display:block;"><strong>Timed out${b.timedOut.at ? ` ${esc(fmtShort(b.timedOut.at))}` : ''}.</strong> No reminders go out. It comes back by itself if they approve the quote or write to you.
      <button type="button" class="btn-sm" id="restore-order" onclick="deskRestore('${esc(b.id)}')">Restore to active orders</button></div>` : ''}
    ${editing ? `<div class="chat-edit">${renderOwnerConversation(b)}${renderOwnerEditForm(b)}</div>` : `${renderNextStep(b, st)}${renderOwnerConversation(b)}`}
    ${renderOrderFolds(b, st)}
  </div>`;
}

// Rare actions, in one menu so they never sit beside the main button.
function renderOrderMenu(b, st) {
  const phase = b.phase || 'estimate', id = esc(b.id);
  const items = [
    canTimeOut(b) ? `<button type="button" onclick="deskTimeOut('${id}')">Mark as timed out (archive)…</button>` : '',
    isTimedOut(b) ? `<button type="button" onclick="deskRestore('${id}')">Restore to active orders</button>` : '',
    !beforeQuote(phase) && phase !== 'delivered' ? `<button type="button" onclick="deskChangeQuote('${id}')">Change the quote</button>` : '',
    phaseIndex(phase) > phaseIndex('quote_sent') ? `<button type="button" onclick="deskBack('${id}')">Go back a step</button>` : '',
    st.key === 'deposit' ? `<button type="button" onclick="deskPrintAnyway('${id}')">Print without a deposit…</button>` : '',
    `<button type="button" onclick="fixNumbers('${id}')">Fix numbers</button>`,
    `<button type="button" class="danger" onclick="deleteBatch('${id}')">Delete order…</button>`
  ].filter(Boolean);
  return `<details class="order-menu"><summary class="btn-sm">More actions</summary><div class="order-menu-list">${items.join('')}</div></details>`;
}

// The one thing to do next, with the email it sends spelled out (and a box to not send it).
function renderNextStep(b, st) {
  const id = esc(b.id), name = firstNameOf(b), rules = rulesFor(b);
  const total = b.items.every(itemPriced) ? orderSum(b) : 0;
  const hasEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.clientEmail || ''));
  // The tick box is hidden: tapping the step button opens a pop-up (askMail) that asks "send the email, or continue without it".
  const mailBox = text => hasEmail ? `<input type="checkbox" id="step-mail-${id}" class="step-mail-flag" checked hidden data-ask="${esc(`Email ${name} ${text}?`)}" /><div class="field-help step-mail-note">This step emails ${name} ${text}. You'll be asked first, and you can continue without sending it.</div>` : '<div class="field-help">No email address on this order, so nothing is emailed.</div>';
  const amount = status => `<div class="field step-amount"><label for="step-amount-${id}">Amount in your Venmo ($)</label>
    <input type="number" inputmode="decimal" min="0" step="0.01" id="step-amount-${id}" value="${Math.max(0, expectedPayment(b, status)).toFixed(2)}" /></div>`;
  const box = (title, body, mine = st.mine) => `<section class="next-step ${mine ? 'mine' : 'theirs'}" aria-label="Next step">
    <div class="next-step-label">${title}</div>${body}<div class="alert error" id="step-err-${id}"></div></section>`;
  const go = (label, fn, key) => `<button type="button" class="btn-primary step-go" id="step-go-${id}" data-run="${esc(fn)}" onclick="askMail('${id}', this.dataset.run, '${key}')">${label}</button>`;
  switch (st.key) {
    case 'quote': return box('Next step: price it and send the quote', renderQuoteForm(b));
    case 'approve': return box(`Waiting on ${name}`, `<p>Quote sent ${fmtShort((b.phaseHistory || {}).quote_sent)}. When ${name} taps "Looks good", the order comes back to Needs me for you to confirm.</p>
      ${featureOn('autoDeposit') ? `<p class="field-help">Right now orders confirm themselves (and ask for the payment) when the customer approves. <button type="button" class="btn-link" onclick="deskManualConfirm()">Let me confirm each order myself</button></p>` : ''}`);
    case 'confirm': {
      const dep = depositAmount(b, total, rules), due = amountLeft(b, total, rules);
      return box('Next step: confirm the order', `<p>${name} approved the quote${b.customerApprovedAt ? ` on ${esc(formatAustinTime(b.customerApprovedAt))}` : ''}. Read the conversation below and answer anything first if you need to.</p>
        ${mailBox(payUpFront(b) ? `the "order confirmed" email asking for $${due.toFixed(2)}${shipDue(b, rules) ? ` (includes the $${shipDue(b, rules).toFixed(2)} shipping deposit)` : ' (pickup: no shipping deposit)'}` : `the "order confirmed" email asking for $${due.toFixed(2)} in one payment`)}${go('Confirm order', `deskConfirm('${id}')`, 'confirmed')}`);
    }
    case 'deposit': {
      if (payUpFront(b)) return box(`Waiting on ${name}: the payment`, `<p>Payment asked: $${amountLeft(b, total, rules).toFixed(2)}${shipDue(b, rules) ? ` (the print plus the $${shipDue(b, rules).toFixed(2)} shipping deposit)` : ' (pickup: no shipping deposit)'}. When it shows in your Venmo, type the amount and tap Payment received.</p>
        ${amount('payment_received')}${mailBox('a receipt for that amount')}
        <div class="step-buttons">${go('Payment received', `deskPayment('${id}', 'payment_received')`, 'payment')}</div>`, true);
      return box(`Waiting on ${name}: the deposit`, `<p>Deposit asked: $${depositAmount(b, total, rules).toFixed(2)} of $${total.toFixed(2)}. When it shows in your Venmo, type the amount and tap Deposit received.</p>
      ${amount('deposit_received')}${mailBox('a receipt for that amount')}
      <div class="step-buttons">${go('Deposit received', `deskPayment('${id}', 'deposit_received')`, 'deposit')}<button type="button" class="btn-secondary" data-run="${esc(`deskPayment('${id}', 'payment_received')`)}" onclick="askMail('${id}', this.dataset.run, 'payment')">They paid it all</button></div>`, true);
    }
    case 'print': {
      const pos = ownerQueuePosition(b), paid = isPaidInFull(b), fp = finalPayment(b, total, rules);
      return box('Next step: print it', `${pos ? `<p>#${pos} in line.</p>` : ''}
        ${b.printWithoutDeposit && b.paymentStatus !== 'deposit_received' && !paid ? `<div class="warn-note">No deposit has come in for this order.</div>` : ''}
        <p class="field-help">Add a photo of the finished print in "Notes and photos" below first: the customer sees it, and the first one goes in the email.</p>
        ${paid ? `<p>${name} has paid in full, so no payment email goes out: the order moves to Ready to ship. If you're mailing it, message them for their address and the $${fp.fee.toFixed(2)} shipping deposit.</p>`
          : mailBox(`the "printing is done" email asking for $${fp.remainder.toFixed(2)} (includes the $${fp.fee.toFixed(2)} shipping deposit) and their address`)}
        ${go('Printing done', `deskPrinted('${id}')`, 'final_payment_needed')}`);
    }
    case 'final': return box(`Waiting on ${name}: the final payment`, `<p>${finalPaymentChip(b)}</p>
      ${amount('payment_received')}${mailBox('a receipt for that amount')}
      ${go('Payment received', `deskPayment('${id}', 'payment_received')`, 'payment')}`, true);
    case 'ship': return box('Next step: ship it or hand it over', `${renderShippingFields(b)}
      ${mailBox('the "order shipped" email with tracking, invoice and refund note')}
      <div class="step-buttons">${go('Save tracking and mark Shipped', `saveDeliveryInfo('${id}')`, 'delivered')}<button type="button" class="btn-secondary" onclick="deskHandOver('${id}')">Handed over in person</button></div>`);
    default: return box('Finished', `<p>${(b.phaseHistory || {}).delivered ? `Done on ${fmtShort(b.phaseHistory.delivered)}. ` : ''}${b.deliveryTracking ? `Tracking: ${esc(b.deliveryTracking)}` : ''}</p>
      <details class="desk-fold"><summary>Change shipping details</summary>${renderShippingFields(b)}
      ${hasEmail ? `<input type="checkbox" id="step-mail-${id}" class="step-mail-flag" checked hidden data-ask="${esc(`Email ${name} a short shipping update?`)}" />` : ''}
      <button type="button" class="btn-secondary" data-run="${esc(`saveDeliveryInfo('${id}')`)}" onclick="askMail('${id}', this.dataset.run, 'delivery_update')" style="margin-top:10px;">Save shipping details</button>
      <div class="field-help">Changing the date, tracking or notes emails ${name} a short shipping update. You see it first and can change it or not send it.</div></details>`, false);
  }
}

function renderShippingFields(b) {
  return `<div class="delivery-meta">
    <div class="row2">
      <div class="field" style="margin-bottom:0;"><label for="ddate-${b.id}">Ship date</label>
        <input type="text" id="ddate-${b.id}" value="${esc(b.deliveryDate || '')}" placeholder="Apr 3, 2026" /></div>
      <div class="field" style="margin-bottom:0;"><label for="dtrack-${b.id}">Carrier and tracking number</label>
        <input type="text" id="dtrack-${b.id}" value="${esc(b.deliveryTracking || '')}" placeholder="USPS 9400 1000 0000 0000 0000 00" /></div>
    </div>
    <div class="field" style="margin-top:10px;margin-bottom:0;"><label for="dpost-${b.id}">What postage actually cost ($)</label>
      <input type="number" step="0.01" min="0" id="dpost-${b.id}" value="${b.postageCost === '' || b.postageCost === undefined ? '' : esc(b.postageCost)}" placeholder="9.50" />
      ${renderRefundLine(b)}</div>
    <div class="field" style="margin-top:10px;margin-bottom:0;"><label for="dnotes-${b.id}">Notes for the customer</label>
      <textarea id="dnotes-${b.id}" placeholder="Anything else they should know" spellcheck="true">${esc(b.deliveryNotes || '')}</textarea></div>
  </div>`;
}

// Step 1: price each item and send the quote.
function renderQuoteForm(b) {
  const hasSpecial = b.items.some(usesRolls);
  const checks = b.items.some(it => rollParts(it).length) ? leftoverChecks(b) : [];
  const rollProblem = checks.some(list => list.some(c => !c.ok));
  return `<button class="btn-sm" type="button" id="edit-request-${b.id}" onclick="startOwnerEdit('${b.id}')">Edit their request</button>
    ${b.items.map((it, i) => renderOwnerItem(b.id, it, i)).join('')}
    ${checks.flat().filter(c => !c.ok).map(c => `<div class="roll-check bad">⚠ ${esc(c.text)}</div>`).join('')}
    ${renderOwnerCharges(b)}
    ${b.items.length > 1 || b.items.some(it => it.qty > 1) ? `<div class="quote-total" id="quote-total-${b.id}" role="status">${quoteTotalHtml(b)}</div>` : ''}
    ${renderDetailsCheck(b)}
    ${hasSpecial ? `
      <div class="field special-order">
        <label for="special-cost-${b.id}">Special order roll cost ($)</label>
        <input type="number" id="special-cost-${b.id}" min="0" step="0.01" oninput="updateQuoteTotal('${b.id}')" value="${(rollProblem && !Number.isFinite(b.specialOrderCost) ? currentRules().rollCost : specialOrderCost(b)).toFixed(2)}" />
        <div class="field-help">The full ${fmtRoll(currentRules().rollGrams)} roll, charged instead of material. Usually about $${currentRules().rollCost}. Use 0 when they're printing from their own leftover roll (within ${currentRules().rollMonths} months).</div>
      </div>` : ''}
    <label class="special-order-check" style="font-size:14px;margin-top:4px;"><input type="checkbox" id="terms-${b.id}" ${hasCustomDesign(b) ? 'checked' : ''} />
      Custom design: the customer must agree to my design terms before approving</label>
    <div class="alert error" id="batch-err-${b.id}"></div>
    <div class="alert success" id="batch-ok-${b.id}"></div>
    <div class="field-help" style="margin-top:6px;">Emails ${firstNameOf(b)} the quote with a link to approve it.</div>
    <button class="btn-primary step-go" id="approve-btn-${b.id}" onclick="approveBatch('${b.id}')">Send quote</button>`;
}

// Everything else about the order, folded.
function renderOrderFolds(b, st) {
  const phase = b.phase || 'estimate', rules = rulesFor(b);
  const createdLabel = new Date(b.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const others = customerOrders(b).filter(x => x.id !== b.id);
  const own = clientNotes()[ownerClientKey(b)] || {};
  const k = esc(ownerClientKey(b)).replace(/'/g, '&#39;');
  const total = b.items.every(itemPriced) ? orderSum(b) : null;
  return `<div class="desk-folds">
    ${renderSendEmailFold(b)}
    ${renderFulfilment(b)}
    <details class="desk-fold" ${b.gift ? 'open' : ''}><summary>Their request (${b.items.length} item${b.items.length === 1 ? '' : 's'}, sent ${esc(createdLabel)})${b.gift ? ' · GIFT' : ''}</summary>
      ${b.shipAddress ? `<div class="alert" id="ship-address-owner" style="display:block;white-space:pre-line;"><strong>Ship to:</strong> ${esc(b.shipAddress)}</div>` : ''}
      ${b.checkoutPay && b.checkoutPay.amount ? `<div class="alert" id="checkout-owner-note" style="display:block;"><strong>Offered Venmo at checkout: $${Number(b.checkoutPay.amount).toFixed(2)}.</strong> Look for it in Venmo. If your quote comes out different, refund the difference or ask for more.</div>` : ''}
      ${b.delivery === 'pickup' ? `<div class="alert" style="display:block;"><strong>Pickup: no shipping deposit.</strong> Arrange where and when with the customer.</div>` : ''}
      ${b.gift ? `<div class="alert" style="display:block;"><strong>${esc(giftLine(b))}</strong><div class="field-help">Put their message in the box.</div></div>` : ''}
      <div class="owner-item-summary-list">
        ${b.items.map((it, i) => `<div class="owner-item-summary">
          <div class="owner-order-summary-label">Item ${i + 1}</div>
          <div class="owner-order-summary-value"><strong>${esc(it.name || 'Unnamed')}</strong>${it.qty > 1 ? ` x ${it.qty}` : ''}</div>
          <div class="owner-order-summary-value">Filament: ${esc(filamentLabel(it))}</div>
          ${colorPartsText(it) ? `<div class="owner-order-summary-value">Which parts: ${esc(colorPartsText(it))}</div>` : ''}
          ${it.preorder ? '<div class="owner-order-summary-value"><strong>Pre-order</strong> (made first come, first served)</div>' : ''}
          ${it.versionName ? `<div class="owner-order-summary-value"><strong>Version: ${esc(it.versionName)}</strong>${it.needsPack ? ' (needs the joining pack)' : ''}</div>` : ''}
          ${it.logo ? '<div class="owner-order-summary-value"><strong>Add their company logo</strong> (ask for the logo file)</div>' : ''}
          <div class="owner-order-summary-value">Link: ${isWebUrl(it.link) ? `<a href="${esc(it.link)}" target="_blank" rel="noopener noreferrer">Open model</a>` : esc(it.link || 'Not provided')}</div>
          <div class="owner-order-summary-value">Notes: ${esc(it.notes || 'None')}</div>
        </div>`).join('')}
      </div>
    </details>
    ${beforeQuote(phase) ? '' : `<details class="desk-fold"><summary>Price${total !== null ? `: $${total.toFixed(2)}` : ''}</summary>
      <ul class="desk-lines">${b.items.map(it => { const t = calcTotal(it.minutes, it.grams, it, it.qty, rules); return `<li><span>${esc(it.name || 'Unnamed')}${it.qty > 1 ? ` × ${it.qty}` : ''}</span><span>${t ? `$${t.toFixed(2)}` : '—'}</span></li>`; }).join('')}
        ${specialOrderCost(b) ? `<li><span>Special order roll</span><span>$${specialOrderCost(b).toFixed(2)}</span></li>` : ''}</ul>
      ${renderOwnerCharges(b)}
      <div class="field-help">To change the prices, use More › Change the quote.</div>
    </details>`}
    <details class="desk-fold" ${st.key === 'print' || (b.finishedPhotos || []).length || ownerNotes()[b.id] ? 'open' : ''}><summary>Notes and photos</summary>${renderOwnerExtras(b)}</details>
    <details class="desk-fold client-notes" ${state.notesOpen[ownerClientKey(b)] || own.notes || own.issues ? 'open' : ''} ontoggle="state.notesOpen['${k}'] = this.open">
      <summary>About ${esc(b.clientName || 'this customer')}${own.notes || own.issues ? ' · has notes' : ''}${others.length ? ` · ${others.length} other order${others.length === 1 ? '' : 's'}` : ''}</summary>
      <div class="field-help">Only you see these. <span id="client-note-status" role="status"></span></div>
      <div class="field"><label for="client-notes">Notes</label><textarea id="client-notes" style="width:100%;min-height:80px;" spellcheck="true" data-email="${esc(ownerClientKey(b))}" oninput="queueClientNote(this.dataset.email, 'notes', this.value)">${esc(own.notes || '')}</textarea></div>
      <div class="field"><label for="client-issues">Payment Issues</label><textarea id="client-issues" style="width:100%;min-height:60px;" spellcheck="true" data-email="${esc(ownerClientKey(b))}" oninput="queueClientNote(this.dataset.email, 'issues', this.value)">${esc(own.issues || '')}</textarea></div>
      ${others.length ? `<div class="owner-order-summary-label">Their other orders</div><div class="desk-others">${others.map(x => `<button type="button" class="btn-sm" onclick="openDeskOrder('${esc(x.id)}')">${esc(orderTitle(x))} · ${esc(phaseLabel(x.phase || 'estimate'))}</button>`).join('')}</div>` : ''}
    </details>
  </div>`;
}

function renderOwnerItem(batchId, it, i) {
  const rules = rulesFor(state.batches.find(b => b.id === batchId) || {});
  const priced = { ...it, setPrice: ownerSetPrice(it), designFee: ownerDesignFee(it) };   // the design's set price and flat fee, from the gallery
  const pp  = itemPriced(priced) ? calcPerPrint(it.minutes, it.grams, priced, rules) : null;
  const tot = pp !== null ? pp * it.qty : null;
  const known = getKnownEstimate(it);
  const canUseKnown = known && (!it.minutes || !it.grams);
  return `<div class="sub-item" style="padding:1rem 0;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:10px;">
      <div style="display:flow-root;min-width:0;">${renderModelThumb(it)}
        <div class="sub-item-name">${esc(it.name)||'Unnamed'} ${it.qty>1?`<span style="color:var(--muted);font-weight:400;">× ${it.qty}</span>`:''}</div>
        <div class="sub-item-meta">
          <span class="status ${it.filType}">${esc(filamentLabel(it))}</span>
          <span style="font-size:12px;color:var(--muted);">${typeof it.ownerPrice === 'number' ? `Your price $${it.ownerPrice.toFixed(2)} each (set with Edit request); time and grams optional` : priced.setPrice ? `Set price $${priced.setPrice.toFixed(2)} each (from ${esc(galleryName())}); time and grams optional` : `$${itemRate(it, rules).toFixed(3)}/g`}</span>
          ${isWebUrl(it.link)?`<a class="job-link" href="${esc(it.link)}" target="_blank">Model Link ↗</a>`: it.link ? `<span style="color:var(--muted);">${esc(it.link)}</span>` : ''}
        </div>
        ${it.notes?`<div style="font-size:12px;color:var(--muted);font-style:italic;margin-top:4px;">"${esc(it.notes)}"</div>`:''}
        ${fixedPrice(priced) === null && Number(it.grams) > 0 ? renderColorLines(it, it.grams, rules) : ''}
        ${it.estimateSource ? `<div style="font-size:12px;color:var(--muted);margin-top:4px;">Time and grams auto-filled from ${esc(it.estimateSource)}</div>` : ''}
        ${renderPhotoLinks(it.imageLinks)}
        ${canUseKnown ? `
          <div class="price-preview-box" style="margin-top:10px;margin-bottom:0;">
            <div class="card-title" style="margin-bottom:6px;">Saved Model Match</div>
            <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">Found saved estimate data for this model name: ${fmtMinutesWithHours(known.minutes)}, ${known.grams}g.</div>
            <button class="btn-sm" type="button" onclick="applyKnownEstimateToOwnerItem('${batchId}', ${i})">Use Saved Model</button>
          </div>
        ` : ``}
      </div>
      ${tot!==null?`<div style="text-align:right;flex-shrink:0;">
        <div class="sub-item-price">$${tot.toFixed(2)}</div>
        ${it.qty>1?`<div style="font-size:11px;color:var(--muted);">$${pp.toFixed(2)} ea</div>`:''}
      </div>`:''}
    </div>
    <div class="row4">
      <div class="field" style="margin-bottom:0;">
        <label>Hours</label>
        <input type="number" id="hours-${batchId}-${i}" value="${hoursFromMinutes(it.minutes)}"
          placeholder="2" min="0" step="1" oninput="updateOwnerItemPrintTime('${batchId}',${i})" />
      </div>
      <div class="field" style="margin-bottom:0;">
        <label>Minutes</label>
        <input type="number" id="minutes-${batchId}-${i}" value="${minuteRemainder(it.minutes)}"
          placeholder="30" min="0" max="59" step="1" oninput="updateOwnerItemPrintTime('${batchId}',${i})" />
      </div>
      <div class="field" style="margin-bottom:0;">
        <label>Print Time (min.)</label>
        <input class="print-time-output" type="number" id="mins-${batchId}-${i}" value="${it.minutes||''}"
          placeholder="Auto" readonly />
      </div>
      <div class="field" style="margin-bottom:0;">
        <label>${(it.extraColors || []).length ? `Filament (grams): ${esc(itemParts(it)[0].name || 'main color')}` : 'Filament (grams)'}</label>
        <input type="number" id="ograms-${batchId}-${i}" value="${it.grams||''}"
          placeholder="From Bambu Studio" min="0" step="0.1" oninput="previewOwnerItem('${batchId}',${i})" />
      </div>
    </div>
    ${(it.extraColors || []).length ? `<div class="row2" style="margin-top:12px;">
      ${(it.extraColors || []).map((p, j) => `<div class="field" style="margin-bottom:0;">
        <label>Filament (grams): ${esc(p.name)}</label>
        <input type="number" id="ograms-${batchId}-${i}-x${j}" value="${p.grams || ''}" placeholder="Blank = split evenly" min="0" step="0.1" oninput="previewOwnerItem('${batchId}',${i})" />
      </div>`).join('')}
    </div>` : ''}
    ${(it.extraColors || []).length ? `<div class="field-help">Enter each color's grams, or leave the extra colors blank and put the total in the first box to split it evenly.</div>` : ''}
    <div id="opreview-${batchId}-${i}" style="display:none;" class="price-preview-box">
      <div class="price-big" id="opval-${batchId}-${i}"></div>
      <div class="price-breakdown" id="opsub-${batchId}-${i}"></div>
    </div>
  </div>`;
}

// ── INTERACTIONS ──────────────────────────────────────────────────────────

function setTab(tab) {
  if (tab !== 'jobs') state.sentNote = null;
  state.clientTab = tab;
  if (tab === 'gallery' || state.galleryOpen) { state.galleryOpen = ''; setDesignUrl(''); }
  render();
  if (tab === 'gallery') loadGallery().then(render);
}
function goHome() {
  state.clientTab = 'gallery';
  if (state.galleryOpen) { state.galleryOpen = ''; setDesignUrl(''); }
  if (state.view === 'owner') { showClientView(); return; }
  render();
}
async function switchToOwner() {
  state.view = 'owner';
  if (state.ownerUnlocked) await loadBatches();
  render();
}
// The owner view loads every order; reload just the looked-up customer's orders for the client view.
async function showClientView() {
  state.view = 'client';
  state.batches = [];
  if (state.tokens.length) await loadBatches(true);
  render();
}
// Saved Models is part of Calculator, Sales Data part of Money (older links and buttons still work).
const MERGED_TABS = { library: 'calculator', analytics: 'money', emails: 'settings', filament: 'settings', clients: 'dashboard', orders: 'dashboard' };
function fixNumbers(id) { state.numbersOnly = id; state.numbersQuery = ''; setOwnerTab('numbers'); }
function setOwnerTab(tab) {
  state.subMore = false;
  if (tab === 'emails' || tab === 'filament') state.settingsTab = tab === 'emails' ? 'emails' : 'colors';
  tab = MERGED_TABS[tab] || tab;
  if (tab === 'newdesign' && state.ownerTab !== 'newdesign') startDesignWizard();
  else if (tab !== 'newdesign' && state.wiz) { state.wiz = null; state.galleryForm = null; }
  state.ownerTab = tab;
  if ((tab === 'analytics' || tab === 'money' || tab === 'numbers') && !state.ownerHistoryAll) { loadAllOrders(); return; }
  render();
  if (tab === 'gallery') loadGallery().then(() => { render(); backfillThumbnails(); });
  if (tab === 'inbox') { state.inboxLoaded = false; state.inboxLoading = false; }
  if (tab === 'newlook') Promise.all([loadSettings(), loadGallery()]).then(render);
  if (tab === 'settings') { state.settingsDraft = null; state.emailsDraft = null; Promise.all([loadSettings(), loadGallery(), loadCustomerReviews()]).then(render); }
}
function updateAnalyticsQuery(value) { state.analyticsQuery = value; render(); }
function updateOwnerCalculatorField(field, value) {
  if (!state.ownerCalculator) state.ownerCalculator = blankOwnerCalculator();
  state.ownerCalculator[field] = value;
  const printMinutes = totalPrintMinutes(state.ownerCalculator.hours, state.ownerCalculator.minutes);
  const printTimeInput = document.getElementById('owner-calc-print-time');
  if (printTimeInput) printTimeInput.value = printMinutes || '';
  const livePreview = document.getElementById('owner-calc-live-preview');
  if (livePreview) livePreview.innerHTML = renderOwnerCalculatorLivePreview(state.ownerCalculator);
  const err = document.getElementById('owner-calc-err');
  const ok = document.getElementById('owner-calc-ok');
  if (err) err.style.display = 'none';
  if (ok) ok.style.display = 'none';
  const saveButton = document.getElementById('owner-calc-save');
  if (saveButton) {
    const hasModel = !!modelKeyFromItem({ link: state.ownerCalculator.link, name: state.ownerCalculator.name });
    const hasTime = !!printMinutes;
    const hasGrams = Number(state.ownerCalculator.grams) > 0;
    saveButton.disabled = !(hasModel && hasTime && hasGrams);
  }
}

function clearEstimateSource(i) {
  if (!state.draftItems[i] || !state.draftItems[i].estimateSource) return;
  state.draftItems[i].estimateSource = '';
  rerenderModelPreview(i);
}

// A saved estimate is only a guess: once the customer types their own time or weight, theirs is used
// (the owner checks every request and sets the real numbers when quoting).
function takeOverSavedEstimate(i) {
  const item = state.draftItems[i];
  if (!item || !item.knownFromLibrary) return;
  item.printHours = hoursFromMinutes(item.knownMinutes);
  item.printMinutes = minuteRemainder(item.knownMinutes);
  item.knownFromLibrary = false;
  item.knownMinutes = null;
  const box = document.getElementById(`saved-estimate-${i}`);
  if (box) box.remove();
}

function updateDraftPrintTime(i, field, value) {
  if (!state.draftItems[i]) return;
  clearEstimateSource(i);
  takeOverSavedEstimate(i);
  state.draftItems[i][field === 'hours' ? 'printHours' : 'printMinutes'] = value;
  const printTimeInput = document.getElementById(`print-time-${i}`);
  const total = totalPrintMinutes(state.draftItems[i].printHours, state.draftItems[i].printMinutes);
  if (printTimeInput) printTimeInput.value = total || '';
  updateCustomerPricePreview(i);
}

function updateCustomerPricePreview(i) {
  const preview = document.getElementById(`customer-price-preview-${i}`);
  const item = state.draftItems[i];
  if (preview && item) preview.innerHTML = renderCustomerPricePreview(item);
}

function updateOwnerItemPrintTime(batchId, i) {
  const hours = (document.getElementById(`hours-${batchId}-${i}`) || { value: '' }).value;
  const minutes = (document.getElementById(`minutes-${batchId}-${i}`) || { value: '' }).value;
  const total = totalPrintMinutes(hours, minutes);
  const minutesInput = document.getElementById(`mins-${batchId}-${i}`);
  if (minutesInput) minutesInput.value = total || '';
  previewOwnerItem(batchId, i);
}

async function refreshMyRequests() {
  await loadBatches(true);
  render();
}

// Asks the database to email this address its order links. It answers the same for every address.
async function sendMyLinks() {
  const email = String((document.getElementById('history-email') || { value: state.linksEmail }).value || '').trim().toLowerCase();
  if (!email || !email.includes('@') || !email.includes('.')) {
    showAlert('history-err', 'Please enter the email you used for your request.', 'error');
    return;
  }
  state.linksEmail = email;
  const btn = document.getElementById('links-send');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  try {
    await supaFetch('/rpc/request_order_links', { method: 'POST', body: JSON.stringify({ p_email: email }) });
    state.linksNote = 'sent';
    render();
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Email me my links'; }
    showAlert('history-err', "Couldn't send that right now. Please try again in a moment.", 'error');
  }
}

// ── SITE SETTINGS ─────────────────────────────────────────────────────────
// One row in site_settings (supabase/site-settings.sql): anyone can read it, only the owner edits it
// from the Site Settings tab. Everything has a default so the site works before it's filled in.
const DEFAULT_ABOUT = "I do 3D design and printing on the side. I'm happy to take on custom design projects and bring ideas to life: send me a model link or describe your idea, and I'll get back to you with a quote.";
function blankSettings() {
  return { about: { text: DEFAULT_ABOUT, photo: '', replyTime: '' }, links: { messenger: '', etsy: '', email: '' }, policies: {}, colors: [], reviews: [], emails: {}, vacation: { on: false, until: '', message: '' }, rules: {}, materialNote: '', howItWorks: [], designTerms: '', siteText: {}, faq: [], features: {} };
}

// Only the parts the owner changed are kept, so improvements to the default text still reach them.
function cleanEmails(raw) {
  const out = {};
  const src = raw && typeof raw === 'object' ? raw : {};
  Object.keys(EMAIL_TEMPLATES).forEach(key => {
    const own = src[key] && typeof src[key] === 'object' ? src[key] : {};
    const def = EMAIL_TEMPLATES[key];
    const subject = cleanText(own.subject, 200).replace(/\s*\n\s*/g, ' ');
    const body = cleanText(own.body, 5000).replace(/\r\n?/g, '\n');
    const entry = {};
    if (def.subject && subject.trim() && subject !== def.subject) entry.subject = subject;
    if (body.trim() && body !== def.body) entry.body = body;
    if (Object.keys(entry).length) out[key] = entry;
  });
  return out;
}

function safeLink(url, hosts) {
  const u = String(url || '').trim();
  return /^https:\/\//i.test(u) && (!hosts || hosts.some(h => new RegExp(`^https://([a-z0-9-]+\\.)*${h.replace('.', '\\.')}(/|$)`, 'i').test(u))) ? u.slice(0, 300) : '';
}

function cleanSettings(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const def = blankSettings();
  const about = d.about && typeof d.about === 'object' ? d.about : {};
  const links = d.links && typeof d.links === 'object' ? d.links : {};
  return {
    about: { text: cleanText(about.text, 1500) || def.about.text, photo: safeImageUrl(about.photo), replyTime: cleanText(about.replyTime, 80) },
    links: { messenger: safeLink(links.messenger, ['m.me', 'messenger.com', 'facebook.com']), etsy: safeLink(links.etsy, ['etsy.com']), email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(links.email || '').trim()) ? String(links.email).trim().slice(0, 120) : '' },
    policies: cleanPolicies(d.policies),
    colors: (Array.isArray(d.colors) ? d.colors : []).slice(0, 30).map(c => ({
      id: /^[a-z0-9-]{1,40}$/.test(String(c && c.id)) ? c.id : '',
      name: cleanText(c && c.name, 40).trim(),
      // Colors saved without a real hex (the gray placeholder) get one guessed from their name.
      hex: /^#[0-9a-f]{6}$/i.test(String(c && c.hex)) && String(c.hex).toLowerCase() !== '#888888' ? c.hex : (guessColorHex(c && c.name) || '#888888'),
      special: !!(c && c.special),
      outOfStock: !!(c && c.outOfStock),
      hidden: !!(c && c.hidden),   // only offered on the designs that list it
      rate: c && c.rate !== '' && c.rate !== null && c.rate !== undefined && Number(c.rate) >= 0 && Number(c.rate) <= 100000 ? Number(c.rate) : null,
      link: safeLink(c && c.link),
      description: cleanText(c && c.description, 300).trim(),
      photo: safeImageUrl(c && c.photo)   // a real-life photo of the filament
    })).filter(c => c.id && c.name).sort(byName),
    reviews: (Array.isArray(d.reviews) ? d.reviews : []).slice(0, 40).map(r => ({
      id: /^[a-z0-9-]{1,40}$/.test(String(r && r.id)) ? r.id : '',
      name: cleanText(r && r.name, 60).trim(),
      text: cleanText(r && r.text, 600).trim(),
      designId: /^[A-Za-z0-9_-]{1,64}$/.test(String(r && r.designId)) ? r.designId : '',
      photos: (Array.isArray(r && r.photos) ? r.photos : []).map(safeImageUrl).filter(Boolean).slice(0, 4),
      rating: Number(r && r.rating) >= 1 && Number(r.rating) <= 5 ? Math.round(Number(r.rating) * 2) / 2 : null,   // stars, in half steps
      source: ['etsy', 'google', 'facebook', 'yelp', 'other'].includes(r && r.source) ? r.source : '',   // where it came from ('' = SoloPrint); 'etsy' is also set by the reviews.json import
      sourceName: cleanText(r && r.sourceName, 30).trim(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(r && r.date)) ? r.date : ''
    })).filter(r => r.id && r.text),
    customerPhotos: (Array.isArray(d.customerPhotos) ? d.customerPhotos : []).slice(0, 60).map(p => ({
      id: /^[a-z0-9-]{1,40}$/.test(String(p && p.id)) ? p.id : '',
      name: cleanText(p && p.name, 60).trim(),
      designId: /^[A-Za-z0-9_-]{1,64}$/.test(String(p && p.designId)) ? p.designId : '',
      photos: (Array.isArray(p && p.photos) ? p.photos : []).map(safeImageUrl).filter(Boolean).slice(0, 2),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(p && p.date)) ? p.date : ''
    })).filter(p => p.id && p.photos.length),
    soonShowAt: Math.max(0, Math.min(1000, parseInt(d.soonShowAt, 10) >= 0 ? parseInt(d.soonShowAt, 10) : 5)),   // show "N people want this" once at least this many do (0 = never)
    sales: (Array.isArray(d.sales) ? d.sales : []).slice(0, 20).map(x => ({
      id: /^[a-z0-9-]{1,40}$/.test(String(x && x.id)) ? x.id : '',
      name: cleanText(x && x.name, 60).trim(),
      kind: x && x.kind === 'amount' ? 'amount' : 'percent',
      value: Math.max(0, Math.min(x && x.kind === 'amount' ? 1000 : 90, Number(x && x.value) || 0)),
      designs: (Array.isArray(x && x.designs) ? x.designs : []).map(v => String(v).slice(0, 80)).slice(0, 200),   // none = every design
      versions: x && x.versions && typeof x.versions === 'object' ? Object.fromEntries(Object.entries(x.versions).filter(([d, l]) => /^[A-Za-z0-9_-]{1,80}$/.test(d) && Array.isArray(l) && l.length).slice(0, 200).map(([d, l]) => [d, l.map(v => String(v).slice(0, 40)).slice(0, 8)])) : {},   // { designId: [version ids] }: only those versions (missing = every version)
      starts: /^\d{4}-\d{2}-\d{2}$/.test(String(x && x.starts)) ? x.starts : '',
      ends: /^\d{4}-\d{2}-\d{2}$/.test(String(x && x.ends)) ? x.ends : '',
      live: !(x && x.live === false)
    })).filter(x => x.id && x.name && x.value > 0),
    soonIdeas: (Array.isArray(d.soonIdeas) ? d.soonIdeas : []).slice(0, 12).map(x => ({
      id: /^[a-z0-9-]{1,40}$/.test(String(x && x.id)) ? x.id : '',
      title: cleanText(x && x.title, 80).trim(),
      text: cleanText(x && x.text, 300).trim(),
      photo: safeImageUrl(x && x.photo),
      wanted: Math.max(0, Math.min(100000, parseInt(x && x.wanted, 10) || 0)),   // how many said "I'd buy this" (kept in step by the owner's page)
      live: !(x && x.live === false)
    })).filter(x => x.id && x.title),
    emails: cleanEmails(d.emails),
    rules: cleanRules(d.rules),
    materialNote: cleanText(d.materialNote, 200).trim(),
    designTerms: cleanText(d.designTerms, 4000).trim(),
    galleryNote: cleanText(d.galleryNote, 200).trim(),
    preorderLine: cleanPreorderLine(d.preorderLine),
    topWork: (Array.isArray(d.topWork) ? d.topWork : []).filter(id => /^[A-Za-z0-9_-]{1,64}$/.test(String(id))).slice(0, 5),
    preorderTiming: cleanPreorderTiming(d.preorderTiming),
    siteText: cleanSiteText(d.siteText),
    faq: cleanFaq(d.faq),
    features: cleanFeatures(d.features),
    howItWorks: (Array.isArray(d.howItWorks) ? d.howItWorks : []).slice(0, 6)
      .map(s => ({ title: cleanText(s && s.title, 80).trim(), text: cleanText(s && s.text, 300).trim() })).filter(s => s.title),
    vacation: {
      on: !!(d.vacation && d.vacation.on),
      until: cleanText(d.vacation && d.vacation.until, 60).trim(),
      message: cleanText(d.vacation && d.vacation.message, 300).trim()
    }
  };
}

state.settings = blankSettings();
async function loadSettings() {
  try {
    const rows = await supaFetch('/site_settings?id=eq.1&select=data');
    if (rows && rows[0]) state.settings = cleanSettings(rows[0].data);
    state.liveSettings = state.settings;
    if (previewActive()) state.settings = cleanSettings(previewData().settings);
    state.settingsError = false;
    state.settingsLoaded = true;   // saving settings before this would overwrite them with defaults
  } catch (e) {
    console.error('Settings load error:', e); // table not set up yet: defaults stay
    state.settingsError = true;
  }
}

// Saves only what changed since `base` (what this page last loaded), on top of the latest saved settings,
// so a page left open on another device (or a background save) can't put back an older FAQ, colors, etc.
// Per design: when each open pre-order's deposit came in (times only, no names), so customers see their place in line.
function cleanPreorderTiming(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const date = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? v : '');
  return { launch: date(raw.launch), days: Math.max(1, Math.min(120, Number(raw.days) || 5)), extraDays: Math.max(0, Math.min(60, Number(raw.extraDays) || 0)),
    breaks: (Array.isArray(raw.breaks) ? raw.breaks : []).slice(0, 8).map((b, n) => ({ id: /^[A-Za-z0-9_-]{1,40}$/.test(String(b && b.id)) ? b.id : `b${n + 1}`, name: cleanText(b && b.name, 40).trim(), from: date(b && b.from), to: date(b && b.to) })) };
}
function draftPreorderUnits() {
  return Math.max(1, state.draftItems.filter(it => it.preorder).reduce((s, it) => s + Math.max(1, Number(it.qty) || 1) * Math.max(1, Number(it.versionCount) || 1), 0));
}
function cleanPreorderLine(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).slice(0, 50).forEach(id => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || !Array.isArray(raw[id])) return;
    const list = raw[id].map(cleanIso).filter(Boolean).sort().slice(0, 300);
    if (list.length) out[id] = list;
  });
  return out;
}
async function saveSettings(next, base = state.settings) {
  const mine = cleanSettings(next), was = cleanSettings(base);
  let latest = was;
  if (previewActive()) {
    // Preview mode: the change is kept in the preview, never on the live site.
    const pv = previewData(), keep = cleanSettings(pv.settings), merged = { ...keep };
    Object.keys(mine).forEach(k => { if (JSON.stringify(mine[k]) !== JSON.stringify(was[k])) merged[k] = mine[k]; });
    pv.settings = cleanSettings(merged);
    await savePreview();
    state.settings = cleanSettings(pv.settings);
    return;
  }
  const rows = await supaFetch('/site_settings?id=eq.1&select=data');
  if (rows && rows[0]) latest = cleanSettings(rows[0].data);
  const merged = { ...latest };
  Object.keys(mine).forEach(k => { if (JSON.stringify(mine[k]) !== JSON.stringify(was[k])) merged[k] = mine[k]; });
  const clean = cleanSettings(merged);
  await supaFetch('/site_settings', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ id: 1, data: clean })
  });
  state.settings = clean;
}

// Filament color names that aren't CSS colors, or whose CSS color looks wrong for filament.
const FILAMENT_COLOR_NAMES = {
  'rose gold': '#b76e79', 'gold': '#d4af37', 'silver': '#c0c0c0', 'bronze': '#cd7f32', 'copper': '#b87333',
  'army green': '#4b5320', 'olive green': '#708238', 'forest green': '#228b22', 'grass green': '#5aa02c',
  'lime green': '#32cd32', 'mint green': '#98ff98', 'mint': '#98ff98', 'sage': '#9caf88', 'jade': '#00a86b',
  'neon green': '#39ff14', 'neon yellow': '#e9ff32', 'neon orange': '#ff6f1a', 'neon pink': '#ff3fa4',
  'glow': '#c8f5a0', 'glow in the dark': '#c8f5a0', 'wood': '#a0763f', 'marble': '#e2dfd8', 'stone': '#8d8a83',
  'clear': '#e8f4f8', 'transparent': '#e8f4f8', 'natural': '#efe8d8', 'ivory': '#fffff0', 'cream': '#fffdd0',
  'bone white': '#f9f6ee', 'charcoal': '#36454f', 'space gray': '#5b5f66', 'space grey': '#5b5f66',
  'dark gray': '#4a4a4a', 'dark grey': '#4a4a4a', 'light gray': '#c8c8c8', 'light grey': '#c8c8c8',
  'gray': '#8c8c8c', 'grey': '#8c8c8c', 'burgundy': '#800020', 'maroon': '#800000', 'wine': '#722f37',
  'navy blue': '#1f2a5c', 'navy': '#1f2a5c', 'sky blue': '#87ceeb', 'baby blue': '#89cff0', 'cobalt': '#0047ab',
  'teal': '#008080', 'cyan': '#00bcd4', 'aqua': '#00c8c8', 'turquoise': '#30d5c8', 'lavender': '#b57edc',
  'lilac': '#c8a2c8', 'purple': '#7b2fbe', 'violet': '#8f00ff', 'magenta': '#d0209f', 'hot pink': '#ff69b4',
  'pink': '#f7a8c4', 'peach': '#ffcba4', 'coral': '#ff7f50', 'orange': '#ff7a00', 'yellow': '#ffd400',
  'red': '#d12a2a', 'green': '#2e9e44', 'blue': '#1f5fd1', 'brown': '#6f4e37', 'tan': '#d2b48c', 'beige': '#e8dcc0',
  'black': '#1e1e24', 'white': '#f4f4f4', 'rainbow': '#ff7a00'
};
const COLOR_FILLER_WORDS = /\b(silk|matte|matt|glossy|satin|metallic|shiny|sparkle|galaxy|pla\+?|petg|abs|tpu|asa|basic|pro|tough|high speed|translucent|filament|color|colour)\b/g;

// Best guess at a hex color for a filament name like "Silk Rose Gold" or "Matte Dark Blue".
function guessColorHex(name) {
  const plain = String(name || '').toLowerCase().replace(/[-_]/g, ' ').replace(/[^a-z +]/g, ' ');
  const words = plain.replace(COLOR_FILLER_WORDS, ' ').replace(/\s+/g, ' ').trim();
  for (const text of [words, plain.replace(/\s+/g, ' ').trim()]) {
    if (!text) continue;
    if (FILAMENT_COLOR_NAMES[text]) return FILAMENT_COLOR_NAMES[text];
    const css = cssColorHex(text);
    if (css) return css;
  }
  // Longest known name inside the text wins, so "dark forest green" finds "forest green".
  const known = Object.keys(FILAMENT_COLOR_NAMES).sort((a, b) => b.length - a.length)
    .find(k => new RegExp(`\\b${k}\\b`).test(words || plain));
  if (known) return FILAMENT_COLOR_NAMES[known];
  const single = (words || plain).split(' ').reverse().map(cssColorHex).find(Boolean);
  return single || '';
}

// Resolves a CSS color name ("darkorange", "dark orange") to hex using the browser.
function cssColorHex(text) {
  const name = String(text).replace(/\s+/g, '');
  if (!/^[a-z]{3,30}$/.test(name)) return '';
  const ctx = (cssColorHex.ctx ||= document.createElement('canvas').getContext('2d'));
  if (!ctx) return '';
  ctx.fillStyle = '#000000';
  ctx.fillStyle = name;
  const first = ctx.fillStyle;
  ctx.fillStyle = '#ffffff';
  ctx.fillStyle = name;
  return first === ctx.fillStyle && /^#[0-9a-f]{6}$/.test(first) ? first : '';
}

// Keeps the owner's color list in A–Z order once a name is finished (blank new rows stay at the end).
function sortSettingsColors() {
  const colors = state.settingsDraft && state.settingsDraft.colors;
  if (!colors) return;
  const named = colors.filter(c => String(c.name || '').trim()).sort(byName);
  const order = [...named, ...colors.filter(c => !String(c.name || '').trim())];
  if (order.every((c, n) => c === colors[n])) return;
  state.settingsDraft.colors = order;
  render();
}

function onColorNameInput(n, value) {
  const c = state.settingsDraft.colors[n];
  if (!c) return;
  c.name = value;
  if (c.hexManual) return;
  const hex = guessColorHex(value);
  if (!hex) return;
  c.hex = hex;
  const picker = document.getElementById(`color-hex-${n}`);
  if (picker) picker.value = hex;
}

function settingsId() {
  return Math.random().toString(36).slice(2, 10);
}

// ── EMAILS ────────────────────────────────────────────────────────────────
// Owner tab to read and edit every automated email. Text is saved in site settings (`emails`), and the
// Google script (email/Code.gs) reads it when it sends. Defaults live in email-templates.js.
const EMAIL_SAMPLE = {
  name: 'Jane', customerName: 'Jane', customerEmail: 'jane@example.com', title: 'Benchy, Phone stand',
  submitted: 'Oct 21, 2026, 2:15 PM',
  designTitle: 'Dragon Organizer', choices: ' (Candy Cane, Joined Pair)', designLink: 'https://soloprint.vercel.app/?design=dragon-organizer&c=x%3Ared',
  items: '1) Benchy x 2\n   Color: Red\n\n2) Phone stand\n   Color: Black\n   Notes: Make it sturdy',
  itemsWithPrices: '1) Benchy x 2\n   Color: Red\n   Price: $9.28 ($4.64 each)\n\n2) Phone stand\n   Color: Black\n   Price: $6.40\n   Notes: Make it sturdy',
  estimate: '15.68', total: '15.68', specialRoll: '', amountDue: '15.68',
  checkoutNote: 'Want to get ahead? You can pay the automated total of $15.68 by Venmo now. If the final price is different, I refund the difference or ask for the rest, and you get a full refund until I start printing:',
  checkoutLink: 'https://venmo.com/soloprint?txn=pay&amount=15.68', checkoutOwnerNote: 'At checkout they were offered a Venmo payment of $15.68 for the automated price. Look for it in Venmo and match it to this request.',
  paidEarlyNote: 'If you already paid $15.68 at checkout, you do not need to pay again: I match it in Venmo and refund or ask for the difference.',
  venmoLink: 'https://venmo.com/your-venmo?txn=pay&amount=15.68',
  deposit: '7.84', remainder: '22.84', shippingFee: '15.00', shippingDeposit: '15.00', depositDue: '11.76', depositPercent: '75', depositLink: 'https://venmo.com/your-venmo?txn=pay&amount=11.76', postage: '9.50', refund: '4.50', refundNote: "I'll send your $4.50 shipping deposit refund by Venmo.", invoiceSummary: 'Benchy x 2: $9.28\nTotal: $15.68\nShipping deposit paid: $15.00\nTotal paid: $30.68', remainderLink: 'https://venmo.com/your-venmo?txn=pay&amount=22.84',
  orderLink: 'https://soloprint.vercel.app/?o=Kq7mT3xNp9Rv', ownerLink: 'https://soloprint.vercel.app/?admin=1729', amountPaid: '7.84',
  approvalNote: 'I sent them the deposit request automatically, so there is nothing to confirm.',
  delivery: 'Delivery date: Oct 24\nTracking / pickup: Porch pickup',
  photo: `${SUPA_URL}/storage/v1/object/public/gallery/orders/1729-photo.jpg`,
  reviewLink: 'https://soloprint.vercel.app/?o=Kq7mT3xNp9Rv&review=1',
  rollColor: 'Red TPU', rollGrams: '500', rollExpires: 'Dec 21', siteLink: 'https://soloprint.vercel.app',
  weekSales: '64.50', waitingQuote: '2', waitingApproval: '1', unpaid: '1', printing: '1', newReviews: '1', lowStock: 'Black (150 g)'
};

function emailPreview(key) {
  const vars = { ...EMAIL_SAMPLE, vacationNote: vacationText(state.settings.vacation), materialNote: materialNote() + ' ' + colorDelayNote(),
    venmoLink: `https://venmo.com/${currentRules().venmo}?txn=pay&amount=15.68` };
  vars.footer = renderEmailText(emailTemplate('footer', state.emailsDraft).body, vars);
  const t = emailTemplate(key, state.emailsDraft);
  return { subject: renderEmailText(t.subject, vars).replace(/\s*\n\s*/g, ' '), body: renderEmailText(t.body, vars) };
}

function renderEmailPreview(key) {
  const p = emailPreview(key);
  return `${EMAIL_TEMPLATES[key].subject ? `<div class="email-preview-subject">${esc(p.subject)}</div>` : ''}<pre class="email-preview-body">${esc(p.body)}</pre>`;
}

function renderOwnerEmailsPage() {
  if (!state.emailsDraft) state.emailsDraft = JSON.parse(JSON.stringify(state.settings.emails || {}));
  const changed = Object.keys(cleanEmails(state.emailsDraft)).length;
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></div>
        <div><h2 class="section-title">Emails</h2><div class="section-sub">Every automated email, and when it's sent. Edit any of them; the preview uses a sample order.</div></div>
      </div>
    </div>
    ${state.settingsError ? `<div class="alert error" style="display:block;">Couldn't load your saved emails. If you haven't yet, run supabase/site-settings.sql in the Supabase SQL Editor.</div>` : ''}
    <details class="card fold-card" id="email-fillins" ${state.emailOpen && state.emailOpen.fillins ? 'open' : ''} ontoggle="(state.emailOpen = state.emailOpen || {}).fillins = this.open">
      <summary class="fold-summary"><h3 class="card-title">Fill-ins you can type in an email</h3></summary>
      <p class="field-help" style="margin-top:0;">Type these in curly brackets and they're filled in for each order. A line whose fill-in has nothing to show (like a Venmo link once they've paid) is left out.</p>
      <dl class="email-placeholders">
        ${Object.entries(EMAIL_PLACEHOLDERS).map(([k, d]) => `<div><dt><code>{${k}}</code></dt><dd>${esc(d)}</dd></div>`).join('')}
      </dl>
    </details>
    ${renderEmailCard('footer')}
    <h3 class="email-group-title">Emails to customers</h3>
    ${emailKeysTo('Customer').map(renderEmailCard).join('')}
    <h3 class="email-group-title">Emails to you</h3>
    <p class="field-help" style="margin-top:-6px;">Only you get these, at jeffsolo49@gmail.com.</p>
    ${emailKeysTo('You').map(renderEmailCard).join('')}
    <div class="alert error" id="emails-err"></div>
    <div class="alert success" id="emails-ok"></div>
    <div class="settings-save-row">
      <button class="btn-primary" id="emails-save" onclick="saveEmailsDraft()">Save emails</button>
      ${changed ? `<div class="field-help">${changed} email${changed === 1 ? '' : 's'} changed from the default.</div>` : ''}
    </div>`;
}

// Settings > Emails lists emails in the order a customer gets them. New emails not listed go last.
const EMAIL_FLOW = ['draft_reminder', 'preorder_nudge', 'customer_received', 'details_check', 'quote', 'reminder', 'confirmed', 'deposit',
  'final_payment_needed', 'payment', 'delivered', 'delivery_update', 'review_request', 'roll_reminder',
  'owner_new', 'owner_approved', 'weekly_summary'];
function emailKeysTo(to) {
  const rank = k => { const i = EMAIL_FLOW.indexOf(k); return i < 0 ? 999 : i; };
  return Object.keys(EMAIL_TEMPLATES).filter(k => k !== 'footer' && EMAIL_TEMPLATES[k].to === to).sort((a, b) => rank(a) - rank(b));
}

function renderEmailCard(key) {
  const def = EMAIL_TEMPLATES[key];
  const t = emailTemplate(key, state.emailsDraft);
  const own = cleanEmails({ [key]: state.emailsDraft[key] })[key];
  const usedIn = key === 'footer'
    ? Object.entries(EMAIL_TEMPLATES).filter(([k]) => emailTemplate(k, state.emailsDraft).body.includes('{footer}')).map(([, d]) => d.label) : [];
  return `<details class="card fold-card email-card${key === 'footer' ? ' email-footer-card' : ''}" id="email-${key}" ${state.emailOpen && state.emailOpen[key] ? 'open' : ''} ontoggle="(state.emailOpen = state.emailOpen || {})['${key}'] = this.open">
    <summary class="fold-summary email-card-head"><div>
      <h3 class="email-card-title">${esc(def.label)} <span class="email-to ${def.to === 'You' ? 'to-you' : ''}">${key === 'footer' ? 'Customer emails' : def.to === 'You' ? 'To you' : 'To the customer'}</span>${own ? ' <span class="swatch-note">edited</span>' : ''}</h3>
      <div class="field-help" style="margin-top:2px;">${esc(def.when)}</div>
      ${key === 'footer' ? `<div class="field-help">Shown at the end of: ${usedIn.length ? esc(usedIn.join(', ')) : 'no emails right now (add {footer} to an email to use it)'}.</div>` : ''}
    </div></summary>
    <div class="email-card-grid">
      <div>
        ${def.subject ? `<div class="field">
          <label for="email-subject-${key}">Subject</label>
          <input type="text" id="email-subject-${key}" value="${esc(t.subject)}" maxlength="200" oninput="updateEmailDraft('${key}', 'subject', this.value)" />
        </div>` : ''}
        <div class="field" style="margin-bottom:8px;">
          <label for="email-body-${key}">${key === 'footer' ? 'Footer text' : 'Email text'}</label>
          <textarea id="email-body-${key}" rows="${key === 'footer' ? 6 : 12}" maxlength="5000" oninput="updateEmailDraft('${key}', 'body', this.value)">${esc(t.body)}</textarea>
        </div>
        ${own ? `<button type="button" class="btn-sm" onclick="resetEmail('${key}')">Reset to default</button>` : ''}
      </div>
      <div>
        <div class="owner-order-summary-label" style="margin-bottom:6px;">Preview</div>
        <div class="email-preview" id="email-preview-${key}" aria-live="polite">${renderEmailPreview(key)}</div>
      </div>
    </div>
  </details>`;
}

function updateEmailDraft(key, field, value) {
  state.emailsDraft[key] = { ...(state.emailsDraft[key] || {}), [field]: value };
  const preview = document.getElementById(`email-preview-${key}`);
  if (preview) preview.innerHTML = renderEmailPreview(key);
  // The sign-off appears in most customer emails, so refresh those previews too.
  if (key === 'footer') Object.keys(EMAIL_TEMPLATES).forEach(k => {
    const el = document.getElementById(`email-preview-${k}`);
    if (el) el.innerHTML = renderEmailPreview(k);
  });
}

function resetEmail(key) {
  delete state.emailsDraft[key];
  render();
}

async function saveEmailsDraft() {
  const btn = document.getElementById('emails-save');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  try {
    await saveSettings({ ...state.settings, emails: state.emailsDraft });
    state.emailsDraft = null;
    state.settingsDraft = null;
    render();
    showAlert('emails-ok', 'Emails saved. They are used from the next email sent.', 'success');
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Save emails'; }
    showAlert('emails-err', "Couldn't save. If you were logged out, log in again.", 'error');
  }
}

// Owner tab. Edits happen on a copy (state.settingsDraft) until "Save settings".
// Settings has its own tabs: one page per part, plus Emails. Unsaved changes carry between the tabs
// until Save settings (Emails saves on its own).
const SETTINGS_TABS = [
  ['about', 'About, links & reviews'], ['colors', 'Filament & colors'], ['prices', 'Prices & rules'],
  ['wording', 'Wording & FAQ'], ['features', 'Show / hide & vacation'],
  ['emails', 'Emails'], ['account', 'Password & updates']
];
// Site text and FAQ now sit under Wording, Vacation under Show / hide (old links and Help entries still work).
const SETTINGS_TAB_ALIASES = { text: 'wording', faq: 'wording', vacation: 'features', reviews: 'about', password: 'account', updates: 'account' };   // old tab names open the merged tabs
function setSettingsTab(tab) {
  state.settingsTab = tab;
  if (tab === 'updates' || tab === 'account') loadSiteUpdates();
  if (tab === 'emails') state.emailsDraft = null;
  render();
}
function renderOwnerSettingsPage() {
  if (!state.settingsDraft) { state.settingsDraft = JSON.parse(JSON.stringify(state.settings)); state.settingsDraftBase = JSON.parse(JSON.stringify(state.settings)); }
  const d = state.settingsDraft;
  const designs = state.gallery;
  if (state.ownerTab === 'emails' || state.ownerTab === 'filament') state.settingsTab = state.ownerTab === 'emails' ? 'emails' : 'colors';
  const wanted = SETTINGS_TAB_ALIASES[state.settingsTab] || state.settingsTab;
  const tab = SETTINGS_TABS.some(t => t[0] === wanted) ? wanted : 'about';
  const low = lowStockColors().length;
  const nav = `<nav class="sub-nav" aria-label="Settings sections">
    ${SETTINGS_TABS.map(([id, label]) => `<button type="button" class="sub-tab ${tab === id ? 'active' : ''}" aria-current="${tab === id ? 'page' : 'false'}" onclick="setSettingsTab('${id}')">${esc(label)}${id === 'colors' && low ? `<span class="nav-badge">${low}</span>` : ''}</button>`).join('')}
  </nav>`;
  if (tab === 'emails') return nav + renderOwnerEmailsPage();
  if (tab === 'account') return nav + renderSetPasswordCard(true) + renderUpdatesSettings();
  const bodies = {
    about: `
    <div class="card">
      <h3 class="card-title">About you</h3>
      <div class="field"><label>About text</label>
        <div class="field-help">Shown at the top of the home page.</div>
        <textarea id="set-about" style="min-height:110px;" oninput="state.settingsDraft.about.text = this.value">${esc(d.about.text)}</textarea>
      </div>
      <div class="field"><label>Typical reply time (optional)</label>
        <input type="text" id="set-reply" value="${esc(d.about.replyTime)}" placeholder="I usually reply within a day" oninput="state.settingsDraft.about.replyTime = this.value" />
      </div>
      <div class="field"><label>Photo of you (optional)</label>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
          ${d.about.photo ? `<img src="${esc(d.about.photo)}" alt="Current photo" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:3px solid var(--bezel);" referrerpolicy="no-referrer" />` : ''}
          <label class="btn-sm" style="display:inline-block;">${d.about.photo ? 'Replace photo' : 'Upload photo'}
            <input type="file" accept="image/*" onchange="uploadAboutPhoto(this.files[0]); this.value='';" style="display:none;" />
          </label>
          ${d.about.photo ? `<button class="btn-sm danger" type="button" onclick="state.settingsDraft.about.photo=''; render();">Remove photo</button>` : ''}
          <span class="field-help" id="about-photo-status"></span>
        </div>
      </div>
    </div>
    <div class="card">
      <h3 class="card-title">Contact links</h3>
      <div class="row2">
        <div class="field"><label>Messenger link</label><input type="text" id="set-messenger" value="${esc(d.links.messenger)}" placeholder="https://m.me/yourname" oninput="state.settingsDraft.links.messenger = this.value" /></div>
        <div class="field"><label>Etsy shop link</label><input type="text" id="set-etsy" value="${esc(d.links.etsy)}" placeholder="https://www.etsy.com/shop/YourShop" oninput="state.settingsDraft.links.etsy = this.value" /></div>
      </div>
      <div class="field-help">Each shows as a button for customers once filled in. Messenger links start with https://m.me/ (find yours in Messenger under your profile → Share).</div>
    </div>
    ${renderPolicySettings(d)}
`,
    colors: renderColorSettingsCard(d),
    prices: renderRulesSettings(d) + renderEtsyPrices(d) + renderPreorderTimingSettings(d),
    wording: renderWordingSettings(d) + renderSiteTextSettings(d) + renderFaqSettings(d),
    features: renderVacationSettings(d) + renderFeatureSettings(d),
    reviews: `
    <div class="card">
      <h3 class="card-title">Customer reviews</h3>
      ${renderReviewApprovals()}
      <div class="field-help">Add real reviews customers have given you, with their permission. They show on the home page, and on a design's page if you link them to it.</div>
      ${renderEtsyReviewImport(designs)}
      <div class="review-edit-grid">${reviewEditOrder(d.reviews).map(n => renderReviewEditCard(d.reviews[n], n, designs)).join('')}</div>
      <button class="btn-sm" type="button" onclick="addReviewByHand()">Add a review</button>
    </div>
`
  };
  const body = tab === 'about' ? bodies.about + bodies.reviews : bodies[tab];
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></div>
        <div><h2 class="section-title">Settings</h2><div class="section-sub">Everything customers see and how your shop runs. Pick a section below.</div></div>
      </div>
    </div>
    ${nav}
    ${state.settingsError ? `<div class="alert error" style="display:block;">Couldn't load settings. If you haven't yet, run supabase/site-settings.sql in the Supabase SQL Editor.</div>` : ''}
    ${areaPreview(tab)}
    ${body}
    <div class="alert error" id="settings-err"></div>
    <div class="alert success" id="settings-ok"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button class="btn-primary" style="max-width:260px;" type="button" id="settings-save" onclick="saveSettingsDraft()">Save settings</button>
      <button class="btn-sm" type="button" onclick="state.settingsDraft = null; render();">Undo changes</button>
    </div>    ${tab === 'colors' ? renderStockCard() : ''}`;
}

// Filament colors (on the Filament & Colors tab; saved with the rest of Site Settings).
function renderColorSettingsCard(d) {
  return `
    <div class="card">
      <h3 class="card-title">Filament colors</h3>
      <div class="field-help">Type a color name and the color picker fills in to match; tap the swatch to adjust it. The colors customers can pick. Tick "Special" for special colors and materials you carry (like Red or White TPU); they use the special rate. Anything you don't carry, customers request as a special order. With no colors listed, customers see Black, White and Special Request.</div>
      ${d.colors.map((c, n) => `
        <div class="color-row">
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
          <input type="color" id="color-hex-${n}" value="${esc(c.hex)}" aria-label="Color for ${esc(c.name || 'new color')}" oninput="state.settingsDraft.colors[${n}].hex = this.value; state.settingsDraft.colors[${n}].hexManual = true" style="width:46px;height:40px;padding:2px;" />
          <input type="text" value="${esc(c.name)}" aria-label="Color name" placeholder="e.g. Red" oninput="onColorNameInput(${n}, this.value)" onchange="sortSettingsColors()" style="flex:1;min-width:140px;" />
          <label style="display:flex;gap:6px;align-items:center;font-size:13px;"><input type="checkbox" ${c.special ? 'checked' : ''} onchange="state.settingsDraft.colors[${n}].special = this.checked" style="width:auto;" /> Special</label>
          <label style="display:flex;gap:6px;align-items:center;font-size:13px;"><input type="checkbox" ${c.hidden ? 'checked' : ''} onchange="state.settingsDraft.colors[${n}].hidden = this.checked" style="width:auto;" /> Only on products I choose</label>
          <button class="btn-sm danger" type="button" onclick="state.settingsDraft.colors.splice(${n}, 1); render();" aria-label="Remove ${esc(c.name || 'color')}">Remove</button>
        </div>
        <div class="row2 color-extra">
          <div class="field"><label for="color-desc-${n}">Description (optional)</label>
            <input type="text" id="color-desc-${n}" value="${esc(c.description || '')}" maxlength="300" placeholder="e.g. Shimmery gold that shifts in the light" oninput="state.settingsDraft.colors[${n}].description = this.value" /></div>
          <div class="field"><span class="field-label">Real-life photo (optional)</span>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              ${c.photo ? `<img class="part-thumb" src="${esc(thumbUrl(c.photo))}" alt="Photo of ${esc(c.name || 'this color')}" referrerpolicy="no-referrer" />` : ''}
              <label class="btn-sm">${c.photo ? 'Change photo' : 'Add photo'}
                <input type="file" accept="image/*" id="color-photo-${n}" onchange="uploadColorPhoto(${n}, this.files[0]); this.value='';" style="display:none;" /></label>
              ${c.photo ? `<button type="button" class="btn-sm danger" onclick="state.settingsDraft.colors[${n}].photo = ''; render();" aria-label="Remove the photo of ${esc(c.name || 'this color')}">Remove photo</button>` : ''}
              <span class="field-help" id="color-photo-status-${n}" role="status"></span>
            </div>
            <div class="field-help">A close-up of a print or the spool, so customers see the real color and finish.</div></div>
          <div class="field"><label for="color-link-${n}">Link to this filament (optional)</label>
            <input type="url" id="color-link-${n}" value="${esc(c.link || '')}" maxlength="300" placeholder="https://..." oninput="state.settingsDraft.colors[${n}].link = this.value" /></div>
          <div class="field"><label for="color-rate-${n}">Price per gram, $ (optional)</label>
            <input type="number" id="color-rate-${n}" value="${c.rate === null || c.rate === undefined ? '' : esc(c.rate)}" min="0" step="0.001" placeholder="${(c.special ? currentRules().specialGramRate : currentRules().gramRate)} (${c.special ? 'special' : 'regular'} rate)" oninput="state.settingsDraft.colors[${n}].rate = this.value" />
            <div class="field-help">Leave blank to use the ${c.special ? 'special' : 'regular'} rate. Changes apply to new estimates; quotes already sent keep their prices.</div></div>
        </div>
        </div>`).join('')}
      <button class="btn-sm" type="button" onclick="state.settingsDraft.colors.push({ id: settingsId(), name: '', hex: '#888888', special: false }); render();">Add a color</button>
      ${renderEtsyColorsButton(d)}
      ${d.colors.length ? '' : ` <button class="btn-sm" type="button" onclick="state.settingsDraft.colors = [{ id: 'black', name: 'Black', hex: '#1e1e24', special: false }, { id: 'white', name: 'White', hex: '#f4f4f4', special: false }]; render();">Start with Black and White</button>`}
    </div>
`;
}

async function saveSettingsDraft() {
  const btn = document.getElementById('settings-save');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  const d = state.settingsDraft;
  d.colors.forEach(c => { c.name = String(c.name || '').trim(); });
  d.colors.sort(byName);
  try {
    await saveSettings(d, state.settingsDraftBase || state.settings);
    state.settingsDraft = null;
    render();
    showAlert('settings-ok', 'Settings saved. Customers see the changes right away.', 'success');
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Save settings'; }
    showAlert('settings-err', "Couldn't save. If you were logged out, log in again; if this is the first time, run supabase/site-settings.sql.", 'error');
  }
}

async function uploadColorPhoto(n, file) {
  const c = state.settingsDraft && state.settingsDraft.colors[n];
  const status = document.getElementById(`color-photo-status-${n}`);
  const token = getOwnerToken();
  if (!c || !file) return;
  if (!token) { if (status) status.textContent = 'Please log in again to upload.'; return; }
  if (status) status.textContent = 'Uploading...';
  try {
    const blob = await resizePhoto(file, 1200);
    const thumb = await resizePhoto(file, THUMB_SIDE);
    if (!blob || !thumb) throw new Error('resize failed');
    const path = `site/color-${c.id}-${Date.now()}.jpg`;
    await uploadStoredPhoto(path, blob, token);
    await uploadStoredPhoto(path.replace(/\.jpg$/, '-thumb.jpg'), thumb, token);
    c.photo = GALLERY_PUBLIC_PREFIX + path;
    render();
    const done = document.getElementById(`color-photo-status-${n}`);
    if (done) done.textContent = 'Photo added. Remember to save.';
  } catch (e) {
    if (status) status.textContent = /unsupported/.test(e.message) ? "That photo isn't a format this browser can read. Try a JPG or PNG." : "Couldn't upload. Check you're logged in.";
  }
}

async function uploadAboutPhoto(file) {
  const status = document.getElementById('about-photo-status');
  const token = getOwnerToken();
  if (!file || !token) return;
  if (status) status.textContent = 'Uploading...';
  try {
    const blob = await resizePhoto(file, 800);
    const path = `site/about-${Date.now()}.jpg`;
    await uploadStoredPhoto(path, blob, token);
    state.settingsDraft.about.photo = GALLERY_PUBLIC_PREFIX + path;
    render();
    showAlert('settings-ok', 'Photo uploaded. Click Save settings to show it.', 'success');
  } catch (e) {
    if (status) status.textContent = "Couldn't upload. Try a JPG or PNG, and check you're logged in.";
  }
}

// ── GALLERY ───────────────────────────────────────────────────────────────
// Finished work with prices. Stored in the gallery_items table (supabase/gallery.sql):
// visitors see published items, the signed-in owner sees and edits everything.
function cleanGalleryItem(row) {
  const id = String(row && row.id || '');
  const raw = row && row.data && typeof row.data === 'object' ? row.data : {};
  const data = raw;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  return {
    id,
    published: row.published !== false,
    sortOrder: parseInt(row.sort_order, 10) || 0,
    createdAt: cleanIso(row.created_at),
    title: cleanText(data.title, 120),
    description: cleanText(data.description, 8000),
    dims: cleanDims(data.dims),   // height, width and depth of the fully built design
    material: cleanText(data.material, 40).trim(),   // blank = PLA
    sizePhoto: safeImageUrl(data.sizePhoto),   // which photo shows the size
    ownPhotos: cleanImageLinks(data.photos),   // the photos the owner uploaded
    realPhotos: cleanImageLinks(data.realPhotos).slice(0, 5),   // finished prints in real life: shown first when there are any
    photos: cleanImageLinks(data.realPhotos).slice(0, 5).concat(cleanImageLinks(data.photos)).length ? cleanImageLinks(data.realPhotos).slice(0, 5).concat(cleanImageLinks(data.photos)) : (cleanColorMap(data.colorMap, cleanDesignParts(data.parts)) ? [cleanColorMap(data.colorMap, cleanDesignParts(data.parts)).photo] : []),   // none uploaded: the color picker's photo stands in
    filType: cleanFilType(data.filType),
    colorId: /^[a-z0-9-]{1,40}$/.test(String(data.colorId)) ? data.colorId : '',   // the design's color (blank = White)
    minutes: cleanNumber(data.minutes),
    grams: cleanNumber(data.grams),
    price: cleanNumber(data.price),   // set price that replaces the calculated estimate
    videos: cleanVideoIds(data.videos),
    parts: cleanDesignParts(data.parts),
    colorMap: cleanColorMap(data.colorMap, cleanDesignParts(data.parts)),   // photo repainted in other colors, features.js
    preorder: data.preorder === true,   // a new design taking pre-orders (deposits, first come, first served)
    versions: cleanVersions(data.versions, cleanDesignParts(data.parts)),   // single / double ...
    editions: cleanEditions(data.editions),
    contrast: cleanContrast(data.contrast),
    colorFeeIncluded: data.colorFeeIncluded === true,
    showColors: (Array.isArray(data.showColors) ? data.showColors : []).filter(x => typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x)).slice(0, 30),
    flatFee: Math.min(1000, Math.max(0, Math.round((Number(data.flatFee) || 0) * 100) / 100)),   // this design's own flat fee, added to the shop-wide one
    packId: /^[A-Za-z0-9_-]{1,64}$/.test(String(data.packId)) ? data.packId : '',   // the joining pack's design
    accessories: [...new Set((Array.isArray(data.accessories) ? data.accessories : []).map(String).filter(x => /^[A-Za-z0-9_-]{1,64}$/.test(x)))].slice(0, 30),   // designs ordered as part of this one, not listed on their own
    preorderReady: cleanText(data.preorderReady, 80)   // when it should be ready, in the owner's words
  };
}

// YouTube videos on a design page. Stored as video ids; shown only as players on the design's own page,
// never as a thumbnail, card photo or link-preview image (those use photos only).
function youtubeId(text) {
  const t = String(text || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  const m = t.match(/^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#\/].*)?$/i);
  return m ? m[1] : '';
}
function isYoutubeLink(text) { return !!youtubeId(text) && /youtu/i.test(String(text)); }
function cleanVideoIds(list) {
  return [...new Set((Array.isArray(list) ? list : []).map(youtubeId).filter(Boolean))].slice(0, 5);
}
function parseVideoLinks(text) { return cleanVideoIds(String(text || '').split(/[\s,]+/)); }
function renderVideos(g) {
  if (!g.videos || !g.videos.length || !featureOn('videos')) return '';
  return `<div class="work-videos">${g.videos.map((id, n) => `<div class="video-frame">
    <iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?rel=0" title="${esc(g.title || 'Design')} video${g.videos.length > 1 ? ` ${n + 1}` : ''}"
      loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`).join('')}</div>`;
}

function renderWriteup(text) {
  return String(text || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
}

function writeupExcerpt(text, max = 160) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t;
}

// Each design has its own address (?design=name-sign), so it can be linked to and the back button works.
// The name part must match designSlug in api/design.js (a test checks); older ?design=<id> links still work.
function slugify(text) {
  return String(text || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
}
function designSlug(design, all = state.gallery.filter(g => g.published)) {
  const base = slugify(design.title) || String(design.id).toLowerCase();
  const same = all.filter(d => (slugify(d.title) || String(d.id).toLowerCase()) === base)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id)));
  const n = same.findIndex(d => d.id === design.id);
  return n > 0 ? `${base}-${n + 1}` : base;
}
function findDesign(ref) {
  const all = state.gallery.filter(g => g.published);
  return all.find(d => d.id === ref) || all.find(d => designSlug(d, all) === String(ref).toLowerCase()) || null;
}
function designLink(id) {
  const g = state.gallery.find(x => x.id === id);
  return `${location.origin}/?design=${encodeURIComponent(g ? designSlug(g) : id)}`;
}
function setDesignUrl(id) {
  const params = new URLSearchParams(location.search);
  const g = id && state.gallery.find(x => x.id === id);
  if (id) params.set('design', g ? designSlug(g) : id); else params.delete('design');
  const url = location.pathname + (params.toString() ? `?${params}` : '');
  if (url !== location.pathname + location.search) history.pushState({ design: id || '' }, '', url);
}
function openWork(id) {
  state.galleryOpen = id;
  state.clientTab = 'gallery';
  state.view = 'client';
  setDesignUrl(id);
  render();
  document.getElementById('work-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function closeWork() {
  state.galleryOpen = '';
  setDesignUrl('');
  render();
}
function handleDesignLink() {
  const id = String(new URLSearchParams(location.search).get('design') || '');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return '';
  state.view = 'client';
  state.clientTab = 'gallery';
  state.galleryOpen = id;
  return id;
}
window.addEventListener('popstate', () => {
  if (state.view !== 'client') return;
  const id = handleDesignLink();
  if (!id && state.clientTab === 'gallery') state.galleryOpen = '';
  render();
});

async function copyDesignLink(id, btn) {
  const url = designLink(id);
  const g = state.gallery.find(x => x.id === id);
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: g ? g.title : 'SoloPrint', url }); return; }
    await navigator.clipboard.writeText(url);
    if (btn) { btn.textContent = 'Link copied'; setTimeout(() => { btn.textContent = 'Copy link'; }, 2000); }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    prompt('Copy this link:', url);
  }
}

// Photo strip of recent work for the Request a Quote page.
// Photo gallery at the top of the home page, built from the photos of published designs.
// Home page "My Work": up to 5 designs (best sellers first, then the newest), then a SEE MORE box.
const HOME_WORK_COUNT = 5;
function homeWork() {
  const designs = state.gallery.filter(g => g.published && g.photos.length && !isAccessory(g));
  const top = (state.settings.topWork || []).map(id => designs.find(g => g.id === id)).filter(Boolean);
  const newest = designs.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  return top.concat(newest.filter(g => !top.includes(g))).slice(0, HOME_WORK_COUNT);
}

function renderRecentWork() {
  const shown = homeWork();
  if (!shown.length) {
    return state.ownerUnlocked
      ? `<div class="card"><h3 class="card-title">My Work</h3><div class="field-help">Your photo gallery shows here once you add designs with photos in Owner → Gallery. Customers don't see this note.</div></div>`
      : '';
  }
  return `<div class="card home-work-card">
    <h2 class="section-title" style="font-size:20px;margin-bottom:12px;">My Work</h2>
    <div class="work-grid">
      ${shown.map(g => `<button class="work-card" type="button" onclick="openWork('${esc(g.id)}')">
        <span class="work-card-photo">${thumbImg(g.photos[0], '', 'text')}</span>
        <span class="work-card-name">${esc(g.title)}</span>
      </button>`).join('')}
      <button class="work-card work-more" type="button" onclick="setTab('gallery')" aria-label="See more: all ${esc(galleryName())}">
        <span class="work-card-photo work-more-box">SEE MORE</span>
        <span class="work-card-name" aria-hidden="true">&nbsp;</span>
      </button>
    </div>
  </div>`;
}

// Photos: a small rotating strip like the reviews (drag, arrows, slow drift when there are more than two).
function renderWorkPhotos(g) {
  if (!g.photos.length) return '';
  const many = g.photos.length > 2;
  const imgs = g.photos.map((u, n) => `<a class="work-reel-photo" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="Open photo ${n + 1} of ${g.photos.length} full size"><img src="${esc(u)}" alt="${esc(g.title)}, photo ${n + 1}" referrerpolicy="no-referrer" loading="lazy" /></a>`).join('');
  return `<div class="work-reel reviews-wrap${many ? ' many' : ''}" id="work-main-photo">
    ${many ? '<button class="btn-sm review-nav" type="button" aria-label="Earlier photos" onclick="scrollReviews(this, -1)">‹</button>' : ''}
    <div class="reviews work-reel-strip"${g.photos.length > 1 ? ' tabindex="0" role="region" aria-label="Photos. Drag or scroll sideways to see more."' : ''}>${imgs}</div>
    ${many ? '<button class="btn-sm review-nav" type="button" aria-label="More photos" onclick="scrollReviews(this, 1)">›</button>' : ''}
  </div>`;
}
function renderWorkDescription(g) {
  if (!g.description) return '';
  return `<details class="card work-desc" ${matchMedia('(max-width: 700px)').matches ? '' : 'open'}><summary class="fold-summary"><h3 class="card-title">Description: ${esc(g.title || 'Untitled')}</h3></summary><div class="work-writeup">${renderWriteup(g.description)}</div></details>`;
}

function renderWorkDetail(g) {
  restorePreorderPicks(g);
  applyShareParams(g);
  return `
    <div id="work-detail" class="work-detail-head">
      <h2 class="section-title">${esc(g.title || 'Untitled')} ${renderSaleSticker(g, true)}</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-sm" type="button" onclick="copyDesignLink('${esc(g.id)}', this)">Copy link</button>
        <button class="btn-sm" type="button" onclick="closeWork()">Close</button>
      </div>
    </div>
    ${renderWorkPhotos(g)}
    ${accessoryDesigns(g).length ? `<p><button class="btn-sm" type="button" id="to-accessories" onclick="document.getElementById('accessory-picker')?.scrollIntoView({ behavior: 'smooth', block: 'center' })">Accessories available: add them to your order &darr;</button></p>` : ''}
    ${renderWorkDescription(g)}
    ${renderDesignSize(g)}
    ${renderColorIdeas(g)}
    ${renderDesignParts(g)}
    <div class="card">
      ${renderReviewSummary(g)}
      ${renderPreorderNote(g)}
      <div id="work-price">${renderWorkPrice(g)}</div>
      ${cmShown(g) ? '' : '<div class="field-help" id="color-next-step">You pick your color on the next step.</div>'}

    </div>
    ${renderDesignReviews(g)}
    ${renderVideos(g)}
    ${renderCustomerPhotos(g)}
    <div class="buy-bar-spacer" aria-hidden="true"></div>${renderBuyBar(g)}`;
}

// The design's price and "Request this": in the colors picked under Color ideas when that card shows.
// Version and edition: just above the color picker when the design has one (inside the Color ideas card), else here.
function versionEditionPickers(g, opts) {
  return renderVersionPicker(g, opts.version, vid => `setDesignVersion('${g.id}', '${vid}')`) + renderEditionPicker(g, opts.edition, eid => `setDesignEdition('${g.id}', '${eid}')`) + renderSwapPicker(g);
}
function designPicker(g, opts) {
  return (cmShown(g) ? '' : versionEditionPickers(g, opts)) + renderVersionCompare(g) + renderAccessoryPicker(g, opts) + renderSoldOutNotes(g);
}
function renderWorkPrice(g) {
  if (g.preorder && !preorderLeadOk()) return `${designPicker(g, designOpts(g.id))}<div class="job-divider" style="margin:6px 0 14px;"></div>${renderPreorderGate(g)}`;   // colors and options show first; name and email save them
  const colors = cmViewColors(g.id), opts = designOpts(g.id);
  const price = designEstimate(g, colors, opts);
  if (opts.skipMain && accessoryDesigns(g).length) return `${renderAccessoryPicker(g, opts)}<div class="job-divider" style="margin:6px 0 14px;"></div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;"><div class="gallery-meta">${esc(materialNote())}</div>
    <button class="btn-sm btn-buy" type="button" onclick="requestGalleryItem('${esc(g.id)}')">${esc(requestLabel(g))}</button></div>`;
  const picker = designPicker(g, opts);
  if (price === null && (g.preorder || (g.versions || []).length || accessoryDesigns(g).length)) return `${picker}<div class="job-divider" style="margin:6px 0 14px;"></div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;"><div class="gallery-meta">Price confirmed in your quote.</div>
    <button class="btn-sm btn-buy" type="button" onclick="requestGalleryItem('${esc(g.id)}', cmViewColors('${esc(g.id)}'))">${esc(requestLabel(g))}</button></div>`;
  if (price === null) return `<div class="field-help" style="margin-top:6px;">Want something like this? <button class="btn-link" type="button" onclick="setTab('submit')">Request a custom design →</button></div>`;
  return `${picker}<div class="job-divider" style="margin:6px 0 14px;"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <div class="gallery-price">${priceWithSale(g, price, colors, opts)} <span class="gallery-meta">${galleryPriceLabel(g, opts)}</span></div>
            ${g.price > 0 ? '' : `<div class="gallery-meta">${colors ? 'In the colors picked above' : (g.parts || []).length ? 'In the starting colors below; your color choices can change it' : `${esc(filamentLabel(designEstimateItem(g, null, opts)))}`}${g.minutes ? ` · about ${fmtTime(g.minutes)} to print` : ''}</div>`}
          </div>
          <button class="btn-sm btn-buy" type="button" onclick="requestGalleryItem('${esc(g.id)}', cmViewColors('${esc(g.id)}'))">${esc(requestLabel(g))}</button>
        </div>
        <div class="field-help" style="margin-top:10px;">${esc(galleryNote())} ${g.price > 0 ? 'The price is per item.' : "The price is an automated estimate per item; I'll confirm your quote after reviewing your request."} ${esc(materialNote())}</div>
        <div class="field-help color-delay-note">${esc(colorDelayNote())}</div>`;
}

function showWorkPhoto(id, n) {
  const g = state.gallery.find(x => x.id === id);
  const el = document.getElementById('work-main-photo');
  const src = g && g.photos[n];
  if (el && src) el.innerHTML = `<img src="${esc(src)}" alt="${esc(g.title)}" referrerpolicy="no-referrer" />`;
}

// The price shown for a design: its set price, else the estimate a customer gets for it as it starts
// (its color or White, parts in their starting colors, each color at its own price per gram).
function galleryPrice(g) { return designEstimate(g); }
function galleryPriceLabel(g, opts) {
  const v = opts && opts.version && (g.versions || []).length ? versionOf(g, opts.version) : null;
  const what = v && v.count > 1 ? `for the ${v.name} (${v.count} items)` : "each";
  return g.price > 0 || (v && v.price > 0) ? what : `${what} · automated estimate`;
}

async function loadGallery() {
  try {
    const rows = await supaFetch('/gallery_items?select=id,data,published,sort_order,created_at&order=sort_order.asc,created_at.desc');
    state.liveGalleryRows = rows || [];
    state.gallery = (previewActive() ? previewGalleryRows() : rows || []).map(cleanGalleryItem).filter(Boolean);
    state.galleryError = false;
  } catch (e) {
    console.error('Gallery load error:', e);
    state.galleryError = true;
  }
  state.galleryLoaded = true;
}

// Show the thumbnail, fall back to the full photo if the thumbnail is missing, then give up gracefully.
function thumbImg(url, alt, mode, extra = '') {
  const thumb = thumbUrl(url);
  return `<img src="${esc(thumb)}" ${thumb !== url ? `data-full="${esc(url)}"` : ''} alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="photoFailed(this, '${mode}')" ${extra} />`;
}

function photoFailed(img, mode) {
  if (img.dataset.full && img.getAttribute('src') !== img.dataset.full) { img.src = img.dataset.full; return; }
  if (mode === 'tile') img.closest('.work-tile')?.remove();
  else if (mode === 'thumb') img.parentNode?.remove();
  else img.replaceWith(document.createTextNode('Photo unavailable'));
}

function renderGalleryPhoto(g) {
  const photo = g.photos[0];
  return `<div class="gallery-photo gallery-photo-open" id="gphoto-${esc(g.id)}" onclick="openWork('${esc(g.id)}')">${photo
    ? thumbImg(photo, g.title, 'text')
    : 'No photo yet'}${renderSaleSticker(g)}</div>
    ${g.photos.length > 1 ? `<div class="gallery-thumbs">${g.photos.map((u, n) => `<button type="button" class="thumb-btn" onclick="showGalleryPhoto('${esc(g.id)}', ${n})" aria-label="Show photo ${n + 1} of ${esc(g.title)}">${thumbImg(u, '', 'thumb')}</button>`).join('')}</div>` : ''}`;
}

function showGalleryPhoto(id, n) {
  const el = document.getElementById(`gphoto-${id}`);
  const g = state.gallery.find(x => x.id === id);
  const src = g && g.photos[n];
  if (el && src) el.innerHTML = thumbImg(src, g.title, 'text') + renderSaleSticker(g);
}

function renderGalleryTab() {
  const topIds = state.settings.topWork || [], rank = g => { const k = topIds.indexOf(g.id); return k < 0 ? 99 : k; };
  const items = state.gallery.filter(g => g.published && !isAccessory(g)).sort((a, b) => rank(a) - rank(b));
  const open = state.galleryOpen && findDesign(state.galleryOpen);
  const header = `
    <div class="section-header">
      <div class="section-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
      </div>
      <div>
        <h2 class="section-title">${esc(galleryName())}</h2>
        <div class="section-sub">${esc(t('gallerySub'))} ${esc(galleryNote())}</div>
      </div>
    </div>`;
  if (!state.galleryLoaded) return `${header}<div class="empty-state"><div class="empty-state-text">Loading...</div></div>`;
  if (!items.length) return `${header}<div class="empty-state"><div class="empty-state-icon">🖼️</div><div class="empty-state-text">Nothing here yet</div><div class="empty-state-sub">Check back soon, or request a custom print.</div></div>`;
  // A design is open: keep every design visible as small tiles above it.
  if (open) return `${header}
    <nav class="work-grid gallery-strip" aria-label="All designs">${items.map(g => `
      <button class="work-card ${g.id === open.id ? 'current' : ''}" type="button" onclick="openWork('${esc(g.id)}')" ${g.id === open.id ? 'aria-current="true"' : ''}>
        <span class="work-card-photo">${g.photos[0] ? thumbImg(g.photos[0], '', 'text') : ''}</span>
        <span class="work-card-name">${esc(g.title || 'Untitled')}</span>
      </button>`).join('')}</nav>
    ${renderWorkDetail(open)}`;
  const missing = state.galleryOpen ? `<div class="alert error" style="display:block;margin-bottom:1rem;">That design isn't available any more. Here's everything else.</div>` : '';
  return `${renderVacationBanner()}${featureOn('about') ? renderAboutCard() : ''}${header}${missing}
    <div class="gallery-grid">${items.map(g => {
      const price = galleryPrice(g);
      return `<div class="gallery-card">
        ${renderGalleryPhoto(g)}
        <div class="gallery-body">
          <div class="gallery-title"><button type="button" class="gallery-title-link" onclick="openWork('${esc(g.id)}')">${esc(g.title || 'Untitled')}</button>${topIds.includes(g.id) ? ' <span class="best-badge">Best seller</span>' : ''}${g.preorder ? ` <span class="preorder-badge">${esc(t('preorderBadge'))}</span>` : ''}</div>
          ${g.preorder && g.preorderReady ? `<div class="gallery-meta">Expected: ${esc(g.preorderReady)}</div>` : ''}
          ${accessoryDesigns(g).length ? '<div class="gallery-meta">Accessories available</div>' : ''}
          <div class="gallery-desc">${esc(writeupExcerpt(g.description))}</div>
          ${price !== null ? `<div class="gallery-price">${priceWithSale(g, price)} <span class="gallery-meta">${galleryPriceLabel(g)}</span></div>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-sm" type="button" onclick="openWork('${esc(g.id)}')">Read more</button>
            ${price !== null || g.preorder || (g.versions || []).length ? `<button class="btn-sm btn-buy" type="button" onclick="requestGalleryItem('${esc(g.id)}')">${esc(requestLabel(g))}</button>` : ''}
          </div>
        </div>
      </div>`;
    }).join('')}</div>
    ${renderNotSeeing()}
    <div class="field-help" style="margin-top:14px;">Prices are per item; ones marked "automated estimate" are estimates. ${esc(galleryNote())} I'll review every request and confirm the price before asking for payment.</div>
    ${renderSoonIdeas()}
    ${featureOn('howItWorks') ? renderHowItWorks() : ''}
    ${renderReviews(state.settings.reviews)}`;
}

// Add a gallery piece to the customer's request form with its known print time and grams.
// `colors` ({ partId: colorKey }) comes from the design's color ideas.
function requestGalleryItem(id, colors) {
  const g = state.gallery.find(x => x.id === id && x.published);
  if (!g) return;
  if (g.preorder && !preorderLeadOk()) { openWork(id); setTimeout(() => document.getElementById('preorder-name')?.focus(), 50); return; }
  const opts0 = (state.designOpts || {})[id];
  const accs = accessoryPicks(g, opts0);
  const skipMain = !!(opts0 && opts0.skipMain && accs.length);
  if (opts0 && opts0.skipMain && !accs.length) { showAlert('acc-err', `Pick at least one accessory, or untick "accessories only" to order the ${g.title}.`, 'error'); return; }
  const item = { ...blankItem(), ...galleryItemFields(g), mode: 'gallery' };
  if (colors) item.designParts.forEach(p => { if (colors[p.id]) p.colorId = colors[p.id]; });
  applyDesignOpts(item, (state.designOpts || {})[id]);
  if ((g.versions || []).length && !(state.designOpts || {})[id]) applyVersion(item, g, '');
  if ((g.editions || []).length && !(state.designOpts || {})[id]) applyEdition(item, g, '');
  applyPartColors(item);
  state.galleryOpen = '';
  setDesignUrl('');
  const first = state.draftItems[0];
  const firstIsEmpty = state.draftItems.length === 1 && first && !first.name && !first.link && !first.notes;
  const adds = [];
  if (!skipMain) adds.push(item);
  const pk = !skipMain && item.needsPack && !state.draftItems.some(x => x.packFor === g.id) ? packItemFor(g) : null;
  if (pk) adds.push(pk);
  accs.forEach(a => adds.push(accessoryItemFor(g, a.design, a.qty)));
  if (firstIsEmpty) state.draftItems.splice(0, 1, ...adds);
  else state.draftItems.push(...adds);
  state.clientTab = 'submit';
  render();
  showAlert('submit-ok', `Added ${skipMain ? 'your accessories' : `"${g.title}"` + (accs.length ? ' and your accessories' : '')} to your request. Add your name and email, then submit.`, 'success');
  document.getElementById('submit-ok')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (state.draftItems.length === 1 && shipNoteWanted()) showShipCombine();
}

function blankGalleryForm() {
  return { id: `g${Date.now()}`, title: '', description: '', photos: '', videos: '', parts: [], filType: 'white', hours: '', minutes: '', grams: '', price: '', published: true };
}

function setGalleryFormColor(value) {
  const f = state.galleryForm || (state.galleryForm = blankGalleryForm());
  f.colorId = state.settings.colors.some(c => c.id === value) ? value : '';
  updateGalleryForm('filType', calcPart(value).filType);
}
function renderGalleryFormPrice() {
  const f = state.galleryForm || blankGalleryForm();
  const set = parseFloat(f.price);
  if (set > 0) return `<div class="price-big">$${set.toFixed(2)}</div><div class="field-help">Your set price per item${(f.parts || []).some(p => p.optional && Number(p.price) > 0) ? ', plus any add-ons a customer picks' : ''}. Customers see just this price, with no calculation and no "automated estimate" label.</div>`;
  const parts = cleanDesignParts(f.parts);
  const g = { id: f.id, title: f.title, price: 0, minutes: totalPrintMinutes(f.hours, f.minutes), filType: f.filType, colorId: f.colorId || '', parts,
    grams: parseFloat(f.grams) || parts.filter(p => !p.optional).reduce((s, p) => s + (p.grams || 0), 0) || null, photos: [] };
  const price = designEstimate(g);
  if (price === null) return `<div class="field-help">Enter print time and grams (or parts with grams) to see the price customers will see.</div>`;
  const item = designEstimateItem(g);
  return `<div class="price-big">$${price.toFixed(2)}</div><div class="field-help">What customers see per item before they change any colors (${fmtTime(g.minutes)}, ${esc(filamentLabel(item))}), with each color's own price per gram. Same pricing as quotes.</div>
    ${renderColorLines(item, item.grams, currentRules())}`;
}

function updateGalleryForm(field, value) {
  if (!state.galleryForm) state.galleryForm = blankGalleryForm();
  state.galleryForm[field] = value;
  const priceEl = document.getElementById('gallery-form-price');
  if (priceEl) priceEl.innerHTML = renderGalleryFormPrice();
  if (field === 'photos' || field === 'realPhotos') {
    const el = document.getElementById(field === 'photos' ? 'gallery-form-photos' : 'gallery-form-realPhotos');
    if (el) el.innerHTML = renderPhotoLinks(parseImageLinks(value));
  }
}

function renderOwnerGalleryPage() {
  if (!state.galleryForm) state.galleryForm = blankGalleryForm();
  const f = state.galleryForm;
  const editing = state.gallery.some(x => x.id === f.id);
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
        </div>
        <div><h2 class="section-title">Gallery</h2><div class="section-sub">Show finished work with prices on the "${esc(galleryName())}" tab</div></div>
      </div>
      <div class="owner-page-meta">${state.gallery.filter(g => g.published).length} shown · ${state.gallery.filter(g => !g.published).length} hidden</div>
    </div>
    ${renderColorIdeasInbox()}
    ${state.rackDone ? `<div class="alert success" style="display:block;">${esc(state.rackDone)}</div>` : ''}
    ${state.galleryError ? `<div class="alert error" style="display:block;">Couldn't load the gallery. If you haven't yet, run supabase/gallery.sql in the Supabase SQL Editor.</div>` : ''}
    <div class="card">
      <h3 class="card-title">${editing ? 'Edit Item' : 'Add Item'}</h3>
      ${renderVersionQuick(f)}
      ${f.tab >= 0 && (f.versions || [])[f.tab] ? renderVersionPage(f) : `
      <div class="form-cols">
      <div class="form-col"><h4 class="sub-title jump-title">Name and write-up</h4>
      <div class="field"><label>Title</label><input type="text" id="gallery-title" value="${esc(f.title)}" placeholder="Articulated dragon" oninput="updateGalleryForm('title', this.value)" /></div>
      <div class="field"><label>Write-up</label>
        <div class="field-help">Tell the story: what it was for, how you designed it, size, colors, anything interesting. Leave a blank line between paragraphs. The first sentence or two show on the card.</div>
        <textarea id="gallery-desc" style="min-height:96px;" placeholder="This started as a request for..." oninput="updateGalleryForm('description', this.value)">${esc(f.description)}</textarea>
      </div>
      </div>
      <div class="form-col"><h4 class="sub-title jump-title">Photos and videos</h4>
      ${renderGalleryPhotosField(f)}
      <div class="field"><label for="gallery-videos">YouTube videos (optional)</label>
        <div class="field-help">Paste YouTube links, one per line (up to 5; "Unlisted" videos work). They play on this design's page, under the photos. They're never used as the design's picture: tiles, cards and shared links always use your photos.</div>
        <textarea id="gallery-videos" placeholder="https://youtu.be/..." style="min-height:52px;" oninput="updateGalleryForm('videos', this.value)">${esc(f.videos || '')}</textarea>
      </div>
      </div></div>
      ${renderDesignPartsForm(f)}
      ${renderColorMapForm(f)}
      <div class="form-cols"><div class="form-col"><h4 class="sub-title jump-title">Print time, weight and price</h4>
      <div class="gallery-form-grid">
        <div class="field"><label>Color</label>
          <select id="gallery-fil" onchange="setGalleryFormColor(this.value)">${calcColorOptions(f.colorId || f.filType)}</select>
        </div>
        <div class="field"><label>Hours</label><input type="number" id="gallery-hours" min="0" step="1" value="${esc(f.hours)}" placeholder="2" oninput="updateGalleryForm('hours', this.value)" /></div>
        <div class="field"><label>Minutes</label><input type="number" id="gallery-mins" min="0" max="59" step="1" value="${esc(f.minutes)}" placeholder="30" oninput="updateGalleryForm('minutes', this.value)" /></div>
        <div class="field"><label>Filament (g)</label><input type="number" id="gallery-grams" min="0" step="0.1" value="${esc(f.grams)}" placeholder="85.4" oninput="updateGalleryForm('grams', this.value)" /></div>
      </div>
      <div class="field" style="max-width:260px;margin-top:12px;">
        <label for="gallery-price">Set price, $ each (optional)</label>
        <input type="number" id="gallery-price" min="0" step="0.01" value="${esc(f.price || '')}" placeholder="Use the estimate" oninput="updateGalleryForm('price', this.value)" />
        <div class="field-help">Replaces the automated estimate. Leave blank to use print time and grams.</div>
      </div>
      ${renderFlatFeeField(f)}
      ${renderShowColorsField(f)}
      ${renderSizeFields(f)}
      </div>
      <div class="form-col">
      <h4 class="sub-title jump-title">Pre-order, accessories, versions and editions</h4>
      ${renderDesignOptions(f)}
      </div></div>
      ${renderVersionSections(f)}
      `}
      <h4 class="sub-title jump-title">Show and save</h4>
      <label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:12px 0;">
        <input type="checkbox" id="gallery-published" ${f.published ? 'checked' : ''} onchange="updateGalleryForm('published', this.checked)" style="width:auto;" /> Show on the ${esc(galleryName())} tab
      </label>
      <div class="price-preview-box" id="gallery-form-price">${renderGalleryFormPrice()}</div>
      ${editing ? renderDesignHistory(f) : ''}
      <div class="alert error" id="gallery-err"></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px;">
        <button class="btn-sm" type="button" id="gallery-save" onclick="saveGalleryItem()">${editing ? 'Save Changes' : 'Add to Gallery'}</button>
        ${editing ? `<button class="btn-sm" type="button" onclick="state.galleryForm = null; render();">Cancel</button>` : ''}
      </div>
    </div>
    ${state.gallery.length ? `<div class="gallery-grid">${state.gallery.map(g => {
      const price = galleryPrice(g);
      return `<div class="gallery-card ${g.published ? '' : 'hidden-item'}">
        ${renderGalleryPhoto(g)}
        <div class="gallery-body">
          <div class="gallery-title">${esc(g.title || 'Untitled')}${lowStockDesignNote(g)}${g.published ? '' : ' <span class="gallery-meta">(hidden)</span>'}${g.preorder ? ' <span class="preorder-badge">Pre-order</span>' : ''}${(g.accessories || []).length ? ` <span class="gallery-meta">${g.accessories.length} accessor${g.accessories.length === 1 ? 'y' : 'ies'}</span>` : ''}${isAccessory(g) ? ` <span class="gallery-meta">Accessory of ${esc((state.gallery.find(m => (m.accessories || []).includes(g.id)) || {}).title || 'another design')}</span>` : ''}</div>
          ${price !== null ? `<div class="gallery-price">$${price.toFixed(2)}</div>` : '<div class="gallery-meta">No price yet: add time and grams</div>'}
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn-sm" type="button" onclick="editGalleryItem('${esc(g.id)}')">Edit</button>
            ${isAccessory(g) ? '' : `<button class="btn-sm" type="button" onclick="editGalleryItemOpt('${esc(g.id)}', 'accessories')">Add accessories</button>`}
            ${isAccessory(g) ? '' : `<button class="btn-sm" type="button" onclick="openSetupSave('${esc(g.id)}')">Save as set-up</button>`}
            ${g.published ? `<button class="btn-sm" type="button" onclick="copyDesignLink('${esc(g.id)}', this)">Copy link</button>` : ''}
            <button class="btn-sm" type="button" onclick="toggleGalleryItem('${esc(g.id)}')">${g.published ? 'Hide' : 'Show'}</button>
            <button class="btn-sm danger" type="button" onclick="deleteGalleryItem('${esc(g.id)}')">Delete</button>
          </div>
        </div>
      </div>`;
    }).join('')}</div>` : (state.galleryLoaded && !state.galleryError ? `<div class="empty-state"><div class="empty-state-text">No gallery items yet</div><div class="empty-state-sub">Add your first finished project above.</div></div>` : '')}
    ${renderDesignFolds()}`;
}

function editGalleryItem(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return;
  state.cmJoin = [];
  state.galleryOpt = '';
  phoneFoldStart(g.parts, g.colorMap);
  state.galleryForm = {
    id: g.id, title: g.title, description: g.description, photos: g.ownPhotos.join('\n'), realPhotos: (g.realPhotos || []).join('\n'), dimH: g.dims && g.dims.h ? String(g.dims.h) : '', dimW: g.dims && g.dims.w ? String(g.dims.w) : '', dimD: g.dims && g.dims.d ? String(g.dims.d) : '', dimUnit: (g.dims && g.dims.unit) || 'in', material: g.material || '', sizePhoto: g.sizePhoto || '', filType: g.filType, colorId: g.colorId,
    hours: g.minutes ? String(Math.floor(g.minutes / 60)) : '', minutes: g.minutes ? String(Math.round(g.minutes % 60)) : '',
    grams: g.grams ? String(g.grams) : '', price: g.price ? String(g.price) : '', published: g.published,
    videos: g.videos.map(id => `https://youtu.be/${id}`).join('\n'),
    parts: g.parts.map(p => ({ ...p, grams: p.grams ? String(p.grams) : '' })),
    colorMap: g.colorMap ? JSON.parse(JSON.stringify(g.colorMap)) : null, flatFee: g.flatFee > 0 ? String(g.flatFee) : '', showColors: (g.showColors || []).slice(), preorder: g.preorder, preorderReady: g.preorderReady, versions: g.versions.map(v => ({ ...v, parts: v.parts ? v.parts.map(p => ({ ...p, grams: p.grams ? String(p.grams) : '', allowed: (p.allowed || []).slice() })) : null, accessories: Array.isArray(v.accessories) ? v.accessories.slice() : null, colorMap: v.colorMap ? JSON.parse(JSON.stringify(v.colorMap)) : null })), packId: g.packId, accessories: (g.accessories || []).slice(), editions: g.editions.map(e => ({ ...e, merge: { ...e.merge } })), contrast: g.contrast, colorFeeIncluded: g.colorFeeIncluded
  };
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// The saved shape of a design (a gallery_items row).
function galleryRowOf(g) {
  return { id: g.id, published: g.published, sort_order: g.sortOrder || 0, created_at: g.createdAt || new Date().toISOString(),
    data: { title: g.title, description: g.description, photos: g.ownPhotos || g.photos || [], realPhotos: g.realPhotos || [], dims: g.dims || null, material: g.material || '', sizePhoto: g.sizePhoto || '', filType: g.filType, colorId: g.colorId || '', minutes: g.minutes, grams: g.grams, price: g.price || null, videos: g.videos || [], parts: g.parts || [], colorMap: g.colorMap || null, preorder: !!g.preorder, preorderReady: g.preorderReady || '', versions: g.versions || [], packId: g.packId || '', accessories: g.accessories || [], editions: g.editions || [], contrast: g.contrast || [], colorFeeIncluded: !!g.colorFeeIncluded, flatFee: g.flatFee || 0, showColors: g.showColors || [] } };
}
async function writeGalleryItem(g) {
  if (previewActive()) {
    const rows = previewData().gallery, row = galleryRowOf(g), at = rows.findIndex(x => x.id === row.id);
    if (at >= 0) rows[at] = { ...row, created_at: rows[at].created_at || row.created_at }; else rows.push(row);
    await savePreview();
    return;
  }
  const row = galleryRowOf(g);
  await supaFetch('/gallery_items', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ id: row.id, published: row.published, sort_order: row.sort_order, data: row.data })
  });
}

async function saveGalleryItem() {
  const f = state.galleryForm || blankGalleryForm();
  if (!f.title.trim()) { showAlert('gallery-err', 'Please add a title.', 'error'); return; }
  const verTab = f.tab >= 0 ? f.tab : -1;
  if (verTab >= 0) openVersionTab(-1, true);   // a version tab holds that version's parts and picture: put them back before saving
  const existing = state.gallery.find(x => x.id === f.id);
  // A YouTube link pasted with the photos is a video, not a photo.
  const photoLines = String(f.photos || '').split(/[\s,]+/);
  const videos = parseVideoLinks([f.videos || '', ...photoLines.filter(isYoutubeLink)].join('\n'));
  const badVideos = String(f.videos || '').split(/[\s,]+/).filter(t => t && !youtubeId(t));
  if (badVideos.length) { if (verTab >= 0) openVersionTab(verTab, true); showAlert('gallery-err', `This isn't a YouTube link: ${badVideos[0]}`, 'error'); return; }
  const item = cleanGalleryItem({
    id: f.id,
    published: f.published,
    sort_order: existing ? existing.sortOrder : 0,
    data: { title: f.title.trim(), description: f.description.trim(), photos: parseImageLinks(photoLines.filter(l => !isYoutubeLink(l)).join('\n')), realPhotos: parseImageLinks(f.realPhotos || '').slice(0, 5), dims: { h: f.dimH, w: f.dimW, d: f.dimD, unit: f.dimUnit }, material: f.material || '', sizePhoto: f.sizePhoto || '', videos, parts: f.parts || [], colorMap: f.colorMap || null, filType: f.filType, colorId: f.colorId || '', preorder: !!f.preorder, preorderReady: String(f.preorderReady || '').trim(), versions: f.versions || [], packId: f.packId || '', accessories: f.accessories || [], editions: (f.editions || []).map(e => ({ ...e, merge: e.mergeText !== undefined ? parseMerge(e.mergeText) : e.merge })), contrast: f.contrastText !== undefined ? f.contrastText.split(';').map(s => s.split('/').map(x => x.trim())) : f.contrast || [], colorFeeIncluded: !!f.colorFeeIncluded, showColors: (f.showColors || []).slice(), flatFee: Math.max(0, Number(f.flatFee) || 0),
      minutes: totalPrintMinutes(f.hours, f.minutes), price: parseFloat(f.price) || null,
      // No total grams typed: the parts' grams add up to it.
      grams: parseFloat(f.grams) || (f.parts || []).filter(p => !p.optional).reduce((s, p) => s + (Number(p.grams) || 0), 0) || null }
  });
  const btn = document.getElementById('gallery-save');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  try {
    pushDesignHistory(existing);
    await writeGalleryItem(item);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = existing ? 'Save Changes' : 'Add to Gallery'; }
    showAlert('gallery-err', "Couldn't save. If you were logged out, log in again and retry.", 'error');
    if (verTab >= 0) openVersionTab(verTab, true);
    return;
  }
  const y = window.scrollY, opt = state.galleryOpt;
  await loadGallery();
  if (state.wiz) { state.galleryForm = null; render(); return; }
  // Saved: stay on the page with the form still open so work can continue (a new design becomes an edit of itself).
  editGalleryItem(item.id);
  if (state.galleryForm) state.galleryOpt = opt;
  if (verTab >= 0 && state.galleryForm && (state.galleryForm.versions || [])[verTab]) openVersionTab(verTab, true);
  render();
  window.scrollTo(0, y);
  softNote(existing ? 'Saved. You can keep working.' : 'Added to the gallery. You can keep working on it.');
}

async function toggleGalleryItem(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return;
  try {
    await writeGalleryItem({ ...g, published: !g.published });
  } catch (e) {
    alert("Couldn't save this change. If you were logged out, log in again and retry.");
  }
  await loadGallery();
  render();
}

// ── GALLERY PHOTO UPLOADS (Supabase Storage bucket "gallery", see supabase/gallery.sql) ──
const GALLERY_BUCKET = 'gallery';
const GALLERY_PUBLIC_PREFIX = `${SUPA_URL}/storage/v1/object/public/${GALLERY_BUCKET}/`;
const THUMB_SIDE = 640;

// Uploaded photos get a small "-thumb.jpg" copy for tiles and cards; other links have no thumbnail.
function thumbUrl(url) {
  return String(url).startsWith(GALLERY_PUBLIC_PREFIX) && /\.jpg$/i.test(url) && !/-thumb\.jpg$/i.test(url)
    ? url.replace(/\.jpg$/i, '-thumb.jpg') : url;
}

// Shrink photos before uploading so they load fast and stay well inside the free storage limit.
async function resizePhoto(file, maxSide = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unsupported image'));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function uploadGalleryPhotos(files, field = 'photos') {
  const f = state.galleryForm;
  const status = document.getElementById(field === 'photos' ? 'gallery-upload-status' : `gallery-upload-status-${field}`);
  const token = getOwnerToken();
  if (!f || !token) { if (status) status.textContent = 'Please log in again to upload.'; return; }
  const current = parseImageLinks(f[field]);
  const list = [...files].slice(0, Math.max(0, 5 - current.length));
  if (!list.length) { if (status) status.textContent = 'This item already has 5 photos.'; return; }
  const added = [];
  for (let n = 0; n < list.length; n++) {
    if (status) status.textContent = `Uploading ${n + 1} of ${list.length}...`;
    try {
      const blob = await resizePhoto(list[n]);
      const thumb = await resizePhoto(list[n], THUMB_SIDE);
      if (!blob || !thumb) throw new Error('resize failed');
      const path = `${f.id}/${field === 'photos' ? '' : 'real-'}${Date.now()}-${n}.jpg`;
      await uploadStoredPhoto(path, blob, token);
      await uploadStoredPhoto(path.replace(/\.jpg$/, '-thumb.jpg'), thumb, token);
      added.push(GALLERY_PUBLIC_PREFIX + path);
    } catch (e) {
      console.error('Photo upload error:', e);
      if (status) status.textContent = /unsupported/.test(e.message)
        ? `"${list[n].name}" isn't a format this browser can read. Try a JPG or PNG.`
        : "Couldn't upload. Check that supabase/gallery.sql has been run, and that you're logged in.";
      break;
    }
  }
  if (added.length) {
    f[field] = current.concat(added).join('\n');
    const area = document.getElementById(field === 'photos' ? 'gallery-photos' : `gallery-${field}`);
    if (area) area.value = f[field];
    updateGalleryForm(field, f[field]);
    if (status) status.textContent = `Uploaded ${added.length} photo${added.length === 1 ? '' : 's'}. Remember to save.`;
  }
}

async function uploadStoredPhoto(path, blob, token, upsert = false, type = 'image/jpeg') {
  const res = await fetch(`${SUPA_URL}/storage/v1/object/${GALLERY_BUCKET}/${path}`, {
    method: 'POST',
    headers: { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${token}`, 'Content-Type': type, 'x-upsert': upsert ? 'true' : 'false' },
    body: blob
  });
  if (!res.ok) throw new Error(`upload ${res.status}`);
}

// Make thumbnails for photos uploaded before thumbnails existed. Runs quietly when the owner opens Gallery.
let thumbBackfillDone = false;
async function backfillThumbnails() {
  const token = getOwnerToken();
  if (thumbBackfillDone || !token) return;
  thumbBackfillDone = true;
  const urls = [...new Set(state.gallery.flatMap(g => g.photos))].filter(u => thumbUrl(u) !== u);
  for (const url of urls) {
    try {
      const head = await fetch(thumbUrl(url), { method: 'HEAD', cache: 'no-store' });
      if (head.ok) continue;
      const full = await fetch(url);
      if (!full.ok) continue;
      const thumb = await resizePhoto(await full.blob(), THUMB_SIDE);
      if (thumb) await uploadStoredPhoto(thumbUrl(url).slice(GALLERY_PUBLIC_PREFIX.length), thumb, token, true);
    } catch (e) {
      console.error('Thumbnail backfill error:', e);
    }
  }
}

async function deleteStoredPhotos(urls) {
  const stored = cleanImageLinks(urls).filter(u => u.startsWith(GALLERY_PUBLIC_PREFIX));
  const prefixes = stored.concat(stored.map(thumbUrl).filter(u => !stored.includes(u))).map(u => u.slice(GALLERY_PUBLIC_PREFIX.length));
  if (!prefixes.length) return;
  try {
    await fetch(`${SUPA_URL}/storage/v1/object/${GALLERY_BUCKET}`, {
      method: 'DELETE',
      headers: { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${getOwnerToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes })
    });
  } catch (e) {
    console.error('Photo cleanup error:', e);
  }
}

async function deleteGalleryItem(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g || !confirm(`Delete "${g.title || 'this item'}" from the gallery? This cannot be undone.`)) return;
  try {
    if (previewActive()) { const pv = previewData(); pv.gallery = pv.gallery.filter(x => x.id !== id); await savePreview(); }
    else {
      await supaFetch(`/gallery_items?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      await deleteStoredPhotos(g.photos.concat(g.parts.map(p => p.photo).filter(Boolean)));
    }
  } catch (e) {
    alert("Couldn't delete it. If you were logged out, log in again and retry.");
  }
  await loadGallery();
  render();
}

// ── NOTIFICATIONS ─────────────────────────────────────────────────────────
// The feed is derived from order data (phaseHistory, createdAt); read state and
// preferences live in this browser only.
const NOTIF_PAGE_OPENED_AT = Date.now();
const NOTIF_UNREAD_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

function loadJsonPref(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
}
function saveJsonPref(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

function notifScope() {
  return state.view === 'owner' && state.ownerUnlocked ? 'owner' : 'client';
}

function buildNotifications() {
  const scope = notifScope();
  const read = new Set(loadJsonPref(NOTIF_READ_KEY, {})[scope] || []);
  const list = [];
  if (scope === 'owner') {
    state.batches.forEach(b => {
      if (isTimedOut(b)) return;
      const n = b.items.length;
      list.push({ id: `new-${b.id}`, batchId: b.id, at: b.createdAt,
        title: `New request from ${b.clientName || 'a customer'}`,
        body: `${n} item${n === 1 ? '' : 's'}: ${orderTitle(b)}` });
      if (b.customerApprovedAt) list.push({ id: `approved-${b.id}-${b.customerApprovedAt}`, batchId: b.id, at: b.customerApprovedAt,
        title: `${b.clientName || 'A customer'} approved their quote`,
        body: `Ready for you to confirm: ${orderTitle(b)}` });
    });
    list.push(...colorIdeaNotifications(), ...lowStockNotifications(), ...inboxNotifications());
  } else {
    if (!state.tokens.length) return [];
    state.batches.forEach(b => {
      const history = { estimate: b.createdAt, ...(b.phaseHistory || {}) };
      ORDER_PHASES.forEach(p => {
        if (!history[p.id]) return;
        list.push({ id: `${b.id}-${p.id}`, batchId: b.id, at: history[p.id],
          title: `${esc(t('step_' + p.id))}: ${orderTitle(b)}`,
          body: esc(t('stepInfo_' + p.id)) });
      });
    });
  }
  return list
    .filter(n => n.at)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 50)
    .map(n => ({ ...n, unread: !read.has(n.id) && Date.now() - Date.parse(n.at) < NOTIF_UNREAD_WINDOW_MS }));
}

function markNotifsRead(ids) {
  const scope = notifScope();
  const all = loadJsonPref(NOTIF_READ_KEY, {});
  all[scope] = [...new Set([...(all[scope] || []), ...ids])].slice(-500);
  saveJsonPref(NOTIF_READ_KEY, all);
}

function notifTimeAgo(iso) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function browserAlertsSupported() {
  return typeof window.Notification === 'function';
}

function browserAlertsOn() {
  return browserAlertsSupported() && Notification.permission === 'granted' && !!loadJsonPref(NOTIF_PREFS_KEY, {}).alerts;
}

function renderNotifPanel(items, unread) {
  let footer;
  if (!browserAlertsSupported()) footer = `<span>Browser alerts aren't supported on this device.</span>`;
  else if (Notification.permission === 'denied') footer = `<span>Browser alerts are blocked in your browser settings.</span>`;
  else footer = `<span>${browserAlertsOn() ? 'Browser alerts are on.' : 'Get a pop-up when something changes.'}</span>
    <button type="button" onclick="toggleBrowserAlerts()">${browserAlertsOn() ? 'Turn off' : 'Turn on alerts'}</button>`;
  const empty = notifScope() === 'client' && !state.tokens.length
    ? 'Open the link in one of my emails to see updates on your orders here.'
    : "You're all caught up. Updates will show up here.";
  return `<div class="notif-panel" role="dialog" aria-label="Notifications">
    <div class="notif-head"><span>Notifications</span>${unread ? `<button type="button" onclick="markAllNotifsRead()">Mark all read</button>` : ''}</div>
    ${items.length ? items.map(n => `
      <button type="button" class="notif-item ${n.unread ? 'unread' : ''}" onclick="openNotif('${esc(n.id)}', '${esc(n.batchId)}')">
        <div class="notif-title">${esc(n.title)}</div>
        <div class="notif-body">${esc(n.body)}</div>
        <div class="notif-time">${notifTimeAgo(n.at)}</div>
      </button>`).join('') : `<div class="notif-empty">${empty}</div>`}
    <div class="notif-foot">${footer}</div>
  </div>`;
}

function renderNotifBell() {
  const items = buildNotifications();
  const unread = items.filter(n => n.unread).length;
  document.title = `${unread ? `(${unread}) ` : ''}SoloPrint — 3D Print Quote Request`;
  return `<div class="notif-wrap" id="notif-wrap">
    <button class="notif-bell" type="button" aria-label="Notifications${unread ? ` (${unread} unread)` : ''}" onclick="toggleNotifPanel()">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
      ${unread ? `<span class="notif-count">${unread > 9 ? '9+' : unread}</span>` : ''}
    </button>
    ${state.notifOpen ? renderNotifPanel(items, unread) : ''}
  </div>`;
}

function updateNotifBell() {
  const el = document.getElementById('notif-wrap');
  if (el) el.outerHTML = renderNotifBell();
}

function toggleNotifPanel() {
  state.notifOpen = !state.notifOpen;
  updateNotifBell();
}

function markAllNotifsRead() {
  markNotifsRead(buildNotifications().map(n => n.id));
  updateNotifBell();
}

function openNotif(id, batchId) {
  markNotifsRead([id]);
  state.notifOpen = false;
  if (notifScope() === 'owner' && /^(idea|low|review|lead)-/.test(id)) { setOwnerTab('inbox'); return; }
  if (notifScope() === 'owner') { focusOwnerOrder(batchId); return; }
  state.clientTab = 'jobs';
  render();
  const card = document.getElementById(`order-${batchId}`);
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function toggleBrowserAlerts() {
  const prefs = loadJsonPref(NOTIF_PREFS_KEY, {});
  if (browserAlertsOn()) {
    prefs.alerts = false;
  } else {
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    prefs.alerts = permission === 'granted';
  }
  saveJsonPref(NOTIF_PREFS_KEY, prefs);
  updateNotifBell();
}

// Pop up a browser alert for updates that arrive while the page is open.
function sendBrowserAlerts() {
  if (!browserAlertsOn()) return;
  const alerted = new Set(loadJsonPref(NOTIF_ALERTED_KEY, []));
  const fresh = buildNotifications().filter(n => n.unread && !alerted.has(n.id) && Date.parse(n.at) > NOTIF_PAGE_OPENED_AT);
  fresh.forEach(n => {
    try {
      const alert = new Notification(n.title, { body: n.body, tag: n.id });
      alert.onclick = () => { window.focus(); openNotif(n.id, n.batchId); };
    } catch (e) {}
    alerted.add(n.id);
  });
  if (fresh.length) saveJsonPref(NOTIF_ALERTED_KEY, [...alerted].slice(-500));
}

document.addEventListener('click', e => {
  if (state.notifOpen && !e.target.closest('.notif-wrap')) {
    state.notifOpen = false;
    updateNotifBell();
  }
});

// Check for order updates every minute so the tracker and notifications stay current.
setInterval(async () => {
  const scope = notifScope();
  if (state.loading || (state.view === 'owner' && !state.ownerUnlocked)) return;
  if (scope === 'client' && !state.tokens.length) return;
  if (document.hidden && !browserAlertsOn()) return;
  const before = JSON.stringify(state.batches);
  await loadBatches(scope === 'client');
  sendBrowserAlerts();
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  // Only the customer tracker re-renders; owner pages hold unsaved form values in the DOM.
  if (JSON.stringify(state.batches) !== before && scope === 'client' && state.clientTab === 'jobs' && !typing && !state.notifOpen) render();
  else updateNotifBell();
}, 60 * 1000);

function clearMyRequestsLookup() {
  state.historyEmail = '';
  state.tokens = [];
  state.batches = [];
  state.messages = [];
  persistOrderKeys();
  render();
}

// The private link to an order, as a customer would get in an email.
function orderLinkFor(b) {
  return b && ORDER_KEY.test(String(b.accessToken || '')) ? `${location.origin}/?o=${b.accessToken}` : `${location.origin}/?links=${encodeURIComponent((b && b.clientEmail) || '')}`;
}

// ── EMAIL LINKS (magic link / password reset) ─────────────────────────────
// Supabase sends the owner back to this page with the session in the URL fragment
// (#access_token=...&type=magiclink|recovery). Finish the login and, for resets, ask for a new password.
// Links in emails (?o=<private key>) open that order, and the key is remembered on this device. The key alone says which order,
// so nothing else is in the link (&review=1 opens the review form). Older links (?order=<key>#order-<id>) still work.
// A link with only an email (the oldest kind, ?requests=email) opens nothing: it offers to email a fresh link instead.
function handleRequestsLink() {
  const params = new URLSearchParams(location.search);
  const key = String(params.get('o') || params.get('order') || '').trim();
  const email = String(params.get('links') || params.get('requests') || '').trim().toLowerCase();
  const hasKey = ORDER_KEY.test(key), hasEmail = email.includes('@') && email.length <= 200;
  if (!hasKey && !hasEmail) return '';
  const legacyId = (String(location.hash).match(/^#order-([A-Za-z0-9_-]{1,64})$/) || [])[1] || '';
  const review = String(params.get('review') || '');
  if (review) state.pendingReview = /^[A-Za-z0-9_-]{1,64}$/.test(review) && review !== '1' ? review : true;
  if (hasKey) addOrderKey(key);
  else { state.linksEmail = email; state.linksNote = 'old'; }
  ['o', 'order', 'links', 'requests', 'review'].forEach(k => params.delete(k));
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : ''));   // keeps the key out of the address bar
  state.view = 'client';
  state.clientTab = 'jobs';
  return hasKey ? { key, legacyId } : '';
}

// Links in emails to you (?admin=<order number>) open that order in owner mode. They grant nothing: you still log in.
function handleOwnerLink() {
  const params = new URLSearchParams(location.search);
  const id = String(params.get('admin') || '').trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return;
  params.delete('admin');
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : ''));
  state.pendingOwnerOrder = id;
  state.view = 'owner';
}
// Once you're logged in, shows the order a link from your email pointed to (older ones are fetched if they aren't loaded).
async function showPendingOwnerOrder() {
  const id = state.pendingOwnerOrder;
  if (!id || !state.ownerUnlocked) return;
  state.pendingOwnerOrder = '';
  if (!state.batches.some(b => b.id === id) && !state.ownerHistoryAll) { state.ownerHistoryAll = true; await loadBatches(); }
  focusOwnerOrder(id);
  const el = document.getElementById(`order-${id}`);
  if (el) el.classList.add('flash');
}

function handleAuthRedirect() {
  const params = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  if (!params.has('access_token') && !params.has('error') && !params.has('error_description')) return;
  history.replaceState(null, '', location.pathname + location.search);
  state.view = 'owner';
  if (!params.has('access_token')) {
    state.authNotice = params.get('error_code') === 'otp_expired'
      ? 'That email link has expired or was already used. Request a new one below.'
      : `That email link didn't work (${params.get('error_description') || params.get('error') || 'unknown error'}). Request a new one below.`;
    return;
  }
  persistOwnerSession({ access_token: params.get('access_token'), expires_in: params.get('expires_in') });
  state.ownerUnlocked = true;
  state.ownerTab = 'dashboard';
  state.showPasswordForm = params.get('type') === 'recovery';
}

function authRedirectUrl() {
  return location.origin && location.origin !== 'null' ? location.origin + location.pathname : '';
}

async function sendOwnerAuthEmail(kind) {
  const email = (document.getElementById('owner-email') || { value: OWNER_EMAIL }).value.trim();
  if (!email) { showAlert('pw-err', 'Enter your email first.', 'error'); return; }
  const redirect = authRedirectUrl();
  const query = redirect ? `?redirect_to=${encodeURIComponent(redirect)}` : '';
  const path = kind === 'recover' ? '/auth/v1/recover' : '/auth/v1/otp';
  const body = kind === 'recover' ? { email } : { email, create_user: false };
  try {
    const res = await fetch(`${SUPA_URL}${path}${query}`, {
      method: 'POST',
      headers: { 'apikey': SUPA_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (res.status === 429) throw new Error('Supabase only sends a few login emails per hour, and that limit has been reached. Try again in about an hour, or log in with your password and use Change password on the dashboard.');
    if (!res.ok) throw new Error("Couldn't send the email. Try again in a moment.");
    const pwErr = document.getElementById('pw-err');
    if (pwErr) pwErr.style.display = 'none';
    showAlert('pw-ok', kind === 'recover'
      ? `If ${email} has an owner account, a password reset link is on its way. Open it on this device.`
      : `If ${email} has an owner account, a login link is on its way. Open it on this device.`, 'success');
  } catch (e) {
    showAlert('pw-err', e.message, 'error');
  }
}

function renderSetPasswordCard(inTab) {
  return `<div class="card">
    <h3 class="card-title">Set a new password</h3>
    <div class="security-tips">
      <strong>Keeping your owner login safe</strong>
      <ul>
        <li>Use a password only for SoloPrint, at least 12 characters. Three or four random words works well (like <em>copper-lantern-seven-pickle</em>).</li>
        <li>Let your phone or a password manager make and remember it. Don't reuse your Gmail or Venmo password.</li>
        <li>Turn on 2-step verification for the Gmail account that gets your login emails. Anyone who can open that inbox can reset this password.</li>
        <li>Only tick "Keep me logged in" on your own devices. Lost a phone or used a shared computer? Press "Log out everywhere" below.</li>
        <li>Never type this password into a link someone sent you. SoloPrint will never ask for it by email or message.</li>
      </ul>
    </div>
    <div class="row2">
      <div class="field"><label>New password</label><input type="password" id="new-pw" autocomplete="new-password" placeholder="At least 12 characters" /></div>
      <div class="field"><label>Repeat it</label><input type="password" id="new-pw2" autocomplete="new-password" /></div>
    </div>
    <div class="alert error" id="new-pw-err"></div>
    <div class="alert success" id="new-pw-ok"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button class="btn-sm" type="button" id="new-pw-btn" onclick="saveNewPassword()">Save password</button>
      ${inTab ? '' : '<button class="btn-sm" type="button" onclick="state.showPasswordForm = false; render();">Not now</button>'}
      <button class="btn-sm danger" type="button" onclick="logoutEverywhere()">Log out everywhere</button>
    </div>
  </div>`;
}

// Returns a plain-words problem with a proposed owner password, or '' when it is fine.
function weakPasswordReason(pw) {
  if (pw.length < 12) return 'Use at least 12 characters. A few random words in a row is easiest to remember.';
  const lower = pw.toLowerCase();
  const common = ['password', 'passw0rd', 'qwerty', 'letmein', '123456', 'abcdef', 'iloveyou', 'welcome', 'admin', 'soloprint', '3dprint'];
  if (common.some(w => lower.includes(w))) return "That password has an easy-to-guess part (like 'password', 'qwerty', numbers in a row or the shop name). Pick something else.";
  if (new Set(lower).size < 6) return 'That password repeats the same few characters. Mix it up more.';
  const local = String(OWNER_EMAIL || '').split('@')[0].toLowerCase();
  if (local.length >= 4 && lower.includes(local)) return "Don't put your email name in the password.";
  return '';
}

async function saveNewPassword() {
  const pw = document.getElementById('new-pw').value;
  const pw2 = document.getElementById('new-pw2').value;
  const weak = weakPasswordReason(pw);
  if (weak) { showAlert('new-pw-err', weak, 'error'); return; }
  if (pw !== pw2) { showAlert('new-pw-err', "The two passwords don't match.", 'error'); return; }
  const btn = document.getElementById('new-pw-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  try {
    const res = await fetch(`${SUPA_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${getOwnerToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.msg || json.error_description || json.message || `Error ${res.status}`);
    document.getElementById('new-pw-err').style.display = 'none';
    showAlert('new-pw-ok', 'Password saved. Use it next time you log in.', 'success');
    setTimeout(() => { state.showPasswordForm = false; render(); }, 1800);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Save password'; }
    showAlert('new-pw-err', `Couldn't save the password: ${e.message}`, 'error');
  }
}

// Owner sign-in goes through Supabase Auth; the database only lets this account read and edit orders.
async function checkPw() {
  const email = (document.getElementById('owner-email') || { value: OWNER_EMAIL }).value.trim();
  const password = document.getElementById('owner-pw').value;
  const btn = document.getElementById('owner-login-btn');
  if (!password) { showAlert('pw-err', 'Please enter your password.', 'error'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Logging in...'; }
  try {
    const res = await fetch(`${SUPA_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'apikey': SUPA_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const session = await res.json().catch(() => ({}));
    if (!res.ok || !session.access_token) throw new Error('login failed');
    persistOwnerSession(session, !!document.getElementById('owner-remember')?.checked);
    state.authNotice = '';
    state.ownerUnlocked = true;
    state.ownerTab = 'dashboard';
    await Promise.all([loadBatches(), loadRemoteLibrary()]);
    render();
    if (state.pendingOwnerOrder) await showPendingOwnerOrder();
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Login'; }
    showAlert('pw-err', 'Incorrect email or password.', 'error');
  }
}

// Ends this login on Supabase too (everywhere = every phone and computer), so a copied token stops working.
function revokeOwnerLogins(scope) {
  const token = getOwnerToken();
  if (!token) return Promise.resolve();
  return fetch(`${SUPA_URL}/auth/v1/logout?scope=${scope}`, {
    method: 'POST', headers: { 'apikey': SUPA_KEY, 'Authorization': `Bearer ${token}` }
  }).catch(() => {});
}

async function logoutEverywhere() {
  if (!confirm('Log out on every phone and computer, including this one? You will need your password again.')) return;
  await revokeOwnerLogins('global');
  logoutOwner(true);
}

function logoutOwner(skipRevoke) {
  if (skipRevoke !== true) revokeOwnerLogins('local');
  try { localStorage.removeItem(OWNER_REMEMBER_KEY); } catch (e) {}
  state.ownerUnlocked = false;
  state.view = 'client';
  clearOwnerSession();
  state.batches = [];
  if (state.tokens.length) loadBatches(true).then(() => render());
  render();
}

function updateDraft(i, field, value) {
  if (!state.draftItems[i]) return;
  state.draftItems[i][field] = value;
  const note = document.getElementById('queue-note');
  if (note && (field === 'notes' || field === 'name' || field === 'link')) note.outerHTML = renderQueueNotice();
  if (field === 'name' || field === 'link') maybeOfferKnownEstimate(i);
  if (field === 'grams' || field === 'qty' || field === 'filType') updateCustomerPricePreview(i);
}

function rerenderPills(i, selected) {
  const el = document.getElementById(`pills-${i}`);
  if (el) el.innerHTML = renderFilamentPills(i, selected);
}

function clearErr(input, errId) {
  input.classList.remove('invalid');
  const el = document.getElementById(errId);
  if (el) el.classList.remove('show');
}

function showFieldErr(inputId, errId) {
  const input = document.getElementById(inputId);
  const err   = document.getElementById(errId);
  if (input) input.classList.add('invalid');
  if (err)   err.classList.add('show');
}

// ── MODEL PREVIEWS ────────────────────────────────────────────────────────
const previewCache = new Map();
const previewTimers = {};

async function fetchModelPreview(url) {
  const key = normalizeModelKey(url);
  if (previewCache.has(key)) return previewCache.get(key);
  const res = await fetch(PREVIEW_API + encodeURIComponent(String(url).trim()));
  if (!res.ok) throw new Error(`Preview error ${res.status}`);
  const json = await res.json();
  const image = json?.data?.image?.url || json?.data?.logo?.url || '';
  const preview = { image: /^https:\/\//i.test(image) ? image : '', title: json?.data?.title || '' };
  previewCache.set(key, preview);
  return preview;
}

function safeImageUrl(url) {
  return /^https:\/\//i.test(String(url || '')) ? url : '';
}

// Printables blocks our lookups, so point the customer to where Printables lists the numbers.
function printablesFilesUrl(link) {
  const m = String(link || '').trim().match(/^https?:\/\/(?:www\.)?printables\.com\/(?:[a-z]{2}\/)?model\/(\d+[A-Za-z0-9-]*)/i);
  return m ? `https://www.printables.com/model/${m[1]}/files` : '';
}

function renderPrintablesHint(item) {
  const filesUrl = printablesFilesUrl(item.link);
  if (!filesUrl) return '';
  return `<div class="lookup-hint">
    <strong>Print time and filament are listed on Printables</strong>
    We can't fill these in automatically for Printables links, but you can usually find them yourself:
    open the model's <a href="${esc(filesUrl)}" target="_blank" rel="noopener noreferrer">Files tab on Printables ↗</a>,
    find a print file (G-code), and copy its print time and weight (g) into Hours, Minutes and Grams below.
    If the model has no print file, leave them blank and we'll estimate it for you.
  </div>`;
}

function renderModelPreview(item) {
  return renderModelPreviewCard(item) + renderPrintablesHint(item);
}

function renderModelPreviewCard(item) {
  if (item.previewLoading) {
    return `<div class="model-preview loading"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" /><div class="model-preview-sub">Loading preview...</div></div>`;
  }
  const img = safeImageUrl(item.previewImage);
  const note = item.estimateSource
    ? `Print time and filament filled in from ${esc(item.estimateSource)}. This is an automated estimate; edit it if you know better.`
    : esc(item.estimateNote || '');
  if (!img && !note) return '';
  return `<div class="model-preview">
    ${img ? `<img src="${esc(img)}" alt="${esc(item.name || 'Model preview')}" loading="lazy" onerror="this.remove()" />` : ''}
    <div><div class="model-preview-title">${esc(item.name || 'Model preview')}</div><div class="model-preview-sub">${note || 'Preview from the model link'}</div></div>
  </div>`;
}

function renderModelThumb(item) {
  const img = safeImageUrl(item.previewImage);
  return img ? `<img class="model-thumb" src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()" />` : '';
}

function rerenderModelPreview(i) {
  const el = document.getElementById(`preview-${i}`);
  if (el && state.draftItems[i]) el.innerHTML = renderModelPreview(state.draftItems[i]);
}

async function lookupModelEstimate(url) {
  if (!/(makerworld\.com|thingiverse\.com)/i.test(url)) return null;
  const res = await fetch(`${LOOKUP_API}?action=lookup&url=${encodeURIComponent(url)}`);
  if (!res.ok) return null;
  return res.json();
}

// Fill print time and grams from a looked-up profile, unless the customer typed them or a saved estimate applies.
function applyLookedUpEstimate(i, item, found) {
  if (!found) return;
  const minutes = cleanNumber(found.minutes);
  const grams = cleanNumber(found.grams);
  if (!found.ok || !minutes || !grams) {
    if (found.source === 'MakerWorld') item.estimateNote = 'We couldn\'t find a print time for this link, so please enter your best guess or leave it blank.';
    return;
  }
  if (item.knownFromLibrary || item.printHours || item.printMinutes || item.grams) return;
  item.printHours = String(Math.floor(minutes / 60));
  item.printMinutes = String(Math.round(minutes % 60));
  item.grams = grams;
  const profile = cleanText(found.profile, 80);
  const plates = parseInt(found.plates, 10) || 1;
  item.estimateSource = `MakerWorld${profile ? ` profile "${profile}"` : ''}${plates > 1 ? ` (${plates} plates)` : ''}`;
  const timeEl = document.getElementById(`time-${i}`);
  if (timeEl) timeEl.innerHTML = renderTimeSection(item, i);
  updateCustomerPricePreview(i);
}

function queueModelPreview(i, url) {
  clearTimeout(previewTimers[i]);
  previewTimers[i] = setTimeout(async () => {
    const item = state.draftItems[i];
    if (!item || item.link !== url) return;
    item.previewLoading = true;
    rerenderModelPreview(i);
    // Our Apps Script handles MakerWorld and Thingiverse; Microlink (limited free plan) is only the fallback.
    const found = await lookupModelEstimate(url).catch(() => null);
    const preview = found && safeImageUrl(found.image) ? null : await fetchModelPreview(url).catch(() => null);
    if (state.draftItems[i] !== item || item.link !== url) return;
    item.previewImage = (preview && preview.image) || safeImageUrl(found && found.image);
    const title = (preview && preview.title) || cleanText(found && found.name, 200);
    if (!item.name && title) {
      item.name = title;
      const el = document.getElementById(`name-${i}`);
      if (el) el.value = item.name;
    }
    applyLookedUpEstimate(i, item, found);
    item.previewLoading = false;
    rerenderModelPreview(i);
  }, 600);
}

// Link input — extract name from slug or trigger server fetch for numeric IDs
async function onLinkInput(i, value) {
  state.draftItems[i].link = value;
  state.draftItems[i].knownFromLibrary = false;
  state.draftItems[i].knownMinutes = null;
  state.draftItems[i].knownPrompted = false;
  state.draftItems[i].previewImage = '';
  state.draftItems[i].estimateNote = '';
  if (state.draftItems[i].estimateSource) {
    Object.assign(state.draftItems[i], { printHours: '', printMinutes: '', grams: null, estimateSource: '' });
    const timeEl = document.getElementById(`time-${i}`);
    if (timeEl) timeEl.innerHTML = renderTimeSection(state.draftItems[i], i);
    updateCustomerPricePreview(i);
  }
  if (isSupportedModelLink(value) && isWebUrl(value)) queueModelPreview(i, value);
  else rerenderModelPreview(i);
  if (isOriginalDesignText(value)) {
    if (!state.draftItems[i].name) {
      state.draftItems[i].name = titleCaseWords(String(value).trim());
      const el = document.getElementById(`name-${i}`);
      if (el) el.value = state.draftItems[i].name;
    }
    maybeOfferKnownEstimate(i);
    return;
  }
  if (!isSupportedModelLink(value)) return;

  const slugName = nameFromUrl(value);
  if (slugName) {
    // Slug URL — fill immediately
    state.draftItems[i].name = slugName;
    const el = document.getElementById(`name-${i}`);
    if (el) el.value = slugName;
  } else if (isNumericOnlySlug(value) && value.length > 30) {
    // Numeric-only URL — call Netlify function
    state.draftItems[i].fetching = true;
    rerenderFetchBadge(i, true);
    try {
      const name = await fetchNameFromServer(value);
      if (name) {
        state.draftItems[i].name = name;
        const el = document.getElementById(`name-${i}`);
        if (el) el.value = name;
      }
    } catch(e) { /* silently fail — user can type name */ }
    state.draftItems[i].fetching = false;
    rerenderFetchBadge(i, false);
  }
  maybeOfferKnownEstimate(i);
}

function rerenderFetchBadge(i, fetching) {
  const header = document.querySelector(`#iblock-${i} .item-block-header`);
  if (!header) return;
  const existing = header.querySelector('.fetching-badge');
  if (fetching && !existing) {
    const span = document.createElement('span');
    span.className = 'fetching-badge';
    span.textContent = 'Looking up...';
    header.querySelector('div') ? header.querySelector('div').prepend(span) : header.appendChild(span);
  } else if (!fetching && existing) {
    existing.remove();
  }
}

function addItem() {
  if (state.draftItems.length >= MAX_ITEMS) return;
  state.draftItems.push(blankItem());
  render();
  setTimeout(() => document.querySelectorAll('.item-block')[state.draftItems.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
}

function removeItem(i) {
  if (!confirm('Remove this item from your quote request?')) return;
  state.draftItems.splice(i, 1);
  render();
}

// ── DRAFT AUTOSAVE ────────────────────────────────────────────────────────
// A half-filled request survives reloads and closed tabs; cleared once it's sent.
const DRAFT_KEY = 'soloprint_request_draft_v1';
let draftSaveTimer = null;
function queueDraftSave() {
  clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(saveDraft, 400);
}
function saveDraft() {
  const items = state.draftItems.map(it => ({ ...it, fetching: false, previewLoading: false }));
  // Only a choice tapped with nothing typed isn't worth keeping: the item starts on past work again.
  const empty = items.every(it => !hasModeContent(it) && !Object.keys(it.modeDrafts || {}).length);
  queueServerDraft(items);
  try {
    if (empty) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, JSON.stringify({ clientName: state.clientName, clientEmail: state.clientEmail, items, savedAt: Date.now() }));
  } catch (e) {}
}
function restoreDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (!d || Date.now() - d.savedAt > 30 * 864e5) return;
    state.clientName = cleanText(d.clientName, 120);
    state.clientEmail = cleanText(d.clientEmail, 200);
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, MAX_ITEMS).map(it => ({ ...cleanItem(it), showTime: !!it.showTime }))
      .map(it => (hasModeContent(it) || Object.keys(it.modeDrafts).length ? it : { ...it, mode: '' }));
    if (items.length) state.draftItems = items;
  } catch (e) {}
}
function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
}
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#app-root') && state.view === 'client' && state.clientTab === 'submit') { queueDraftSave(); refreshSteps(); } });

// ── SUBMIT ────────────────────────────────────────────────────────────────
async function submitBatch() {
  const clientName  = state.clientName.trim();
  const clientEmail = state.clientEmail.trim();
  let valid = true;

  // Required field validation
  if (!clientName) {
    showFieldErr('client-name', 'err-name');
    valid = false;
  }
  if (!clientEmail || !clientEmail.includes('@') || !clientEmail.includes('.')) {
    showFieldErr('client-email', 'err-email');
    valid = false;
  }
  if (!valid) {
    document.getElementById('client-name')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const items = state.draftItems.filter(it => String(it.name || it.link || it.notes || '').trim());
  if (!items.length) { showAlert('submit-err', 'Please tell me about at least one thing you want printed.', 'error'); return; }
  const rollUse = {};
  items.forEach(it => rollParts(it).forEach(p => {
    const roll = draftRoll(p);
    if (roll) rollUse[roll.orderId + roll.key] = { roll, grams: ((rollUse[roll.orderId + roll.key] || {}).grams || 0) + partGrams(it, p) };
  }));
  const over = Object.values(rollUse).find(u => u.grams > u.roll.left);
  if (over) {
    showAlert('submit-err', `Your ${over.roll.color} roll has about ${over.roll.left.toFixed(0)} g left, but this request needs about ${over.grams.toFixed(0)} g. Choose "Order a new roll instead" for some items.`, 'error');
    return;
  }
  if (items.some(colorsClash)) { showAlert('submit-err', t('contrastNote'), 'error'); return; }
  const noColor = state.draftItems.findIndex(it => items.includes(it) && isSpecialOrder(it) && !String(it.specialColor || '').trim());
  if (noColor >= 0) {
    showAlert('submit-err', 'Please type the special order color and material you would like.', 'error');
    document.getElementById(`special-color-${noColor}`)?.focus();
    return;
  }
  // Custom ideas don't need a name: use the first few words of the description.
  items.forEach(it => {
    if (it.name.trim()) return;
    const words = String(it.notes || '').trim().split(/\s+/).slice(0, 6).join(' ');
    it.name = it.link ? (nameFromUrl(it.link) || 'Model from link') : (words ? `Custom: ${words}` : 'Custom design');
  });

  if (state.delivery !== 'pickup' && !String(state.shipAddress || '').trim()) {
    showAlert('submit-err', 'Please type the address I should mail it to (or choose pickup).', 'error');
    document.getElementById('ship-address')?.focus();
    return;
  }
  const btn = document.getElementById('submit-btn');
  btn.disabled = true; btn.textContent = 'Submitting...';

  const batch = {
    id: Date.now().toString(), clientName, clientEmail,
    items: items.map(it => ({
      ...it,
      minutes: it.knownFromLibrary ? it.knownMinutes : totalPrintMinutes(it.printHours, it.printMinutes),
      fetching: false,
      previewLoading: false,
      modeDrafts: undefined,
      restoredDraft: undefined
    })),
    gift: cleanGift(state.gift),
    delivery: state.delivery === 'pickup' ? 'pickup' : 'ship',
    shipAddress: state.delivery === 'pickup' ? '' : cleanText(state.shipAddress, 300).trim(),
    status: 'pending',
    phase: 'estimate',
    paymentStatus: 'unpaid',
    deliveryNotes: '',
    deliveryTracking: '',
    deliveryDate: '',
    createdAt: new Date().toISOString()
  };
  batch.phaseHistory = { estimate: batch.createdAt };
  const checkoutAmt = checkoutAmount(normalizeBatch({ ...batch }));
  if (checkoutAmt) batch.checkoutPay = { amount: checkoutAmt, at: batch.createdAt };
  state.historyEmail = clientEmail.toLowerCase();
  const orderKey = await submitBatchRemote(batch);
  if (!orderKey) {
    showAlert('submit-err', "We couldn't save your request. Please check your connection and try again.", 'error');
    btn.disabled = false; btn.textContent = 'Submit Quote Request';
    return;
  }
  batch.accessToken = orderKey;
  addOrderKey(orderKey);
  state.batches.push(normalizeBatch(batch));

  showAlert('submit-ok', `Thanks! We've received your request for ${items.length} item${items.length>1?'s':''} and will respond promptly after reviewing it. Any prices shown are automated estimates, not final costs. We'll email ${clientEmail} with your confirmed quote.`, 'success');
  btn.disabled = false; btn.textContent = 'Submit Quote Request';
  state.draftItems = [blankItem()];
  state.gift = { on: false, name: '', note: '' };
  state.delivery = 'ship';
  state.shipAddress = '';
  clearDraft();
  clearServerDraft(clientEmail);
  state.resumedDraft = false;
  state.clientTab = 'jobs';
  state.sentNote = { n: items.length, email: clientEmail, orderId: batch.id };
  setTimeout(() => { render(); window.scrollTo(0, 0); celebrate(); }, 1200);
}

// ── OWNER ACTIONS ─────────────────────────────────────────────────────────
// The quote's running total (all items, the special roll and added charges), worked out from what's typed in the boxes.
function quoteTotalHtml(b) {
  const rules = rulesFor(b);
  let sum = 0, missing = 0;
  b.items.forEach((it, i) => {
    const val = id => { const el = document.getElementById(id); return el ? parseFloat(el.value) : NaN; };
    const mEl = document.getElementById(`mins-${b.id}-${i}`);
    const mins = mEl ? parseFloat(mEl.value) : Number(it.minutes), grams = document.getElementById(`ograms-${b.id}-${i}`) ? val(`ograms-${b.id}-${i}`) : Number(it.grams);
    const c = { ...it, minutes: mins || 0, grams: grams || 0, designFee: ownerDesignFee(it), extraColors: (it.extraColors || []).map((p, j) => { const g = val(`ograms-${b.id}-${i}-x${j}`); return { ...p, grams: g > 0 ? g : (document.getElementById(`ograms-${b.id}-${i}-x${j}`) ? null : p.grams) }; }) };
    const set = fixedPrice({ ...c, setPrice: ownerSetPrice(it) });
    if (set !== null) { sum += (set + addOnCharge(c, rules)) * (it.qty || 1); return; }
    if (!mins || !grams) { missing++; return; }
    sum += calcPerPrint(mins, grams, c, rules) * (it.qty || 1);
  });
  const roll = document.getElementById(`special-cost-${b.id}`);
  sum += b.items.some(usesRolls) ? (roll ? (parseFloat(roll.value) || 0) : specialOrderCost(b)) : 0;
  sum += extraChargesTotal(b);
  return `<span>Total${missing ? ` so far (${missing} item${missing === 1 ? '' : 's'} still need time and grams)` : ''}</span><strong>$${sum.toFixed(2)}</strong>`;
}
function updateQuoteTotal(batchId) {
  const b = state.batches.find(x => x.id === batchId), el = document.getElementById(`quote-total-${batchId}`);
  if (b && el) el.innerHTML = quoteTotalHtml(b);
}
function previewOwnerItem(batchId, i) {
  const batch = state.batches.find(b => b.id === batchId);
  if (!batch) return;
  setTimeout(() => updateQuoteTotal(batchId), 0);
  const it    = batch.items[i];
  const mins  = parseFloat((document.getElementById(`mins-${batchId}-${i}`)   || {value:''}).value);
  const grams = parseFloat((document.getElementById(`ograms-${batchId}-${i}`) || {value:''}).value);
  const pEl   = document.getElementById(`opreview-${batchId}-${i}`);
  if (!pEl) return;
  if (!mins || !grams) { pEl.style.display = 'none'; return; }
  const rules = rulesFor(batch);
  readOwnerColorGrams(batchId, i, it);
  it.designFee = ownerDesignFee(it);
  const set = fixedPrice({ ...it, setPrice: ownerSetPrice(it) });
  const fixed = set === null ? null : set + addOnCharge(it, rules);
  if (fixed !== null) {
    document.getElementById(`opval-${batchId}-${i}`).textContent = `$${(fixed * it.qty).toFixed(2)}${it.qty > 1 ? ' total' : ''}`;
    document.getElementById(`opsub-${batchId}-${i}`).textContent = 'Fixed price per print; time and grams are just for your records.';
    pEl.style.display = 'block';
    return;
  }
  const pp  = calcPerPrint(mins, grams, it, rules);
  const tot = pp * it.qty;
  document.getElementById(`opval-${batchId}-${i}`).textContent = it.qty > 1 ? `$${tot.toFixed(2)} total` : `$${pp.toFixed(2)}`;
  const total = colorGrams(it, grams).reduce((s, g) => s + g, 0);
  document.getElementById(`opsub-${batchId}-${i}`).textContent = priceBreakdown(mins, total, colorsRate(it, rules, grams), it.qty, rules)
    + (itemParts(it).length > 1 ? '\n' + colorLines(it, grams, rules).join('\n') : '')
    + (logoCharge(it, rules) ? `\nIncludes company logo: $${logoCharge(it, rules).toFixed(2)} each` : '')
    + (colorCharge(it, rules) ? `\nIncludes more than ${rules.freeColors} colors: $${colorCharge(it, rules).toFixed(2)} each` : '');
  pEl.style.display = 'block';
}

function applyKnownEstimateToOwnerItem(batchId, i) {
  const batch = state.batches.find(b => b.id === batchId);
  if (!batch || !batch.items || !batch.items[i]) return;
  const item = batch.items[i];
  const known = getKnownEstimate(item);
  if (!known) return;

  item.minutes = known.minutes;
  item.grams = known.grams;

  const minsInput = document.getElementById(`mins-${batchId}-${i}`);
  const hoursInput = document.getElementById(`hours-${batchId}-${i}`);
  const minutesInput = document.getElementById(`minutes-${batchId}-${i}`);
  const gramsInput = document.getElementById(`ograms-${batchId}-${i}`);
  if (minsInput) minsInput.value = known.minutes;
  if (hoursInput) hoursInput.value = hoursFromMinutes(known.minutes);
  if (minutesInput) minutesInput.value = minuteRemainder(known.minutes);
  if (gramsInput) gramsInput.value = known.grams;

  previewOwnerItem(batchId, i);
  render();
}

async function updateBatchPhase(batchId, phase) {
  const b = state.batches.find(x => x.id === batchId);
  if (!b) return;
  const currentPhase = b.phase || 'estimate';
  if (!canAdvanceToPhase(currentPhase, phase)) {
    alert(`Phase must move in order. Next step after "${phaseLabel(currentPhase)}" is "${phaseLabel(ORDER_PHASES[phaseIndex(currentPhase) + 1]?.id || currentPhase)}".`);
    render();
    return;
  }
  // "Confirming Details" sends an email you write and check first, so choosing it opens that.
  if (phase === 'details_check' && currentPhase !== 'details_check') { openDetailsCheck(batchId); return; }
  if (phase === 'ready_to_ship' && currentPhase !== 'ready_to_ship' && !isPaidInFull(b)) {
    if (!confirm('The remainder and shipping deposit are not marked paid yet. Mark them paid and move to Ready to Ship? The customer will be emailed a payment receipt.')) { render(); return; }
    b.paymentStatus = 'payment_received';
    if (!b.paidAt) b.paidAt = new Date().toISOString();
  }
  if (phase === 'delivered' && currentPhase !== 'delivered' && !String(b.deliveryTracking || '').trim()) {
    alert('Enter the tracking number in the Shipping details box first. Saving it marks the order as Shipped.');
    render();
    return;
  }
  if (!confirmEmail(b, emailForPhase(b, phase) ? 'with ' + emailForPhase(b, phase) : '')) { render(); return; }
  b.phase = phase;
  b.status = phase === 'estimate' ? 'pending' : 'quoted';
  stampPhase(b, phase);
  if (phase === 'final_payment_needed') await adjustStockForOrder(b, true);   // the print is done, so the filament is used
  await upsertBatch(b);
  render();
}

async function updatePaymentStatus(batchId, paymentStatus) {
  const b = state.batches.find(x => x.id === batchId);
  if (!b) return;
  const currentStatus = b.paymentStatus || 'unpaid';
  if (!canAdvancePayment(currentStatus, paymentStatus)) {
    alert(`Payment status must move in order. Next step after "${paymentLabel(currentStatus)}" is "${paymentLabel(PAYMENT_PHASES[paymentIndex(currentStatus) + 1]?.id || currentStatus)}".`);
    render();
    return;
  }
  // The receipt email says how much they paid, so the amount comes first: no amount, no change, no email.
  let amount = 0;
  if (paymentStatus === 'deposit_received' || paymentStatus === 'payment_received') {
    amount = askPaymentAmount(b, paymentStatus);
    if (amount === null) { render(); return; }
    if (!(amount > 0)) { alert('Type the amount they paid, like 45.00. Nothing was changed and no email was sent.'); render(); return; }
  }
  if (!confirmEmail(b, emailForPayment(b, paymentStatus) ? `with ${emailForPayment(b, paymentStatus)} saying they paid $${amount.toFixed(2)}` : '')) { render(); return; }
  b.paymentStatus = paymentStatus;
  const now = new Date().toISOString();
  // The deposit (or full payment, with no deposit) sets their place in the order queue.
  if (paymentStatus === 'deposit_received') {
    if (!b.depositAt) b.depositAt = now;
    b.depositAmount = amount;
  }
  if (paymentStatus === 'payment_received') {
    b.balancePaid = amount;
    if (!b.balancePaidAt) b.balancePaidAt = now;
    if (!b.paidAt) b.paidAt = now;
  }
  await upsertBatch(b);
  render();
}

// ── ORDER STEPS (the buttons on the order screen) ─────────────────────────
// Emails go out from Code.gs when the order changes. Unticking "Email ..." saves quietEmails { at, keys } with
// the change: Code.gs skips those emails for that one save only (keys are email names: confirmed, deposit, ...).
// Pop-up before a step that emails the customer: send the email, or save the step without it.
// It sets the (hidden) tick box the step functions read, then runs the step.
function askMail(id, code, key) {
  const run = () => { try { (new Function(code))(); } catch (e) { console.error(e); } };
  const flag = document.getElementById(`step-mail-${id}`);
  const b = state.batches.find(x => x.id === id);
  const p = flag && b && key ? stepPreviewOrder(b, key) : null;
  state.stepEmailEdit = null;
  if (!p) {   // nothing will be emailed: still check it wasn't a mis-tap (unless the step will show what's missing)
    const ask = b ? stepConfirmText(b, key) : '';
    if (ask && !confirm(ask)) return;
    run(); return;
  }
  emailPopup(b, stepEmailPreview(p.order, key, p.extra), flag.dataset.ask).then(ans => {
    if (ans.choice === 'cancel') return;
    flag.checked = ans.choice === 'send';
    state.stepEmailEdit = ans.edited ? { id, key, ...ans.edited } : null;
    run();
  });
}
// "Are you sure?" for a step that sends no email (no address, paid in full, ...). '' = the step will show an error instead.
function stepConfirmText(b, key) {
  const who = b.clientName || 'this customer', note = ' Nothing is emailed.';
  const typed = Math.round(parseFloat(String((document.getElementById(`step-amount-${b.id}`) || {}).value || '').replace(/[$,\s]/g, '')) * 100) / 100;
  if (key === 'confirmed') return `Confirm ${who}'s order?` + note;
  if (key === 'deposit' || key === 'payment') return typed > 0 ? `Mark $${typed.toFixed(2)} received from ${who}?` + note : '';
  if (key === 'final_payment_needed') return `Mark printing as done for ${who}'s order?` + note;
  if (key === 'delivered') return String((document.getElementById(`dtrack-${b.id}`) || {}).value || '').trim() ? `Mark ${who}'s order as Shipped?` + note : '';
  if (key === 'delivery_update') return 'Save these shipping details?' + note;
  return 'Are you sure?';
}
// The order as a step would save it, to show its email before anything changes. null = this step sends no email now.
function stepPreviewOrder(b, key) {
  const o = JSON.parse(JSON.stringify(b)), now = new Date().toISOString();
  const typed = () => Math.round(parseFloat(String((document.getElementById(`step-amount-${b.id}`) || {}).value || '').replace(/[$,\s]/g, '')) * 100) / 100;
  const field = k => ((document.getElementById(`${k}-${b.id}`) || { value: '' }).value || '').trim();
  if (key === 'confirmed') { o.phase = 'order_received'; return { order: o }; }
  if (key === 'deposit' || key === 'payment') {
    const amount = typed();
    if (!(amount > 0)) return null;
    if (key === 'deposit') { o.paymentStatus = 'deposit_received'; o.depositAt = o.depositAt || now; o.depositAmount = amount; }
    else { o.paymentStatus = 'payment_received'; o.balancePaid = amount; o.paidAt = o.paidAt || now; if (o.phase === 'final_payment_needed') o.phase = 'ready_to_ship'; }
    return { order: o, extra: { amountPaid: amount.toFixed(2) } };
  }
  if (key === 'final_payment_needed') { if (isPaidInFull(b)) return null; o.phase = 'final_payment_needed'; return { order: o }; }
  if (key === 'delivered' || key === 'delivery_update') {
    o.deliveryDate = field('ddate'); o.deliveryTracking = field('dtrack'); o.deliveryNotes = field('dnotes');
    const post = field('dpost');
    o.postageCost = post === '' ? '' : Math.max(0, Math.round(parseFloat(post) * 100) / 100) || 0;
    if (key === 'delivered') { if (!o.deliveryTracking) return null; o.phase = 'delivered'; return { order: o }; }
    const lines = x => [x.deliveryDate, x.deliveryTracking, x.deliveryNotes].join('|');
    return lines(o) !== lines(b) && (o.deliveryDate || o.deliveryTracking || o.deliveryNotes) ? { order: o } : null;
  }
  return null;
}

function quietIfUnticked(b, keys) {
  const box = document.getElementById(`step-mail-${b.id}`), at = new Date().toISOString();
  b.quietEmails = { at, keys: box && !box.checked ? keys : [] };
  // The owner changed the email in the pop-up: Code.gs sends exactly that text (emailEdits, this save only).
  const e = state.stepEmailEdit;
  b.emailEdits = e && e.id === b.id && keys.includes(e.key) && (!box || box.checked) ? { at, list: { [e.key]: { subject: e.subject, body: e.body } } } : null;
  state.stepEmailEdit = null;
}
function stepBusy(b, on) {
  const btn = document.getElementById(`step-go-${b.id}`);
  if (btn) btn.disabled = on;
}
async function deskConfirm(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b || b.phase !== 'quote_sent') return;
  stepBusy(b, true);
  quietIfUnticked(b, ['confirmed']);
  b.phase = 'order_received';
  b.status = 'quoted';
  stampPhase(b, 'order_received');
  await upsertBatch(b);
  render();
}
// The amount comes from the box on the step: the receipt says it, so no amount, no change.
async function deskPayment(id, status) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  const el = document.getElementById(`step-amount-${id}`);
  const amount = Math.round(parseFloat(String(el ? el.value : '').replace(/[$,\s]/g, '')) * 100) / 100;
  if (!(amount > 0)) { showAlert(`step-err-${id}`, 'Type the amount they paid, like 45.00. Nothing was changed.', 'error'); return; }
  stepBusy(b, true);
  const now = new Date().toISOString();
  quietIfUnticked(b, [status === 'deposit_received' ? 'deposit' : 'payment']);
  b.paymentStatus = status;
  if (status === 'deposit_received') { if (!b.depositAt) b.depositAt = now; b.depositAmount = amount; }
  else {
    b.balancePaid = amount;
    if (!b.balancePaidAt) b.balancePaidAt = now;
    if (!b.paidAt) b.paidAt = now;
    // The final payment is in, so it's ready to ship: one save, one email (the receipt).
    if (b.phase === 'final_payment_needed') { b.phase = 'ready_to_ship'; stampPhase(b, 'ready_to_ship'); }
  }
  await upsertBatch(b);
  render();
}
// Three one-tap money buttons at the top of every order: products paid, shipping paid, shipping difference returned.
// Each asks for the amount (starts at the usual one; 0 clears it). Only "products paid" can email a receipt.
const MARKS = [
  { kind: 'products', id: 'mark-paid', todo: 'Mark products paid', done: b => `Products paid $${(Number(b.balancePaid) || 0).toFixed(2)}`, isDone: b => isPaidInFull(b) },
  { kind: 'shipping', id: 'mark-ship-paid', todo: 'Mark shipping paid', done: b => `Shipping paid $${(Number(b.shippingDepositPaid) || 0).toFixed(2)}`, isDone: b => Number(b.shippingDepositPaid) > 0 },
  { kind: 'refund', id: 'mark-refund', todo: 'Mark shipping difference returned', done: b => `Difference returned $${(Number(b.refundSent) || 0).toFixed(2)}`, isDone: b => Number(b.refundSent) > 0 }
];
function renderPayMarks(b) {
  if (isTimedOut(b)) return '';
  return `<div class="pay-marks" role="group" aria-label="Mark money">${MARKS.map(k => {
    const on = k.isDone(b);
    return `<button type="button" class="btn-sm ${on ? 'pay-done' : 'btn-pay'}" id="${k.id}-${esc(b.id)}" onclick="deskMark('${esc(b.id)}', '${k.kind}')">${on ? '✓ ' + esc(k.done(b)) : k.todo}</button>`;
  }).join('')}</div>`;
}
function markDefault(b, kind) {
  const rules = rulesFor(b), priced = b.items.every(itemPriced);
  if (kind === 'products') return priced ? Math.max(0, orderSum(b) - (b.paymentStatus === 'deposit_received' ? Number(b.depositAmount) || 0 : 0)) : 0;
  if (kind === 'shipping') return Number(shipDue(b, rules)) || Number(rules.shippingFee) || 0;
  const r = postageRefund(b, rules);
  return r ? r.refund : 0;
}
async function deskMark(id, kind) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  const k = MARKS.find(x => x.kind === kind), was = k.isDone(b);
  const have = kind === 'products' ? b.balancePaid : kind === 'shipping' ? b.shippingDepositPaid : b.refundSent;
  const ask = {
    products: `How much did ${b.clientName || 'they'} pay in Venmo for the products? (Starts at what's left to pay.)`,
    shipping: `How much did ${b.clientName || 'they'} pay for shipping (the shipping deposit)?`,
    refund: `How much of the shipping deposit did you send back to ${b.clientName || 'them'}? (Starts at deposit minus packaging and postage. Type 0 to undo.)`
  }[kind];
  const typed = prompt(ask, (was ? Number(have) : markDefault(b, kind)).toFixed(2));
  if (typed === null) return;
  const amount = Math.round(parseFloat(String(typed).replace(/[$,\s]/g, '')) * 100) / 100;
  if (!(amount >= 0)) { alert('Type an amount like 45.00. Nothing was changed.'); return; }
  const now = new Date().toISOString();
  if (kind === 'products') {
    if (!(amount > 0)) { alert('Type an amount above 0. Nothing was changed.'); return; }
    const mail = !was && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.clientEmail || '')) && confirm(`Marking $${amount.toFixed(2)} as paid for the products.\n\nPress OK to also email ${b.clientName || 'them'} a receipt, or Cancel to mark it paid without an email.`);
    b.quietEmails = { at: now, keys: mail ? [] : ['payment'] };
    b.emailEdits = null;
    b.paymentStatus = 'payment_received';
    b.balancePaid = amount;
    if (!b.balancePaidAt) b.balancePaidAt = now;
    if (!b.paidAt) b.paidAt = now;
    if (b.phase === 'final_payment_needed') { b.phase = 'ready_to_ship'; stampPhase(b, 'ready_to_ship'); }
  } else if (kind === 'shipping') {
    b.shippingDepositPaid = amount > 0 ? amount : null;
  } else {
    b.refundSent = amount > 0 ? amount : null;
    b.refundSentAt = amount > 0 ? (b.refundSentAt || now) : '';
  }
  await upsertBatch(b);
  render();
  softNote(amount > 0 ? `Saved: ${k.done({ balancePaid: amount, shippingDepositPaid: amount, refundSent: amount })}.` : 'Cleared.');
}
// Set the stage by hand: one button per stage. Never emails the customer (every step email is switched off for that save).
const STAGE_BUTTONS = [
  ['estimate', 'New request'], ['quote_sent', 'Quote sent'], ['order_received', 'Confirmed & printing'],
  ['final_payment_needed', 'Printing done'], ['ready_to_ship', 'Ready to ship'], ['delivered', 'Shipped']
];
const STAGE_QUIET_KEYS = ['quote', 'confirmed', 'final_payment_needed', 'delivered', 'delivery_update', 'deposit', 'payment'];
function renderStageButtons(b) {
  const cur = (b.phase || 'estimate') === 'details_check' ? 'estimate' : (b.phase === 'production' ? 'order_received' : (b.phase || 'estimate'));
  return `<div class="stage-set" role="group" aria-label="Set the stage by hand"><div class="field-help"><strong>Set the stage by hand</strong> (no email is sent to the customer):</div>
    <div class="pay-marks">${STAGE_BUTTONS.map(([id, label]) => `<button type="button" class="btn-sm ${id === cur ? 'stage-now' : ''}" id="stage-${id}-${esc(b.id)}" aria-pressed="${id === cur}" onclick="deskSetStage('${esc(b.id)}', '${id}')">${label}</button>`).join('')}</div></div>`;
}
async function deskSetStage(id, phase) {
  const b = state.batches.find(x => x.id === id);
  const want = STAGE_BUTTONS.findIndex(s => s[0] === phase);
  if (!b || want < 0) return;
  const label = STAGE_BUTTONS[want][1];
  if ((b.phase || 'estimate') === phase) return;
  const needsPaid = want >= STAGE_BUTTONS.findIndex(s => s[0] === 'ready_to_ship') && !isPaidInFull(b);
  const owe = needsPaid && b.items.every(itemPriced) ? markDefault(b, 'products') : 0;
  if (!confirm(`Set this order to "${label}"?\n\nNo email is sent to ${b.clientName || 'the customer'}. Any earlier steps not done yet are marked done${needsPaid ? (owe > 0 ? `, and the products are marked paid ($${owe.toFixed(2)})` : ', and the products are marked paid') : ''}.`)) return;
  const now = new Date().toISOString();
  b.quietEmails = { at: now, keys: STAGE_QUIET_KEYS };
  b.emailEdits = null;
  const hist = { ...(b.phaseHistory || {}) };
  STAGE_BUTTONS.forEach(([pid], k) => { if (k > want) delete hist[pid]; else if (k > 0 && !hist[pid]) hist[pid] = now; });
  b.phaseHistory = hist;
  b.phase = phase;
  if (want >= STAGE_BUTTONS.findIndex(s => s[0] === 'order_received') && !b.customerApprovedAt) b.customerApprovedAt = now;   // later stages assume the quote was approved
  if (needsPaid) {   // ready to ship or shipped means it was paid: fill in what was skipped
    b.paymentStatus = 'payment_received';
    if (!(Number(b.balancePaid) > 0) && owe > 0) b.balancePaid = owe;
    if (!b.balancePaidAt) b.balancePaidAt = now;
    if (!b.paidAt) b.paidAt = now;
  }
  await adjustStockForOrder(b, want >= STAGE_BUTTONS.findIndex(s => s[0] === 'final_payment_needed'));   // filament is used once printing is done
  await upsertBatch(b);
  render();
  softNote(`Stage set to "${label}". No email sent.`);
}
async function deskPrinted(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b || b.phase !== 'order_received') return;
  stepBusy(b, true);
  stampPhase(b, 'final_payment_needed');
  // Already paid in full: no "final payment" email, straight to Ready to ship.
  if (isPaidInFull(b)) { b.phase = 'ready_to_ship'; stampPhase(b, 'ready_to_ship'); b.quietEmails = { at: new Date().toISOString(), keys: [] }; }
  else { b.phase = 'final_payment_needed'; quietIfUnticked(b, ['final_payment_needed']); }
  await adjustStockForOrder(b, true);   // the print is done, so the filament is used
  await upsertBatch(b);
  render();
}
// Picked up or handed over: finished, with no shipping email.
async function deskHandOver(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  if (!confirm(`Mark ${b.clientName ? b.clientName + "'s" : 'this'} order as handed over in person? It moves to Done. Nothing is emailed.`)) return;
  b.deliveryTracking = (document.getElementById(`dtrack-${id}`) || { value: '' }).value.trim() || 'Handed over in person';
  b.deliveryDate = (document.getElementById(`ddate-${id}`) || { value: '' }).value.trim() || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  b.deliveryNotes = (document.getElementById(`dnotes-${id}`) || { value: '' }).value.trim();
  b.quietEmails = { at: new Date().toISOString(), keys: ['delivered', 'delivery_update'] };
  b.phase = 'delivered';
  b.status = 'quoted';
  stampPhase(b, 'delivered');
  await upsertBatch(b);
  render();
}
async function deskPrintAnyway(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  if (!confirm(`No deposit has come in from ${b.clientName || 'this customer'}. Start printing anyway? Nothing is emailed.`)) return;
  b.printWithoutDeposit = true;
  await upsertBatch(b);
  render();
}
async function deskChangeQuote(id) {
  if (!confirm('Take this order back to New request so you can change the prices? Nothing is emailed until you send the new quote.')) return;
  await resetBatch(id);
}
// One step back, never emailing. Printing done -> printing also puts the filament back in stock.
async function deskBack(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  const back = { order_received: 'quote_sent', final_payment_needed: 'order_received', ready_to_ship: isPaidInFull(b) && !(b.phaseHistory || {}).final_payment_needed ? 'order_received' : 'final_payment_needed', delivered: 'ready_to_ship' }[b.phase];
  if (!back) return;
  if (!confirm(`Move this order back to "${phaseLabel(back)}"? Nothing is emailed.`)) return;
  b.quietEmails = { at: new Date().toISOString(), keys: ['quote', 'confirmed', 'final_payment_needed', 'delivered'] };
  if (b.phaseHistory) delete b.phaseHistory[b.phase];
  if (back === 'order_received' && b.phaseHistory) { delete b.phaseHistory.final_payment_needed; delete b.phaseHistory.ready_to_ship; await adjustStockForOrder(b, false); }
  b.phase = back;
  await upsertBatch(b);
  render();
}
// Stops orders confirming themselves when the customer approves (Settings > Show or hide has the same switch).
async function deskManualConfirm() {
  if (!confirm('Stop orders confirming themselves? From now on you confirm each order after the customer approves the quote. You can switch this back in Settings > Show or hide.')) return;
  try {
    await saveSettings({ ...state.settings, features: { ...(state.settings.features || {}), autoDeposit: false } });
  } catch (e) { alert("Couldn't save. If you were logged out, log in again and retry."); }
  render();
}

function addLibraryEntry() {
  const link = (document.getElementById('lib-link') || { value: '' }).value.trim();
  const name = (document.getElementById('lib-name') || { value: '' }).value.trim();
  const minutes = parseFloat((document.getElementById('lib-mins') || { value: '' }).value);
  const grams = parseFloat((document.getElementById('lib-grams') || { value: '' }).value);

  const res = saveModelLibraryEntry({ link, name, minutes, grams, filType: 'black' });
  if (!res.ok) { showAlert('lib-err', res.error, 'error'); return; }

  showAlert('lib-ok', `Saved library entry (${fmtMinutesWithHours(minutes)}, ${grams}g).`, 'success');
  render();
}

function calculateAndSaveOwnerModel() {
  const calc = state.ownerCalculator || blankOwnerCalculator();
  const link = String(calc.link || '').trim();
  const name = String(calc.name || '').trim();
  const minutes = totalPrintMinutes(calc.hours, calc.minutes);
  const grams = parseFloat(calc.grams);
  const qty = Math.max(1, parseInt(calc.qty, 10) || 1);
  const filType = calc.filType || 'black';

  const res = saveModelLibraryEntry({ link, name, minutes, grams, filType });
  if (!res.ok) {
    showAlert('owner-calc-err', res.error, 'error');
    return;
  }

  const perPrint = calcPerPrint(minutes, grams, calcItem(calc)) || 0;
  state.ownerCalculator.lastResult = {
    link,
    name,
    minutes,
    grams,
    qty,
    filType,
    perPrint,
    total: perPrint * qty
  };

  showAlert('owner-calc-ok', `Calculated and saved ${name || 'model'} to Saved Models for future quotes.`, 'success');
  render();
}

function resetOwnerCalculator() {
  state.ownerCalculator = blankOwnerCalculator();
  render();
}

function setLibrarySaveState(next) {
  librarySaveState = next;
  const text = document.querySelector('.save-indicator span:last-child');
  const wrap = document.querySelector('.save-indicator');
  if (wrap) wrap.classList.toggle('pending', next === 'pending');
  if (text) text.textContent = next === 'pending' ? 'Saving changes...' : 'All changes saved automatically';
}

function toggleLibraryLinkEdit(encodedKey) {
  const key = decodeURIComponent(encodedKey);
  state.libraryEditingKey = state.libraryEditingKey === key ? '' : key;
  render();
}

function updateLibraryEntry(encodedKey, rowId, shouldRender = true) {
  const oldKey = decodeURIComponent(encodedKey);
  const link = (document.getElementById(`${rowId}-link`) || { value: '' }).value.trim();
  const name = (document.getElementById(`${rowId}-name`) || { value: '' }).value.trim();
  const minutes = parseFloat((document.getElementById(`${rowId}-mins`) || { value: '' }).value);
  const grams = parseFloat((document.getElementById(`${rowId}-grams`) || { value: '' }).value);
  const existing = state.modelLibrary[oldKey] || {};

  const hasAnyValue = !!(link || name || Number.isFinite(minutes) || Number.isFinite(grams));
  if (!hasAnyValue) return;

  const newKey = modelKeyFromItem({ link, name });
  if (!newKey || !Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(grams) || grams <= 0) return;

  if (newKey !== oldKey) delete state.modelLibrary[oldKey];
  state.modelLibrary[newKey] = {
    link,
    name,
    minutes,
    grams,
    filType: existing.filType || 'black',
    updatedAt: new Date().toISOString()
  };
  if (state.libraryEditingKey === oldKey || state.libraryEditingKey === newKey) state.libraryEditingKey = newKey;
  persistModelLibrary();
  setLibrarySaveState('saved');
  if (shouldRender) render();
}

function queueLibraryRowSave(encodedKey, rowId) {
  setLibrarySaveState('pending');
  if (libraryAutoSaveTimer) clearTimeout(libraryAutoSaveTimer);
  libraryAutoSaveTimer = setTimeout(() => {
    libraryAutoSaveTimer = null;
    updateLibraryEntry(encodedKey, rowId, true);
  }, 350);
}

function deleteLibraryEntry(encodedKey) {
  const key = decodeURIComponent(encodedKey);
  delete state.modelLibrary[key];
  if (state.libraryEditingKey === key) state.libraryEditingKey = '';
  persistModelLibrary();
  setLibrarySaveState('saved');
  render();
}

// How much of the shipping deposit goes back to the customer once the real postage is typed in.
function renderRefundLine(b) {
  const r = postageRefund(b, rulesFor(b));
  return `<div class="field-help">${r ? `Shipping deposit $${r.fee.toFixed(2)} - packaging $${r.packaging.toFixed(2)} - postage $${r.postage.toFixed(2)} = <strong>refund $${r.refund.toFixed(2)}</strong> by Venmo.` : 'Type it in and the refund works out here and goes in the Shipped email with the invoice.'}</div>`;
}

// Printing Complete: what the customer owes now (rest + shipping fee) and whether it has come in.
function finalPaymentChip(b) {
  const total = orderSum(b), fp = finalPayment(b, total, rulesFor(b));
  if (!(total > 0)) return '';
  return isPaidInFull(b)
    ? `<span class="status delivered" title="Rest and $${fp.fee.toFixed(2)} shipping deposit">Final payment and shipping deposit paid</span>`
    : `<span class="status quoted" title="Total $${total.toFixed(2)}, deposit $${fp.deposit.toFixed(2)}, shipping deposit $${fp.fee.toFixed(2)}">Waiting for $${fp.remainder.toFixed(2)} (includes $${fp.fee.toFixed(2)} shipping deposit)</span>`;
}

// What the customer still owes. From Printing Complete on this always includes the shipping deposit.
function balanceDue(b, total, rules) {
  return phaseIndex(b.phase || 'estimate') >= phaseIndex('final_payment_needed') ? finalPayment(b, total, rules).remainder : amountLeft(b, total, rules);
}
function shippingDepositNote(rules) {
  const fee = Number(rules.shippingFee) || 0, pack = Number(rules.packagingFee) || 0;
  return `Includes a $${fee.toFixed(2)} shipping deposit ($${pack.toFixed(2)} for packaging and $${Math.max(0, fee - pack).toFixed(2)} toward postage). The shipping deposit is partly refunded: whatever isn't spent on packaging and postage comes back to you by Venmo after your package is mailed, based on the actual cost.`;
}

// The deposit the customer actually paid; used by {deposit} and {remainder} in the "printing done" email.
async function setDepositAmount(batchId, value) {
  const b = state.batches.find(x => x.id === batchId);
  const n = parseFloat(value);
  if (!b || !(n >= 0)) return;
  b.depositAmount = Math.round(n * 100) / 100;
  await upsertBatch(b);
  render();
}

async function saveDeliveryInfo(batchId) {
  const b = state.batches.find(x => x.id === batchId);
  if (!b) return;
  const before = [b.deliveryDate, b.deliveryTracking, b.deliveryNotes].join('|');
  b.deliveryDate = (document.getElementById(`ddate-${batchId}`) || { value: '' }).value.trim();
  b.deliveryTracking = (document.getElementById(`dtrack-${batchId}`) || { value: '' }).value.trim();
  b.deliveryNotes = (document.getElementById(`dnotes-${batchId}`) || { value: '' }).value.trim();
  const post = (document.getElementById(`dpost-${batchId}`) || { value: '' }).value.trim();
  b.postageCost = post === '' ? '' : Math.max(0, Math.round(parseFloat(post) * 100) / 100) || 0;
  // Entering the tracking number on a Ready to Ship order is what ships it.
  if ((b.phase || '') === 'ready_to_ship') {
    if (!b.deliveryTracking) { alert('Enter the carrier and tracking number to mark this order as shipped.'); render(); return; }
    quietIfUnticked(b, ['delivered']);   // the order screen says which email goes out, with a box to not send it
    b.phase = 'delivered';
    b.status = 'quoted';
    stampPhase(b, 'delivered');
  } else if ((b.phase || '') === 'delivered' && before !== [b.deliveryDate, b.deliveryTracking, b.deliveryNotes].join('|')) quietIfUnticked(b, ['delivery_update']);
  await upsertBatch(b);
  render();
}

// The owner's grams for each extra color of an item (blank = split the first box evenly).
function readOwnerColorGrams(batchId, i, it) {
  (it.extraColors || []).forEach((p, j) => {
    const el = document.getElementById(`ograms-${batchId}-${i}-x${j}`);
    if (el) p.grams = parseFloat(el.value) > 0 ? parseFloat(el.value) : null;
  });
}

// A design's set price from the gallery, plus the prices of the optional add-on parts the customer chose
// (prices always come from the gallery, never from the customer's request).
// A design's own flat fee, from the gallery (never from the customer's request).
function ownerDesignFee(it) {
  const g = it.galleryId && state.gallery.find(x => x.id === it.galleryId);
  return g && g.flatFee > 0 ? g.flatFee : 0;
}
function ownerSetPrice(it) {
  const g = it.galleryId && state.gallery.find(x => x.id === it.galleryId);
  if (!g || !(g.price > 0)) return null;
  const chosen = (it.designParts || []).filter(p => p.optional && p.include).map(p => p.id);
  return g.price + (g.parts || []).filter(p => p.optional && chosen.includes(p.id)).reduce((s, p) => s + (p.price || 0), 0);
}

async function approveBatch(batchId) {
  const batch = state.batches.find(b => b.id === batchId);
  if (!batch) return;
  let allValid = true;
  if (batch.items.some(it => it.galleryId) && !state.galleryLoaded) await loadGallery();
  batch.items.forEach((it, i) => {
    const mins  = parseFloat((document.getElementById(`mins-${batchId}-${i}`)   || {value:''}).value);
    const grams = parseFloat((document.getElementById(`ograms-${batchId}-${i}`) || {value:''}).value);
    // A past-work design's set price comes from the gallery, never from what the customer's browser sent.
    it.setPrice = ownerSetPrice(it);
    it.designFee = ownerDesignFee(it);
    if ((!mins || !grams) && fixedPrice(it) === null) allValid = false;
    readOwnerColorGrams(batchId, i, it);
    it.minutes = mins  || null;
    it.grams   = grams || it.grams;
    if (mins && grams) saveKnownEstimate(it);
  });
  if (!allValid) { showAlert(`batch-err-${batchId}`, 'Please fill in print time and grams (or your own price, with Edit request) for every item.', 'error'); return; }
  const costInput = document.getElementById(`special-cost-${batchId}`);
  const termsBox = document.getElementById(`terms-${batchId}`);
  batch.designTerms = (termsBox ? termsBox.checked : hasCustomDesign(batch)) ? designTermsText() : '';
  if (costInput) {
    const cost = parseFloat(costInput.value);
    if (!Number.isFinite(cost) || cost < 0) { showAlert(`batch-err-${batchId}`, 'Enter the special order color cost (0 or more).', 'error'); return; }
    batch.specialOrderCost = Math.round(cost * 100) / 100;
  }
  // Show the quote email (editable) before anything is saved.
  let ans = { choice: 'send', edited: null };
  if (hasEmailAddress(batch)) {
    const o = { ...JSON.parse(JSON.stringify(batch)), status: 'quoted', phase: 'quote_sent', rates: quoteRates(currentRules()), paymentStatus: 'payment_requested', customerApprovedAt: '' };
    ans = await emailPopup(batch, stepEmailPreview(o, 'quote'), `Send ${batch.clientName || 'the customer'} the quote?`);
    if (ans.choice === 'cancel') return;
  } else if (!confirm(`Save the quote for ${batch.clientName || 'this order'}? There's no email address on it, so nothing is emailed.`)) return;
  const sentAt = new Date().toISOString();
  batch.quietEmails = { at: sentAt, keys: ans.choice === 'skip' ? ['quote'] : [] };
  batch.emailEdits = ans.edited ? { at: sentAt, list: { quote: ans.edited } } : null;

  const btn = document.getElementById(`approve-btn-${batchId}`);
  btn.disabled = true; btn.textContent = 'Saving & notifying...';
  batch.status = 'quoted';
  batch.phase = 'quote_sent';
  batch.rates = quoteRates(currentRules());   // this quote keeps these prices even if they change later
  batch.paymentStatus = 'payment_requested';
  batch.customerApprovedAt = '';
  batch.reminderSentAt = '';
  stampPhase(batch, 'quote_sent');
  await upsertBatch(batch);

  showAlert(`batch-ok-${batchId}`, ans.choice === 'skip' || !hasEmailAddress(batch) ? 'Quote saved. No email was sent.' : `Quote saved! ${batch.clientName || 'The customer'} will get an email at ${batch.clientEmail}.`, 'success');
  setTimeout(() => render(), 1800);
}

async function resetBatch(batchId) {
  const b = state.batches.find(b => b.id === batchId);
  if (!b) return;
  b.status = 'pending';
  b.phase = 'estimate';
  b.customerApprovedAt = '';
  b.reminderSentAt = '';
  b.phaseHistory = { estimate: (b.phaseHistory || {}).estimate || b.createdAt };
  b.rates = {};
  b.items.forEach(it => it.minutes = null);
  await adjustStockForOrder(b, false);
  await upsertBatch(b);
  render();
}

async function deleteBatch(batchId) {
  if (!confirm('Are you sure you want to delete this order? This cannot be undone.')) return;
  state.batches = state.batches.filter(b => b.id !== batchId);
  await deleteBatchRemote(batchId);
  render();
}

function showAlert(id, msg, type) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg; el.className = `alert ${type}`; el.style.display = 'block';
}

// Accessibility pass after each render: tie every .field label to its control, and make message
// boxes announce themselves to screen readers.
let a11yIdCounter = 0;
function linkFieldLabels(root = document) {
  root.querySelectorAll('.field').forEach(field => {
    const label = field.querySelector(':scope > label');
    const control = field.querySelector('input:not([type=hidden]), select, textarea');
    if (!label || !control || label.contains(control) || label.htmlFor) return;
    if (!control.id) control.id = `field-${++a11yIdCounter}`;
    label.htmlFor = control.id;
    const help = field.querySelector(':scope > .field-help');
    if (help && !control.hasAttribute('aria-describedby')) {
      if (!help.id) help.id = `help-${++a11yIdCounter}`;
      control.setAttribute('aria-describedby', help.id);
    }
  });
  root.querySelectorAll('.alert').forEach(el => {
    if (!el.hasAttribute('role')) el.setAttribute('role', el.classList.contains('error') ? 'alert' : 'status');
  });
}

function attachAll() {
  linkFieldLabels();
  const pw = document.getElementById('owner-pw');
  if (pw) pw.addEventListener('keydown', e => { if (e.key === 'Enter') checkPw(); });

  const addLibraryFields = ['lib-link', 'lib-name', 'lib-mins', 'lib-grams'];
  addLibraryFields.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addLibraryEntry();
      }
    });
  });

  const ownerCalcFields = ['owner-calc-link', 'owner-calc-name', 'owner-calc-hours', 'owner-calc-mins', 'owner-calc-grams', 'owner-calc-qty'];
  ownerCalcFields.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        calculateAndSaveOwnerModel();
      }
    });
  });
}

// Start once every script on the page (email-templates.js, app.js, features.js) has loaded.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

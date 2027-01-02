// More SoloPrint features, loaded after app.js and using its helpers:
//   customers: vacation notice, "Order again", leftover-roll balances, finished-print photos, reviews
//   owner:     private order notes, finished-print photos, review approvals, filament stock (Filament tab),
//              profit and tax report (Money tab)
//   phone:     install the site as an app
// Private owner data (notes, stock, expenses) lives in owner_private (supabase/owner-tools.sql), which
// customers can't read. Customer reviews arrive through the submit_review RPC.

// ── VACATION MODE ─────────────────────────────────────────────────────────
function renderVacationBanner() {
  const text = vacationText(state.settings.vacation);
  return text ? `<div class="vacation-banner" role="status"><strong>Away for now.</strong> ${esc(text)}</div>` : '';
}

function renderVacationSettings(d) {
  const v = d.vacation || {};
  return `<div class="card">
    <h3 class="card-title">Vacation mode</h3>
    <label class="special-order-check" style="font-size:14px;"><input type="checkbox" id="vacation-on" ${v.on ? 'checked' : ''} onchange="state.settingsDraft.vacation = { ...(state.settingsDraft.vacation || {}), on: this.checked }; render();" /> I'm away: tell customers I'll review requests when I'm back</label>
    <div class="row2">
      <div class="field">
        <label for="vacation-until">Back on</label>
        <input type="text" id="vacation-until" value="${esc(v.until || '')}" placeholder="e.g. Monday, Nov 3" maxlength="60" oninput="state.settingsDraft.vacation = { ...(state.settingsDraft.vacation || {}), until: this.value }" />
      </div>
      <div class="field">
        <label for="vacation-message">Message (optional)</label>
        <input type="text" id="vacation-message" value="${esc(v.message || '')}" placeholder="Leave blank to use the default" maxlength="300" oninput="state.settingsDraft.vacation = { ...(state.settingsDraft.vacation || {}), message: this.value }" />
      </div>
    </div>
    <div class="field-help">Customers can still send requests. While this is on, the home page shows: "${esc(vacationText({ ...v, on: true }))}", and the request-received email says the same.</div>
  </div>`;
}

// ── PRICES, RULES AND WORDING (Site Settings) ─────────────────────────────
// Everything here is saved in site settings, so changing a price or wording never needs a code change.
const RULE_FIELDS = [
  ['Prices', [
    ['baseFee', 'Flat fee added to every print ($)', 0.5, v => `Every calculated print starts at $${Number(v).toFixed(2)} before print time and filament. Raise it to lift every price.`],
    ['minuteRate', 'Print time ($ per minute)', 0.001, m => `$${(m * 60).toFixed(2)} per hour`],
    ['gramRate', 'Filament, regular colors ($ per gram)', 0.001, g => `$${(g * 1000).toFixed(2)} per kg`],
    ['specialGramRate', 'Filament, special colors ($ per gram)', 0.001, g => `$${(g * 1000).toFixed(2)} per kg`],
    ['logoPrice', 'Company logo add-on ($ per print)', 0.5],
    ['freeColors', 'Colors included in a print (more costs extra)', 1],
    ['colorFee', 'Extra colors charge ($ per print with more colors than that; 0 = none)', 0.5],
    ['shippingFee', 'Shipping deposit paid with the order ($; the unused part is refunded after shipping)', 1],
    ['packagingFee', 'Packaging kept from the shipping deposit ($)', 0.5]
  ]],
  ['Special order rolls', [
    ['rollCost', 'Usual roll price ($)', 1],
    ['rollGrams', 'Roll size (g)', 50],
    ['rollMonths', 'Leftover stays theirs for (months)', 1]
  ]],
  ['Reminders and stock', [
    ['quoteReminderDays', 'Quote reminder after (days with no answer)', 1],
    ['reviewRequestDays', 'Ask for a review (days after delivery)', 1],
    ['rollReminderDays', 'Leftover roll reminder (days before it expires)', 1],
    ['draftReminderDays', 'Unfinished request reminder (days after they stop)', 1],
    ['lowStockGrams', 'Warn when a color is down to (g)', 50]
  ]],
  ['Etsy prices (used by the Etsy price list below)', [
    ['etsyFeePct', 'Etsy fees (% of the price)', 0.1, v => `Etsy takes ${Number(v)}% of each sale, shipping included.`],
    ['etsyFeeFixed', 'Etsy fee per sale ($)', 0.05],
    ['etsyEnd', 'Etsy prices end in ($; 0.99 = .99, 0 = just round up)', 0.01]
  ]],
  ['Flat fee and lowest price', [
    ['minPrice', 'Lowest price for one calculated print ($; 0 = no minimum)', 0.5, v => v > 0 ? `A calculated print never costs less than $${Number(v).toFixed(2)}.` : 'No minimum.']
  ]],
  ['Order queue (the wait customers are told)', [
    ['printDaysMin', 'Days to print an existing design, at least', 1],
    ['printDaysMax', 'Days to print an existing design, at most', 1],
    ['customDesignDays', 'Extra days to design a custom order', 1]
  ]]
];

function renderRulesSettings(d) {
  const draft = d.rules || {};
  const rules = shopRules(d);
  return `<div class="card">
    <h3 class="card-title">Prices and rules</h3>
    <p class="field-help" style="margin-top:0;">Leave a box blank to use the default shown. Quotes already sent keep the prices they were sent with.</p>
    ${RULE_FIELDS.map(([group, fields]) => `
      <div class="owner-order-summary-label" style="margin-top:12px;">${esc(group)}</div>
      <div class="rules-grid">
        ${fields.map(([key, label, step, hint]) => `<div class="field">
          <label for="rule-${key}">${esc(label)}</label>
          <input type="number" id="rule-${key}" min="0" step="${step}" value="${esc(draft[key] ?? '')}" placeholder="${RULE_DEFAULTS[key]}" oninput="updateRuleDraft('${key}', this.value)" />
          ${hint ? `<div class="field-help" id="rule-hint-${key}">${esc(hint(rules[key]))}</div>` : ''}
        </div>`).join('')}
      </div>`).join('')}
    <div class="field" style="max-width:320px;">
      <label for="rule-venmo">Venmo username</label>
      <input type="text" id="rule-venmo" value="${esc(draft.venmo || '')}" placeholder="${esc(RULE_DEFAULTS.venmo)}" maxlength="31" oninput="updateRuleDraft('venmo', this.value)" />
    </div>
    <div class="price-preview-box" id="rules-example" aria-live="polite">${esc(rulesExample(rules))}</div>
  </div>`;
}

// ── ETSY PRICE LIST (Settings > Prices) ─────────────────────────────────────
// Every design's site price next to the Etsy price that keeps it after Etsy's fees (`etsyPrice`, rules etsyFeePct/etsyFeeFixed/etsyEnd).
// Designs priced by the calculation show black/white, color and special-material rows (a color's own $/g counts), so the
// difference between them carries over to Etsy; add-on parts get the add-on price (no second fixed fee).
// The Etsy price that leaves you the site price after Etsy's fees: (site price + fixed fee) / (1 - fee %), rounded up to
// end in rules.etsyEnd (.99), the site's own (not shared with the email script, whose file has a size limit). An add-on or variation pays no fixed fee (the main item covers it). 0 when there is no price.
function etsyPrice(site, rules, addOn) {
  const price = Number(site);
  if (!(price > 0)) return 0;
  const pct = Math.min(90, Math.max(0, Number(rules.etsyFeePct) || 0)) / 100;
  const fixed = addOn ? 0 : Math.max(0, Number(rules.etsyFeeFixed) || 0);
  return etsyRoundUp((price + fixed) / (1 - pct), rules.etsyEnd);
}
// Rounds an Etsy price up to the owner's ending (.99), else up to the next cent.
function etsyRoundUp(value, ending) {
  const raw = Math.round(value * 1e6) / 1e6, end = Number(ending);
  if (end > 0 && end < 1) {
    let p = Math.floor(raw) + end;
    if (p < raw - 1e-9) p += 1;
    return Math.round(p * 100) / 100;
  }
  return Math.ceil(raw * 100 - 1e-9) / 100;
}
// Etsy calculator (Designs > Etsy calculator): one price at a time, with shipping, Etsy's ads and where the money goes.
// Uses the same fee rules as the price list. ad is the Offsite Ads % (0, 12 or 15), which Etsy caps at $100. null without a price.
function etsyQuote(now, ship, ad, rules) {
  const price = Number(now), s = Math.max(0, Number(ship) || 0);
  if (!(price > 0)) return null;
  const pct = Math.min(70, Math.max(0, Number(rules.etsyFeePct) || 0)) / 100, a = (Number(ad) || 0) / 100;
  const fixed = Math.max(0, Number(rules.etsyFeeFixed) || 0), keep = price + s;
  let total = (keep + fixed) / (1 - pct - a);
  if (total * a > 100) total = (keep + fixed + 100) / (1 - pct);
  const item = etsyRoundUp(Math.max(0, total - s), rules.etsyEnd), paid = item + s;
  const fees = paid * pct, adFee = Math.min(100, paid * a);
  return { item, ship: s, paid, pct: pct * 100, fees, fixed, ad: adFee, keep, got: paid - fees - fixed - adFee };
}
// The other way round: an Etsy item price to the SoloPrint price that leaves the same money (rounded down to the cent).
function etsyReverseQuote(etsy, ship, ad, rules) {
  const item = Number(etsy), s = Math.max(0, Number(ship) || 0);
  if (!(item > 0)) return null;
  const pct = Math.min(70, Math.max(0, Number(rules.etsyFeePct) || 0)) / 100, fixed = Math.max(0, Number(rules.etsyFeeFixed) || 0);
  const paid = item + s, fees = paid * pct, adFee = Math.min(100, paid * (Number(ad) || 0) / 100), got = paid - fees - fixed - adFee;
  return { item, ship: s, paid, pct: pct * 100, fees, fixed, ad: adFee, got, site: Math.max(0, Math.floor((got - s) * 100 + 1e-6) / 100) };
}
function renderEtsyCalcPage() {
  const c = state.etsyCalc || (state.etsyCalc = { now: '', ship: '', ad: '0', reverse: false, etsy: '' });
  const field = (key, label) => `<div class="field"><label for="ec-${key}">${label}</label>
    <input type="number" id="ec-${key}" min="0" step="0.01" inputmode="decimal" value="${esc(c[key])}" oninput="etsyCalcInput('${key}', this.value)" /></div>`;
  const way = (rev, id, label) => `<button type="button" class="sub-tab ${c.reverse === rev ? 'active' : ''}" id="${id}" aria-pressed="${c.reverse === rev}" onclick="state.etsyCalc.reverse = ${rev}; render(); document.getElementById('${id}')?.focus();">${label}</button>`;
  return `<div class="card" id="etsy-calculator">
    <h2 class="card-title">Etsy calculator</h2>
    <div class="etsy-calc-way" role="group" aria-label="Which way to work it out">${way(false, 'ec-to-etsy', 'SoloPrint → Etsy')}${way(true, 'ec-to-site', 'Etsy → SoloPrint')}</div>
    <p class="field-help">${c.reverse ? 'Type an Etsy price. You get the SoloPrint price that leaves you the same money.' : "Type what you charge now. You get the Etsy price that leaves you the same money after Etsy's fees."} Nothing is saved.</p>
    <div class="row2">${c.reverse ? field('etsy', 'Etsy price ($)') : field('now', 'Price you charge now ($)')}${field('ship', 'Shipping the buyer pays ($)')}</div>
    <div class="field"><label for="ec-ad">Could the sale come from an Etsy ad (Offsite Ads)?</label>
      <select id="ec-ad" onchange="etsyCalcInput('ad', this.value)">${[['0', 'No / ads off'], ['15', 'Yes, 15% (under $10,000 a year on Etsy)'], ['12', 'Yes, 12% (over $10,000 a year)']]
        .map(([v, l]) => `<option value="${v}" ${c.ad === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div id="ec-out" aria-live="polite">${renderEtsyCalcResult()}</div>
    <p class="field-help">The fee amounts and the .99 ending are the ones in Settings &gt; Prices, shared with your Etsy price list. <a href="https://www.etsy.com/legal/fees/" target="_blank" rel="noopener">Etsy's current fees</a></p>
    <button type="button" class="btn-sm" id="ec-settings" onclick="state.settingsTab = 'prices'; setOwnerTab('settings')">Change the fees</button>
  </div>`;
}
function renderEtsyCalcResult() {
  const c = state.etsyCalc, rules = shopRules(state.settings), q = c.reverse ? etsyReverseQuote(c.etsy, c.ship, c.ad, rules) : etsyQuote(c.now, c.ship, c.ad, rules);
  if (!q) return `<div class="price-preview-box">${c.reverse ? 'Type an Etsy price to see the SoloPrint price.' : 'Type your current price to see the Etsy price.'}</div>`;
  const row = (label, amount) => `<tr><th scope="row">${label}</th><td>${amount}</td></tr>`;
  const answer = c.reverse ? q.site : q.item;
  return `<div class="price-preview-box">${c.reverse ? 'Charge on SoloPrint' : 'List it on Etsy for'} <strong class="etsy-calc-price" id="ec-price">$${answer.toFixed(2)}</strong>${q.ship ? ` plus $${q.ship.toFixed(2)} shipping` : ''}</div>
    <table class="etsy-price-table"><tbody>
      ${row('Buyer pays (before tax)', `$${q.paid.toFixed(2)}`)}
      ${row(`Etsy fees (${Number(q.pct.toFixed(2))}%)`, `−$${q.fees.toFixed(2)}`)}
      ${row('Etsy fee per sale', `−$${q.fixed.toFixed(2)}`)}
      ${q.ad ? row('Etsy ad fee', `−$${q.ad.toFixed(2)}`) : ''}
      ${row('<strong>You get</strong>', `<strong>$${q.got.toFixed(2)}</strong>`)}
      ${c.reverse ? '' : row('What you get now', `$${q.keep.toFixed(2)}`)}
    </tbody></table>`;
}
function etsyCalcInput(key, value) {
  state.etsyCalc[key] = value;
  const out = document.getElementById('ec-out');
  if (out) out.innerHTML = renderEtsyCalcResult();
}
function etsyColorTiers() {
  const cs = state.settings.colors || [], isBW = c => !c.special && /^(black|white)$/i.test(String(c.name).trim());
  const tiers = [], bw = cs.find(isBW), col = cs.find(c => !c.special && !isBW(c)), sp = cs.find(c => c.special);
  if (bw) tiers.push({ label: 'black or white', color: bw });
  if (col) tiers.push({ label: 'color', color: col });
  if (sp) tiers.push({ label: `${sp.name} (special)`, color: sp });
  return tiers;
}
function etsyEstimate(g, color, opts) {
  try {
    if (!color) return designEstimate(g, null, opts);
    const parts = g.parts || [];
    if (parts.length) return designEstimate(g, Object.fromEntries(parts.map(p => [p.id, color.id])), opts);
    return designEstimate({ ...g, colorId: color.id, filType: color.special ? 'special' : 'color' }, null, opts);
  } catch (e) { return null; }
}
function etsyPriceRows(rules) {
  const tiers = etsyColorTiers(), list = tiers.length ? tiers : [{ label: '', color: null }], rows = [];
  const plain = () => ({ include: {}, logo: false, version: '', edition: '', acc: {}, skipMain: false });
  // One row when every material costs the same, else one per material.
  const add = (name, prices, addOn) => {
    const ok = prices.filter(x => x.price > 0);
    if (!ok.length) { rows.push({ label: name, site: 0, etsy: 0 }); return; }
    const same = ok.length === prices.length && ok.every(x => Math.abs(x.price - ok[0].price) < 0.005);
    (same ? [{ label: '', price: ok[0].price }] : prices).forEach(x => rows.push({ label: x.label ? `${name} (${x.label})` : name, site: x.price || 0, etsy: x.price > 0 ? etsyPrice(x.price, rules, addOn) : 0 }));
  };
  [...state.gallery].sort((a, b) => String(a.title).localeCompare(String(b.title), 'en', { sensitivity: 'base' })).forEach(g => {
    add(g.title || 'Untitled', list.map(t => ({ label: t.label, price: etsyEstimate(g, t.color, plain()) || 0 })), false);
    (g.parts || []).filter(p => p.optional && !p.swap).forEach(p => {
      add(`+ ${p.name} (${g.title})`, list.map(t => {
        const withIt = etsyEstimate(g, t.color, { ...plain(), include: { [p.id]: true } }), base = etsyEstimate(g, t.color, plain());
        return { label: t.label, price: withIt > 0 && base > 0 ? Math.round((withIt - base) * 100) / 100 : 0 };
      }), true);
    });
  });
  return rows;
}
function renderEtsyTable(rules) {
  const rows = etsyPriceRows(rules);
  if (!rows.length) return '<div class="field-help">No designs yet.</div>';
  return `<table class="etsy-price-table"><thead><tr><th scope="col">Design</th><th scope="col">Site</th><th scope="col">Etsy</th></tr></thead><tbody>
    ${rows.map(r => `<tr><th scope="row">${esc(r.label)}</th>${r.site > 0 ? `<td>$${r.site.toFixed(2)}</td><td><strong>$${r.etsy.toFixed(2)}</strong></td>` : '<td colspan="2">No price yet (needs print time and weight, or a set price)</td>'}</tr>`).join('')}</tbody></table>`;
}
function renderEtsyPrices(d) {
  const rules = shopRules(d);
  return `<div class="card" id="etsy-prices">
    <h3 class="card-title">Etsy price list</h3>
    <p class="field-help" style="margin-top:0;">Each design's site price (from your saved prices) and the Etsy price that leaves you that much after Etsy's fees. Change the fees in the Etsy prices boxes above. Black or white, color and special filament are listed separately when they cost different amounts, and add-ons get the add-on price.</p>
    <div class="row2">
      <div class="field"><label for="etsy-calc">Work out one price: site price ($)</label>
        <input type="number" id="etsy-calc" min="0" step="0.01" inputmode="decimal" oninput="etsyListCalc()" /></div>
      <label class="special-order-check"><input type="checkbox" id="etsy-calc-addon" onchange="etsyListCalc()" /> It is an add-on or variation</label>
    </div>
    <div class="price-preview-box" id="etsy-calc-out" aria-live="polite">Type a site price to see the Etsy price.</div>
    <div id="etsy-table" class="etsy-table-wrap">${renderEtsyTable(rules)}</div>
    <button class="btn-secondary" type="button" id="etsy-copy" onclick="copyEtsyList()">Copy this list</button>
    <div class="alert" id="etsy-copy-note" role="status"></div>
  </div>`;
}
function etsyListCalc() {
  const out = document.getElementById('etsy-calc-out'), v = parseFloat(document.getElementById('etsy-calc')?.value), rules = shopRules(state.settingsDraft || state.settings);
  if (!out) return;
  out.textContent = v > 0 ? `Etsy price: $${etsyPrice(v, rules, document.getElementById('etsy-calc-addon')?.checked).toFixed(2)} (you keep $${v.toFixed(2)} after fees)` : 'Type a site price to see the Etsy price.';
}
function copyEtsyList() {
  const text = etsyPriceRows(shopRules(state.settingsDraft || state.settings)).map(r => r.site > 0 ? `${r.label}: site $${r.site.toFixed(2)}, Etsy $${r.etsy.toFixed(2)}` : `${r.label}: no price yet`).join('\n');
  const note = document.getElementById('etsy-copy-note');
  const done = ok => { if (note) { note.textContent = ok ? 'Copied.' : "Couldn't copy. Select the list and copy it by hand."; note.style.display = 'block'; } };
  try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch (e) { done(false); }
}

function rulesExample(rules) {
  const regular = printPrice(90, 20, 'color', rules), special = printPrice(90, 20, 'special', rules);
  return `Example: a 1h 30m print using 20 g costs $${regular.toFixed(2)} in a regular color, or $${special.toFixed(2)} in a special color.`;
}

function updateRuleDraft(key, value) {
  state.settingsDraft.rules = { ...(state.settingsDraft.rules || {}), [key]: value };
  const rules = shopRules(state.settingsDraft);
  const example = document.getElementById('rules-example');
  if (example) example.textContent = rulesExample(rules);
  const etsyTable = document.getElementById('etsy-table');
  if (etsyTable) { etsyTable.innerHTML = renderEtsyTable(rules); etsyListCalc(); }
  RULE_FIELDS.forEach(([, fields]) => fields.forEach(([k, , , hint]) => {
    const el = document.getElementById(`rule-hint-${k}`);
    if (el && hint) el.textContent = hint(rules[k]);
  }));
}

function renderWordingSettings(d) {
  const steps = d.howItWorks && d.howItWorks.length ? d.howItWorks : DEFAULT_HOW_IT_WORKS.map(s => ({ ...s }));
  if (!d.howItWorks || !d.howItWorks.length) d.howItWorks = steps;
  return `<div class="card">
    <h3 class="card-title">Wording</h3>
    <div class="field">
      <label for="material-note">Material note (on the request form, design pages and quotes)</label>
      <input type="text" id="material-note" value="${esc(d.materialNote || '')}" placeholder="${esc(DEFAULT_MATERIAL_NOTE)}" maxlength="200" oninput="state.settingsDraft.materialNote = this.value" />
    </div>
    <div class="field">
      <label for="gallery-note">Past work note (on the Past Work page and each design)</label>
      <input type="text" id="gallery-note" value="${esc(d.galleryNote || '')}" placeholder="${esc(DEFAULT_GALLERY_NOTE)}" maxlength="200" oninput="state.settingsDraft.galleryNote = this.value" />
    </div>
    <div class="owner-order-summary-label">"How it works" on the home page</div>
    ${steps.map((step, n) => `<div class="row2 how-edit">
      <div class="field"><label for="how-title-${n}">Step ${n + 1}</label><input type="text" id="how-title-${n}" maxlength="80" value="${esc(step.title)}" oninput="state.settingsDraft.howItWorks[${n}].title = this.value" /></div>
      <div class="field"><label for="how-text-${n}">Details</label><input type="text" id="how-text-${n}" maxlength="300" value="${esc(step.text)}" oninput="state.settingsDraft.howItWorks[${n}].text = this.value" /></div>
    </div>`).join('')}
    <button type="button" class="btn-sm" onclick="state.settingsDraft.howItWorks = DEFAULT_HOW_IT_WORKS.map(s => ({ ...s })); render();">Reset steps to default</button>
    <div class="field" style="margin-top:14px;">
      <label for="design-terms">Custom design terms</label>
      <div class="field-help">Shown when a customer approves a quote that includes a custom design; they must tick "I agree" first. Each quote keeps the wording it was sent with.</div>
      <textarea id="design-terms" rows="10" maxlength="4000" oninput="state.settingsDraft.designTerms = this.value">${esc(savedDesignTerms(d.designTerms) || DEFAULT_DESIGN_TERMS)}</textarea>
      <button type="button" class="btn-sm" onclick="state.settingsDraft.designTerms = ''; render();">Reset terms to default</button>
    </div>
  </div>`;
}

// ── ORDER AGAIN ───────────────────────────────────────────────────────────
// Copies a past order into the request form: same items, quantities, colors and notes.
function orderAgain(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  const stocked = new Set(customerColors().map(c => c.id));
  state.clientName = b.clientName || state.clientName;
  state.clientEmail = b.clientEmail || state.clientEmail;
  state.draftItems = b.items.map(old => {
    const it = cleanItem(old);
    const item = {
      ...blankItem(), name: it.name, link: it.link, notes: it.notes, qty: it.qty, grams: it.grams,
      imageLinks: it.imageLinks, previewImage: it.previewImage, mode: it.mode || inferMode(it),
      filType: it.filType, color: it.color, colorId: it.colorId, specialColor: it.specialColor, mainParts: it.mainParts,
      extraColors: it.extraColors.filter(p => p.filType !== 'leftover' && (!p.colorId || stocked.has(p.colorId)))
    };
    if (item.colorId && !stocked.has(item.colorId)) { item.colorId = ''; item.color = ''; item.filType = 'black'; }
    if (it.minutes) { item.printHours = hoursFromMinutes(it.minutes); item.printMinutes = minuteRemainder(it.minutes); }
    // A design from the gallery comes back the way it was: same version, edition and a color for each part (colors now out of stock start over).
    const g = it.galleryId && state.galleryLoaded && state.gallery.find(x => x.id === it.galleryId && x.published);
    if (g && featureOn('designParts')) {
      const again = { ...blankGalleryItemFor(g), qty: it.qty, notes: it.notes };
      if (it.versionId && (g.versions || []).some(v => v.id === it.versionId)) applyVersion(again, g, it.versionId);
      if (it.editionId && (g.editions || []).some(e => e.id === it.editionId)) applyEdition(again, g, it.editionId);
      again.designParts.forEach(p => { const was = (it.designParts || []).find(o => o.id === p.id); if (was) { if (was.colorId && stocked.has(was.colorId)) p.colorId = was.colorId; if (p.optional) p.include = !!was.include; } });
      applyPartColors(again);
      return again;
    }
    return item;
  });
  state.clientTab = 'submit';
  render();
  queueDraftSave();
  document.querySelector('.section-title')?.closest('.section-header')?.nextElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  showAlert('submit-ok', 'Your past order is filled in below. Check it over, change anything you like, then send it.', 'success');
}

// Right after "Looks good": say plainly what happens next (the deposit instructions are emailed).
function renderApprovedNotice(b) {
  const n = state.approvedNotice;
  if (!n || n.id !== b.id) return '';
  const who = n.email ? ` to ${esc(n.email)}` : '';
  return `<div class="alert success approved-note" id="approved-note-${esc(b.id)}" role="status" tabindex="-1" style="display:block;">
    <strong>Thank you! Your order is confirmed.</strong>
    ${n.sent ? `<div>Your payment instructions have been emailed${who}. Open that email and follow the Venmo link to pay. If you don't see it in a few minutes, check your spam folder.</div>`
      : `<div>I'll make sure I can make it, then email your payment instructions${who}. Watch your inbox (and spam folder).</div>`}
  </div>`;
}
function renderCustomerOrderExtras(b) {
  const delivered = (b.phase || 'estimate') === 'delivered';
  return `${renderApprovedNotice(b)}${orderIsPreorder(b) && !delivered ? renderPreorderNote(null, b) : ''}${delivered ? '' : `<div class="field-help color-delay-note">${esc(colorDelayNote())}</div>`}<div class="order-extras">
    ${featureOn('orderAgain') ? `<button type="button" class="btn-sm" onclick="orderAgain('${esc(b.id)}')">${delivered ? 'Make this again' : 'Order again'}</button>` : ''}
    ${delivered ? `<button type="button" class="btn-sm btn-gold" onclick="openReviewForm('${esc(b.id)}')">Leave a review</button><button type="button" class="btn-sm" id="share-photo-${esc(b.id)}" onclick="openPhotoShare('${esc(b.id)}')">Share a photo of your print</button>` : ''}
  </div>`;
}

// ── SAVED DRAFTS ──────────────────────────────────────────────────────────
// Once a customer has typed an email, their unsent request is saved (request_drafts, see
// supabase/drafts.sql). If they don't send a request, the daily email job sends one reminder with a
// link back (?resume=<id>) after the number of days set in Prices and rules.
let serverDraftTimer = null;
function draftHasContent(items) {
  return (items || []).some(it => hasModeContent(it) || Object.keys(it.modeDrafts || {}).length);
}
function queueServerDraft(items) {
  const email = String(state.clientEmail || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !(draftHasContent(items) || leadForDraft(email))) return;
  clearTimeout(serverDraftTimer);
  serverDraftTimer = setTimeout(() => {
    const data = { items: items.map(it => ({ ...cleanItem(it), mode: it.mode, printHours: cleanText(it.printHours, 6), printMinutes: cleanText(it.printMinutes, 6) })) };
    const lead = leadForDraft(email);
    if (lead) data.lead = lead;
    supaFetch('/rpc/save_request_draft', { method: 'POST', body: JSON.stringify({ p_email: email, p_name: String(state.clientName || '').trim().slice(0, 120), p_data: data }) })
      .catch(() => {});   // the browser copy is still saved; this one is only for the reminder email
  }, 3000);
}
function clearServerDraft(email) {
  clearTimeout(serverDraftTimer);
  supaFetch('/rpc/clear_request_draft', { method: 'POST', body: JSON.stringify({ p_email: email }) }).catch(() => {});
}
function handleResumeLink() {
  const params = new URLSearchParams(location.search);
  const id = String(params.get('resume') || '');
  if (!id) return '';
  params.delete('resume');
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash);
  state.view = 'client';
  state.clientTab = 'submit';
  return /^[0-9a-f-]{36}$/i.test(id) ? id : '';
}
async function loadServerDraft(id) {
  try {
    const d = await supaFetch('/rpc/get_request_draft', { method: 'POST', body: JSON.stringify({ p_id: id }) });
    const items = (d && d.data && Array.isArray(d.data.items) ? d.data.items : []).slice(0, MAX_ITEMS)
      .map(it => ({ ...cleanItem(it), mode: ['link', 'idea', 'gallery'].includes(it.mode) ? it.mode : '', printHours: cleanText(it.printHours, 6), printMinutes: cleanText(it.printMinutes, 6) }));
    if (!items.length) return;
    state.draftItems = items;
    state.clientName = cleanText(d.name, 120);
    state.clientEmail = cleanText(d.email, 200);
    state.resumedDraft = true;
    saveDraft();
  } catch (e) { /* link expired or drafts not set up: start fresh */ }
}

// ── BEST SELLERS FOR THE HOME PAGE ────────────────────────────────────────
// Customers can't see orders, so when the owner's dashboard loads, the site counts how many of each past
// design were sold (confirmed orders) and saves the top 5 design ids in site settings (topWork).
function galleryBestSellers(batches, gallery) {
  const sold = {};
  batches.filter(b => isSoldPhase(b.phase)).forEach(b => b.items.forEach(it => {
    const g = gallery.find(x => x.id === it.galleryId) || (it.mode === 'gallery' && gallery.find(x => x.title && x.title === it.name));
    if (g) sold[g.id] = (sold[g.id] || 0) + (Number(it.qty) || 1);
  }));
  return Object.keys(sold).sort((a, b) => sold[b] - sold[a]).slice(0, 5);
}

async function syncTopWork() {
  try {
    if (!state.ownerUnlocked || !getOwnerToken() || previewActive()) return;
    if (!state.settingsLoaded) await loadSettings();
    if (!state.settingsLoaded) return;
    if (!state.galleryLoaded) await loadGallery();
    const ids = galleryBestSellers(state.batches, state.gallery.filter(g => g.published));
    const line = preorderLineFromOrders(state.batches);
    if (JSON.stringify(ids) === JSON.stringify(state.settings.topWork || []) && JSON.stringify(line) === JSON.stringify(state.settings.preorderLine || {})) return;
    await saveSettings({ ...state.settings, topWork: ids, preorderLine: line });
  } catch (e) { /* the home page falls back to the newest designs */ }
}

// ── ORDER QUEUE ───────────────────────────────────────────────────────────
// How far back in line an order is and about how many days until it's printed. Customers get the line
// from supabase order_queue() (no details of other orders); the owner builds it from their own orders.
async function loadQueue() {
  try {
    const q = await supaFetch('/rpc/order_queue', { method: 'POST', body: '{}' });
    state.queue = Array.isArray(q) ? q : null;
  } catch (e) {
    state.queue = null;   // queue.sql not run yet: the queue just isn't shown
  }
}
// Same as order_queue() in supabase/queue.sql: place in line = when the deposit (or full payment) came in.
function queueFromOrders(batches) {
  return batches.filter(b => ['order_received', 'production'].includes(b.phase))
    .map(b => ({ at: queueTime(b) || null, printing: b.phase === 'production', custom: orderIsCustom(b) }))
    .sort((a, b) => (a.at ? 0 : 1) - (b.at ? 0 : 1) || String(a.at).localeCompare(String(b.at)));
}
function draftIsCustom() { return state.draftItems.some(it => inferMode(it) === 'idea' && hasModeContent(it)); }

function renderQueueNotice() {
  if (!featureOn('queue')) return '';
  if (!Array.isArray(state.queue)) return '';
  const rules = currentRules(), custom = draftIsCustom();
  const q = queueEstimate(state.queue, rules, '', custom);
  return `<div class="queue-note" id="queue-note" role="status">
    <strong>Current wait:</strong> ${aheadText(q.ahead)}. Once your quote is approved, expect your order to be printed in ${daysText(q.minDays, q.maxDays)}.
    ${custom ? `Custom designs take at least ${rules.customDesignDays} days to design, and that's included.` : `Custom designs add at least ${rules.customDesignDays} days for design.`}
  </div>`;
}

function renderOrderQueue(b) {
  if (!featureOn('queue')) return '';
  if (!Array.isArray(state.queue)) return '';
  const rules = currentRules(), custom = orderIsCustom(b);
  if (b.phase === 'order_received') {
    if (!queueTime(b)) {
      const q = queueEstimate(state.queue.filter(e => e.at || e.printing), rules, '', custom);
      return `<div class="queue-note"><strong>Your place in line is set when your payment comes in.</strong> Right now there ${q.ahead === 1 ? 'is' : 'are'} ${aheadText(q.ahead).replace(' of yours', '')}; after that, expect about ${daysText(q.minDays, q.maxDays).replace(/^about /, '')} to print.</div>`;
    }
    const q = queueEstimate(state.queue, rules, queueTime(b), custom);
    return `<div class="queue-note"><strong>You're #${q.ahead + 1} in line.</strong> Expect it to be printed in ${daysText(q.minDays, q.maxDays)}.</div>`;
  }
  if (beforeQuote(b.phase) || (b.phase === 'quote_sent' && !b.customerApprovedAt)) {
    const q = queueEstimate(state.queue, rules, '', custom);
    return `<div class="queue-note"><strong>Current wait:</strong> ${aheadText(q.ahead)}. If you go ahead now, expect it to be printed in ${daysText(q.minDays, q.maxDays)}.</div>`;
  }
  return '';
}

// Null while the order is waiting for its deposit.
function ownerQueuePosition(b) {
  const at = queueTime(b);
  return at ? queueFromOrders(state.batches).filter(e => e.printing || (e.at && String(e.at) < String(at))).length + 1 : null;
}
// The wait customers are told ("Current wait"), editable right where the owner sees it.
function renderWaitEditor() {
  const r = currentRules();
  return `<div class="queue-note wait-editor" id="wait-editor"><strong>The wait customers are told:</strong> ${daysText(r.printDaysMin, r.printDaysMax)} to print an existing design${r.customDesignDays ? `, plus ${r.customDesignDays} day${r.customDesignDays === 1 ? '' : 's'} for a custom design` : ''}, added to the orders ahead of them.
    <div class="rules-grid" style="margin-top:8px;">
      <div class="field"><label for="wait-min">Days to print, at least</label><input type="number" id="wait-min" min="0" step="1" value="${esc(r.printDaysMin)}" /></div>
      <div class="field"><label for="wait-max">Days to print, at most</label><input type="number" id="wait-max" min="0" step="1" value="${esc(r.printDaysMax)}" /></div>
      <div class="field"><label for="wait-custom">Extra days for a custom design</label><input type="number" id="wait-custom" min="0" step="1" value="${esc(r.customDesignDays)}" /></div>
    </div>
    <button type="button" class="btn-sm" id="wait-save" onclick="saveWaitDays()">Save the wait</button> <span class="field-help" id="wait-msg" role="status"></span></div>`;
}
async function saveWaitDays() {
  const num = id => Math.max(0, Math.min(365, Math.round(Number((document.getElementById(id) || {}).value) || 0)));
  const min = num('wait-min'), max = num('wait-max'), custom = num('wait-custom'), msg = document.getElementById('wait-msg');
  if (max < min) { if (msg) msg.textContent = 'The "at most" days can\'t be fewer than "at least".'; return; }
  try {
    await saveSettings({ ...state.settings, rules: { ...(state.settings.rules || {}), printDaysMin: min, printDaysMax: max, customDesignDays: custom } }, state.settings);
    render();
    const m = document.getElementById('wait-msg'); if (m) m.textContent = 'Saved. Customers see the new wait.';
  } catch (e) { if (msg) msg.textContent = "Couldn't save. Log in again and retry."; }
}
function renderOwnerQueue() {
  const queue = queueFromOrders(state.batches);
  if (!queue.length) return renderWaitEditor();
  const rules = currentRules();
  let min = 0, max = 0;
  queue.forEach(e => { const d = e.printing ? [0, rules.printDaysMax] : orderDays(e.custom, rules); min += d[0]; max += d[1]; });
  const waiting = queue.filter(e => !e.at && !e.printing).length;
  return `<div class="queue-note" style="margin-bottom:1rem;"><strong>Queue:</strong> ${queue.length} confirmed order${queue.length === 1 ? '' : 's'} (${queue.filter(e => e.custom).length} custom), ${daysText(min, max)} of work${waiting ? `; ${waiting} waiting for a deposit` : ''}. Places in line go by when the deposit (or full payment) came in. New customers are told they're behind these.</div></div>${renderWaitEditor()}`;
}

// ── LEFTOVER ROLL BALANCES (customer) ─────────────────────────────────────
function customerRolls() {
  const email = colorKey(state.historyEmail);
  const now = new Date();
  return leftoverRolls(state.batches, '', currentRules()).filter(r => r.email === email && r.left > 0 && new Date(r.expiresAt) > now)
    .sort((a, b) => byName({ name: a.color }, { name: b.color }));
}

function renderRollsCard() {
  if (!featureOn('leftoverRolls')) return '';
  const rolls = customerRolls();
  if (!rolls.length) return '';
  return `<div class="card rolls-card">
    <h3 class="card-title">Your leftover rolls</h3>
    <p class="field-help" style="margin-top:0;">Rolls I ordered for your special orders. Use them in another order and you won't pay for material.</p>
    ${rolls.map((r, n) => `<div class="roll-row">
      <div><strong>${esc(r.color)}</strong>: about ${r.left.toFixed(0)} g left, until ${esc(fmtShortDate(r.expiresAt))}</div>
      <button type="button" class="btn-sm" onclick="useRollInNewRequest(${n})">Use it in a new request</button>
    </div>`).join('')}
  </div>`;
}

function useRollInNewRequest(n) {
  const roll = customerRolls()[n];
  if (!roll) return;
  const batch = state.batches.find(b => b.id === roll.orderId);
  state.clientName = (batch && batch.clientName) || state.clientName;
  state.clientEmail = state.historyEmail;
  state.leftoverRolls = customerRolls();
  state.leftoverRollsFor = colorKey(state.historyEmail);
  const empty = state.draftItems.length === 1 && !String(state.draftItems[0].name || state.draftItems[0].link || state.draftItems[0].notes || '').trim();
  const item = { ...blankItem(), mode: 'idea', filType: 'special_order', specialColor: roll.color, useLeftover: true, leftoverFrom: roll.orderId };
  state.draftItems = empty ? [item] : state.draftItems.concat(item);
  state.clientTab = 'submit';
  render();
  queueDraftSave();
  document.getElementById(`notes-${state.draftItems.length - 1}`)?.focus();
}

// ── FINISHED-PRINT PHOTOS ─────────────────────────────────────────────────
function renderFinishedPhotos(b) {
  const photos = b.finishedPhotos || [];
  if (!photos.length) return '';
  return `<div class="finished-photos">
    <div class="owner-order-summary-label">Your finished print</div>
    <div class="finished-photo-row">${photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer"><img src="${esc(u)}" alt="Photo of the finished print" loading="lazy" /></a>`).join('')}</div>
  </div>`;
}

async function uploadFinishedPhoto(batchId, files) {
  const b = state.batches.find(x => x.id === batchId);
  const token = getOwnerToken();
  const status = document.getElementById(`finished-status-${batchId}`);
  if (!b || !token || !files || !files.length) return;
  if (status) status.textContent = 'Uploading...';
  try {
    for (const file of Array.from(files).slice(0, 6)) {
      const blob = await resizePhoto(file, 1600);
      const path = `orders/${batchId}-${Date.now()}.jpg`;
      await uploadStoredPhoto(path, blob, token);
      b.finishedPhotos = (b.finishedPhotos || []).concat(GALLERY_PUBLIC_PREFIX + path).slice(-6);
    }
    await upsertBatch(b);
    render();
  } catch (e) {
    if (status) status.textContent = "Couldn't upload. Try a JPG or PNG, and check you're logged in.";
  }
}

async function removeFinishedPhoto(batchId, n) {
  const b = state.batches.find(x => x.id === batchId);
  if (!b || !confirm('Remove this photo from the order?')) return;
  b.finishedPhotos = (b.finishedPhotos || []).filter((_, i) => i !== n);
  await upsertBatch(b);
  render();
}

// Starts a hidden gallery item from the order, then opens it in the Gallery tab to finish and publish.
async function addOrderToGallery(batchId) {
  const b = state.batches.find(x => x.id === batchId);
  if (!b || !(b.finishedPhotos || []).length) return;
  const first = b.items[0] || {};
  const g = {
    id: 'g' + Date.now().toString(36), published: false, sortOrder: 0,
    title: b.items.map(it => it.name).filter(Boolean).join(', ').slice(0, 120) || 'New design',
    description: '', photos: b.finishedPhotos.slice(0, 10),
    filType: first.filType === 'special_order' ? 'special' : (first.filType || 'black'), minutes: first.minutes || null, grams: first.grams || null
  };
  try {
    await writeGalleryItem(g);
    await loadGallery();
    state.ownerTab = 'gallery';
    render();
    editGalleryItem(g.id);
    showAlert('gallery-ok', 'Added as a hidden design. Write a description, then show it on the site.', 'success');
  } catch (e) {
    showAlert(`batch-err-${batchId}`, "Couldn't add it to the gallery. Check you're logged in.", 'error');
  }
}

// ── OWNER EXTRAS ON EACH ORDER CARD ───────────────────────────────────────
function renderOwnerExtras(b) {
  const photos = b.finishedPhotos || [];
  const notesReady = state.ownerPrivate && !state.ownerPrivateError;
  return `<div class="owner-extras">
    <div class="field">
      <label for="owner-note-${b.id}">Private notes (only you see these)</label>
      ${notesReady
        ? `<textarea id="owner-note-${b.id}" rows="2" maxlength="2000" placeholder="e.g. 0.4 nozzle, pickup Saturday" oninput="queueOwnerNote('${esc(b.id)}', this.value)">${esc(ownerNotes()[b.id] || '')}</textarea>
           <div class="field-help" id="owner-note-status-${b.id}" role="status"></div>`
        : `<div class="field-help">${state.ownerPrivateError ? 'Notes need a one-time setup: run supabase/owner-tools.sql in the Supabase SQL Editor.' : 'Loading...'}</div>`}
    </div>
    <div class="field" style="margin-bottom:0;">
      <label for="finished-${b.id}">Finished-print photos</label>
      ${photos.length ? `<div class="finished-photo-row">${photos.map((u, n) => `<span class="finished-thumb"><img src="${esc(u)}" alt="Finished print photo ${n + 1}" loading="lazy" /><button type="button" class="btn-sm danger" onclick="removeFinishedPhoto('${esc(b.id)}', ${n})" aria-label="Remove photo ${n + 1}">✕</button></span>`).join('')}</div>` : ''}
      <input type="file" id="finished-${b.id}" accept="image/*" multiple onchange="uploadFinishedPhoto('${esc(b.id)}', this.files)" />
      <div class="field-help" id="finished-status-${b.id}" role="status">The customer sees these on their order${photos.length ? '' : ', and the first one goes in the "order complete" email'}.</div>
      ${photos.length ? `<button type="button" class="btn-sm" onclick="addOrderToGallery('${esc(b.id)}')">Add to gallery</button>` : ''}
    </div>
  </div>`;
}

// ── PRIVATE OWNER DATA (notes, stock, money) ──────────────────────────────
async function loadOwnerPrivate() {
  try {
    const rows = await supaFetch('/owner_private?select=key,data') || [];
    state.ownerPrivate = {};
    rows.forEach(r => { state.ownerPrivate[r.key] = r.data && typeof r.data === 'object' ? r.data : {}; });
    state.ownerPrivateError = false;
  } catch (e) {
    state.ownerPrivate = state.ownerPrivate || {};
    state.ownerPrivateError = true;
  }
}

async function saveOwnerPrivate(key) {
  await supaFetch('/owner_private', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ key, data: state.ownerPrivate[key] || {}, updated_at: new Date().toISOString() })
  });
}

function ownerNotes() { return (state.ownerPrivate && state.ownerPrivate.notes) || {}; }

let ownerNoteTimer = null;
function queueOwnerNote(id, value) {
  state.ownerPrivate.notes = { ...ownerNotes(), [id]: String(value).slice(0, 2000) };
  if (!value.trim()) delete state.ownerPrivate.notes[id];
  const status = document.getElementById(`owner-note-status-${id}`);
  if (status) status.textContent = 'Saving...';
  clearTimeout(ownerNoteTimer);
  ownerNoteTimer = setTimeout(async () => {
    try { await saveOwnerPrivate('notes'); if (status) status.textContent = 'Saved'; }
    catch (e) { if (status) status.textContent = "Couldn't save. Check you're logged in."; }
  }, 700);
}

// Clients page notes and payment issues, by email (owner_private key "clients"); customers never see them.
function clientNotes() { return (state.ownerPrivate && state.ownerPrivate.clients) || {}; }
let clientNoteTimer = null;
function queueClientNote(email, field, value) {
  const key = String(email || '').trim().toLowerCase();
  if (!key || !state.ownerPrivate) return;
  const all = { ...clientNotes() };
  all[key] = { ...(all[key] || {}), [field]: String(value).slice(0, 4000) };
  if (!String(all[key].notes || '').trim() && !String(all[key].issues || '').trim()) delete all[key];
  state.ownerPrivate.clients = all;
  const status = document.getElementById('client-note-status');
  if (status) status.textContent = 'Saving...';
  clearTimeout(clientNoteTimer);
  clientNoteTimer = setTimeout(async () => {
    try { await saveOwnerPrivate('clients'); if (status) status.textContent = 'Saved'; }
    catch (e) { if (status) status.textContent = "Couldn't save. Check you're logged in."; }
  }, 700);
}

// ── COMPARE SEVERAL LINKS (owner calculator) ─────────────────────────────
// Paste several model links; each is looked up (saved models first, then MakerWorld / Thingiverse) and priced
// exactly like a single calculator quote, side by side. Print time and grams can be typed in for any row.
function cmpState() {
  if (!state.compare) state.compare = { text: '', color: 'white', qty: 1, rows: [], busy: false };
  return state.compare;
}
function cmpPerPrint(r) {
  const c = cmpState();
  const mins = Number(r.minutes), grams = Number(r.grams);
  if (!(mins > 0) || !(grams > 0)) return null;
  return calcPerPrint(mins, grams, calcItem({ color: c.color }));
}
function renderLinkCompare() {
  const c = cmpState();
  return `<div class="card" id="link-compare">
    <h3 class="card-title">Compare several links</h3>
    <div class="field-help">Paste model links, one per line (up to 12). I look up the print time and filament for each and price them the same way as the calculator above, so you can compare the costs. Printables links can't be looked up, so type their numbers in. Nothing here is saved.</div>
    <div class="field"><label for="cmp-text">Model links</label>
      <textarea id="cmp-text" rows="4" spellcheck="false" placeholder="https://makerworld.com/en/models/...&#10;https://www.thingiverse.com/thing:..." oninput="cmpState().text = this.value">${esc(c.text)}</textarea></div>
    <div class="row2">
      <div class="field"><label for="cmp-color">Color</label><select id="cmp-color" onchange="cmpState().color = this.value; cmpRefresh()">${calcColorOptions(c.color)}</select></div>
      <div class="field"><label for="cmp-qty">Quantity</label><input type="number" id="cmp-qty" min="1" step="1" value="${esc(c.qty)}" oninput="cmpState().qty = this.value; cmpRefresh()" /></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" class="btn-sm" id="cmp-go" onclick="compareLinks()" ${c.busy ? 'disabled' : ''}>${c.busy ? 'Looking up...' : 'Look up and compare'}</button>
      <button type="button" class="btn-sm" onclick="state.compare = null; render();">Clear</button>
    </div>
    <div class="alert error" id="cmp-err"></div>
    <div id="cmp-results">${renderCompareResults()}</div>
  </div>`;
}
function renderCompareResults() {
  const c = cmpState();
  if (!c.rows.length) return '';
  const qty = Math.max(1, parseInt(c.qty, 10) || 1);
  const prices = c.rows.map(cmpPerPrint).filter(v => v !== null);
  const low = prices.length ? Math.min(...prices) : null, high = prices.length ? Math.max(...prices) : null;
  return `${prices.length > 1 ? `<div class="calc-match" id="cmp-summary"><strong>Cheapest $${(low * qty).toFixed(2)}</strong>, most expensive $${(high * qty).toFixed(2)} (${qty} print${qty === 1 ? '' : 's'} each, ${esc(calcPart(c.color).name)}).</div>` : ''}
    <div class="compare-list">${c.rows.map((r, i) => {
      const per = cmpPerPrint(r);
      return `<div class="compare-row ${per !== null && per === low && prices.length > 1 ? 'cheapest' : ''}" id="cmp-row-${i}">
        <div class="compare-head">
          ${safeImageUrl(r.image) ? `<img class="model-thumb" src="${esc(r.image)}" alt="" loading="lazy" onerror="this.remove()" />` : ''}
          <div class="compare-name"><strong>${esc(r.name || 'Model')}</strong>
            <div class="field-help"><a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${esc(r.link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60))}</a></div>
            <div class="field-help">${r.status === 'loading' ? 'Looking up...' : esc(r.note || '')}</div></div>
        </div>
        <div class="row2">
          <div class="field"><label for="cmp-min-${i}">Print time (minutes)</label><input type="number" id="cmp-min-${i}" min="0" step="1" value="${r.minutes || ''}" oninput="cmpEdit(${i}, 'minutes', this.value)" /></div>
          <div class="field"><label for="cmp-g-${i}">Filament (g)</label><input type="number" id="cmp-g-${i}" min="0" step="0.1" value="${r.grams || ''}" oninput="cmpEdit(${i}, 'grams', this.value)" /></div>
        </div>
        <div class="compare-price"><span id="cmp-price-${i}">${per !== null ? `$${(per * qty).toFixed(2)}` : 'Enter time and grams'}</span>
          ${per !== null ? `<span class="field-help" id="cmp-per-${i}">$${per.toFixed(2)} per print</span>` : ''}
          ${per !== null && per === low && prices.length > 1 ? '<span class="status delivered">Cheapest</span>' : ''}</div>
        <button type="button" class="btn-sm" onclick="cmpUse(${i})">Use in the calculator</button>
      </div>`;
    }).join('')}</div>`;
}
// Re-draws just the results (keeps what's typed in the link box).
function cmpRefresh() {
  const el = document.getElementById('cmp-results');
  if (el) el.innerHTML = renderCompareResults();
}
function cmpEdit(i, field, value) {
  const r = cmpState().rows[i];
  if (!r) return;
  r[field] = Number(value) > 0 ? Number(value) : 0;
  // Only the prices change while typing, so the boxes keep focus.
  const c = cmpState(), qty = Math.max(1, parseInt(c.qty, 10) || 1);
  const prices = c.rows.map(cmpPerPrint);
  const real = prices.filter(v => v !== null), low = real.length ? Math.min(...real) : null;
  c.rows.forEach((row, n) => {
    const pe = document.getElementById(`cmp-price-${n}`), card = document.getElementById(`cmp-row-${n}`);
    if (pe) pe.textContent = prices[n] !== null ? `$${(prices[n] * qty).toFixed(2)}` : 'Enter time and grams';
    if (card) card.classList.toggle('cheapest', prices[n] !== null && prices[n] === low && real.length > 1);
  });
}
async function compareLinks() {
  const c = cmpState();
  const links = [...new Set(String(c.text || '').match(/https?:\/\/[^\s,<>"']+/g) || [])].slice(0, 12);
  if (!links.length) { showAlert('cmp-err', 'Paste at least one model link that starts with https://', 'error'); return; }
  c.rows = links.map(link => ({ link, name: nameFromUrl(link) || '', minutes: 0, grams: 0, image: '', note: '', status: 'loading' }));
  c.busy = true;
  render();
  await Promise.all(c.rows.map(async r => {
    try {
      const known = getKnownEstimate({ link: r.link, name: r.name });
      if (known && known.minutes && known.grams) {
        Object.assign(r, { minutes: known.minutes, grams: known.grams, status: 'ok', note: 'From your Saved Models.' });
      } else if (/(makerworld\.com|thingiverse\.com)/i.test(r.link)) {
        const found = await lookupModelEstimate(r.link).catch(() => null);
        if (found) {
          r.image = safeImageUrl(found.image);
          if (found.name && !r.name) r.name = cleanText(found.name, 200);
        }
        const mins = cleanNumber(found && found.minutes), grams = cleanNumber(found && found.grams);
        if (found && found.ok && mins && grams) Object.assign(r, { minutes: Math.round(mins), grams, status: 'ok', note: `From ${found.source || 'the model page'}${found.profile ? ` profile "${cleanText(found.profile, 80)}"` : ''}. An automated estimate; change it if you know better.` });
        else Object.assign(r, { status: 'manual', note: "Couldn't find a print time for this link. Type the minutes and grams in." });
      } else {
        const files = printablesFilesUrl(r.link);
        Object.assign(r, { status: 'manual', note: files ? "Printables can't be looked up. Open its Files tab, copy the print time and grams in." : "Can't look this site up. Type the minutes and grams in." });
      }
    } catch (e) {
      Object.assign(r, { status: 'manual', note: "Couldn't look this up. Type the minutes and grams in." });
    }
    cmpRefresh();
  }));
  c.busy = false;
  const btn = document.getElementById('cmp-go');
  if (btn) { btn.disabled = false; btn.textContent = 'Look up and compare'; }
  cmpRefresh();
}
function cmpUse(i) {
  const r = cmpState().rows[i], c = cmpState();
  if (!r) return;
  const calc = state.ownerCalculator = blankOwnerCalculator();
  Object.assign(calc, { link: r.link, name: r.name, hours: String(Math.floor((r.minutes || 0) / 60) || ''), minutes: String((r.minutes || 0) % 60 || ''),
    grams: r.grams ? String(r.grams) : '', qty: Math.max(1, parseInt(c.qty, 10) || 1), filType: calcPart(c.color).filType, color: state.settings.colors.some(x => x.id === c.color) ? c.color : '' });
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── WHEN EMAILS GO OUT (owner guidance) ───────────────────────────────────
// What a phase or payment change emails the customer (matches Code.gs emailsFor); '' = no email.
function emailForPhase(b, phase) {
  if ((b.phase || '') === 'production' && phase === 'order_received') return '';
  return { quote_sent: 'your quote', order_received: 'the "order confirmed" email, which asks for the payment',
    final_payment_needed: 'the "printing is done" email, which asks for the rest and the shipping deposit',
    delivered: 'the "order shipped" email with tracking, invoice and refund note' }[phase] || '';
}
// What a payment is expected to be: the starting amount offered when you mark it received (you can change it).
function expectedPayment(b, status) {
  const total = orderSum(b), rules = rulesFor(b);
  if (status === 'deposit_received') return depositAmount(b, total, rules);
  if (Number(b.balancePaid) > 0) return Number(b.balancePaid);
  const done = phaseIndex(b.phase || 'estimate') >= phaseIndex('final_payment_needed');
  if (b.paymentStatus === 'deposit_received') return done ? finalPayment(b, total, rules).remainder : amountLeft(b, total, rules);
  if (payUpFront(b)) return amountLeft(b, total, rules);
  return done ? balanceDue(b, total, rules) : total;
}
// Asks how much they paid. The customer's receipt email says this amount, so it has to be right. null = cancelled, NaN = not an amount.
function askPaymentAmount(b, status) {
  const what = status === 'deposit_received' ? 'deposit' : 'payment';
  const start = Math.max(0, Math.round(expectedPayment(b, status) * 100) / 100);
  const answer = prompt(`How much did ${b.clientName || 'the customer'} pay? Copy the amount from your Venmo app. Their ${what} receipt email says this amount.`, start.toFixed(2));
  if (answer === null) return null;
  const n = Math.round(parseFloat(String(answer).replace(/[$,\s]/g, '')) * 100) / 100;
  return n > 0 ? n : NaN;
}
function emailForPayment(b, status) {
  if (isPaidInFull(b)) return '';
  return { deposit_received: 'a "deposit received" receipt', payment_received: 'a "payment received" receipt' }[status] || '';
}
// Asks before anything that emails the customer goes out. True = go ahead.
function confirmEmail(b, what) {
  if (!what || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.clientEmail || ''))) return true;
  return confirm(`This emails ${b.clientName || b.clientEmail} (${b.clientEmail}) ${what}.\n\nSend it?`);
}

function renderEmailGuide() {
  const row = (when, button, gets) => `<tr><th scope="row">${button}</th><td>${when}</td><td>${gets}</td></tr>`;
  return `<details class="card email-guide" id="email-guide">
    <summary><strong>When do emails go out? When should I press each button?</strong></summary>
    <p class="field-help">Each order shows one next step with one button. The note above the button says which email it sends. When you tap the button, a pop-up shows the exact email, and you can change the subject or any of the text first. Then choose "Send email and continue" or "Don\'t send email, continue", so you can move an order along without emailing anyone. To send one of the automatic emails yourself, like the review request, open an order and use <strong>Send an email now</strong> under the steps.</p>
    <div class="table-scroll"><table class="email-guide-table">
      <thead><tr><th scope="col">Button</th><th scope="col">Press it when</th><th scope="col">The customer gets</th></tr></thead>
      <tbody>
      ${row('You have read the request and the quote is right.', 'Send quote', 'The quote email, with a link to approve.')}
      ${row('You need answers before you can quote (optional).', 'Confirm details with the customer, then Send email', 'The email you wrote and checked, exactly as shown.')}
      ${row('They tapped Looks good and you are happy to go ahead.', 'Confirm order', 'The order-confirmed email, asking for the full payment (if ticked).')}
      ${row('Their Venmo payment shows in your Venmo app.', 'Payment received (type the amount they paid)', 'A receipt that says how much they paid. Their place in line starts now.')}
      ${row('The print is finished and photographed.', 'Printing done', 'The printing-done email: the rest plus the shipping deposit, and a request for their address. Nothing if they already paid in full.')}
      ${row('Their Venmo for the rest and the shipping deposit shows in your Venmo app.', 'Payment received (type the amount they paid)', 'A payment receipt that says how much they paid. The order moves to Ready to ship.')}
      ${row('You have mailed the package and have the tracking number.', 'Save tracking and mark Shipped', 'The order-shipped email with tracking, invoice and refund note. Then send the refund by Venmo yourself.')}
      ${row('They picked it up or you handed it over.', 'Handed over in person', 'Nothing.')}
      ${row('Tracking or the ship date changed after shipping.', 'Change shipping details on a finished order', 'A short shipping update email.')}
      ${row('You just want to say something, ask a question or answer one.', 'Send message', 'Your own words by email (with your footer) and on their order page. It never changes the order or sends a form email.')}
      </tbody></table></div>
    <p class="field-help"><strong>Never sends an email:</strong> everything in an order's More menu (change the quote, go back a step, print without a deposit, fix numbers, delete), Edit their request, notes, filament stock, the Practice tab, and approving or hiding a review.</p>
    <p class="field-help"><strong>Not sure?</strong> Use Send message for anything that isn't one of the steps above. Try a step first in Help > Practice & preview; nothing there is ever sent.</p>
  </details>`;
}

// ── NUMBERS PAGE (owner) ──────────────────────────────────────────────────
// One place to fix the amounts typed on an order: the deposit received, what postage cost, the special
// order roll and the added charges. Saving changes only those numbers.
function renderNumbersPage() {
  const q = String(state.numbersQuery || '').trim().toLowerCase();
  const all = state.batches.slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
  const only = state.numbersOnly && all.find(b => b.id === state.numbersOnly);
  const list = only ? [only] : (q ? all.filter(b => `${b.clientName} ${b.clientEmail} ${orderTitle(b)} ${b.id}`.toLowerCase().includes(q)) : all).slice(0, q ? 40 : 15);
  return `<div class="card">
    <h2 class="card-title">Numbers</h2>
    <div class="field-help">Fix an amount typed on an order, like a deposit that was entered wrong. Search for the order, change the number and tap Save numbers. This never sends an email or changes the order's steps.</div>
    ${only ? '<button type="button" class="btn-sm" onclick="state.numbersOnly = \'\'; render();">Show all orders</button>' : ''}
    <div class="field" ${only ? 'hidden' : ''}><label for="numbers-q">Search by name, email or order</label>
      <input type="search" id="numbers-q" value="${esc(state.numbersQuery || '')}" oninput="state.numbersQuery = this.value; clearTimeout(window.numbersT); window.numbersT = setTimeout(() => { render(); const el = document.getElementById('numbers-q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 300)" /></div>
  </div>
  ${list.length ? list.map(renderNumbersCard).join('') : '<div class="card"><div class="field-help">No orders match.</div></div>'}
  ${!only && !q && all.length > list.length ? '<div class="field-help" style="padding:0 1rem;">Showing the newest 15. Search to find an older order.</div>' : ''}`;
}

const money0 = v => (Number(v) || 0).toFixed(2);
function renderNumbersCard(b) {
  const total = orderSum(b), rules = rulesFor(b);
  const money = v => (Number(v) || 0).toFixed(2);
  const input = (id, label, val, help, ph) => `<div class="field"><label for="${id}-${b.id}">${label}</label>
    <input type="number" inputmode="decimal" min="0" step="0.01" id="${id}-${b.id}" value="${val}" ${ph ? `placeholder="${ph}"` : ''} />${help ? `<div class="field-help">${help}</div>` : ''}</div>`;
  const fee = Number(rules.shippingFee) || 0, pack = Number(rules.packagingFee) || 0;
  const dep = Number(b.depositAmount) || 0;
  const bal = Number(b.balancePaid) || 0, shipDep = Number(b.shippingDepositPaid) || 0;
  const owed = Math.round((total + fee) * 100) / 100, paid = Math.round((dep + bal + shipDep) * 100) / 100;
  const r = postageRefund(b, rules), refundSent = Number(b.refundSent) || 0;
  const left = Math.round((owed - paid) * 100) / 100;
  const summary = [
    `Owed: $${money(total)} order + $${money(fee)} shipping deposit = $${money(owed)}`,
    `Paid: $${money(paid)}${left > 0.004 ? ` (still owed $${money(left)})` : left < -0.004 ? ` ($${money(-left)} over)` : ' (paid in full)'}`,
    r ? `Shipping deposit refund: $${money(r.refund)}${refundSent ? ` (sent $${money(refundSent)}${r.refund - refundSent > 0.004 ? `, still to send $${money(r.refund - refundSent)}` : ''})` : ', not sent yet'}` : 'Shipping deposit refund: enter what postage cost to work it out'
  ];
  return `<div class="card" id="numbers-${esc(b.id)}">
    <h3 class="card-title">${esc(orderTitle(b))}</h3>
    <div class="field-help">${esc(b.clientName || '')} · ${esc(b.clientEmail || '')} · ${esc(phaseLabel(b.phase || 'estimate'))}</div>
    <ul class="numbers-summary">${summary.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
    <fieldset class="owner-edit-item"><legend>Payments received</legend>
    ${input('num-dep', 'Deposit received ($)', money(b.depositAmount), b.depositAt ? `Paid on ${esc(formatAustinTime(b.depositAt))}.` : 'No deposit is marked paid on this order yet, so it is not counted in the final payment.')}
    ${input('num-bal', 'Balance paid ($)', b.balancePaid ? money(b.balancePaid) : '', b.balancePaidAt ? `Paid on ${esc(formatAustinTime(b.balancePaidAt))}. ` : `Order total minus the deposit: $${money(Math.max(0, total - dep))}.`, money(Math.max(0, total - dep)))}
    ${input('num-ship', 'Shipping deposit paid ($)', b.shippingDepositPaid ? money(b.shippingDepositPaid) : '', `Normally $${money(fee)}: $${money(pack)} packaging plus postage, and the unused part is refunded.`, money(fee))}
    </fieldset>
    <fieldset class="owner-edit-item"><legend>Shipping and refund</legend>
    ${input('num-post', 'What postage cost ($)', b.postageCost === '' || b.postageCost == null ? '' : money(b.postageCost), 'Refund = shipping deposit - packaging - postage.')}
    ${input('num-refund', 'Refund sent to the customer ($)', b.refundSent ? money(b.refundSent) : '', r ? `Refund owed: $${money(r.refund)}.${b.refundSentAt ? ` Sent ${esc(formatAustinTime(b.refundSentAt))}.` : ''}` : '', r ? money(r.refund) : '')}
    </fieldset>
    <fieldset class="owner-edit-item"><legend>Order charges</legend>
    ${input('num-roll', 'Special order roll ($)', money(b.specialOrderCost))}
    ${(b.extraCharges || []).map((c, n) => input('num-x' + n, `Added charge: ${esc(c.label)} ($)`, money(c.amount))).join('')}
    </fieldset>
    <div class="alert error" id="numbers-err-${esc(b.id)}"></div><div class="alert success" id="numbers-ok-${esc(b.id)}"></div>
    <button type="button" class="btn-primary" style="width:auto;" onclick="saveNumbers('${esc(b.id)}')">Save numbers</button>
  </div>`;
}

async function saveNumbers(batchId) {
  const b = state.batches.find(x => x.id === batchId);
  if (!b) return;
  const read = id => { const el = document.getElementById(`${id}-${batchId}`); return el ? el.value.trim() : null; };
  const num = v => Math.round(parseFloat(v) * 100) / 100;
  const dep = read('num-dep'), post = read('num-post'), roll = read('num-roll');
  const bal = read('num-bal'), ship = read('num-ship'), refund = read('num-refund');
  const extras = (b.extraCharges || []).map((c, n) => read('num-x' + n));
  const bad = [dep, roll, bal, ship, refund, ...extras].some(v => v !== null && v !== '' && !(num(v) >= 0)) || [dep, roll, ...extras].some(v => v !== null && !(num(v) >= 0)) || (post !== '' && post !== null && !(num(post) >= 0));
  if (bad) { showAlert(`numbers-err-${batchId}`, 'Every amount must be a number, 0 or more.', 'error'); return; }
  b.depositAmount = num(dep);
  const now = new Date().toISOString(), had = x => x !== '' && x !== null && num(x) > 0;
  b.balancePaid = had(bal) ? num(bal) : null;
  b.balancePaidAt = had(bal) ? (b.balancePaidAt || now) : '';
  b.shippingDepositPaid = had(ship) ? num(ship) : null;
  b.refundSent = had(refund) ? num(refund) : null;
  b.refundSentAt = had(refund) ? (b.refundSentAt || now) : '';
  b.postageCost = post === '' ? '' : num(post);
  if (roll !== money0(b.specialOrderCost)) b.specialOrderCost = num(roll);
  b.extraCharges = (b.extraCharges || []).map((c, n) => ({ ...c, amount: num(extras[n]) }));
  try { await upsertBatch(b); render(); showAlert(`numbers-ok-${batchId}`, 'Saved.', 'success'); }
  catch (e) { showAlert(`numbers-err-${batchId}`, "Couldn't save. Check you're logged in.", 'error'); }
}

// ── REVIEWS FROM CUSTOMERS ────────────────────────────────────────────────
function openReviewForm(id) {
  state.reviewFor = { id, sent: false, focus: true };
  render();
  document.getElementById('review-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderReviewForm() {
  const r = state.reviewFor;
  if (!r) return '';
  const b = state.batches.find(x => x.id === r.id);
  if (!b) return '';
  if (r.sent) return `<div class="card" id="review-card"><div class="alert success" style="display:block;">${r.photoOnly ? "Thank you for the photo! It will show on the design's page once I've had a look." : "Thank you for the review! It will show on the site once I've had a look."}</div></div>`;
  if ((b.phase || 'estimate') !== 'delivered') return '';
  if (r.photoOnly) return `<div class="card ${r.focus ? 'review-gold' : ''}" id="review-card">
    <h3 class="card-title">Share a photo of your print: ${esc(orderTitle(b))}</h3>
    <div class="field-help">I'd love to see it! Photos show on the design's page once I've had a look.</div>
    <div class="field"><label for="review-name">Your name, as shown on the site</label>
      <input type="text" id="review-name" maxlength="60" value="${esc(r.name ?? firstNameAndInitial(b.clientName))}" oninput="state.reviewFor.name = this.value" /></div>
    <div class="field"><label for="review-photos">Your photos (up to 2)</label>
      <input type="file" id="review-photos" accept="image/*" multiple onchange="pickReviewPhotos(this.files)" />
      <div class="field-help" id="review-photo-status">${(r.photos || []).length ? `${r.photos.length} photo${r.photos.length > 1 ? 's' : ''} chosen.` : ''}</div></div>
    <div class="alert error" id="review-err"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;"><button type="button" class="btn-primary" id="review-send" style="width:auto;" onclick="sendReview()">Send my photo</button>
      <button type="button" class="btn-sm" onclick="state.reviewFor = null; render();">Not now</button></div></div>`;
  return `<div class="card ${r.focus ? 'review-gold' : ''}" id="review-card">
    <h3 class="card-title">Review: ${esc(orderTitle(b))}</h3>
    <div class="field">
      <span class="field-label" id="review-stars-label">Rating</span>
      <div class="review-stars" role="radiogroup" aria-labelledby="review-stars-label">
        ${[1, 2, 3, 4, 5].map(n => { const v = r.rating || 0, fill = v >= n ? 100 : v >= n - 0.5 ? 50 : 0;
          return `<span class="star"><span class="star-bg" aria-hidden="true">★</span><span class="star-fill" aria-hidden="true" style="width:${fill}%"><span class="star-in">★</span></span>
            <button type="button" role="radio" class="half-l" aria-checked="${v === n - 0.5}" aria-label="${n - 0.5} stars" onclick="state.reviewFor.rating = ${n - 0.5}; render(); document.querySelector('.review-stars .half-l[aria-label=&quot;${n - 0.5} stars&quot;]')?.focus();"></button>
            <button type="button" role="radio" class="half-r" aria-checked="${v === n}" aria-label="${n} star${n > 1 ? 's' : ''}" onclick="state.reviewFor.rating = ${n}; render(); document.querySelector('.review-stars .half-r[aria-label=&quot;${n} star${n > 1 ? 's' : ''}&quot;]')?.focus();"></button></span>`; }).join('')}
        <span class="field-help review-rating-note" aria-live="polite">${r.rating ? `${r.rating} out of 5` : 'Tap the left half of a star for a half star.'}</span>
      </div>
    </div>
    <div class="field">
      <label for="review-name">Your name, as shown on the site</label>
      <input type="text" id="review-name" maxlength="60" value="${esc(r.name ?? firstNameAndInitial(b.clientName))}" oninput="state.reviewFor.name = this.value" />
    </div>
    <div class="field">
      <label for="review-text">Your review</label>
      <textarea id="review-text" rows="4" maxlength="600" placeholder="How did it turn out?" oninput="state.reviewFor.text = this.value">${esc(r.text || '')}</textarea>
    </div>
    <div class="field">
      <label for="review-photos">Photos of your print (optional, up to 2)</label>
      <input type="file" id="review-photos" accept="image/*" multiple onchange="pickReviewPhotos(this.files)" />
      <div class="field-help" id="review-photo-status">${(r.photos || []).length ? `${r.photos.length} photo${r.photos.length > 1 ? 's' : ''} chosen.` : ''}</div>
    </div>
    <div class="alert error" id="review-err"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button type="button" class="btn-primary ${r.focus ? 'btn-gold' : ''}" id="review-send" style="width:auto;" onclick="sendReview()">Send review</button>
      <button type="button" class="btn-sm" onclick="state.reviewFor = null; render();">Not now</button>
    </div>
  </div>`;
}

function firstNameAndInitial(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : (parts[0] || '');
}

// Keeps the (at most 2) chosen files; they are shrunk and uploaded when the review is sent.
function pickReviewPhotos(files) {
  const list = Array.from(files || []);
  state.reviewFor.photos = list.slice(0, 2);
  const el = document.getElementById('review-photo-status');
  if (el) el.textContent = list.length > 2 ? 'Only the first 2 photos will be sent.' : list.length ? `${list.length} photo${list.length > 1 ? 's' : ''} chosen.` : '';
}

async function sendReview() {
  const r = state.reviewFor;
  const b = state.batches.find(x => x.id === r.id) || {};
  const text = r.photoOnly ? PHOTO_ONLY_TEXT : String(r.text || '').trim();
  if (r.photoOnly && !(r.photos || []).length) { showAlert('review-err', 'Please choose a photo.', 'error'); return; }
  if (text.length < 3) { showAlert('review-err', 'Please write a few words.', 'error'); return; }
  const btn = document.getElementById('review-send');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  try {
    const urls = [];
    for (const file of (r.photos || []).slice(0, 2)) {
      try {
        const blob = await resizePhoto(file, 1200);
        const path = `reviews/${String(r.id).replace(/[^A-Za-z0-9_-]/g, '')}-${Date.now()}-${urls.length}.jpg`;
        await uploadStoredPhoto(path, blob, SUPA_KEY);
        urls.push(GALLERY_PUBLIC_PREFIX + path);
      } catch (e) { console.error('Review photo error:', e); }
    }
    if ((r.photos || []).length && urls.length < Math.min(2, r.photos.length) && !urls.length) {
      if (btn) { btn.disabled = false; btn.textContent = 'Send review'; }
      showAlert('review-err', "Couldn't upload your photos. Try JPG or PNG pictures, or send the review without them.", 'error');
      return;
    }
    const send = rating => supaFetch('/rpc/submit_review', { method: 'POST', body: JSON.stringify({
      p_token: b.accessToken, p_name: String(r.name ?? firstNameAndInitial(b.clientName)).trim(), p_text: text, p_rating: rating || null, p_photos: urls
    }) });
    // Half stars need supabase/owner-tools.sql and order-links.sql to have been run again. Until then the database only
    // takes whole stars, so a half star is sent rounded down rather than losing the review.
    try { await send(r.rating); }
    catch (e) { if (r.rating && r.rating % 1) await send(Math.floor(r.rating)); else throw e; }
    state.reviewFor.sent = true;
    render();
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Send review'; }
    showAlert('review-err', "Couldn't send your review. Please try again, or just reply to any of my emails.", 'error');
  }
}

// Owner: reviews waiting for approval, shown in Site Settings.
async function loadCustomerReviews() {
  try {
    state.customerReviews = await supaFetch('/customer_reviews?status=eq.new&order=created_at.asc') || [];
    state.customerReviewsError = false;
  } catch (e) {
    state.customerReviews = [];
    state.customerReviewsError = true;
  }
}

function renderReviewApprovals() {
  if (state.customerReviewsError) return `<div class="field-help">Customer reviews need a one-time setup: run supabase/owner-tools.sql in the Supabase SQL Editor.</div>`;
  const list = state.customerReviews || [];
  if (!list.length) return `<div class="field-help">New reviews from customers show up here for you to approve. Customers get a review link by email a week after delivery.</div>`;
  return `<div class="review-approvals">
    <div class="owner-order-summary-label">New from customers (${list.length})</div>
    ${list.map(r => `<div class="review-approval">
      <div>${r.rating ? `<span aria-label="${r.rating} stars">${'★'.repeat(Math.floor(r.rating))}${r.rating % 1 ? '½' : ''}</span> ` : ''}"${esc(r.text)}"${r.name ? ` <span class="field-help">- ${esc(r.name)}</span>` : ''}</div>
      ${(r.photos || []).length ? `<div class="finished-photo-row">${r.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer"><img src="${esc(u)}" alt="Photo from the customer" loading="lazy" /></a>`).join('')}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn-sm" onclick="decideReview('${esc(r.job_id)}', true)">Approve and show</button>
        <button type="button" class="btn-sm danger" onclick="decideReview('${esc(r.job_id)}', false)">Don't show</button>
      </div>
    </div>`).join('')}
  </div>`;
}

async function decideReview(jobId, approve) {
  const r = (state.customerReviews || []).find(x => x.job_id === jobId);
  if (!r) return;
  try {
    if (approve && r.text === PHOTO_ONLY_TEXT) {
      const b = state.batches.find(x => x.id === jobId), gid = ((b && b.items || []).find(it => it.galleryId) || {}).galleryId || '';
      const customerPhotos = [{ id: settingsId(), name: r.name || '', designId: gid, photos: (r.photos || []).slice(0, 2), date: String(r.created_at || '').slice(0, 10) }].concat(state.settings.customerPhotos || []).slice(0, 60);
      await saveSettings({ ...state.settings, customerPhotos });
      state.settingsDraft = null;
    } else if (approve) {
      const reviews = [{ id: settingsId(), name: r.name || '', text: r.text, designId: '', photos: r.photos || [], rating: Number(r.rating) || null, date: String(r.created_at || '').slice(0, 10) }].concat(state.settings.reviews || []);
      await saveSettings({ ...state.settings, reviews });
      state.settingsDraft = null;
    }
    await supaFetch(`/customer_reviews?job_id=eq.${encodeURIComponent(jobId)}`, {
      method: 'PATCH', headers: { 'Prefer': 'return=minimal' }, body: JSON.stringify({ status: approve ? 'approved' : 'dismissed' })
    });
    state.customerReviews = state.customerReviews.filter(x => x.job_id !== jobId);
    render();
    if (approve) { const msg = r.text === PHOTO_ONLY_TEXT ? 'Photo added. It shows on that design\'s page now.' : 'Review added. It shows on the home page now.'; if (document.getElementById('settings-ok')) showAlert('settings-ok', msg, 'success'); else softNote(msg); }
  } catch (e) {
    showAlert('settings-err', "Couldn't update that review. Check you're logged in.", 'error');
  }
}

// ── FILAMENT STOCK ────────────────────────────────────────────────────────
// owner_private 'inventory': { [colorId]: { grams, low } }. Grams come off when an order moves to Printing.

function inventory() { return (state.ownerPrivate && state.ownerPrivate.inventory) || {}; }
function stockFor(colorId) { const s = inventory()[colorId]; return s && Number.isFinite(s.grams) ? s : null; }
function lowStockColors() {
  return state.settings.colors.filter(c => { const s = stockFor(c.id); return s && s.grams <= (Number.isFinite(s.low) ? s.low : currentRules().lowStockGrams); });
}
// Colors customers can pick: stocked ones that haven't run out.
// Colors ticked "Only on products I choose" (Settings > Colors) show only on designs that list them (`showColors`).
function customerColors(gid) {
  const g = gid ? (state.gallery || []).find(x => x.id === gid) : null, extra = (g && g.showColors) || [];
  const isBW = c => !c.special && /^(black|white)$/i.test(String(c.name).trim());
  const rank = c => (isBW(c) ? (/^black$/i.test(String(c.name).trim()) ? 0 : 1) : 2);
  return state.settings.colors.filter(c => (!c.outOfStock || isBW(c)) && (!c.hidden || extra.includes(c.id))).map((c, n) => [c, n]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
}

// Grams each stocked color in an order uses (special order and leftover-roll colors are the customer's own roll).
function orderColorGrams(b) {
  const used = {};
  b.items.forEach(it => itemParts(it).forEach(p => {
    if (p.colorId && !['special_order', 'leftover'].includes(p.filType)) used[p.colorId] = (used[p.colorId] || 0) + partGrams(it, p);
  }));
  return used;
}

// Called when an order moves to Printing (take its grams off) or back to the start (put them back).
async function adjustStockForOrder(b, take) {
  if (!state.ownerPrivate || state.ownerPrivateError) return;
  if (take === !!b.stockTaken) return;
  const inv = { ...inventory() };
  let changed = false;
  Object.entries(orderColorGrams(b)).forEach(([id, grams]) => {
    if (!inv[id] || !Number.isFinite(inv[id].grams)) return;
    inv[id] = { ...inv[id], grams: Math.round((inv[id].grams + (take ? -grams : grams)) * 10) / 10 };
    changed = true;
  });
  b.stockTaken = take;
  if (!changed) return;
  state.ownerPrivate.inventory = inv;
  try { await saveOwnerPrivate('inventory'); await syncOutOfStock(); } catch (e) { /* shown on the Filament tab */ }
}

// Hides colors at 0 g from customers (and shows them again once restocked).
async function syncOutOfStock() {
  let changed = false;
  const colors = state.settings.colors.map(c => {
    const s = stockFor(c.id);
    const out = !!(s && s.grams <= 0);
    if (out !== !!c.outOfStock) changed = true;
    return { ...c, outOfStock: out };
  });
  if (changed) { await saveSettings({ ...state.settings, colors }); state.settingsDraft = null; }
}

function renderStockAlerts() {
  const low = lowStockColors();
  if (!low.length) return '';
  return `<div class="alert error stock-alert" style="display:block;" role="status">
    <strong>Running low:</strong> ${low.map(c => `${esc(c.name)} (${Math.max(0, stockFor(c.id).grams).toFixed(0)} g${stockFor(c.id).grams <= 0 ? ', hidden from customers' : ''})`).join(', ')}.
    <button type="button" class="btn-sm" onclick="setOwnerTab('filament')">Update stock</button>
  </div>`;
}

// Settings -> Filament & colors: how much of each color is on hand (saved as soon as it's changed).
function renderStockCard() {
  const colors = state.settings.colors;
  return `
    <h3 class="card-title" style="margin-top:1.5rem;">Stock on hand</h3>
    <div class="field-help" style="margin-bottom:8px;">Saved as soon as you change it. Grams come off when an order moves to Printing. Bought rolls on Amazon? Read the invoice: it adds the grams here, the cost to your expenses, and any new colors.</div>
    ${renderInvoiceReader('stock')}
    ${state.ownerPrivateError ? `<div class="alert error" style="display:block;">Filament stock needs a one-time setup: run supabase/owner-tools.sql in the Supabase SQL Editor.</div>` : ''}
    <div class="card">
      ${colors.length ? `<div class="stock-table">
        ${colors.map(c => {
          const s = stockFor(c.id);
          const low = s && Number.isFinite(s.low) ? s.low : currentRules().lowStockGrams;
          const status = !s ? 'Not tracked' : s.grams <= 0 ? 'Out: hidden from customers' : s.grams <= low ? 'Running low' : 'OK';
          return `<div class="stock-row">
            <div class="stock-name"><span class="swatch" style="background:${esc(c.hex)}" aria-hidden="true"></span> ${esc(c.name)}
              <span class="stock-status ${!s ? '' : s.grams <= low ? 'bad' : 'ok'}">${status}</span></div>
            <div class="stock-field">
              <label for="stock-${esc(c.id)}">On hand (g)</label>
              <div class="stock-amount">
                <input type="number" id="stock-${esc(c.id)}" min="0" step="1" value="${s ? Math.max(0, s.grams) : ''}" placeholder="Not tracked" onchange="setStock('${esc(c.id)}', this.value)" />
                <button type="button" class="btn-sm" onclick="addRoll('${esc(c.id)}')" aria-label="Add a 1 kg roll of ${esc(c.name)}">+ 1 kg roll</button>
              </div>
            </div>
            <div class="stock-field">
              <label for="stock-low-${esc(c.id)}">Warn me at (g)</label>
              <input type="number" id="stock-low-${esc(c.id)}" min="0" step="10" value="${low}" onchange="setLowStock('${esc(c.id)}', this.value)" />
            </div>
          </div>`;
        }).join('')}
      </div>` : `<div class="field-help">Add your colors above (and save) first.</div>`}
      <div class="alert error" id="stock-err"></div>
      <p class="field-help">Leave a color blank to not track it. Special order and leftover-roll colors aren't counted (those rolls are the customer's). Moving an order back to the start puts its grams back.</p>
    </div>`;
}

async function writeStock(id, patch) {
  const inv = { ...inventory() };
  inv[id] = { ...(inv[id] || {}), ...patch };
  if (inv[id].grams === null) delete inv[id];
  state.ownerPrivate = { ...(state.ownerPrivate || {}), inventory: inv };
  try {
    await saveOwnerPrivate('inventory');
    await syncOutOfStock();
    render();
  } catch (e) {
    showAlert('stock-err', "Couldn't save. Check you're logged in, and that supabase/owner-tools.sql has been run.", 'error');
  }
}
function setStock(id, value) { const g = parseFloat(value); writeStock(id, { grams: Number.isFinite(g) && g >= 0 ? g : null }); }
function addRoll(id) { const s = stockFor(id); writeStock(id, { grams: (s ? Math.max(0, s.grams) : 0) + 1000 }); }
function setLowStock(id, value) { const g = parseFloat(value); if (stockFor(id)) writeStock(id, { low: Number.isFinite(g) && g >= 0 ? g : currentRules().lowStockGrams }); }

// ── MONEY: PROFIT AND TAX REPORT ──────────────────────────────────────────
// owner_private 'money': { costPerKg, expenses: [{ id, date: 'YYYY-MM-DD', what, amount }] }.
// Sales count when payment is received; material cost is an estimate from grams and your cost per kg
// (special order rolls count at what you charged for them).
const DEFAULT_COST_PER_KG = 20;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function moneyData() { return (state.ownerPrivate && state.ownerPrivate.money) || {}; }
function costPerKg() { const c = Number(moneyData().costPerKg); return Number.isFinite(c) && c >= 0 ? c : DEFAULT_COST_PER_KG; }
function expenses() { return Array.isArray(moneyData().expenses) ? moneyData().expenses : []; }
// owner_private 'money'.ads: [{ id, date, where, amount }]: what SoloPrint spends on ads (Facebook, flyers...), kept apart from other expenses.
function adCosts() { return Array.isArray(moneyData().ads) ? moneyData().ads : []; }
const AD_PLACES = ['Facebook', 'Instagram', 'Google', 'TikTok', 'Nextdoor', 'Craigslist', 'Flyers', 'Craft fair', 'Business cards'];

function paidDate(b) {
  return b.paidAt || (b.phaseHistory || {}).delivered || (b.phaseHistory || {}).order_received || b.createdAt;
}
function orderMaterialCost(b) {
  const perGram = costPerKg() / 1000;
  let cost = specialOrderCost(b);
  b.items.forEach(it => itemParts(it).forEach(p => {
    if (!['special_order', 'leftover'].includes(p.filType)) cost += partGrams(it, p) * perGram;
  }));
  return cost;
}

function moneyReport(year) {
  const months = MONTH_NAMES.map(name => ({ name, sales: 0, material: 0, expenses: 0, ads: 0, orders: 0 }));
  const orders = [];
  state.batches.forEach(b => {
    if (b.paymentStatus !== 'payment_received') return;
    const d = new Date(paidDate(b));
    if (d.getFullYear() !== year) return;
    const sales = orderSum(b), material = orderMaterialCost(b);
    const m = months[d.getMonth()];
    m.sales += sales; m.material += material; m.orders += 1;
    orders.push({ b, date: d, sales, material });
  });
  const exp = expenses().filter(e => String(e.date).startsWith(String(year)));
  exp.forEach(e => { const mm = Number(String(e.date).slice(5, 7)) - 1; if (months[mm]) months[mm].expenses += Number(e.amount) || 0; });
  const ads = adCosts().filter(e => String(e.date).startsWith(String(year)));
  ads.forEach(e => { const mm = Number(String(e.date).slice(5, 7)) - 1; if (months[mm]) months[mm].ads += Number(e.amount) || 0; });
  const total = months.reduce((t, m) => ({ sales: t.sales + m.sales, material: t.material + m.material, expenses: t.expenses + m.expenses, ads: t.ads + m.ads, orders: t.orders + m.orders }), { sales: 0, material: 0, expenses: 0, ads: 0, orders: 0 });
  const unpaid = state.batches.filter(b => ['order_received', 'production', 'delivered'].includes(b.phase) && b.paymentStatus !== 'payment_received');
  return { months, orders: orders.sort((a, b) => a.date - b.date), expenses: exp, ads, total, unpaid };
}

function money2(n) { const v = Number(n) || 0; return `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`; }

// Money & Sales: every order by date, newest first (the Orders tab is organised by customer instead).
function renderOwnerOrdersList() {
  const q = String(state.ordersListQuery || '').trim().toLowerCase();
  const all = [...state.batches].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .filter(b => !q || `${b.clientName} ${b.clientEmail} ${orderTitle(b)} ${b.id}`.toLowerCase().includes(q));
  const max = state.ordersListMax || 25, rows = all.slice(0, max);
  const day = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `<div class="card" id="all-orders">
    <h3 class="card-title">All orders by date</h3>
    <div class="field-help">Newest first. ${state.ownerHistoryAll ? '' : `Only open orders and the last ${RECENT_ORDER_DAYS} days are loaded here.`}</div>
    <div class="field"><label for="all-orders-q">Search name, email, item or order number</label>
      <input type="search" id="all-orders-q" value="${esc(state.ordersListQuery || '')}" oninput="state.ordersListQuery = this.value; state.ordersListMax = 25; clearTimeout(window.aolT); window.aolT = setTimeout(() => { render(); const el = document.getElementById('all-orders-q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 250)" /></div>
    <div class="table-scroll"><table class="all-orders-table">
      <thead><tr><th scope="col">Date</th><th scope="col">Customer</th><th scope="col">Order</th><th scope="col">Step</th><th scope="col">Total</th><th scope="col">Payment</th><th scope="col"><span class="sr-only">Open</span></th></tr></thead>
      <tbody>${rows.map(b => { const total = batchTotal(b); return `<tr>
        <td data-label="Date">${esc(day(b.createdAt))}</td><td data-label="Customer">${esc(b.clientName || b.clientEmail || '')}</td><td data-label="Order">${esc(orderTitle(b))}</td>
        <td data-label="Step">${esc(phaseLabel(b.phase || 'estimate'))}</td><td data-label="Total">${total === null ? '–' : '$' + total.toFixed(2)}</td><td data-label="Payment">${esc(paymentLabel(b.paymentStatus || 'unpaid'))}</td>
        <td><button type="button" class="btn-sm" onclick="focusOwnerOrder('${esc(b.id)}')" aria-label="Open order ${esc(b.id)} in Customers">Open</button></td></tr>`; }).join('')
        || '<tr><td colspan="7">No orders match.</td></tr>'}</tbody>
    </table></div>
    ${all.length > rows.length ? `<button type="button" class="btn-sm" onclick="state.ordersListMax = ${max + 25}; render();">Show more (${all.length - rows.length} more)</button>` : ''}
  </div>`;
}
// ── VENMO LINK FOR ANY AMOUNT (owner, Money & Sales) ────────────────────────
// Type an amount (and a note) and get the same kind of Venmo pay link the emails use, to copy or text to someone. Nothing is saved.
function venmoCustomUrl(amount, note) {
  const n = Math.round(Number(amount) * 100) / 100;
  if (!(n > 0) || n > 100000) return '';
  const user = encodeURIComponent(currentRules().venmo);
  return `https://venmo.com/${user}?txn=pay&amount=${n.toFixed(2)}&note=${encodeURIComponent(String(note || '').trim().slice(0, 100) || 'SoloPrint')}`;
}
function renderVenmoLinkCard() {
  const own = state.venmoLink || { amount: '', note: '' };
  return `<div class="card" id="venmo-link-card">
    <h3 class="card-title">Venmo link for any amount</h3>
    <p class="field-help" style="margin-top:0;">Type an amount to get a Venmo pay link for it, like the ones in your emails. Copy it and send it to anyone. Nothing is saved.</p>
    <div class="row2">
      <div class="field"><label for="venmo-amount">Amount ($)</label>
        <input type="number" id="venmo-amount" min="0" step="0.01" inputmode="decimal" placeholder="e.g. 112" value="${esc(own.amount)}" oninput="venmoLinkUpdate()" /></div>
      <div class="field"><label for="venmo-note">Note on the payment (optional)</label>
        <input type="text" id="venmo-note" maxlength="100" placeholder="SoloPrint" value="${esc(own.note)}" oninput="venmoLinkUpdate()" /></div>
    </div>
    <div id="venmo-link-out" aria-live="polite">${renderVenmoLinkOut(own.amount, own.note)}</div>
  </div>`;
}
function renderVenmoLinkOut(amount, note) {
  const url = venmoCustomUrl(amount, note);
  if (!url) return '<div class="field-help">Type an amount to see the link.</div>';
  return `<div class="price-preview-box"><strong>$${(Math.round(Number(amount) * 100) / 100).toFixed(2)}</strong> to ${esc(currentRules().venmo)}<br /><a href="${esc(url)}" id="venmo-link-url" style="word-break:break-all;">${esc(url)}</a></div>
    <div class="actions"><button type="button" class="btn-secondary" id="venmo-copy" onclick="venmoLinkCopy()">Copy link</button> <a class="btn-secondary" id="venmo-open" href="${esc(url)}">Open in Venmo</a></div>
    <div class="alert" id="venmo-copy-note" role="status"></div>`;
}
function venmoLinkUpdate() {
  state.venmoLink = { amount: document.getElementById('venmo-amount')?.value || '', note: document.getElementById('venmo-note')?.value || '' };
  const out = document.getElementById('venmo-link-out');
  if (out) out.innerHTML = renderVenmoLinkOut(state.venmoLink.amount, state.venmoLink.note);
}
function venmoLinkCopy() {
  const own = state.venmoLink || {}, url = venmoCustomUrl(own.amount, own.note), note = document.getElementById('venmo-copy-note');
  const done = ok => { if (note) { note.textContent = ok ? 'Copied.' : "Couldn't copy. Press and hold the link to copy it."; note.style.display = 'block'; } };
  try { navigator.clipboard.writeText(url).then(() => done(true), () => done(false)); } catch (e) { done(false); }
}

function renderOwnerMoneyPage() {
  const years = [...new Set(state.batches.map(b => new Date(paidDate(b)).getFullYear()).concat(expenses().concat(adCosts()).map(e => Number(String(e.date).slice(0, 4))), etsyOrders().concat(etsyCosts()).map(o => Number(String(o.date).slice(0, 4))), [new Date().getFullYear()]))]
    .filter(Number.isFinite).sort((a, b) => b - a);
  const year = state.moneyYear || new Date().getFullYear();
  const r = moneyReport(year);
  const today = new Date().toISOString().slice(0, 10);
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div>
        <div><h2 class="section-title">Money</h2><div class="section-sub">Sales, material cost and expenses by month, with a yearly export for taxes</div></div>
      </div>
    </div>
    ${state.ownerPrivateError ? `<div class="alert error" style="display:block;">Expenses need a one-time setup: run supabase/owner-tools.sql in the Supabase SQL Editor.</div>` : ''}
    <div class="card">
      <div class="money-controls">
        <div class="field" style="margin-bottom:0;">
          <label for="money-year">Year</label>
          <select id="money-year" onchange="state.moneyYear = Number(this.value); render();">${years.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select>
        </div>
        <div class="field" style="margin-bottom:0;">
          <label for="money-cost">Your filament cost per 1 kg roll ($)</label>
          <input type="number" id="money-cost" min="0" step="0.01" value="${costPerKg()}" onchange="setCostPerKg(this.value)" />
        </div>
        <button type="button" class="btn-sm" onclick="exportMoneyReport(${year})">Download ${year} for taxes (Excel)</button>
      </div>
      <div class="stats-row money-stats">
        <div class="stat-card"><div class="stat-val">${money2(r.total.sales)}</div><div class="stat-label">Sales (paid)</div></div>
        <div class="stat-card"><div class="stat-val">${money2(r.total.material)}</div><div class="stat-label">Material used (est.)</div></div>
        <div class="stat-card"><div class="stat-val">${money2(r.total.sales - r.total.material)}</div><div class="stat-label">Profit after material</div></div>
        <div class="stat-card"><div class="stat-val">${money2(r.total.expenses)}</div><div class="stat-label">Expenses</div></div>
        <div class="stat-card"><div class="stat-val">${money2(r.total.ads)}</div><div class="stat-label">Ad costs</div></div>
        <div class="stat-card"><div class="stat-val">${money2(r.total.sales - r.total.expenses - r.total.ads)}</div><div class="stat-label">Sales minus expenses and ads</div></div>
      </div>
      ${r.unpaid.length ? `<p class="field-help">Not paid yet: ${r.unpaid.length} order${r.unpaid.length === 1 ? '' : 's'}, ${money2(r.unpaid.reduce((s, b) => s + orderSum(b), 0))}. These count once you mark them paid.</p>` : ''}
      <div class="table-scroll">
        <table class="money-table">
          <thead><tr><th scope="col">Month</th><th scope="col">Orders</th><th scope="col">Sales</th><th scope="col">Material (est.)</th><th scope="col">Profit after material</th><th scope="col">Expenses</th><th scope="col">Ads</th></tr></thead>
          <tbody>${r.months.filter((m, i) => !(Number(year) === new Date().getFullYear() && i > new Date().getMonth() && !m.orders && !m.sales && !m.expenses && !m.ads)).map(m => `<tr><th scope="row">${m.name}</th><td>${m.orders || ''}</td><td>${m.sales ? money2(m.sales) : ''}</td><td>${m.material ? money2(m.material) : ''}</td><td>${m.sales ? money2(m.sales - m.material) : ''}</td><td>${m.expenses ? money2(m.expenses) : ''}</td><td>${m.ads ? money2(m.ads) : ''}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th scope="row">Total</th><td>${r.total.orders}</td><td>${money2(r.total.sales)}</td><td>${money2(r.total.material)}</td><td>${money2(r.total.sales - r.total.material)}</td><td>${money2(r.total.expenses)}</td><td>${money2(r.total.ads)}</td></tr></tfoot>
        </table>
      </div>
    </div>
    <div class="card">
      <h3 class="card-title">Paid orders in ${year}</h3>
      ${r.orders.length ? `<div class="table-scroll"><table class="money-table">
        <thead><tr><th scope="col">Paid</th><th scope="col">Customer</th><th scope="col">Order</th><th scope="col">Sale</th><th scope="col">Material (est.)</th><th scope="col">Profit</th></tr></thead>
        <tbody>${r.orders.map(o => `<tr><td>${o.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td><td>${esc(o.b.clientName)}</td><td>${esc(orderTitle(o.b))}</td><td>${money2(o.sales)}</td><td>${money2(o.material)}</td><td>${money2(o.sales - o.material)}</td></tr>`).join('')}</tbody>
      </table></div>` : `<div class="field-help">No paid orders in ${year} yet.</div>`}
    </div>
    <div class="card">
      <h3 class="card-title">Expenses in ${year}</h3>
      <p class="field-help" style="margin-top:0;">Filament, parts, tools, shipping supplies: anything you bought for the shop. Bought on Amazon? Read the invoice instead of typing it: filament rolls also go into your stock, and new colors into your colors.</p>
      ${renderInvoiceReader('money')}
      <div class="expense-form">
        <div class="field"><label for="exp-date">Date</label><input type="date" id="exp-date" value="${today}" /></div>
        <div class="field" style="flex:2;"><label for="exp-what">What</label><input type="text" id="exp-what" maxlength="120" placeholder="e.g. 3 rolls of Black PLA" /></div>
        <div class="field"><label for="exp-amount">Amount ($)</label><input type="number" id="exp-amount" min="0" step="0.01" /></div>
        <button type="button" class="btn-sm" onclick="addExpense()">Add expense</button>
      </div>
      <div class="alert error" id="money-err"></div>
      ${r.expenses.length ? `<div class="table-scroll"><table class="money-table">
        <thead><tr><th scope="col">Date</th><th scope="col">What</th><th scope="col">Amount</th><th scope="col"><span class="sr-only">Remove</span></th></tr></thead>
        <tbody>${r.expenses.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).map(e => `<tr><td>${esc(e.date)}</td><td>${esc(e.what)}</td><td>${money2(e.amount)}</td><td><button type="button" class="btn-sm danger" onclick="removeExpense('${esc(e.id)}')" aria-label="Remove ${esc(e.what)}">✕</button></td></tr>`).join('')}</tbody>
      </table></div>` : ''}
    </div>
    ${renderAdsCard(year, r)}
    ${renderEtsyCard(year, r.total)}`;
}

async function writeMoney(patch) {
  state.ownerPrivate = { ...(state.ownerPrivate || {}), money: { ...moneyData(), ...patch } };
  try { await saveOwnerPrivate('money'); render(); }
  catch (e) { showAlert('money-err', "Couldn't save. Check you're logged in, and that supabase/owner-tools.sql has been run.", 'error'); }
}
function setCostPerKg(value) { const c = parseFloat(value); writeMoney({ costPerKg: Number.isFinite(c) && c >= 0 ? c : DEFAULT_COST_PER_KG }); }
function addExpense() {
  const date = (document.getElementById('exp-date') || {}).value || '';
  const what = String((document.getElementById('exp-what') || {}).value || '').trim();
  const amount = parseFloat((document.getElementById('exp-amount') || {}).value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !what || !Number.isFinite(amount) || amount < 0) {
    showAlert('money-err', 'Fill in the date, what it was, and the amount.', 'error');
    return;
  }
  state.moneyYear = Number(date.slice(0, 4));
  writeMoney({ expenses: expenses().concat({ id: settingsId(), date, what: what.slice(0, 120), amount: Math.round(amount * 100) / 100 }) });
}
function renderAdsCard(year, r) {
  const today = new Date().toISOString().slice(0, 10);
  const byPlace = {};
  r.ads.forEach(a => { byPlace[a.where] = (byPlace[a.where] || 0) + (Number(a.amount) || 0); });
  const places = Object.entries(byPlace).sort((a, b) => b[1] - a[1]);
  return `<div class="card" id="ads-card">
    <h3 class="card-title">Ad costs in ${year}</h3>
    <p class="field-help" style="margin-top:0;">What you spend advertising SoloPrint: Facebook or Instagram ads, Google, flyers, business cards, a craft fair table. Etsy Ads go in the Etsy card below.</p>
    <div class="expense-form">
      <div class="field"><label for="ad-date">Date</label><input type="date" id="ad-date" value="${today}" /></div>
      <div class="field" style="flex:2;"><label for="ad-where">Where</label><input type="text" id="ad-where" maxlength="60" list="ad-places" placeholder="e.g. Facebook" />
        <datalist id="ad-places">${[...new Set(AD_PLACES.concat(adCosts().map(a => a.where)))].map(p => `<option value="${esc(p)}"></option>`).join('')}</datalist></div>
      <div class="field"><label for="ad-amount">Amount ($)</label><input type="number" id="ad-amount" min="0" step="0.01" /></div>
      <button type="button" class="btn-sm" id="ad-add" onclick="addAdCost()">Add ad cost</button>
    </div>
    <div class="alert error" id="ad-err"></div>
    ${r.ads.length ? `<p class="field-help" id="ad-summary">${money2(r.total.ads)} on ads in ${year}${places.length > 1 ? ` (${places.map(([p, n]) => `${esc(p)} ${money2(n)}`).join(', ')})` : ''}.${r.total.orders ? ` That's ${money2(r.total.ads / r.total.orders)} per paid site order.` : ''}</p>
      <div class="table-scroll"><table class="money-table">
        <thead><tr><th scope="col">Date</th><th scope="col">Where</th><th scope="col">Amount</th><th scope="col"><span class="sr-only">Remove</span></th></tr></thead>
        <tbody>${r.ads.slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).map(a => `<tr><td>${esc(a.date)}</td><td>${esc(a.where)}</td><td>${money2(a.amount)}</td><td><button type="button" class="btn-sm danger" onclick="removeAdCost('${esc(a.id)}')" aria-label="Remove ${esc(a.where)} ad ${esc(a.date)}">✕</button></td></tr>`).join('')}</tbody>
      </table></div>` : `<div class="field-help">No ad costs in ${year} yet.</div>`}
  </div>`;
}
function addAdCost() {
  const v = k => String((document.getElementById(`ad-${k}`) || {}).value || '').trim();
  const amount = parseFloat(v('amount'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v('date')) || !v('where') || !Number.isFinite(amount) || amount < 0) { showAlert('ad-err', 'Fill in the date, where the ad ran, and the amount.', 'error'); return; }
  state.moneyYear = Number(v('date').slice(0, 4));
  writeMoney({ ads: adCosts().concat({ id: settingsId(), date: v('date'), where: v('where').slice(0, 60), amount: Math.round(amount * 100) / 100 }) });
}
function removeAdCost(id) {
  if (!confirm('Remove this ad cost?')) return;
  writeMoney({ ads: adCosts().filter(a => a.id !== id) });
}
function removeExpense(id) {
  if (!confirm('Remove this expense?')) return;
  writeMoney({ expenses: expenses().filter(e => e.id !== id) });
}

function exportMoneyReport(year) {
  const r = moneyReport(year);
  const round = n => Math.round((Number(n) || 0) * 100) / 100;
  const summary = [['Month', 'Orders', 'Sales', 'Material (est.)', 'Profit after material', 'Expenses', 'Ads']]
    .concat(r.months.map(m => [m.name, m.orders, round(m.sales), round(m.material), round(m.sales - m.material), round(m.expenses), round(m.ads)]),
      [['Total', r.total.orders, round(r.total.sales), round(r.total.material), round(r.total.sales - r.total.material), round(r.total.expenses), round(r.total.ads)]],
      [[], ['Sales minus expenses and ads', '', round(r.total.sales - r.total.expenses - r.total.ads)], ['Filament cost per kg used for estimates', '', costPerKg()]]);
  const orders = [['Paid', 'Order #', 'Customer', 'Email', 'Items', 'Sale', 'Material (est.)', 'Profit']]
    .concat(r.orders.map(o => [o.date.toISOString().slice(0, 10), o.b.id, o.b.clientName, o.b.clientEmail, orderTitle(o.b), round(o.sales), round(o.material), round(o.sales - o.material)]));
  const exp = [['Date', 'What', 'Amount']].concat(r.expenses.map(e => [e.date, e.what, round(e.amount)]));
  const ey = etsyYear(year);
  const etsy = [['Date', 'Etsy order', 'Buyer', 'Items', 'Item sales', 'Shipping paid', 'Sales tax (not counted)', 'Fees', 'Shipping costs', 'Marketing', 'Material (est.)', 'Refund', 'Profit', 'Note']]
    .concat(ey.orders.slice().reverse().map(o => [o.date, o.etsyId || '', o.buyer || '', o.items || '', round(o.sale), round(o.shipping), round(o.tax), round(o.fees), round(o.label), round(o.ads), round(etsyMaterial(o)), round(o.refund), round(etsyProfit(o)), o.note || '']),
      [[], ['Etsy marketing and other charges'], ...ey.costs.map(c => { const k = etsyCostKind(c); return [c.date, '', '', c.what, '', '', '', k === 'fees' ? round(c.amount) : '', k === 'shipping' ? round(c.amount) : '', k === 'ads' ? round(c.amount) : '']; })]);
  summary.push([], ['Etsy sales (with shipping paid)', '', round(ey.t.sales)], ['Etsy fees and charges', '', round(ey.t.fees + ey.t.other)], ['Etsy shipping costs', '', round(ey.t.labels)], ['Etsy marketing', '', round(ey.t.ads)],
    ['Etsy material (est.)', '', round(ey.t.material)], ['Etsy profit', '', round(ey.t.profit)], ['Both shops: profit after material, fees, shipping, marketing, expenses and ads', '', round(r.total.sales - r.total.material - r.total.expenses - r.total.ads + ey.t.profit)]);
  if (typeof XLSX === 'undefined') { showAlert('money-err', "The spreadsheet tool didn't load. Check your connection and try again.", 'error'); return; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), 'Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(orders), 'Paid orders');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(exp), 'Expenses');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Date', 'Where', 'Amount']].concat(r.ads.map(a => [a.date, a.where, round(a.amount)]))), 'Ads');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(etsy), 'Etsy');
  XLSX.writeFile(wb, `soloprint-${year}-taxes.xlsx`);
}

// ── ETSY SALES: import Etsy's download files, or type sales in by hand ────
// owner_private 'etsy' (never in an order: buyers' names stay owner-only; addresses are never kept):
// { orders: [{ id, etsyId, date 'YYYY-MM-DD', buyer, items, sale, shipping, tax, fees, cardFee, label, grams, material, refund, note, edited }],
//   costs: [{ id, date, what, amount }] (Etsy charges not tied to one order: listing fees, ads, labels without an order),
//   seen: [statement line fingerprints already counted] }.
// Etsy profit for an order = sale + shipping paid - refund - fees - shipping label - material. Sales tax is shown but Etsy pays it.
// Material: typed $ amount, else grams x your cost per kg (the same rule as site orders).
function etsyData() { return (state.ownerPrivate && state.ownerPrivate.etsy) || {}; }
function etsyOrders() { return Array.isArray(etsyData().orders) ? etsyData().orders : []; }
function etsyCosts() { return Array.isArray(etsyData().costs) ? etsyData().costs : []; }
function etsyNum(v) { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; }
function etsyMaterial(o) { return o.material !== null && o.material !== undefined && o.material !== '' ? etsyNum(o.material) : etsyNum((Number(o.grams) || 0) * costPerKg() / 1000); }
function etsyProfit(o) { return etsyNum(etsyNum(o.sale) + etsyNum(o.shipping) - etsyNum(o.refund) - etsyNum(o.fees) - etsyNum(o.label) - etsyNum(o.ads) - etsyMaterial(o)); }
// Marketing: Etsy Ads, Offsite Ads and other promotion. A charge typed or imported without a kind counts as marketing when its name says so.
function etsyIsAdsName(text) { return /\bads?\b|marketing|advertis|promot/i.test(String(text || '')); }
function etsyCostIsAds(c) { return c.kind ? c.kind === 'ads' : etsyIsAdsName(c.what); }
function etsyYear(year) { return etsyTotals(String(year)); }
function etsyAllTime() { return etsyTotals(''); }
function etsyTotals(y) {
  const orders = etsyOrders().filter(o => String(o.date).startsWith(y)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const costs = etsyCosts().filter(c => String(c.date).startsWith(y)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const active = etsyActiveSummaries();
  return { orders, costs, t: etsyCalc(orders, costs, active), summaries: active.filter(s => String(s.date).startsWith(y)), activeAll: active };
}
// Money for any period (a 'YYYY' or 'YYYY-MM' prefix, '' = all time): the same rule everywhere, so months add up to years.
function etsyPeriod(prefix, active) {
  const p = String(prefix || '');
  return etsyCalc(etsyOrders().filter(o => String(o.date).startsWith(p)), etsyCosts().filter(c => String(c.date).startsWith(p)), active || etsyActiveSummaries());
}
// Older imports saved a payment of the Etsy bill ("Card Payment") as a credit: it's neither profit nor cost.
function etsyIsBillPayment(c) { return /^credit: (card payment|payment)\b/i.test(String((c && c.what) || '')); }
function etsyCalc(orders, costs, active) {
  costs = costs.filter(c => !etsyIsBillPayment(c));
  // Counted: an active yearly summary, plus everything it doesn't cover (uploads inside it wait until it's replaced).
  const counted = orders.filter(o => (o.summary ? active.includes(o) : !etsyCoveredBySummary(o.date, active)));
  const countedCosts = costs.filter(c => etsyCostCounted(c, active));
  const sum = f => etsyNum(counted.reduce((s, o) => s + f(o), 0));
  const costSum = kind => etsyNum(countedCosts.filter(c => etsyCostKind(c) === kind).reduce((s, c) => s + etsyNum(c.amount), 0));
  const t = { orders: counted.length, sales: sum(o => etsyNum(o.sale) + etsyNum(o.shipping) - etsyNum(o.refund)), fees: sum(o => etsyNum(o.fees)),
    labels: etsyNum(sum(o => etsyNum(o.label)) + costSum('shipping')), material: sum(etsyMaterial), tax: sum(o => etsyNum(o.tax)),
    other: costSum('fees'), ads: etsyNum(sum(o => etsyNum(o.ads)) + costSum('ads')) };
  t.profit = etsyNum(t.sales - t.fees - t.labels - t.material - t.other - t.ads);
  return t;
}

// Reading Etsy's files: columns are found by name, so their order (and extra columns) don't matter.
function etsyCsvRows(text) {
  let s = String(text || '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim()));
}
function etsyMoney(v) {
  let s = String(v === undefined || v === null ? '' : v).trim();
  if (!s || /^-+$/.test(s)) return 0;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /^[A-Z]{0,3}\s*\$?\s*-/.test(s);
  s = s.replace(/[^0-9.]/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? etsyNum(neg ? -n : n) : 0;
}
function etsyDate(v) {
  const s = String(v || '').trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`; }
  const d = new Date(s.replace(/(\d)(st|nd|rd|th)\b/, '$1'));
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function etsyTable(rows) {
  const head = (rows[0] || []).map(h => String(h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
  const col = (...names) => { for (const n of names) { const k = head.indexOf(n); if (k >= 0) return k; } return -1; };
  return { head, col, body: rows.slice(1) };
}
// Etsy's fee on the shipping the buyer paid ("Transaction fee: Shipping") is a shipping cost, not a fee on the sale.
function etsyShipFee(title) { return /^\s*(transaction fee:?\s*shipping|shipping transaction fee)\s*$/i.test(String(title || '')); }
// Statements imported before that rule put those fees under Etsy fees: move them once (done with the next import, or the button on the card).
function etsyShipFeeMoves(orders) {
  const d = etsyData(), moves = [];
  if (d.shipFeesMoved && d.adsMoved) return [];
  (d.seen || []).forEach(print => {
    const p = String(print).split('|');
    if (p.length < 5) return;
    const title = p.slice(2, -2).join('|'), info = p[p.length - 2], amount = etsyNum(p[p.length - 1]);
    const to = !d.shipFeesMoved && /^fees?$/.test(p[1]) && etsyShipFee(title) ? 'label'
      : !d.adsMoved && (p[1] === 'marketing' || (/^fees?$/.test(p[1]) && etsyIsAdsName(title))) ? 'ads' : '';
    if (!to || !amount) return;
    const o = orders.find(x => String(x.etsyId) === (etsyOrderNumber(info) || etsyOrderNumber(title)));
    if (o && !o.edited) moves.push({ o, amount, to });
  });
  return moves;
}
function etsyMoveShipFees(orders) {
  etsyShipFeeMoves(orders).forEach(({ o, amount, to }) => { o.fees = etsyNum(Math.max(0, etsyNum(o.fees) - amount)); o[to] = etsyNum(etsyNum(o[to]) + amount); });
}
function fixEtsyShipFees() {
  const orders = etsyOrders().map(o => ({ ...o }));
  etsyMoveShipFees(orders);
  writeEtsy({ orders, shipFeesMoved: true, adsMoved: true }, 'Moved. Shipping transaction fees now count as shipping costs, and Offsite Ads fees as marketing.');
}
// A yearly summary typed by hand (`summary: true`, from Etsy's activity summary) stands in for that year's sales and charges up to its date,
// until each of those months has its monthly statement uploaded (and its Orders file, for months the statement shows sales in).
// Then it drops out and the uploads count. Uploads inside an active summary are saved but not counted yet.
function etsyMonthList(key) { const v = etsyData()[key]; return Array.isArray(v) ? v : []; }
function etsySummaryMissing(s, got) {
  got = got || { statement: etsyMonthList('statementMonths'), sales: etsyMonthList('saleMonths'), orders: etsyMonthList('ordersMonths') };
  const y = String(s.date).slice(0, 4), last = Number(String(s.date).slice(5, 7)) || 12, miss = [];
  // Months before the first statement ever uploaded are before the shop opened: Etsy has no statement for them.
  const first = got.statement.slice().sort()[0] || '9999-99';
  for (let m = 1; m <= last; m++) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    // Only within the year statements start: a year with no statements at all still needs every month.
    if (k < first.slice(0, 7) && first.slice(0, 4) === y) continue;
    if (!got.statement.includes(k)) miss.push({ month: k, need: 'statement' });
    else if (got.sales.includes(k) && !got.orders.includes(k)) miss.push({ month: k, need: 'orders' });
  }
  return miss;
}
function etsyActiveSummaries(orders) { return (orders || etsyOrders()).filter(o => o.summary && etsySummaryMissing(o).length); }
function etsyCoveredBySummary(date, summaries) {
  const d = String(date || '');
  return !!d && (summaries || etsyActiveSummaries()).some(s => String(s.date).slice(0, 4) === d.slice(0, 4) && d <= String(s.date));
}
function etsyPending(o, summaries) { return !o.summary && etsyCoveredBySummary(o.date, summaries); }
// A charge typed by hand on a summary's own date (like its yearly ad total) is part of that summary: counted with it, removed with it.
function etsyHandTyped(c) { return !!c.manual || !/\)\s*$/.test(String(c.what || '')); }
function etsySummaryPart(c, summaries) { return etsyHandTyped(c) && (summaries || etsyActiveSummaries()).some(s => String(s.date) === String(c.date)); }
function etsyCostCounted(c, summaries) { return !etsyCoveredBySummary(c.date, summaries) || etsySummaryPart(c, summaries); }
function etsyMonthName(k) { return new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); }
function etsyOrderNumber(text) { const m = String(text || '').match(/order\s*#?\s*(\d{5,})/i); return m ? m[1] : ''; }
function etsyKind(tb) {
  const has = n => tb.head.includes(n);
  if (has('type') && has('title') && (has('net') || has('amount'))) return 'statement';
  if (has('order id') && has('item name')) return 'items';
  if (has('order id') && (has('order value') || has('order total'))) return 'orders';
  return '';
}

// Works out what a file would change, without saving: the owner sees this first and taps "Add to my sales".
function etsyPlan(rows, fileName) {
  const tb = etsyTable(rows), kind = etsyKind(tb);
  const plan = { kind, fileName, add: [], update: [], keep: 0, covered: 0, costs: [], fees: [], items: [], skipped: 0, seen: [], months: [], saleMonths: [] };
  if (!kind) return plan;
  const have = new Map(etsyOrders().map(o => [String(o.etsyId), o]));
  const get = (r, ...names) => { const k = tb.col(...names); return k >= 0 ? r[k] : ''; };
  if (kind === 'orders') {
    tb.body.forEach(r => {
      const etsyId = String(get(r, 'order id')).trim();
      const date = etsyDate(get(r, 'sale date', 'date'));
      if (!/^\d+$/.test(etsyId) || !date) { plan.skipped++; return; }
      plan.months.push(date.slice(0, 7));
      if (etsyCoveredBySummary(date)) plan.covered++;
      const total = etsyMoney(get(r, 'order total')), adj = String(get(r, 'adjusted order total')).trim();
      const adjCard = String(get(r, 'adjusted card processing fees')).trim();
      const o = { etsyId, date, buyer: String(get(r, 'full name', 'buyer') || '').trim().slice(0, 80),
        sale: etsyNum(etsyMoney(get(r, 'order value')) - Math.abs(etsyMoney(get(r, 'discount amount')))),
        shipping: etsyNum(etsyMoney(get(r, 'shipping')) - Math.abs(etsyMoney(get(r, 'shipping discount')))),
        tax: etsyMoney(get(r, 'sales tax')),
        cardFee: Math.abs(adjCard && !/^-+$/.test(adjCard) ? etsyMoney(adjCard) : etsyMoney(get(r, 'card processing fees'))),
        refund: adj && !/^-+$/.test(adj) && etsyMoney(adj) < total ? etsyNum(total - etsyMoney(adj)) : 0 };
      const was = have.get(etsyId);
      if (!was) plan.add.push(o);
      else if (was.edited) plan.keep++;
      else plan.update.push(o);
    });
  } else if (kind === 'items') {
    const byOrder = new Map();
    tb.body.forEach(r => {
      const id = String(get(r, 'order id')).trim(), name = String(get(r, 'item name')).trim();
      if (!id || !name) { plan.skipped++; return; }
      const qty = parseInt(get(r, 'quantity'), 10) || 1;
      byOrder.set(id, (byOrder.get(id) || []).concat(qty > 1 ? `${name} x${qty}` : name));
    });
    byOrder.forEach((names, etsyId) => { if (have.has(etsyId)) plan.items.push({ etsyId, items: names.join('; ').slice(0, 300) }); else plan.skipped++; });
  } else {
    // Every money line counts except deposits (payouts to the bank) and reserve holds. Sales already in the Orders file are skipped
    // (counted there); a sale only in the statement becomes a sale here. Credits (positive lines) take money off that kind of cost.
    const seen = new Set(etsyData().seen || []), fresh = new Map();
    // Etsy lists an order's fees and the buyer's sales tax before its "Payment for Order" line: read the sales first,
    // so every fee and tax line finds its order.
    const isSale = r => String(get(r, 'type')).trim().toLowerCase() === 'sale';
    tb.body.filter(isSale).concat(tb.body.filter(r => !isSale(r))).forEach(r => {
      const type = String(get(r, 'type')).trim().toLowerCase(), title = String(get(r, 'title')).trim(), info = String(get(r, 'info')).trim();
      const date = etsyDate(get(r, 'date'));
      const netText = String(get(r, 'net')).trim(), feeText = String(get(r, 'fees taxes')).trim(), amtText = String(get(r, 'amount')).trim();
      const val = t => (t && !/^-+$/.test(t) ? etsyMoney(t) : 0);
      const net = val(netText) || val(amtText) || val(feeText);
      if (date) { plan.months.push(date.slice(0, 7)); if (type === 'sale') plan.saleMonths.push(date.slice(0, 7)); }
      // Not profit or cost: deposits to the bank, reserve holds, and payments of your Etsy bill (by card or bank).
      if (/deposit|reserve|payment/.test(type) || /^deposit|reserve|card payment/i.test(title) || !date || !net) { plan.skipped++; return; }
      const etsyId = etsyOrderNumber(info) || etsyOrderNumber(title), o = etsyId && (have.get(etsyId) || fresh.get(etsyId));
      if (type === 'sale' && etsyId && have.has(etsyId)) { plan.skipped++; return; }   // counted from the Orders file
      // Buyer's sales tax: Etsy pays it, so it's never profit. A sale read from the statement includes it, so it's taken back out of that sale.
      const buyerTax = /^(tax|vat|sales tax)/.test(type) && /sales tax|paid by buyer|remitted/i.test(title);
      if (buyerTax && !(o && o.fromStatement)) { plan.skipped++; return; }
      const amount = Math.abs(net), credit = net > 0 && type !== 'sale' && !buyerTax;
      const print = [date, type, title, info, amount].join('|') + (credit ? '|credit' : '');
      if (seen.has(print)) { plan.keep++; return; }
      if (etsyCoveredBySummary(date)) plan.covered++;
      plan.seen.push(print);
      if (buyerTax) { plan.fees.push({ etsyId, amount, tax: true, cat: 'tax', what: title }); return; }
      if (type === 'sale') {
        const gross = val(amtText) || net, sale = { etsyId: etsyId || '', date, buyer: '', sale: etsyNum(net), shipping: 0, tax: etsyNum(Math.max(0, gross - net)), cardFee: 0, refund: 0, fromStatement: true };
        if (etsyId) { plan.add.push(sale); fresh.set(etsyId, sale); } else plan.costs.push({ date, what: `${title}${info ? ` (${info})` : ''}`.slice(0, 120), amount: -amount, kind: 'fee' });
        return;
      }
      const isRefund = type === 'refund' || /^refund/i.test(title);
      const isLabel = !isRefund && (type === 'shipping' || /shipping label|postage/i.test(title) || etsyShipFee(title));
      const isAds = !isRefund && !isLabel && (type === 'marketing' || etsyIsAdsName(title));
      const isCard = /processing fee/i.test(title);
      if (o && isCard && o.cardFee && !credit) return;   // already counted from the Orders file
      const signed = credit ? -amount : amount;
      const cat = isRefund ? 'refund' : isLabel ? 'label' : isAds ? 'ads' : 'fees';
      if (o) plan.fees.push({ etsyId, amount: signed, label: isLabel, ads: isAds, refund: isRefund, card: isCard, cat, what: title });
      else plan.costs.push({ date, what: `${credit ? 'Credit: ' : ''}${title}${info ? ` (${info})` : ''}`.slice(0, 120), amount: signed, kind: isAds ? 'ads' : 'fee' });
    });
  }
  return plan;
}
// One file or many at once (a whole year: the Orders file, Order Items and 12 statements). Files are read, put in a
// safe order (Orders, then Order Items, then statements, oldest first), planned one after another on a copy, and
// shown as one preview; nothing is saved until "Add to my sales".
const ETSY_KIND_ORDER = { orders: 0, items: 1, statement: 2 };
function etsyReadFile(file) {
  return new Promise(resolve => {
    const r = new FileReader();
    r.onerror = () => resolve({ file, rows: null });
    r.onload = () => {
      try {
        if (/\.xlsx?$/i.test(file.name)) {
          if (typeof XLSX === 'undefined') { resolve({ file, rows: null }); return; }
          const wb = XLSX.read(new Uint8Array(r.result), { type: 'array' });
          resolve({ file, rows: XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false }) });
        } else resolve({ file, rows: etsyCsvRows(new TextDecoder().decode(r.result)) });
      } catch (e) { resolve({ file, rows: null }); }
    };
    r.readAsArrayBuffer(file);
  });
}
async function etsyFileChosen(input) {
  const files = [...(input.files || [])].slice(0, 60);
  input.value = '';
  if (!files.length) return;
  const read = await Promise.all(files.map(etsyReadFile));
  const firstDate = rows => { const tb = etsyTable(rows); const k = tb.col('sale date', 'date'); return (tb.body.map(r => etsyDate(k >= 0 ? r[k] : '')).filter(Boolean).sort()[0]) || ''; };
  const good = [], bad = [];
  read.forEach(x => { const kind = x.rows ? etsyKind(etsyTable(x.rows)) : ''; if (kind) good.push({ ...x, kind, first: firstDate(x.rows) }); else bad.push(x.file.name); });
  if (!good.length) { showAlert('etsy-err', `${bad.length > 1 ? "Those don't" : "That doesn't"} look like Etsy's files. Use the Orders or Order Items file from Download Data, or monthly statements (see the steps above).`, 'error'); return; }
  good.sort((a, b) => ETSY_KIND_ORDER[a.kind] - ETSY_KIND_ORDER[b.kind] || a.first.localeCompare(b.first) || a.file.name.localeCompare(b.file.name));
  const was = state.ownerPrivate && state.ownerPrivate.etsy;
  const plans = [];
  try {
    good.forEach(x => {
      const plan = etsyPlan(x.rows, x.file.name);
      plans.push(plan);
      state.ownerPrivate = { ...(state.ownerPrivate || {}), etsy: etsyApplyPlan(etsyData(), plan) };
    });
    state.etsyImport = { plans, bad, result: etsyData() };
  } finally {
    state.ownerPrivate = { ...(state.ownerPrivate || {}), etsy: was };
    if (was === undefined) delete state.ownerPrivate.etsy;
  }
  render();
  document.getElementById('etsy-preview')?.focus();
}
function etsyPreviewLines(p) {
  const lines = [];
  if (p.kind === 'orders') {
    lines.push(`${p.add.length} new sale${p.add.length === 1 ? '' : 's'} (${money2(p.add.reduce((s, o) => s + o.sale + o.shipping - o.refund, 0))})`);
    if (p.update.length) lines.push(`${p.update.length} already here, updated from the file`);
    if (p.keep) lines.push(`${p.keep} you edited by hand, left as they are`);
  } else if (p.kind === 'items') lines.push(`Item names for ${p.items.length} sale${p.items.length === 1 ? '' : 's'}`);
  else {
    const labels = p.fees.filter(f => f.label), fees = p.fees.filter(f => !f.label && !f.ads && !f.refund && !f.tax), refunds = p.fees.filter(f => f.refund), taxes = p.fees.filter(f => f.tax);
    if (taxes.length) lines.push(`Sales tax buyers paid, taken out of ${taxes.length} sale${taxes.length === 1 ? '' : 's'} (${money2(taxes.reduce((s, f) => s + f.amount, 0))}): Etsy pays it, so it isn't profit`);
    if (p.add.length) lines.push(`${p.add.length} sale${p.add.length === 1 ? '' : 's'} not in your Orders file yet (${money2(p.add.reduce((s, o) => s + o.sale, 0))}). Upload that month's Orders file for names and the full breakdown`);
    if (refunds.length) lines.push(`${refunds.length} refund${refunds.length === 1 ? '' : 's'} to buyers (${money2(refunds.reduce((s, f) => s + f.amount, 0))})`);
    const ads = p.fees.filter(f => f.ads).map(f => f.amount).concat(p.costs.filter(c => c.kind === 'ads').map(c => c.amount));
    lines.push(`${fees.length} fee${fees.length === 1 ? '' : 's'} on your sales (${money2(fees.reduce((s, f) => s + f.amount, 0))})`);
    lines.push(`${labels.length} shipping cost${labels.length === 1 ? '' : 's'}: labels and shipping transaction fees (${money2(labels.reduce((s, f) => s + f.amount, 0))})`);
    lines.push(`${ads.length} marketing charge${ads.length === 1 ? '' : 's'}: Etsy Ads and Offsite Ads (${money2(ads.reduce((s, a) => s + a, 0))})`);
    const other = p.costs.filter(c => c.kind !== 'ads');
    lines.push(`${other.length} other Etsy charge${other.length === 1 ? '' : 's'} and credit${other.length === 1 ? '' : 's'}, like listing fees (${money2(other.reduce((s, c) => s + c.amount, 0))})`);
    if (p.keep) lines.push(`${p.keep} already counted from an earlier import, skipped`);
  }
  if (p.covered) lines.push(`${p.covered} fall inside your yearly summary: saved and shown, but not counted until every month it covers is uploaded (then they replace it)`);
  if (p.skipped) lines.push(`${p.skipped} line${p.skipped === 1 ? '' : 's'} not used${p.kind === 'items' ? ' (import the Orders file for those months first)' : p.kind === 'statement' ? " (deposits, reserves, buyers' sales tax, and sales already in your Orders file)" : ''}`);
  return lines;
}
function renderEtsyPreview(imp) {
  const names = { orders: 'Orders file', items: 'Order Items file', statement: 'Monthly statement' };
  const one = imp.plans.length === 1;
  const sales = imp.plans.reduce((s, p) => s + (p.kind === 'orders' || p.kind === 'statement' ? p.add.length : 0), 0);
  const replaced = etsyOrders().filter(o => o.summary && !(imp.result.orders || []).some(x => x.id === o.id));
  return `<div class="etsy-preview" id="etsy-preview" tabindex="-1">
    <strong>${one ? `Etsy ${esc(names[imp.plans[0].kind])}: ${esc(imp.plans[0].fileName)}` : `${imp.plans.length} Etsy files${sales ? `, ${sales} new sale${sales === 1 ? '' : 's'}` : ''}`}</strong>
    ${one ? `<ul>${etsyPreviewLines(imp.plans[0]).map(l => `<li>${esc(l)}</li>`).join('')}</ul>`
      : imp.plans.map((p, n) => `<details class="etsy-file"${n === 0 ? ' open' : ''}><summary>${esc(names[p.kind])}: ${esc(p.fileName)}</summary>
        <ul>${etsyPreviewLines(p).map(l => `<li>${esc(l)}</li>`).join('')}</ul></details>`).join('')}
    ${replaced.length ? `<div><strong>This completes ${esc(replaced.map(o => String(o.date).slice(0, 4)).join(' and '))}: your yearly summary is replaced by these monthly uploads.</strong></div>` : ''}
    ${imp.bad.length ? `<div class="field-help">Not Etsy files, left out: ${esc(imp.bad.join(', '))}</div>` : ''}
    <div class="money-controls"><button type="button" class="btn-sm" id="etsy-apply" onclick="applyEtsyImport()">Add to my sales</button>
    <button type="button" class="btn-sm" onclick="state.etsyImport = null; render();">Cancel</button></div>
  </div>`;
}
async function writeEtsy(patch, okMsg) {
  state.ownerPrivate = { ...(state.ownerPrivate || {}), etsy: { ...etsyData(), ...patch } };
  try { await saveOwnerPrivate('etsy'); state.etsyMsg = okMsg || ''; render(); }
  catch (e) { render(); showAlert('etsy-err', "Couldn't save. Check you're logged in, and that supabase/owner-tools.sql has been run.", 'error'); }
}
// One file's plan applied to Etsy data (a copy is returned; nothing is saved here).
function etsyApplyPlan(data, p) {
  const orders = (Array.isArray(data.orders) ? data.orders : []).map(o => ({ ...o }));
  etsyMoveShipFees(orders);
  const find = id => orders.find(o => String(o.etsyId) === String(id));
  if (p.kind === 'orders') {
    p.update.forEach(u => { const o = find(u.etsyId); if (o) Object.assign(o, u, { fees: etsyNum(etsyNum(o.fees) - etsyNum(o.cardFee) - etsyNum(o.stmtCardFee) + u.cardFee), stmtCardFee: 0,
      refund: etsyNum(Math.max(u.refund, etsyNum(o.stmtRefund))), fromStatement: false }); });
    p.add.forEach(u => orders.push({ id: settingsId(), items: '', label: 0, grams: null, material: null, note: '', ...u, fees: u.cardFee }));
  } else if (p.kind === 'items') p.items.forEach(u => { const o = find(u.etsyId); if (o && !o.edited) o.items = u.items; });
  else {
    p.add.forEach(u => orders.push({ id: settingsId(), items: '', label: 0, grams: null, material: null, note: '', ...u, fees: 0 }));
    p.fees.forEach(f => {
      const o = find(f.etsyId); if (!o) return;
      if (f.tax) { if (o.fromStatement) { o.sale = etsyNum(etsyNum(o.sale) - f.amount); o.tax = etsyNum(etsyNum(o.tax) + f.amount); } return; }
      if (f.refund) { o.stmtRefund = etsyNum(etsyNum(o.stmtRefund) + f.amount); o.refund = etsyNum(Math.max(etsyNum(o.refund), o.stmtRefund)); return; }
      const k = f.label ? 'label' : f.ads ? 'ads' : 'fees';
      o[k] = etsyNum(etsyNum(o[k]) + f.amount);
      if (f.card && k === 'fees') o.stmtCardFee = etsyNum(etsyNum(o.stmtCardFee) + f.amount);
    });
  }
  let costs = (Array.isArray(data.costs) ? data.costs : []).concat(p.kind === 'statement' ? p.costs.map(c => ({ id: settingsId(), ...c })) : []);
  costs = etsyRelinkCosts(orders, costs).filter(c => !etsyIsBillPayment(c));
  const seen = (data.seen || []).concat(p.seen || []).slice(-5000);
  // Months uploaded so far; a yearly summary whose months are all uploaded is replaced by them.
  const list = key => (Array.isArray(data[key]) ? data[key] : []);
  const add = (key, more) => [...new Set(list(key).concat(more || []))].sort();
  const months = { statementMonths: add('statementMonths', p.kind === 'statement' ? p.months : []), saleMonths: add('saleMonths', p.saleMonths),
    ordersMonths: add('ordersMonths', p.kind === 'orders' ? p.months : []) };
  const got = { statement: months.statementMonths, sales: months.saleMonths, orders: months.ordersMonths };
  const replaced = orders.filter(o => o.summary && !etsySummaryMissing(o, got).length);
  const kept = orders.filter(o => !replaced.includes(o));
  costs = costs.filter(c => !(etsyHandTyped(c) && replaced.some(r => String(r.date) === String(c.date))));
  return { ...data, orders: kept, costs, seen, shipFeesMoved: true, adsMoved: true, ...months };
}
// Charges saved before their sale was known ("... (Order #123)") move onto that sale once it's here.
function etsyRelinkCosts(orders, costs) {
  return costs.filter(c => {
    const id = etsyOrderNumber(c.what), o = id && orders.find(x => String(x.etsyId) === id);
    if (!o) return true;
    const k = { ads: 'ads', shipping: 'label', fees: 'fees' }[etsyCostKind(c)];
    o[k] = etsyNum(etsyNum(o[k]) + etsyNum(c.amount));
    return false;
  });
}
function applyEtsyImport() {
  const imp = state.etsyImport;
  if (!imp) return;
  const result = imp.result, before = new Set(etsyOrders().map(o => o.id));
  const replaced = etsyOrders().filter(o => o.summary && !(result.orders || []).some(x => x.id === o.id));
  const added = (result.orders || []).filter(o => !before.has(o.id)).map(o => Number(String(o.date).slice(0, 4))).filter(Boolean);
  const years = (result.orders || []).map(o => Number(String(o.date).slice(0, 4))).filter(Boolean);
  if (added.length) state.moneyYear = Math.max(...added);
  else if (!state.moneyYear && years.length) state.moneyYear = Math.max(...years);
  state.etsyImport = null;
  writeEtsy(result, `Imported ${imp.plans.length} file${imp.plans.length === 1 ? '' : 's'}. Everything stays editable below.`
    + (replaced.length ? ` Your ${replaced.map(o => String(o.date).slice(0, 4)).join(' and ')} yearly summary was replaced by your monthly uploads.` : ''));
}

// Typing a sale in, or fixing one: the same form. Saving marks it edited, so a later import won't overwrite it.
const ETSY_FIELDS = [['date', 'Date', 'date'], ['etsyId', 'Etsy order number (optional)', 'text'], ['buyer', 'Buyer', 'text'], ['items', 'What they bought', 'text'],
  ['sale', 'Item sales after discounts ($)', 'money'], ['shipping', 'Shipping they paid ($)', 'money'], ['tax', 'Sales tax (Etsy pays it; not counted)', 'money'],
  ['fees', 'Etsy fees on the sale ($)', 'money'], ['label', 'Shipping costs: labels and shipping transaction fees ($)', 'money'], ['ads', 'Marketing: Offsite Ads fee for this sale, or all ads in a yearly summary ($)', 'money'], ['grams', 'Filament used (grams, optional)', 'number'],
  ['material', 'Or material cost ($, optional)', 'money'], ['refund', 'Refunded ($)', 'money'], ['note', 'Note', 'text']];
function renderEtsyForm() {
  const id = state.etsyEdit;
  if (id === undefined || id === null) return `<button type="button" class="btn-sm" id="etsy-add" onclick="state.etsyEdit = ''; render(); document.getElementById('etsy-f-date')?.focus();">+ Add an Etsy sale by hand</button>`;
  const o = etsyOrders().find(x => x.id === id) || { date: new Date().toISOString().slice(0, 10) };
  const val = (k, type) => { const v = o[k]; return v === null || v === undefined ? '' : type === 'money' && v === 0 && k !== 'sale' ? '' : v; };
  return `<fieldset class="etsy-form" id="etsy-form"><legend>${id ? 'Edit this Etsy sale' : 'Add an Etsy sale'}</legend>
    <div class="expense-form">${ETSY_FIELDS.map(([k, label, type]) => `<div class="field"><label for="etsy-f-${k}">${esc(label)}</label>
      <input id="etsy-f-${k}" type="${type === 'date' ? 'date' : type === 'text' ? 'text' : 'number'}" ${type === 'money' ? 'min="0" step="0.01"' : type === 'number' ? 'min="0" step="1"' : 'maxlength="300"'} value="${esc(String(val(k, type)))}" /></div>`).join('')}</div>
    <label class="special-order-check"><input type="checkbox" id="etsy-f-summary" ${o.summary ? 'checked' : ''} /> This is a yearly summary of all sales up to this date (uploads skip anything on or before it, that year)</label>
    <div class="money-controls"><button type="button" class="btn-sm" id="etsy-save" onclick="saveEtsyForm()">Save</button>
      <button type="button" class="btn-sm" onclick="state.etsyEdit = null; render();">Cancel</button>
      ${id ? `<button type="button" class="btn-sm danger" onclick="removeEtsyOrder('${esc(id)}')">Remove this sale</button>` : ''}</div>
  </fieldset>`;
}
function saveEtsyForm() {
  const v = k => String((document.getElementById(`etsy-f-${k}`) || {}).value || '').trim();
  const date = v('date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { showAlert('etsy-err', 'Pick the date of the sale.', 'error'); return; }
  const num = k => { const n = parseFloat(v(k)); return Number.isFinite(n) && n >= 0 ? etsyNum(n) : 0; };
  const id = state.etsyEdit || settingsId();
  const o = { id, date, etsyId: v('etsyId').replace(/\D/g, '').slice(0, 20), buyer: v('buyer').slice(0, 80), items: v('items').slice(0, 300), note: v('note').slice(0, 300),
    sale: num('sale'), shipping: num('shipping'), tax: num('tax'), fees: num('fees'), label: num('label'), ads: num('ads'), refund: num('refund'),
    grams: v('grams') ? num('grams') : null, material: v('material') ? num('material') : null, edited: true,
    summary: !!(document.getElementById('etsy-f-summary') || {}).checked };
  const was = etsyOrders().find(x => x.id === id);
  o.cardFee = was ? was.cardFee || 0 : 0;
  state.etsyEdit = null;
  state.moneyYear = Number(date.slice(0, 4));
  writeEtsy({ orders: was ? etsyOrders().map(x => (x.id === id ? o : x)) : etsyOrders().concat(o) }, 'Saved.');
}
function removeEtsyOrder(id) {
  if (!confirm('Remove this Etsy sale?')) return;
  state.etsyEdit = null;
  writeEtsy({ orders: etsyOrders().filter(o => o.id !== id) }, 'Removed.');
}
function addEtsyCost() {
  const v = k => String((document.getElementById(`etsy-c-${k}`) || {}).value || '').trim();
  const amount = parseFloat(v('amount'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v('date')) || !v('what') || !Number.isFinite(amount) || amount < 0) { showAlert('etsy-err', 'Fill in the date, what it was, and the amount.', 'error'); return; }
  state.moneyYear = Number(v('date').slice(0, 4));
  writeEtsy({ costs: etsyCosts().concat({ id: settingsId(), date: v('date'), what: v('what').slice(0, 120), amount: etsyNum(amount), kind: ['ads', 'label'].includes(v('kind')) ? v('kind') : 'fee', manual: true }) }, 'Added.');
}
function removeEtsyCost(id) {
  if (!confirm('Remove this Etsy charge?')) return;
  writeEtsy({ costs: etsyCosts().filter(c => c.id !== id) }, 'Removed.');
}
// ── Etsy card: tabs (Orders, Marketing, Fees, Shipping), grouped by week, month or year, searchable and sortable.
// Orders: each sale folds open to its costs and profit (or a spreadsheet). The other tabs list every charge of that kind,
// tied to its order number when Etsy gives one, with a total per period.
const ETSY_COLUMNS = [['date', 'Date', o => o.date], ['order', 'Order #', o => String(o.etsyId || '')], ['what', 'Sale', o => etsySaleName(o).toLowerCase()], ['sale', 'Item sales', o => etsyNum(o.sale)],
  ['shipping', 'Shipping paid', o => etsyNum(o.shipping)], ['refund', 'Refund', o => etsyNum(o.refund)], ['fees', 'Etsy fees', o => etsyNum(o.fees)],
  ['label', 'Shipping costs', o => etsyNum(o.label)], ['ads', 'Marketing', o => etsyNum(o.ads)], ['material', 'Material', etsyMaterial], ['costs', 'All costs', etsyCostTotal], ['profit', 'Profit', etsyProfit]];
const ETSY_SORTS = [['date', 'desc', 'Newest first'], ['date', 'asc', 'Oldest first'], ['profit', 'desc', 'Most profit'], ['profit', 'asc', 'Least profit'],
  ['costs', 'desc', 'Highest costs'], ['sale', 'desc', 'Biggest sales'], ['order', 'asc', 'Order number']];
const ETSY_TABS = [['overview', 'Profit & loss'], ['orders', 'Orders'], ['ads', 'Marketing'], ['fees', 'Fees'], ['shipping', 'Shipping']];
const ETSY_GROUPS = [['yearmonth', 'Year, then month'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['all', 'All time']];
function etsyCostTotal(o) { return etsyNum(etsyNum(o.fees) + etsyNum(o.label) + etsyNum(o.ads) + etsyMaterial(o)); }
function etsySaleName(o) { return [o.buyer, o.items].filter(Boolean).join(': ') || (o.summary ? 'Yearly summary' : 'Etsy sale'); }
function etsyPref(key, def) {
  if (state[key] === undefined) { try { state[key] = localStorage.getItem('soloprint_' + key) || def; } catch (e) { state[key] = def; } }
  return state[key];
}
function setEtsyPref(key, v, focusId) { state[key] = v; state.etsyMax = 0; try { localStorage.setItem('soloprint_' + key, v); } catch (e) {} render(); if (focusId) document.getElementById(focusId)?.focus(); }
function etsyView() { return etsyPref('etsyView', 'orders'); }
function setEtsyView(v) { setEtsyPref('etsyView', v, 'etsy-view-' + v); }
function etsySort() { return state.etsySort || { key: 'date', dir: 'desc' }; }
function sortEtsyBy(key) {
  const s = etsySort();
  state.etsySort = { key, dir: s.key === key ? (s.dir === 'desc' ? 'asc' : 'desc') : (key === 'what' || key === 'order' ? 'asc' : 'desc') };
  render(); document.getElementById('etsy-sort-' + key)?.focus();
}
function etsySorted(orders) {
  const { key, dir } = etsySort(), col = ETSY_COLUMNS.find(c => c[0] === key) || ETSY_COLUMNS[0], f = col[2];
  return orders.slice().sort((a, b) => { const x = f(a), y = f(b); const c = typeof x === 'string' ? String(x).localeCompare(String(y), undefined, { numeric: true }) : x - y; return (dir === 'asc' ? c : -c) || String(b.date).localeCompare(String(a.date)); });
}
function etsyEditButton(o) {
  return `<button type="button" class="btn-sm" onclick="state.etsyEdit = '${esc(o.id)}'; render(); document.getElementById('etsy-form')?.scrollIntoView({ block: 'center' }); document.getElementById('etsy-f-date')?.focus();" aria-label="Edit Etsy sale ${esc(o.date)} ${esc(o.buyer || '')}">Edit</button>`;
}
// Which period a date falls in, and its name: weeks start on Monday.
function etsyGroupKey(date, by) {
  const d = String(date || '');
  if (by === 'all') return 'all';
  if (by === 'year') return d.slice(0, 4);
  if (by === 'month') return d.slice(0, 7);
  const day = new Date(d + 'T12:00:00'), back = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - back);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}
function etsyGroupLabel(key, by) {
  if (by === 'all') return 'All time';
  if (by === 'year') return key;
  if (by === 'month') return new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return 'Week of ' + new Date(key + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
// Groups rows (each with a date) by period, newest period first; the newest one starts open (or the one asked for,
// state.etsyOpenGroup). "Year, then month": each year folds open to its months.
function etsyGrouped(rows, by, body, head, months, empty) {
  const groups = new Map(), want = String(state.etsyOpenGroup || '');
  const level = by === 'yearmonth' ? 'year' : by;
  // Months with nothing in this list (no sales) still get a heading when `months` is given (Orders, grouped by month).
  if (months && (level === 'month' || level === 'year')) months.forEach(m => { const k = level === 'year' ? m.slice(0, 4) : m; if (!groups.has(k)) groups.set(k, []); });
  rows.forEach(r => { const k = etsyGroupKey(r.date, level); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  const keys = [...groups.keys()].sort().reverse();
  const first = Math.max(0, keys.findIndex(k => groups.get(k).length));   // the newest period that has something in it opens
  return keys.map((k, n) => {
    const open = want ? want.startsWith(k) || k.startsWith(want) : n === first || by === 'all';
    const list = groups.get(k);
    const inner = by === 'yearmonth' ? etsyGrouped(list, 'month', body, head, months && months.filter(m => m.startsWith(k)), empty) : list.length || !empty ? body(list) : empty(k);
    return `<details class="etsy-group${by === 'yearmonth' ? ' etsy-year' : ''}" id="etsy-g-${esc(k)}"${open ? ' open' : ''}><summary><span class="etsy-group-name">${esc(etsyGroupLabel(k, level))}</span><span class="etsy-group-sum">${head(groups.get(k), k, level)}</span></summary>
    ${inner}</details>`;
  }).join('');
}
// Every month from the first Etsy activity to this month (or the latest date), so months without sales still show.
function etsyAllMonths() {
  const dates = etsyOrders().map(o => o.date).concat(etsyCosts().map(c => c.date)).filter(d => /^\d{4}-\d{2}/.test(String(d))).map(d => String(d).slice(0, 7)).sort();
  if (!dates.length) return [];
  const now = etsyMonthKey(new Date()), last = dates[dates.length - 1] > now ? dates[dates.length - 1] : now, out = [];
  for (let y = Number(dates[0].slice(0, 4)), m = Number(dates[0].slice(5, 7)); `${y}-${String(m).padStart(2, '0')}` <= last; m === 12 ? (y++, m = 1) : m++) out.push(`${y}-${String(m).padStart(2, '0')}`);
  return out;
}
// Charges of one kind: per order (from the order's totals) plus charges not tied to one order.
function etsyCostKind(c) {
  if (c.kind === 'ads' || (!c.kind && etsyIsAdsName(c.what))) return 'ads';
  if (c.kind === 'label' || /shipping label|postage|label/i.test(String(c.what || '')) || etsyShipFee(String(c.what || '').replace(/\s*\(.*$/, ''))) return 'shipping';
  return 'fees';
}
function etsyTabRows(tab, orders, costs) {
  const field = { ads: 'ads', fees: 'fees', shipping: 'label' }[tab];
  const what = { ads: 'Offsite Ads fee', fees: 'Transaction and processing fees', shipping: 'Shipping label and shipping transaction fee' }[tab];
  const fromOrders = orders.filter(o => etsyNum(o[field])).map(o => ({ date: o.date, what: o.summary ? `${what} (yearly summary)` : what, order: o.etsyId || '', buyer: o.buyer || '', amount: etsyNum(o[field]), o }));
  const loose = costs.filter(c => !etsyIsBillPayment(c) && etsyCostKind(c) === tab).map(c => ({ date: c.date, what: c.what, order: etsyOrderNumber(c.what), amount: etsyNum(c.amount), c }));
  return fromOrders.concat(loose).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
function etsyMatches(q, ...parts) { return !q || parts.join(' ').toLowerCase().includes(q); }
function renderEtsyTabs(year, orders, costs) {
  const tab = etsyPref('etsyTab', 'overview'), by = etsyPref('etsyGroup', 'yearmonth'), q = String(state.etsyQuery || '').trim().toLowerCase();
  const act = etsyActiveSummaries(), pending = r => etsyPending(r, act);
  const tag = o => pending(o) ? '<div class="etsy-pending">Not counted yet: inside your yearly summary</div>' : o.summary ? '<div class="gallery-meta">Yearly summary (counted until your monthly uploads replace it)</div>' : '';
  const tabs = `<div class="etsy-tabs" role="tablist" aria-label="Etsy money by type">${ETSY_TABS.map(([k, label]) => `<button type="button" role="tab" id="etsy-tab-${k}" aria-selected="${tab === k}" aria-controls="etsy-panel" class="etsy-tab sec-${k}${tab === k ? ' on' : ''}" onclick="setEtsyPref('etsyTab', '${k}', 'etsy-tab-${k}')">${label}</button>`).join('')}</div>`;
  const s = etsySort(), sortNow = ETSY_SORTS.findIndex(x => x[0] === s.key && x[1] === s.dir), view = etsyView();
  const controls = tab === 'overview' ? '' : `<div class="money-controls etsy-view-controls">
      <div class="field" style="margin-bottom:0;flex:2;"><label for="etsy-q">Search order number, buyer or item</label>
        <input type="search" id="etsy-q" value="${esc(state.etsyQuery || '')}" oninput="state.etsyQuery = this.value; state.etsyMax = 0; clearTimeout(window.etsyQT); window.etsyQT = setTimeout(() => { render(); const el = document.getElementById('etsy-q'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 250)" /></div>
      <div class="field" style="margin-bottom:0;"><label for="etsy-group">Group by</label>
        <select id="etsy-group" onchange="setEtsyPref('etsyGroup', this.value, 'etsy-group')">${ETSY_GROUPS.map(([k, l]) => `<option value="${k}" ${k === by ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${tab === 'orders' ? `<div class="field" style="margin-bottom:0;"><label for="etsy-sort">Sort by</label>
        <select id="etsy-sort" onchange="const v = ETSY_SORTS[this.value]; state.etsySort = { key: v[0], dir: v[1] }; render(); document.getElementById('etsy-sort')?.focus();">
          ${sortNow < 0 ? `<option value="" selected>${esc((ETSY_COLUMNS.find(c => c[0] === s.key) || ETSY_COLUMNS[0])[1])}, ${s.dir === 'asc' ? 'low to high' : 'high to low'}</option>` : ''}
          ${ETSY_SORTS.map((x, n) => `<option value="${n}" ${n === sortNow ? 'selected' : ''}>${esc(x[2])}</option>`).join('')}</select></div>
      <div class="seg" role="group" aria-label="How to show orders">
        <button type="button" class="btn-sm" id="etsy-view-orders" aria-pressed="${view !== 'sheet'}" onclick="setEtsyView('orders')">List</button>
        <button type="button" class="btn-sm" id="etsy-view-sheet" aria-pressed="${view === 'sheet'}" onclick="setEtsyView('sheet')">Spreadsheet</button>
      </div>` : ''}
    </div>`;
  let body = '';
  if (tab === 'overview') body = renderEtsyOverview(act);
  else if (tab === 'orders') {
    const list = etsySorted(orders.filter(o => etsyMatches(q, o.etsyId, o.buyer, o.items, o.note, o.date)));
    const months = q ? null : etsyAllMonths();   // with no search, months without sales still show
    if (!list.length && !(months && months.length)) body = `<p class="field-help">${q ? 'No sales match that search.' : `No Etsy sales yet. Upload Etsy's files, or add one by hand.`}</p>`;
    else if (view === 'sheet') {
      // Sorted by date with no search: a total row for every month (months without sales too), then that month's sales.
      const byMonth = months && s.key === 'date';
      const max = byMonth ? list.length : state.etsyMax || 50, shown = list.slice(0, max);
      const monthRow = m => { const t = etsyPeriod(m, act); return `<tr class="etsy-sheet-month"><th scope="rowgroup" colspan="3">${esc(etsyGroupLabel(m, 'month'))} · ${t.orders} sale${t.orders === 1 ? '' : 's'}</th>
          <td colspan="3">${money2(t.sales)} sales</td><td>${money2(t.fees + t.other)}</td><td>${money2(t.labels)}</td><td>${money2(t.ads)}</td><td>${money2(t.material)}</td>
          <td>${money2(t.fees + t.other + t.labels + t.ads + t.material)}</td><td><strong>${money2(t.profit)}</strong></td><td></td></tr>`; };
      const orderRow = o => `<tr><td>${esc(o.date)}</td><td>${esc(o.etsyId || '')}</td><td class="etsy-what">${esc(etsySaleName(o))}${tag(o)}${o.note ? `<div class="gallery-meta">${esc(o.note)}</div>` : ''}</td>
          <td>${money2(o.sale)}</td><td>${money2(o.shipping)}</td><td>${o.refund ? money2(o.refund) : ''}</td><td>${money2(o.fees)}</td><td>${money2(o.label)}</td><td>${o.ads ? money2(o.ads) : ''}</td><td>${money2(etsyMaterial(o))}</td><td>${money2(etsyCostTotal(o))}</td><td><strong>${money2(etsyProfit(o))}</strong></td>
          <td>${etsyEditButton(o)}</td></tr>`;
      const rowsHtml = byMonth ? (s.dir === 'asc' ? months : months.slice().reverse()).map(m => monthRow(m) + shown.filter(o => String(o.date).startsWith(m)).map(orderRow).join('')).join('')
        : shown.map(orderRow).join('');
      const sum = f => etsyNum(list.filter(o => !pending(o)).reduce((n, o) => n + f(o), 0));
      const th = ([key, label]) => `<th scope="col" aria-sort="${s.key === key ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="sort-head" id="etsy-sort-${key}" onclick="sortEtsyBy('${key}')">${esc(label)}${s.key === key ? (s.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
      body = `<div class="table-scroll"><table class="money-table etsy-table etsy-sheet">
        <thead><tr>${ETSY_COLUMNS.map(th).join('')}<th scope="col"><span class="sr-only">Edit</span></th></tr></thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot><tr><th scope="row">Total</th><td></td><td>${list.length} sale${list.length === 1 ? '' : 's'}</td>${['sale', 'shipping', 'refund', 'fees', 'label', 'ads', 'material', 'costs', 'profit'].map(k => `<td>${money2(sum(ETSY_COLUMNS.find(c => c[0] === k)[2]))}</td>`).join('')}<td></td></tr></tfoot>
      </table></div>${list.length > max ? `<button type="button" class="btn-sm" onclick="state.etsyMax = ${max + 50}; render();">Show more (${list.length - max} more)</button>` : ''}`;
    } else {
      const line = (label, amount, minus) => `<dt>${esc(label)}</dt><dd>${minus ? '−' : ''}${money2(amount)}</dd>`;
      const one = o => `<li><details class="etsy-order" id="etsy-o-${esc(o.id)}"><summary>
          <span class="etsy-o-num">${o.etsyId ? '#' + esc(o.etsyId) : o.summary ? 'Summary' : 'By hand'}</span>
          <span class="etsy-o-name">${esc(etsySaleName(o))}<span class="gallery-meta"> · ${esc(o.date)}</span></span>
          <span class="etsy-o-profit">${money2(etsyProfit(o))}</span></summary>
        ${tag(o)}${o.note ? `<div class="gallery-meta">${esc(o.note)}</div>` : ''}
        <dl class="etsy-lines">
          ${line('Item sales', o.sale)}${line('Shipping they paid', o.shipping)}${o.refund ? line('Refunded', o.refund, true) : ''}
          ${line('Etsy fees', o.fees, true)}${line('Shipping costs', o.label, true)}${o.ads ? line('Marketing (Offsite Ads)', o.ads, true) : ''}${line('Material', etsyMaterial(o), true)}
          <dt class="etsy-total">Profit</dt><dd class="etsy-total">${money2(etsyProfit(o))}</dd>
        </dl>${o.tax ? `<div class="field-help">Sales tax Etsy collected and paid for you: ${money2(o.tax)} (not counted)</div>` : ''}
        <div class="money-controls">${etsyEditButton(o)}</div></details></li>`;
      const emptyMonth = m => { const t = etsyPeriod(m, act); return `<p class="field-help etsy-empty-month">No sales this month.${t.fees + t.other + t.labels + t.ads ? ` Costs: fees ${money2(t.fees + t.other)}, shipping ${money2(t.labels)}, marketing ${money2(t.ads)}.` : ' Nothing was charged.'}</p>`; };
      body = etsyGrouped(list, by, rows => `<ul class="etsy-orders etsy-table">${rows.map(one).join('')}</ul>`,
        (rows, key, level) => { if (!q && (level === 'year' || level === 'month')) { const t = etsyPeriod(key, act); return `${t.orders} sale${t.orders === 1 ? '' : 's'} · sales ${money2(t.sales)} · profit ${money2(t.profit)}`; }
          const c = rows.filter(o => !pending(o)); return `${rows.length} sale${rows.length === 1 ? '' : 's'} · profit ${money2(c.reduce((n, o) => n + etsyProfit(o), 0))}`; }, months, emptyMonth);
    }
  } else {
    const rows = etsyTabRows(tab, orders, costs).filter(r => etsyMatches(q, r.order, r.buyer, r.what, r.date));
    const name = { ads: 'marketing', fees: 'fees', shipping: 'shipping costs' }[tab];
    const counted = r => (r.o ? !pending(r.o) : etsyCostCounted(r.c, act));
    body = rows.length ? etsyGrouped(rows, by, list => `<div class="table-scroll"><table class="money-table etsy-cost-table">
        <thead><tr><th scope="col">Date</th><th scope="col">What</th><th scope="col">Order #</th><th scope="col">Amount</th><th scope="col"><span class="sr-only">Change</span></th></tr></thead>
        <tbody>${list.map(r => `<tr><td>${esc(r.date)}</td><td>${esc(r.what)}${r.buyer ? `<div class="gallery-meta">${esc(r.buyer)}</div>` : ''}${counted(r) ? '' : '<div class="etsy-pending">Not counted yet: inside your yearly summary</div>'}</td>
          <td>${r.order ? (r.o ? `<button type="button" class="btn-link" onclick="etsyOpenOrder('${esc(r.o.id)}')">#${esc(r.order)}</button>` : `#${esc(r.order)}`) : ''}</td>
          <td>${r.amount < 0 ? `${money2(-r.amount)} credit` : money2(r.amount)}</td>
          <td>${r.c ? `<button type="button" class="btn-sm danger" onclick="removeEtsyCost('${esc(r.c.id)}')" aria-label="Remove ${esc(r.what)}">✕</button>` : etsyEditButton(r.o)}</td></tr>`).join('')}</tbody></table></div>`,
      list => `${list.length} charge${list.length === 1 ? '' : 's'} · ${money2(list.filter(counted).reduce((n, r) => n + r.amount, 0))}`)
      : `<p class="field-help">${q ? 'Nothing matches that search.' : `No ${name} yet.`}</p>`;
    const today = new Date().toISOString().slice(0, 10), kind = { ads: 'ads', fees: 'fee', shipping: 'label' }[tab];
    body += `<details class="etsy-add-charge"><summary>Add a ${tab === 'ads' ? 'marketing charge' : tab === 'fees' ? 'fee or credit' : 'shipping cost'} by hand</summary>
      <div class="expense-form">
        <input type="hidden" id="etsy-c-kind" value="${kind}" />
        <div class="field"><label for="etsy-c-date">Date</label><input type="date" id="etsy-c-date" value="${today}" /></div>
        <div class="field" style="flex:2;"><label for="etsy-c-what">What</label><input type="text" id="etsy-c-what" maxlength="120" placeholder="${tab === 'ads' ? 'e.g. Etsy Ads' : tab === 'fees' ? 'e.g. Listing fees' : 'e.g. USPS label (Order #123)'}" /></div>
        <div class="field"><label for="etsy-c-amount">Amount ($)</label><input type="number" id="etsy-c-amount" min="0" step="0.01" /></div>
        <button type="button" class="btn-sm" onclick="addEtsyCost()">Add</button>
      </div></details>`;
  }
  return `${tabs}<div id="etsy-panel" class="etsy-panel sec-${tab}" role="tabpanel" aria-labelledby="etsy-tab-${tab}">${controls}${body}</div>`;
}
// Profit & loss: tiles for this month, last month, this year, last year and all time (with the change on the period before),
// then every year as a row that folds open to its months, with sales, each kind of cost, profit and margin.
function etsyMonthKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function etsyOpenMonth(key) { state.etsyOpenGroup = key; state.etsyQuery = ''; setEtsyPref('etsyTab', 'orders'); document.getElementById('etsy-g-' + key)?.scrollIntoView({ block: 'start' }); }
function renderEtsyOverview(act) {
  const now = new Date(), y = now.getFullYear();
  const thisM = etsyMonthKey(now), lastM = etsyMonthKey(new Date(y, now.getMonth() - 1, 1));
  const pct = (a, b) => (b ? Math.round((a - b) / Math.abs(b) * 100) : null);
  const change = (cur, prev, what) => { const d = etsyNum(cur.profit - prev.profit), p = pct(cur.profit, prev.profit);
    return `<div class="etsy-kpi-change ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${money2(Math.abs(d))}${p !== null ? ` (${Math.abs(p)}%)` : ''} vs ${what}</div>`; };
  const tile = (label, t, extra, cls) => `<div class="etsy-kpi ${cls || ''}"><div class="etsy-kpi-label">${esc(label)}</div><div class="etsy-kpi-val ${t.profit < 0 ? 'neg' : ''}">${money2(t.profit)}</div>
    <div class="etsy-kpi-sub">${t.orders} sale${t.orders === 1 ? '' : 's'} · sales ${money2(t.sales)}</div>${extra || ''}</div>`;
  const tm = etsyPeriod(thisM, act), lm = etsyPeriod(lastM, act), ty = etsyPeriod(String(y), act), ly = etsyPeriod(String(y - 1), act), all = etsyPeriod('', act);
  const monthName = k => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month: 'long' });
  const tiles = `<div class="etsy-kpis">
    ${tile(`This month (${monthName(thisM)})`, tm, change(tm, lm, 'last month'))}${tile(`Last month (${monthName(lastM)})`, lm)}
    ${tile(`This year (${y})`, ty, change(ty, ly, String(y - 1)))}${tile(`Last year (${y - 1})`, ly)}${tile('All time', all, '', 'all')}</div>`;
  const dates = etsyOrders().map(o => o.date).concat(etsyCosts().map(c => c.date)).filter(Boolean);
  const years = [...new Set(etsyAllMonths().map(m => m.slice(0, 4)))].sort().reverse();
  if (!years.length) return tiles + '<p class="field-help">No Etsy sales yet. Upload Etsy\'s files, or add a sale by hand.</p>';
  const cells = t => `<td>${t.orders}</td><td>${money2(t.sales)}</td><td>${money2(t.fees + t.other)}</td><td>${money2(t.labels)}</td><td>${money2(t.ads)}</td><td>${money2(t.material)}</td>
    <td class="etsy-pl-profit ${t.profit < 0 ? 'neg' : ''}"><strong>${money2(t.profit)}</strong></td><td>${t.sales ? Math.round(t.profit / t.sales * 100) + '%' : '–'}</td>`;
  const head = `<thead><tr><th scope="col">Month</th><th scope="col">Sales #</th><th scope="col" class="sec-orders">Sales</th><th scope="col" class="sec-fees">Fees</th><th scope="col" class="sec-shipping">Shipping</th><th scope="col" class="sec-ads">Marketing</th><th scope="col" class="sec-material">Material</th><th scope="col" class="sec-profit">Profit</th><th scope="col">Margin</th></tr></thead>`;
  const table = years.map((yr, n) => {
    const t = etsyPeriod(yr, act);
    const months = etsyAllMonths().filter(m => m.startsWith(yr)).reverse();
    return `<details class="etsy-group etsy-year etsy-pl-year" id="etsy-pl-${yr}"${n === 0 ? ' open' : ''}><summary><span class="etsy-group-name">${yr}</span>
        <span class="etsy-group-sum">${t.orders} sale${t.orders === 1 ? '' : 's'} · sales ${money2(t.sales)} · profit ${money2(t.profit)}</span></summary>
      <div class="table-scroll"><table class="money-table etsy-pl">${head}
        <tbody>${months.map(m => `<tr><th scope="row"><button type="button" class="btn-link" onclick="etsyOpenMonth('${m}')" aria-label="${esc(etsyGroupLabel(m, 'month'))}: open its orders">${esc(monthName(m))}</button></th>${cells(etsyPeriod(m, act))}</tr>`).join('')}</tbody>
        <tfoot><tr><th scope="row">${yr} total</th>${cells(t)}</tr></tfoot></table></div></details>`;
  }).join('');
  return `${tiles}<h4 class="cm-heading">Profit and loss by year and month</h4>
    <p class="field-help">Tap a year to open its months, and a month to see its orders. Sales are after refunds, without the sales tax Etsy pays for you. Your shipping transaction fees are under Shipping.</p>
    ${table}`;
}
// From a charge to its order: switch to Orders, find it and open it.
function etsyOpenOrder(id) {
  const o = etsyOrders().find(x => x.id === id);
  state.etsyTab = 'orders'; state.etsyView = 'orders'; state.etsyQuery = o && o.etsyId ? String(o.etsyId) : ''; state.etsyOpenGroup = o ? String(o.date).slice(0, 7) : '';
  render();
  const el = document.getElementById('etsy-o-' + id);
  if (el) { el.open = true; el.scrollIntoView({ block: 'center' }); el.querySelector('summary')?.focus(); }
}
// Charges that name an Etsy order whose sale isn't uploaded: they make profit look too low until it is.
function etsyOrphanCharges(costs) {
  const known = new Set(etsyOrders().map(o => String(o.etsyId)));
  return costs.filter(c => { const id = etsyOrderNumber(c.what); return id && !known.has(id) && etsyNum(c.amount) > 0; });
}
function renderEtsyCard(year, site) {
  const { orders, costs, t, summaries } = etsyAllTime(), ty = etsyYear(year).t;
  const editing = state.etsyEdit !== undefined && state.etsyEdit !== null;
  const orphans = etsyOrphanCharges(costs), orphanMonths = [...new Set(orphans.map(c => String(c.date).slice(0, 7)))].sort();
  const line = (label, amount, minus, tabKey) => `<dt class="${tabKey ? 'sec-' + tabKey : 'sec-material'}">${tabKey ? `<button type="button" class="btn-link" onclick="setEtsyPref('etsyTab', '${tabKey}', 'etsy-tab-${tabKey}')">${esc(label)}</button>` : esc(label)}</dt><dd>${minus ? '−' : ''}${money2(amount)}</dd>`;
  return `<div class="card" id="etsy-card">
    <h3 class="card-title">Etsy sales</h3>
    <details class="etsy-how"><summary>How to get your files from Etsy</summary>
      <ol class="field-help">
        <li><strong>Sales:</strong> on Etsy, open Shop Manager, then Settings, then Options, then the Download Data tab. Under Orders pick <em>Orders</em>, the month and year, and tap Download CSV. Do the same with <em>Order Items</em> if you want item names.</li>
        <li><strong>Fees and shipping labels:</strong> Shop Manager, then Finances, then Monthly statements. Pick the month and tap Download CSV.</li>
        <li>Upload them here. You can pick many files at once, like a whole year: the Orders file, the Order Items file and all 12 statements together. The site puts them in the right order by itself. You'll see what will be added before anything is saved, and uploading the same file twice doesn't count anything twice.</li>
      </ol>
      <div class="field-help">Etsy sometimes moves these menus; if they're not there, search Etsy's help for "download data" or "monthly statement".</div>
    </details>
    <div class="money-controls">
      <button type="button" class="btn-sm" id="etsy-upload" onclick="document.getElementById('etsy-file').click()">Upload Etsy files (.csv, one or many)</button>
      <input type="file" id="etsy-file" accept=".csv,.xlsx,.xls,text/csv" multiple hidden onchange="etsyFileChosen(this)" />
      ${editing ? '' : renderEtsyForm()}
    </div>
    <div class="alert error" id="etsy-err"></div>
    ${state.etsyMsg ? `<div class="alert success" style="display:block;" role="status">${esc(state.etsyMsg)}</div>` : ''}
    ${state.etsyImport ? renderEtsyPreview(state.etsyImport) : ''}
    ${editing ? renderEtsyForm() : ''}
    <div class="etsy-profit-box">
      <div class="etsy-profit-head"><span>Etsy profit, all years</span><strong id="etsy-profit" class="${t.profit < 0 ? 'neg' : ''}">${money2(t.profit)}</strong></div>
      <details class="etsy-how-total"><summary>How this is worked out</summary>
        <dl class="etsy-lines">
          ${line(`Sales with shipping paid (${t.orders} sale${t.orders === 1 ? '' : 's'}, after refunds)`, t.sales, false, 'orders')}
          ${line('Etsy fees and other charges', t.fees + t.other, true, 'fees')}${line('Shipping costs', t.labels, true, 'shipping')}${line('Marketing', t.ads, true, 'ads')}${line('Material (est.)', t.material, true)}
          <dt class="etsy-total">Profit</dt><dd class="etsy-total">${money2(t.profit)}</dd>
        </dl>${t.tax ? `<div class="field-help">Sales tax Etsy collected and paid for you: ${money2(t.tax)} (not counted).</div>` : ''}
      </details>
    </div>
    <div class="stats-row money-stats etsy-stats">
      <div class="stat-card sec-orders"><div class="stat-val">${money2(t.sales)}</div><div class="stat-label">Etsy sales (with shipping paid)</div></div>
      <div class="stat-card sec-fees"><div class="stat-val">${money2(t.fees + t.other)}</div><div class="stat-label">Etsy fees and charges</div></div>
      <div class="stat-card sec-ads"><div class="stat-val">${money2(t.ads)}</div><div class="stat-label">Etsy marketing</div></div>
      <div class="stat-card sec-shipping"><div class="stat-val">${money2(t.labels)}</div><div class="stat-label">Shipping costs</div></div>
      <div class="stat-card sec-material"><div class="stat-val">${money2(t.material)}</div><div class="stat-label">Material (est.)</div></div>
      <div class="stat-card sec-profit"><div class="stat-val">${money2(t.profit)}</div><div class="stat-label">Etsy profit</div></div>
    </div>
    <p class="field-help both-shops" id="both-shops"><strong>Both shops in ${year}:</strong> sales ${money2(site.sales + ty.sales)}, marketing ${money2((site.ads || 0) + ty.ads)}, profit after material, Etsy fees, shipping, marketing, your expenses and ads ${money2(site.sales - site.material - site.expenses - (site.ads || 0) + ty.profit)}.</p>
    ${orphans.length ? `<div class="warn-note" id="etsy-orphans">${orphans.length} charge${orphans.length === 1 ? '' : 's'} (${money2(orphans.reduce((n, c) => n + etsyNum(c.amount), 0))}) ${orphans.length === 1 ? 'is' : 'are'} for Etsy orders whose sale isn't uploaded yet, so profit looks lower than it really is. Upload the Orders file${orphanMonths.length === 1 ? '' : 's'} (or monthly statement${orphanMonths.length === 1 ? '' : 's'}) for ${esc(orphanMonths.map(etsyMonthName).join(', '))}: the charges then move onto their orders.</div>` : ''}
    ${(() => { const m = etsyShipFeeMoves(etsyOrders()), ship = m.filter(x => x.to === 'label').length, ads = m.length - ship;
      const parts = [ship && `${ship} shipping transaction fee${ship === 1 ? '' : 's'} (shipping costs)`, ads && `${ads} Offsite Ads fee${ads === 1 ? '' : 's'} (marketing)`].filter(Boolean);
      return m.length ? `<div class="etsy-preview" id="etsy-shipfee-fix">Earlier imports counted ${parts.join(' and ')} as Etsy fees. <button type="button" class="btn-sm" onclick="fixEtsyShipFees()">Move ${m.length === 1 ? 'it' : 'them'} where ${m.length === 1 ? 'it belongs' : 'they belong'}</button></div>` : ''; })()}
    ${summaries.map(s => { const miss = etsySummaryMissing(s), st = miss.filter(m => m.need === 'statement'), od = miss.filter(m => m.need === 'orders');
      return `<div class="etsy-preview etsy-summary-note"><strong>${esc(String(s.date).slice(0, 4))} totals use your yearly summary (through ${esc(s.date)}).</strong> Upload the rest of your monthly files and it's replaced by month-by-month detail, with Offsite Ads shown on the orders they came from.
        ${st.length ? `<div>Monthly statements still needed: ${esc(st.map(m => etsyMonthName(m.month)).join(', '))}.</div>` : ''}${od.length ? `<div>Orders files still needed: ${esc(od.map(m => etsyMonthName(m.month)).join(', '))}.</div>` : ''}
        <div class="field-help">Anything you upload for those months is saved and shown, marked "not counted yet", so nothing counts twice.</div></div>`; }).join('')}
    ${renderEtsyTabs('', orders, costs)}
  </div>`;
}

// ── AMAZON INVOICES: read a photo, screenshot or PDF, then add purchases, roll grams and new colors ──
// Read in the browser (photos with Tesseract OCR, PDFs with pdf.js, both loaded on first use); nothing is saved
// until the owner checks the filled-in lines (`renderInvoiceReview`) and taps "Add". Saves: an expense per line
// (money.expenses, with `invoice` = the Amazon order number; money.invoices remembers read orders), grams added to
// owner_private inventory per color, and any new colors to Settings > Colors.
const INVOICE_LIBS = {
  tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
};
function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('load'));
    document.head.appendChild(s);
  });
}
async function invoiceTextFromFile(file, progress) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    if (!window.pdfjsLib) await loadScriptOnce(INVOICE_LIBS.pdf);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = INVOICE_LIBS.pdfWorker;
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const out = [];
    for (let n = 1; n <= Math.min(pdf.numPages, 10); n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      // Put the pieces back into lines by their height on the page.
      const rows = new Map();
      content.items.forEach(it => { const y = Math.round(it.transform[5]); rows.set(y, (rows.get(y) || []).concat({ x: it.transform[4], s: it.str })); });
      [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, parts]) => out.push(parts.sort((a, b) => a.x - b.x).map(p => p.s).join(' ')));
    }
    return out.join('\n');
  }
  if (!window.Tesseract) await loadScriptOnce(INVOICE_LIBS.tesseract);
  const res = await window.Tesseract.recognize(file, 'eng', { logger: m => { if (m && m.status === 'recognizing text' && progress) progress(m.progress); } });
  return (res && res.data && res.data.text) || '';
}

// Words that name a filament color, for colors the shop doesn't have yet (longest first so "light blue" beats "blue").
const INVOICE_COLOR_WORDS = ['light blue', 'dark blue', 'navy blue', 'sky blue', 'light green', 'dark green', 'olive green', 'forest green', 'light gray', 'dark gray', 'light grey', 'dark grey',
  'rose gold', 'black', 'white', 'gray', 'grey', 'silver', 'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'violet', 'pink', 'magenta', 'brown', 'beige', 'tan', 'gold', 'bronze', 'copper',
  'transparent', 'clear', 'navy', 'teal', 'turquoise', 'cyan', 'lime', 'mint', 'ivory', 'cream', 'khaki', 'burgundy', 'maroon', 'peach', 'coral', 'lavender', 'wood', 'marble', 'rainbow']
  .sort((a, b) => b.length - a.length);
const INVOICE_STYLE_WORDS = ['silk', 'matte', 'glow in the dark', 'glow', 'galaxy', 'metallic', 'sparkle', 'glitter', 'translucent', 'dual color', 'tri color'];
const INVOICE_TOTAL_WORDS = /sub\s*-?total|grand total|total before|order total|^total|estimated tax|sales tax|\btax\b|shipping|handling|promotion|discount|coupon|gift card|refund|payment|visa|mastercard|amex|discover|item\(s\)/i;
function invoiceMoney(s) { const m = String(s).match(/\$\s?(\d{1,5}(?:,\d{3})*(?:\.\d{2}))/); return m ? Number(m[1].replace(/,/g, '')) : null; }
function titleCase(s) { return String(s).replace(/\b\w/g, c => c.toUpperCase()); }

// Colors named in an item's description: the shop's own colors first (by name), then common color words (new colors).
function invoiceColors(text) {
  const low = ' ' + String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
  const found = [];
  const taken = [];
  const hit = (word) => { const i = low.indexOf(' ' + word + ' '); return i >= 0 && !taken.some(([a, b]) => i < b && i + word.length + 2 > a) ? i : -1; };
  state.settings.colors.slice().sort((a, b) => b.name.length - a.name.length).forEach(c => {
    const w = c.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const i = w ? hit(w) : -1;
    if (i >= 0) { taken.push([i, i + w.length + 2]); found.push({ at: i, colorId: c.id, name: c.name }); }
  });
  INVOICE_COLOR_WORDS.forEach(w => {
    const i = hit(w);
    if (i < 0) return;
    taken.push([i, i + w.length + 2]);
    const before = INVOICE_STYLE_WORDS.find(s => low.slice(Math.max(0, i - s.length - 1), i + 1) === ' ' + s + ' ');
    const name = titleCase((before ? before + ' ' : '') + (w === 'grey' ? 'gray' : w === 'clear' ? 'transparent' : w));
    const same = state.settings.colors.find(c => c.name.toLowerCase() === name.toLowerCase());
    found.push(same ? { at: i, colorId: same.id, name: same.name } : { at: i, colorId: '', name });
  });
  const seen = new Set();
  return found.sort((a, b) => a.at - b.at).filter(f => { const k = (f.colorId || f.name).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

// The invoice's text -> { date, orderNo, items: [{ text, qty, amount }], total, extra } (extra = tax + shipping).
function parseInvoiceText(text) {
  let lines = String(text || '').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // A saved "Order Details" page goes on with suggestions and ads: stop reading there.
  const stop = lines.findIndex(l => /^(pick up where you left off|customers who (bought|viewed)|recommended for you|inspired by your|related to items you|back to top|sponsored products)/i.test(l));
  if (stop > 0) lines = lines.slice(0, stop);
  const all = lines.join('\n');
  const orderNo = (all.match(/\b(\d{3}-\d{7}-\d{7})\b/) || [])[1] || '';
  const dm = all.match(/(?:order placed|ordered on|order date|date)[:\s]*([A-Z][a-z]+\.? \d{1,2},? \d{4}|\d{1,2}\/\d{1,2}\/\d{2,4})/i) || all.match(/\b([A-Z][a-z]+ \d{1,2}, \d{4})\b/);
  const date = dm ? etsyDate(dm[1].replace('.', '')) : '';
  const find = re => { const l = lines.find(x => re.test(x)); return l ? invoiceMoney(l.slice(l.search(re))) : null; };
  const total = [/grand total/i, /order total/i, /^total(?! before)[:\s]/i].reduce((v, re) => (v !== null ? v : find(re)), null);
  const subtotal = [/item\(s\) subtotal/i, /items? subtotal/i, /subtotal[:\s]*\$/i].reduce((v, re) => (v !== null ? v : find(re)), null);
  const items = [];
  let cur = null;
  // Amazon lists the price of one; "2 of:" means twice that.
  const close = () => { if (cur) { const each = invoiceMoney(cur.text); cur.amount = each === null ? null : Math.round(each * cur.qty * 100) / 100; items.push(cur); cur = null; } };
  lines.forEach(l => {
    const start = l.match(/^(\d{1,3})\s*of\s*:?\s*(.*)$/i);
    if (start) { close(); cur = { qty: Number(start[1]) || 1, text: start[2] }; if (invoiceMoney(l) !== null) close(); return; }
    if (!cur) return;
    if (/^(sold by|supplied by|condition|return|shipping address|shipping speed|payment|item\(s\) subtotal)/i.test(l) || INVOICE_TOTAL_WORDS.test(l)) { close(); return; }
    cur.text += ' ' + l;
    if (invoiceMoney(l) !== null) close();
  });
  close();
  // The "Order Details" page (or its screenshot): each item's name is the line above "Sold by", its price just after.
  if (!items.length) {
    lines.forEach((l, n) => {
      if (!/^sold by\b/i.test(l) || n === 0) return;
      const desc = lines[n - 1];
      if (invoiceMoney(desc) !== null || desc.replace(/[^a-z]/gi, '').length < 6) return;
      const after = lines.slice(n + 1, n + 6);
      const priceLine = after.find(x => invoiceMoney(x) !== null && !INVOICE_TOTAL_WORDS.test(x) && !/list price|was:/i.test(x));
      if (!priceLine) return;
      const q = (lines.slice(Math.max(0, n - 3), n + 6).join(' ').match(/(?:qty|quantity)[:\s]*(\d{1,3})/i) || [])[1];
      const qty = Number(q) || 1;
      items.push({ text: desc, qty, amount: Math.round(invoiceMoney(priceLine) * qty * 100) / 100 });
    });
  }
  // Anything else: any line with a price that isn't a total is an item.
  if (!items.length) {
    lines.forEach((l, n) => {
      const amount = invoiceMoney(l);
      if (amount === null || INVOICE_TOTAL_WORDS.test(l)) return;
      let desc = l.replace(/\$\s?[\d,]+\.\d{2}/g, '').trim();
      if (desc.replace(/[^a-z]/gi, '').length < 6 && n > 0) desc = (lines[n - 1] + ' ' + desc).trim();
      if (desc.replace(/[^a-z]/gi, '').length < 6 || INVOICE_TOTAL_WORDS.test(desc)) return;
      const q = (lines.slice(n, n + 3).join(' ').match(/qty[:\s]*(\d{1,3})/i) || [])[1];
      items.push({ text: desc, qty: Number(q) || 1, amount: Math.round(amount * (Number(q) || 1) * 100) / 100 });
    });
  }
  items.forEach(it => { it.text = it.text.replace(/\$\s?[\d,]+\.\d{2}/g, '').replace(/\s+/g, ' ').trim(); });
  const sum = items.reduce((s, it) => s + (it.amount || 0), 0);
  const base = subtotal !== null ? subtotal : sum;
  const extra = total !== null && Math.abs(total - base) >= 0.01 ? Math.round((total - base) * 100) / 100 : 0;
  return { date, orderNo, items, total, extra };
}

// Filament (PLA, PETG, TPU, ABS, ASA... rolls), not accessories that mention it.
function invoiceIsFilament(t) {
  return /filament|\bpla\+?\b|petg|\babs\b|\btpu\b|\basa\b|\bnylon\b|spool/i.test(t)
    && !/nozzle|glue|dryer|dry box|storage|holder|rack|scraper|clean|hot ?end|extruder|ptfe|tube|build plate|bed|sheet|tape|spray|tool|kit|printer\b(?!.*filament)|resin|vacuum|bag|desiccant/i.test(t.replace(/3d printer filament/ig, 'filament'));
}
// One review line per color (a multi-color pack is split evenly), or one line for anything that isn't filament
// (shown, but never added). Tax and shipping: only the filament's share of them is added.
function invoiceLines(parsed) {
  const out = [];
  parsed.items.forEach(it => {
    const t = it.text, amount = it.amount || 0;
    const isFil = invoiceIsFilament(t);
    if (!isFil) { out.push({ what: t.slice(0, 120), amount, filament: false, other: true, colorId: '', newColor: '', grams: 0 }); return; }
    const kg = t.match(/(\d+(?:\.\d+)?)\s*kg/i), g = t.match(/(\d{3,4})\s*g\b/i);
    const spool = kg ? Math.round(Number(kg[1]) * 1000) : g ? Number(g[1]) : 1000;
    const packs = Number((t.match(/(\d{1,2})\s*(?:-|\s)?(?:pack|pcs|rolls|spools|colors)\b/i) || t.match(/\bx\s?(\d{1,2})\b/i) || [])[1]) || 1;
    const colors = invoiceColors(t);
    const total = spool * packs * (it.qty || 1);
    const list = colors.length ? colors : [{ colorId: '', name: '' }];
    const each = Math.round(amount / list.length * 100) / 100;
    list.forEach((c, n) => out.push({
      what: `${t.slice(0, 90)}${list.length > 1 ? ` (${c.name})` : ''}`, filament: true,
      amount: n === list.length - 1 ? Math.round((amount - each * (list.length - 1)) * 100) / 100 : each,
      colorId: c.colorId || '', newColor: c.colorId ? '' : c.name, grams: Math.round(total / list.length)
    }));
  });
  const all = parsed.items.reduce((s, it) => s + (it.amount || 0), 0), fil = out.filter(l => l.filament).reduce((s, l) => s + l.amount, 0);
  const share = parsed.extra && all > 0 && fil > 0 ? Math.round(parsed.extra * fil / all * 100) / 100 : 0;
  if (share) out.push({ what: 'Tax, shipping and discounts on the filament', amount: share, filament: false, tax: true, colorId: '', newColor: '', grams: 0 });
  return out;
}

function renderInvoiceReader(where) {
  const inv = state.invoice && state.invoice.where === where ? state.invoice : null;
  return `<div class="invoice-reader" id="invoice-${where}">
    <button type="button" class="btn-sm" id="invoice-read-${where}" onclick="document.getElementById('invoice-file-${where}').click()">Read an Amazon invoice (photo, screenshot or PDF)</button>
    <input type="file" id="invoice-file-${where}" accept="image/*,application/pdf,.pdf" multiple hidden onchange="readInvoiceFiles(this, '${where}')" />
    <span class="field-help" id="invoice-status-${where}" role="status">${inv && inv.busy ? esc(inv.busy) : state.invoiceMsg && state.invoiceMsg.where === where ? esc(state.invoiceMsg.text) : ''}</span>
    <div class="alert error" id="invoice-err-${where}"></div>
    ${inv && inv.lines ? renderInvoiceReview(inv) : ''}
  </div>`;
}
async function readInvoiceFiles(input, where) {
  const files = [...(input.files || [])].slice(0, 6);
  input.value = '';
  if (!files.length) return;
  state.invoiceMsg = null;
  state.invoice = { where, busy: 'Reading the invoice... (a photo can take up to a minute)' };
  render();
  const status = () => document.getElementById(`invoice-status-${where}`);
  try {
    let text = '';
    for (let n = 0; n < files.length; n++) {
      text += '\n' + await invoiceTextFromFile(files[n], p => { const s = status(); if (s) s.textContent = `Reading ${files.length > 1 ? `picture ${n + 1} of ${files.length}` : 'the invoice'}... ${Math.round(p * 100)}%`; });
    }
    const parsed = parseInvoiceText(text);
    const lines = invoiceLines(parsed);
    if (!lines.length) throw new Error('none');
    const already = parsed.orderNo && (moneyData().invoices || []).includes(parsed.orderNo);
    state.invoice = { where, lines, date: parsed.date || new Date().toISOString().slice(0, 10), orderNo: parsed.orderNo, total: parsed.total, already, text };
    render();
    document.getElementById(`invoice-review-${where}`)?.focus();
  } catch (e) {
    state.invoice = null;
    render();
    showAlert(`invoice-err-${where}`, e && e.message === 'none'
      ? "I couldn't find any items on that invoice. Try a clearer photo (flat, in good light, the whole page), a screenshot, or the PDF from Amazon's \"View invoice\"."
      : "Couldn't read that file. Check your connection and try again, or try a screenshot or the PDF.", 'error');
  }
}
function renderInvoiceReview(inv) {
  const colors = state.settings.colors.slice().sort(byName);
  const sum = inv.lines.filter(invoiceAdds).reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const fil = inv.lines.filter(l => l.filament && (l.colorId || l.newColor) && Number(l.grams) > 0);
  const kg = fil.reduce((s, l) => s + Number(l.grams), 0) / 1000;
  const perKg = kg ? fil.reduce((s, l) => s + (Number(l.amount) || 0), 0) / kg : 0;
  const w = inv.where;
  return `<div class="invoice-review" id="invoice-review-${w}" tabindex="-1">
    <strong>Check what I read${inv.orderNo ? ` (Amazon order ${esc(inv.orderNo)})` : ''}</strong>
    ${inv.already ? `<div class="alert error" style="display:block;">You already added this Amazon order. Adding it again would count it twice.</div>` : ''}
    <div class="field-help">Fix anything I misread. Only filament is added: each roll's cost goes into your purchases and its grams onto that color's stock, plus the filament's share of the tax and shipping. Anything else on the invoice is shown but not added.</div>
    <div class="field" style="max-width:200px;"><label for="inv-date-${w}">Date</label><input type="date" id="inv-date-${w}" value="${esc(inv.date)}" onchange="state.invoice.date = this.value" /></div>
    ${inv.lines.map((l, n) => `<div class="invoice-line${invoiceAdds(l) ? '' : ' not-added'}">
      <div class="field" style="flex:3;"><label for="inv-what-${w}-${n}">Item ${n + 1}</label><input type="text" id="inv-what-${w}-${n}" maxlength="120" value="${esc(l.what)}" oninput="state.invoice.lines[${n}].what = this.value" /></div>
      <div class="field"><label for="inv-amt-${w}-${n}">Cost ($)</label><input type="number" id="inv-amt-${w}-${n}" ${l.tax ? '' : 'min="0"'} step="0.01" value="${esc(String(l.amount))}" oninput="state.invoice.lines[${n}].amount = parseFloat(this.value) || 0; updateInvoiceTotal()" /></div>
      <div class="field"><label for="inv-color-${w}-${n}">Filament color</label>
        <select id="inv-color-${w}-${n}" onchange="setInvoiceColor(${n}, this.value)">
          <option value="" ${!l.filament ? 'selected' : ''}>${l.tax ? 'Tax and shipping (added)' : 'Not filament (not added)'}</option>
          ${colors.map(c => `<option value="${esc(c.id)}" ${l.filament && l.colorId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          <option value="new" ${l.filament && !l.colorId ? 'selected' : ''}>New color…</option>
        </select></div>
      ${l.filament && !l.colorId ? `<div class="field"><label for="inv-new-${w}-${n}">New color name</label><input type="text" id="inv-new-${w}-${n}" maxlength="40" value="${esc(l.newColor)}" placeholder="e.g. Silk Gold" oninput="state.invoice.lines[${n}].newColor = this.value" /></div>` : ''}
      ${l.filament ? `<div class="field"><label for="inv-grams-${w}-${n}">Grams</label><input type="number" id="inv-grams-${w}-${n}" min="0" step="50" value="${esc(String(l.grams))}" oninput="state.invoice.lines[${n}].grams = parseFloat(this.value) || 0" /></div>` : ''}
      <button type="button" class="btn-sm danger" onclick="state.invoice.lines.splice(${n}, 1); render();" aria-label="Leave out item ${n + 1}">✕</button>
    </div>`).join('')}
    <button type="button" class="btn-sm" onclick="state.invoice.lines.push({ what: '', amount: 0, filament: false, colorId: '', newColor: '', grams: 0 }); render();">+ Add a line</button>
    <p class="field-help" id="invoice-total-${w}">${invoiceTotalText(inv, sum)}</p>
    ${perKg ? `<label class="special-order-check"><input type="checkbox" id="inv-cost-${w}" /> Also set my filament cost per kg to ${money2(perKg)} (this invoice's average; used for material estimates)</label>` : ''}
    <div class="money-controls"><button type="button" class="btn-primary" id="invoice-add-${w}" onclick="applyInvoice()">Add to purchases and stock</button>
      <button type="button" class="btn-sm" onclick="state.invoice = null; render();">Cancel</button></div>
  </div>`;
}
function invoiceAdds(l) { return !!(l.filament || l.tax); }
function invoiceTotalText(inv, sum) {
  const left = inv.lines.filter(l => !invoiceAdds(l)).length;
  return `Adding ${money2(sum)} of filament${inv.total !== null && inv.total !== undefined ? ` (the whole invoice was ${money2(inv.total)})` : ''}.${left ? ` ${left} other item${left === 1 ? '' : 's'} not added.` : ''}`;
}
function updateInvoiceTotal() {
  const inv = state.invoice, el = inv && document.getElementById(`invoice-total-${inv.where}`);
  if (el) el.textContent = invoiceTotalText(inv, inv.lines.filter(invoiceAdds).reduce((s, l) => s + (Number(l.amount) || 0), 0));
}
function setInvoiceColor(n, value) {
  const l = state.invoice && state.invoice.lines[n];
  if (!l) return;
  l.filament = value !== '';
  l.colorId = value === 'new' || value === '' ? '' : value;
  if (value !== '') l.tax = false;
  if (l.filament && !l.grams) l.grams = 1000;
  render();
  document.getElementById(`inv-color-${state.invoice.where}-${n}`)?.focus();
}
async function applyInvoice() {
  const inv = state.invoice;
  if (!inv) return;
  const w = inv.where, date = inv.date;
  const err = msg => showAlert(`invoice-err-${w}`, msg, 'error');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { err('Pick the date of the order.'); return; }
  const lines = inv.lines.filter(l => invoiceAdds(l) && (String(l.what).trim() || Number(l.amount) > 0));
  if (!lines.some(l => l.filament)) { err("There's no filament on this invoice to add. Pick a color on a line if I missed one."); return; }
  const unnamed = lines.find(l => l.filament && !l.colorId && !String(l.newColor).trim());
  if (unnamed) { err('Give each new color a name, or pick one of your colors.'); return; }
  const setCost = document.getElementById(`inv-cost-${w}`)?.checked;
  const btn = document.getElementById(`invoice-add-${w}`);
  if (btn) btn.disabled = true;
  try {
    // 1. New colors (one per name), added to Settings > Colors.
    const newNames = [...new Map(lines.filter(l => l.filament && !l.colorId).map(l => [String(l.newColor).trim().toLowerCase(), String(l.newColor).trim()])).values()];
    const added = [];
    if (newNames.length) {
      const colors = state.settings.colors.slice();
      newNames.forEach(name => {
        const same = colors.find(c => c.name.toLowerCase() === name.toLowerCase());
        if (same) { added.push(same); return; }
        const c = { id: settingsId(), name: titleCase(name).slice(0, 40), hex: guessColorHex(name) || '#888888', special: false };
        colors.push(c); added.push(c);
      });
      await saveSettings({ ...state.settings, colors });
      state.settingsDraft = null;
    }
    const colorOf = l => l.colorId || (added.find(c => c.name.toLowerCase() === String(l.newColor).trim().toLowerCase()) || {}).id;
    // 2. Grams onto each color's stock.
    const inventoryNow = { ...inventory() };
    const stockNotes = [];
    lines.filter(l => l.filament && Number(l.grams) > 0).forEach(l => {
      const id = colorOf(l);
      if (!id) return;
      const s = inventoryNow[id];
      inventoryNow[id] = { ...(s || {}), grams: Math.round(((s && Number.isFinite(s.grams) ? Math.max(0, s.grams) : 0) + Number(l.grams)) * 10) / 10 };
      if (!s) stockNotes.push((state.settings.colors.find(c => c.id === id) || {}).name || 'a color');
    });
    state.ownerPrivate = { ...(state.ownerPrivate || {}), inventory: inventoryNow };
    await saveOwnerPrivate('inventory');
    await syncOutOfStock();
    // 3. The purchases (one expense per line), and the order number so it isn't added twice.
    const exp = lines.map(l => ({ id: settingsId(), date, what: `Amazon: ${String(l.what).trim() || 'purchase'}`.slice(0, 120), amount: Math.round((Number(l.amount) || 0) * 100) / 100, ...(inv.orderNo ? { invoice: inv.orderNo } : {}) }));
    const patch = { expenses: expenses().concat(exp), invoices: (moneyData().invoices || []).concat(inv.orderNo ? [inv.orderNo] : []).slice(-500) };
    if (setCost) {
      const fil = lines.filter(l => l.filament && Number(l.grams) > 0), kg = fil.reduce((s, l) => s + Number(l.grams), 0) / 1000;
      if (kg) patch.costPerKg = Math.round(fil.reduce((s, l) => s + (Number(l.amount) || 0), 0) / kg * 100) / 100;
    }
    state.moneyYear = Number(date.slice(0, 4));
    const msg = `Added ${exp.length} purchase${exp.length === 1 ? '' : 's'} (${money2(exp.reduce((s, e) => s + e.amount, 0))})${added.length ? `, new color${added.length === 1 ? '' : 's'}: ${added.map(c => c.name).join(', ')}` : ''}.${stockNotes.length ? ` Started tracking stock for ${stockNotes.join(', ')} at what you just bought; change it in Settings > Colors if you had some already.` : ''}`;
    state.invoice = null;
    state.invoiceMsg = { where: w, text: msg };
    await writeMoney(patch);
  } catch (e) {
    if (btn) btn.disabled = false;
    err("Couldn't save. Check you're logged in, and that supabase/owner-tools.sql has been run.");
  }
}

// ── OWNER HELP: a searchable how-to for everything in owner mode ─────────────
// Built-in entries are OWNER_WIKI (keep them in step when owner screens change). The owner's own notes are saved in
// owner_private key `wiki` ({ entries: [{ id, title, text }] }) and searched the same way.
// go: [ownerTab, settingsTab?] for "Take me there".
const OWNER_WIKI = [
  // Getting started
  { id: 'login', area: 'Getting started', title: 'Log in, stay logged in, log out', keys: 'password sign in remember 30 days logout session',
    steps: ['Tap Owner at the top of the site and type your password.', 'Tick "Keep me logged in on this device for 30 days" on your own phone or computer only.', 'To log out, tap Logout at the top. To log out on every device (lost phone), open Change Password and tap "Log out everywhere".'] },
  { id: 'shipnote', area: 'Settings', title: 'The pop-up about combining shipping', keys: 'shipping combine pop-up popup more than one item reminder',
    steps: ['When a customer adds their first item from the store, a pop-up tells them you can combine shipping on more than one item. It shows once per visit, and they can tick "Don\'t show this again".', 'Change the words: Settings > Wording & FAQ, the "Pop-up when someone adds their first item" rows.', 'Turn it off: Settings > Show / hide & vacation, "Pop-up reminding customers you can combine shipping".'], go: ['settings', 'wording'] },
  { id: 'password', area: 'Getting started', title: 'Change your password', keys: 'security credentials strong password',
    steps: ['Settings > Password & updates.', 'Type a new password of 12 or more characters that isn\'t made of common words, then save.', 'The card lists extra safety tips, like 2-step sign-in on the Gmail you log in with.'], go: ['password'] },
  { id: 'updated', area: 'Getting started', title: 'Is the site up to date? (Updated N min ago, Reload now)', keys: 'update new version reload refresh deploy live',
    steps: ['The small "Updated N min ago" note shows when the site last changed.', 'If the site is updated while you have it open, a bar offers "Reload now". Tap it to get the newest version.', 'Settings > Password & updates lists every change made to the site.'], go: ['settings', 'updates'] },
  { id: 'sections', area: 'Getting started', title: 'Jump between sections of a page', keys: 'side buttons sections scroll navigate long page jump menu',
    steps: ['On any owner page with more than one section, a button for each section sits on the right side and stays there while you scroll.', 'Tap a button to jump to that section. The section you are reading is highlighted.', 'On a phone, tap the round "Sections" button at the bottom right to open the list, then tap a section.'] },
  { id: 'app', area: 'Getting started', title: 'Put the site on your home screen like an app', keys: 'install app icon home screen iphone android',
    steps: ['iPhone: open the site in Safari, tap Share, then "Add to Home Screen".', 'Android or Chrome: open the menu (three dots), then "Install app" or "Add to Home screen".'] },
  { id: 'bell', area: 'Getting started', title: 'The bell: notifications and phone alerts', keys: 'notifications alerts bell new request approved color idea unread',
    steps: ['The bell at the top shows new requests, approved quotes and new color ideas from customers. The number is how many you haven\'t looked at.', 'Tap an item to open that order (or, for a color idea, the Designs inbox). "Mark all read" clears the number.', 'To get a pop-up on your device, open the bell and tap "Turn on alerts", then allow notifications.'] },

  // Orders
  { id: 'desk', area: 'Orders', title: 'The order desk: Needs me, Waiting on them, Done', keys: 'orders list tabs search dashboard',
    steps: ['Orders opens the order desk. "Needs me" holds orders waiting on you; "Waiting on them" holds orders waiting on the customer; "Done" holds finished ones.', 'The search box looks in every tab: name, email, item or order number.', 'Tap an order to open it. On a phone it opens on its own screen; use Back to return to the list.', 'Each order shows a 6-step bar and one card with the next thing to do and one main button.', 'A customer went quiet? Open the order > More actions > "Mark as timed out (archive)". It moves to the "Timed out" tab, reminder emails stop, and the customer is not emailed. To bring it back: open it from the Timed out tab and tap "Restore to active orders". It also comes back by itself if they approve the quote or write to you.'], go: ['dashboard'] },
  { id: 'emails-popup', area: 'Orders', title: 'Every email is shown first, and you can change it', keys: 'email preview edit send dont send skip pop-up popup',
    steps: ['Any button that emails a customer opens a pop-up with the exact email first.', 'Change the subject or any of the text if you like ("Undo my changes" puts it back). Your change is for that one email only.', 'Choose "Send email and continue", "Don\'t send email, continue" (the step happens, no email), or "Cancel, go back" (nothing happens).', 'To change an email for every order, edit it in Settings > Emails.'] },
  { id: 'quote', area: 'Orders', title: 'Price a request and send the quote', keys: 'quote price grams print time minutes send quote estimate',
    steps: ['Open the new request. Read "Their request" and the conversation.', 'For each item, fill in the print time and grams (a set price from your designs fills itself in).', 'If you need answers first, use "Confirm details with the customer" to send them questions instead.', 'Tap "Send quote", check the email in the pop-up, and send it. The customer gets a link to approve.'], go: ['dashboard'] },
  { id: 'edit-request', area: 'Orders', title: 'Change what the customer asked for, set your own price, add charges', keys: 'edit request own price owner price charge extra charge custom design terms special order roll',
    steps: ['Before the quote is sent, tap "Edit their request" on the order.', 'You can change names, items, colors and notes, set your own price per item (it beats the calculation), and "Add a charge" with your own label (the customer sees the label and amount).', 'Save. Then send the quote as usual.'] },
  { id: 'confirm', area: 'Orders', title: 'Confirm an order (and ask for the payment)', keys: 'confirm approved looks good deposit payment request auto',
    steps: ['When a customer taps "Looks good", the order normally confirms itself and asks for the full payment (the print plus the shipping deposit, if it ships).', 'To confirm each order yourself instead, tap "Let me confirm each order myself" on an order waiting for approval (or switch it in Settings > Show / hide).', 'Then the order waits in Needs me: tap "Confirm order" and check the email.'] },
  { id: 'payments', area: 'Orders', title: 'Record a payment', keys: 'deposit received paid it all payment received venmo amount receipt shipping deposit pickup refund checkout pay now early automated price difference',
    steps: ['Customers whose request has an automated price can pay it by Venmo right when they send the request. The order shows "Offered Venmo at checkout". Check your Venmo: if your quote comes out higher, ask for the rest; if lower, refund the difference. Turn this off in Settings > Show / hide ("Offer a Venmo payment for the automated price").', 'New orders pay once: the print plus a shipping deposit (nothing extra for pickup). When the money shows in your Venmo, open the order.', 'Type the amount you received in "Amount in your Venmo" (it starts at the right amount).', 'Tap "Payment received". The receipt email says that amount, and their place in the print line starts.', 'After you ship, type the real postage with the tracking: the unused part of the shipping deposit is refunded by Venmo.', 'Orders made before this change still show "Deposit received" and "They paid it all".'] },
  { id: 'printing', area: 'Orders', title: 'Printing done (and the final payment request)', keys: 'printing done finished photo final payment remainder shipping deposit',
    steps: ['Add a photo of the finished print first under "Notes and photos": the customer sees it and it goes in the email.', 'Tap "Printing done". If they still owe money, they are emailed the rest plus the shipping deposit and asked for their address.', 'If they already paid in full, no payment email goes out and the order moves to Ready to ship.', 'Filament for the order comes off your stock now.'] },
  { id: 'print-anyway', area: 'Orders', title: 'Print before the deposit comes in', keys: 'print without deposit unpaid more menu',
    steps: ['On a confirmed order with no deposit, open More, then "Print without a deposit…".', 'Nothing is emailed. The order shows a warning that no deposit has come in.'] },
  { id: 'ship', area: 'Orders', title: 'Ship it, or hand it over in person', keys: 'ship shipped tracking carrier postage refund handed over in person invoice',
    steps: ['Type the ship date, carrier and tracking number, what the postage actually cost, and any note.', 'Tap "Save tracking and mark Shipped". The shipped email includes tracking, an invoice and the shipping deposit refund.', 'Send the refund amount by Venmo, then record it on the Fix numbers page.', 'Picked up in person? Tap "Handed over in person" instead (no email).'] },
  { id: 'more-menu', area: 'Orders', title: 'More menu: change the quote, go back a step, delete', keys: 'change quote go back undo delete order mistake',
    steps: ['Open the order, then More.', '"Change the quote" takes it back to a new request so you can re-price it (nothing is emailed until you send the new quote).', '"Go back a step" undoes the last step without emailing anyone (filament goes back to stock if you go back from Printing done).', '"Delete order…" removes it for good.'] },
  { id: 'fix-numbers', area: 'Orders', title: 'Fix numbers: amounts typed wrong, refunds, postage', keys: 'fix numbers deposit amount balance shipping deposit refund sent postage special order roll',
    steps: ['Orders > More > Fix numbers (or More > Fix numbers on an order).', 'Change any typed amount: deposit, balance, shipping deposit paid, postage, refund sent, special order roll cost, added charges.', 'It never changes an order\'s step and never emails anyone.'], go: ['numbers'] },
  { id: 'send-now', area: 'Orders', title: 'Send an email now (review request, reminder, resend)', keys: 'send email now review request reminder resend quote again shipping details',
    steps: ['Open the order and the "Send an email now" fold.', 'Pick the email (ask for a review, quote reminder, send the quote again, and so on). Only the ones that fit the order\'s step can be sent.', 'Check or change it in the pop-up and send.'] },
  { id: 'messages', area: 'Orders', title: 'Messages with a customer', keys: 'message chat conversation reply email replies',
    steps: ['Each order has one conversation: your messages, theirs, and every email sent.', 'Type in the box and send; they get it by email. Their email replies show up here within a few minutes.'] },
  { id: 'notes', area: 'Orders', title: 'Private notes and notes about a customer', keys: 'private notes client notes customer notes about payment issues',
    steps: ['"Notes and photos" on an order holds your private notes: customers never see them.', 'The "About" fold shows your notes about that customer and their other orders.'] },
  { id: 'newlook', area: 'Help', title: 'See the new look (preview)', keys: 'new look style design fonts colors redesign modern preview theme',
    steps: ['Help > New look preview.', 'Shows your real home page (designs, reviews, about, how it works) in a modern style. Only you can see it; customers still see the current look.', 'Use Phone / Wide and Light / Dark to check it. Tapping inside the preview does nothing.'], go: ['newlook'] },
  { id: 'mark-done', area: 'Orders', title: 'Mark an order as done', keys: 'done finished close complete archive waiting on you clear',
    steps: ['Open the order and tap "Mark as done" under the customer\'s name.', 'It moves to the Done tab and stops showing "Waiting on you". Nothing is emailed.', 'If the customer writes again it comes back by itself. "Not done: put it back" undoes it.'], go: ['dashboard'] },
  { id: 'hidden-colors', area: 'Settings', title: 'Hide a color (like TPU) except on products I choose', keys: 'tpu hide color filament material only some products hidden extra',
    steps: ['Settings > Colors: tick "Only on products I choose" on that color, then Save settings.', 'Designs > open the product > "Extra colors this design offers": tick the color for each product that can use it, then Save.', 'Everywhere else customers never see it.'], go: ['settings', 'colors'] },
  { id: 'practice', area: 'Orders', title: 'Practice with a pretend order', keys: 'practice test pretend try training',
    steps: ['Help > Practice & preview.', 'Walk a pretend order through every step and see each email it would send. Nothing is saved or emailed.'], go: ['practice'] },

  // Etsy to make
  { id: 'etsy-todo', area: 'Etsy orders to make', title: 'Keep track of Etsy orders to print', keys: 'etsy to make todo print list printed tick shipped',
    steps: ['Orders > More > To make. It lists every part still to print from your confirmed site orders and your Etsy orders. Tick each piece as you print it; "Print this list" prints just the list (ticks on site orders never change the order; use Open order, then Printing done).', 'Etsy orders:', 'Add orders with "Add unshipped orders from Etsy\'s Order Items file" (Etsy: Shop Manager, Settings, Options, Download Data, Order Items), or by hand.', 'Each waiting order shows its Etsy title, every part with a picture in its color, and a tick box for each piece. Tick a box when that piece is printed.', '"Print list by color" groups everything still to print by color.', 'When it ships, tap "Shipped: done".'], go: ['etsytodo'] },
  { id: 'etsy-todo-parts', area: 'Etsy orders to make', title: 'Split an Etsy order into parts and colors', keys: 'parts colors design add its parts edit order color idea',
    steps: ['On the order, tap Edit.', 'Under "From one of your designs", pick the design, a color idea (or each part\'s usual color) and how many, then "Add its parts". Each part gets a picture.', 'Remove the plain Etsy line with ✕ if you like, then "Save changes".'], go: ['etsytodo'] },

  // Designs
  { id: 'design-add', area: 'Designs', title: 'Add or change a design', keys: 'design gallery past work new design photos price set price publish',
    steps: ['Designs > "New design" (or Edit on an existing one).', 'Add the title, write-up, photos, print time and grams. A set price replaces the calculated price.', 'Save. Published designs show in the customer gallery.'], go: ['gallery'] },
  { id: 'preorders', area: 'Designs', title: 'Take pre-orders for a new product', keys: 'pre-order preorder launch new product not ready deposit first come first served waiting list',
    steps: ['Designs > "Pre-order dashboard" shows, for each pre-order design: people interested, requests, deposits paid, who is still waiting on a deposit (tap "Remind about the deposit": you see the email first), how many to make, hours of printing, the filament needed against what you have, and the estimated ready date. Pre-orders are never capped: this is only for planning.', 'Customers see a "Check your pre-order" box before they send: each item with its colors, the total, the deposit and ready date, and the tip about combined shipping (Settings > Wording, site text "preorderShipTip"). The request form also has "This is a gift" (who for, a message): you see GIFT on the order and the message in Their request.', 'To keep a record of interest: Designs > open "Pre-orders and people interested" and tap "Download pre-order interest (spreadsheet)". It lists everyone who left their name and email and every pre-order request (design, their choices, status, deposit date, place in line).', 'Designs > add the design as usual (or Edit it), tap "Make this a pre-order", then "Pre-order settings" to type when it should be ready, like "early January". Save.', 'Customers see a "Pre-order" label, a "Pre-order this" button and your note that pre-orders are made first come, first served, in the order deposits come in. The note is also on their order and in the quote, confirmed and deposit emails.', 'Each pre-order goes through the usual steps: send the quote, they confirm and pay the deposit.', 'The Pre-orders card at the top of Designs lists them in the order to make them: paid deposits first, by when they came in. Each order also says "Number N of M".', 'Type an expected print and ship time (like "Jan 12-15") next to an order in that card, or on the order itself, and tap Save. Do this when someone is first in line. Customers see their place in line and that time on their order and in the quote, confirmed and deposit emails.', 'When it launches, untick the Pre-order box. Orders already placed stay pre-orders until they ship.', 'To change the note: Settings > Wording, site text "preorderNote" (tick Live).'], go: ['gallery', ''] },
  { id: 'owner-extras', area: 'Designs', title: 'Today list, price check, low filament, undo and emailing people interested', keys: 'today list price check version low filament stock undo put back earlier save email everyone interested bcc',
    steps: ['Orders opens with a "Today" card listing what to do, in order: answer, confirm, print, ship, new requests. Tap a name to open the order.', 'On a version tab, "Price check" shows what customers pay for that version in the starting colors and with a different color on every part.', 'A color running low shows on the bell, on Settings, and as a "Low on ..." tag on the designs that use it.', 'Editing a design: under the price, "Put back an earlier save" lists the last 5 saves on this device. Pick one and tap Put back (what you have now is kept too).', 'Designs > Pre-orders and people interested > "Email everyone interested" opens your email app with everyone in the hidden Bcc line, after you edit the text. Tap "Download pre-order interest (spreadsheet)" for the list as a file.', 'On a phone the parts list and color ideas start folded; tap "Show and edit" to open them.'], go: ['gallery', ''] },
  { id: 'inbox-etc', area: 'Getting started', title: 'Inbox, real photos, customer photos, start here and ideas coming soon', keys: 'inbox checklist done tick notification real photos customer photos approve start here ideas coming soon would buy nudge quote reminder',
    steps: ['Orders > Inbox: one checklist of what waits on you: new requests and steps, customer messages, color ideas, photos and reviews to approve, "tell me when it is back" and "I would buy this" notes, low filament. Filter by Orders, Messages, Photos and reviews, Ideas and notes or Filament; tick each when done (or "Mark all done"); ticked ones go under Done. Tapping a notification on the bell opens the Inbox (orders still open the order).', 'Real photos: when you edit a design, "Real photos" (the finished print in real life) sits above "Photos". Customers see real photos first; no real photos means the other photos are used.', 'Customer photos: on a shipped order the customer can tap "Share a photo of your print". It waits in your Inbox: Approve shows it on that design\'s page (under "Photos from customers"), Dismiss throws it away.', 'The design page now goes photos, then colors and price, then the description.', 'The home page is now the Shop (the designs, best sellers first with a "Best seller" tag). Under the designs, "Don\'t see what you need?" has a link, an idea and a custom part. Customers have two menu buttons: Shop and Your Order Status (rename them in Settings > Wording).', 'Ideas coming soon: Designs > "Ideas coming soon". Add an idea (name, a line, a picture). It shows on the home page with an "I would buy this" button that saves the visitor\'s name and email. You see how many want each one, can copy their emails, and "Make it a design" starts a hidden design from it.', 'Quote reminder: the email 3 days after an unanswered quote now offers to change colors, answer questions or adjust the size. Edit it in Settings > Emails.', 'Pre-order nudge: a day after someone picks pre-order colors and leaves their email but does not send a request, they get one email with a link back to their choices (Settings > Emails > Pre-order nudge). It needs supabase/drafts.sql run once more.'], go: ['dashboard', ''] },
  { id: 'footer-size', area: 'Settings', title: 'Footer, policy pages, contact email, size and material', keys: 'footer policy privacy returns refund shipping timing contact email size height width depth dimensions material PLA where is my order',
    steps: ['Every customer page ends with a footer: "Where\'s my order?", Shipping and timing, If something goes wrong, Privacy, and your contact details.', 'Settings > About, links & reviews > "Footer: contact and policy pages": type a contact email (optional) and read each policy page. I wrote starting text from how your shop works: change anything that is not how you want it. Untick "Show this page in the footer" to hide one. "Use the starting text again" puts mine back. Tap Save settings.', 'Size: edit a design, find "Size and material". Type Height, Width and Depth of the fully built design and pick inches or centimeters. Pick one of the design\'s photos to show them on (the labels are drawn on it), or "No photo (text only)".', 'Material: leave blank for PLA, or type another material for that design. Customers see "Material: PLA" on every design page.'], go: ['settings', 'about'] },
  { id: 'sales', area: 'Designs', title: 'Sales and discounts (shiny SALE sticker)', keys: 'sale discount sticker coupon percent off holiday price lower',
    steps: ['Designs > the "Sales and discounts" fold.', 'Type a name, pick Percent off or Dollars off each print, type the amount, optionally set start and end dates, and tick the designs (tick none for every design). Tap "Add sale".', 'While it runs, those designs show a big shiny SALE sticker on the gallery and the design page, and the price customers see and are quoted is lower. A price you typed yourself on an order is never changed.', '"Turn off" pauses a sale; "Remove" deletes it. Switch the whole thing off in Settings > Show / hide.'], go: ['gallery'] },
  { id: 'swap-parts', area: 'Designs', title: 'Parts that replace each other (pick one)', keys: 'replacement swap choose one drawer layout configuration alternative option parts', steps: ['Designs > open the design > Parts.', 'On one of the alternatives (for example "Two drawers"), find "Customer picks only one of this and" and tick every other part it does not go with ("One wide drawer", "No drawers"...). As many as you like; they all become one pick-one choice. Optionally name the choice, like "Drawer layout".', 'Customers pick exactly one in the color picker area (round buttons under the choice name). It replaces the others in the order, the price and the emails. The first one is picked to start. A price on the part is added on set-price designs.'], go: ['gallery'] },
  { id: 'quick-find', area: 'Help', title: 'Find a page or setting (search bar)', keys: 'search find where lookup quick', steps: ['Under the top menu, tap "Find a page or setting" and type a word like deposit, stock or sale.', 'Tap a result to go straight to that page. Results marked (opens Help) show the step-by-step entry instead.'], go: ['help'] },
  { id: 'hidden-price', area: 'Settings', title: 'Flat fee and lowest price', keys: 'flat fee design flat fee per design base fee add price adjust minimum cheaper algorithm markup',
    steps: ['Settings > Prices and rules > "Prices": "Flat fee added to every print" is added to every calculated print, so raising it lifts every price by that much. Filament grams and print time stay the real numbers.', '"Flat fee and lowest price" > "Lowest price for one calculated print" stops anything from coming out cheaper than that (0 = no minimum).', 'To add a flat fee to one design only, open the design on Designs and fill in "Flat fee for this design only" (right under "Set price"). It is added to the shop-wide flat fee, so $2 in Settings plus $1 on the design is $3. Customers only see the price, never the breakdown.', 'Quotes already sent keep the prices they were sent with. Designs with a set price and prices you type on an order are not changed by this.'], go: ['settings', 'prices'] },
  { id: 'wizard', area: 'Designs', title: 'Add a design step by step (wizard)', keys: 'wizard new design add create step by step guide',
    steps: ['Designs > Add a design (wizard). Short steps that adapt to your answers: name (and whether it is a pre-order), photos, price and time, parts, color ideas, accessories, versions, color editions, pre-order settings (only for pre-orders), finish.', 'Skip anything: grams, print time and price can wait. Tap a step number to jump back.', 'On the last step, tick "Show it on the site now" or leave it hidden, then tap "Create the design".'], go: ['newdesign', ''] },
  { id: 'setups', area: 'Designs', title: 'Set-ups: reuse a design for future items', keys: 'set-up setup template reuse copy design accessories save new item',
    steps: ['Designs > Set-ups (below the design list). Tap "Save as set-up" on any design card, or pick it under "Save a design as a set-up", name it and tap "Save this set-up". Its accessories and joining pack come with it.', 'To start a new item: type the new design\'s name under the set-up and tap "Use this set-up". You get a hidden copy (parts, groups, versions, pre-order settings, prices) to fill in with photos and numbers, then tap Show.', 'Rename or Delete a set-up any time; designs already made from it stay. "Also keep its photos" is optional.'], go: ['gallery', ''] },
  { id: 'preview', area: 'Getting started', title: 'Preview changes before customers see them', keys: 'preview staging try changes push live test settings designs private copy',
    steps: ['Help > Practice & preview > "Start a preview" makes a private copy of your Settings and Designs.', 'While the PREVIEW bar is at the top, everything you change in Settings or Designs is saved to the preview only. Tap "Client view" to see the site as customers will.', 'Tap "Push preview live" (in the bar or on the Preview page) when you like it. It lists what will change first, then copies only what you changed.', '"Turn preview off" keeps your changes for later; "Throw away the preview" deletes them. Orders and emails are never part of the preview.'], go: ['preview', ''] },
  { id: 'leads', area: 'Designs', title: 'People who showed interest in a pre-order', keys: 'leads interested name email follow up abandoned pre-order step 1',
    steps: ['On a pre-order design, customers must type their name and email as Step 1 before they can see the options or request it.', 'It is saved the moment they tap Continue, even if they never finish a request.', 'Designs > Pre-orders and people interested > "People interested" lists everyone who hasn\'t ordered yet, with their email and the design. "Copy all emails" copies them for you.'], go: ['gallery', ''] },
  { id: 'groups', area: 'Designs', title: 'Lock parts together so they share one color (color groups)', keys: 'group grouped parts together separate color picker same color lock',
    steps: ['Designs > Edit the design > Parts. Under "Grouped with other parts", type the same name on every part that must stay together (like "Body"), or pick a name you already used.', 'Parts with the same group name always get one color: customers choose a color for the group and can\'t separate the parts. A line under the parts lists the groups.', 'It also applies to your color ideas picture: setting one part\'s color there sets the whole group.'], go: ['gallery', ''] },
  { id: 'versions', area: 'Designs', title: 'Versions (single / double), the joining pack, color groups and photos by color', keys: 'version single double joining pack accessory group color scheme photo two tone multiple colors',
    steps: ['At the top of the design form, type a name in "Add a version" (for example Joined pair) and tap Add version. It opens in its own tab next to "Original": its own set-up page with name, main items, price, parts (copied from the original, change them freely), its own color picker (upload this version\'s picture, or "start from the original\'s picture and color ideas") and accessories (only the original\'s are offered; untick one to leave it out of this version). Tap a tab to switch; Save keeps you on the tab you are on. Customers pick the version on the design page and see that version\'s parts, accessories and pictures. Under "Versions" you can choose the joining pack design (add the pack as its own design first).', 'Print time, grams and price are for ONE main item. A version with 2 uses double. Each part also has a print time in minutes (shown only to you, added into the total).', 'Under Parts, give parts a "Color group" (like "Body"). Parts in a group always share one color, and customers pick a color per group, never per part.', 'In the color ideas, each idea can have its own photo ("Add a photo in these colors").', 'Accessories: while editing a design, tick the designs under "Accessories (optional)". They stop being listed on their own; customers add them with a quantity on this design\'s page, ordered together with it, or tick "I only want accessories" to leave this design out.', 'Customers pick a version on the design page and request form. The double adds the joining pack by itself. Anyone with two singles (in one request or across their history) is nudged to the double, and you see "Joining pack?" on their order.'], go: ['gallery', ''] },
  { id: 'limit-colors', area: 'Designs', title: 'Limit which colors customers can pick for a part or group', keys: 'limit restrict only allowed colors part group picker choose offer',
    steps: ['Designs > Edit the design > Parts. Under the part, tap "Limit colors".', 'Tick the only colors customers may pick for that part. Tick none to offer every color again ("Allow every color").', 'For parts locked in a group, the group offers only the colors every limited part allows. It applies on the request form and in the color ideas "Pick your own".'], go: ['gallery', ''] },
  { id: 'design-parts', area: 'Designs', title: 'Parts, add-ons and each part\'s color', keys: 'parts optional add-on stand price minutes default color',
    steps: ['In a design, add each part with its grams and starting color.', 'Tick "Optional add-on" for extras customers can choose (like a stand). Give it a price (for set-price designs) and extra print time.', 'Customers tick add-ons on the design page and pick a color per part.'], go: ['gallery'] },
  { id: 'color-map', area: 'Designs', title: 'Color ideas photo: show the design in any colors', keys: 'color ideas photo picture areas recolor background not a part join',
    steps: ['In a design, under "Color ideas photo", tap "Upload picture" (a picture where each part is a different solid color works best).', 'No picture yet? Open "Make the picture from 3D files (STL or 3MF)", choose one STL per part or a 3MF, switch off any part you want kept private (a clip, a mechanism), move the Detail slider left to simplify small features, and tap "Use these pictures". The files are read on your device only and are never uploaded; parts and areas are matched for you.', 'For each found area, pick which part it is. Leave the background and shadows as "Not a part". A red warning means an area looks like the background.', 'An area that belongs to several parts (like paws shared by \"Dog Paw\", \"Cat Paw\" and \"Both Paws\"): set it to one part, then tick \"Apply to ... too\" for each other part. The picture paints it with whichever of those parts is in the customer\'s order.', 'Use Join to put areas of one part together, or "Areas not split right?" to find fewer or more areas.', 'Add color ideas with "+ Add a color idea", "Re-use color ideas from another design" (copies its ideas, matching part names), "Make 10 color ideas for me" (named schemes from your colors, one color per group, respecting Limit colors) or "Paste several color ideas at once" (Name, color, color per line).'], go: ['gallery'] },
  { id: 'set-stage', area: 'Orders', title: 'Set an order\'s stage by hand (no email)', keys: 'stage step phase status move set manually no email silently quote sent confirmed printing shipped',
    steps: ['Open the order (Orders). Under the money buttons, "Set the stage by hand" has a button for every stage: New request, Quote sent, Confirmed & printing, Printing done, Ready to ship, Shipped.', 'Tap a stage and confirm. The order moves there and NO email is sent to the customer. Payments are not changed (use the Mark buttons).'], go: ['dashboard', ''] },
  { id: 'mark-paid', area: 'Orders', title: 'Mark products paid, shipping paid, shipping difference returned', keys: 'paid payment venmo received mark paid receipt amount shipping deposit refund returned difference postage',
    steps: ['Open the order (Orders). Under the name there are three buttons: "Mark products paid", "Mark shipping paid" and "Mark shipping difference returned".', 'Tap one and type the amount (it starts at the usual amount; 0 undoes it). For products you can also choose to email a receipt.', 'The button turns into a green tick with the amount. Tap it again to change the amount.', 'Shipping difference = the shipping deposit minus packaging and postage. Type what postage cost in Fix numbers (or with the tracking) and the amount is filled in for you.'], go: ['dashboard', ''] },
  { id: 'color-inbox', area: 'Designs', title: 'Color ideas customers send in', keys: 'color idea submitted inbox publish dismiss rename suggestion',
    steps: ['New ideas show on the bell. Tap one, or open Designs.', 'In "Color ideas people sent in", change the name if you like, then "Publish for everyone" or "Dismiss".'], go: ['gallery'] },
  { id: 'calculator', area: 'Designs', title: 'Price calculator, saved models and comparing links', keys: 'calculator models saved library compare several links makerworld price check',
    steps: ['Designs > Calculator & Models.', 'Type print time and grams to see the price. Saved models remember a model\'s time and grams for next time.', '"Compare several links" prices several model links side by side (nothing is saved).'], go: ['calculator'] },

  // Money
  { id: 'venmo-link', area: 'Money', title: 'Make a Venmo link for any amount', keys: 'venmo link pay request custom amount payment link charge send money', steps: ['Money & Sales: open the section "Venmo link for any amount" (also in the Sections buttons).', 'Type the amount (and a note if you want). The link appears right away.', 'Tap "Copy link" and send it to the customer, or "Open in Venmo".'], go: ['money'] },
  { id: 'money', area: 'Money', title: 'Sales, profit and the tax download', keys: 'money sales profit tax excel export year material cost per kg',
    steps: ['Open Money & Sales and pick the year.', 'Set "Your filament cost per 1 kg roll" so material estimates are right.', 'The tiles and the month table show sales, material, expenses and ads.', 'Tap "Download YEAR for taxes (Excel)" for a spreadsheet with every sheet (site orders, expenses, ads, Etsy).'], go: ['money'] },
  { id: 'expenses', area: 'Money', title: 'Add an expense', keys: 'expense purchase bought supplies receipt',
    steps: ['Money & Sales > Expenses: type the date, what it was and the amount, then "Add expense".', 'Remove one with ✕.'], go: ['money'] },
  { id: 'amazon', area: 'Money', title: 'Read an Amazon invoice (filament rolls into purchases and stock)', keys: 'amazon invoice receipt photo pdf screenshot filament rolls stock new color',
    steps: ['Tap "Read an Amazon invoice" (Money & Sales > Expenses, or Settings > Filament & colors > Stock on hand).', 'Pick the invoice PDF, the saved Order Details page, a screenshot or a photo.', 'Check what it read: only filament is added (glue, nozzles and so on are crossed out). Fix any color, grams or cost.', 'Tap "Add to purchases and stock": the cost goes into expenses, the grams onto that color\'s stock, and new colors into your colors.'], go: ['money'] },
  { id: 'ads', area: 'Money', title: 'Track what you spend on ads', keys: 'ads advertising facebook instagram flyers marketing',
    steps: ['Money & Sales > Ad costs: date, where the ad ran, amount, then "Add ad cost".', 'You see the total, a split by place, and ad cost per paid order. Etsy Ads go in the Etsy card instead.'], go: ['money'] },
  { id: 'etsy-calc', area: 'Designs', title: 'Work out what to charge on Etsy', keys: 'etsy calculator price fees same profit charge markup offsite ads shipping reverse soloprint site price',
    steps: ['Designs > Etsy calculator.', 'To go the other way (Etsy price to SoloPrint price), tap "Etsy → SoloPrint" and type the Etsy price.', 'Type the price you charge now, and the shipping the buyer pays if any.', 'Pick whether the sale could come from an Etsy ad. "List it on Etsy for" shows the price, with each fee under it.', '"Change the fees" opens Settings > Prices.'], go: ['etsycalc'] },
  { id: 'etsy-upload', area: 'Money', title: 'Bring in Etsy sales (CSV files, a whole year at once)', keys: 'etsy csv orders order items statement upload import download data fees shipping labels',
    steps: ['On Etsy: Shop Manager, Settings, Options, Download Data. Download the Orders file (and Order Items for item names). For fees and labels: Finances, Monthly statements, Download CSV.', 'Money & Sales > Etsy sales > "Upload Etsy files". Pick all of them at once (up to 60, like two years).', 'Check the preview, then "Add to my sales". Uploading the same files again never counts anything twice; newer files add only what\'s new.'], go: ['money'] },
  { id: 'etsy-edit', area: 'Money', title: 'Fix or type an Etsy sale by hand; yearly summaries', keys: 'etsy edit sale by hand summary yearly activity material grams refund',
    steps: ['Tap Edit on a sale to change any number (sale, shipping, fees, label, grams or material, refund, note). Sales you edit are never overwritten by uploads.', '"Add an Etsy sale by hand" adds one. Tick "This is a yearly summary…" to enter a whole year at once until you upload that year\'s statements.'], go: ['money'] },

  // Settings
  { id: 'colors', area: 'Settings', title: 'Filament colors (add, rename, price per gram, photos)', keys: 'colors filament add color special rate price per gram photo out of stock',
    steps: ['Settings > Filament & colors.', '"Add a color", type its name (the swatch color is guessed from the name), and optionally a price per gram, a real-life photo, a link and a description.', 'Tap Save at the bottom.'], go: ['settings', 'colors'] },
  { id: 'stock', area: 'Settings', title: 'Filament stock on hand', keys: 'stock inventory grams roll low running out hidden',
    steps: ['Settings > Filament & colors > Stock on hand.', 'Type how many grams you have, or tap "+ 1 kg roll". Set "Warn me at" for each color.', 'Grams come off when printing is done. A color at 0 g is hidden from customers until you add more.'], go: ['settings', 'colors'] },
  { id: 'prices', area: 'Settings', title: 'Prices and rules', keys: 'prices rules base fee per minute per gram deposit percent shipping deposit logo price venmo username extra colors multi-color surcharge etsy price list fees raise prices',
    steps: ['Settings > Prices & rules.', 'Change the base fee, print time and material rates, deposit %, shipping deposit, logo price, the extra colors charge (how many colors are included and the $ per print for more), Venmo username and reminder timing.', 'Sent quotes keep the prices they were sent with.', 'Below the boxes, the Etsy price list shows every design and add-on with the Etsy price that keeps your site price after Etsy fees (black or white, color and special filament listed apart). Change the Etsy fee boxes there if Etsy changes its fees. "Copy this list" copies it.'], go: ['settings', 'prices'] },
  { id: 'emails', area: 'Settings', title: 'Change the wording of any email', keys: 'emails wording templates text placeholders',
    steps: ['Settings > Emails.', 'Pick an email and change its subject or text. Words in {curly brackets} are filled in for each order.', 'Save. To change one email just once, edit it in the pop-up when you send it instead.'], go: ['settings', 'emails'] },
  { id: 'wording', area: 'Settings', title: 'Site wording, FAQ and what customers see', keys: 'wording site text faq show hide features about links how it works material note',
    steps: ['Settings > About, links & reviews: your about text, photo, Messenger and Etsy links.', 'Settings > Wording & FAQ: the words on the site, the site text and the FAQ. Site text can be saved as a draft until you make it live.', 'Settings > FAQ: questions and answers. Settings > Show / hide: switch parts of the site on or off.'], go: ['settings', 'text'] },
  { id: 'vacation', area: 'Settings', title: 'Vacation mode', keys: 'vacation away closed holiday pause',
    steps: ['Settings > Show / hide & vacation: turn vacation on, set the date you\'re back and an optional message.', 'Customers see a notice and the emails mention it.'], go: ['settings', 'vacation'] },
  { id: 'reviews', area: 'Settings', title: 'Approve customer reviews', keys: 'reviews approve stars half star photos testimonials',
    steps: ['Customers get a review link about a week after shipping (or send it yourself with "Send an email now").', 'Settings > About, links & reviews: "Approve and show" puts a review on the site.', 'On any review, tap "Add photos" to upload pictures (up to 4) that a customer sent you, or "Remove" under a photo to take it off. Tap Save to keep the changes.'], go: ['settings', 'reviews'] },

  // Behind the scenes
  { id: 'sql', area: 'Behind the scenes', title: 'When asked to "run the SQL" in Supabase', keys: 'sql supabase database setup run owner-tools',
    steps: ['Some new features need a one-time database update. Claude will tell you which file.', 'Open the Supabase SQL editor: https://supabase.com/dashboard/project/xpssamjjyarajtwtrwqx/sql/new', 'Paste the file\'s contents and tap Run. It\'s safe to run again.'] },
  { id: 'backup', area: 'Behind the scenes', title: 'Backups and the email robot', keys: 'backup drive google apps script email robot emails not sent',
    steps: ['A backup of your orders and settings goes to your Google Drive every week.', 'Emails are sent by a Google Apps Script that picks up site changes about every 15 to 20 minutes. If something goes wrong it emails you.'] }
];

function ownerWikiNotes() { const d = (state.ownerPrivate && state.ownerPrivate.wiki) || {}; return Array.isArray(d.entries) ? d.entries : []; }
function wikiEntries() {
  return ownerWikiNotes().map(n => ({ id: 'mine-' + n.id, mine: n.id, area: 'My notes', title: n.title, keys: '', steps: String(n.text || '').split(/\n+/).filter(Boolean) })).concat(OWNER_WIKI);
}
function wikiMatches(e, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${e.title} ${e.area} ${e.keys} ${e.steps.join(' ')}`.toLowerCase();
  return words.every(w => hay.includes(w));
}
function wikiGo(tab, sub) {
  if (tab === 'password') { state.settingsTab = 'password'; setOwnerTab('settings'); window.scrollTo(0, 0); return; }
  if (sub) state.settingsTab = sub;
  setOwnerTab(tab);
  window.scrollTo(0, 0);
}
// Owner quick find: a search box under the menu that lists the pages matching what you type, each a button that goes there.
function quickFindList(q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const score = e => {
    const title = `${e.title} ${e.area}`.toLowerCase(), keys = String(e.keys || '').toLowerCase();
    return words.reduce((s, w) => s + (title.includes(w) ? 3 : keys.includes(w) ? 2 : 1), 0);
  };
  return wikiEntries().filter(e => wikiMatches(e, q)).sort((a, b) => score(b) - score(a)).slice(0, 7);
}
function renderQuickResults(q) {
  if (!String(q || '').trim()) return '';
  const list = quickFindList(q);
  if (!list.length) return `<p class="field-help">Nothing found for "${esc(q)}". Try other words, like "deposit", "stock" or "price".</p>`;
  return `<ul class="quick-results">${list.map(e => `<li><button type="button" class="quick-hit" onclick="quickGo('${esc(e.id)}')"><strong>${esc(e.title)}</strong><span>${esc(e.area)}${e.go ? '' : ' (opens Help)'}</span></button></li>`).join('')}</ul>`;
}
function quickFind(v) {
  state.quickQuery = v;
  const box = document.getElementById('quick-results');
  if (box) box.innerHTML = renderQuickResults(v);
}
function quickGo(id) {
  const e = wikiEntries().find(x => x.id === id);
  state.quickQuery = '';
  if (!e) { render(); return; }
  if (e.go) { wikiGo(e.go[0], e.go[1] || ''); return; }
  state.wikiOpen = e.id; state.wikiQuery = '';
  setOwnerTab('help');
}
function renderQuickFind() {
  const q = state.quickQuery || '';
  return `<div class="quick-find" role="search"><label for="quick-find" class="sr-only">Find a page or setting</label>
    <input type="search" id="quick-find" placeholder="Find a page or setting (try: deposit, stock, sale)" autocomplete="off" value="${esc(q)}" oninput="quickFind(this.value)" />
    <div id="quick-results" role="region" aria-live="polite">${renderQuickResults(q)}</div></div>`;
}
function renderWikiResults() {
  const q = state.wikiQuery || '';
  const list = wikiEntries().filter(e => wikiMatches(e, q));
  if (!list.length) return `<p class="field-help">Nothing matches "${esc(q)}". Try fewer or different words, like "deposit", "etsy" or "stock".</p>`;
  const areas = [...new Set(list.map(e => e.area))];
  return `${q ? `<p class="field-help" role="status">${list.length} match${list.length === 1 ? '' : 'es'}</p>` : ''}
    ${areas.map(a => `<h3 class="wiki-area">${esc(a)}</h3>${list.filter(e => e.area === a).map(e => `<details class="wiki-entry" id="wiki-${esc(e.id)}"${q || state.wikiOpen === e.id ? ' open' : ''}>
      <summary>${esc(e.title)}</summary>
      <ol class="wiki-steps">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <div class="money-controls">
        ${e.go ? `<button type="button" class="btn-sm" onclick="wikiGo('${esc(e.go[0])}', '${esc(e.go[1] || '')}')">Take me there</button>` : ''}
        ${e.mine ? `<button type="button" class="btn-sm" onclick="state.wikiEdit = '${esc(e.mine)}'; render(); document.getElementById('wiki-note-title')?.focus();">Edit</button>
          <button type="button" class="btn-sm danger" onclick="removeWikiNote('${esc(e.mine)}')">Delete</button>` : ''}
      </div></details>`).join('')}`).join('')}`;
}
function renderWikiPage() {
  const editing = state.wikiEdit !== undefined && state.wikiEdit !== null;
  const note = editing ? ownerWikiNotes().find(n => n.id === state.wikiEdit) || { title: '', text: '' } : null;
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg></div>
        <div><h2 class="section-title">Help</h2><div class="section-sub">How to do everything in owner mode. Search by any word.</div></div>
      </div>
    </div>
    <div class="card wiki-card">
      <div class="field"><label for="wiki-q">Search help</label>
        <input type="search" id="wiki-q" value="${esc(state.wikiQuery || '')}" placeholder="e.g. deposit, refund, etsy, stock, email" autocomplete="off"
          oninput="state.wikiQuery = this.value; const r = document.getElementById('wiki-results'); if (r) r.innerHTML = renderWikiResults();" /></div>
      <div id="wiki-results">${renderWikiResults()}</div>
    </div>
    <div class="card" id="wiki-mine">
      <h3 class="card-title">${editing && state.wikiEdit ? 'Edit your note' : 'Your own notes'}</h3>
      <p class="field-help" style="margin-top:0;">Write down your own how-tos (supplier details, printer settings, packing steps). They show under "My notes" and come up in the search.</p>
      ${editing ? `<div class="field"><label for="wiki-note-title">Title</label><input type="text" id="wiki-note-title" maxlength="120" value="${esc(note.title)}" /></div>
        <div class="field"><label for="wiki-note-text">Steps or notes (one per line)</label><textarea id="wiki-note-text" rows="6" maxlength="4000">${esc(note.text)}</textarea></div>
        <div class="money-controls"><button type="button" class="btn-sm" id="wiki-note-save" onclick="saveWikiNote()">Save note</button>
          <button type="button" class="btn-sm" onclick="state.wikiEdit = null; render();">Cancel</button></div>`
      : `<button type="button" class="btn-sm" id="wiki-note-add" onclick="state.wikiEdit = ''; render(); document.getElementById('wiki-note-title')?.focus();">+ Add a note</button>`}
      <div class="alert error" id="wiki-err"></div>
    </div>`;
}
async function writeWikiNotes(entries) {
  state.ownerPrivate = { ...(state.ownerPrivate || {}), wiki: { ...((state.ownerPrivate && state.ownerPrivate.wiki) || {}), entries } };
  try { await saveOwnerPrivate('wiki'); return true; }
  catch (e) { showAlert('wiki-err', "Couldn't save. Check you're logged in, and that supabase/owner-tools.sql has been run.", 'error'); return false; }
}
async function saveWikiNote() {
  const title = String((document.getElementById('wiki-note-title') || {}).value || '').trim().slice(0, 120);
  const text = String((document.getElementById('wiki-note-text') || {}).value || '').trim().slice(0, 4000);
  if (!title || !text) { showAlert('wiki-err', 'Give the note a title and some text.', 'error'); return; }
  const id = state.wikiEdit || settingsId();
  const list = ownerWikiNotes();
  const next = list.some(n => n.id === id) ? list.map(n => (n.id === id ? { id, title, text } : n)) : [{ id, title, text }].concat(list);
  if (await writeWikiNotes(next.slice(0, 200))) { state.wikiEdit = null; state.wikiOpen = 'mine-' + id; render(); }
}
async function removeWikiNote(id) {
  if (!confirm('Delete this note?')) return;
  if (await writeWikiNotes(ownerWikiNotes().filter(n => n.id !== id))) render();
}

// ── INSTALL AS AN APP ─────────────────────────────────────────────────────
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}

// ── OWNER: EDIT A REQUEST ─────────────────────────────────────────────────
// While reviewing a request the owner can change anything the customer sent (name, email, items, colors,
// special orders, notes), set their own price per item, and add charges with their own labels. Customers
// see only the label and amount of a charge. Works on a copy until Save, so Cancel throws it away.
function startOwnerEdit(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  state.ownerEdit = { id, draft: JSON.parse(JSON.stringify(b)) };
  state.openConversation = id;
  if (!state.galleryLoaded) loadGallery().then(render);
  render();
  (document.getElementById(`conv-${id}`) || document.getElementById(`order-${id}`))?.scrollIntoView({ block: 'start' });
}
function cancelOwnerEdit() { state.ownerEdit = null; render(); }
function oeDraft() { return state.ownerEdit && state.ownerEdit.draft; }
function oeItem(i) { const d = oeDraft(); return d && d.items[i]; }

// Text boxes save as you type without redrawing (so the keyboard stays open); choices redraw.
function oeSet(field, value) { const d = oeDraft(); if (d) d[field] = value; }
function oeItemSet(i, field, value, redraw) {
  const it = oeItem(i);
  if (!it) return;
  it[field] = value;
  if (redraw) render(); else updateOeEstimate(i);
}
// Print time is typed as hours and minutes, like everywhere else on the site; the item keeps the total minutes.
function oeTime(i) {
  const it = oeItem(i);
  if (!it) return;
  const h = (document.getElementById(`oe-hours-${i}`) || { value: '' }).value;
  const m = (document.getElementById(`oe-minutes-${i}`) || { value: '' }).value;
  it.minutes = totalPrintMinutes(h, m);
  updateOeEstimate(i);
}
function oeMode(i, mode) {
  const it = oeItem(i);
  if (!it) return;
  it.mode = mode;
  if (mode !== 'gallery') { it.galleryId = ''; it.setPrice = null; }
  render();
}
function oeDesign(i, galleryId) {
  const it = oeItem(i);
  const g = state.gallery.find(x => x.id === galleryId);
  if (!it) return;
  it.galleryId = g ? g.id : '';
  if (g) { it.name = g.title || it.name; it.previewImage = (g.photos || [])[0] || it.previewImage; }
  render();
}
// Value: a color id, 'black'/'white' (no colors set up), or 'special_order'.
function oeColor(i, value) {
  const it = oeItem(i);
  if (!it) return;
  const c = state.settings.colors.find(x => x.id === value);
  if (c) { it.colorId = c.id; it.color = c.name; it.filType = c.special ? 'special' : 'color'; }
  else { it.colorId = ''; it.color = ''; it.filType = ['black', 'white'].includes(value) ? value : 'special_order'; }
  if (it.filType !== 'special_order') { it.useLeftover = false; it.leftoverFrom = ''; }
  render();
}
function oeRolls() {
  const d = oeDraft();
  return d ? leftoverRolls(state.batches, d.id, currentRules()).filter(r => r.email === colorKey(d.clientEmail)) : [];
}
function oeLeftover(i, value) {
  const it = oeItem(i);
  if (!it) return;
  const roll = oeRolls().find(r => r.orderId + '|' + r.key === value);
  it.useLeftover = !!roll;
  it.leftoverFrom = roll ? roll.orderId : '';
  if (roll) it.specialColor = roll.color;
  render();
}
function oeColorChoices() {
  const colors = [...state.settings.colors].sort(byName);
  return colors.length
    ? colors.map(c => ({ value: c.id, name: c.name + (c.outOfStock ? ' (out of stock)' : ''), part: { name: c.name, filType: c.special ? 'special' : 'color', colorId: c.id } }))
    : ['black', 'white'].map(f => ({ value: f, name: FIL_LABEL[f], part: { name: FIL_LABEL[f], filType: f, colorId: '' } }));
}
function oeAddExtra(i, value) {
  const it = oeItem(i);
  if (!it || !value) return;
  const roll = oeRolls().find(r => 'roll|' + r.orderId + '|' + r.key === value);
  const choice = oeColorChoices().find(c => c.value === value);
  const part = roll ? { name: roll.color, filType: 'leftover', colorId: '', leftoverFrom: roll.orderId } : choice && { ...choice.part, leftoverFrom: '' };
  if (part && !(it.extraColors || []).some(p => sameColorPart(p, part))) it.extraColors = [...(it.extraColors || []), part];
  render();
}
function oeRemoveExtra(i, j) { const it = oeItem(i); if (it) { it.extraColors.splice(j, 1); render(); } }
function oeAddItem() { const d = oeDraft(); if (d) { d.items.push({ ...blankItem(), mode: 'idea' }); render(); } }
function oeRemoveItem(i) {
  const d = oeDraft();
  if (!d || d.items.length < 2) return;
  if (!confirm(`Remove item ${i + 1} (${d.items[i].name || 'Unnamed'}) from this request?`)) return;
  d.items.splice(i, 1);
  render();
}
function oeCharge(j, field, value) { const d = oeDraft(); if (d && d.extraCharges[j]) d.extraCharges[j][field] = value; }
function oeAddCharge() { const d = oeDraft(); if (d) { d.extraCharges = [...(d.extraCharges || []), { label: 'Special costs', amount: '' }]; render(); } }
function oeRemoveCharge(j) { const d = oeDraft(); if (d) { d.extraCharges.splice(j, 1); render(); } }

function renderOwnerEditItem(it, i, count) {
  const mode = inferMode(it);
  const choices = oeColorChoices();
  const current = it.filType === 'special_order' ? 'special_order' : (it.colorId || (choices.find(c => c.value === it.filType) || {}).value || '');
  const rolls = oeRolls();
  const extras = it.extraColors || [];
  const main = itemParts(it)[0];
  const extraChoices = [...choices.filter(c => !sameColorPart(c.part, main)),
    ...rolls.map(r => ({ value: 'roll|' + r.orderId + '|' + r.key, name: `${r.color} (their leftover roll, ${r.left.toFixed(0)} g left)`, part: { name: r.color, filType: 'leftover', leftoverFrom: r.orderId } }))]
    .filter(c => !extras.some(p => sameColorPart(p, c.part)));
  const designs = [...state.gallery].sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
  const own = it.ownerPrice === null || it.ownerPrice === undefined ? '' : it.ownerPrice;
  return `<fieldset class="owner-edit-item">
    <legend>Item ${i + 1}</legend>
    <div class="field">
      <label for="oe-mode-${i}">Type</label>
      <select id="oe-mode-${i}" onchange="oeMode(${i}, this.value)">
        <option value="gallery" ${mode === 'gallery' ? 'selected' : ''}>Something from my past work</option>
        <option value="link" ${mode === 'link' ? 'selected' : ''}>Model link</option>
        <option value="idea" ${mode === 'idea' ? 'selected' : ''}>Custom design / idea</option>
      </select>
    </div>
    ${mode === 'gallery' ? `<div class="field">
      <label for="oe-design-${i}">Design</label>
      <select id="oe-design-${i}" onchange="oeDesign(${i}, this.value)">
        <option value="">${state.galleryLoaded ? 'Pick a design' : 'Loading designs...'}</option>
        ${designs.map(g => `<option value="${esc(g.id)}" ${g.id === it.galleryId ? 'selected' : ''}>${esc(g.title || 'Untitled')}${g.price > 0 ? ` ($${Number(g.price).toFixed(2)} set price)` : ''}</option>`).join('')}
      </select>
    </div>` : ''}
    <div class="field">
      <label for="oe-name-${i}">Name</label>
      <input type="text" id="oe-name-${i}" value="${esc(it.name || '')}" maxlength="200" oninput="oeItemSet(${i}, 'name', this.value)" />
    </div>
    <div class="field">
      <label for="oe-link-${i}">Link</label>
      <input type="text" id="oe-link-${i}" value="${esc(it.link || '')}" maxlength="500" placeholder="Optional" oninput="oeItemSet(${i}, 'link', this.value)" />
    </div>
    <div class="field">
      <label for="oe-notes-${i}">Notes</label>
      <textarea id="oe-notes-${i}" oninput="oeItemSet(${i}, 'notes', this.value)">${esc(it.notes || '')}</textarea>
    </div>
    <div class="row2">
      <div class="field">
        <label for="oe-qty-${i}">Quantity</label>
        <input type="number" id="oe-qty-${i}" value="${esc(it.qty || 1)}" min="1" max="999" step="1" oninput="oeItemSet(${i}, 'qty', this.value)" />
      </div>
      <div class="field">
        <label for="oe-grams-${i}">${extras.length ? `Grams: ${esc(main.name || 'first color')}` : 'Grams'} (optional)</label>
        <input type="number" id="oe-grams-${i}" value="${esc(it.grams || '')}" min="0" step="0.1" oninput="oeItemSet(${i}, 'grams', this.value)" />
      </div>
    </div>
    <div class="row2" style="max-width:340px;">
      <div class="field">
        <label for="oe-hours-${i}">Print time: hours (optional)</label>
        <input type="number" id="oe-hours-${i}" value="${esc(hoursFromMinutes(it.minutes || it.knownMinutes))}" min="0" step="1" oninput="oeTime(${i})" />
      </div>
      <div class="field">
        <label for="oe-minutes-${i}">Minutes</label>
        <input type="number" id="oe-minutes-${i}" value="${esc(minuteRemainder(it.minutes || it.knownMinutes))}" min="0" max="59" step="1" oninput="oeTime(${i})" />
      </div>
    </div>
    ${(it.designParts || []).length ? renderOePartColors(it, i) : `<div class="field">
      <label for="oe-color-${i}">Color</label>
      <select id="oe-color-${i}" onchange="oeColor(${i}, this.value)">
        ${choices.map(c => `<option value="${esc(c.value)}" ${c.value === current ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        <option value="special_order" ${current === 'special_order' ? 'selected' : ''}>Special order (color or material I don't carry)</option>
      </select>
    </div>
    ${it.filType === 'special_order' ? `<div class="special-order">
      <div class="field">
        <label for="oe-special-${i}">Special order color and material</label>
        <input type="text" id="oe-special-${i}" value="${esc(it.specialColor || '')}" maxlength="60" placeholder="e.g. Red TPU" oninput="oeItemSet(${i}, 'specialColor', this.value)" ${it.useLeftover ? 'readonly' : ''} />
      </div>
      <div class="field" style="margin-bottom:0;">
        <label for="oe-roll-${i}">Roll</label>
        <select id="oe-roll-${i}" onchange="oeLeftover(${i}, this.value)">
          <option value="">Buy a new roll</option>
          ${rolls.map(r => `<option value="${esc(r.orderId + '|' + r.key)}" ${it.useLeftover && it.leftoverFrom === r.orderId && colorKey(it.specialColor) === r.key ? 'selected' : ''}>Their leftover ${esc(r.color)} roll (${r.left.toFixed(0)} g left, until ${esc(fmtShortDate(r.expiresAt))})</option>`).join('')}
          ${it.useLeftover && !rolls.some(r => r.orderId === it.leftoverFrom && r.key === colorKey(it.specialColor)) ? `<option value="keep" selected>Their leftover ${esc(it.specialColor)} roll (not found)</option>` : ''}
        </select>
      </div>
    </div>` : ''}
    <div class="field">
      <div class="owner-order-summary-label">Extra colors (multi-color print)</div>
      ${extras.length ? `<ul class="owner-edit-extras">${extras.map((p, j) => `<li>${esc(p.name)}${p.filType === 'leftover' ? ' (leftover roll)' : ''}
        <button type="button" class="btn-sm" onclick="oeRemoveExtra(${i}, ${j})" aria-label="Remove ${esc(p.name)} from item ${i + 1}">Remove</button></li>`).join('')}</ul>` : '<div class="field-help">None</div>'}
      ${extraChoices.length ? `<label for="oe-extra-${i}" class="sr-only">Add a color to item ${i + 1}</label>
      <select id="oe-extra-${i}" onchange="oeAddExtra(${i}, this.value)">
        <option value="">+ Add a color</option>
        ${extraChoices.map(c => `<option value="${esc(c.value)}">${esc(c.name)}</option>`).join('')}
      </select>` : ''}
    </div>`}
    ${extras.length ? `<div class="field">
      <div class="owner-order-summary-label">Grams for each color (one print)</div>
      <div class="row2">
        ${extras.map((p, j) => `<div class="field" style="margin-bottom:0;"><label for="oe-extra-grams-${i}-${j}">${esc(p.name)} (g)</label>
          <input type="number" id="oe-extra-grams-${i}-${j}" value="${esc(p.grams || '')}" min="0" step="0.1" placeholder="Blank = split evenly" oninput="oeExtraGrams(${i}, ${j}, this.value)" /></div>`).join('')}
      </div>
      <div class="field-help">The Grams box above is then the first color's (${esc(main.name || 'main color')}). Leave these blank to split the Grams box evenly.</div>
    </div>` : ''}
    <div class="field">
      <label for="oe-price-${i}">Your price per print ($)</label>
      <input type="number" id="oe-price-${i}" value="${esc(own)}" min="0" step="0.01" placeholder="Blank = calculate from time and grams" oninput="oeItemSet(${i}, 'ownerPrice', this.value)" />
      <div class="field-help">Optional. Replaces the calculated price for this item. The customer sees only the price.</div>
    </div>
    <div class="price-preview-box" id="oe-est-${i}" aria-live="polite">${renderOeEstimate(it)}</div>
    ${count > 1 ? `<button type="button" class="btn-sm danger" onclick="oeRemoveItem(${i})">Remove item ${i + 1}</button>` : ''}
  </fieldset>`;
}

function renderOwnerEditForm(b) {
  const d = state.ownerEdit.draft;
  const charges = d.extraCharges || [];
  return `<div class="owner-edit" id="owner-edit-${b.id}">
    <div class="card-title">Edit request</div>
    <div class="field-help" style="margin-bottom:10px;">Change anything, then Save. The customer isn't emailed until you send the quote.</div>
    <div class="row2">
      <div class="field">
        <label for="oe-client-name">Customer name</label>
        <input type="text" id="oe-client-name" value="${esc(d.clientName || '')}" maxlength="120" oninput="oeSet('clientName', this.value)" />
      </div>
      <div class="field">
        <label for="oe-client-email">Customer email</label>
        <input type="email" id="oe-client-email" value="${esc(d.clientEmail || '')}" maxlength="200" oninput="oeSet('clientEmail', this.value)" />
      </div>
    </div>
    ${d.items.map((it, i) => renderOwnerEditItem(it, i, d.items.length)).join('')}
    <button type="button" class="btn-sm" onclick="oeAddItem()">+ Add an item</button>
    <fieldset class="owner-edit-item">
      <legend>Added charges</legend>
      <div class="field-help" style="margin-bottom:8px;">Any amount you decide, with your own label (e.g. "Special costs"). The customer sees only the label and amount.</div>
      ${charges.map((c, j) => `<div class="row2 owner-edit-charge">
        <div class="field">
          <label for="oe-charge-label-${j}">Label</label>
          <input type="text" id="oe-charge-label-${j}" value="${esc(c.label || '')}" maxlength="60" oninput="oeCharge(${j}, 'label', this.value)" />
        </div>
        <div class="field">
          <label for="oe-charge-amount-${j}">Amount ($)</label>
          <input type="number" id="oe-charge-amount-${j}" value="${esc(c.amount ?? '')}" min="0" step="0.01" oninput="oeCharge(${j}, 'amount', this.value)" />
        </div>
        <button type="button" class="btn-sm" onclick="oeRemoveCharge(${j})" aria-label="Remove charge ${j + 1}">Remove</button>
      </div>`).join('')}
      ${charges.length < 10 ? `<button type="button" class="btn-sm" onclick="oeAddCharge()">+ Add a charge</button>` : ''}
    </fieldset>
    <div class="alert error" id="owner-edit-err"></div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">
      <button class="btn-primary" id="owner-edit-save" onclick="saveOwnerEdit()">Save changes</button>
      <button class="btn-secondary" onclick="cancelOwnerEdit()">Close</button>
    </div>
  </div>`;
}

// Read-only list of an order's added charges and per-item prices, under its items on the owner card.
function renderOwnerCharges(b) {
  const charges = extraCharges(b);
  if (!charges.length) return '';
  return `<div class="owner-charges">${charges.map(c => `<div class="sub-item"><div style="display:flex;justify-content:space-between;gap:8px;">
    <div class="sub-item-name">${esc(c.label)} <span class="field-help">(added by you)</span></div><div class="sub-item-price">$${c.amount.toFixed(2)}</div></div></div>`).join('')}</div>`;
}

async function saveOwnerEdit() {
  const d = oeDraft();
  if (!d) return;
  const err = msg => showAlert('owner-edit-err', msg, 'error');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.clientEmail || '').trim())) return err('Enter a valid customer email.');
  for (let i = 0; i < d.items.length; i++) {
    const it = d.items[i];
    if (inferMode(it) === 'gallery' && !it.galleryId) return err(`Item ${i + 1}: pick a design, or change its type.`);
    if (it.filType === 'special_order' && !String(it.specialColor || '').trim()) return err(`Item ${i + 1}: say which special order color and material.`);
    const own = it.ownerPrice;
    if (own !== '' && own !== null && own !== undefined && !(Number(own) >= 0)) return err(`Item ${i + 1}: your price must be 0 or more, or blank.`);
    it.ownerPrice = own === '' || own === undefined ? null : own === null ? null : Math.round(Number(own) * 100) / 100;
    it.qty = Math.max(1, parseInt(it.qty, 10) || 1);
    it.grams = Number(it.grams) > 0 ? Number(it.grams) : null;
    it.minutes = Number(it.minutes) > 0 ? Math.round(Number(it.minutes)) : null;
  }
  for (const c of d.extraCharges || []) {
    if (c.amount !== '' && !(Number(c.amount) >= 0)) return err('Each charge amount must be 0 or more.');
  }
  d.clientEmail = String(d.clientEmail).trim();
  d.clientName = String(d.clientName || '').trim();
  d.extraCharges = (d.extraCharges || []).filter(c => Number(c.amount) > 0)
    .map(c => ({ label: String(c.label || '').trim() || 'Special costs', amount: Math.round(Number(c.amount) * 100) / 100 }));
  if (d.items.some(it => it.galleryId) && !state.galleryLoaded) await loadGallery();
  d.items.forEach(it => { it.setPrice = ownerSetPrice(it); it.designFee = ownerDesignFee(it); });
  d.ownerEditedAt = new Date().toISOString();
  const btn = document.getElementById('owner-edit-save');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  const clean = normalizeBatch(d);
  if (!(await upsertBatch(clean))) { if (btn) { btn.disabled = false; btn.textContent = 'Save changes'; } return; }
  state.batches = state.batches.map(x => x.id === clean.id ? clean : x);
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  softNote('Saved. You can keep working.');
}

// ── OWNER CALCULATOR: MORE THAN ONE COLOR ─────────────────────────────────
// The calculator can price a print in several colors, each with its own grams and its own rate.
// Choices: the colors in Site Settings (by id), plus the plain filament types.
function calcChoices() {
  return [...state.settings.colors].sort(byName).map(c => ({ value: c.id, name: c.name, part: { name: c.name, filType: c.special ? 'special' : 'color', colorId: c.id } }))
    .concat(['black', 'white', 'color', 'special'].map(f => ({ generic: true, value: f, name: FIL_LABEL[f] + (state.settings.colors.length ? ' (no specific color)' : ''), part: { name: FIL_LABEL[f], filType: f, colorId: '' } })));
}
// With your own colors set up, the built-in "Black"/"White" are the same as your Black and White colors.
function calcResolve(value) {
  if (!state.settings.colors.length || !['black', 'white'].includes(value)) return value;
  const c = state.settings.colors.find(x => String(x.name).trim().toLowerCase() === value);
  return c ? c.id : value;
}
function calcPart(value) {
  const c = calcChoices().find(x => x.value === calcResolve(value));
  return c ? c.part : { name: 'White', filType: 'white', colorId: '' };
}
// The built-in "(no specific color)" choices only show when you have no colors set up, or an older saved item uses one.
function calcColorOptions(selected) {
  const sel = calcResolve(selected), own = state.settings.colors.length > 0;
  return calcChoices().filter(c => !own || !c.generic || (c.value === sel && !state.settings.colors.some(x => x.id === c.value))).map(c => `<option value="${esc(c.value)}" ${c.value === sel && (!c.generic || !state.settings.colors.some(x => x.id === c.value)) ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
}
// The calculator as an item, so it's priced exactly like an order.
function calcItem(calc) {
  const main = calcPart(calc.color || calc.filType);
  return { filType: main.filType, colorId: main.colorId, color: main.colorId ? main.name : '',
    extraColors: (calc.extras || []).map(x => ({ ...calcPart(x.color), grams: Number(x.grams) > 0 ? Number(x.grams) : null })) };
}
function setCalcColor(value) {
  const calc = state.ownerCalculator;
  calc.color = state.settings.colors.some(c => c.id === value) ? value : '';
  updateOwnerCalculatorField('filType', calcPart(value).filType);
}
function renderCalcExtras(calc) {
  calc.extras = calc.extras || [];
  return `<div class="calc-extras">
    ${calc.extras.map((x, j) => `<div class="row2 calc-extra-row">
      <div class="field"><label for="calc-extra-color-${j}">Color ${j + 2}</label>
        <select id="calc-extra-color-${j}" onchange="state.ownerCalculator.extras[${j}].color = this.value; updateOwnerCalculatorField('extras', state.ownerCalculator.extras)">${calcColorOptions(x.color)}</select></div>
      <div class="field"><label for="calc-extra-grams-${j}">Filament (g), color ${j + 2}</label>
        <input type="number" id="calc-extra-grams-${j}" value="${esc(x.grams || '')}" min="0" step="0.1" oninput="state.ownerCalculator.extras[${j}].grams = this.value; updateOwnerCalculatorField('extras', state.ownerCalculator.extras)" /></div>
      <button type="button" class="btn-sm" onclick="state.ownerCalculator.extras.splice(${j}, 1); render();" aria-label="Remove color ${j + 2}">Remove</button>
    </div>`).join('')}
    ${calc.extras.length < 8 ? `<button type="button" class="btn-sm" id="calc-add-color" onclick="state.ownerCalculator.extras.push({ color: calcChoices()[0].value, grams: '' }); render();">+ Add another color</button>` : ''}
  </div>`;
}

// ── DESIGN PARTS: A COLOR FOR EACH PART ───────────────────────────────────
// A past-work design can list its parts (name, grams per print, photo). Customers pick a color for each
// part; parts in the same color are grouped into the item's colors (main color + extraColors with grams),
// so pricing, stock, rolls and emails work as for any multi-color print.
function cleanDesignParts(list, withChoice) {
  return (Array.isArray(list) ? list : []).slice(0, 20).map((p, n) => {
    const part = {
      id: /^[A-Za-z0-9_-]{1,40}$/.test(String(p && p.id)) ? p.id : `p${n + 1}`,
      name: cleanText(p && p.name, 80).trim(),
      grams: Number(p && p.grams) > 0 && Number(p.grams) <= 100000 ? Math.round(Number(p.grams) * 10) / 10 : null,
      photo: safeImageUrl(p && p.photo),
      swap: cleanText(p && p.swap, 40).trim(),   // parts sharing a swap name replace each other: the customer picks exactly one
      optional: !!(p && (p.optional || cleanText(p.swap, 40).trim())),   // an add-on the customer can choose; otherwise always included
      group: cleanText(p && p.group, 40).trim(),   // parts with the same group share one color choice
      price: p && (p.optional || p.swap) && Number(p.price) > 0 && Number(p.price) <= 100000 ? Math.round(Number(p.price) * 100) / 100 : null,
      defaultColor: /^[a-z0-9-]{1,40}$/.test(String(p && p.defaultColor)) ? p.defaultColor : '',   // owner's starting color (id or black/white)
      allowed: [...new Set((Array.isArray(p && p.allowed) ? p.allowed : []).map(String).filter(k => /^[a-z0-9-]{1,40}$/.test(k)))].slice(0, 60),   // only these colors are offered (empty = every color)
      minutes: Number(p && p.minutes) > 0 && Number(p.minutes) <= 100000 ? Math.round(Number(p.minutes)) : null   // this part's print time (owner only; it adds into the total)
    };
    if (withChoice) {
      part.colorId = /^[a-z0-9-]{1,40}$/.test(String(p && p.colorId)) ? p.colorId : '';
      part.include = !part.optional || !!(p && p.include);
    }
    return part;
  }).filter(p => p.name);
}

// Choices for a part: in-stock colors (or Black and White with no colors set up), keyed by color id or type.
function partColorChoices(gid) { return stockedColors(gid).map(c => ({ ...c, key: c.colorId || c.filType })); }

// "Only offer these colors": a part's `allowed` list (color ids). Parts in one group share a choice, so a group offers
// only the colors every limited member allows (if that leaves nothing, no limit applies).
function partAllowed(parts, p, merge) {
  const g = partGroup(p, merge);
  const lists = (g ? parts.filter(q => partGroup(q, merge) === g) : [p]).map(q => q.allowed || []).filter(l => l.length);
  if (!lists.length) return null;
  const keys = lists[0].filter(k => lists.every(l => l.includes(k)));
  return keys.length ? keys : null;
}
function partChoicesFor(parts, p, merge, choices) {
  const keys = partAllowed(parts, p, merge);
  const some = keys ? choices.filter(c => keys.includes(c.key)) : choices;
  return some.length ? some : choices;
}
// `choices` defaults to the customer's in-stock colors; the owner's edit form passes all colors.
// Parts with the same color group share one color: the first one on show leads and the others follow it.
// An edition can merge a group into another (Two-Tone: the drawers follow the accent color), `merge` = { group: into }.
function partGroup(p, merge) { return p && p.group ? ((merge && merge[p.group]) || p.group) : ''; }
function partLead(parts, k, merge) {
  const p = parts[k];
  if (!p || !p.group) return k;
  const g = partGroup(p, merge);
  const at = parts.findIndex(q => partGroup(q, merge) === g && (!q.optional || q.include));
  return at < 0 ? k : at;
}
function syncGroupColors(parts, merge) {
  parts.forEach((p, k) => { if (p.group) { const lead = partLead(parts, k, merge); if (lead !== k && parts[lead].colorId) p.colorId = parts[lead].colorId; } });
}
// Parts with the same `swap` name replace each other: exactly one of them is included (the first, until another is picked).
function swapDefaults(parts) {
  const seen = {};
  (parts || []).forEach(p => { if (p.swap) (seen[p.swap] = seen[p.swap] || []).push(p); });
  Object.values(seen).forEach(list => {
    const on = list.filter(p => p.include);
    list.forEach(p => { p.include = on.length ? p === on[0] : p === list[0]; });
  });
}
function swapPick(parts, part) {
  (parts || []).forEach(p => { if (p.swap && p.swap === part.swap) p.include = p === part; });
}
function applyPartColors(item, choicesIn) {
  if (!(item.designParts || []).length) return;
  swapDefaults(item.designParts);
  syncGroupColors(item.designParts, item.groupMerge);
  const n = Math.max(1, Number(item.versionCount) || 1);   // a version with several of the main item (the double version)
  // Add-on parts count only when the customer chose them; a design with a set price adds their prices.
  const addOns = item.designParts.filter(p => p.optional && p.include);
  if (item.basePrice > 0) item.setPrice = (item.basePrice + addOns.reduce((s, p) => s + (p.price || 0), 0)) * n;
  const partMin = item.designParts.filter(p => p.include !== false).reduce((s, p) => s + (Number(p.minutes) || 0), 0);   // every part's own print time is part of the total
  if (item.baseMinutes > 0 || partMin > 0) item.knownMinutes = ((item.baseMinutes || 0) + partMin) * n;
  const parts = item.designParts.filter(p => p.include !== false);
  if (!parts.length) { item.extraColors = []; item.mainParts = ''; return; }
  const choices = choicesIn || partColorChoices(item.galleryId);
  // A part with no color (or one that's out of stock now) gets White, else the first regular color.
  const fallback = defaultColor(choices.map(c => ({ ...c, special: c.filType === 'special' })));
  // A black and white scheme: the main body (the first required part and its group) White, every other part Black.
  const bw = nm => choices.find(x => String(x.name).trim().toLowerCase() === nm && x.filType !== 'special');
  const lead = parts.find(p => !p.optional) || parts[0];
  const isMain = p => p === lead || (!!lead.group && !!p.group && partGroup(p, item.groupMerge) === partGroup(lead, item.groupMerge));
  const groups = [];
  parts.forEach(p => {
    const ok = partChoicesFor(item.designParts, p, item.groupMerge, choices);
    let c = ok.find(x => x.key === p.colorId);
    if (!c) {
      const want = bw(isMain(p) ? 'white' : 'black');
      c = ok.find(x => x.key === p.defaultColor) || (want && ok.find(x => x.key === want.key)) || ok.find(x => x.key === fallback.key) || ok[0];
      p.colorId = c.key;
    }
    let g = groups.find(x => x.c.key === c.key);
    if (!g) groups.push(g = { c, names: [], grams: 0 });
    g.names.push(p.optional ? `${p.name} (add-on)` : p.name);
    g.grams += Number(p.grams) || 0;
  });
  const hasGrams = parts.some(p => Number(p.grams) > 0);
  const main = groups[0];
  item.colorId = main.c.colorId || '';
  item.color = main.c.colorId ? main.c.name : '';
  item.filType = main.c.filType;
  item.mainParts = main.names.join(', ');
  if (hasGrams) item.grams = Math.round((groups.length > 1 ? main.grams : groups.reduce((s, g) => s + g.grams, 0)) * n * 10) / 10;
  item.extraColors = groups.slice(1).map(g => ({ name: g.c.name, filType: g.c.filType, colorId: g.c.colorId || '', leftoverFrom: '',
    grams: hasGrams ? Math.round(g.grams * n * 10) / 10 : null, parts: g.names.join(', ') }));
}

// A request keeps a copy of its design's parts (it's saved in the customer's draft). Bring that copy up to date
// with the design as it is now (parts added, removed, made optional, new grams, add-on prices), keeping the
// customer's choices. Returns true when something changed.
let partsGalleryRequested = false;
function syncDesignParts(item) {
  if (!item.galleryId || !featureOn('designParts')) return false;
  if (!state.galleryLoaded) {
    if (!partsGalleryRequested) { partsGalleryRequested = true; loadGallery().then(render); }
    return false;
  }
  const g = state.gallery.find(x => x.id === item.galleryId);
  if (!g) return false;
  const old = item.designParts || [];
  const fresh = (g.parts || []).map(p => {
    const was = old.find(o => o.id === p.id);
    return { ...p, colorId: was ? was.colorId : (p.defaultColor || ''), include: !p.optional || !!(was && was.optional && was.include) };
  });
  const base = g.price > 0 ? g.price : null, minutes = g.minutes || null;
  if (JSON.stringify(fresh) === JSON.stringify(old) && item.basePrice === base && item.baseMinutes === minutes) return false;
  if (!fresh.length && old.length) { item.extraColors = []; item.mainParts = ''; }
  item.designParts = fresh;
  item.basePrice = base;
  item.baseMinutes = minutes;
  applyPartColors(item);
  return true;
}

function setPartIncluded(i, k, on) {
  const item = state.draftItems[i];
  if (!item || !item.designParts[k]) return;
  const part = item.designParts[k];
  if (part.swap) swapPick(item.designParts, part); else part.include = !!on;
  applyPartColors(item);
  render();
  queueDraftSave();
  document.getElementById(`part-add-${i}-${k}`)?.focus();
}

function setPartColor(i, k, key) {
  const item = state.draftItems[i];
  if (!item || !item.designParts[k]) return;
  const grp = partGroup(item.designParts[k], item.groupMerge);
  item.designParts.forEach((q, j) => { if (j === k || (grp && partGroup(q, item.groupMerge) === grp)) q.colorId = key; });
  applyPartColors(item);
  render();
  queueDraftSave();
  document.getElementById(`part-color-${i}-${k}`)?.focus();
}

function reversePartColors(i) {
  const item = state.draftItems[i];
  if (!item || !item.designParts) return;
  const on = item.designParts.filter(p => !p.optional || p.include);
  const rev = reverseColors(Object.fromEntries(on.map(p => [p.id, p.colorId])));
  if (!rev) return;
  on.forEach(p => { p.colorId = rev[p.id]; });
  applyPartColors(item);
  render();
  queueDraftSave();
  document.getElementById(`part-reverse-${i}`)?.focus();
}

function renderPartColors(item, i) {
  const choices = partColorChoices(item.galleryId);
  return `<fieldset class="part-colors">
    <legend>Choose a color for each part</legend>
    <div class="live-price" id="part-live-price-${i}" aria-live="polite">${renderCustomerPricePreview(item)}</div>
    <div class="field-help">${esc(materialNote())}</div>
    <div class="field-help color-delay-note">${esc(colorDelayNote())}</div>
    ${cmRequestPreview(item)}
    ${reverseColors(Object.fromEntries(item.designParts.filter(p => !p.optional || p.include).map(p => [p.id, p.colorId]))) ? `<button type="button" class="btn-sm" id="part-reverse-${i}" onclick="reversePartColors(${i})">Reverse colors</button>` : ''}
    ${item.designParts.map((p, k) => { const mg = item.groupMerge, pg = partGroup(p, mg), lead = partLead(item.designParts, k, mg); return p.group && !p.optional && lead !== k ? '' : `<div class="part-color-row ${p.optional && !p.include ? 'part-off' : ''}">
      ${p.photo ? `<img class="part-thumb" src="${esc(p.photo)}" alt="Photo of ${esc(p.name || 'this part')}" referrerpolicy="no-referrer" />` : '<span class="part-thumb part-thumb-blank" aria-hidden="true"></span>'}
      <div class="field">
        ${p.optional ? `<label class="special-order-check part-add"><input type="${p.swap ? 'radio' : 'checkbox'}" ${p.swap ? `name="swap-${i}-${esc(p.swap)}"` : ''} id="part-add-${i}-${k}" ${p.include ? 'checked' : ''} onchange="setPartIncluded(${i}, ${k}, this.checked)" />
          ${p.swap ? `${esc(p.swap)}: ${esc(p.name)}` : `Add ${esc(p.name)}`} <span class="field-help">(${p.swap ? 'choose one' : 'optional'}${p.price && item.basePrice > 0 ? `, +$${p.price.toFixed(2)}` : ''}${p.grams ? `, about ${p.grams} g` : ''})</span></label>` : ''}
        ${p.optional && !p.include ? '' : p.group && lead !== k ? `<div class="field-help">Same color as ${esc(pg)}.</div>` : `<label for="part-color-${i}-${k}">${p.group ? `${esc(pg)} <span class="field-help">(${esc(item.designParts.filter((q, j) => partGroup(q, mg) === pg && (!q.optional || q.include) && partLead(item.designParts, j, mg) === lead).map(q => q.name).join(', '))})</span>` : p.optional ? `Color for ${esc(p.name)}` : esc(p.name)}${p.grams && !p.optional && !p.group ? ` <span class="field-help">(about ${p.grams} g)</span>` : ''}</label>
        <div class="color-pick">${colorDot(p.colorId)}<select id="part-color-${i}-${k}" class="color-select" style="${colorTextStyle(p.colorId)}" onchange="setPartColor(${i}, ${k}, this.value)">
          ${partChoicesFor(item.designParts, p, mg, choices).map(c => `<option value="${esc(c.key)}" style="${colorTextStyle(c.key)}" ${c.key === p.colorId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select></div>`}
      </div>
    </div>`; }).join('')}
    ${colorsClash(item) ? `<div class="alert error" style="display:block;" role="alert">${esc(t('contrastNote'))}</div>` : ''}
    ${renderColorInfo(item)}
    ${item.designParts.filter(p => !p.optional || p.include).length > Number(currentRules().freeColors) && !item.colorFeeIncluded ? colorFeeNote(item) : ''}
    <div class="field-help">Want a color I don't carry for a part? Say so under "Anything you'd like changed?"</div>
  </fieldset>`;
}

// The note about the extra colors charge, where customers pick colors. Stands out once they've picked more.
function colorFeeNote(item) {
  const rules = currentRules();
  if (!(Number(rules.colorFee) > 0)) return '';
  const over = colorCount(item) > Number(rules.freeColors);
  const text = t('colorFeeNote').replace(/\{free\}/g, rules.freeColors).replace(/\{price\}/g, `$${Number(rules.colorFee).toFixed(2)}`);
  return `<div class="field-help color-fee-note ${over ? 'over' : ''}">${over ? `<strong>This print has ${colorCount(item)} colors (+$${Number(rules.colorFee).toFixed(2)} each print).</strong> ` : ''}${esc(text)}</div>`;
}
// Design page: the parts and their weights.
function renderDesignParts(g) {
  if (!featureOn('designParts')) return '';
  const gparts = curParts(g), logoOn = featureOn('logoAddOn');
  if (!gparts.length && !logoOn) return '';
  return `<details class="card design-parts step-card step-3" ${matchMedia('(max-width: 700px)').matches ? '' : 'open'}><summary class="fold-summary"><h3 class="card-title">Parts</h3></summary>
    <div class="field-help" style="margin-bottom:10px;">${gparts.some(p => p.optional && !p.swap) || logoOn ? 'Tick any add-ons you want; the price updates. ' : ''}${gparts.some(p => p.swap) ? 'Where a part has a choice, pick it in the options above. ' : ''}${gparts.length ? 'You can pick a color for each part when you request this.' : ''}</div>
    <div class="design-parts-grid">${gparts.map((p, k) => `<div class="design-part">
      ${p.photo ? `<a class="design-part-photo" href="${esc(p.photo)}" target="_blank" rel="noopener noreferrer" aria-label="Open the ${esc(p.name)} photo full size"><img src="${esc(p.photo)}" alt="${esc(p.name)}" referrerpolicy="no-referrer" loading="lazy" /></a>` : ''}
      <div class="design-part-name">${esc(p.name)}</div>
      ${p.optional ? `<div class="gallery-meta"><strong>${p.swap ? `One of the choices for ${esc(p.swap)}` : 'Optional add-on'}</strong>${p.price && g.price > 0 ? ` · +$${p.price.toFixed(2)}` : ''}</div>` : ''}
      ${p.grams ? `<div class="gallery-meta">${p.grams} g</div>` : ''}
      ${p.optional && !p.swap ? `<label class="special-order-check part-add"><input type="checkbox" id="design-add-${k}" ${designOpts(g.id).include[p.id] ? 'checked' : ''} onchange="setDesignAddOn('${esc(g.id)}', '${esc(p.id)}', this.checked, ${k})" /> Add ${esc(p.name)}</label>` : ''}
    </div>`).join('')}${logoOn ? `<div class="design-part design-part-logo" id="logo-part">
      <div class="design-part-name">Company logo</div>
      <div class="gallery-meta"><strong>Optional add-on</strong> · +$${(Number(currentRules().logoPrice) || 0).toFixed(2)}</div>
      <label class="special-order-check part-add"><input type="checkbox" id="design-logo" ${designOpts(g.id).logo ? 'checked' : ''} onchange="setDesignLogo('${esc(g.id)}', this.checked)" /> Add my company logo</label>
    </div>` : ''}</div>
  </details>`;
}

// Owner gallery form: list the parts.
// "Grouped: Body (Left, Right) · Trim (Handle, Grip)": which parts are locked together.
function formParts(vi) { const f = state.galleryForm; return !f ? null : (vi >= 0 && f.versions[vi] ? (f.versions[vi].parts = f.versions[vi].parts || []) : f.parts); }
function togglePartAllowed(n, key, on, vi = -1) {
  const p = (formParts(vi) || [])[n];
  if (!p) return;
  const set = new Set(p.allowed || []);
  if (on) set.add(key); else set.delete(key);
  p.allowed = [...set];
  render();
  document.getElementById(`${vi >= 0 ? `v${vi}-` : ''}part-allow-${n}-${key}`)?.focus();
}
function partGroupSummary(parts) {
  const groups = {};
  (parts || []).forEach(p => { const g = String(p.group || '').trim(); if (g) (groups[g] = groups[g] || []).push(p.name || 'Unnamed'); });
  const keys = Object.keys(groups);
  return keys.length ? `<div class="field-help part-groups-summary" id="part-groups-summary"><strong>Grouped (can't be separated):</strong> ${keys.map(g => `${esc(g)} (${esc(groups[g].join(', '))})`).join(' · ')}</div>` : '';
}
// On a phone the long parts list and color areas start folded when the design already has them.
function formFolded(key) { return !!state.formOpen && state.formOpen[key] === false; }
function openFormFold(key) { (state.formOpen = state.formOpen || {})[key] = true; render(); document.getElementById(`form-${key}`)?.scrollIntoView({ block: 'start' }); }
function phoneFoldStart(parts, hasColorMap) { state.formOpen = matchMedia('(max-width: 700px)').matches ? { parts: (parts || []).length ? false : true, color: hasColorMap ? false : true } : {}; }
// "Customer picks only one of this and ..." (owner Parts form): ticking a part puts it in the same pick-one choice as this one (any number
// of parts; two choices that meet are merged); unticking takes that part out. A choice with just one part left is dropped.
// Customers still see the shared `swap` name (new choices are called "Choose one").
function setPartSwap(n, k, on, vi) {
  const own = vi >= 0 ? state.galleryForm.versions[vi] : state.galleryForm, parts = (own && own.parts) || [], p = parts[n], q = parts[k];
  if (!p || !q || p === q) return;
  if (on) {
    if (!p.swap && !q.swap) p.swap = q.swap = 'Choose one';
    else if (!p.swap) p.swap = q.swap;
    else if (!q.swap) q.swap = p.swap;
    else if (p.swap !== q.swap) { const old = q.swap; parts.forEach(x => { if (x.swap === old) x.swap = p.swap; }); }
    parts.forEach(x => { if (x.swap === p.swap) x.optional = true; });   // choices are always add-ons
  } else if (q.swap === p.swap) q.swap = '';
  const count = {};
  parts.forEach(x => { if (x.swap) count[x.swap] = (count[x.swap] || 0) + 1; });
  parts.forEach(x => { if (x.swap && count[x.swap] < 2) x.swap = ''; });
  render();
}
function renamePartSwap(n, text, vi) {
  const own = vi >= 0 ? state.galleryForm.versions[vi] : state.galleryForm, parts = (own && own.parts) || [], p = parts[n], name = String(text || '').trim();
  if (!p || !p.swap || !name || parts.some(q => q.swap === name && q.swap !== p.swap)) return;
  const old = p.swap;
  parts.forEach(q => { if (q.swap === old) q.swap = name; });
}

function renderDesignPartsForm(f, vi = -1) {
  const own = vi >= 0 ? f.versions[vi] : f;
  own.parts = own.parts || [];
  if (formFolded('parts') && own.parts.length) return `<fieldset class="owner-edit-item" id="form-parts"><legend>Parts (optional)</legend><div class="field-help">${own.parts.length} part${own.parts.length === 1 ? '' : 's'}: ${esc(own.parts.map(p => p.name || 'Unnamed').join(', '))}.</div><button type="button" class="btn-sm" id="open-parts" onclick="openFormFold('parts')">Show and edit the parts</button></fieldset>`;
  const P = vi >= 0 ? `v${vi}-` : '', L = vi >= 0 ? `state.galleryForm.versions[${vi}].parts` : 'state.galleryForm.parts', V = vi >= 0 ? `, ${vi}` : '';
  return `<fieldset class="owner-edit-item">
    <legend>Parts (optional)</legend>
    <div class="field-help" style="margin-bottom:8px;">Break the design into parts so customers can pick a color for each one. Give each part its grams per print and a photo; the estimate prices each color by its parts' grams. Parts are required unless you tick "Optional add-on".</div>
    <datalist id="${P}part-group-list">${[...new Set(own.parts.map(p => String(p.group || '').trim()).filter(Boolean))].map(g => `<option value="${esc(g)}"></option>`).join('')}</datalist>
    ${own.parts.length > 1 ? `<div class="part-order-tools"><button type="button" class="btn-sm" id="${P}parts-optional-last" onclick="partsOptionalLast(${vi >= 0 ? vi : ''})">Put optional parts last</button><span class="field-help">Use the arrows on a part to move it.</span></div>` : ''}
    <div class="part-form-grid">
    ${own.parts.map((p, n) => `<div class="part-form-row">
      ${p.photo ? `<img class="part-thumb" src="${esc(p.photo)}" alt="Photo of ${esc(p.name || 'this part')}" referrerpolicy="no-referrer" />` : '<span class="part-thumb part-thumb-blank" aria-hidden="true"></span>'}
      <div class="row2" style="flex:1;min-width:0;">
        <div class="field"><label for="${P}part-name-${n}">Part ${n + 1} name</label>
          <input type="text" id="${P}part-name-${n}" value="${esc(p.name || '')}" maxlength="80" placeholder="e.g. Body" oninput="${L}[${n}].name = this.value" /></div>
        <div class="field"><label for="${P}part-grams-${n}">Grams</label>
          <input type="number" id="${P}part-grams-${n}" value="${esc(p.grams || '')}" min="0" step="0.1" placeholder="e.g. 40" oninput="${L}[${n}].grams = this.value" /></div>
        <div class="field"><label for="${P}part-minutes-${n}">Print time, minutes (not shown to customers)</label>
          <input type="number" id="${P}part-minutes-${n}" value="${esc(p.minutes || '')}" min="0" step="1" placeholder="e.g. 25" oninput="${L}[${n}].minutes = this.value" /></div>
        <div class="field"><label for="${P}part-group-${n}">Grouped with other parts (optional)</label>
          <input type="text" id="${P}part-group-${n}" list="${P}part-group-list" value="${esc(p.group || '')}" maxlength="40" placeholder="e.g. Body" oninput="${L}[${n}].group = this.value" onchange="render()" />
          <div class="field-help">Give parts the same group name to lock them together: customers pick one color for the whole group and can't separate the parts. Pick a name you already used, or type a new one. Leave blank for a part on its own.</div></div>
        ${own.parts.length > 1 ? `<fieldset class="field part-swap-box"><legend>Customer picks only one of this and (optional)</legend>
          ${own.parts.map((q, k) => k === n ? '' : `<label class="special-order-check"><input type="checkbox" id="${P}part-swap-${n}-${k}" ${p.swap && q.swap === p.swap ? 'checked' : ''} onchange="setPartSwap(${n}, ${k}, this.checked${V})" /> ${esc(q.name || 'Part ' + (k + 1))}</label>`).join('')}
          <div class="field-help">Tick every part this one can't be ordered with, like "One wide drawer" and "No drawers" for "Two drawers". As many as you like. Customers then get round buttons and choose exactly one; the first one in the list is chosen to start. Tick nothing for a normal part.</div>
          ${p.swap ? `<label for="${P}part-swapname-${n}" class="field-help">What the choice is called for customers (optional)</label>
          <input type="text" id="${P}part-swapname-${n}" value="${esc(p.swap)}" maxlength="40" placeholder="e.g. Drawer layout" oninput="renamePartSwap(${n}, this.value${V})" />` : ''}</fieldset>` : ''}
        <div class="field"><label for="${P}part-default-${n}">Starting color</label>
          <select id="${P}part-default-${n}" onchange="${L}[${n}].defaultColor = this.value">
            <option value="">White (default)</option>
            ${(state.settings.colors.length ? [...state.settings.colors].sort(byName).map(c => ({ key: c.id, name: c.name + (c.outOfStock ? ' (out of stock)' : '') })) : [{ key: 'black', name: 'Black' }])
              .filter(c => c.key !== 'white' && !/^white$/i.test(c.name)).map(c => `<option value="${esc(c.key)}" ${c.key === p.defaultColor ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select></div>
        <details class="part-allowed" ${(p.allowed || []).length ? 'open' : ''}><summary>Limit colors${(p.allowed || []).length ? ` (${p.allowed.length} allowed)` : ' (every color now)'}</summary>
          <div class="field-help">Tick the only colors customers can pick for this part${p.group ? ` (and its group, ${esc(p.group)})` : ''}. Tick none to offer every color.</div>
          <div class="part-allowed-list">${(state.settings.colors.length ? [...state.settings.colors].sort(byName).map(c => ({ key: c.id, name: c.name })) : [{ key: 'black', name: 'Black' }, { key: 'white', name: 'White' }]).map(c => `<label class="special-order-check"><input type="checkbox" id="${P}part-allow-${n}-${esc(c.key)}" ${(p.allowed || []).includes(c.key) ? 'checked' : ''} onchange="togglePartAllowed(${n}, '${esc(c.key)}', this.checked${V})" /> ${esc(c.name)}</label>`).join('')}</div>
          ${(p.allowed || []).length ? `<button type="button" class="btn-sm" onclick="${L}[${n}].allowed = []; render();">Allow every color</button>` : ''}</details>
        <label class="special-order-check part-optional"><input type="checkbox" id="${P}part-optional-${n}" ${p.optional ? 'checked' : ''} onchange="${L}[${n}].optional = this.checked; render();" /> Optional add-on (customers choose whether to add it)</label>
        ${p.optional ? `<div class="field"><label for="${P}part-price-${n}">Add-on price, $ (designs with a set price)</label>
          <input type="number" id="${P}part-price-${n}" value="${esc(p.price || '')}" min="0" step="0.01" placeholder="e.g. 3" oninput="${L}[${n}].price = this.value" /></div>` : ''}
      </div>
      <div class="part-form-actions">
        <label class="btn-sm">${p.photo ? 'Change photo' : 'Add photo'}
          <input type="file" accept="image/*" id="${P}part-file-${n}" onchange="uploadPartPhoto(${n}, this.files[0]${V})" style="display:none;" /></label>
        <span class="field-help part-status" id="${P}part-status-${n}" role="status"></span>
        ${own.parts.length > 1 ? `<button type="button" class="btn-sm" id="${P}part-up-${n}" ${n === 0 ? 'disabled' : ''} onclick="movePart(${n}, -1${V})" aria-label="Move part ${n + 1} up">&uarr;</button><button type="button" class="btn-sm" id="${P}part-down-${n}" ${n === own.parts.length - 1 ? 'disabled' : ''} onclick="movePart(${n}, 1${V})" aria-label="Move part ${n + 1} down">&darr;</button>` : ''}
        ${own.parts.length < 20 ? `<button type="button" class="btn-sm" id="${P}part-copy-${n}" onclick="copyDesignPart(${n}${V})" aria-label="Copy part ${n + 1} as another set">Copy</button>` : ''}
        <button type="button" class="btn-sm danger" onclick="${L}.splice(${n}, 1); render();" aria-label="Remove part ${n + 1}">Remove</button>
      </div>
    </div>`).join('')}
    </div>
    <span class="field-help" id="${P}part-upload-status" role="status"></span>
    ${own.parts.length < 20 ? `<button type="button" class="btn-sm" id="${P}add-design-part" onclick="${L}.push({ id: 'p' + Date.now().toString(36), name: '', grams: '', photo: '' }); render();">+ Add a part</button>` : ''}
    ${partGroupSummary(own.parts)}
    ${own.parts.length ? `<div class="field-help" style="margin-top:6px;">Required parts add up to ${own.parts.filter(p => !p.optional).reduce((s, p) => s + (Number(p.grams) || 0), 0).toFixed(1)} g${own.parts.some(p => p.optional) ? `; add-ons ${own.parts.filter(p => p.optional).reduce((s, p) => s + (Number(p.grams) || 0), 0).toFixed(1)} g more` : ''}.</div>` : ''}
  </fieldset>`;
}

// Another set of a part (e.g. half the racks) that customers color separately: same photo, add-on settings
// and starting color, placed right after it, and in each color idea with the same color as the original.
function copyDesignPart(n, vi = -1) {
  const f = state.galleryForm, list = formParts(vi), pre = vi >= 0 ? `v${vi}-` : '';
  const p = f && list && list[n];
  if (!p || list.length >= 20) return;
  const base = String(p.name || 'Part').replace(/\s*\(set \d+\)$/i, '');
  let k = 2;
  while (list.some(x => String(x.name).toLowerCase() === `${base} (set ${k})`.toLowerCase())) k++;
  const copy = { ...p, id: 'p' + Date.now().toString(36), name: `${base} (set ${k})` };
  list.splice(n + 1, 0, copy);
  ((f.colorMap && f.colorMap.combos) || []).forEach(c => { if (c.colors[p.id]) c.colors[copy.id] = c.colors[p.id]; });
  render();
  const s = document.getElementById(`${pre}part-upload-status`);
  if (s) s.textContent = `Added "${copy.name}". Set each set's grams (for example, half each)${f.colorMap ? ', and upload a color ideas picture with this set in its own color' : ''}.`;
  document.getElementById(`${pre}part-name-${n + 1}`)?.focus();
}

// Re-order parts (the order customers see them in); optional add-ons can all be sent to the end.
function movePart(n, d, vi = -1) {
  const parts = formParts(vi);
  if (!parts || n + d < 0 || n + d >= parts.length) return;
  [parts[n], parts[n + d]] = [parts[n + d], parts[n]];
  render();
  document.getElementById(`${vi >= 0 ? `v${vi}-` : ''}part-${d < 0 ? 'up' : 'down'}-${n + d}`)?.focus();
}
function partsOptionalLast(vi = -1) {
  const f = state.galleryForm, list = formParts(vi); if (!f || !list) return;
  const sorted = list.filter(p => !p.optional).concat(list.filter(p => p.optional));
  list.splice(0, list.length, ...sorted);
  render();
  softNote('Optional parts moved to the end. Remember to save.');
}
async function uploadPartPhoto(n, file, vi = -1) {
  const f = state.galleryForm, pre = vi >= 0 ? `v${vi}-` : '', list = formParts(vi) || [];
  const say = (t, bad) => { const el = document.getElementById(`${pre}part-status-${n}`) || document.getElementById(`${pre}part-upload-status`); if (el) { el.textContent = t; el.classList.toggle('bad', !!bad); } };
  const token = getOwnerToken();
  if (!f || !list[n] || !file) return;
  if (!token) { say('Please log in again to upload.', true); return; }
  say('Uploading...');
  const part = list[n];
  try {
    const blob = await resizePhoto(file);
    if (!blob) throw new Error('resize failed');
    const path = `${f.id || 'new'}/part-${Date.now()}.jpg`;
    await uploadStoredPhoto(path, blob, token);
    try { const thumb = await resizePhoto(file, THUMB_SIDE); if (thumb) await uploadStoredPhoto(path.replace(/\.jpg$/, '-thumb.jpg'), thumb, token); } catch (e) { /* the small copy is optional */ }
    part.photo = GALLERY_PUBLIC_PREFIX + path;
    const input = document.getElementById(`${pre}part-file-${n}`); if (input) input.value = '';
    render();
    const el = document.getElementById(`${pre}part-status-${n}`);
    if (el) el.textContent = 'Photo added. Remember to save.';
    softNote('Part photo added. Remember to save.');
  } catch (e) {
    console.error('Part photo upload error:', e);
    say(/unsupported/.test(e.message) ? "That photo isn't a format this browser can read. Try a JPG or PNG." : "Couldn't upload this photo. Check that you're logged in and try again.", true);
  }
}

// ── SITE TEXT, FAQ AND FEATURE SWITCHES (Settings) ────────────────────────
// The owner can change the main headings, labels, form questions and the order step names customers see.
// Each change is a draft until it's marked Live; the owner can preview drafts while logged in.
// settings.siteText: { key: { text, live } }. Blank text or not live = the default below.
const DEFAULT_PREORDER_SHIP_TIP = 'Want more than one? Add everything to a single request: shipping can be combined, so you pay less to ship.';
const SITE_TEXT = [
  ['Start here and ideas coming soon', [
    ['startTitle', 'Start here: heading', 'Start here: what do you need?'],
    ['startDesigns', 'Start here: first button', 'I want one of your designs'],
    ['startDesignsSub', 'Start here: first button, small text', 'Browse what I have made and order it'],
    ['startIdea', 'Start here: second button', 'I have an idea'],
    ['startIdeaSub', 'Start here: second button, small text', 'Tell me what you picture and I will quote it'],
    ['startPart', 'Start here: third button', 'I need a custom part'],
    ['startPartSub', 'Start here: third button, small text', 'A replacement, a holder, something that has to fit'],
    ['soonTitle', 'Ideas coming soon: heading', 'Ideas coming soon'],
    ['soonNote', 'Ideas coming soon: small text', "Things I'm thinking about making. Tap one you would buy: the more people want it, the sooner I make it."],
    ['soonButton', 'Ideas coming soon: button', "I'd buy this"],
  ]],
  ['Home and menu', [
    ['navRequest', 'Menu: request button', 'Request a Quote'],
    ['navRequestSub', 'Menu: request button, small text', 'Start a print or custom design'],
    ['navGallery', 'Menu: shop button (also the shop page title)', 'Shop'],
    ['navGallerySub', 'Menu: shop button, small text', "Pick a design to order"],
    ['navJobs', 'Menu: order status button (also that page title)', 'Your Order Status'],
    ['navJobsSub', 'Menu: my requests button, small text', 'Track your orders'],
    ['navFaq', 'Menu: questions button (also that page title)', 'FAQ'],
    ['navFaqSub', 'Menu: questions button, small text', 'Quick answers'],
    ['aboutTitle', 'About card heading', 'Hi, welcome to SoloPrint'],
    ['howTitle', '"How it works" heading', 'How it works'],
    ['reviewsTitle', 'Reviews heading', 'What customers say'],
    ['faqTitle', 'FAQ heading', 'Questions'],
  ]],
  ['Request form', [
    ['requestTitle', 'Form heading', 'New Quote Request'],
    ['requestSub', 'Form heading, small text', "Tell me what you'd like printed. Nothing is charged unless you choose to pay."],
    ['nameLabel', 'Name and email question', 'Your name and email'],
    ['nameHelp', 'Under name and email', 'Saved as you go, so you can finish later.'],
    ['itemsTitle', 'Items heading', 'Items to print'],
    ['colorPhotoNote', 'Under a color\'s photo ({color} = the color name)', 'Photo: an example of {color} filament, printed before.'],
    ['modeQuestion', 'First question', 'What would you like printed?'],
    ['modeLink', 'Choice 2', 'I have a link'],
    ['modeLinkSub', 'Choice 2, small text', 'A model on MakerWorld, Printables or Thingiverse'],
    ['modeIdea', 'Choice 3', 'I have an idea'],
    ['modeIdeaSub', 'Choice 3, small text', 'Something custom: describe it and I can design it'],
    ['ideaLabel', 'Idea question', 'Describe your idea'],
    ['changesLabel', 'Changes question (link and past work)', "Anything you'd like changed? (optional)"],
    ['addItem', 'Add item button', 'Add another item'],
    ['submitButton', 'Send button', 'Send My Request'],
    ['submitNote', 'Under the send button', "Free to ask. I'll review it and email you a quote"],
  ]],
  ['Past work', [
    ['gallerySub', 'Past work page, small text', 'Designs we\'ve made before, with the story behind each one. Want one? Tap "Request this".'],
    ['requestThis', '"Request this" button', 'Request this'],
    ['colorDelayNote', 'Every order page and the quote email: custom colors can delay production', DEFAULT_COLOR_DELAY_NOTE],
    ['preorderThis', 'Pre-order designs: the request button', 'Pre-order this'],
    ['shipCombineTitle', 'Pop-up when someone adds their first item: heading', 'Buying more than one item?'],
    ['shipCombineText', 'Pop-up when someone adds their first item: message', "I can combine shipping when you buy more than one item. Put everything in this one request and I'll combine the shipping cost."],
    ['preorderPay', 'Pre-orders: how they are paid', PREORDER_TEXT.pay],
    ['preorderSecure', 'Pre-orders: no credit card checkout, and what to do without Venmo', PREORDER_TEXT.secure],
    ['preorderShip', 'Pre-orders: shipping', PREORDER_TEXT.ship],
    ['preorderCancel', 'Pre-orders: cancellation', PREORDER_TEXT.cancel],
    ['preorderPolicy', 'Pre-orders: site policies for unclaimed items', PREORDER_TEXT.policy],
    ['preorderAssembly', 'Pre-orders: assembly', PREORDER_TEXT.assembly],
    ['contrastNote', 'Request form: when two parts that must differ have the same color', 'These two parts need different colors - please pick a different color.'],
    ['preorderBadge', 'Pre-order designs: the label on the design', 'Pre-order'],
    ['preorderShipTip', 'Pre-orders: the tip about ordering together and combined shipping (design page and the check-your-pre-order box)', DEFAULT_PREORDER_SHIP_TIP],
    ['preorderNote', 'Pre-orders: the first come, first served note (design page, request form, their order and the quote, confirmed and deposit emails)', DEFAULT_PREORDER_NOTE],
    ['logoOffer', 'Design page: company logo add-on note ({price} = the logo price from Prices)', 'Want your company logo on it? I can add it for {price} more per item. Tick "Add my company logo" when you request it, and I\'ll ask you for the logo file.'],
    ['logoCheckbox', 'Request form: company logo tick box ({price} = the logo price)', 'Add my company logo (+{price} each)'],
    ['colorFeeNote', 'Request form: note about the extra colors charge ({free} = colors included, {price} = the charge from Prices)', 'Up to {free} colors are included. Using more than {free} colors adds {price} per print, because each extra color means more color changes and more work on every print.'],
    ['colorIdeasTitle', 'Design page: color ideas heading', 'Color ideas'],
    ['colorIdeasNote', 'Design page: under the color ideas heading', 'This design repainted in other colors, to help you choose. The colors shown are a representative preview, not exact, and the model will match the colors you choose in your order.'],
    ['colorIdeasOwn', 'Design page: button to pick your own colors', 'Pick your own'],
    ['colorIdeasRequest', 'Design page: the main order button under color ideas', 'Create Order'],
    ['checkoutPayButton', 'Pay at checkout: the Venmo button ({amount} = the automated price)', 'Pay {amount} by Venmo now'],
    ['checkoutPayNote', 'Pay at checkout: the small text under the button ({amount} = the automated price)', 'This is the automated price. If my quote comes out different, I refund the difference or ask for the rest. Full refund until printing starts.'],
    ['depositStepsTitle', 'Design page: heading over the order steps', 'How ordering works'],
    ['depositStep1', 'Deposit step 1', 'Tap the button, check your order, add your name and email, and send it.'],
    ['depositStep2', 'Deposit step 2', 'I look it over and send you a quote with the final price.'],
    ['depositStep3', 'Order step 3 ({shippingFee} = the shipping deposit from Settings > Prices)', 'Tap "Looks good" on your quote. I email you one Venmo link for the full price (plus a ${shippingFee} shipping deposit if it ships; the unused part is refunded).'],
    ['depositStep4', 'Order step 4', 'Pay with Venmo. Your place in line starts when it arrives, and then I print it. A full refund is yours until printing starts.'],
    ['colorIdeasYours', 'Request form: under the picture of their colors', 'Your colors on this design. The colors shown are a representative preview, not exact, and the model will match the colors you choose.'],
  ]],
  ['Order steps customers see', [
    ['step_estimate', 'Step 1 name', 'Request Received'],
    ['stepInfo_estimate', 'Step 1 description', "We've received your request and will respond promptly after reviewing it. Any prices shown are automated estimates, not final costs."],
    ['step_details_check', 'Step 2 name (shown while you wait for the customer to confirm details)', 'Reviewing'],
    ['stepInfo_details_check', 'Step 2 description', "I've sent you a few questions to make sure I get your order right. Please check your email and reply."],
    ['step_quote_sent', 'Step 3 name', 'Quote Ready'],
    ['stepInfo_quote_sent', 'Step 3 description', "Your quote is ready. Review the price below and tap \"Looks good\" if you'd like to go ahead."],
    ['step_order_received', 'Step 4 name', 'Confirmed & Printing'],
    ['stepInfo_order_received', 'Step 4 description', 'Your order is confirmed. Once your payment is in, you have a place in line and it will be printed.'],
    ['step_final_payment_needed', 'Step 5 name', 'Printing Complete'],
    ['stepInfo_final_payment_needed', 'Step 5 description', 'Your print is done. We need your final payment, shipping deposit (partly refunded based on the actual postage cost) and shipping address before we send it out.'],
    ['step_ready_to_ship', 'Step 6 name', 'Ready to Ship'],
    ['stepInfo_ready_to_ship', 'Step 6 description', "Your payment and address are in. I'm packing your order and will send the tracking number."],
    ['step_delivered', 'Step 7 name', 'Shipped'],
    ['stepInfo_delivered', 'Step 7 description', 'Your order is on its way. The tracking details are below and in your email.'],
    ['pay_unpaid', 'Payment: not asked yet', 'Unpaid'],
    ['pay_payment_requested', 'Payment: asked', 'Payment Requested'],
    ['pay_deposit_received', 'Payment: deposit paid', 'Deposit Received'],
    ['pay_payment_received', 'Payment: paid', 'Payment Received'],
  ]],
  ['Your messages (only you see these)', [
    ['emailCheckNote', 'After a request is sent: the note about the confirmation email and spam ({email} = their address)', "I'm sending a short email to {email} to confirm I have your address right. It can take a few minutes. Please check that it didn't land in your spam or junk folder, and if it did, mark it \"not spam\" so my quote and updates reach you. If nothing arrives, the address may have a typo: send me a message and I'll fix it."],
    ['firstReply', 'Starting text of your first message on an order ({name} = their first name, {item} = what they asked for)', "Hi {name}, thanks for your request for {item}! I'm looking it over now and will have a quote for you soon. "],
  ]]
];
const SITE_TEXT_DEFAULTS = Object.fromEntries(SITE_TEXT.flatMap(([, rows]) => rows.map(([k, , d]) => [k, d])));

// What the owner can switch off. All on unless switched off.
const FEATURE_SWITCHES = [
  ['about', 'About card on the home page'],
  ['recentWork', '"My Work" photos on the home page'],
  ['howItWorks', '"How it works" on the home page'],
  ['reviews', 'Reviews (home page, design pages, and the review form)'],
  ['faq', 'FAQ at the bottom of the home page'],
  ['queue', 'Order queue and wait estimates'],
  ['autoDeposit', 'Send the deposit request as soon as a customer taps "Looks good" (off: you confirm each order yourself first)'],
  ['orderAgain', '"Order again" button'],
  ['startHere', '"Start here" buttons at the top of the home page'],
  ['footer', 'Footer: contact, policy pages and "Where\'s my order?"'],
  ['soonIdeas', '"Ideas coming soon" area'],
  ['sales', 'Sales stickers and discounts on designs'],
  ['leftoverRolls', '"Your leftover rolls" card on My Requests'],
  ['videos', 'Videos on design pages'],
  ['designParts', 'Parts and a color per part on designs'],
  ['colorIdeas', 'Color ideas: design photos repainted in other colors'],
  ['logoAddOn', 'Company logo add-on (note on designs and the tick box)'],
  ['shipCombine', 'Pop-up reminding customers you can combine shipping on more than one item'],
  ['checkoutPay', 'Offer a Venmo payment for the automated price as soon as a request is sent (you refund or ask for more later)']
];
// Site text with the logo add-on price filled in.
function logoText(key) { return t(key).replace(/\{price\}/g, `$${(Number(currentRules().logoPrice) || 0).toFixed(2)}`); }
function featureOn(key) { const f = state.settings.features; return !(f && f[key] === false); }

function previewingDrafts() { return !!(state.previewDrafts && state.ownerUnlocked); }
function t(key) {
  const own = (state.settings.siteText || {})[key];
  if (own && own.text && (own.live || previewingDrafts())) return own.text;
  return SITE_TEXT_DEFAULTS[key] || '';
}
function setPreviewDrafts(on) {
  state.previewDrafts = !!on;
  try { localStorage.setItem('soloprint-preview-drafts', on ? '1' : ''); } catch (e) { /* not kept */ }
  render();
}
function loadPreviewDrafts() { try { state.previewDrafts = localStorage.getItem('soloprint-preview-drafts') === '1'; } catch (e) { state.previewDrafts = false; } }

function cleanSiteText(raw) {
  const out = {};
  Object.keys(SITE_TEXT_DEFAULTS).forEach(k => {
    const v = raw && typeof raw === 'object' && raw[k];
    const text = cleanText(v && v.text, 400).trim();
    if (text) out[k] = { text, live: !!(v && v.live) };
  });
  return out;
}
function cleanFaq(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 30).map(f => ({
    id: /^[a-z0-9-]{1,40}$/.test(String(f && f.id)) ? f.id : settingsId(),
    q: cleanText(f && f.q, 200).trim(), a: cleanText(f && f.a, 2000).trim(), live: !!(f && f.live)
  })).filter(f => f.q);
}
function cleanFeatures(raw) {
  const out = {};
  FEATURE_SWITCHES.forEach(([k]) => { if (raw && raw[k] === false) out[k] = false; });
  return out;
}

function previewNote() {
  return previewingDrafts() ? `<div class="alert success preview-note" style="display:block;" role="status">You're seeing your drafts (only you can see them). <button class="btn-link" type="button" onclick="setPreviewDrafts(false)">Stop previewing</button></div>` : '';
}
function renderPreviewSwitch() {
  return `<label class="special-order-check" style="font-size:14px;"><input type="checkbox" ${state.previewDrafts ? 'checked' : ''} onchange="setPreviewDrafts(this.checked)" />
    Preview my drafts on the site (only you see them, while you're logged in). Save first.</label>`;
}

// Customer FAQ on the home page (live questions only, or drafts while previewing).
function faqMatches(f, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const text = (String(f.q || '') + ' ' + String(f.a || '')).toLowerCase();
  return words.every(w => text.includes(w));
}
// Typing in the search box keeps only the question boxes whose question or answer has every word typed.
function faqSearch(value) {
  state.faqQuery = value;
  const box = document.getElementById('faq-list');
  if (!box) return;
  let shown = 0;
  box.querySelectorAll('.faq-card').forEach(el => {
    const hit = faqMatches({ q: el.dataset.q, a: el.dataset.a }, value);
    el.hidden = !hit;
    if (hit) shown++;
  });
  const none = document.getElementById('faq-none');
  if (none) none.hidden = shown > 0;
  // Folded at the bottom of a page: searching opens the list, clearing the box folds it again.
  const all = document.getElementById('faq-all');
  if (all && !state.faqOpen) { const typing = !!String(value).trim(); box.hidden = !typing; all.hidden = typing; if (none && !typing) none.hidden = true; }
}
// An answer opens in a pop-up over the page (outside #app-root so a redraw can't remove it). X, tap outside or Escape closes it.
let faqReturnFocus = null, faqScrollY = 0;
function openFaq(id) {
  const f = (state.settings.faq || []).find(x => x.id === id);
  if (!f) return;
  closeFaq();
  faqReturnFocus = document.activeElement;
  faqScrollY = window.scrollY;
  const m = document.createElement('div');
  m.id = 'faq-modal'; m.className = 'faq-modal';
  m.innerHTML = `<div class="faq-dialog" role="dialog" aria-modal="true" aria-labelledby="faq-modal-title">
    <button type="button" class="faq-close" id="faq-close" aria-label="Close">&times;</button>
    <h3 id="faq-modal-title">${esc(f.q)}</h3>
    <div class="faq-answer">${renderWriteup(f.a)}</div>
  </div>`;
  m.addEventListener('click', e => { if (e.target === m) closeFaq(); });
  document.body.appendChild(m);
  document.getElementById('faq-close').addEventListener('click', closeFaq);
  document.getElementById('faq-close').focus({ preventScroll: true });
}
function closeFaq() {
  const m = document.getElementById('faq-modal');
  if (!m) return;
  m.remove();
  if (faqReturnFocus && faqReturnFocus.focus) faqReturnFocus.focus({ preventScroll: true });
  window.scrollTo(0, faqScrollY);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeFaq(); });
function faqList() { return (state.settings.faq || []).filter(f => f.live || previewingDrafts()); }
function renderFaq() {
  const list = faqList();
  if (!featureOn('faq') || !list.length) return '';
  const q = state.faqQuery || '';
  const hits = list.filter(f => faqMatches(f, q)).length;
  const searchable = list.length > 2;
  // At the bottom of other pages the questions stay folded to the title and search box until you search or tap Show all.
  const folded = searchable && state.clientTab !== 'faq' && !q.trim() && !state.faqOpen;
  return `<div class="card faq">
    <${state.clientTab === 'faq' ? 'h2' : 'h3'} class="card-title">${esc(t('faqTitle'))}</${state.clientTab === 'faq' ? 'h2' : 'h3'}>
    ${searchable ? `<input type="search" id="faq-search" class="faq-search" placeholder="Search for your question here" aria-label="Search the questions and answers" value="${esc(q)}" oninput="faqSearch(this.value)" />` : ''}
    ${searchable && state.clientTab !== 'faq' ? `<button type="button" class="btn-link faq-all" id="faq-all" ${folded ? '' : 'hidden'} onclick="state.faqOpen = true; document.getElementById('faq-list').hidden = false; this.hidden = true;">Show all ${list.length} questions</button>` : ''}
    <div id="faq-list" class="faq-grid" ${folded ? 'hidden' : ''}>
    ${list.map(f => `<button type="button" class="faq-card" data-q="${esc(f.q)}" data-a="${esc(f.a)}" ${faqMatches(f, q) ? '' : 'hidden'} onclick="openFaq('${esc(f.id)}')">${esc(f.q)}${f.live ? '' : ' <span class="draft-tag">Draft</span>'}</button>`).join('')}
    </div>
    <p class="field-help" id="faq-none" ${hits ? 'hidden' : ''}>Nothing matches that. Try another word, or send a request and ask me.</p>
  </div>`;
}

// A small picture of the customer-facing area a Settings tab or section changes (previews/*.jpg, made by
// tests/make-previews.js with sample content). Tap to see it bigger.
const AREA_PREVIEWS = {
  about: 'the About card on the home page', colors: 'the color choices on the request form', prices: 'the price estimate on the request form',
  wording: '"How it works" on the home page', vacation: 'the notice at the top of the home page', reviews: 'reviews on the home page',
  faq: 'the FAQ at the bottom of the home page', 'text-menu': 'the menu buttons', 'text-form': 'the request form', 'text-gallery': 'the past work page',
  'text-steps': 'an order on My Requests'
};
function areaPreview(name) {
  const where = AREA_PREVIEWS[name];
  if (!where) return '';
  return `<figure class="area-preview">
    <a href="previews/${name}.jpg" target="_blank" rel="noopener"><img src="previews/${name}.jpg" alt="Example of ${esc(where)}" loading="lazy" /></a>
    <figcaption>Where this shows: ${esc(where)} (example)</figcaption>
  </figure>`;
}

// Settings -> Site text.
function renderSiteTextSettings(d) {
  const own = d.siteText = d.siteText || {};
  return `<div class="card">
    <h3 class="card-title">Site text</h3>
    <div class="field-help" style="margin-bottom:10px;">Change any of these. A change is a <strong>draft</strong> (customers still see the original) until you tick <strong>Live</strong> and save. Leave a box blank for the original wording.</div>
    ${renderPreviewSwitch()}
    ${SITE_TEXT.map(([group, rows]) => `<fieldset class="owner-edit-item">
      <legend>${esc(group)}</legend>
      ${areaPreview({ 'Home and menu': 'text-menu', 'Request form': 'text-form', 'Past work': 'text-gallery', 'Order steps customers see': 'text-steps' }[group])}
      ${rows.map(([k, label, def]) => {
        const v = own[k] || {};
        const status = !String(v.text || '').trim() ? 'Original' : v.live ? 'Live' : 'Draft';
        const long = def.length > 60;
        return `<div class="field site-text-row">
          <label for="st-${k}">${esc(label)} <span class="draft-tag ${status === 'Live' ? 'live' : ''}" id="st-status-${k}">${status}</span></label>
          ${long ? `<textarea id="st-${k}" rows="2" maxlength="400" placeholder="${esc(def)}" oninput="siteTextSet('${k}', 'text', this.value)">${esc(v.text || '')}</textarea>`
            : `<input type="text" id="st-${k}" maxlength="400" value="${esc(v.text || '')}" placeholder="${esc(def)}" oninput="siteTextSet('${k}', 'text', this.value)" />`}
          <label class="special-order-check"><input type="checkbox" id="st-live-${k}" ${v.live ? 'checked' : ''} onchange="siteTextSet('${k}', 'live', this.checked)" /> Live</label>
        </div>`;
      }).join('')}
    </fieldset>`).join('')}
  </div>`;
}
function siteTextSet(k, field, value) {
  const own = state.settingsDraft.siteText = state.settingsDraft.siteText || {};
  own[k] = { ...(own[k] || { text: '', live: false }), [field]: value };
  const el = document.getElementById(`st-status-${k}`);
  if (el) {
    const status = !String(own[k].text || '').trim() ? 'Original' : own[k].live ? 'Live' : 'Draft';
    el.textContent = status;
    el.classList.toggle('live', status === 'Live');
  }
}

// Settings -> FAQ.
function renderFaqSettings(d) {
  d.faq = d.faq || [];
  return `<div class="card">
    <h3 class="card-title">FAQ</h3>
    <div class="field-help" style="margin-bottom:10px;">Questions and answers for the home page. Each one stays a <strong>draft</strong> (hidden) until you tick <strong>Live</strong> and save. Leave a blank line between paragraphs.</div>
    ${renderPreviewSwitch()}
    ${d.faq.map((f, n) => `<div class="item-block" style="margin-bottom:10px;">
      <div class="field"><label for="faq-q-${n}">Question ${n + 1}</label>
        <input type="text" id="faq-q-${n}" maxlength="200" value="${esc(f.q || '')}" placeholder="e.g. How long does an order take?" oninput="state.settingsDraft.faq[${n}].q = this.value" /></div>
      <div class="field"><label for="faq-a-${n}">Answer</label>
        <textarea id="faq-a-${n}" maxlength="2000" oninput="state.settingsDraft.faq[${n}].a = this.value">${esc(f.a || '')}</textarea></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <label class="special-order-check" style="margin:0;"><input type="checkbox" id="faq-live-${n}" ${f.live ? 'checked' : ''} onchange="state.settingsDraft.faq[${n}].live = this.checked" /> Live (customers can see it)</label>
        ${n > 0 ? `<button type="button" class="btn-sm" onclick="moveFaq(${n}, -1)" aria-label="Move question ${n + 1} up">Move up</button>` : ''}
        <button type="button" class="btn-sm danger" onclick="state.settingsDraft.faq.splice(${n}, 1); render();" aria-label="Remove question ${n + 1}">Remove</button>
      </div>
    </div>`).join('')}
    ${d.faq.length < 30 ? `<button type="button" class="btn-sm" id="faq-add" onclick="state.settingsDraft.faq.push({ id: settingsId(), q: '', a: '', live: false }); render();">+ Add a question</button>` : ''}
  </div>`;
}
function moveFaq(n, by) {
  const list = state.settingsDraft.faq;
  const [f] = list.splice(n, 1);
  list.splice(n + by, 0, f);
  render();
}

// Settings -> Features.
function renderFeatureSettings(d) {
  d.features = d.features || {};
  return `<div class="card">
    <h3 class="card-title">Show or hide parts of the site</h3>
    <div class="field-help" style="margin-bottom:10px;">Untick anything you don't want customers to see, then save. Nothing is deleted; tick it again to bring it back.</div>
    ${FEATURE_SWITCHES.map(([k, label]) => `<label class="special-order-check feature-switch"><input type="checkbox" id="feature-${k}" ${d.features[k] === false ? '' : 'checked'}
      onchange="state.settingsDraft.features['${k}'] = this.checked ? true : false" /> ${esc(label)}</label>`).join('')}
  </div>`;
}


// ── ESTIMATES EVERYWHERE: per-color lines and designs priced like a request ──
// "White 60 g × $0.024 = $1.44" for each color of an item (one print), using that color's own rate.
function colorLines(item, grams, rules) {
  const each = colorGrams(item, grams);
  return itemParts(item).map((p, n) => {
    const rate = partRate(p, rules);
    const label = p.filType === 'special_order' ? `${p.name || 'Special order'} (special order roll)` : p.filType === 'leftover' ? `${p.name} (their leftover roll)` : (p.name || FIL_LABEL[p.filType] || 'Color');
    return `${label}: ${each[n].toFixed(1)} g × $${rate.toFixed(3)} = $${(each[n] * rate).toFixed(2)}`;
  });
}
function renderColorLines(item, grams, rules) {
  return itemParts(item).length > 1 || (item.colorId && rules.colorRates && typeof rules.colorRates[item.colorId] === 'number')
    ? `<div class="price-breakdown color-lines">${colorLines(item, grams, rules).map(esc).join('\n')}</div>` : '';
}

// A past-work design as a customer would first request it: its own color (else White), each part in its
// starting color, add-ons left off. Used for the price shown on the gallery and in the owner's design form.
// `colors` ({ partId: colorKey }, optional): the colors a customer picked under Color ideas.
// Owner-only hint under the design's flat fee box: the shop-wide fee plus this design's, added together.
// Owner: which "Only on products I choose" colors (like TPU) this design offers.
function renderShowColorsField(f) {
  const hid = (state.settings.colors || []).filter(c => c.hidden);
  if (!hid.length) return '';
  return `<fieldset class="field" style="margin-top:12px;"><legend>Extra colors this design offers</legend>
    <div class="field-help">These colors are hidden everywhere else. Tick the ones this design can be ordered in.</div>
    ${hid.map(c => `<label class="special-order-check"><input type="checkbox" id="gallery-showcolor-${esc(c.id)}" ${(f.showColors || []).includes(c.id) ? 'checked' : ''} onchange="toggleShowColor('${esc(c.id)}', this.checked)" /> ${esc(c.name)}</label>`).join('')}
  </fieldset>`;
}
function toggleShowColor(id, on) {
  const f = state.galleryForm; if (!f) return;
  f.showColors = (f.showColors || []).filter(x => x !== id);
  if (on) f.showColors.push(id);
}
function renderFlatFeeField(f) {
  return `<div class="field" style="max-width:260px;margin-top:12px;"><label for="gallery-flatfee">Flat fee for this design only ($, optional)</label>
      <input type="number" id="gallery-flatfee" min="0" step="0.5" value="${esc(f.flatFee ?? '')}" placeholder="0" oninput="updateGalleryForm('flatFee', this.value); const n = document.getElementById('flatfee-total'); if (n) n.textContent = flatFeeSum(this.value)" />
      <span class="hint" id="flatfee-total">${flatFeeSum(f.flatFee)}</span>
      <div class="field-help">Added on top of the shop-wide flat fee (Settings > Prices). Not used when this design has a set price.</div></div>`;
}
function flatFeeSum(v) {
  const shop = Number(currentRules().baseFee) || 0, own = Math.max(0, Number(v) || 0);
  return `Only you see this. The shop-wide flat fee (Settings > Prices) is $${shop.toFixed(2)}, so this design gets $${(shop + own).toFixed(2)} in all. Customers just see the price. It does not apply to designs with a set price.`;
}
function designEstimateItem(g, colors, opts) {
  const item = { ...blankItem(), ...galleryItemFields(g), mode: 'gallery' };
  if (colors) item.designParts.forEach(p => { if (colors[p.id]) p.colorId = colors[p.id]; });
  applyDesignOpts(item, opts);
  if ((item.designParts || []).length) applyPartColors(item); else ensureItemColor(item);
  return item;
}
// `opts` (design page only): the add-ons and logo the customer ticked there (`designOpts`).
function designEstimate(g, colors, opts) {
  if (g.price > 0 && !opts) return saleAdjust(g.price, saleFieldsFor(g, ((g.versions || [])[0] || {}).id));
  const item = designEstimateItem(g, colors, opts);
  if (fixedPrice(item) !== null) return calcPerPrint(0, 0, item);
  const mins = Number(item.knownMinutes) || g.minutes;
  return mins && Number(item.grams) > 0 ? calcPerPrint(mins, item.grams, item) : null;
}
// The design page's own choices before "Request this": optional add-on parts and the company logo.
function designOpts(id) {
  state.designOpts = state.designOpts || {};
  return state.designOpts[id] || (state.designOpts[id] = { include: {}, logo: false, version: '', edition: '', acc: {}, skipMain: false });
}
function applyDesignOpts(item, opts) {
  if (!opts) return item;
  const dg = item.galleryId && state.gallery.find(x => x.id === item.galleryId);
  if (dg && (dg.versions || []).length) applyVersion(item, dg, opts.version);
  if (dg && (dg.editions || []).length) applyEdition(item, dg, opts.edition);
  (item.designParts || []).forEach(p => { if (p.optional) p.include = p.swap && dg ? swapChosen(dg, p) : !!opts.include[p.id]; });
  item.logo = featureOn('logoAddOn') && !!opts.logo;
  return item;
}
function refreshDesignPrice(id, focusId) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return;
  savePreorderPicks(id);
  setTimeout(() => refreshBuyBar(id), 0);
  if (document.getElementById('color-ideas')) { refreshColorIdeas(id, focusId); return; }
  const el = document.getElementById('work-price');
  if (el) { el.innerHTML = renderWorkPrice(g); paintColorPreviews(); }
  if (focusId) document.getElementById(focusId)?.focus();
}
// On the design page: is this swap part the one picked (the first one until the customer picks another)?
// The customer's choice among parts that replace each other: one round-button group per choice name, shown in the color picker area.
function renderSwapPicker(g) {
  if (!featureOn('designParts')) return '';
  const parts = curParts(g), names = [...new Set(parts.filter(p => p.swap).map(p => p.swap))];
  return names.map(n => `<fieldset class="swap-pick"><legend>${esc(n)}: pick one</legend>${parts.filter(p => p.swap === n).map(p => `<label class="special-order-check"><input type="radio" name="design-swap-${esc(n)}" id="design-swap-${esc(p.id)}" ${swapChosen(g, p) ? 'checked' : ''} onchange="setDesignAddOn('${esc(g.id)}', '${esc(p.id)}', true, 0)" /> ${esc(p.name)}${p.price && g.price > 0 ? ` (+$${p.price.toFixed(2)})` : ''}</label>`).join('')}</fieldset>`).join('');
}
function swapChosen(g, p) {
  const inc = designOpts(g.id).include, same = curParts(g).filter(q => q.swap === p.swap);
  return same.some(q => inc[q.id]) ? !!inc[p.id] : same[0] === p;
}
function setDesignAddOn(id, partId, on, k) {
  const g = state.gallery.find(x => x.id === id), part = g && curParts(g).find(x => x.id === partId);
  if (part && part.swap) { const inc = designOpts(id).include; curParts(g).forEach(q => { if (q.swap === part.swap) inc[q.id] = q.id === partId; }); }
  else designOpts(id).include[partId] = !!on;
  refreshDesignPrice(id, part && part.swap ? `design-swap-${partId}` : `design-add-${k}`);
}
function setDesignLogo(id, on) {
  designOpts(id).logo = !!on;
  refreshDesignPrice(id, 'design-logo');
}

// Owner's edit form: the price for one item with today's prices (an order being reviewed has no saved prices yet).
function renderOeEstimate(it) {
  const d = oeDraft();
  const rules = rulesFor(d || {});
  it.designFee = ownerDesignFee(it);
  const set = fixedPrice({ ...it, setPrice: ownerSetPrice(it) });
  const fixed = set === null ? null : set + addOnCharge(it, rules);
  const qty = Math.max(1, parseInt(it.qty, 10) || 1);
  if (fixed !== null) return `<div class="price-big">$${(fixed * qty).toFixed(2)}</div><div class="field-help">Fixed price: $${fixed.toFixed(2)} each${qty > 1 ? ` × ${qty}` : ''}.</div>`;
  const minutes = Number(it.minutes) || Number(it.knownMinutes) || 0;
  const grams = Number(it.grams) || 0;
  if (!minutes || !grams) return `<div class="field-help">Add print time and grams to see the price.</div>`;
  const per = printPrice(minutes, grams, it, rules);
  return `<div class="price-big">$${(per * qty).toFixed(2)}</div>
    <div class="field-help">$${per.toFixed(2)} each${qty > 1 ? ` × ${qty}` : ''} · ${fmtTime(minutes)} · today's prices, including each color's own price per gram${usesSpecialSpool(it) ? ' (plus the special order roll)' : ''}.</div>
    <div class="price-breakdown">${priceBreakdown(minutes, grams, colorsRate(it, rules, grams), qty, rules)}</div>
    ${renderColorLines(it, grams, rules)}`;
}
function updateOeEstimate(i) {
  const it = oeItem(i);
  const el = document.getElementById(`oe-est-${i}`);
  if (it && el) el.innerHTML = renderOeEstimate(it);
}
// Owner's colors for parts (all colors, in stock or not), in the same shape as partColorChoices.
function ownerPartChoices() {
  return oeColorChoices().map(c => ({ key: c.value, name: c.part.name, colorId: c.part.colorId, filType: c.part.filType, hex: '' }));
}
function oePartColor(i, k, key) {
  const it = oeItem(i);
  if (!it || !it.designParts[k]) return;
  it.designParts[k].colorId = key;
  applyPartColors(it, ownerPartChoices());
  render();
}
function oePartInclude(i, k, on) {
  const it = oeItem(i);
  if (!it || !it.designParts[k]) return;
  const part = it.designParts[k];
  if (part.swap) swapPick(it.designParts, part); else part.include = !!on;
  applyPartColors(it, ownerPartChoices());
  render();
}
function oeExtraGrams(i, j, value) {
  const it = oeItem(i);
  if (!it || !it.extraColors[j]) return;
  it.extraColors[j].grams = Number(value) > 0 ? Number(value) : null;
  updateOeEstimate(i);
}
function renderOePartColors(it, i) {
  const choices = ownerPartChoices();
  return `<div class="field">
    <div class="owner-order-summary-label">Parts (this design's colors come from its parts)</div>
    ${it.designParts.map((p, k) => `<div class="part-color-row">
      ${p.photo ? thumbImg(p.photo, '', 'thumb', 'class="part-thumb"') : ''}
      <div class="field">
        ${p.optional ? `<label class="special-order-check part-add"><input type="${p.swap ? 'radio' : 'checkbox'}" ${p.swap ? `name="oe-swap-${i}-${esc(p.swap)}"` : ''} id="oe-part-add-${i}-${k}" ${p.include ? 'checked' : ''} onchange="oePartInclude(${i}, ${k}, this.checked)" /> ${p.swap ? `${esc(p.swap)}: ${esc(p.name)}` : `Include add-on: ${esc(p.name)}`}</label>` : ''}
        ${p.optional && !p.include ? '' : `<label for="oe-part-color-${i}-${k}">${esc(p.name)}${p.grams ? ` (${p.grams} g)` : ''}</label>
        <div class="color-pick">${colorDot(p.colorId)}<select id="oe-part-color-${i}-${k}" class="color-select" style="${colorTextStyle(p.colorId)}" onchange="oePartColor(${i}, ${k}, this.value)">
          ${partChoicesFor(it.designParts, p, it.groupMerge, choices).map(c => `<option value="${esc(c.key)}" style="${colorTextStyle(c.key)}" ${c.key === p.colorId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select></div>`}
      </div>
    </div>`).join('')}
  </div>`;
}

// ── BACK TO TOP (phones) ──────────────────────────────────────────────────
// A small arrow in the corner once you've scrolled down a long page. It sits outside the redrawn page,
// so it's made once; only shown on narrow screens (styles.css).
function setupBackToTop() {
  if (document.getElementById('back-to-top')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'back-to-top';
  btn.className = 'back-to-top';
  btn.setAttribute('aria-label', 'Back to top');
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  btn.onclick = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.getElementById('main')?.focus({ preventScroll: true });
  };
  document.body.appendChild(btn);
  const update = () => btn.classList.toggle('show', window.scrollY > 600);
  window.addEventListener('scroll', update, { passive: true });
  update();
}

// ── COLOR PREVIEW PHOTOS ─────────────────────────────────────────────────
// A design can have a photo where every part is a different flat color (a slicer or CAD render works well).
// The owner's browser finds those color regions once; each region is linked to a part. Customers then see
// the photo repainted in any colors, keeping each face's light and dark so it still looks like the photo.

function cmLab(r, g, b) {
  const lin = v => { v /= 255; return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92; };
  const R = lin(r), G = lin(g), B = lin(b);
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = f(R * 0.2126 + G * 0.7152 + B * 0.0722), z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
// How different two colors look, forgiving shading: a colored part's lit and shaded faces share a hue,
// so for two colored pixels the hue counts most; grays are told apart by lightness.
function cmDistance(p, q) {
  const cp = Math.hypot(p[1], p[2]), cq = Math.hypot(q[1], q[2]);
  if (cp > 14 && cq > 14) {
    let dh = Math.abs(Math.atan2(p[2], p[1]) - Math.atan2(q[2], q[1])) * 180 / Math.PI;
    if (dh > 180) dh = 360 - dh;
    return dh * 0.7 + Math.abs(p[0] - q[0]) * 0.12 + Math.abs(cp - cq) * 0.08;
  }
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
function cmHex(rgb) { return '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); }
function cmRgb(hex) { const n = parseInt(String(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

// Finds the photo's color regions: [{ hex, share }], biggest first. `img` is { data, width, height } (RGBA).
function findColorRegions(img, detail) {
  const limit = detail === 'more' ? 6 : 10;
  const bins = new Map();
  const step = Math.max(1, Math.floor(Math.sqrt(img.width * img.height / 120000)));
  let total = 0;
  for (let y = 0; y < img.height; y += step) for (let x = 0; x < img.width; x += step) {
    const i = (y * img.width + x) * 4;
    if (img.data[i + 3] < 128) continue;
    const key = (img.data[i] >> 2) << 12 | (img.data[i + 1] >> 2) << 6 | (img.data[i + 2] >> 2);
    bins.set(key, (bins.get(key) || 0) + 1);
    total++;
  }
  const list = [...bins].map(([key, n]) => {
    const rgb = [((key >> 12) & 63) * 4 + 2, ((key >> 6) & 63) * 4 + 2, (key & 63) * 4 + 2];
    return { rgb, lab: cmLab(...rgb), n };
  }).sort((a, b) => b.n - a.n);
  let centers = [];
  list.forEach(b => {
    let best = null, bd = Infinity;
    centers.forEach(c => { const d = cmDistance(b.lab, c.lab); if (d < bd) { bd = d; best = c; } });
    if (best && bd < limit) {
      best.sum = best.sum.map((v, k) => v + b.rgb[k] * b.n);
      best.n += b.n;
    } else centers.push({ sum: b.rgb.map(v => v * b.n), n: b.n, lab: b.lab, seed: b.rgb });
  });
  centers.forEach(c => { c.rgb = c.sum.map(v => v / c.n); });
  // Small groups are usually the blended pixels along an edge between two parts; a small part (a clip,
  // a logo) is kept when its color isn't a mix of two bigger regions.
  const big = centers.filter(c => c.n / total >= 0.004);
  const isBlend = c => big.some(a => big.some(b => {
    if (a === b) return false;
    const ab = a.rgb.map((v, k) => b.rgb[k] - v), ac = c.rgb.map((v, k) => v - a.rgb[k]);
    const len = ab.reduce((s, v) => s + v * v, 0);
    const t = ab.reduce((s, v, k) => s + v * ac[k], 0) / (len || 1);
    if (t < 0.05 || t > 0.95) return false;
    return Math.hypot(...ac.map((v, k) => v - t * ab[k])) < 18;
  }));
  const kept = centers.filter(c => c.n / total >= 0.004 || (c.n / total >= 0.0004 && !isBlend(c)))
    .sort((a, b) => b.n - a.n).slice(0, 12);
  return kept.map(c => ({ hex: cmHex(c.rgb), share: Math.round(c.n / total * 1000) / 1000 }));
}

// Which region each pixel belongs to (by its nearest region color), with stray single pixels smoothed.
function labelPixels(img, hexes) {
  const labs = hexes.map(h => cmLab(...cmRgb(h)));
  const w = img.width, h = img.height, raw = new Uint8Array(w * h), cache = new Map();
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    const key = img.data[i] << 16 | img.data[i + 1] << 8 | img.data[i + 2];
    let best = cache.get(key);
    if (best === undefined) {
      const lab = cmLab(img.data[i], img.data[i + 1], img.data[i + 2]);
      let bd = Infinity;
      labs.forEach((c, k) => { const d = cmDistance(lab, c); if (d < bd) { bd = d; best = k; } });
      cache.set(key, best);
    }
    raw[p] = best;
  }
  const out = new Uint8Array(raw);
  const counts = new Uint8Array(hexes.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    counts.fill(0);
    let top = raw[p], topN = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const l = raw[p + dy * w + dx];
      if (++counts[l] > topN) { topN = counts[l]; top = l; }
    }
    if (topN >= 5) out[p] = top;
  }
  return out;
}

function cmHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hh = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh / 6, s, l];
}
function cmFromHsl(hh, s, l) {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(hh + 1 / 3) * 255, f(hh) * 255, f(hh - 1 / 3) * 255];
}
// Repaints the photo: each region whose part has a color (targets[k] = '#rrggbb') gets that color, with each
// pixel as much lighter or darker than the new color as it was than the region's own color.
// `bases` (optional) is each color's reference lightness; areas of one part share theirs so its faces keep their shading.
function recolorPixels(img, labels, hexes, targets, bases) {
  const out = new Uint8ClampedArray(img.data);
  const base = bases || hexes.map(h => cmHsl(...cmRgb(h))[2]);
  const want = targets.map(t => (t ? cmHsl(...cmRgb(t)) : null));
  for (let p = 0; p < labels.length; p++) {
    const k = labels[p], t = want[k];
    if (!t) continue;
    const i = p * 4, lp = cmHsl(img.data[i], img.data[i + 1], img.data[i + 2])[2], lc = base[k];
    const l = lp >= lc ? t[2] + (1 - t[2]) * (lp - lc) / ((1 - lc) || 1) : t[2] * lp / (lc || 1);
    const rgb = cmFromHsl(t[0], t[1], Math.max(0, Math.min(1, l)));
    out[i] = rgb[0]; out[i + 1] = rgb[1]; out[i + 2] = rgb[2];
  }
  return out;
}


// Saved on a design as colorMap: { photo, regions: [{ hexes, part }], combos: [{ id, name, colors: { partId: colorKey } }] }.
// A region (an area) is one or more found colors the owner joined; its part is a part id, or '' to leave it as
// it is (the background, shadows). Several areas can be one part. Combos are the owner's suggested colors.
function cleanColorMap(m, parts) {
  if (!m || typeof m !== 'object') return null;
  const photo = safeImageUrl(m.photo);
  if (!photo) return null;
  const ids = (parts || []).map(p => p.id);
  const regions = (Array.isArray(m.regions) ? m.regions : []).slice(0, 16).map(r => ({
    hexes: (r && Array.isArray(r.hexes) ? r.hexes : [r && r.hex]).filter(h => /^#[0-9a-f]{6}$/i.test(String(h))).slice(0, 16).map(h => h.toLowerCase()),
    part: r && ids.includes(r.part) ? r.part : '',
    also: r && Array.isArray(r.also) && ids.includes(r.part) ? [...new Set(r.also.filter(x => ids.includes(x) && x !== r.part))].slice(0, 12) : []   // other parts that use this same area
  })).filter(r => r.hexes.length);
  const combos = (Array.isArray(m.combos) ? m.combos : []).slice(0, 16).map((c, n) => {
    const colors = {};
    ids.forEach(id => { const k = c && c.colors && c.colors[id]; if (/^[a-z0-9-]{1,40}$/.test(String(k))) colors[id] = k; });
    return { id: /^[A-Za-z0-9_-]{1,40}$/.test(String(c && c.id)) ? c.id : `c${n + 1}`, name: cleanText(c && c.name, 40).trim(), colors, photo: safeImageUrl(c && c.photo) };
  });
  return { photo, photoAlt: safeImageUrl(m.photoAlt), regions, combos };
}

// A color key (a color's id, or black / white when no colors are set up; blank = White) as { name, hex }.
function cmColor(key) {
  const colors = state.settings.colors || [];
  const c = colors.find(x => x.id === key)
    || (key === 'black' ? colors.find(x => /^black$/i.test(String(x.name).trim())) || { name: 'Black', hex: '#1e1e24' } : null)
    || colors.find(x => /^white$/i.test(String(x.name).trim())) || { name: 'White', hex: '#f4f4f4' };
  return { name: c.name, hex: c.hex };
}
// Each part's color: the chosen one when it's one of `choices`, else the part's starting color, else White.
function cmPartColors(parts, chosen, choices) {
  const keys = choices.map(c => c.key);
  const white = (choices.find(c => /^white$/i.test(String(c.name).trim())) || choices[0] || { key: '' }).key;
  const out = {};
  parts.forEach(p => {
    const want = chosen && chosen[p.id], ok = partChoicesFor(parts, p, null, choices).map(c => c.key);
    out[p.id] = keys.includes(want) && ok.includes(want) ? want : ok.includes(p.defaultColor) ? p.defaultColor : ok.includes(white) ? white : ok[0] || white;
  });
  // Parts grouped together can't be separated: the first part of a group sets the color of the whole group.
  const lead = {};
  parts.forEach(p => { if (p.group) { if (lead[p.group] === undefined) lead[p.group] = out[p.id]; else out[p.id] = lead[p.group]; } });
  return out;
}
function cmUsable(m) { return !!(m && (m.regions.some(r => r.part) || m.combos.some(c => c.photo))); }
function cmHexes(m) { return m.regions.flatMap(r => r.hexes); }
// The part an area is painted as: its own part, or (when several parts share the area) the first of them that is in the order.
// `off(part)` says a part is not in this order (an unticked add-on, the pick-one choice not chosen).
function cmRegionPart(r, parts, off) {
  const ids = [r.part].concat(r.also || []).filter(id => id && parts.some(p => p.id === id));
  return ids.find(id => !(off && off(parts.find(p => p.id === id)))) || ids[0] || '';
}
function cmCanvas(m, parts, colors, label, cls = '', focus = -1, off = null) {
  const rp = r => cmRegionPart(r, parts, off);
  const on = r => !!rp(r);
  const hx = v => (/^#[0-9a-f]{6}$/i.test(String(v)) ? v : cmColor(v).hex);   // a color key, or a plain #rrggbb
  const targets = m.regions.flatMap(r => r.hexes.map(() => (on(r) ? hx(colors[rp(r)]) : null)));
  const groups = m.regions.flatMap(r => r.hexes.map(() => (on(r) ? parts.findIndex(p => p.id === rp(r)) : -1)));
  return `<canvas class="cm-canvas ${cls}" data-cm="${esc(JSON.stringify({ photo: m.photo, hexes: cmHexes(m), targets, groups, ...(focus >= 0 ? { focus } : {}) }))}" role="img" aria-label="${esc(label)}"></canvas>`;
}
// Each part's reference lightness: the average of its colors, weighted by how much of the picture each covers.
function cmBases(labels, hexes, groups) {
  const own = hexes.map(h => cmHsl(...cmRgb(h))[2]), count = new Array(hexes.length).fill(0);
  for (let p = 0; p < labels.length; p++) count[labels[p]]++;
  return own.map((l, k) => {
    if (groups[k] < 0) return l;
    let sum = 0, n = 0;
    groups.forEach((g, j) => { if (g === groups[k]) { sum += own[j] * count[j]; n += count[j]; } });
    return n ? sum / n : l;
  });
}
function cmDescribe(parts, colors) { return parts.map(p => `${p.name} in ${cmColor(colors[p.id]).name}`).join(', '); }
// A color's name written in that color on one dark gray (bold, so 3:1 contrast is enough). Colors too dark
// to read there (black, navy) are lightened just enough; the dot beside the picker shows the true color.
const COLOR_TEXT_BG = '#1c1c21';
function cmLuminance(rgb) {
  const lum = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
}
function colorTextStyle(key) {
  const bg = cmLuminance(cmRgb(COLOR_TEXT_BG));
  let rgb = cmRgb(cmColor(key).hex);
  for (let n = 0; n < 40 && (cmLuminance(rgb) + 0.05) / (bg + 0.05) < 3; n++) rgb = rgb.map(v => v + (255 - v) * 0.06);
  return `color:${cmHex(rgb)};background-color:${COLOR_TEXT_BG}`;
}
// A big dot in the true color (real black included) beside each color picker.
function colorDot(key) { return `<span class="color-dot" style="background:${esc(cmColor(key).hex)}" aria-hidden="true"></span>`; }
// Parts with no area in the picture (like a copied set before a picture shows it): their color can't be shown.
function cmMissing(m, parts) { return parts.filter(p => !m.regions.some(r => r.part === p.id || (r.also || []).includes(p.id))); }
function cmLegend(parts, colors, m) {
  const missing = cmMissing(m, parts).map(p => p.id);
  return `<ul class="cm-legend">${parts.map(p => { const c = cmColor(colors[p.id]); return `<li><span class="swatch" style="background:${esc(c.hex)}" aria-hidden="true"></span>${esc(p.name)}: <span class="color-name" style="${colorTextStyle(colors[p.id])}">${esc(c.name)}</span>${missing.includes(p.id) ? ' <span class="gallery-meta">(not shown in the picture)</span>' : ''}</li>`; }).join('')}</ul>`;
}

// Painting: photos are read once, each pixel's area is worked out once per photo, and finished pictures are kept.
const cmImages = new Map(), cmLabelCache = new Map(), cmPainted = new Map();
function cmPixels(photo) {
  if (!cmImages.has(photo)) cmImages.set(photo, new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve(ctx.getImageData(0, 0, c.width, c.height));
      } catch (e) { resolve(null); }   // a photo from a site that doesn't allow reading it
    };
    img.onerror = () => resolve(null);
    img.src = photo;
  }));
  return cmImages.get(photo);
}
// The site's address in the bottom corner of every repainted picture (in the canvas itself, so a saved photo keeps it).
const CM_WATERMARK = 'soloprint.vercel.app';
function cmWatermark(ctx, w, h) {
  const size = Math.max(11, Math.round(Math.min(w, h) * 0.04)), pad = Math.round(size * 0.6);
  ctx.save();
  ctx.font = `700 ${size}px system-ui, Arial, sans-serif`;
  ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, size * 0.22);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.strokeText(CM_WATERMARK, w - pad, h - pad);
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(CM_WATERMARK, w - pad, h - pad);
  ctx.restore();
}
async function paintColorPreviews() {
  for (const cv of document.querySelectorAll('canvas[data-cm]')) {
    const spec = cv.dataset.cm;
    if (cv.dataset.painted === spec) continue;
    cv.dataset.painted = spec;
    let s;
    try { s = JSON.parse(spec); } catch (e) { continue; }
    const img = await cmPixels(s.photo);
    if (!cv.isConnected) continue;
    if (!img) {
      const el = document.createElement('img');
      el.src = s.photo; el.alt = cv.getAttribute('aria-label') || ''; el.className = cv.className;   // a photo that can't be read: ready-made picture, else the photo as it is
      cv.replaceWith(el);
      continue;
    }
    let data = cmPainted.get(spec);
    if (!data) {
      const lk = s.photo + '|' + s.hexes.join(',');
      if (!cmLabelCache.has(lk)) cmLabelCache.set(lk, labelPixels(img, s.hexes));
      const labels = cmLabelCache.get(lk);
      if (s.mask) {
        // One area in its own color, everything else faded, so the owner can see which area it is.
        data = new Uint8ClampedArray(img.data);
        for (let p = 0; p < labels.length; p++) if (!s.mask.includes(labels[p])) for (let k = 0; k < 3; k++) data[p * 4 + k] = 235 + data[p * 4 + k] * 0.08;
      } else {
        data = recolorPixels(img, labels, s.hexes, s.targets, s.groups ? cmBases(labels, s.hexes, s.groups) : null);
        // One part on its own: everything else faded, so it's clear which piece to print.
        if (s.groups && typeof s.focus === 'number') for (let p = 0; p < labels.length; p++) if (s.groups[labels[p]] !== s.focus) for (let k = 0; k < 3; k++) data[p * 4 + k] = 235 + data[p * 4 + k] * 0.08;
      }
      if (cmPainted.size > 60) cmPainted.clear();
      cmPainted.set(spec, data);
    }
    cv.width = img.width; cv.height = img.height;
    const g2 = cv.getContext('2d');
    g2.putImageData(new ImageData(data, img.width, img.height), 0, 0);
    if (!s.mask) cmWatermark(g2, img.width, img.height);   // a saved picture says where it came from
    cv.classList.add('cm-ready');
  }
  checkCmBackground();
  cm3dPaint();
}
// Owner's color-map form: an area that runs along most of the picture's edge is almost surely the background.
// Set to a part, every color change (and "Reverse colors") would repaint the background instead of the print.
async function checkCmBackground() {
  const el = document.getElementById('cm-bg-warn');
  const m = state.galleryForm && state.galleryForm.colorMap;
  if (!el || !m || !m.regions.length) return;
  const img = await cmPixels(m.photo);
  if (!img || !el.isConnected) return;
  const hexes = cmHexes(m), lk = m.photo + '|' + hexes.join(',');
  if (!cmLabelCache.has(lk)) cmLabelCache.set(lk, labelPixels(img, hexes));
  const labels = cmLabelCache.get(lk), w = img.width, h = img.height, edge = new Array(hexes.length).fill(0);
  let n = 0;
  const add = p => { edge[labels[p]]++; n++; };
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { add(y * w); add(y * w + w - 1); }
  let start = 0;
  const bad = [];
  m.regions.forEach((r, k) => {
    const s = r.hexes.reduce((t, x, j) => t + edge[start + j], 0);
    start += r.hexes.length;
    if (r.part && n && s / n > 0.4) bad.push(k);
  });
  el.innerHTML = bad.length ? `<div class="alert error" style="display:block;">${bad.map(k => `Area ${k + 1}`).join(' and ')} ${bad.length > 1 ? 'run' : 'runs'} along the edges of the picture, so ${bad.length > 1 ? 'they look' : 'it looks'} like the background, but ${bad.length > 1 ? 'they are' : 'it is'} set to a part. Then changing that part's color (or "Reverse colors") repaints the background instead of the print. If it is the background, set it to "Not a part (leave as is)".</div>` : '';
}

// ── Customers: the design page card ──
function cmView(g, combos) {
  state.cmView = state.cmView || {};
  const v = state.cmView[g.id] || (state.cmView[g.id] = { pick: '', own: {} });
  if (v.pick !== 'own' && !combos.some(c => c.id === v.pick) && !cmSavedFor(g.id).some(s => `s-${s.id}` === v.pick)) v.pick = combos[0] ? combos[0].id : 'own';
  return v;
}

// ── Reverse colors, and color combinations customers save on their own device ──
// With exactly 2 different colors on show, "reverse" swaps them (every part in one swaps to the other).
function reverseColors(colors) {
  const keys = [...new Set(Object.values(colors || {}))];
  if (keys.length !== 2) return null;
  const out = {};
  Object.keys(colors).forEach(id => { out[id] = colors[id] === keys[0] ? keys[1] : keys[0]; });
  return out;
}
const CM_SAVED_KEY = 'soloprint_saved_colors_v1';
function cmSavedAll() { try { return JSON.parse(localStorage.getItem(CM_SAVED_KEY)) || {}; } catch (e) { return {}; } }
function cmSavedWrite(all) { try { localStorage.setItem(CM_SAVED_KEY, JSON.stringify(all)); } catch (e) { /* not kept */ } }
// Saved combinations for a design, only those whose colors are all still available.
function cmSavedFor(gid) {
  const keys = partColorChoices(gid).map(c => c.key);
  return (cmSavedAll()[gid] || []).filter(s => s && s.colors && Object.values(s.colors).every(k => keys.includes(k)));
}
// The colors of the parts the customer gets: an add-on they haven't ticked doesn't count for "Reverse colors".
function cmOnShow(g, colors) {
  const opts = designOpts(g.id);
  return Object.fromEntries(Object.entries(colors || {}).filter(([id]) => { const p = curParts(g).find(x => x.id === id); return !p || !p.optional || (p.swap ? swapChosen(g, p) : opts.include[id]); }));
}
function cmSavedPick(g, v) { return cmSavedFor(g.id).find(s => `s-${s.id}` === v.pick); }
function reverseCmColors(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return;
  const colors = cmViewColors(id);
  const rev = reverseColors(cmOnShow(g, colors));
  if (!rev) return;
  const v = cmView(g, cmCombosFor(g, partColorChoices(g.id)));
  v.own = { ...colors, ...rev };
  v.pick = 'own';
  refreshColorIdeas(id, 'cm-reverse');
}
function saveCmColors(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return;
  const colors = cmViewColors(id);
  if (!colors) return;
  const name = (document.getElementById('cm-save-name')?.value || '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'My colors';
  const all = cmSavedAll();
  const list = (all[id] || []).slice(0, 9);
  const s = { id: 'u' + Date.now().toString(36), name, colors, sent: false };
  all[id] = [s].concat(list);
  cmSavedWrite(all);
  cmView(g, []).pick = `s-${s.id}`;
  refreshColorIdeas(id, `cm-pick-s-${s.id}`);
}
function removeCmSaved(id, sid) {
  const all = cmSavedAll();
  all[id] = (all[id] || []).filter(s => s.id !== sid);
  cmSavedWrite(all);
  const g = state.gallery.find(x => x.id === id);
  if (g) cmView(g, []).pick = '';
  refreshColorIdeas(id, 'cm-pick-own');
}
async function sendCmColors(id, sid) {
  const all = cmSavedAll();
  const s = (all[id] || []).find(x => x.id === sid);
  const msg = document.getElementById('cm-send-msg');
  if (!s) return;
  const btn = document.getElementById('cm-send');
  if (btn) btn.disabled = true;
  try {
    await supaFetch('/rpc/submit_color_idea', { method: 'POST', body: JSON.stringify({ p_design: id, p_name: s.name, p_colors: s.colors }) });
    s.sent = true;
    cmSavedWrite(all);
    refreshColorIdeas(id, 'cm-send-msg');
  } catch (e) {
    if (btn) btn.disabled = false;
    showAlert('cm-send-msg', "Couldn't send it just now. Please try again in a bit.", 'error');
  }
}
function cmCombosFor(g, choices) {
  const keys = choices.map(c => c.key);
  // Customers see ideas whose colors are all in stock; the owner sees every idea.
  return curColorMap(g).combos.filter(c => c.name && (state.ownerUnlocked || Object.values(c.colors).every(k => keys.includes(k))));
}
// On the design page an add-on part (or the pick-one choices not picked) the customer hasn't chosen: its color box is left out.
function partOffDesign(g, p) { return !!p.optional && !(p.swap ? swapChosen(g, p) : designOpts(g.id).include[p.id]); }
function cmShown(g) { return featureOn('colorIdeas') && featureOn('designParts') && curParts(g).length > 0 && cmUsable(curColorMap(g)); }
function cmViewColors(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g || !cmShown(g)) return null;
  const choices = partColorChoices(g.id), combos = cmCombosFor(g, choices), v = cmView(g, combos);
  const combo = combos.find(c => c.id === v.pick) || cmSavedPick(g, v);
  return cmPartColors(curParts(g), combo ? combo.colors : v.own, choices);
}
function renderColorIdeas(g) {
  if (!cmShown(g)) return '';
  const choices = partColorChoices(g.id), combos = cmCombosFor(g, choices), v = cmView(g, combos);
  const colors = cmViewColors(g.id), opts = designOpts(g.id);
  const price = designEstimate(g, colors, opts), item = designEstimateItem(g, colors, opts);
  return `<div class="card color-ideas step-card step-2" id="color-ideas">
    <h3 class="card-title">${esc(t('colorIdeasTitle'))}</h3>
    <div class="field-help" style="margin-bottom:10px;">${esc(t('colorIdeasNote'))}</div>
    ${versionEditionPickers(g, designOpts(g.id))}
    <div class="cm-layout"><div class="cm-photo-col">${cmSides(g, designOpts(g.id).version) ? `<div class="cm-sides" role="group" aria-label="Which side">${[['', 'Front'], ['back', 'Back']].map(([sd, lb]) => `<button type="button" class="btn-sm ${(designOpts(g.id).side || '') === sd ? 'on' : ''}" id="cm-side-${sd || 'front'}" aria-pressed="${(designOpts(g.id).side || '') === sd}" onclick="setCmSide('${esc(g.id)}', '${sd}')">${lb}</button>`).join('')}</div>` : ''}${(combos.find(c => c.id === v.pick) || {}).photo ? `<img class="cm-canvas cm-photo" src="${esc(combos.find(c => c.id === v.pick).photo)}" alt="${esc(`${g.title}: ${cmDescribe(g.parts, colors)}`)}" referrerpolicy="no-referrer" />` : cmCanvas(cmMapFor(g, designOpts(g.id).version, designOpts(g.id).side), g.parts, colors, `${g.title}: ${cmDescribe(g.parts, colors)}`, '', -1, p => partOffDesign(g, p))}</div>
    <div class="cm-controls">
    ${price !== null ? `<div class="cm-price live-price" id="cm-price" aria-live="polite"><div class="live-price-row"><span class="gallery-price">$${price.toFixed(2)}</span> <span class="gallery-meta">${galleryPriceLabel(g, opts)}, in these colors</span></div>
      ${g.price > 0 ? '' : renderColorLines(item, item.grams, currentRules())}</div>` : ''}
    <div class="cm-picks" role="group" aria-label="${esc(t('colorIdeasTitle'))}">
      ${v.pick === 'own' ? '<span class="cm-own-tag">Your own colors</span>' : ''}
      ${combos.map(c => `<button type="button" class="btn-sm" id="cm-pick-${esc(c.id)}" aria-pressed="${v.pick === c.id}" onclick="setCmPick('${esc(g.id)}', '${esc(c.id)}')">${esc(c.name)}</button>`).join('')}
      ${cmSavedFor(g.id).map(s => `<button type="button" class="btn-sm" id="cm-pick-s-${esc(s.id)}" aria-pressed="${v.pick === `s-${s.id}`}" onclick="setCmPick('${esc(g.id)}', 's-${esc(s.id)}')">${esc(s.name)} (mine)</button>`).join('')}
    </div>
    ${curColorMap(g).regions.some(r => r.part) ? `<div class="cm-own">${curParts(g).map((p, k) => partOffDesign(g, p) || (p.group && curParts(g).findIndex(q => q.group === p.group) !== k) ? '' : `<div class="field"><label for="cm-own-${k}">${esc(p.group || p.name)}${p.group ? ` (${esc(curParts(g).filter(q => q.group === p.group).map(q => q.name).join(', '))})` : ''}${cmMissing(g.colorMap, [p]).length ? ' (not shown in the picture)' : ''}</label>
      <div class="color-pick">${colorDot(colors[p.id])}<select id="cm-own-${k}" class="color-select" style="${colorTextStyle(colors[p.id])}" onchange="setCmOwn('${esc(g.id)}', '${esc(p.id)}', this.value, ${k})">
        ${partChoicesFor(curParts(g), p, null, choices).map(c => `<option value="${esc(c.key)}" style="${colorTextStyle(c.key)}" ${c.key === colors[p.id] ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select></div></div>`).join('')}</div>` : cmLegend(curParts(g).filter(p => !partOffDesign(g, p)), colors, curColorMap(g))}
    </div></div>
    ${renderCmSaveTools(g, v, colors)}
    <button class="btn-sm btn-buy" type="button" id="cm-request" onclick="requestGalleryItem('${esc(g.id)}', cmViewColors('${esc(g.id)}'))">${esc(t('colorIdeasRequest'))}</button>
    ${renderDepositSteps()}
  </div>`;
}
function renderCmSaveTools(g, v, colors) {
  const mine = cmSavedPick(g, v);
  const gid = esc(g.id);
  return `<div class="cm-tools">
    ${reverseColors(cmOnShow(g, colors)) ? `<button type="button" class="btn-sm" id="cm-reverse" onclick="reverseCmColors('${gid}')">Reverse colors</button>` : ''}
    <button type="button" class="btn-sm" id="cm-share" onclick="copyShareColors('${gid}')">Copy a link to these colors</button>
    ${mine ? `<div class="cm-saved-note">${mine.sent ? `<span id="cm-send-msg" tabindex="-1">Sent. Thank you! If I like it, I may add "${esc(mine.name)}" for everyone (I might change the name).</span>`
        : `<button type="button" class="btn-sm" id="cm-send" onclick="sendCmColors('${gid}', '${esc(mine.id)}')">Send to SoloPrint to share with everyone</button>
           <div class="alert error" id="cm-send-msg" tabindex="-1"></div>`}
      <button type="button" class="btn-sm danger" onclick="removeCmSaved('${gid}', '${esc(mine.id)}')">Remove my saved colors</button></div>`
      : `<div class="cm-save"><label for="cm-save-name">Save these colors</label>
        <div class="cm-save-row"><input type="text" id="cm-save-name" maxlength="40" placeholder="Name them, e.g. Sunset" />
        <button type="button" class="btn-sm" id="cm-save" onclick="saveCmColors('${gid}')">Save</button></div>
        <div class="field-help">Saved on this device. You can send ones you love to me to share with everyone.</div></div>`}
  </div>`;
}
function refreshColorIdeas(id, focusId) {
  const g = state.gallery.find(x => x.id === id);
  savePreorderPicks(id);
  setTimeout(() => refreshBuyBar(id), 0);
  const el = document.getElementById('color-ideas');
  if (!g || !el) { render(); return; }
  const before = (document.querySelector('#cm-price .gallery-price') || {}).textContent;
  el.outerHTML = renderColorIdeas(g);
  const nowEl = document.querySelector('#cm-price .gallery-price');
  if (nowEl && before && before !== nowEl.textContent) { const box = document.getElementById('cm-price'); box.classList.add('price-flash'); setTimeout(() => box.classList.remove('price-flash'), 900); }
  const price = document.getElementById('work-price');
  if (price) price.innerHTML = renderWorkPrice(g);
  paintColorPreviews();
  if (focusId) document.getElementById(focusId)?.focus();
}
function setCmPick(id, pick) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return;
  const v = cmView(g, cmCombosFor(g, partColorChoices(g.id)));
  // "Pick your own" starts from the colors on screen.
  if (pick === 'own' && v.pick !== 'own') v.own = cmViewColors(id);
  v.pick = pick;
  refreshColorIdeas(id, `cm-pick-${pick}`);
}
function setCmOwn(id, partId, key, k) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return;
  const v = cmView(g, cmCombosFor(g, partColorChoices(g.id)));
  if (v.pick !== 'own') { v.own = cmViewColors(id); v.pick = 'own'; }   // changing a color starts your own mix
  const mine = curParts(g).find(p => p.id === partId);
  curParts(g).forEach(p => { if (p.id === partId || (mine && mine.group && p.group === mine.group)) v.own[p.id] = key; });
  refreshColorIdeas(id, `cm-own-${k}`);
  softNote('Changing colors can change the price. The price shown updates as you go.');
}
// A small message that fades by itself and never takes focus or blocks a tap.
function softNote(text) {
  let el = document.getElementById('soft-note');
  if (!el) { el = document.createElement('div'); el.id = 'soft-note'; el.className = 'soft-note'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(softNote.t);
  softNote.t = setTimeout(() => el.classList.remove('show'), 6000);
}

// ── Owner: color ideas customers sent in (Designs page). Publishing adds one to the design's color ideas. ──
async function fetchColorIdeas() {
  if (state.colorIdeasLoading) return;
  state.colorIdeasLoading = true;
  try { state.colorIdeas = await supaFetch('/color_ideas?select=*&order=created_at.asc') || []; state.colorIdeasError = false; }
  catch (e) { state.colorIdeas = state.colorIdeas || []; state.colorIdeasError = true; }
  state.colorIdeasLoaded = true;
  state.colorIdeasLoading = false;
}
async function loadColorIdeas() { await fetchColorIdeas(); render(); }
// The bell (owner): each color idea a customer sent in, until it's published or dismissed.
function colorIdeaNotifications() {
  return (state.colorIdeas || []).map(c => {
    const g = state.gallery.find(x => x.id === c.design_id);
    const names = Object.values(c.colors || {}).map(k => cmColor(k).name);
    return { id: `idea-${c.id}`, batchId: '', at: c.created_at, title: `New color idea: "${c.name || 'Untitled'}"`,
      body: `${g ? g.title + ': ' : ''}${[...new Set(names)].join(' and ')}. Tap to publish or dismiss it.` };
  });
}
function openColorIdeaInbox() {
  setOwnerTab('gallery');
  const go = () => { const el = document.getElementById('color-inbox'); if (el) { el.scrollIntoView({ block: 'start' }); el.querySelector('button, input')?.focus(); } return !!el; };
  if (!go()) setTimeout(go, 600);
}
function renderColorIdeasInbox() {
  if (!state.colorIdeasLoaded) { if (!state.colorIdeasLoading) loadColorIdeas(); return ''; }
  const list = (state.colorIdeas || []).filter(c => state.gallery.some(g => g.id === c.design_id));
  if (state.colorIdeasError) return `<div class="alert error" style="display:block;">Couldn't load the color ideas people sent. If you haven't yet, run supabase/owner-tools.sql in the Supabase SQL Editor.</div>`;
  if (!list.length) return '';
  return `<div class="card" id="color-inbox"><h3 class="card-title">Color ideas people sent in (${list.length})</h3>
    <div class="field-help">Change the name if you like, then publish it to add it to that design's color ideas for everyone, or dismiss it.</div>
    ${list.map(c => {
      const g = state.gallery.find(x => x.id === c.design_id);
      const parts = g.parts || [];
      const colors = parts.length ? Object.fromEntries(parts.map(p => [p.id, (c.colors || {})[p.id] || p.defaultColor || 'white'])) : {};
      const full = g.colorMap && g.colorMap.combos.length >= 16;
      return `<div class="cm-combo" id="cmi-${esc(c.id)}">
        <div><strong>${esc(g.title)}</strong>: ${esc(parts.map(p => `${p.name} in ${cmColor((c.colors || {})[p.id]).name}`).join(', ') || 'no parts')}</div>
        <div class="field"><label for="cmi-name-${esc(c.id)}">Name to show</label><input type="text" id="cmi-name-${esc(c.id)}" maxlength="40" value="${esc(c.name)}" /></div>
        ${g.colorMap && cmUsable(g.colorMap) ? '' : '<div class="field-help">This design has no color ideas picture yet, so it can be published but won\'t show until you add one.</div>'}
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-sm" ${full || !g.colorMap ? 'disabled' : ''} onclick="publishColorIdea('${esc(c.id)}')">Publish for everyone</button>
          <button type="button" class="btn-sm danger" onclick="dismissColorIdea('${esc(c.id)}')">Dismiss</button>
        </div>${full ? '<div class="field-help">That design already has 16 color ideas.</div>' : ''}${g.colorMap ? '' : '<div class="field-help">Add the color ideas picture to this design first (edit it below).</div>'}
        <div class="alert error" id="cmi-err-${esc(c.id)}"></div></div>`;
    }).join('')}</div>`;
}
async function publishColorIdea(id) {
  const c = (state.colorIdeas || []).find(x => x.id === id);
  const g = c && state.gallery.find(x => x.id === c.design_id);
  if (!c || !g || !g.colorMap) return;
  const name = (document.getElementById(`cmi-name-${id}`)?.value || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!name) { showAlert(`cmi-err-${id}`, 'Give it a name first.', 'error'); return; }
  const ids = (g.parts || []).map(p => p.id);
  const colors = {};
  ids.forEach(pid => { if (c.colors && c.colors[pid]) colors[pid] = c.colors[pid]; });
  g.colorMap.combos.push({ id: 'c' + Date.now().toString(36), name, colors });
  try {
    await writeGalleryItem(g);
    await supaFetch(`/color_ideas?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Prefer': 'return=minimal' } });
  } catch (e) {
    g.colorMap.combos.pop();
    showAlert(`cmi-err-${id}`, "Couldn't publish it. If you were logged out, log in again and retry.", 'error');
    return;
  }
  state.colorIdeas = state.colorIdeas.filter(x => x.id !== id);
  render();
}
async function dismissColorIdea(id) {
  try { await supaFetch(`/color_ideas?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Prefer': 'return=minimal' } }); }
  catch (e) { showAlert(`cmi-err-${id}`, "Couldn't dismiss it. Try again.", 'error'); return; }
  state.colorIdeas = (state.colorIdeas || []).filter(x => x.id !== id);
  render();
}


// ── Send an automated email now (order screen > "Send an email now") ──
// Saving the order with manualEmail { key, at } makes the email script send that email (Code.gs emailsFor), through the
// same pipeline as the automatic ones. A manual review request or quote reminder also stamps the daily job's own marker
// (reviewRequestedAt / reminderSentAt) so the daily job doesn't send it a second time.
const MANUAL_EMAILS = [
  { key: 'review_request', label: 'Ask for a review', normally: 'Normally sent by itself about a week after an order ships.',
    ok: b => b.phase === 'delivered', need: 'Available once the order is Shipped.' },
  { key: 'reminder', label: 'Send a quote reminder', normally: 'Normally sent by itself 3 days after a quote with no answer.',
    ok: b => b.phase === 'quote_sent' && !b.customerApprovedAt, need: 'Available while a quote is waiting for their answer.' },
  { key: 'quote', label: 'Send the quote again', normally: 'Sent when you send the quote.',
    ok: b => b.phase === 'quote_sent', need: 'Available while the quote is sent.' },
  { key: 'confirmed', label: 'Send the payment request again', normally: 'Sent when you confirm the order.',
    ok: b => b.phase === 'order_received', need: 'Available while the order is confirmed and printing.' },
  { key: 'final_payment_needed', label: 'Send the final payment request again', normally: 'Sent when printing is done.',
    ok: b => b.phase === 'final_payment_needed', need: 'Available at Printing Complete.' },
  { key: 'delivered', label: 'Send the shipped email again', normally: 'Sent when you mark the order Shipped.',
    ok: b => b.phase === 'delivered', need: 'Available once the order is Shipped.' },
  { key: 'delivery_update', label: 'Send the shipping details', normally: 'Sent when you change shipping details on a shipped order.',
    ok: b => b.phase === 'delivered' && !!String(b.deliveryTracking || '').trim(), need: 'Available once a shipped order has tracking.' }
];
function hasEmailAddress(b) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.clientEmail || '')); }
function manualEmailLast(b, key) {
  const hit = (b.manualEmails || []).filter(m => m.key === key).pop();
  return hit ? hit.at : '';
}
function renderSendEmailFold(b) {
  const note = (state.emailSentNote || {})[b.id];
  const items = MANUAL_EMAILS.map(m => {
    const ok = hasEmailAddress(b) && m.ok(b);
    const last = manualEmailLast(b, m.key);
    return `<li class="send-email-row ${ok ? '' : 'off'}">
      <div><strong>${esc(m.label)}</strong><div class="field-help">${esc(ok ? m.normally : (hasEmailAddress(b) ? m.need : 'This order has no email address.'))}${last ? ` Last sent by you ${esc(formatAustinTime(last))}.` : ''}</div></div>
      <button type="button" class="btn-sm" id="send-email-${esc(m.key)}-${esc(b.id)}" ${ok ? '' : 'disabled'} onclick="askSendEmail('${esc(b.id)}', '${m.key}')">Preview and send</button>
    </li>`;
  }).join('');
  return `<details class="desk-fold" id="send-email-fold-${esc(b.id)}" ${note ? 'open' : ''}><summary>Send an email now</summary>
    ${note ? `<div class="alert success" style="display:block;" role="status">${esc(note)}</div>` : ''}
    <div class="field-help">The automatic emails, sent when you choose. You see the exact email first and confirm. It goes out within a minute or two.</div>
    <ul class="send-email-list">${items}</ul></details>`;
}
function manualEmailPreview(b, key) { return stepEmailPreview(b, key); }
// The email a customer would get, filled in the way Code.gs `emailVars` fills it. `o` is the order as it will be
// saved (a copy with the step applied), `extra` adds values like amountPaid.
function stepEmailPreview(o, key, extra) {
  const custom = state.settings.emails || {}, tpl = emailTemplate(key, custom), rules = rulesFor(o);
  const vars = Object.assign(practiceVars(o), extra || {});
  vars.name = String(o.clientName || '').trim() || 'there';
  vars.orderLink = orderLinkFor(o);
  vars.reviewLink = vars.orderLink + '&review=1';
  const roll = rollCharge(o, rules);
  vars.specialRoll = roll ? roll.toFixed(2) : '';
  vars.extraCharges = extraCharges(o).map(c => `${c.label}: $${c.amount.toFixed(2)}`).join('\n');
  vars.designTermsNote = o.designTerms ? 'This order includes a custom design. When you approve your quote, you will be asked to read and agree to my custom design terms.' : '';
  vars.photo = (Array.isArray(o.finishedPhotos) ? o.finishedPhotos : []).filter(u => /^https:\/\//.test(String(u)))[0] || '';
  vars.delivery = ['', o.deliveryDate && `Ship date: ${o.deliveryDate}`, o.deliveryTracking && `Tracking number: ${o.deliveryTracking}`, o.deliveryNotes && `Notes: ${o.deliveryNotes}`].filter(x => x !== '' && x).join('\n');
  vars.queueNote = preorderQueueNote(o, state.settings) || featureOn('queue') ? preorderQueueNote(o, state.settings) || queueNoteText(o, queueFromOrders(state.batches.map(x => (x.id === o.id ? o : x))), rules) : '';
  vars.detailsItems = [vars.itemsWithPrices, vars.specialRoll ? 'Special order roll: $' + vars.specialRoll : '', vars.extraCharges, vars.total ? 'Total: $' + vars.total : ''].filter(Boolean).join('\n\n');
  vars.invoiceSummary = invoiceSummary(vars, o, o.items.every(itemPriced) ? orderSum(o) : 0, rules);
  vars.footer = renderEmailText(emailTemplate('footer', custom).body, vars);
  return { subject: renderEmailText(tpl.subject, vars).replace(/\s*\n\s*/g, ' '), body: renderEmailText(tpl.body, vars) };
}
// Before a step that emails the customer: the exact email in boxes the owner can change, then
// "Send email and continue", "Don't send email, continue" or "Cancel, go back".
// Resolves { choice: 'send' | 'skip' | 'cancel', edited: { subject, body } | null } (edited only when they changed it).
function emailPopup(b, preview, ask) {
  return new Promise(resolve => {
    const opener = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'mail-modal-backdrop';
    wrap.innerHTML = `<div class="mail-modal wide" role="dialog" aria-modal="true" aria-labelledby="mail-modal-title">
      <h3 id="mail-modal-title">Send this email?</h3>
      <p class="mail-ask"></p>
      <p class="send-to"></p>
      <div class="field"><label for="mp-subject">Subject</label><input type="text" id="mp-subject" class="mp-subject" maxlength="200" /></div>
      <div class="field"><label for="mp-body">Email</label><textarea id="mp-body" class="mp-body" rows="12" maxlength="10000" spellcheck="true"></textarea></div>
      <div class="field-help">Change anything you like: this email is sent exactly as shown. To change it for every order, edit it in Settings > Emails.</div>
      <button type="button" class="btn-link" id="mp-reset">Undo my changes</button>
      <div class="mail-modal-buttons">
        <button type="button" class="btn-primary" data-send="1">Send email and continue</button>
        <button type="button" class="btn-secondary" data-send="0">Don't send email, continue</button>
        <button type="button" class="btn-link" data-send="x">Cancel, go back</button>
      </div></div>`;
    wrap.querySelector('.mail-ask').textContent = ask || 'Email the customer about this step?';
    wrap.querySelector('.send-to').textContent = `To: ${b.clientName ? b.clientName + ' ' : ''}<${b.clientEmail}>`;
    const subj = wrap.querySelector('#mp-subject'), body = wrap.querySelector('#mp-body');
    subj.value = preview.subject;
    body.value = preview.body;
    wrap.querySelector('#mp-reset').addEventListener('click', () => { subj.value = preview.subject; body.value = preview.body; body.focus(); });
    const done = choice => {
      wrap.remove();
      document.removeEventListener('keydown', onKey);
      if (choice === 'cancel' && opener && opener.focus) opener.focus();
      const changed = subj.value !== preview.subject || body.value !== preview.body;
      resolve({ choice, edited: choice === 'send' && changed && body.value.trim() ? { subject: subj.value.replace(/\s+/g, ' ').trim().slice(0, 200), body: body.value.slice(0, 10000) } : null });
    };
    const onKey = e => { if (e.key === 'Escape') done('cancel'); };
    wrap.addEventListener('click', e => {
      const v = e.target.closest && e.target.closest('button[data-send]');
      if (!v && e.target !== wrap) return;
      done(!v ? 'cancel' : v.dataset.send === '1' ? 'send' : v.dataset.send === '0' ? 'skip' : 'cancel');
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    wrap.querySelector('button[data-send="1"]').focus();
  });
}
function askSendEmail(id, key) {
  const b = state.batches.find(x => x.id === id), m = MANUAL_EMAILS.find(x => x.key === key);
  if (!b || !m || !m.ok(b) || !hasEmailAddress(b)) return;
  const p = manualEmailPreview(b, key);
  const opener = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'mail-modal-backdrop';
  wrap.innerHTML = `<div class="mail-modal wide" role="dialog" aria-modal="true" aria-labelledby="send-modal-title">
    <h3 id="send-modal-title">Send this email?</h3>
    <p class="send-to"></p>
    <div class="field"><label for="mp-subject">Subject</label><input type="text" id="mp-subject" class="mp-subject" maxlength="200" /></div>
    <div class="field"><label for="mp-body">Email</label><textarea id="mp-body" class="mp-body" rows="12" maxlength="10000" spellcheck="true"></textarea></div>
    <div class="field-help">Change anything you like: this one email is sent exactly as shown. To change it for every order, edit it in Settings > Emails. If you leave it as is, lines that depend on the moment (like their place in line) are filled in when it sends.</div>
    <button type="button" class="btn-link" id="mp-reset">Undo my changes</button>
    <div class="mail-modal-buttons"><button type="button" class="btn-primary" data-go="1">Send email</button><button type="button" class="btn-secondary" data-go="0">Cancel</button></div></div>`;
  wrap.querySelector('.send-to').textContent = `To: ${b.clientName ? b.clientName + ' ' : ''}<${b.clientEmail}>`;
  const subj = wrap.querySelector('#mp-subject'), body = wrap.querySelector('#mp-body');
  subj.value = p.subject;
  body.value = p.body;
  wrap.querySelector('#mp-reset').addEventListener('click', () => { subj.value = p.subject; body.value = p.body; body.focus(); });
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); if (opener && opener.focus) opener.focus(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('click', e => {
    const v = e.target.closest && e.target.closest('button[data-go]');
    if (!v && e.target !== wrap) return;
    const go = v && v.dataset.go === '1';
    const edited = subj.value !== p.subject || body.value !== p.body ? { subject: subj.value.trim(), body: body.value } : null;
    if (go && edited && (!edited.subject || !edited.body.trim())) { alert('The subject and the email both need some text.'); return; }
    close();
    if (go) sendManualEmail(id, key, edited);
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  wrap.querySelector('button').focus();
}
async function sendManualEmail(id, key, edited) {
  const b = state.batches.find(x => x.id === id), m = MANUAL_EMAILS.find(x => x.key === key);
  if (!b || !m || !m.ok(b) || !hasEmailAddress(b)) return;
  const now = new Date().toISOString();
  // Edited in the pop-up: the email script sends exactly this subject and text. Otherwise it fills in the template itself.
  b.manualEmail = edited ? { key, at: now, subject: edited.subject.slice(0, 200), body: edited.body.slice(0, 10000) } : { key, at: now };
  b.manualEmails = [...(b.manualEmails || []), { key, at: now }].slice(-30);
  if (key === 'review_request') b.reviewRequestedAt = now;
  if (key === 'reminder') b.reminderSentAt = now;
  state.emailSentNote = { ...(state.emailSentNote || {}), [id]: `"${m.label}" is on its way to ${b.clientEmail}. It goes out within a minute or two.` };
  try { await upsertBatch(b); }
  catch (e) { delete state.emailSentNote[id]; alert("Couldn't save, so nothing was sent. If you were logged out, log in again and retry."); }
  render();
}

// The picture customers color: the design's color picture, or the selected version's own picture, front or back.
// The color picture for the chosen version: its own set-up, else its old front/back pictures on the main areas, else the design's.
function curColorMap(g, vid) {
  const vs = g.versions || [];
  const v = vs.length ? (vid === undefined ? versionOf(g, designOpts(g.id).version) : vs.find(x => x.id === vid) || versionOf(g, vid)) : null;
  if (v && v.colorMap && v.colorMap.photo) return v.colorMap;
  if (v && v.photo && g.colorMap) return { ...g.colorMap, photo: v.photo, photoAlt: v.photoAlt || '' };
  return g.colorMap;
}
function cmMapFor(g, versionId, side) {
  const m = curColorMap(g, versionId);
  return m && side === 'back' && m.photoAlt ? { ...m, photo: m.photoAlt } : m;
}
function cmSides(g, versionId) {
  const m = curColorMap(g, versionId);
  return !!(m && m.photoAlt);
}
function setCmSide(id, side) { designOpts(id).side = side; refreshColorIdeas(id, `cm-side-${side || 'front'}`); }
// ── Request form: their chosen part colors on the photo ──
function cmRequestPreview(item) {
  if (!featureOn('colorIdeas')) return '';
  const g = state.gallery.find(x => x.id === item.galleryId);
  if (!g || !cmUsable(curColorMap(g, item.versionId))) return '';
  const parts = item.designParts || [];
  const colors = Object.fromEntries(parts.map(p => [p.id, p.colorId]));
  return `<div class="cm-request">${cmCanvas(cmMapFor(g, item.versionId, ''), parts, colors, `${g.title}: ${cmDescribe(parts, colors)}`, 'cm-small', -1, p => !!p.optional && !p.include)}
    <div class="field-help">${esc(t('colorIdeasYours'))}</div></div>`;
}

// ── Owner: set up the photo, match areas to parts, and make color ideas ──
function renderColorMapForm(f) {
  if (formFolded('color') && f.colorMap) return `<fieldset class="owner-edit-item" id="form-color"><legend>Color ideas photo (optional)</legend><div class="field-help">A color ideas picture is set up with ${(f.colorMap.combos || []).length} color idea${(f.colorMap.combos || []).length === 1 ? '' : 's'}.</div><button type="button" class="btn-sm" id="open-color" onclick="openFormFold('color')">Show and edit the color ideas</button></fieldset>`;
  const parts = cleanDesignParts(f.parts);
  const m = f.colorMap;
  const choices = ownerPartChoices();
  const comboColors = c => cmPartColors(parts, c.colors, choices);
  return `<fieldset class="owner-edit-item" id="color-map-form">
    <legend>Color ideas photo (optional)</legend>
    <div class="field-help" style="margin-bottom:8px;">Upload a picture where every part is a different solid color (a slicer or CAD screenshot works best). The site finds each colored area; you say which part each one is, then add color ideas. Customers see the picture repainted in those colors, with the same light and shadow.</div>
    <label class="btn-sm">${m ? 'Change picture' : 'Upload picture'}
      <input type="file" accept="image/*" id="cm-upload" onchange="uploadColorMapPhoto(this.files[0]); this.value='';" style="display:none;" /></label>
    ${m ? '<button type="button" class="btn-sm danger" onclick="state.galleryForm.colorMap = null; state.cmJoin = []; render();">Remove picture</button>' : ''}
    <span class="field-help" id="cm-status" role="status"></span>
    ${renderCm3d()}
    ${m ? `<img class="cm-photo cm-big" src="${esc(m.photo)}" alt="The color ideas photo you uploaded" referrerpolicy="no-referrer" />` : ''}
    ${m ? `<div class="field-help">This is the <strong>front</strong> picture. A back picture can be added too: it must use the same solid color for each part. Customers then get Front / Back buttons.</div>
      <label class="btn-sm">${m.photoAlt ? 'Change back view' : 'Add back view'}<input type="file" accept="image/*" id="cm-upload-alt" onchange="uploadColorMapAltPhoto(this.files[0]); this.value='';" style="display:none;" /></label>
      ${m.photoAlt ? '<button type="button" class="btn-sm danger" onclick="state.galleryForm.colorMap.photoAlt = \'\'; render();">Remove back view</button>' : ''}` : ''}
    ${!m ? '' : `
      <h4 class="cm-heading">Which part is each colored area?</h4>
      ${parts.length ? '' : '<div class="alert error" style="display:block;">Add the parts above first (with names), then match each area to a part.</div>'}
      <div class="field-help">Several areas can be the same part (like a part's top and its shaded edge). Leave the background and shadows as "Not a part". Found one part split into several areas, or a stray edge? Tick "Join" on them and tap "Join areas". Copied a part as a second set? Change the picture to one with that set in its own color; parts you already matched stay matched.</div>
      <div class="cm-edit-layout"><div class="cm-edit-main">
      <div class="cm-regions">${m.regions.map((r, k) => { const start = m.regions.slice(0, k).reduce((n, x) => n + x.hexes.length, 0); return `<div class="cm-region">
        <canvas class="cm-canvas cm-mask" data-cm="${esc(JSON.stringify({ photo: m.photo, hexes: cmHexes(m), mask: r.hexes.map((h, j) => start + j) }))}" aria-hidden="true"></canvas>
        <div class="field"><label for="cm-region-${k}">${r.hexes.map(h => `<span class="swatch" style="background:${esc(h)}" aria-hidden="true"></span>`).join('')}Area ${k + 1}${r.hexes.length > 1 ? ` (${r.hexes.length} joined)` : ''}${r.share ? ` (${r.share >= 0.01 ? Math.round(r.share * 100) + '%' : 'under 1%'} of the picture)` : ''}</label>
          <select id="cm-region-${k}" onchange="setCmRegion(${k}, this.value)">
            <option value="">Not a part (leave as is)</option>
            ${parts.map(p => `<option value="${esc(p.id)}" ${p.id === r.part ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
          ${r.part && parts.length > 1 ? `<div class="cm-also">${parts.filter(p => p.id !== r.part).map(p => `<label class="special-order-check"><input type="checkbox" id="cm-also-${k}-${esc(p.id)}" ${(r.also || []).includes(p.id) ? 'checked' : ''} onchange="setCmAreaPart(${k}, '${esc(p.id)}', this.checked)" /> Apply to ${esc(p.name)} too</label>`).join('')}</div>` : ''}
          <div class="cm-region-actions">
            <label class="special-order-check"><input type="checkbox" id="cm-join-${k}" ${(state.cmJoin || []).includes(k) ? 'checked' : ''} onchange="toggleCmJoin(${k}, this.checked)" /> Join</label>
            ${r.hexes.length > 1 ? `<button type="button" class="btn-sm" id="cm-split-${k}" onclick="splitCmRegion(${k})">Split apart</button>` : ''}
          </div></div>
      </div>`; }).join('')}</div></div>
      ${renderCmLive(m, parts, choices, f)}</div>
      <div id="cm-bg-warn" role="status"></div>
      <div id="cm-join-bar">${renderCmJoinBar()}</div>
      <div class="field" style="max-width:340px;"><label for="cm-detail">Areas not split right?</label>
        <select id="cm-detail" onchange="redoColorAreas(this.value)">
          <option value="">Choose...</option>
          <option value="fewer">Find fewer areas (join shades)</option>
          <option value="more">Find more areas (split shades)</option>
        </select></div>
      ${cmUsable(cleanColorMap(m, parts)) ? `
        ${cmMissing(m, parts).length ? `<div class="alert error" style="display:block;" id="cm-missing">No area in the picture is set to ${cmMissing(m, parts).map(p => `"${esc(p.name)}"`).join(', ')}, so the picture can't show ${cmMissing(m, parts).length > 1 ? 'their colors' : 'its color'}. If it's a copied set, make a screenshot with that set's pieces in a color of their own, tap "Change picture" and set the new area to it (your other areas stay matched).</div>` : ''}
        <h4 class="cm-heading">Starting colors</h4>
        ${cmCanvas(m, parts, cmPartColors(parts, {}, choices), `${f.title}: starting colors`, 'cm-small')}
        <h4 class="cm-heading">Color ideas customers can tap</h4>
        <div class="field-help">Give each idea a name and a color per part. Ideas using an out-of-stock color are hidden from customers until it's back.</div>
        ${m.combos.map((c, n) => { const cc = comboColors(c); return `<div class="cm-combo">
          ${cmCanvas(m, parts, cc, `${c.name || 'Color idea'}: ${cmDescribe(parts, cc)}`, 'cm-small')}
          <div class="cm-combo-fields">
            <div class="field"><label for="cm-combo-name-${n}">Idea ${n + 1} name</label>
              <input type="text" id="cm-combo-name-${n}" maxlength="40" value="${esc(c.name)}" placeholder="e.g. Gold and black" oninput="state.galleryForm.colorMap.combos[${n}].name = this.value" /></div>
            ${parts.map((p, k) => `<div class="field"><label for="cm-combo-${n}-${k}">${esc(p.name)}</label>
              <div class="color-pick">${colorDot(cc[p.id])}<select id="cm-combo-${n}-${k}" class="color-select" style="${colorTextStyle(cc[p.id])}" onchange="setCmComboColor(${n}, '${esc(p.id)}', this.value, 'cm-combo-${n}-${k}')">
                ${choices.map(o => `<option value="${esc(o.key)}" style="${colorTextStyle(o.key)}" ${o.key === cc[p.id] ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}
              </select></div></div>`).join('')}
            <div class="cm-combo-photo">${c.photo ? `<img src="${esc(c.photo)}" alt="Photo for ${esc(c.name || 'this idea')}" loading="lazy" />` : ''}
              <label class="btn-sm">${c.photo ? 'Change photo' : 'Add a photo in these colors'}<input type="file" accept="image/*" onchange="uploadComboPhoto(${n}, this.files[0]); this.value='';" style="display:none;" /></label>
              ${c.photo ? `<button type="button" class="btn-sm danger" onclick="state.galleryForm.colorMap.combos[${n}].photo = ''; render();">Remove photo</button>` : ''}
              <span class="field-help" id="cm-combo-photo-status-${n}" role="status"></span></div>
            <button type="button" class="btn-sm danger" onclick="state.galleryForm.colorMap.combos.splice(${n}, 1); render();" aria-label="Remove color idea ${n + 1}">Remove idea</button>
          </div>
        </div>`; }).join('')}
        ${m.combos.length < 16 ? '<button type="button" class="btn-sm" id="cm-add-combo" onclick="addCmCombo()">+ Add a color idea</button> <button type="button" class="btn-sm" id="cm-make-ideas" onclick="makeCmIdeas()">Make 10 color ideas for me</button>' : ''}
        ${m.combos.length < 16 ? renderCmReuse(f) : ''}
        <div class="alert error" id="cm-make-err"></div>
        <details class="cm-paste"><summary>Paste several color ideas at once</summary>
          <div class="field-help">One idea per line: its name, then a color for each part in this order: <strong>${esc(parts.map(p => p.name).join(', '))}</strong>. Use your color names, separated by commas. Example: <em>Santa Dragon, Red, Green</em></div>
          <textarea id="cm-paste" rows="6" spellcheck="false" placeholder="Santa Dragon, Red, Green"></textarea>
          <div class="alert error" id="cm-paste-err"></div>
          <button type="button" class="btn-sm" id="cm-paste-go" onclick="importCmCombos()">Add these ideas</button>
        </details>` : ''}
    `}
  </fieldset>`;
}
function renderCmJoinBar() {
  const n = (state.cmJoin || []).length;
  return n >= 2 ? `<button type="button" class="btn-sm" id="cm-join" onclick="joinCmRegions()">Join ${n} areas into one</button>`
    : n === 1 ? '<span class="field-help">Tick "Join" on at least one more area.</span>' : '';
}
function toggleCmJoin(k, on) {
  const list = (state.cmJoin || []).filter(x => x !== k);
  if (on) list.push(k);
  state.cmJoin = list.sort((a, b) => a - b);
  const bar = document.getElementById('cm-join-bar');
  if (bar) bar.innerHTML = renderCmJoinBar();
}
// The joined area keeps the first area's place and part (or the first part any of them had).
function joinCmRegions() {
  const m = state.galleryForm && state.galleryForm.colorMap;
  const picked = (state.cmJoin || []).filter(k => m && m.regions[k]);
  state.cmJoin = [];
  if (!m || picked.length < 2) { render(); return; }
  const into = m.regions[picked[0]];
  picked.slice(1).forEach(k => {
    const r = m.regions[k];
    into.hexes = into.hexes.concat(r.hexes);
    into.part = into.part || r.part;
    into.also = [...new Set((into.also || []).concat(r.also || []))].filter(x => x !== into.part);
    if (r.share || into.share) into.share = (into.share || 0) + (r.share || 0);
  });
  m.regions = m.regions.filter((r, k) => !picked.slice(1).includes(k));
  render();
  const s = document.getElementById('cm-status');
  if (s) s.textContent = `Joined ${picked.length} areas into Area ${picked[0] + 1}.`;
  document.getElementById(`cm-region-${picked[0]}`)?.focus();
}
function splitCmRegion(k) {
  const m = state.galleryForm && state.galleryForm.colorMap;
  const r = m && m.regions[k];
  if (!r || r.hexes.length < 2) return;
  state.cmJoin = [];
  m.regions.splice(k, 1, ...r.hexes.map(h => ({ hexes: [h], part: r.part, also: (r.also || []).slice() })));
  render();
  const s = document.getElementById('cm-status');
  if (s) s.textContent = `Split Area ${k + 1} into ${r.hexes.length} areas.`;
  document.getElementById(`cm-region-${k}`)?.focus();
}
// The live preview beside the area list: each matched part in its own bright color (or the starting colors), so
// the owner sees at once what changing an area's part does. It repaints on every change.
const CM_MATCH_COLORS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#12a9a9', '#d6249f', '#9a6324', '#808000', '#000075'];
function renderCmLive(m, parts, choices, f) {
  const mode = state.cmLive === 'start' ? 'start' : 'parts';
  const colors = mode === 'start' ? cmPartColors(parts, {}, choices) : Object.fromEntries(parts.map((p, i) => [p.id, CM_MATCH_COLORS[i % CM_MATCH_COLORS.length]]));
  const count = id => m.regions.filter(r => r.part === id || (r.part && (r.also || []).includes(id))).length, none = m.regions.filter(r => !r.part || !parts.some(p => p.id === r.part)).length;
  return `<aside class="cm-live" id="cm-live" aria-label="Live preview of the matched parts">
    <div class="cm-live-head"><strong>Live preview</strong>
      <div class="cm-live-toggle" role="group" aria-label="Preview colors">
        <button type="button" class="btn-sm" aria-pressed="${mode === 'parts'}" onclick="setCmLive('parts')">Each part a color</button>
        <button type="button" class="btn-sm" aria-pressed="${mode === 'start'}" onclick="setCmLive('start')">Starting colors</button></div></div>
    ${parts.length ? cmCanvas(m, parts, colors, `${f.title || 'Design'}: live preview of the matched parts`, 'cm-live-canvas') : '<div class="field-help">Add parts to see the preview.</div>'}
    <ul class="cm-live-legend">${parts.map((p, i) => `<li><span class="swatch" style="background:${esc(mode === 'parts' ? CM_MATCH_COLORS[i % CM_MATCH_COLORS.length] : cmColor(colors[p.id]).hex)}" aria-hidden="true"></span>${esc(p.name)} <span class="field-help">${count(p.id) ? `${count(p.id)} area${count(p.id) === 1 ? '' : 's'}` : 'no area yet'}</span>
      <div class="cm-live-areas" role="group" aria-label="Areas used by ${esc(p.name)}">${m.regions.map((r, k) => `<label class="special-order-check"><input type="checkbox" id="cm-live-${esc(p.id)}-${k}" ${r.part === p.id || (r.also || []).includes(p.id) ? 'checked' : ''} onchange="setCmAreaPart(${k}, '${esc(p.id)}', this.checked)" /> Area ${k + 1}</label>`).join('')}</div></li>`).join('')}</ul>
    <div class="field-help">Tick every area a part uses. An area can belong to several parts; ticking here also changes that area's box above.</div>
    ${none ? `<div class="field-help">${none} area${none === 1 ? '' : 's'} left as is (not a part).</div>` : ''}
  </aside>`;
}
function setCmLive(mode) { state.cmLive = mode === 'start' ? 'start' : 'parts'; render(); document.querySelector('.cm-live-toggle button[aria-pressed="false"]')?.focus(); }
// Tick boxes (under the picture and on each area): any area can belong to any number of parts, independently.
function setCmAreaPart(k, partId, on) {
  const m = state.galleryForm && state.galleryForm.colorMap;
  if (!m || !m.regions[k]) return;
  const r = m.regions[k], all = [r.part].concat(r.also || []).filter(x => x && x !== partId);
  if (on) all.push(partId);
  r.part = all[0] || ''; r.also = all.slice(1);
  render();
  document.getElementById(`cm-live-${partId}-${k}`)?.focus();
}
function setCmRegion(k, partId) {
  const m = state.galleryForm && state.galleryForm.colorMap;
  if (!m || !m.regions[k]) return;
  m.regions[k].part = partId;
  m.regions[k].also = (m.regions[k].also || []).filter(x => x !== partId);
  render();
  document.getElementById(`cm-region-${k}`)?.focus();
}
function setCmComboColor(n, partId, key, focusId) {
  const m = state.galleryForm && state.galleryForm.colorMap;
  if (!m || !m.combos[n]) return;
  const mine = (state.galleryForm.parts || []).find(p => p.id === partId);
  (state.galleryForm.parts || []).forEach(p => { if (p.id === partId || (mine && mine.group && p.group === mine.group)) m.combos[n].colors[p.id] = key; });
  render();
  document.getElementById(focusId)?.focus();
}
// Several color ideas from pasted text: "Name, color, color" per line (a color for each part, in the part order shown).
// Nothing is added unless every line is understood.
function importCmCombos() {
  const m = state.galleryForm && state.galleryForm.colorMap;
  if (!m) return;
  const parts = cleanDesignParts(state.galleryForm.parts);
  const choices = ownerPartChoices();
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const lines = String(document.getElementById('cm-paste')?.value || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const fail = msg => showAlert('cm-paste-err', msg, 'error');
  if (!lines.length) { fail('Type or paste at least one line first.'); return; }
  if (m.combos.length + lines.length > 16) { fail(`A design can hold 16 color ideas and this one has ${m.combos.length}. Remove some, or paste fewer.`); return; }
  const added = [];
  for (let i = 0; i < lines.length; i++) {
    const bits = lines[i].split(/\s*[,|\t]\s*/).map(x => x.trim());
    const name = bits[0].slice(0, 40);
    const want = bits.slice(1);
    if (!name || want.length !== parts.length) { fail(`Line ${i + 1} ("${lines[i].slice(0, 40)}"): give a name and ${parts.length} color${parts.length === 1 ? '' : 's'} (${parts.map(p => p.name).join(', ')}). Nothing was added.`); return; }
    const colors = {};
    for (let k = 0; k < parts.length; k++) {
      const hit = choices.find(c => norm(c.name) === norm(want[k])) || choices.find(c => norm(c.name).startsWith(norm(want[k])) && norm(want[k]).length >= 3);
      if (!hit) { fail(`Line ${i + 1}: "${want[k]}" isn't one of your colors. Nothing was added.`); return; }
      colors[parts[k].id] = hit.key;
    }
    added.push({ id: 'c' + (Date.now() + i).toString(36), name, colors });
  }
  m.combos.push(...added);
  render();
  document.getElementById('cm-add-combo')?.scrollIntoView({ block: 'center' });
}
// "Make 10 color ideas for me": named color schemes picked from the owner's own colors. Every idea gives each color
// group ONE color (parts that can't be separated stay together), respects each part's "Limit colors" list, never
// repeats an idea the design already has, and uses at least two different colors when the design has two or more groups.
const IDEA_THEMES = [
  ['Sunset', ['Orange', 'Red', 'Gold']], ['Ocean', ['Blue', 'White', 'Teal']], ['Forest', ['Green', 'Brown', 'Beige']], ['Halloween', ['Black', 'Orange', 'Purple']],
  ['Candy Cane', ['Red', 'White', 'Green']], ['Bumblebee', ['Gold', 'Black', 'Yellow']], ['Midnight', ['Black', 'Blue', 'Silver']], ['Sandcastle', ['Beige', 'Blue', 'White']],
  ['Strawberry', ['Red', 'Green', 'White']], ['Lavender', ['Purple', 'White', 'Pink']], ['Mint Chip', ['Mint', 'Brown', 'White']], ['Fire and Ice', ['Red', 'Blue', 'White']],
  ['Pumpkin Spice', ['Orange', 'Brown', 'Beige']], ['Royal', ['Purple', 'Gold', 'White']], ['Shamrock', ['Green', 'White', 'Gold']], ['Cotton Candy', ['Pink', 'Blue', 'White']],
  ['Stealth', ['Black', 'Gray', 'Silver']], ['Autumn', ['Brown', 'Orange', 'Gold']], ['Lemon Lime', ['Yellow', 'Green', 'White']], ['Berry', ['Purple', 'Pink', 'Black']],
  ['Classic', ['Black', 'White', 'Red']], ['Arctic', ['White', 'Blue', 'Silver']], ['Copper Kettle', ['Copper', 'Black', 'Brown']], ['Tropical', ['Teal', 'Orange', 'Yellow']],
  ['Patriot', ['Red', 'White', 'Blue']], ['Chocolate Mint', ['Brown', 'Mint', 'White']], ['Rose Gold', ['Pink', 'Gold', 'White']], ['Jungle', ['Green', 'Black', 'Yellow']],
  ['Dusk', ['Purple', 'Orange', 'Blue']], ['Charcoal', ['Gray', 'Black', 'Orange']], ['Spring', ['Pink', 'Green', 'Yellow']], ['Cobalt', ['Blue', 'Black', 'Gold']]
];
function makeCmIdeas() {
  const f = state.galleryForm, m = f && f.colorMap;
  const fail = msg => showAlert('cm-make-err', msg, 'error');
  if (!m) return;
  const parts = cleanDesignParts(f.parts);
  if (!parts.length) { fail('Add the design\'s parts first, then I can make ideas for them.'); return; }
  const room = 16 - m.combos.length;
  if (room <= 0) { fail('This design already holds 16 color ideas. Remove some first.'); return; }
  const choices = ownerPartChoices();
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const find = n => choices.find(c => norm(c.name) === norm(n)) || choices.find(c => new RegExp('\\b' + norm(n) + '\\b').test(norm(c.name)));
  // One unit per color group (a part with no group is its own unit).
  const units = [], seen = {};
  parts.forEach(p => {
    const g = String(p.group || '').trim();
    if (g && seen[g] !== undefined) { units[seen[g]].parts.push(p); return; }
    if (g) seen[g] = units.length;
    units.push({ parts: [p] });
  });
  units.forEach(u => { u.ok = partChoicesFor(parts, u.parts[0], null, choices).map(c => c.key); });
  const sig = colors => parts.map(p => colors[p.id]).join('|');
  const have = new Set(m.combos.map(c => sig(c.colors || {})));
  const names = new Set(m.combos.map(c => norm(c.name)));
  const out = [];
  const add = (name, picks) => {
    if (out.length >= Math.min(10, room)) return;
    if (units.length > 1 && new Set(picks).size < 2) return;
    const colors = {};
    units.forEach((u, i) => u.parts.forEach(p => { colors[p.id] = picks[i]; }));
    if (have.has(sig(colors)) || names.has(norm(name))) return;
    have.add(sig(colors)); names.add(norm(name));
    out.push({ id: 'c' + (Date.now() + out.length).toString(36), name, colors });
  };
  // Themed schemes first: the theme's colors, in order, around the units; a unit that can't use one takes its next allowed color.
  for (const [name, list] of IDEA_THEMES) {
    const keys = list.map(find).filter(Boolean).map(c => c.key);
    if (keys.length < 2) continue;
    const picks = units.map((u, i) => { for (let j = 0; j < keys.length; j++) { const k = keys[(i + j) % keys.length]; if (u.ok.includes(k)) return k; } return ''; });
    if (picks.every(Boolean)) add(name, picks);
  }
  // Still short (few matching colors): pairs of the owner's own colors, named after them.
  for (let a = 0; a < choices.length && out.length < Math.min(10, room); a++) for (let b = a + 1; b < choices.length && out.length < Math.min(10, room); b++) {
    const picks = units.map((u, i) => { const want = (i + a) % 2 ? choices[b].key : choices[a].key; return u.ok.includes(want) ? want : u.ok[0]; });
    add(`${choices[a].name} and ${choices[b].name}`, picks);
  }
  if (!out.length) { fail('I could not make new ideas from your colors. Add more colors in Settings > Colors, or remove some ideas, and try again.'); return; }
  m.combos.push(...out);
  render();
  document.getElementById('cm-make-ideas')?.scrollIntoView({ block: 'center' });
  softNote(`Made ${out.length} color idea${out.length === 1 ? '' : 's'}. Rename, change or remove any, then save.`);
}
// Re-use the color ideas of another design on the site: each color goes to the part with the same name (else the
// same group name, else the same position); groups stay together and "Limit colors" lists are respected.
function renderCmReuse(f) {
  const others = state.gallery.filter(g => g.id !== f.id && g.colorMap && (g.colorMap.combos || []).length);
  if (!others.length) return '';
  return `<div class="cm-reuse field"><label for="cm-reuse-from">Re-use color ideas from another design</label>
    <div class="cm-save-row"><select id="cm-reuse-from">${others.map(g => `<option value="${esc(g.id)}">${esc(g.title)} (${g.colorMap.combos.length})</option>`).join('')}</select>
    <button type="button" class="btn-sm" id="cm-reuse-go" onclick="reuseCmIdeas()">Copy its color ideas</button></div></div>`;
}
function reuseCmIdeas() {
  const f = state.galleryForm, m = f && f.colorMap;
  const fail = msg => showAlert('cm-make-err', msg, 'error');
  const src = state.gallery.find(g => g.id === document.getElementById('cm-reuse-from')?.value);
  if (!m || !src) return;
  const parts = cleanDesignParts(f.parts), sparts = src.parts || [];
  if (!parts.length) { fail("Add this design's parts first."); return; }
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const choices = ownerPartChoices();
  const sUnits = [], sSeen = {};
  sparts.forEach(p => { const g = norm(p.group); if (g && sSeen[g] !== undefined) return; if (g) sSeen[g] = sUnits.length; sUnits.push(p); });
  const units = [], seen = {};
  parts.forEach(p => { const g = String(p.group || '').trim(); if (g && seen[g] !== undefined) { units[seen[g]].push(p); return; } if (g) seen[g] = units.length; units.push([p]); });
  // For each unit here, the source part it follows.
  const follow = units.map(u => sparts.find(q => u.some(p => norm(p.name) && norm(p.name) === norm(q.name)))
    || sparts.find(q => norm(u[0].group) && norm(u[0].group) === norm(q.group)) || null);
  // Units with no match take the source's other parts in order (never the same one twice while any are left).
  const used = new Set(follow.filter(Boolean).map(q => norm(q.group) || q.id));
  follow.forEach((q, i) => {
    if (q) return;
    const free = sUnits.find(x => !used.has(norm(x.group) || x.id)) || sUnits[i % Math.max(1, sUnits.length)];
    if (free) { follow[i] = free; used.add(norm(free.group) || free.id); }
  });
  const sig = colors => parts.map(p => colors[p.id]).join('|');
  const have = new Set(m.combos.map(c => sig(c.colors || {}))), names = new Set(m.combos.map(c => norm(c.name)));
  const out = [];
  for (const c of src.colorMap.combos) {
    if (m.combos.length + out.length >= 16) break;
    const colors = {};
    units.forEach((u, i) => {
      const ok = partChoicesFor(parts, u[0], null, choices).map(x => x.key);
      let k = follow[i] && (c.colors || {})[follow[i].id];
      if (!k || !choices.some(x => x.key === k)) k = ok[0];
      if (!ok.includes(k)) k = ok[0];
      u.forEach(p => { colors[p.id] = k; });
    });
    if (units.length > 1 && new Set(Object.values(colors)).size < 2 && new Set(Object.values(c.colors || {})).size > 1) continue;
    if (have.has(sig(colors)) || names.has(norm(c.name))) continue;
    have.add(sig(colors)); names.add(norm(c.name));
    out.push({ id: 'c' + (Date.now() + out.length).toString(36), name: c.name, colors });
  }
  if (!out.length) { fail(`Nothing new to copy from "${src.title}": its ideas are already here, or this design is full (16).`); return; }
  m.combos.push(...out);
  render();
  document.getElementById('cm-reuse-from')?.scrollIntoView({ block: 'center' });
  softNote(`Copied ${out.length} color idea${out.length === 1 ? '' : 's'} from "${src.title}". Check them, then save.`);
}
function addCmCombo() {
  const m = state.galleryForm && state.galleryForm.colorMap;
  if (!m) return;
  const parts = cleanDesignParts(state.galleryForm.parts);
  m.combos.push({ id: 'c' + Date.now().toString(36), name: '', colors: cmPartColors(parts, {}, ownerPartChoices()) });
  render();
  document.getElementById(`cm-combo-name-${m.combos.length - 1}`)?.focus();
}
// Resized to at most 900 px and kept as PNG, so the solid colors stay solid.
async function cmPrepare(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unsupported image'));
      el.src = url;
    });
    const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const pixels = ctx.getImageData(0, 0, c.width, c.height);
    const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'));
    return { blob, pixels };
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function uploadColorMapPhoto(file) {
  const f = state.galleryForm;
  const status = () => document.getElementById('cm-status');
  const token = getOwnerToken();
  if (!f || !file) return;
  if (!token) { if (status()) status().textContent = 'Please log in again to upload.'; return; }
  if (status()) status().textContent = 'Finding the colored areas...';
  try {
    const { blob, pixels } = await cmPrepare(file);
    if (!blob) throw new Error('resize failed');
    const path = `${f.id}/colors-${Date.now()}.png`;
    await uploadStoredPhoto(path, blob, token, false, 'image/png');
    const photo = GALLERY_PUBLIC_PREFIX + path;
    cmImages.set(photo, Promise.resolve(pixels));
    state.cmJoin = [];
    // A new picture of the same design keeps the parts already matched to colors that are still there.
    const old = (f.colorMap && f.colorMap.regions) || [];
    const partFor = hex => { const lab = cmLab(...cmRgb(hex)); const o = old.find(r => r.part && r.hexes.some(h => cmDistance(lab, cmLab(...cmRgb(h))) < 6)); return o ? o.part : ''; };
    f.colorMap = { photo, photoAlt: (f.colorMap && f.colorMap.photoAlt) || '', regions: findColorRegions(pixels).map(r => ({ hexes: [r.hex], share: r.share, part: partFor(r.hex) })), combos: (f.colorMap && f.colorMap.combos) || [] };
    render();
    if (status()) status().textContent = `Found ${f.colorMap.regions.length} colored areas. Pick a part for each, then save.`;
  } catch (e) {
    console.error('Color photo error:', e);
    if (status()) status().textContent = /unsupported/.test(e.message) ? "That picture isn't a format this browser can read. Try a PNG or JPG." : "Couldn't upload. Check that you're logged in and try again.";
  }
}
// The back picture: painted with the same areas, so it must use the same solid colors as the main picture.
async function uploadColorMapAltPhoto(file) {
  const f = state.galleryForm, token = getOwnerToken();
  const status = () => document.getElementById('cm-status');
  if (!f || !f.colorMap || !file) return;
  if (!token) { if (status()) status().textContent = 'Please log in again to upload.'; return; }
  if (status()) status().textContent = 'Uploading the back view...';
  try {
    const { blob, pixels } = await cmPrepare(file);
    if (!blob) throw new Error('resize failed');
    const path = `${f.id}/colors-back-${Date.now()}.png`;
    await uploadStoredPhoto(path, blob, token, false, 'image/png');
    const photo = GALLERY_PUBLIC_PREFIX + path;
    cmImages.set(photo, Promise.resolve(pixels));
    f.colorMap.photoAlt = photo;
    render();
    const s = status(); if (s) s.textContent = 'Back view added. Save the design to keep it.';
  } catch (e) {
    console.error('Back view error:', e);
    if (status()) status().textContent = "Couldn't upload. Check that you're logged in and try again.";
  }
}
async function uploadVersionPhoto(n, key, file) {
  const f = state.galleryForm, token = getOwnerToken(), v = f && f.versions && f.versions[n];
  const say = t => { const el = document.getElementById(`ver-photo-status-${n}`); if (el) el.textContent = t; };
  if (!v || !file) return;
  if (!token) { say('Please log in again to upload.'); return; }
  say('Uploading...');
  try {
    const { blob, pixels } = await cmPrepare(file);
    if (!blob) throw new Error('resize failed');
    const path = `${f.id || 'new'}/colors-${v.id}-${key === 'photoAlt' ? 'back' : 'front'}-${Date.now()}.png`;
    await uploadStoredPhoto(path, blob, token, false, 'image/png');
    const photo = GALLERY_PUBLIC_PREFIX + path;
    cmImages.set(photo, Promise.resolve(pixels));
    v[key] = photo;
    render();
    const el = document.getElementById(`ver-photo-status-${n}`); if (el) el.textContent = 'Picture added. Save the design to keep it.';
    softNote('Version picture added. Remember to save.');
  } catch (e) {
    console.error('Version picture error:', e);
    say("Couldn't upload this picture. Check that you're logged in and try again.");
  }
}
async function redoColorAreas(detail) {
  const m = state.galleryForm && state.galleryForm.colorMap;
  if (!m || !detail) return;
  const pixels = await cmPixels(m.photo);
  if (!pixels) { const s = document.getElementById('cm-status'); if (s) s.textContent = "Couldn't read the picture. Try uploading it again."; return; }
  const old = m.regions;
  state.cmJoin = [];
  m.regions = findColorRegions(pixels, detail).map(r => ({ hexes: [r.hex], share: r.share, part: (old.find(o => o.hexes.includes(r.hex)) || {}).part || '', also: ((old.find(o => o.hexes.includes(r.hex)) || {}).also || []).slice() }));
  render();
  const s = document.getElementById('cm-status');
  if (s) s.textContent = `Found ${m.regions.length} colored areas.`;
}

// ── CONFIRM DETAILS (a step before the quote) ─────────────────────────────
// You write your questions, see the whole email (their request filled in), edit any of it, then send it or
// cancel. The email script sends exactly the subject and text you approved (detailsEmail on the order).
function detailsItemsText(b) {
  return (b.items || []).map((it, i) => {
    const qty = Math.max(1, parseInt(it.qty, 10) || 1);
    const lines = [`${i + 1}) ${it.name || 'Unnamed'}${qty > 1 ? ` x ${qty}` : ''}`, `   ${filamentLabel(it)}`];
    if (colorPartsText(it)) lines.push(`   Which parts: ${colorPartsText(it)}`);
    if (it.preorder === true) lines.push('   Pre-order: made first come, first served');
    if (it.versionName) lines.push(`   Version: ${it.versionName}${it.packIncluded ? ' (Joining Kit included)' : it.needsPack ? ' (needs the joining pack)' : ''}`);
    if (it.editionName) lines.push(`   Color edition: ${it.editionName}`);
    if (it.matchOrder) lines.push(`   Matches order: ${it.matchOrder}`);
    if (it.logo) lines.push('   Add your company logo: yes');
    if (colorCharge(it, rulesFor(b))) lines.push(`   More than ${rulesFor(b).freeColors} colors: +$${colorCharge(it, rulesFor(b)).toFixed(2)} per print (extra color changes)`);
    if (it.link) lines.push(`   Link: ${it.link}`);
    if (it.notes) lines.push(`   Notes: ${it.notes}`);
    return lines.join('\n');
  }).join('\n\n');
}
// {detailsItems}: every item in full with its price (or estimate, before you've set time and grams), then any
// special order roll and charges, and the total.
function detailsBreakdown(b) {
  const rules = rulesFor(b);
  let sum = 0, allKnown = true, estimated = false;
  const items = (b.items || []).map((it, i) => {
    const qty = Math.max(1, parseInt(it.qty, 10) || 1);
    const exact = itemPriced(it);
    const price = calcTotal(exact ? it.minutes : it.minutes || it.knownMinutes, it.grams, it, qty, rules);
    if (price === null) allKnown = false; else sum += price;
    if (!exact) estimated = true;
    const each = price !== null && qty > 1 ? ` ($${(price / qty).toFixed(2)} each)` : '';
    const line = price === null ? '   Price: I\'ll work this out for your quote' : `   ${exact ? 'Price' : 'Estimated price'}: $${price.toFixed(2)}${each}`;
    return detailsItemsText({ items: [it] }).replace(/^1\)/, `${i + 1})`) + '\n' + line;
  });
  const lines = [items.join('\n\n')];
  const roll = specialOrderCost(b);
  if (roll > 0) { lines.push(`Special order roll: $${roll.toFixed(2)}`); sum += roll; }
  extraCharges(b).forEach(c => { lines.push(`${c.label}: $${c.amount.toFixed(2)}`); sum += c.amount; });
  if (allKnown && sum > 0) lines.push(`${estimated ? 'Estimated total' : 'Total'}: $${sum.toFixed(2)}`);
  return lines.join('\n\n');
}
function detailsEmailFor(b, questions) {
  const custom = state.settings.emails || {};
  const orderLink = orderLinkFor(b);
  const vars = { name: String(b.clientName || '').trim() || 'there', title: orderTitle(b), detailsQuestions: questions,
    items: detailsItemsText(b), detailsItems: detailsBreakdown(b), orderLink, siteLink: location.origin };
  vars.footer = renderEmailText(emailTemplate('footer', custom).body, vars);
  const tpl = emailTemplate('details_check', custom);
  return { subject: renderEmailText(tpl.subject, vars).replace(/\s*\n\s*/g, ' '), body: renderEmailText(tpl.body, vars) };
}
function openDetailsCheck(id) {
  const b = state.batches.find(x => x.id === id);
  if (!b) return;
  state.detailsDraft = { id, questions: '', edited: false, ...detailsEmailFor(b, '') };
  render();
  document.getElementById(`details-q-${id}`)?.focus();
}
function updateDetailsQuestions(id, text) {
  const d = state.detailsDraft, b = state.batches.find(x => x.id === id);
  if (!d || d.id !== id || !b) return;
  d.questions = text;
  if (d.edited) return;   // once you've changed the email itself, your questions no longer rewrite it
  Object.assign(d, detailsEmailFor(b, text));
  const subject = document.getElementById(`details-subject-${id}`), body = document.getElementById(`details-body-${id}`);
  if (subject) subject.value = d.subject;
  if (body) body.value = d.body;
}
function editDetailsEmail(id, field, value) {
  const d = state.detailsDraft;
  if (!d || d.id !== id) return;
  d[field] = value;
  d.edited = true;
}
async function sendDetailsCheck(id) {
  const d = state.detailsDraft, b = state.batches.find(x => x.id === id);
  if (!d || d.id !== id || !b) return;
  if (!String(d.body || '').trim() || !String(d.subject || '').trim()) { showAlert(`details-err-${id}`, 'The email needs a subject and some text.', 'error'); return; }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.clientEmail || ''))) { showAlert(`details-err-${id}`, "This request has no valid email address, so there's no one to send it to.", 'error'); return; }
  const btn = document.getElementById(`details-send-${id}`);
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  b.detailsQuestions = String(d.questions || '').trim();
  b.detailsEmail = { subject: d.subject.trim(), body: d.body, at: new Date().toISOString() };
  b.phase = 'details_check';
  stampPhase(b, 'details_check');
  try {
    await upsertBatch(b);
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Send email'; }
    showAlert(`details-err-${id}`, "Couldn't send. If you were logged out, log in again and retry.", 'error');
    return;
  }
  state.detailsDraft = null;
  render();
  showAlert(`batch-ok-${id}`, `Sent to ${b.clientEmail}. The order is now "Confirming Details". Send the quote when you have their answers.`, 'success');
}
function renderDetailsCheck(b) {
  const d = state.detailsDraft && state.detailsDraft.id === b.id ? state.detailsDraft : null;
  if (!d) {
    const sent = b.phase === 'details_check' && b.detailsEmail;
    return `<div class="details-check">
      ${sent ? `<div class="field-help"><strong>Details check sent ${esc(formatAustinTime(b.detailsEmail.at || b.phaseHistory.details_check))}.</strong> Waiting for their answers; send the quote below when you're ready.</div>
        <details><summary>See the email you sent</summary><div class="email-preview" style="white-space:pre-wrap;"><strong>${esc(b.detailsEmail.subject)}</strong>\n\n${esc(b.detailsEmail.body)}</div></details>` : ''}
      <button class="btn-sm" type="button" id="details-open-${b.id}" onclick="openDetailsCheck('${b.id}')">${sent ? 'Ask more questions' : 'Confirm details with the customer'}</button>
      ${sent ? '' : '<span class="field-help"> Optional: email them a summary of their request and your questions before you quote.</span>'}
    </div>`;
  }
  return `<fieldset class="details-check owner-edit-item">
    <legend>Confirm details with ${esc(b.clientName || 'the customer')}</legend>
    <div class="field"><label for="details-q-${b.id}">Your questions</label>
      <textarea id="details-q-${b.id}" rows="4" spellcheck="true" placeholder="e.g. How tall should it be? Is matte black OK?" oninput="updateDetailsQuestions('${b.id}', this.value)">${esc(d.questions)}</textarea></div>
    <div class="field-help" style="margin-bottom:6px;">This is exactly what ${esc(b.clientEmail || 'they')} will get. You can change any of it.</div>
    <div class="field"><label for="details-subject-${b.id}">Subject</label>
      <input type="text" id="details-subject-${b.id}" maxlength="200" value="${esc(d.subject)}" oninput="editDetailsEmail('${b.id}', 'subject', this.value)" /></div>
    <div class="field"><label for="details-body-${b.id}">Email</label>
      <textarea id="details-body-${b.id}" rows="14" spellcheck="true" oninput="editDetailsEmail('${b.id}', 'body', this.value)">${esc(d.body)}</textarea></div>
    <div class="alert error" id="details-err-${b.id}"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button class="btn-sm" type="button" id="details-send-${b.id}" onclick="sendDetailsCheck('${b.id}')">Send email</button>
      <button class="btn-sm danger" type="button" onclick="state.detailsDraft = null; render();">Cancel (don't send)</button>
    </div>
  </fieldset>`;
}

// ── MESSAGES ON ORDERS (supabase/messages.sql) ────────────────────────────
// One conversation per order: your messages and the customer's (written on the site or by email), plus the
// shop's own emails. The email script sends site messages, logs its emails here and collects Gmail replies every 5 minutes.
function cleanMessage(m, jobId) {
  if (!m || typeof m !== 'object') return null;
  const body = cleanText(m.body, 10000);
  if (!body) return null;
  return { id: String(m.id || ''), jobId: String(m.job_id || jobId || ''), sender: m.sender === 'owner' ? 'owner' : 'customer',
    via: ['site', 'email', 'auto'].includes(m.via) ? m.via : 'site', subject: cleanText(m.subject, 300), body, at: cleanIso(m.created_at || m.at) };
}
async function loadOwnerMessages() {
  try {
    const rows = await supaFetch('/order_messages?select=id,job_id,sender,via,subject,body,created_at&order=created_at.asc,id.asc&limit=5000');
    state.messages = (rows || []).map(m => cleanMessage(m)).filter(Boolean);
    state.messagesReady = true;
  } catch (e) {
    state.messages = [];
    state.messagesReady = false;   // supabase/messages.sql not run yet
  }
}
async function loadCustomerMessages() {
  const lists = await Promise.all(state.batches.map(b => supaFetch('/rpc/customer_messages', { method: 'POST', body: JSON.stringify({ p_token: b.accessToken }) })
    .then(rows => (rows || []).map(m => cleanMessage(m, b.id)).filter(Boolean)).catch(() => null)));
  state.messages = lists.flatMap(l => l || []);
  state.messagesReady = lists.some(l => l !== null);
}
function messagesFor(jobId) { return (state.messages || []).filter(m => m.jobId === jobId); }
// Who the conversation is waiting on: the customer wrote last -> you; you (or the shop's email) -> them.
function conversationStatus(jobId) {
  const list = messagesFor(jobId);
  if (!list.length) return '';
  const last = list[list.length - 1];
  if (last.sender !== 'customer') return 'customer';
  // An order the owner marked done: messages up to then count as handled.
  const b = state.batches.find(x => x.id === jobId);
  if (b && b.doneAt && new Date(last.at) <= new Date(b.doneAt)) return 'handled';
  return 'you';
}
function waitingOnYou() { return state.batches.filter(b => conversationStatus(b.id) === 'you'); }
function conversationChip(jobId) {
  const s = conversationStatus(jobId);
  return s === 'you' ? '<span class="status waiting-you">Waiting on you</span>' : s === 'customer' ? '<span class="status waiting-them">Waiting on customer</span>' : '';
}
// Message text with web links made tappable (the text is escaped first, so only real links become links).
function linkifyText(text) {
  return esc(text).replace(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g, url => `<a class="auto-link" href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);
}
// Message boxes grow to show everything typed in them.
function autoGrow(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
}
// Every web address shown as text anywhere on the site becomes a link that opens in a new tab
// (run after each redraw; text inside links, buttons and form boxes is left alone).
function linkifyPage(root) {
  if (!root || !document.createTreeWalker) return;
  const skip = 'a,button,textarea,input,select,option,script,style,summary,label,code';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n => /https?:\/\//.test(n.nodeValue) && !n.parentElement.closest(skip) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(n => {
    const html = linkifyText(n.nodeValue);
    if (!html.includes('<a ')) return;
    const span = document.createElement('span');
    span.innerHTML = html;
    n.replaceWith(...span.childNodes);
  });
}
// Whatever gets drawn, whenever (whole-page redraws, pop-ups, live previews), its links are made tappable.
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    linkifyPage(document.body);
    new MutationObserver(changes => changes.forEach(c => c.addedNodes.forEach(n => {
      if (n.nodeType === 1) linkifyPage(n);
      else if (n.nodeType === 3 && n.parentElement) linkifyPage(n.parentElement);
    }))).observe(document.body, { childList: true, subtree: true });
  });
}
function growMessageBoxes() { document.querySelectorAll('textarea.autogrow').forEach(autoGrow); }
// Your first message on an order starts from your "first message" wording (Settings > Wording).
function firstReplyText(b) {
  const first = String(b.clientName || '').trim().split(/\s+/)[0] || 'there';
  return t('firstReply').replace(/\{name\}/g, first).replace(/\{item\}/g, (b.items || []).length > 1 ? `your ${b.items.length} items` : orderTitle(b));
}
function ownerMessageDraft(b) {
  state.msgDrafts = state.msgDrafts || {};
  if (state.msgDrafts[b.id] === undefined && !messagesFor(b.id).some(m => m.sender === 'owner' && m.via !== 'auto')) {
    state.msgDrafts[b.id] = firstReplyText(b);
  }
  return state.msgDrafts[b.id] || '';
}

// Text-message style: the viewer's side (and the shop's emails, when the owner is looking) on the right,
// the other person on the left. Emails show as a bubble with the subject; tap to read the whole email.
// Notes only the owner gets (demo emails to the owner) sit in the middle, owner view only.
function renderThread(list, viewer, customerName) {
  const shown = list.filter(m => viewer === 'owner' || !m.toOwner);
  if (!shown.length) return '<div class="field-help">No messages yet.</div>';
  return `<ol class="thread">${shown.map(m => {
    const when = m.at ? formatAustinTime(m.at) : '';
    if (m.event) return `<li class="msg msg-event">${esc(m.body)} <span class="msg-when">${esc(when)}</span></li>`;
    if (m.toOwner) {
      return `<li class="msg msg-note"><details><summary>Email to you: ${esc(m.subject)} <span class="msg-when">${esc(when)}</span></summary><div class="msg-body">${linkifyText(m.body)}</div></details></li>`;
    }
    const mine = m.sender === viewer;
    const side = mine ? 'msg-mine' : 'msg-theirs';
    const who = mine ? 'You' : m.sender === 'owner' ? 'SoloPrint' : (customerName || 'Customer');
    // The shop's emails (and the Confirm details email you wrote) fold down to their subject; replies show in full.
    if (m.via === 'auto' || (m.via === 'email' && m.sender === 'owner' && m.subject && !/^\s*re:/i.test(m.subject))) {
      return `<li class="msg ${side} msg-email"><div class="msg-who">${esc(who)} <span class="msg-when">${esc(when)} · email</span></div>
        <details><summary>${esc(m.subject || 'SoloPrint email')}</summary><div class="msg-body">${linkifyText(m.body)}</div></details></li>`;
    }
    return `<li class="msg ${side}"><div class="msg-who">${esc(who)} <span class="msg-when">${esc(when)}${m.via === 'email' ? ' · by email' : ''}</span></div><div class="msg-body">${linkifyText(m.body)}</div></li>`;
  }).join('')}</ol>`;
}
// Steps the order went through, as quiet lines in the owner's feed (between the messages, by time).
function orderEvents(b) {
  const h = b.phaseHistory || {}, out = [];
  const add = (at, body) => { if (at) out.push({ event: true, at, body }); };
  const amt = v => Number(v) > 0 ? ` $${Number(v).toFixed(2)}` : '';
  add(b.createdAt, 'Request received');
  add(h.details_check, 'Asked them to check the details');
  add(h.quote_sent, 'Quote sent');
  add(b.customerApprovedAt, 'They approved the quote');
  add(h.order_received, 'Order confirmed');
  add(b.depositAt, 'Deposit received' + amt(b.depositAmount));
  add(h.final_payment_needed, 'Printing done');
  add(b.balancePaidAt || b.paidAt, 'Paid in full' + amt(b.balancePaid));
  add(h.delivered, String(b.deliveryTracking || '') === 'Handed over in person' ? 'Handed over' : 'Shipped');
  return out;
}
// The order's one feed: messages, the shop's emails and the steps, oldest first, with the reply box under it.
function renderOwnerConversation(b) {
  if (!state.messagesReady) return '';
  const list = messagesFor(b.id);
  const draft = ownerMessageDraft(b);
  const feed = list.concat(orderEvents(b)).sort((x, y) => String(x.at || '').localeCompare(String(y.at || '')));
  const count = list.filter(m => m.via !== 'auto').length;
  return `<details class="conversation" id="conv-${b.id}" open>
    <summary><strong>Messages and updates</strong> ${count ? `(${count})` : ''} ${conversationChip(b.id)}</summary>
    ${renderThread(feed, 'owner', b.clientName)}
    ${renderMessageHelp(b)}
    <div class="field" style="margin-top:10px;"><label for="msg-text-${b.id}">Message to ${esc(b.clientName || 'the customer')} (just a message)</label>
      <textarea id="msg-text-${b.id}" class="autogrow" rows="3" spellcheck="true" maxlength="5000" placeholder="They get this by email and on their order page." oninput="state.msgDrafts['${b.id}'] = this.value; autoGrow(this)">${esc(draft)}</textarea>
      <div class="field-help">Sends only your words, by email and on their order page. It never sends the quote, asks for payment or changes the order.</div></div>
    <div class="alert error" id="msg-err-${b.id}"></div>
    <button class="btn-sm" type="button" id="msg-send-${b.id}" onclick="sendOwnerMessage('${b.id}')">Send message only</button>
  </details>`;
}
// Above the message box: says what the box does NOT do, points to the real step button, and adds a Venmo link or the order link to the message.
function renderMessageHelp(b) {
  const id = esc(b.id), st = deskStep(b), priced = b.items.every(itemPriced);
  const amt = priced ? Math.max(0, expectedPayment(b, 'payment_received')) : 0;
  const stepWords = { quote: 'To send the quote (with its approve link), use the "Send quote" button at the top of this order.', confirm: 'To ask for payment, use "Confirm order" at the top of this order: its email has the Venmo link.', print: '', ship: '' }[st.key] || '';
  return `<div class="msg-help" id="msg-help-${id}">
    ${stepWords ? `<div class="alert" style="display:block;" id="msg-step-hint-${id}" role="status">${esc(stepWords)} <button type="button" class="btn-link" onclick="document.getElementById('order-${id}').scrollIntoView({ block: 'start' })">Go to the top</button></div>` : ''}
    <div class="field-help"><strong>Add to your message:</strong></div>
    <div class="msg-help-row">
      <div class="field" style="margin:0;"><label for="msg-venmo-amt-${id}">Venmo amount ($)</label>
        <input type="number" id="msg-venmo-amt-${id}" min="0" step="0.01" inputmode="decimal" value="${amt ? amt.toFixed(2) : ''}" placeholder="e.g. 25" /></div>
      <button type="button" class="btn-sm" id="msg-add-venmo-${id}" onclick="msgInsertVenmo('${id}')">Add my Venmo link</button>
      <button type="button" class="btn-sm" id="msg-add-order-${id}" onclick="msgInsertOrderLink('${id}')">Add their order page link</button>
    </div></div>`;
}
function msgInsert(id, text) {
  const el = document.getElementById(`msg-text-${id}`);
  state.msgDrafts = state.msgDrafts || {};
  const cur = el ? el.value : (state.msgDrafts[id] || '');
  const next = cur.trim() ? cur.replace(/\s+$/, '') + '\n\n' + text : text;
  state.msgDrafts[id] = next;
  if (el) { el.value = next; autoGrow(el); el.focus(); }
}
function msgInsertVenmo(id) {
  const b = (state.batches || []).find(x => x.id === id);
  if (!b) return;
  const amount = document.getElementById(`msg-venmo-amt-${id}`)?.value;
  const url = venmoCustomUrl(amount, venmoNote(b, ''));
  if (!url) { showAlert(`msg-err-${id}`, 'Type the Venmo amount first.', 'error'); return; }
  showAlert(`msg-err-${id}`, '', 'error');
  msgInsert(id, `Pay $${(Math.round(Number(amount) * 100) / 100).toFixed(2)} by Venmo: ${url}`);
}
function msgInsertOrderLink(id) {
  const b = (state.batches || []).find(x => x.id === id);
  if (b) msgInsert(id, `Your order page: ${orderLinkFor(b)}`);
}
async function sendOwnerMessage(jobId) {
  const text = String((state.msgDrafts || {})[jobId] || '').trim();
  if (!text) { showAlert(`msg-err-${jobId}`, 'Write a message first.', 'error'); return; }
  const btn = document.getElementById(`msg-send-${jobId}`);
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  try {
    const rows = await supaFetch('/order_messages', { method: 'POST', body: JSON.stringify({ job_id: jobId, sender: 'owner', via: 'site', body: text }) });
    const saved = cleanMessage((rows || [])[0] || { job_id: jobId, sender: 'owner', via: 'site', body: text, created_at: new Date().toISOString() });
    if (saved) state.messages.push(saved);
    state.msgDrafts[jobId] = '';
    state.openConversation = jobId;
    render();
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Send message'; }
    showAlert(`msg-err-${jobId}`, "Couldn't send. If you were logged out, log in again; if this is the first time, run supabase/messages.sql.", 'error');
  }
}
// Customers: the conversation on their order page.
function renderCustomerConversation(b) {
  if (!state.messagesReady) return '';
  state.msgDrafts = state.msgDrafts || {};
  return `<div class="conversation customer-conversation" id="conv-${b.id}">
    <div class="card-title" style="margin-bottom:6px;">Messages</div>
    ${renderThread(messagesFor(b.id), 'customer')}
    <div class="field" style="margin-top:10px;"><label for="cmsg-text-${b.id}">Send a message about this order</label>
      <textarea id="cmsg-text-${b.id}" class="autogrow" rows="3" spellcheck="true" maxlength="5000" placeholder="Questions, changes, answers..." oninput="state.msgDrafts['${b.id}'] = this.value; autoGrow(this)">${esc(state.msgDrafts[b.id] || '')}</textarea></div>
    <div class="alert error" id="cmsg-err-${b.id}"></div>
    <button class="btn-sm" type="button" id="cmsg-send-${b.id}" onclick="sendCustomerMessage('${b.id}')">Send</button>
    <div class="field-help" style="margin-top:6px;">You can also just reply to any of my emails.</div>
  </div>`;
}
async function sendCustomerMessage(jobId) {
  const text = String((state.msgDrafts || {})[jobId] || '').trim();
  const token = (state.batches.find(b => b.id === jobId) || {}).accessToken || '';
  if (!text) { showAlert(`cmsg-err-${jobId}`, 'Write a message first.', 'error'); return; }
  const btn = document.getElementById(`cmsg-send-${jobId}`);
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  try {
    await supaFetch('/rpc/customer_send_message', { method: 'POST', body: JSON.stringify({ p_token: token, p_body: text }) });
    const rows = await supaFetch('/rpc/customer_messages', { method: 'POST', body: JSON.stringify({ p_token: token }) });
    state.messages = (state.messages || []).filter(m => m.jobId !== jobId).concat((rows || []).map(m => cleanMessage(m, jobId)).filter(Boolean));
    state.msgDrafts[jobId] = '';
    render();
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Send'; }
    showAlert(`cmsg-err-${jobId}`, "Couldn't send your message. Please try again, or reply to one of my emails.", 'error');
  }
}
function openConversation(id) {
  state.openConversation = id;
  focusOwnerOrder(id);
  document.getElementById(`msg-text-${id}`)?.focus({ preventScroll: true });
}

// ── PRACTICE ORDER (owner tab "Practice") ─────────────────────────────────
// A pretend customer and order for trying the whole flow from both sides on one page. It lives only in
// this page's memory (state.practice): nothing is saved to the database and no email is sent. The emails a
// real order would send are written from your real email wording and put in the chat instead.
// Which email goes out when mirrors emailsFor in email/Code.gs; keep the two in step.
const PRACTICE_PHASE_EMAILS = { quote_sent: 'quote', order_received: 'confirmed', final_payment_needed: 'final_payment_needed', delivered: 'delivered' };
function practiceDesigns() { return state.gallery.filter(g => g.published && g.title); }
function startPractice(galleryId) {
  const g = state.gallery.find(x => x.id === galleryId);
  let item;
  if (g) {
    item = { ...blankItem(), ...galleryItemFields(g), mode: 'gallery' };
    if (item.designParts.length) applyPartColors(item); else ensureItemColor(item);
  } else {
    item = { ...blankItem(), name: 'Phone stand', qty: 2, filType: 'black', grams: 30, knownMinutes: 90, mode: 'link', notes: 'Can it fit a tablet too?' };
  }
  const now = new Date().toISOString();
  const order = normalizeBatch({ id: 'practice', clientName: 'Pat Practice', clientEmail: 'pat.practice@example.com', createdAt: now, delivery: 'ship',
    phase: 'estimate', paymentStatus: 'unpaid', items: [item], phaseHistory: { estimate: now } });
  state.practice = { order, messages: [], questions: '', mins: String(item.knownMinutes || ''), grams: String(item.grams || ''), tracking: '', remindedAt: '', reviewAskedAt: '' };
  practiceEmail('owner_new', true);
  practiceEmail('customer_received');
  render();
}
function practiceSay(sender, via, body, subject = '', toOwner = false) {
  const p = state.practice;
  p.messages.push({ id: 'p' + (p.messages.length + 1), jobId: 'practice', sender, via, subject, body, toOwner, at: new Date().toISOString() });
}
function practiceVars(order) {
  const o = order || state.practice.order, rules = rulesFor(o), custom = state.settings.emails || {};
  const priced = o.items.length && o.items.every(itemPriced);
  const total = priced ? orderSum(o) : null;
  const est = o.items.reduce((s, it) => s + (calcTotal(it.minutes || it.knownMinutes, it.grams, it, it.qty, rules) || 0), 0);
  const left = total ? amountLeft(o, total, rules) : 0;
  const fp = finalPayment(o, total || 0, rules);
  const withPrices = o.items.map((it, i) => {
    const each = itemPriced(it) ? printPrice(it.minutes, it.grams, it, rules) : null;
    return detailsItemsText({ items: [it] }).replace(/^1\)/, `${i + 1})`) + (each !== null ? `\n   Price: $${(each * it.qty).toFixed(2)}${it.qty > 1 ? ` ($${each.toFixed(2)} each)` : ''}` : '');
  }).join('\n\n');
  const vars = { name: o.clientName, customerName: o.clientName, customerEmail: o.clientEmail, title: orderTitle(o), submitted: formatAustinTime(o.createdAt),
    items: detailsItemsText(o), itemsWithPrices: withPrices, estimate: est ? est.toFixed(2) : '', total: total ? total.toFixed(2) : '',
    specialRoll: '', extraCharges: '', amountDue: left > 0 ? left.toFixed(2) : '', venmoLink: left > 0 ? venmoPayUrl(o, left, o.paymentStatus === 'deposit_received' ? 'balance' : 'full') : '',
    ...payWording(o, rules), ...payExtras(o, rules),
    checkoutLink: o.checkoutPay && o.checkoutPay.amount && featureOn('checkoutPay') ? venmoPayUrl(o, o.checkoutPay.amount, 'full') : '',
    depositDue: left > 0 && o.paymentStatus !== 'deposit_received' && depositAmount(o, total || 0, rules) > 0 && depositAmount(o, total || 0, rules) < total ? depositAmount(o, total, rules).toFixed(2) : '',
    depositPercent: String(Math.round(Number(rules.depositPercent) || 0)),
    depositLink: left > 0 && o.paymentStatus !== 'deposit_received' && depositAmount(o, total || 0, rules) > 0 && depositAmount(o, total || 0, rules) < total ? venmoPayUrl(o, depositAmount(o, total, rules), 'deposit') : '',
    postage: postageRefund(o, rules) ? postageRefund(o, rules).postage.toFixed(2) : '',
    refund: postageRefund(o, rules) ? postageRefund(o, rules).refund.toFixed(2) : '',
    refundNote: postageRefund(o, rules) ? (postageRefund(o, rules).refund > 0 ? `I'll send your $${postageRefund(o, rules).refund.toFixed(2)} shipping deposit refund by Venmo.` : 'Postage used up the whole shipping deposit, so there is no refund this time.') : '',
    deposit: fp.deposit.toFixed(2), remainder: fp.remainder.toFixed(2), shippingFee: fp.fee.toFixed(2), shippingDeposit: fp.fee.toFixed(2), remainderLink: total ? venmoPayUrl(o, fp.remainder, 'balance') : '',
    materialNote: materialNote() + ' ' + colorDelayNote(), queueNote: '', designTermsNote: '', orderLink: '(link to their order page)', siteLink: location.origin,
    delivery: [o.deliveryDate && `Ship date: ${o.deliveryDate}`, o.deliveryTracking && `Tracking number: ${o.deliveryTracking}`].filter(Boolean).join('\n'),
    photo: '', vacationNote: vacationText(state.settings.vacation), reviewLink: '(link to the review form)', detailsQuestions: o.detailsQuestions || '', detailsItems: detailsBreakdown(o) };
  vars.invoiceSummary = invoiceSummary(vars, o, total || 0, rules);
  vars.footer = renderEmailText(emailTemplate('footer', custom).body, vars);
  return vars;
}
function practiceEmail(key, toOwner = false) {
  const tpl = emailTemplate(key, state.settings.emails || {}), vars = practiceVars(), o = state.practice.order;
  vars.ownerLink = '(link that opens this order in owner mode)';
  vars.approvalNote = o.phase === 'order_received' ? 'I sent them the deposit request automatically, so there is nothing to confirm.' : 'Confirm the order on your dashboard when you know you can make it.';
  if (key === 'deposit') vars.amountPaid = (Number(o.depositAmount) || 0).toFixed(2);
  if (key === 'payment') vars.amountPaid = (Number(o.balancePaid) || 0).toFixed(2);
  practiceSay('owner', 'auto', renderEmailText(tpl.body, vars), renderEmailText(tpl.subject, vars).replace(/\s*\n\s*/g, ' '), toOwner);
}
// Every change goes through here, so the emails it would send appear in the chat.
function practiceChange(fn) {
  const p = state.practice;
  if (!p) return;
  const before = JSON.parse(JSON.stringify(p.order));
  fn(p.order);
  const o = p.order;
  if (o.phase !== before.phase) {
    if (o.phase === 'details_check') practiceSay('owner', 'email', o.detailsEmail.body, o.detailsEmail.subject);
    else if (PRACTICE_PHASE_EMAILS[o.phase]) practiceEmail(PRACTICE_PHASE_EMAILS[o.phase]);
  } else if (o.phase === 'delivered' && (o.deliveryTracking || '') !== (before.deliveryTracking || '') && o.deliveryTracking) {
    practiceEmail('delivery_update');
  }
  if (o.customerApprovedAt && !before.customerApprovedAt) practiceEmail('owner_approved', true);
  if (o.paymentStatus === 'deposit_received' && before.paymentStatus !== 'deposit_received' && !isPaidInFull(before)) practiceEmail('deposit');
  if (isPaidInFull(o) && !isPaidInFull(before)) practiceEmail('payment');
  render();
}

// Your side
function practiceSendQuote() {
  const p = state.practice, mins = parseFloat(p.mins), grams = parseFloat(p.grams);
  const it = p.order.items[0];
  if (fixedPrice(it) === null && (!(mins > 0) || !(grams > 0))) { showAlert('practice-err', 'Enter print time and grams to quote.', 'error'); return; }
  practiceChange(o => {
    o.items.forEach(x => { x.minutes = mins || x.knownMinutes || null; x.grams = grams || x.grams; });
    o.rates = quoteRates(currentRules());
    o.phase = 'quote_sent'; o.paymentStatus = 'payment_requested'; o.customerApprovedAt = '';
    stampPhase(o, 'quote_sent');
  });
}
function practiceAskDetails() {
  const p = state.practice;
  const questions = String(p.questions || '').trim();
  if (!questions) { showAlert('practice-err', 'Write your questions first.', 'error'); return; }
  practiceChange(o => {
    o.detailsQuestions = questions;
    o.detailsEmail = detailsEmailFor(o, questions);
    o.phase = 'details_check';
    stampPhase(o, 'details_check');
  });
  p.questions = '';
  render();
}
function practicePhase(phase) {
  const o = state.practice && state.practice.order;
  if (!o) return;
  if (phase === 'quote_sent' && beforeQuote(o.phase)) { practiceSendQuote(); return; }
  if (!canAdvanceToPhase(o.phase, phase)) { render(); return; }
  if (phase === 'details_check') { render(); document.getElementById('practice-questions')?.focus(); return; }
  practiceChange(x => { x.phase = phase; stampPhase(x, phase); });
}
function practicePayment(status) {
  const o = state.practice && state.practice.order;
  if (!o || !canAdvancePayment(o.paymentStatus, status)) { render(); return; }
  let amount = 0;
  if (status === 'deposit_received' || status === 'payment_received') {
    amount = askPaymentAmount(o, status);
    if (!(amount > 0)) { if (amount !== null) alert('Type the amount they paid, like 45.00. Nothing was changed and no email was sent.'); render(); return; }
  }
  practiceChange(x => {
    x.paymentStatus = status;
    if (status === 'deposit_received') { if (!x.depositAt) x.depositAt = new Date().toISOString(); x.depositAmount = amount; }
    if (status === 'payment_received') { x.balancePaid = amount; if (!x.paidAt) x.paidAt = new Date().toISOString(); }
  });
}
function practiceSaveTracking() {
  const p = state.practice;
  practiceChange(o => {
    o.deliveryTracking = String(p.tracking || '').trim();
    o.postageCost = String(p.postage || '').trim() === '' ? '' : Number(p.postage);
    // Like the real site: the tracking number on a Ready to Ship order ships it.
    if (o.phase === 'ready_to_ship' && o.deliveryTracking) { o.phase = 'delivered'; stampPhase(o, 'delivered'); }
  });
}
// The automatic follow-up emails (quote reminder, review request), without waiting days.
function practiceSkipAhead() {
  const p = state.practice, o = p.order;
  if (o.phase === 'quote_sent' && !o.customerApprovedAt && !p.remindedAt) { practiceEmail('reminder'); p.remindedAt = new Date().toISOString(); }
  else if (o.phase === 'delivered' && !p.reviewAskedAt) { practiceEmail('review_request'); p.reviewAskedAt = new Date().toISOString(); }
  else { showAlert('practice-err', 'Nothing to send yet. Use this once the quote is sent and not approved (a reminder), or once the order is Shipped (a review request).', 'error'); return; }
  render();
}
function practiceMessage(sender) {
  const p = state.practice, id = sender === 'owner' ? 'practice-owner-msg' : 'practice-customer-msg';
  const el = document.getElementById(id);
  const text = String(el ? el.value : '').trim();
  if (!text) return;
  practiceSay(sender, 'site', text);
  render();
  document.getElementById(id)?.focus();
}
// Customer side
function practiceApprove() {
  practiceChange(o => {
    o.customerApprovedAt = new Date().toISOString();
    if (featureOn('autoDeposit') && o.phase === 'quote_sent') { o.phase = 'order_received'; stampPhase(o, 'order_received'); }   // like the real site
  });
}
function practicePay(amount) { practiceSay('customer', 'site', `I just sent $${amount.toFixed(2)} on Venmo.`); render(); }

function renderPracticeCustomer() {
  const o = state.practice.order, rules = rulesFor(o);
  const total = o.items.every(itemPriced) ? orderSum(o) : null;
  let action = '';
  if (o.phase === 'quote_sent') {
    action = o.customerApprovedAt ? '<div class="order-action"><strong>Thanks!</strong> We got your go-ahead and will confirm your order soon.</div>'
      : `<div class="order-action"><button class="btn-primary" type="button" id="practice-approve" onclick="practiceApprove()">Looks good, I'd like to order</button>
        <div class="order-action-sub">Total $${total !== null ? total.toFixed(2) : '—'}. Nothing is charged yet.</div></div>`;
  } else if (phaseIndex(o.phase) >= phaseIndex('order_received') && total && !isPaidInFull(o)) {
    const left = balanceDue(o, total, rules), deposit = depositAmount(o, total, rules);
    const shipIn = phaseIndex(o.phase) >= phaseIndex('final_payment_needed');
    const offerDeposit = o.paymentStatus !== 'deposit_received' && o.phase === 'order_received' && deposit > 0 && deposit < total;
    action = `<div class="order-action">
      ${offerDeposit ? `<button class="btn-sm" type="button" id="practice-pay-deposit" onclick="practicePay(${deposit})">Pay the deposit, $${deposit.toFixed(2)} (pretend)</button>` : ''}
      <button class="btn-sm" type="button" id="practice-pay-all" onclick="practicePay(${left})">${shipIn ? 'Pay the rest and shipping deposit' : 'Pay'}, $${left.toFixed(2)} (pretend)</button>
      ${shipIn ? `<div class="order-action-sub">${esc(shippingDepositNote(rules))}</div>` : ''}
      <div class="order-action-sub">On the real site these open Venmo. Here they just tell you in the chat.</div></div>`;
  } else if (isPaidInFull(o)) action = '<div class="order-action"><strong>Payment received.</strong> Thank you!</div>';
  return `<section class="card practice-side" aria-labelledby="practice-cust-h">
    <h3 class="card-title" id="practice-cust-h">What ${esc(o.clientName)} sees</h3>
    <div class="job-title">${esc(o.clientName)}'s Request</div>
    ${renderTrackerSteps(o)}
    ${action}
    <div class="conversation customer-conversation"><div class="card-title" style="margin-bottom:6px;">Messages</div>
      ${renderThread(state.practice.messages, 'customer')}
      <div class="field" style="margin-top:10px;"><label for="practice-customer-msg">Message as ${esc(o.clientName)}</label>
        <textarea id="practice-customer-msg" class="autogrow" rows="2" spellcheck="true" oninput="autoGrow(this)" placeholder="Pretend to be the customer..."></textarea></div>
      <button class="btn-sm" type="button" id="practice-customer-send" onclick="practiceMessage('customer')">Send as customer</button>
    </div>
  </section>`;
}
function renderPracticeOwner() {
  const p = state.practice, o = p.order;
  const total = o.items.every(itemPriced) ? orderSum(o) : null;
  return `<section class="card practice-side" aria-labelledby="practice-owner-h">
    <h3 class="card-title" id="practice-owner-h">What you see</h3>
    <div class="job-title">${esc(o.clientName)} ${conversationChipFor(p.messages)}</div>
    <div class="job-meta">${esc(o.clientEmail)} · ${esc(o.items.map(it => `${it.name}${it.qty > 1 ? ` × ${it.qty}` : ''} (${filamentLabel(it)})`).join(', '))}${total !== null ? ` · total $${total.toFixed(2)}` : ''}</div>
    <div class="row2" style="margin-top:10px;">
      <div class="field"><label for="practice-phase">Order phase</label>
        <select id="practice-phase" class="phase-select" onchange="practicePhase(this.value)">
          ${ORDER_PHASES.filter(ph => ph.id !== 'details_check').map((ph, idx0) => { const idx = phaseIndex(ph.id); return `<option value="${ph.id}" ${o.phase === ph.id ? 'selected' : ''} ${idx === phaseIndex(o.phase) || idx === phaseIndex(o.phase) + 1 || (ph.id === 'quote_sent' && beforeQuote(o.phase)) ? '' : 'disabled'}>${ph.label}</option>`; }).join('')}
        </select></div>
      <div class="field"><label for="practice-payment">Payment status</label>
        <select id="practice-payment" class="phase-select" onchange="practicePayment(this.value)">
          ${PAYMENT_PHASES.map((ph, idx) => `<option value="${ph.id}" ${o.paymentStatus === ph.id ? 'selected' : ''} ${idx >= paymentIndex(o.paymentStatus) ? '' : 'disabled'}>${ph.label}</option>`).join('')}
        </select></div>
    </div>
    ${beforeQuote(o.phase) ? `<fieldset class="owner-edit-item"><legend>Before the quote</legend>
      <div class="field"><label for="practice-questions">Confirm details: your questions</label>
        <textarea id="practice-questions" class="autogrow" rows="2" spellcheck="true" oninput="state.practice.questions = this.value; autoGrow(this)">${esc(p.questions)}</textarea></div>
      <button class="btn-sm" type="button" id="practice-ask" onclick="practiceAskDetails()">Send questions</button>
      <div class="row2" style="margin-top:10px;">
        <div class="field"><label for="practice-mins">Print time (minutes)</label><input type="number" id="practice-mins" min="0" value="${esc(p.mins)}" oninput="state.practice.mins = this.value" /></div>
        <div class="field"><label for="practice-grams">Grams</label><input type="number" id="practice-grams" min="0" value="${esc(p.grams)}" oninput="state.practice.grams = this.value" /></div>
      </div>
      <button class="btn-sm" type="button" id="practice-quote" onclick="practiceSendQuote()">Save &amp; notify (send quote)</button>
    </fieldset>` : ''}
    ${o.phase === 'delivered' || o.phase === 'ready_to_ship' ? `<div class="field"><label for="practice-tracking">Carrier and tracking number</label>
      <input type="text" id="practice-tracking" value="${esc(p.tracking)}" oninput="state.practice.tracking = this.value" /></div>
      <div class="field"><label for="practice-postage">What postage cost ($)</label>
      <input type="number" step="0.01" min="0" id="practice-postage" value="${esc(p.postage || '')}" oninput="state.practice.postage = this.value" /></div>
      <button class="btn-sm" type="button" onclick="practiceSaveTracking()">${o.phase === 'ready_to_ship' ? 'Save tracking and mark Shipped' : 'Save shipping details'}</button>` : ''}
    <div style="margin-top:8px;"><button class="btn-sm" type="button" id="practice-skip" onclick="practiceSkipAhead()">Pretend a few days have passed</button>
      <div class="field-help">The real shop sends two emails on its own as days go by: a reminder if the customer hasn't approved their quote, and a review request about a week after shipping. This button shows you that email now instead of making you wait. It only does something when the quote is sent but not approved, or when the order is Shipped.</div></div>
    <div class="alert error" id="practice-err"></div>
    ${renderTrackerSteps(o, false)}
    <div class="conversation"><div class="card-title" style="margin-bottom:6px;">Conversation</div>
      ${renderThread(p.messages, 'owner', o.clientName)}
      <div class="field" style="margin-top:10px;"><label for="practice-owner-msg">Message to ${esc(o.clientName)}</label>
        <textarea id="practice-owner-msg" class="autogrow" rows="2" spellcheck="true" oninput="autoGrow(this)"></textarea></div>
      <button class="btn-sm" type="button" id="practice-owner-send" onclick="practiceMessage('owner')">Send message</button>
    </div>
  </section>`;
}
function conversationChipFor(list) {
  const real = list.filter(m => !m.toOwner);
  const last = real[real.length - 1];
  return !last ? '' : last.sender === 'customer' ? '<span class="status waiting-you">Waiting on you</span>' : '<span class="status waiting-them">Waiting on customer</span>';
}
function renderPracticePage() {
  if (!state.galleryLoaded) loadGallery().then(render);
  const designs = practiceDesigns();
  return `<div class="owner-page-header"><div class="section-header"><div>
      <h2 class="section-title">Practice order</h2>
      <div class="section-sub">A pretend customer for trying the whole order from both sides. Nothing here is saved or emailed, and real customers never see it. Emails show up in the chat instead.</div>
    </div></div></div>
    <div class="card practice-start">
      <div class="row2">
        <div class="field"><label for="practice-design">Practice request for</label>
          <select id="practice-design"><option value="">A phone stand (link request)</option>
            ${designs.map(g => `<option value="${esc(g.id)}">${esc(g.title)}</option>`).join('')}</select></div>
        <div class="field" style="align-self:end;"><button class="btn-sm" type="button" id="practice-start" onclick="startPractice(document.getElementById('practice-design').value)">${state.practice ? 'Start over' : 'Start a practice order'}</button></div>
      </div>
      ${state.practice ? '' : '<div class="field-help">Starting one sends the pretend "New request" and "Request received" emails into the chat, like a real request.</div>'}
    </div>
    ${state.practice ? `<div class="practice-grid">${renderPracticeCustomer()}${renderPracticeOwner()}</div>` : ''}`;
}

// ── Settings → Updates: merged changes from GitHub, newest first, grouped by day
async function loadSiteUpdates(force) {
  if (state.siteUpdatesLoading || (state.siteUpdates && !force)) return;
  state.siteUpdatesLoading = true; state.siteUpdatesError = false; render();
  try {
    const res = await fetch('https://api.github.com/repos/jeffsolo49/soloprint/pulls?state=closed&per_page=100&sort=updated&direction=desc', { cache: 'no-store' });
    if (!res.ok) throw new Error('bad');
    const list = await res.json();
    state.siteUpdates = list.filter(p => p.merged_at && !/^claude\.md/i.test(p.title || ''))
      .sort((a, b) => new Date(b.merged_at) - new Date(a.merged_at))
      .map(p => ({ id: p.number, title: p.title, at: p.merged_at, body: updateBodyText(p.body) }));
  } catch (e) { state.siteUpdatesError = true; }
  state.siteUpdatesLoading = false; render();
}
function updateBodyText(body) {
  return String(body || '').replace(/\r/g, '')
    .split('\n').filter(l => !/Generated with|claude\.ai\/code\/session/i.test(l)).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}
function showOlderUpdates() { state.siteUpdatesAll = true; render(); }
function renderUpdatesSettings() {
  if (!state.siteUpdates && !state.siteUpdatesLoading && !state.siteUpdatesError) setTimeout(loadSiteUpdates, 0);
  let inner;
  if (state.siteUpdatesError) inner = `<p class="field-help">Couldn't load the list. <button type="button" class="btn-link" onclick="loadSiteUpdates(true)">Try again</button></p>`;
  else if (!state.siteUpdates) inner = `<p class="field-help">Loading…</p>`;
  else {
    const cutoff = Date.now() - 30 * 86400000;
    const shown = state.siteUpdates.filter(u => state.siteUpdatesAll || new Date(u.at).getTime() >= cutoff);
    const day = iso => new Date(iso).toLocaleDateString('en-US', { timeZone: AUSTIN_TIMEZONE, month: 'short', day: 'numeric', year: 'numeric' });
    let last = '';
    inner = shown.map(u => {
      const d = day(u.at), head = d !== last ? `<h4 class="updates-day">${esc(d)}</h4>` : ''; last = d;
      return `${head}<details class="update-item"><summary>${esc(u.title)}</summary>${u.body ? `<div class="update-body" style="white-space:pre-wrap">${esc(u.body)}</div>` : ''}</details>`;
    }).join('') || '<p class="field-help">No changes in the last 30 days.</p>';
    if (!state.siteUpdatesAll && shown.length < state.siteUpdates.length) inner += `<p><button type="button" class="btn-secondary" onclick="showOlderUpdates()">Show older changes</button></p>`;
  }
  return `<div class="card"><h3 class="card-title">Updates</h3><div class="field-help">Every change made to the site, newest first. Tap one to read the details.</div>${inner}</div>`;
}


// A color's photo is an example print, shown bigger on the same page (not a new tab) and closed with the button, Esc or a tap outside.
function colorPhotoNote(c) {
  return t('colorPhotoNote').replace(/\{color\}/gi, c.name);
}
function openColorPhoto(id) {
  const c = customerColors().find(x => x.id === id);
  if (c && c.photo) openPhotoViewer(c.photo, `Example print in ${c.name} filament`, colorPhotoNote(c));
}
function openPhotoViewer(url, alt, caption) {
  closePhotoViewer();
  const opener = document.activeElement;
  const box = document.createElement('div');
  box.id = 'photo-viewer';
  box.className = 'photo-viewer';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', alt);
  box.innerHTML = `<div class="photo-viewer-card">
    <img src="${esc(url)}" alt="${esc(alt)}" referrerpolicy="no-referrer" />
    <p class="photo-viewer-caption">${esc(caption)}</p>
    <button type="button" class="btn-primary photo-viewer-close" onclick="closePhotoViewer()">Close</button>
  </div>`;
  box.addEventListener('click', e => { if (e.target === box) closePhotoViewer(); });
  box._opener = opener;
  document.body.appendChild(box);
  document.addEventListener('keydown', photoViewerKey);
  box.querySelector('.photo-viewer-close').focus();
}
function photoViewerKey(e) {
  if (e.key === 'Escape') closePhotoViewer();
}
function closePhotoViewer() {
  const box = document.getElementById('photo-viewer');
  document.removeEventListener('keydown', photoViewerKey);
  if (!box) return;
  const opener = box._opener;
  box.remove();
  if (opener && document.contains(opener) && opener.focus) opener.focus();
}

// ── ETSY ORDERS TO MAKE ───────────────────────────────────────────────────
// Owner only (Orders > Etsy to make). Etsy orders still to print, each with its parts and colors, and one print list
// across all of them grouped by color. Saved in owner_private key `etsy_todo`: { orders: [{ id, etsyId, buyer, due, note,
// createdAt, done, doneAt, lines: [{ id, what, color, qty, printed }] }] }. Nothing here touches Etsy or the sales numbers.
function etsyTodo() { const d = (state.ownerPrivate && state.ownerPrivate.etsy_todo) || {}; return Array.isArray(d.orders) ? d.orders : []; }
async function saveEtsyTodo(orders, msg) {
  state.ownerPrivate = { ...(state.ownerPrivate || {}), etsy_todo: { orders } };
  try { await saveOwnerPrivate('etsy_todo'); state.todoMsg = msg || ''; render(); }
  catch (e) { state.todoMsg = ''; render(); showAlert('todo-err', "Couldn't save. Check you're logged in, and that supabase/owner-tools.sql has been run.", 'error'); }
}
function todoColorName(key) {
  if (!key) return '';
  const c = (state.settings.colors || []).find(x => x.id === key);
  return c ? c.name : key === 'black' ? 'Black' : key === 'white' ? 'White' : key;
}
function todoColorHex(name) {
  const n = String(name || '').trim().toLowerCase();
  const c = (state.settings.colors || []).find(x => String(x.name).trim().toLowerCase() === n);
  return c ? c.hex : n === 'black' ? '#111111' : n === 'white' ? '#ffffff' : '';
}
// ── To make: one print list for site orders and Etsy orders ──
// Orders on the site that are Confirmed & Printing show up here as to-do orders (same shape as the Etsy ones: lines of
// { id, what, color, qty, printed }), one line per part and color. Their tick boxes are kept in owner_private key
// `site_todo` ({ ticks: { lineId: printedCount } }); the order itself is never changed by ticking.
function siteTodoTicks() { const d = (state.ownerPrivate && state.ownerPrivate.site_todo) || {}; return d.ticks && typeof d.ticks === 'object' ? d.ticks : {}; }
function siteTodoOrders() {
  const ticks = siteTodoTicks();
  return (state.batches || []).filter(b => (b.phase || 'estimate') === 'order_received').map(b => {
    const lines = [];
    (b.items || []).forEach((it, i) => {
      const q = Math.max(1, parseInt(it.qty, 10) || 1) * Math.max(1, Number(it.versionCount) || 1);
      const add = (key, what, color, extra) => lines.push({ id: `${b.id}:${i}:${key}`, what, color, qty: q, printed: Math.min(q, Number(ticks[`${b.id}:${i}:${key}`]) || 0), galleryId: it.galleryId || '', ...extra });
      const parts = (it.designParts || []).filter(p => !p.optional || p.include);
      if (parts.length) parts.forEach(p => add(p.id, `${p.name} (${it.name || 'Item'})`, cmColor(p.colorId).name, { partId: p.id }));
      else {
        const main = it.color || ({ black: 'Black', white: 'White' }[it.filType]) || (it.filType === 'special_order' ? it.specialColor : '') || '';
        add('item', `${it.name || 'Item'}${it.versionName ? ` - ${it.versionName}` : ''}`, main);
        (it.extraColors || []).forEach((x, k) => add(`x${k}`, `${it.name || 'Item'}: ${x.parts || 'other parts'}`, x.name || ''));
      }
      if (it.packIncluded) add('kit', 'Joining Kit', '', { qty: Math.max(1, parseInt(it.qty, 10) || 1) });
    });
    return { id: b.id, site: true, etsyId: '', buyer: b.clientName || b.clientEmail || '', title: orderTitle(b), due: '', createdAt: b.createdAt, note: '', lines };
  }).filter(o => o.lines.length);
}
// Etsy orders and site orders together (site ones are marked `site`).
function todoOpenOrders() {
  return etsyTodo().filter(o => !o.done).concat(siteTodoOrders())
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')) || String(a.createdAt).localeCompare(String(b.createdAt)));
}
function todoFind(id, lineId) {
  const o = todoOpenOrders().find(x => x.id === id), l = o && (o.lines || []).find(x => x.id === lineId);
  return o && l ? { o, l } : null;
}
async function siteTick(lineId, value) {
  const valid = new Set(siteTodoOrders().flatMap(o => o.lines.map(l => l.id)));
  const ticks = { ...siteTodoTicks() };
  if (value > 0) ticks[lineId] = value; else delete ticks[lineId];
  Object.keys(ticks).forEach(k => { if (!valid.has(k)) delete ticks[k]; });
  state.ownerPrivate = { ...(state.ownerPrivate || {}), site_todo: { ticks } };
  try { await saveOwnerPrivate('site_todo'); render(); }
  catch (e) { showAlert('todo-err', "Couldn't save the tick. Check you're logged in.", 'error'); }
}
// Prints just the list (the rest of the page is hidden by the print styles).
function printTodoList() {
  const root = document.documentElement;
  root.classList.add('printing-todo');
  window.addEventListener('afterprint', () => root.classList.remove('printing-todo'), { once: true });
  window.print();
}
function todoLeft(l) { return Math.max(0, (Number(l.qty) || 1) - (Number(l.printed) || 0)); }
function todoDraft() { if (!state.todoDraft) state.todoDraft = { etsyId: '', buyer: '', due: '', note: '', lines: [] }; return state.todoDraft; }
function todoDue(o) {
  if (!o.due) return '';
  const days = Math.round((new Date(o.due + 'T12:00:00') - new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00')) / 864e5);
  const when = new Date(o.due + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `<span class="todo-due${days < 0 ? ' late' : days <= 2 ? ' soon' : ''}">Ship by ${esc(when)}${days < 0 ? ` (${-days} day${days === -1 ? '' : 's'} late)` : days === 0 ? ' (today)' : days === 1 ? ' (tomorrow)' : ''}</span>`;
}
function renderEtsyTodoPage() {
  if (!state.galleryLoaded) loadGallery().then(render);
  const open = todoOpenOrders();
  const done = etsyTodo().filter(o => o.done).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt))).slice(0, 30);
  // Print list: every part still to print, grouped by color.
  const byColor = new Map();
  open.forEach(o => (o.lines || []).forEach(l => {
    if (!todoLeft(l)) return;
    const k = String(l.color || 'No color picked').trim(), key = k.toLowerCase();
    if (!byColor.has(key)) byColor.set(key, { name: k, rows: [] });
    byColor.get(key).rows.push({ o, l });
  }));
  const colors = [...byColor.values()].sort((a, b) => b.rows.reduce((n, r) => n + todoLeft(r.l), 0) - a.rows.reduce((n, r) => n + todoLeft(r.l), 0));
  // A color button shows only the orders with parts left to print in that color, and only those parts.
  const fc = byColor.has(state.todoColor) ? state.todoColor : '';
  const shown = fc ? open.filter(o => (o.lines || []).some(l => todoLeft(l) && String(l.color || 'No color picked').trim().toLowerCase() === fc)) : open;
  const swatch = name => { const hex = todoColorHex(name); return hex ? `<span class="swatch" style="background:${esc(hex)}" aria-hidden="true"></span>` : ''; };
  const who = o => o.site ? `${esc(o.title || 'Order')}${o.buyer ? ' · ' + esc(o.buyer) : ''}` : `${o.etsyId ? '#' + esc(o.etsyId) : 'Etsy order'}${o.buyer ? ' · ' + esc(o.buyer) : ''}`;
  const colorList = (state.settings.colors || []).map(c => c.name).concat(['Black', 'White']).filter((v, i, a) => a.findIndex(x => x.toLowerCase() === v.toLowerCase()) === i);
  const d = todoDraft();
  const designs = (state.gallery || []).filter(g => (g.parts || []).length || g.title).sort((a, b) => String(a.title).localeCompare(String(b.title)));
  const pick = designs.find(g => g.id === state.todoDesign);
  const combos = (pick && pick.colorMap && pick.colorMap.combos) || [];
  return `
    <div class="owner-page-header">
      <div class="section-header">
        <div class="section-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg></div>
        <div><h2 class="section-title">To make</h2><div class="section-sub">Every part still to print, from your site orders and your Etsy orders, in one list you can tick off and print</div></div>
      </div>
    </div>
    ${renderWaitEditor()}
    <div class="alert error" id="todo-err"></div>
    ${state.todoMsg ? `<div class="alert success" style="display:block;" role="status">${esc(state.todoMsg)}</div>` : ''}
    <div class="card" id="todo-orders">
      <h3 class="card-title">Waiting to finish (${open.length})</h3>
      ${open.length ? '<div class="no-print" style="margin-bottom:10px;"><button type="button" class="btn-sm" id="todo-print-btn" onclick="printTodoList()">Print this list</button></div>' : ''}
      ${colors.length ? `<div class="todo-colorbar" role="group" aria-label="Show parts in one color">
        <button type="button" class="todo-chip${fc ? '' : ' on'}" aria-pressed="${!fc}" onclick="state.todoColor = ''; render();">All colors</button>
        ${colors.map(c => { const key = c.name.toLowerCase(), n = c.rows.reduce((x, r) => x + todoLeft(r.l), 0);
          return `<button type="button" class="todo-chip${fc === key ? ' on' : ''}" aria-pressed="${fc === key}" onclick="state.todoColor = state.todoColor === '${esc(key)}' ? '' : '${esc(key)}'; render();">${swatch(c.name)}${esc(c.name)} · ${n} to print</button>`; }).join('')}
      </div>` : open.length ? '<p class="field-help">Everything is printed. Mark the orders shipped.</p>' : ''}
      ${shown.length ? shown.map(o => { const lines = o.lines || [], tot = lines.reduce((n, l) => n + (Number(l.qty) || 1), 0), got = lines.reduce((n, l) => n + Math.min(Number(l.printed) || 0, Number(l.qty) || 1), 0);
        const vis = fc ? lines.filter(l => String(l.color || 'No color picked').trim().toLowerCase() === fc) : lines;
        return `<section class="todo-order" id="todo-${esc(o.id)}" aria-label="${o.site ? 'Order ' + esc(o.title || '') : o.etsyId ? 'Etsy order ' + esc(o.etsyId) : 'Etsy order'}">
          <div class="todo-o-head"><span class="todo-o-who">${who(o)}</span> ${todoDue(o)} <span class="todo-progress${got >= tot && tot ? ' all' : ''}">${got} of ${tot} printed</span></div>
          ${o.title ? `<div class="todo-o-title">${esc(o.title)}</div>` : ''}
          ${o.note ? `<p class="field-help">${esc(o.note)}</p>` : ''}
          <ul class="todo-parts">${vis.map(l => !o.site && state.todoLineEdit === l.id ? todoLineForm(o, l, colorList) : `<li class="${todoLeft(l) ? '' : 'printed'}">
            ${todoPicture(o, l)}
            <span class="todo-part-text">${swatch(l.color)}${Number(l.qty) || 1} × <strong>${esc(l.what)}</strong>${l.color ? ` · ${esc(l.color)}` : ''}</span>
            ${todoPieces(o, l)}
            ${o.site ? '' : `<span class="todo-fix"><button type="button" class="btn-sm" onclick="state.todoLineEdit = '${esc(l.id)}'; render(); document.getElementById('tl-what-${esc(l.id)}')?.focus();" aria-label="Change ${esc(l.what)}">Change</button>
              <button type="button" class="btn-sm danger" onclick="todoLineRemove('${esc(o.id)}', '${esc(l.id)}')" aria-label="Remove ${esc(l.what)}">Remove</button></span>`}</li>`).join('')}</ul>
          ${fc && vis.length < lines.length ? `<div class="field-help">${lines.length - vis.length} more part${lines.length - vis.length === 1 ? '' : 's'} in other colors.</div>` : ''}
          ${o.site ? `<div class="money-controls"><button type="button" class="btn-sm" onclick="focusOwnerOrder('${esc(o.id)}')">Open order</button>${got >= tot && tot ? '<span class="field-help">Everything is printed: open the order and tap Printing done.</span>' : ''}</div>` : `<div class="money-controls"><button type="button" class="btn-sm" onclick="todoFinish('${esc(o.id)}')">Shipped: done</button>
            <button type="button" class="btn-sm" onclick="todoEdit('${esc(o.id)}')">Edit order</button>
            <button type="button" class="btn-sm danger" onclick="todoDelete('${esc(o.id)}')">Delete order</button></div>`}
        </section>`; }).join('') : `<p class="field-help">${open.length ? 'No parts in that color left to print.' : 'No Etsy orders waiting. Add one below.'}</p>`}
    </div>
    <div class="card" id="todo-add">
      <h3 class="card-title">${d.id ? 'Edit this Etsy order' : 'Add an Etsy order'}</h3>
      <div class="money-controls">
        <button type="button" class="btn-sm" onclick="document.getElementById('todo-file').click()">Add unshipped orders from Etsy's Order Items file</button>
        <input type="file" id="todo-file" accept=".csv,text/csv" hidden onchange="todoImport(this)" />
      </div>
      <div class="field-help">On Etsy: Shop Manager, Settings, Options, Download Data, Order Items, then Download CSV. Orders not shipped yet are added with their items and options (like color); ones already here are skipped.</div>
      <div class="expense-form">
        <div class="field"><label for="todo-id">Etsy order number</label><input type="text" inputmode="numeric" id="todo-id" maxlength="20" value="${esc(d.etsyId)}" oninput="todoDraft().etsyId = this.value" /></div>
        <div class="field"><label for="todo-buyer">Buyer</label><input type="text" id="todo-buyer" maxlength="80" value="${esc(d.buyer)}" oninput="todoDraft().buyer = this.value" /></div>
        <div class="field"><label for="todo-due">Ship by</label><input type="date" id="todo-due" value="${esc(d.due)}" oninput="todoDraft().due = this.value" /></div>
        <div class="field" style="flex:2;"><label for="todo-note">Note</label><input type="text" id="todo-note" maxlength="300" value="${esc(d.note)}" oninput="todoDraft().note = this.value" /></div>
      </div>
      ${d.title ? `<div class="field"><label for="todo-title">Etsy listing title</label><input type="text" id="todo-title" maxlength="200" value="${esc(d.title)}" oninput="todoDraft().title = this.value" /></div>` : ''}
      <h4 class="cm-heading">Parts to print</h4>
      ${d.lines.length ? `<ul class="todo-lines">${d.lines.map((l, n) => `<li><span>${swatch(l.color)}${Number(l.qty) || 1} × <strong>${esc(l.what)}</strong> · ${esc(l.color || 'no color')}</span>
        <button type="button" class="btn-sm danger" onclick="todoDraft().lines.splice(${n}, 1); render();" aria-label="Remove ${esc(l.what)}">✕</button></li>`).join('')}</ul>` : '<p class="field-help">No parts yet.</p>'}
      <fieldset class="todo-from"><legend>From one of your designs</legend>
        <div class="expense-form">
          <div class="field" style="flex:2;"><label for="todo-design">Design</label><select id="todo-design" onchange="state.todoDesign = this.value; render(); document.getElementById('todo-design')?.focus();">
            <option value="">Pick a design</option>${designs.map(g => `<option value="${esc(g.id)}" ${g.id === state.todoDesign ? 'selected' : ''}>${esc(g.title || 'Untitled')}</option>`).join('')}</select></div>
          ${combos.length ? `<div class="field" style="flex:2;"><label for="todo-combo">Color idea</label><select id="todo-combo"><option value="">Each part's usual color</option>${combos.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>` : ''}
          <div class="field"><label for="todo-dqty">How many</label><input type="number" id="todo-dqty" min="1" step="1" value="1" /></div>
          <button type="button" class="btn-sm" onclick="todoAddDesign()" ${pick ? '' : 'disabled'}>Add its parts</button>
        </div>
      </fieldset>
      <fieldset class="todo-from"><legend>Or type a part</legend>
        <div class="expense-form">
          <div class="field" style="flex:2;"><label for="todo-what">Part or item</label><input type="text" id="todo-what" maxlength="80" placeholder="e.g. Base" /></div>
          <div class="field"><label for="todo-color">Color</label><input type="text" id="todo-color" maxlength="60" list="todo-colors" /></div>
          <div class="field"><label for="todo-qty">How many</label><input type="number" id="todo-qty" min="1" step="1" value="1" /></div>
          <button type="button" class="btn-sm" onclick="todoAddLine()">Add part</button>
        </div>
        <datalist id="todo-colors">${colorList.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
      </fieldset>
      <div class="money-controls"><button type="button" class="btn-primary" style="width:auto;" id="todo-save" onclick="todoSave()">${d.id ? 'Save changes' : 'Save order'}</button>
        ${d.id || d.lines.length || d.etsyId || d.buyer ? `<button type="button" class="btn-sm" onclick="state.todoDraft = null; render();">Cancel</button>` : ''}</div>
    </div>
    ${done.length ? `<details class="card todo-done"><summary><strong>Finished (${done.length})</strong></summary>
      <ul class="todo-lines">${done.map(o => `<li><span>${who(o)} · ${esc((o.lines || []).map(l => `${Number(l.qty) || 1} × ${l.what}`).join(', '))}</span>
        <span class="todo-fix"><button type="button" class="btn-sm" onclick="todoReopen('${esc(o.id)}')">Put back</button>
        <button type="button" class="btn-sm danger" onclick="todoDelete('${esc(o.id)}')" aria-label="Delete finished order ${o.etsyId ? esc(o.etsyId) : ''}">Delete</button></span></li>`).join('')}</ul></details>` : ''}`;
}
// Fixing one part in place: what it is, its color and how many.
function todoLineForm(o, l, colorList) {
  const id = esc(l.id);
  return `<li class="todo-line-edit"><div class="expense-form">
    <div class="field" style="flex:2;"><label for="tl-what-${id}">Part or item</label><input type="text" id="tl-what-${id}" maxlength="80" value="${esc(l.what)}" /></div>
    <div class="field"><label for="tl-color-${id}">Color</label><input type="text" id="tl-color-${id}" maxlength="60" list="tl-colors-${id}" value="${esc(l.color || '')}" />
      <datalist id="tl-colors-${id}">${colorList.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist></div>
    <div class="field"><label for="tl-qty-${id}">How many</label><input type="number" id="tl-qty-${id}" min="1" step="1" value="${Number(l.qty) || 1}" /></div>
  </div><div class="money-controls"><button type="button" class="btn-sm" onclick="todoLineSave('${esc(o.id)}', '${id}')">Save</button>
    <button type="button" class="btn-sm" onclick="state.todoLineEdit = ''; render();">Cancel</button></div></li>`;
}
function todoLineSave(oid, lid) {
  const v = k => String((document.getElementById(`tl-${k}-${lid}`) || {}).value || '').trim();
  if (!v('what')) { showAlert('todo-err', 'Type the part or item.', 'error'); return; }
  state.todoLineEdit = '';
  todoChange(oid, o => { (o.lines || []).forEach(l => { if (l.id === lid) { l.what = v('what').slice(0, 80); l.color = v('color').slice(0, 60); l.qty = Math.max(1, Math.min(999, parseInt(v('qty'), 10) || 1)); l.printed = Math.min(Number(l.printed) || 0, l.qty); } }); return o; }, 'Saved.');
}
function todoLineRemove(oid, lid) {
  const o = etsyTodo().find(x => x.id === oid), l = o && (o.lines || []).find(x => x.id === lid);
  if (!l || !confirm(`Remove "${l.what}" from ${o.etsyId ? 'order #' + o.etsyId : 'this order'}?`)) return;
  if ((o.lines || []).length === 1 && confirm('That was its only part. Delete the whole order from this list?')) { saveEtsyTodo(etsyTodo().filter(x => x.id !== oid), 'Deleted.'); return; }
  todoChange(oid, x => ({ ...x, lines: (x.lines || []).filter(y => y.id !== lid) }), 'Removed.');
}
// A tick box per piece printed (a counter past 12). Ticking box k marks k printed; unticking it marks k - 1.
function todoPieces(o, l) {
  const q = Number(l.qty) || 1, p = Math.min(q, Number(l.printed) || 0), oid = esc(o.id), lid = esc(l.id);
  if (q > 12) return `<span class="todo-step"><span class="todo-count">${p} of ${q} printed</span><button type="button" class="btn-sm" onclick="todoPrinted('${oid}', '${lid}', -1)" aria-label="One fewer printed: ${esc(l.what)}" ${p ? '' : 'disabled'}>−</button><button type="button" class="btn-sm" onclick="todoPrinted('${oid}', '${lid}', 1)" aria-label="One more printed: ${esc(l.what)}" ${p < q ? '' : 'disabled'}>+</button></span>`;
  return `<span class="todo-pieces" role="group" aria-label="Printed: ${esc(l.what)}">${Array.from({ length: q }, (x, k) => `<label class="todo-piece${k < p ? ' on' : ''}"><input type="checkbox" id="todo-pc-${lid}-${k + 1}" ${k < p ? 'checked' : ''} onchange="todoSetPrinted('${oid}', '${lid}', ${k + 1})" />
    <span>${q > 1 ? `Printed ${k + 1}` : 'Printed'}</span><span class="sr-only"> of ${q}: ${esc(l.what)}${l.color ? ', ' + esc(l.color) : ''}</span></label>`).join('')}</span>`;
}
function todoSetPrinted(id, lineId, k) {
  const f = todoFind(id, lineId), l = f && f.l;
  if (!l) return;
  const now = Number(l.printed) || 0;
  if (f.o.site) { siteTick(lineId, now >= k ? k - 1 : k).then(() => document.getElementById(`todo-pc-${lineId}-${k}`)?.focus()); return; }
  todoChange(id, x => { (x.lines || []).forEach(y => { if (y.id === lineId) y.printed = now >= k ? k - 1 : k; }); return x; }, '')
    .then(() => document.getElementById(`todo-pc-${lineId}-${k}`)?.focus());
}
// The design and part a line is for: saved when it was added from a design, else read from "Part (Design title)".
function todoLink(l) {
  const gallery = state.gallery || [];
  let g = l.galleryId && gallery.find(x => x.id === l.galleryId), part = null;
  if (g) part = l.partId ? (g.parts || []).find(p => p.id === l.partId) : null;
  else {
    const m = String(l.what || '').match(/^(.*) \((.*)\)$/);
    const low = s => String(s || '').trim().toLowerCase();
    g = m ? gallery.find(x => low(x.title) === low(m[2])) : gallery.find(x => low(x.title) === low(l.what));
    if (g && m) part = (g.parts || []).find(p => low(p.name) === low(m[1])) || null;
  }
  return g ? { g, part } : null;
}
function todoColorKey(name) {
  const n = String(name || '').trim().toLowerCase();
  const c = (state.settings.colors || []).find(x => String(x.name).trim().toLowerCase() === n);
  return c ? c.id : n === 'black' || n === 'white' ? n : '';
}
// The part's picture in its color: the design's color-ideas photo with this order's colors on every part and the
// other parts faded; else the part's own photo, else the design's first photo.
function todoPicture(o, l) {
  const link = todoLink(l);
  if (!link) return '';
  const { g, part } = link, m = g.colorMap, parts = g.parts || [];
  if (m && cmUsable(m) && parts.length) {
    const colors = {};
    parts.forEach(p => { colors[p.id] = p.defaultColor || g.colorId || 'white'; });
    (o.lines || []).forEach(x => { const lx = todoLink(x); if (lx && lx.g.id === g.id && lx.part && todoColorKey(x.color)) colors[lx.part.id] = todoColorKey(x.color); });
    if (part && todoColorKey(l.color)) colors[part.id] = todoColorKey(l.color);
    const label = part ? `${part.name} in ${l.color || 'its color'}` : `${g.title} in these colors`;
    return `<span class="todo-pic">${cmCanvas(m, parts, colors, label, 'cm-small', part ? parts.findIndex(p => p.id === part.id) : -1)}</span>`;
  }
  const photo = (part && part.photo) || (g.photos || [])[0];
  return photo ? `<span class="todo-pic">${thumbImg(photo, part ? part.name : g.title, 'thumb')}</span>` : '';
}
function todoNewLine(what, color, qty, link) {
  return { id: settingsId(), what: String(what || '').trim().slice(0, 80), color: String(color || '').trim().slice(0, 60), qty: Math.max(1, Math.min(999, parseInt(qty, 10) || 1)), printed: 0,
    ...(link && link.galleryId ? { galleryId: link.galleryId, ...(link.partId ? { partId: link.partId } : {}) } : {}) };
}
function todoAddLine() {
  const v = id => String((document.getElementById(id) || {}).value || '').trim();
  if (!v('todo-what')) { showAlert('todo-err', 'Type the part or item to print.', 'error'); return; }
  todoDraft().lines.push(todoNewLine(v('todo-what'), v('todo-color'), v('todo-qty')));
  render();
  document.getElementById('todo-what')?.focus();
}
function todoAddDesign() {
  const g = (state.gallery || []).find(x => x.id === state.todoDesign);
  if (!g) return;
  const combo = ((g.colorMap && g.colorMap.combos) || []).find(c => c.id === (document.getElementById('todo-combo') || {}).value);
  const qty = (document.getElementById('todo-dqty') || {}).value;
  const parts = (g.parts || []).filter(p => !p.optional);
  if (parts.length) parts.forEach(p => todoDraft().lines.push(todoNewLine(`${p.name}${g.title ? ` (${g.title})` : ''}`, todoColorName((combo && combo.colors[p.id]) || p.defaultColor || g.colorId || 'white'), qty, { galleryId: g.id, partId: p.id })));
  else todoDraft().lines.push(todoNewLine(g.title || 'Design', todoColorName(g.colorId || 'white'), qty, { galleryId: g.id }));
  render();
}
function todoSave() {
  const d = todoDraft();
  if (!d.lines.length) { showAlert('todo-err', 'Add at least one part to print.', 'error'); return; }
  const o = { id: d.id || settingsId(), etsyId: String(d.etsyId || '').replace(/\D/g, '').slice(0, 20), buyer: String(d.buyer || '').trim().slice(0, 80),
    due: /^\d{4}-\d{2}-\d{2}$/.test(d.due) ? d.due : '', note: String(d.note || '').trim().slice(0, 300), lines: d.lines.slice(0, 60),
    ...(String(d.title || '').trim() ? { title: String(d.title).trim().slice(0, 200) } : {}),
    createdAt: d.createdAt || new Date().toISOString(), done: !!d.done, doneAt: d.doneAt || '' };
  const list = etsyTodo();
  state.todoDraft = null;
  state.todoOpen = o.id;
  saveEtsyTodo(list.some(x => x.id === o.id) ? list.map(x => (x.id === o.id ? o : x)) : list.concat(o), 'Saved.');
}
function todoEdit(id) {
  const o = etsyTodo().find(x => x.id === id);
  if (!o) return;
  state.todoDraft = JSON.parse(JSON.stringify(o));
  render();
  document.getElementById('todo-add')?.scrollIntoView({ block: 'start' });
  document.getElementById('todo-id')?.focus();
}
function todoChange(id, fn, msg) { state.todoOpen = id; return saveEtsyTodo(etsyTodo().map(o => (o.id === id ? fn(JSON.parse(JSON.stringify(o))) : o)), msg); }
function todoPrinted(id, lineId, step) {
  const f = todoFind(id, lineId);
  if (f && f.o.site) { siteTick(lineId, Math.max(0, Math.min(Number(f.l.qty) || 1, (Number(f.l.printed) || 0) + step))); return; }
  todoChange(id, o => { (o.lines || []).forEach(l => { if (l.id === lineId) l.printed = Math.max(0, Math.min(Number(l.qty) || 1, (Number(l.printed) || 0) + step)); }); return o; }, '');
}
function todoFinish(id) {
  const o = etsyTodo().find(x => x.id === id);
  if (!o) return;
  const left = (o.lines || []).reduce((n, l) => n + todoLeft(l), 0);
  if (!confirm(`Mark ${o.etsyId ? 'order #' + o.etsyId : 'this order'} as shipped and done?${left ? ` ${left} part${left === 1 ? ' is' : 's are'} not marked printed yet.` : ''}`)) return;
  todoChange(id, x => ({ ...x, done: true, doneAt: new Date().toISOString() }), 'Moved to Finished.');
}
function todoReopen(id) { todoChange(id, x => ({ ...x, done: false, doneAt: '' }), 'Put back in Waiting to finish.'); }
function todoDelete(id) {
  const o = etsyTodo().find(x => x.id === id);
  if (!o || !confirm(`Delete ${o.etsyId ? 'order #' + o.etsyId : 'this Etsy order'} from this list? This can't be undone.`)) return;
  saveEtsyTodo(etsyTodo().filter(x => x.id !== id), 'Deleted.');
}
// Etsy's Order Items file: rows not shipped yet become orders here, one line per item (its options, like color, as the color).
async function todoImport(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const { rows } = await etsyReadFile(file);
  const tb = rows ? etsyTable(rows) : null;
  if (!tb || tb.col('order id') < 0 || tb.col('item name') < 0) { showAlert('todo-err', "That isn't Etsy's Order Items file. On Etsy: Shop Manager, Settings, Options, Download Data, then Order Items.", 'error'); return; }
  const get = (r, ...names) => { const k = tb.col(...names); return k >= 0 ? String(r[k] || '').trim() : ''; };
  const have = new Set(etsyTodo().map(o => String(o.etsyId)).filter(Boolean));
  const add = new Map();
  tb.body.forEach(r => {
    const id = get(r, 'order id').replace(/\D/g, ''), shipped = get(r, 'date shipped');
    if (!id || have.has(id) || (shipped && !/^-+$/.test(shipped))) return;
    if (!add.has(id)) add.set(id, { id: settingsId(), etsyId: id, buyer: get(r, 'ship name', 'buyer').slice(0, 80), due: '', note: '', createdAt: new Date().toISOString(), done: false, doneAt: '', lines: [] });
    const opts = get(r, 'variations').replace(/\s*,\s*/g, ', ');
    add.get(id).lines.push(todoNewLine(get(r, 'item name'), opts, get(r, 'quantity')));
    const name = get(r, 'item name'), o = add.get(id);
    if (name && !String(o.title || '').split(' + ').includes(name)) o.title = (o.title ? o.title + ' + ' : '') + name;
  });
  add.forEach(o => { if (o.title) o.title = o.title.slice(0, 200); });
  if (!add.size) { state.todoMsg = 'No new unshipped orders in that file.'; render(); return; }
  saveEtsyTodo(etsyTodo().concat([...add.values()]), `Added ${add.size} unshipped order${add.size === 1 ? '' : 's'}. Tap one to split its items into parts and colors with Edit.`);
}

// ── REVIEWS FROM ETSY ─────────────────────────────────────────────────────
// Settings > About, links & reviews: Etsy's reviews.json ([{ reviewer, date_reviewed 'MM/DD/YYYY', star_rating, message, order_id }]) shown as a
// list to tick, each linkable to a design (guessed from the Etsy sale's item names when they're uploaded). Ticked ones go into the
// settings draft as site reviews ({ name, text, rating, source: 'etsy', date, designId }); Save publishes them. Ones already on the site are left out.
const ETSY_REVIEW_MAX = 40;
function etsyReviewKey(text) { return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120); }
function etsyReviewName(n) { const v = String(n || '').trim(); return /^sign in with|^etsy (user|buyer)$/i.test(v) ? '' : v.slice(0, 60); }
function etsyReviewDesign(orderId, designs) {
  const o = etsyOrders().find(x => String(x.etsyId) === String(orderId));
  const items = String((o && o.items) || '').toLowerCase();
  if (!items) return '';
  const hit = designs.find(g => g.title && items.includes(String(g.title).toLowerCase().slice(0, 24)));
  return hit ? hit.id : '';
}
function etsyReviewsChosen(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    let list;
    try { list = JSON.parse(String(r.result || '').replace(/^﻿/, '')); } catch (e) { list = null; }
    if (!Array.isArray(list) || !list.some(x => x && (x.message || x.review))) { showAlert('review-import-err', "That isn't Etsy's reviews.json file.", 'error'); return; }
    const have = new Set((state.settingsDraft.reviews || []).map(x => etsyReviewKey(x.text)));
    const designs = (state.gallery || []).filter(g => g.published);
    state.reviewImport = list.filter(x => x && String(x.message || x.review || '').trim()).map((x, n) => {
      const m = String(x.date_reviewed || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      const text = String(x.message || x.review).replace(/\s+/g, ' ').trim().slice(0, 600);
      const dup = have.has(etsyReviewKey(text));
      return { n, name: etsyReviewName(x.reviewer), text, rating: Number(x.star_rating) >= 1 && Number(x.star_rating) <= 5 ? Number(x.star_rating) : null,
        date: m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : '', dup, pick: !dup, designId: etsyReviewDesign(x.order_id, designs) };
    });
    render();
    document.getElementById('review-import')?.focus();
  };
  r.readAsText(file);
}
function renderEtsyReviewImport(designs) {
  const imp = state.reviewImport, room = ETSY_REVIEW_MAX - (state.settingsDraft.reviews || []).length;
  const opener = `<div class="money-controls"><button type="button" class="btn-sm" onclick="document.getElementById('review-file').click()">Import reviews from Etsy (reviews.json)</button>
    <input type="file" id="review-file" accept=".json,application/json" hidden onchange="etsyReviewsChosen(this)" /></div>
    <div class="alert error" id="review-import-err"></div>
    ${imp ? '' : '<div class="field-help">On Etsy: Shop Manager, Settings, Options, Download Data, then Reviews. You pick which ones to show.</div>'}`;
  if (!imp) return opener;
  const picked = imp.filter(x => x.pick).length;
  return `${opener}<div class="etsy-preview review-import" id="review-import" tabindex="-1">
    <strong>${imp.length} Etsy review${imp.length === 1 ? '' : 's'}</strong>${imp.some(x => x.dup) ? ` · ${imp.filter(x => x.dup).length} already on your site` : ''}
    <div class="field-help">Tick the ones to show. Your site shows up to ${ETSY_REVIEW_MAX} reviews; room for ${Math.max(0, room)} more.</div>
    <ul class="review-import-list">${imp.map(x => `<li>
      <label class="special-order-check"><input type="checkbox" ${x.pick ? 'checked' : ''} ${x.dup ? 'disabled' : ''} onchange="state.reviewImport[${x.n}].pick = this.checked; render(); document.getElementById('review-import')?.focus();" />
        <span>${x.rating ? `<span class="review-stars-show" aria-hidden="true">${'★'.repeat(Math.floor(x.rating))}</span> ` : ''}<strong>${esc(x.name || 'A customer')}</strong>${x.date ? ` · ${esc(x.date)}` : ''}${x.dup ? ' · already on your site' : ''}<br />“${esc(x.text)}”</span></label>
      ${x.dup ? '' : `<div class="field"><label for="rvi-d-${x.n}">Design (optional)</label><select id="rvi-d-${x.n}" onchange="state.reviewImport[${x.n}].designId = this.value">
        <option value="">Not linked to a design</option>${designs.map(g => `<option value="${esc(g.id)}" ${x.designId === g.id ? 'selected' : ''}>${esc(g.title || 'Untitled')}</option>`).join('')}</select></div>`}
    </li>`).join('')}</ul>
    <div class="money-controls"><button type="button" class="btn-sm" id="review-import-add" onclick="addEtsyReviews()" ${picked ? '' : 'disabled'}>Add ${picked} review${picked === 1 ? '' : 's'}</button>
      <button type="button" class="btn-sm" onclick="state.reviewImport = null; render();">Cancel</button></div>
  </div>`;
}
function addEtsyReviews() {
  const imp = state.reviewImport || [], list = state.settingsDraft.reviews || (state.settingsDraft.reviews = []);
  const room = ETSY_REVIEW_MAX - list.length, picked = imp.filter(x => x.pick && !x.dup);
  if (picked.length > room) { showAlert('review-import-err', `Your site shows up to ${ETSY_REVIEW_MAX} reviews. Untick ${picked.length - room}, or remove some older ones first.`, 'error'); return; }
  picked.sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach(x => list.push({ id: settingsId(), name: x.name, text: x.text, designId: x.designId, photos: [], rating: x.rating, source: 'etsy', date: x.date }));
  state.reviewImport = null;
  render();
  showAlert('review-import-err', `Added ${picked.length} review${picked.length === 1 ? '' : 's'}. Tap Save to put them on your site.`, 'success');
}

// ── SECTION BUTTONS (owner) ──
// Every owner page with 2+ sections gets a button per section on the side that stays in view while
// scrolling (on a phone: a "Sections" button that opens the list). Built from the page itself after each
// redraw: each top-level card's heading, plus Help's area headings, so new cards get a button by themselves.
function jumpHeadings() {
  const main = document.querySelector(state.view === 'owner' ? '#main.owner-main' : '#main');
  if (!main) return [];
  const found = new Set();
  main.querySelectorAll('.card').forEach(c => {
    if (c.parentElement.closest('.card') || c.closest('.modal-backdrop, .mail-modal')) return;
    const h = c.querySelector('.card-title, .email-card-title, h2, h3, summary');
    if (h && h.closest('.card') === c) found.add(h);
  });
  main.querySelectorAll('.wiki-area, .email-group-title, .jump-title, .card > fieldset.owner-edit-item > legend').forEach(h => found.add(h));
  return [...found].filter(h => h.offsetParent || h.tagName === 'SUMMARY')
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map(h => {
      const copy = h.cloneNode(true);
      copy.querySelectorAll('.email-to, .swatch-note, .nav-badge, .badge, button, input, select').forEach(x => x.remove());
      const name = copy.textContent.replace(/\s+/g, ' ').split(' · ')[0].trim();
      return { h, name: name.length > 34 ? name.slice(0, 32) + '…' : name };
    }).filter(x => x.name);
}
let jumpList = [];
// The page's main Save button, repeated in the side bar so there is no scrolling back to it.
const PAGE_SAVE_IDS = ['settings-save', 'emails-save', 'gallery-save', 'owner-edit-save', 'todo-save', 'etsy-save', 'wiki-note-save'];
function pageSaveButton() {
  if (!(state.view === 'owner' && state.ownerUnlocked)) return null;
  for (const id of PAGE_SAVE_IDS) { const el = document.getElementById(id); if (el && !el.disabled && el.offsetParent) return el; }
  return null;
}
function clickPageSave() { const b = pageSaveButton(); if (b) b.click(); }
function buildJumpNav() {
  let nav = document.getElementById('jump-nav');
  jumpList = (state.view === 'owner' ? state.ownerUnlocked : !state.loading) ? jumpHeadings() : [];
  const saveBtn = pageSaveButton();
  const on = jumpList.length >= 2 || !!saveBtn;
  document.documentElement.classList.toggle('jump-on', on);
  if (!on) { if (nav) nav.remove(); return; }
  if (!nav) {
    nav = document.createElement('nav');
    nav.id = 'jump-nav';
    nav.className = 'jump-nav';
    nav.setAttribute('aria-label', 'Sections on this page');
    document.body.appendChild(nav);
  }
  const open = nav.classList.contains('open') && jumpList.length >= 2;
  const html = `${saveBtn ? `<button type="button" class="jump-save" id="jump-save" onclick="clickPageSave()">${esc(saveBtn.textContent.trim().replace(/\s+/g, ' ').slice(0, 30) || 'Save')}</button>` : ''}${jumpList.length >= 2 ? `<button type="button" class="jump-toggle" aria-expanded="${open}" onclick="toggleJumpNav()">Sections</button>
    <ol class="jump-list">${jumpList.map((x, i) => `<li><button type="button" class="jump-btn" data-jump="${i}" onclick="jumpTo(${i})">${esc(x.name)}</button></li>`).join('')}</ol>` : ''}`;
  if (nav.dataset.html !== html) { nav.innerHTML = html; nav.dataset.html = html; }
  markJumpActive();
}
function toggleJumpNav(force) {
  const nav = document.getElementById('jump-nav');
  if (!nav) return;
  const open = typeof force === 'boolean' ? force : !nav.classList.contains('open');
  nav.classList.toggle('open', open);
  nav.querySelector('.jump-toggle')?.setAttribute('aria-expanded', open);
}
function jumpTo(i) {
  const x = jumpList[i];
  if (!x || !x.h.isConnected) return;
  const details = x.h.tagName === 'SUMMARY' ? x.h.parentElement : x.h.closest('details.fold-card');
  if (details && !details.open) details.open = true;
  // A card's own heading scrolls to the card; a section inside a card (a sub-heading or a box's title) scrolls to that section.
  const card = x.h.closest('.card');
  const own = card && x.h.closest('.card') === card && card.querySelector(':scope > .card-title, :scope > summary, :scope > h2, :scope > h3, :scope > .email-card-title') === x.h;
  const target = x.h.tagName === 'LEGEND' ? x.h.parentElement : own ? card : x.h;
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  if (!x.h.hasAttribute('tabindex') && !/^(SUMMARY|BUTTON|A)$/.test(x.h.tagName)) x.h.setAttribute('tabindex', '-1');
  x.h.focus({ preventScroll: true });
  toggleJumpNav(false);
  setTimeout(markJumpActive, 400);
}
// The section you're reading is highlighted (the last one whose heading has passed under the top bar).
function markJumpActive() {
  const nav = document.getElementById('jump-nav');
  if (!nav || !jumpList.length) return;
  let cur = 0;
  jumpList.forEach((x, i) => { if (x.h.isConnected && x.h.getBoundingClientRect().top < 140) cur = i; });
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = jumpList.length - 1;
  nav.querySelectorAll('.jump-btn').forEach(b => {
    const on = +b.dataset.jump === cur;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
}
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  let jumpTimer = 0;
  const later = () => { clearTimeout(jumpTimer); jumpTimer = setTimeout(buildJumpNav, 120); };
  document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('app-root');
    if (root) new MutationObserver(later).observe(root, { childList: true, subtree: true });
    addEventListener('scroll', () => requestAnimationFrame(markJumpActive), { passive: true });
    addEventListener('resize', later);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') toggleJumpNav(false); });
  });
}

// ── PRE-ORDERS ──
// A design marked "Pre-order" (a new product that isn't ready yet) can be requested like any design. Its items
// keep `preorder`; the quote, confirmed and deposit emails and the customer's order say pre-orders are made
// first come, first served (site text preorderNote, shared preorderQueueNote), and deposits set the order.
// A one-time pop-up when someone adds their first item from the store: more than one item can share shipping.
const SHIP_NOTE_OFF_KEY = 'soloprint_shipnote_off';
function shipNoteWanted() {
  if (!featureOn('shipCombine') || state.shipNoteSeen || state.view === 'owner') return false;
  try { if (localStorage.getItem(SHIP_NOTE_OFF_KEY) === '1') return false; } catch (e) { /* ask anyway */ }
  return true;
}
function showShipCombine() {
  state.shipNoteSeen = true;
  const prev = document.activeElement;
  const box = document.createElement('div');
  box.className = 'ship-modal';
  box.innerHTML = `<div class="ship-modal-card" role="dialog" aria-modal="true" aria-labelledby="ship-modal-title">
    <h2 id="ship-modal-title">${esc(t('shipCombineTitle'))}</h2>
    <p>${esc(t('shipCombineText'))}</p>
    <label class="special-order-check"><input type="checkbox" id="ship-modal-off" /> Don't show this again</label>
    <div class="ship-modal-actions">
      <button type="button" class="btn-sm" id="ship-modal-more">Add another item</button>
      <button type="button" class="btn-primary" id="ship-modal-ok">Continue my request</button>
    </div></div>`;
  const close = goGallery => {
    try { if (document.getElementById('ship-modal-off').checked) localStorage.setItem(SHIP_NOTE_OFF_KEY, '1'); } catch (e) { /* not kept */ }
    box.remove();
    document.removeEventListener('keydown', onKey);
    if (goGallery) setTab('gallery'); else if (prev && prev.focus && prev.isConnected) prev.focus();
  };
  const onKey = e => {
    if (e.key === 'Escape') close(false);
    if (e.key === 'Tab') { const els = [...box.querySelectorAll('input,button')]; const i = els.indexOf(document.activeElement); e.preventDefault(); els[(i + (e.shiftKey ? -1 : 1) + els.length) % els.length].focus(); }
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(box);
  box.querySelector('#ship-modal-ok').onclick = () => close(false);
  box.querySelector('#ship-modal-more').onclick = () => close(true);
  box.querySelector('#ship-modal-ok').focus();
}
function requestLabel(g) { return g && g.preorder ? t('preorderThis') : t('requestThis'); }
// `g`: a design (its page); `b`: the customer's own order (adds their place in line and the expected time).
function renderPreorderNote(g, b, units) {
  if (g && !g.preorder) return '';
  const msg = state.settings.links && state.settings.links.messenger;
  const u = b ? preorderUnits(b) : units || (g ? (versionOf(g, designOpts(g.id).version) || { count: 1 }).count : 1);
  const line = [b ? preorderLineText(b, state.settings) : '', b && b.preorderEta ? preorderEtaText(b) : preorderEstimateText(u, state.settings)].filter(Boolean);
  return `<div class="preorder-note"><span class="preorder-badge">${esc(t('preorderBadge'))}</span>${g && g.preorderReady ? ` <strong>Expected: ${esc(g.preorderReady)}</strong>` : ''}
    <div>${esc(t('preorderNote'))}</div><div class="field-help preorder-ship-tip">${esc(t('preorderShipTip'))}</div>${line.map((l, n) => `<div${n ? '' : ' class="preorder-line"'}><strong>${esc(l)}</strong></div>`).join('')}
    <details class="preorder-terms-fold"><summary>Read the pre-order terms</summary><ul class="preorder-terms">${['Pay', 'Secure', 'Ship', 'Cancel', 'Policy', 'Assembly'].map(k => `<li>${esc(t('preorder' + k))}</li>`).join('')}</ul></details>
    ${msg ? `<a class="btn-sm btn-contact-sm" href="${esc(msg)}" target="_blank" rel="noopener noreferrer">Contact me (no Venmo? start here)</a>` : ''}</div>`;
}
// Deposit times of open pre-orders per design (what customers' place in line is counted from).
function preorderLineFromOrders(batches) {
  const out = {};
  batches.filter(b => (b.phase || 'estimate') !== 'delivered' && orderIsPreorder(b) && queueTime(b)).forEach(b => {
    (out[preorderDesignId(b)] = out[preorderDesignId(b)] || []).push(queueTime(b));
  });
  Object.keys(out).forEach(k => out[k].sort());
  return cleanPreorderLine(out);
}
// The owner types when a pre-order should print and ship (customers see it on their order and in emails).
function renderPreorderEta(b, where) {
  const id = esc(b.id), first = queueTime(b) && preorderQueue(((b.items || []).find(it => it.preorder === true) || {}).galleryId || '')[0] === b;
  return `<div class="preorder-eta"><label for="eta-${where}-${id}">${first ? 'First in line: expected print and ship time' : 'Expected print and ship time'}</label>
    <span class="preorder-eta-row"><input type="text" id="eta-${where}-${id}" maxlength="80" value="${esc(b.preorderEta || '')}" placeholder="e.g. Jan 12-15" onkeydown="if(event.key==='Enter'){savePreorderEta('${id}','${where}')}" />
    <button type="button" class="btn-sm" onclick="savePreorderEta('${id}', '${where}')">Save</button></span></div>`;
}
async function savePreorderEta(id, where) {
  const b = state.batches.find(x => x.id === id), input = document.getElementById(`eta-${where}-${id}`);
  if (!b || !input) return;
  const before = b.preorderEta || '';
  b.preorderEta = input.value.trim().slice(0, 80);
  if (!(await upsertBatch(b))) { b.preorderEta = before; return; }
  render();
}
// The design form: a labeled button for each option (pre-order, accessories, versions, color editions), each opening just its own part.
function renderDesignOptions(f) {
  const open = state.galleryOpt || '';
  const btn = (id, label, count) => `<button type="button" class="btn-sm opt-btn ${open === id ? 'on' : ''}" id="gallery-opt-${id}" aria-expanded="${open === id}" onclick="toggleDesignOpt('${id}')">${label}${count ? ` (${count})` : ''}</button>`;
  return `<div class="preorder-actions" role="group" aria-label="Design options">
      ${f.preorder
        ? `<span class="preorder-badge">${esc(t('preorderBadge'))}</span>${btn('preorder', 'Pre-order settings')}<button type="button" class="btn-sm" id="gallery-preorder-off" onclick="setFormPreorder(false)">Not a pre-order</button>`
        : '<button type="button" class="btn-sm" id="gallery-preorder-on" onclick="setFormPreorder(true)">Make this a pre-order</button>'}
      ${btn('accessories', 'Add accessories', (f.accessories || []).length)}
      ${btn('versions', 'Versions (single / double)', (f.versions || []).length)}
      ${btn('editions', 'Color editions', (f.editions || []).length)}
    </div>
    ${open ? `<div class="design-options">${open === 'preorder' && f.preorder ? renderPreorderFormFields(f) : open === 'accessories' ? renderAccessoriesForm(f) : open === 'versions' ? renderVersionsForm(f) : open === 'editions' ? renderEditionsForm(f) : ''}</div>` : ''}`;
}
// Under the design list: the pre-order lists and the one-tap set-ups are folded away until needed.
function renderDesignFolds() {
  const lists = renderPreorderLists() + renderPreorderLeads(), setups = renderSetups();
  const fold = (title, inner) => inner ? `<details class="card fold-card" id="fold-${title.toLowerCase().replace(/[^a-z]+/g, '-')}" ${state.galleryFolds && state.galleryFolds[title] ? 'open' : ''} ontoggle="(state.galleryFolds = state.galleryFolds || {})['${title}'] = this.open"><summary class="fold-summary"><h3 class="card-title">${esc(title)}</h3></summary>${inner}</details>` : '';
  const sheet = lists ? '<div class="field"><button type="button" class="btn-sm" id="preorder-sheet" onclick="downloadPreorderInterest()">Download pre-order interest (spreadsheet)</button><div class="field-help">Everyone who left their name and email, and every pre-order request, in one spreadsheet.</div></div>' : '';
  return fold('Sales and discounts', renderSalesOwner()) + fold('Ideas coming soon', renderSoonOwner()) + fold('Pre-orders', renderPreorderDashboard() + sheet + lists) + fold('Set-ups', setups);
}
function toggleDesignOpt(id) { state.galleryOpt = state.galleryOpt === id ? '' : id; render(); document.getElementById(`gallery-opt-${id}`)?.focus(); }
function setFormPreorder(on) {
  if (!state.galleryForm) return;
  state.galleryForm.preorder = !!on;
  state.galleryOpt = on ? 'preorder' : (state.galleryOpt === 'preorder' ? '' : state.galleryOpt);   // turning it on opens its settings
  render();
}
// Edit a design with one of its option sections already open (the shortcut buttons on the design cards).
function editGalleryItemOpt(id, opt) { editGalleryItem(id); state.galleryOpt = opt; render(); document.getElementById(`gallery-opt-${opt}`)?.scrollIntoView({ block: 'center' }); }
function renderPreorderFormFields(f) {
  return `<fieldset class="owner-edit-item preorder-fields">
    <legend>Pre-order settings</legend>
    <div class="field-help">Customers see "${esc(t('preorderBadge'))}", a "${esc(t('preorderThis'))}" button and your first come, first served note (Settings > Wording & FAQ > site text "preorderNote"). Orders go through the usual steps: you send the quote, they pay a deposit, and the deposits set the order you make them in. Tap "Not a pre-order" when it's launched. The launch date and days to print are in Settings > Prices & rules.</div>
    <div class="field" style="max-width:320px;margin-top:8px;"><label for="gallery-preorder-ready">When it should be ready (optional)</label>
      <input type="text" id="gallery-preorder-ready" maxlength="80" value="${esc(f.preorderReady || '')}" placeholder="e.g. early January" oninput="updateGalleryForm('preorderReady', this.value)" /></div>
  </fieldset>`;
}
// Money page: the first card (year, totals, months) stays open; every other section is a fold, one tap away.
function foldOwnerCards(html, store, openAllKey) {
  const doc = new DOMParser().parseFromString(`<div id="fold-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('fold-root');
  state[store] = state[store] || {};
  [...root.children].forEach(card => {
    const h = card.classList.contains('card') && [...card.children].find(c => c.classList.contains('card-title'));
    if (!h) return;
    const title = h.textContent.trim(), key = title.toLowerCase().replace(/\d{4}/g, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '') || 'section';
    h.remove();
    const d = doc.createElement('details');
    d.className = card.className + ' fold-card';
    if (card.id) d.id = card.id;
    if (state[openAllKey] || state[store][key]) d.setAttribute('open', '');
    d.setAttribute('ontoggle', `state.${store}['${key}'] = this.open`);
    d.innerHTML = `<summary class="fold-summary"><h3 class="card-title">${esc(title)}</h3></summary>${card.innerHTML}`;
    card.replaceWith(d);
  });
  return root.innerHTML;
}
function renderMoneyFolds(html) {
  const out = foldOwnerCards(html, 'moneyFold', 'moneyOpenAll');
  return `<div class="fold-bar"><button type="button" class="btn-sm" id="money-fold-all" onclick="state.moneyOpenAll = !state.moneyOpenAll; state.moneyFold = {}; render();">${state.moneyOpenAll ? 'Close all sections' : 'Open all sections'}</button></div>${out}`;
}
// Where an order stands among the pre-orders for the same design: deposits first, by when they came in.
function preorderQueue(galleryId) {
  const orders = state.batches.filter(b => (b.phase || 'estimate') !== 'delivered' && (b.items || []).some(it => it.preorder === true && (!galleryId || it.galleryId === galleryId)));
  const at = b => queueTime(b) || '';
  return orders.sort((x, y) => (at(x) && at(y) ? at(x).localeCompare(at(y)) : at(x) ? -1 : at(y) ? 1 : String(x.createdAt).localeCompare(String(y.createdAt))));
}
function preorderPlace(b) {
  const gid = ((b.items || []).find(it => it.preorder === true) || {}).galleryId || '';
  const list = preorderQueue(gid), n = list.indexOf(b) + 1;
  if (!queueTime(b)) return `No deposit yet: their place is set when it comes in (${list.filter(x => queueTime(x)).length} paid ahead).`;
  return n ? `Number ${n} of ${list.length} for this design (by deposit time).` : '';
}
// Designs page: each pre-order design with its orders in the order to make them.
function renderPreorderLists() {
  const designs = state.gallery.filter(g => g.preorder);
  const others = preorderQueue('').filter(b => !(b.items || []).some(it => it.preorder === true && designs.some(g => g.id === it.galleryId)));
  if (!designs.length && !others.length) return '';
  const rows = list => list.length ? `<ol class="preorder-list">${list.map(b => `<li><button type="button" class="btn-link" onclick="focusOwnerOrder('${esc(b.id)}')">${esc(b.clientName || b.clientEmail || 'No name')}</button>
      · ${esc(String((b.items || []).filter(it => it.preorder === true).reduce((s, it) => s + (Number(it.qty) || 1), 0)))} item(s)
      · ${queueTime(b) ? `deposit in ${esc(fmtShort(queueTime(b)))}` : beforeQuote(b.phase) ? 'needs a quote' : b.phase === 'quote_sent' ? 'quote sent' : 'waiting for the deposit'}${renderPreorderEta(b, 'card')}</li>`).join('')}</ol>` : '<div class="field-help">No pre-orders yet.</div>';
  return `<div class="card preorders-card" id="preorders">
    <h3 class="card-title">Pre-orders</h3>
    <div class="field-help">First come, first served: paid deposits first, by when they came in, then the ones still waiting. Tap a name to open the order. Type an expected print and ship time on any order (most useful for whoever is first in line); the customer sees it on their order and in their emails, along with their place in line.</div>
    ${designs.map(g => `<h4 class="preorder-design">${esc(g.title || 'Untitled')}${g.preorderReady ? ` <span class="gallery-meta">expected ${esc(g.preorderReady)}</span>` : ''}</h4>${rows(preorderQueue(g.id))}`).join('')}
    ${others.length ? `<h4 class="preorder-design">Launched designs, pre-orders still open</h4>${rows(others)}` : ''}
  </div>`;
}

// ── REVIEW PHOTOS (owner) ──
// Settings > About, links & reviews: add or remove photos on any review (up to 4), e.g. pictures a customer sent you.
function renderReviewPhotoEditor(r, n) {
  const photos = r.photos || [];
  return `<div class="field review-photo-edit">
    <label>Photos (optional, up to 4)</label>
    ${photos.length ? `<div class="review-photos">${photos.map((u, k) => `<span class="review-photo-item"><img src="${esc(u)}" alt="Review photo ${k + 1}" loading="lazy" />
      <button type="button" class="btn-sm danger" onclick="removeReviewPhoto(${n}, ${k})" aria-label="Remove photo ${k + 1} from this review">Remove</button></span>`).join('')}</div>` : ''}
    ${photos.length < 4 ? `<label class="btn-sm" style="display:inline-block;">Add photos<input type="file" accept="image/*" multiple style="display:none;" onchange="uploadReviewPhotos(${n}, this.files); this.value='';" /></label>` : ''}
    <span class="field-help" id="rv-photo-status-${n}" role="status"></span>
  </div>`;
}
function removeReviewPhoto(n, k) {
  const r = state.settingsDraft && state.settingsDraft.reviews[n];
  if (!r || !r.photos) return;
  r.photos.splice(k, 1);
  render();
}
async function uploadReviewPhotos(n, files) {
  const r = state.settingsDraft && state.settingsDraft.reviews[n];
  const status = document.getElementById(`rv-photo-status-${n}`);
  const token = getOwnerToken();
  if (!r || !token) { if (status) status.textContent = 'Please log in again to upload.'; return; }
  r.photos = r.photos || [];
  const list = [...files].slice(0, Math.max(0, 4 - r.photos.length));
  if (!list.length) { if (status) status.textContent = 'This review already has 4 photos.'; return; }
  let added = 0;
  for (let i = 0; i < list.length; i++) {
    if (status) status.textContent = `Uploading ${i + 1} of ${list.length}...`;
    try {
      const blob = await resizePhoto(list[i], 1200);
      if (!blob) throw new Error('resize failed');
      const path = `reviews/${String(r.id || 'r').replace(/[^A-Za-z0-9_-]/g, '')}-${Date.now()}-${i}.jpg`;
      await uploadStoredPhoto(path, blob, token);
      r.photos.push(GALLERY_PUBLIC_PREFIX + path);
      added++;
    } catch (e) {
      console.error('Review photo error:', e);
      if (status) status.textContent = /unsupported/.test(e.message) ? `"${list[i].name}" isn't a format this browser can read. Try a JPG or PNG.` : "Couldn't upload. Check that you're logged in.";
      break;
    }
  }
  if (added) render();
  const again = document.getElementById(`rv-photo-status-${n}`);
  if (added && again) again.textContent = `Added ${added} photo${added > 1 ? 's' : ''}. Tap Save to keep them.`;
}

async function uploadComboPhoto(n, file) {
  const f = state.galleryForm, combo = f && f.colorMap && f.colorMap.combos[n];
  const status = document.getElementById(`cm-combo-photo-status-${n}`);
  const token = getOwnerToken();
  if (!combo || !file || !token) { if (status) status.textContent = 'Please log in again to upload.'; return; }
  if (status) status.textContent = 'Uploading...';
  try {
    const blob = await resizePhoto(file);
    if (!blob) throw new Error('resize failed');
    const path = `${f.id}/scheme-${Date.now()}-${n}.jpg`;
    await uploadStoredPhoto(path, blob, token);
    combo.photo = GALLERY_PUBLIC_PREFIX + path;
    render();
  } catch (e) {
    console.error('Color idea photo error:', e);
    if (status) status.textContent = "Couldn't upload that photo. Try a JPG or PNG.";
  }
}

// ── VERSIONS (single / double) AND THE JOINING PACK ──
// A design can have versions ({ id, name, count (how many of the main item), needsPack }); the print time,
// grams and price are the single version's times `count`. A version that needs the pack adds the design
// chosen as the joining pack (`packId`) to the request. Customers ordering two singles are nudged to the
// double (their own history, and the owner sees the same flag on the order).
function cleanVersions(list, mainParts) {
  return (Array.isArray(list) ? list : []).slice(0, 8).map((v, n) => ({
    id: /^[A-Za-z0-9_-]{1,40}$/.test(String(v && v.id)) ? v.id : `v${n + 1}`,
    name: cleanText(v && v.name, 40).trim(),
    count: Math.max(1, Math.min(4, parseInt(v && v.count, 10) || 1)),
    needsPack: !!(v && v.needsPack),
    packIncluded: !!(v && v.packIncluded),   // the joining parts are in the price (no separate pack item)
    price: Number(v && v.price) > 0 && Number(v.price) <= 100000 ? Math.round(Number(v.price) * 100) / 100 : null,   // this version's own set price
    tbd: !!(v && v.tbd),   // price confirmed in the quote
    discount: v && v.discount && Number(v.discount.value) > 0 ? { kind: v.discount.kind === 'amount' ? 'amount' : 'percent', value: Math.min(v.discount.kind === 'amount' ? 1000 : 90, Math.round(Number(v.discount.value) * 100) / 100) } : null,   // bundle discount: always on, no dates
    askOrder: !!(v && v.askOrder),   // asks for the order number of the one they already own
    note: cleanText(v && v.note, 300).trim(),
    photo: safeImageUrl(v && v.photo),        // this version's own color picture (same solid color per part as the main picture)
    photoAlt: safeImageUrl(v && v.photoAlt),   // and its back view
    parts: Array.isArray(v && v.parts) && v.parts.length ? cleanDesignParts(v.parts) : null,   // this version's own parts (null = the original's)
    colorMap: v && v.colorMap ? cleanColorMap(v.colorMap, Array.isArray(v.parts) && v.parts.length ? cleanDesignParts(v.parts) : (mainParts || [])) : null,   // its own color picker set-up
    accessories: Array.isArray(v && v.accessories) ? [...new Set(v.accessories.map(String).filter(x => /^[A-Za-z0-9_-]{1,64}$/.test(x)))].slice(0, 30) : null   // its own accessories (null = the original's)
  })).filter(v => v.name);
}
// Editions (Two-Tone ...): which color groups are merged into others, and the print files for the seller.
function cleanEditions(list) {
  return (Array.isArray(list) ? list : []).slice(0, 5).map((e, n) => {
    const merge = {};
    Object.keys((e && e.merge) || {}).slice(0, 8).forEach(k => { const v = e.merge[k]; if (k && v && k !== v) merge[cleanText(k, 40).trim()] = cleanText(v, 40).trim(); });
    return { id: /^[A-Za-z0-9_-]{1,40}$/.test(String(e && e.id)) ? e.id : `e${n + 1}`, name: cleanText(e && e.name, 40).trim(), desc: cleanText(e && e.desc, 300).trim(), merge, files: cleanText(e && e.files, 400).trim() };
  }).filter(e => e.name);
}
function cleanContrast(list) {
  return (Array.isArray(list) ? list : []).slice(0, 4).map(p => [cleanText(p && p[0], 40).trim(), cleanText(p && p[1], 40).trim()]).filter(p => p[0] && p[1]);
}
function mergeText(m) { return Object.keys(m || {}).map(k => `${k} > ${m[k]}`).join('; '); }
function parseMerge(text) {
  const out = {};
  String(text || '').split(/[;\n]/).forEach(s => { const [a, b] = s.split('>').map(x => x.trim()); if (a && b && a !== b) out[a] = b; });
  return out;
}
// The parts a customer gets for the chosen version: the version's own list, else the design's.
function curParts(g, vid) {
  const v = (g.versions || []).length ? versionOf(g, vid === undefined ? designOpts(g.id).version : vid) : null;
  return v && v.parts && v.parts.length ? v.parts : (g.parts || []);
}
function versionOf(g, id) { const vs = (g && g.versions) || []; return vs.find(v => v.id === id) || vs[0] || null; }
// Gives an item (made by galleryItemFields) the chosen version: how many mains it holds and whether it needs the pack.
function applyVersion(item, g, id) {
  const v = versionOf(g, id);
  if (!v) return item;
  item.versionId = v.id; item.versionName = v.name; item.versionCount = v.count; item.needsPack = !!v.needsPack;
  item.packIncluded = !!v.packIncluded; item.askOrder = !!v.askOrder;
  Object.assign(item, { salePct: 0, saleOff: 0, saleName: '' }, saleFieldsFor(g, v.id));   // sales on this version, or its bundle discount
  if (v.parts && v.parts.length && (item.designParts || []).length) {   // this version has its own parts: keep the colors already picked for the same parts
    const old = item.designParts;
    item.designParts = v.parts.map(p => { const was = old.find(o => o.id === p.id); return { ...p, colorId: was ? was.colorId : (p.defaultColor || ''), include: p.optional ? !!(was && was.optional && was.include) : true }; });
  }
  if (v.tbd) { item.setPrice = null; item.basePrice = null; }
  else if (v.price > 0) { item.setPrice = v.price; item.basePrice = v.price / v.count; }
  if (!(item.designParts || []).length && v.count > 1 && !(v.price > 0) && !v.tbd) {
    if (g.grams) item.grams = Math.round(g.grams * v.count * 10) / 10;
    if (g.minutes) item.knownMinutes = g.minutes * v.count;
    if (g.price > 0) item.setPrice = g.price * v.count;
  }
  return item;
}
function packDesign(g) { return g && g.packId ? state.gallery.find(x => x.id === g.packId && x.published) : null; }
// The pack as a request item that goes with a main item.
function packItemFor(g) {
  const p = packDesign(g);
  if (!p) return null;
  return { ...blankItem(), ...galleryItemFields(p), mode: 'gallery', qty: 1, packFor: g.id };
}
function renderVersionPicker(g, selected, onpick) {
  if (!g || !(g.versions || []).length) return '';
  const v = versionOf(g, selected);
  const pack = packDesign(g);
  return `<fieldset class="version-picker"><legend>Version</legend>
    ${g.versions.map(x => `<label class="special-order-check"><input type="radio" name="version-${esc(g.id)}" value="${esc(x.id)}" ${x.id === v.id ? 'checked' : ''} onchange="${onpick(x.id)}" /> ${esc(x.name)}${x.count > 1 ? ` <span class="field-help">(${x.count} of the main item${x.needsPack ? ', joined with the ' + esc(pack ? pack.title : 'joining pack') : ''})</span>` : ''}${versionSaveTag(g, x)}</label>`).join('')}
    ${v.needsPack && !v.packIncluded ? `<div class="field-help">This version needs the ${esc(pack ? pack.title : 'joining pack')}, so it's added to your request.</div>` : ''}${v.packIncluded ? '<div class="field-help">The Joining Kit is included.</div>' : ''}${v.note ? `<div class="field-help">${esc(v.note)}</div>` : ''}</fieldset>`;
}
function setDesignVersion(id, vid) {
  designOpts(id).version = vid;
  const g = state.gallery.find(x => x.id === id);
  if (g && (g.versions || []).some(v => (v.parts && v.parts.length) || Array.isArray(v.accessories))) { render(); document.querySelector(`input[name="version-${id}"]:checked`)?.focus(); return; }   // its own parts or accessories: redraw the page
  refreshDesignPrice(id, '');
  document.querySelector(`input[name="version-${id}"]:checked`)?.focus();
}
// On the request form: switch an item's version (adds or removes the pack that goes with it).
function setItemVersion(i, vid) {
  const item = state.draftItems[i], g = item && state.gallery.find(x => x.id === item.galleryId);
  if (!item || !g) return;
  applyVersion(item, g, vid);
  item.versionCount = versionOf(g, vid).count;
  applyPartColors(item);
  if (!(item.designParts || []).length) applyVersion(item, g, vid);
  const has = state.draftItems.some(x => x.packFor === g.id);
  if (item.needsPack && !item.packIncluded && !has) { const pk = packItemFor(g); if (pk) state.draftItems.push(pk); }
  if ((!item.needsPack || item.packIncluded) && has) state.draftItems = state.draftItems.filter(x => x.packFor !== g.id);
  render();
  queueDraftSave();
}
// Their history: how many single (one main item) units of a design they have in all their requests.
function singleUnits(batches, gid) {
  return batches.reduce((s, b) => s + (b.items || []).filter(it => it.galleryId === gid && (Number(it.versionCount) || 1) === 1 && !it.packFor)
    .reduce((t, it) => t + Math.max(1, Number(it.qty) || 1), 0), 0);
}
function hasPackFor(batches, g) {
  return batches.some(b => (b.items || []).some(it => it.packFor === g.id || it.galleryId === g.packId || (it.galleryId === g.id && (Number(it.versionCount) || 1) > 1)));
}
// Request form hint: two or more of the single, in this request or with what they've already ordered.
function joinHint(item, i) {
  const g = state.gallery.find(x => x.id === item.galleryId);
  const dbl0 = g && (g.versions || []).find(v => v.count > 1);
  if (!g || !dbl0 || (!g.packId && !dbl0.packIncluded) || (Number(item.versionCount) || 1) > 1 || (!dbl0.packIncluded && !packDesign(g))) return '';
  const before = singleUnits(state.batches, g.id), now = Math.max(1, Number(item.qty) || 1);
  if (now + before < 2 || hasPackFor(state.batches, g)) return '';
  const dbl = g.versions.find(v => v.count > 1);
  return `<div class="preorder-note join-hint" role="status"><strong>${before ? `You already have ${before} of these.` : `Getting ${now} of these?`}</strong>
    I suggest the ${esc(dbl.name)} instead: it joins two together${dbl.packIncluded ? ' and the joining parts are included' : dbl.needsPack ? ` with the ${esc(packDesign(g).title)}` : ''}. <button type="button" class="btn-sm" onclick="setItemVersion(${i}, '${esc(dbl.id)}')">Switch to ${esc(dbl.name)}</button></div>`;
}
// Owner: the same nudge, from this client's other orders.
function joinSuggestion(b) {
  const email = String(b.clientEmail || '').trim().toLowerCase();
  if (!email) return '';
  const mine = state.batches.filter(x => String(x.clientEmail || '').trim().toLowerCase() === email);
  for (const it of b.items || []) {
    const g = state.gallery.find(x => x.id === it.galleryId);
    const d0 = g && (g.versions || []).find(v => v.count > 1);
    if (!g || !d0 || (!g.packId && !d0.packIncluded) || (Number(it.versionCount) || 1) > 1 || it.packFor) continue;
    if (singleUnits(mine, g.id) >= 2 && !hasPackFor(mine, g)) return `Has ${singleUnits(mine, g.id)} separate ${g.title} and no joining pack: suggest the ${g.versions.find(v => v.count > 1).name} version or the pack.`;
  }
  return '';
}
// ── ACCESSORIES ──
// An accessory is a design listed under another design's `accessories`. It has no listing of its own: customers add it
// from the main design's page (quantity per accessory) and it is requested together with the main design. They can also
// tick "I only want accessories" to leave the main design out.
function isAccessory(g) { return !!g && state.gallery.some(m => m.id !== g.id && ((m.accessories || []).includes(g.id) || (m.versions || []).some(v => (v.accessories || []).includes(g.id)))); }
// The accessories for the chosen version: its own list, else the original's.
function accessoryIds(g) {
  const v = g && (g.versions || []).length ? versionOf(g, designOpts(g.id).version) : null;
  return v && Array.isArray(v.accessories) ? v.accessories : ((g && g.accessories) || []);
}
function accessoryDesigns(g) {
  return accessoryIds(g).map(id => state.gallery.find(x => x.id === id && x.published)).filter(Boolean);
}
function accessoryPicks(g, opts) {
  const acc = (opts && opts.acc) || {};
  return accessoryDesigns(g).map(d => ({ design: d, qty: Math.max(0, Math.min(20, parseInt(acc[d.id], 10) || 0)) })).filter(a => a.qty > 0);
}
function accessoryItemFor(g, a, qty) {
  return { ...blankItem(), ...galleryItemFields(a), mode: 'gallery', qty: Math.max(1, qty || 1), accessoryFor: g.id };
}
function renderAccessoryPicker(g, opts) {
  const list = accessoryDesigns(g);
  if (!list.length) return '';
  const acc = opts.acc || {};
  return `<fieldset class="version-picker accessory-picker" id="accessory-picker"><legend>Accessories</legend>
    <div class="field-help">${opts.skipMain ? 'Choose how many of each you want.' : `Add any of these to your request. They're ordered together with the ${esc(g.title)}.`}</div>
    ${list.map((a, k) => {
      const price = designEstimate(a);
      const first = String(a.description || '').split(/\n\s*\n/)[0];
      return `<div class="accessory-row"><div class="field" style="max-width:110px;"><label for="acc-qty-${k}">${esc(a.title)} quantity</label>
        <input type="number" id="acc-qty-${k}" min="0" max="20" step="1" inputmode="numeric" value="${esc(acc[a.id] || 0)}" onchange="setAccessoryQty('${esc(g.id)}', '${esc(a.id)}', this.value, ${k})" /></div>
        <div class="accessory-info"><strong>${esc(a.title)}</strong> <span class="gallery-meta">${price !== null ? `$${price.toFixed(2)} each` : 'Price confirmed in your quote'}</span>
        <div class="field-help">${esc(first)}</div>
        ${a.description ? `<details><summary>Details</summary><div class="work-writeup">${renderWriteup(a.description)}</div></details>` : ''}</div></div>`;
    }).join('')}
    <label class="special-order-check"><input type="checkbox" id="acc-only" ${opts.skipMain ? 'checked' : ''} onchange="setAccessoriesOnly('${esc(g.id)}', this.checked)" /> I only want accessories (not the ${esc(g.title)})</label>
    <div class="alert error" id="acc-err" role="alert"></div></fieldset>`;
}
function setAccessoryQty(id, aid, v, k) {
  designOpts(id).acc[aid] = Math.max(0, Math.min(20, parseInt(v, 10) || 0));
  refreshDesignPrice(id, `acc-qty-${k}`);
}
function setAccessoriesOnly(id, on) {
  designOpts(id).skipMain = !!on;
  refreshDesignPrice(id, 'acc-only');
}
function renderAccessoriesForm(f) {
  f.accessories = f.accessories || [];
  const others = state.gallery.filter(x => x.id !== f.id && !(x.accessories || []).length);
  return `<fieldset class="owner-edit-item accessories-fields">
    <legend>Accessories (optional)</legend>
    <div class="field-help">Tick the designs that are accessories for this one. They stop being listed on their own and are ordered from this design's page (a quantity for each), together with this design. Customers can also choose accessories only. Hide or show each accessory design as you like; only shown ones appear.</div>
    ${others.length ? others.map((x, k) => `<label class="special-order-check"><input type="checkbox" id="acc-pick-${k}" ${f.accessories.includes(x.id) ? 'checked' : ''} onchange="toggleFormAccessory('${esc(x.id)}', this.checked)" /> ${esc(x.title || 'Untitled')}${x.published ? '' : ' (hidden)'}</label>`).join('') : '<div class="field-help">Add the accessories as their own designs first.</div>'}
  </fieldset>`;
}
function toggleFormAccessory(id, on) {
  const f = state.galleryForm; if (!f) return;
  f.accessories = (f.accessories || []).filter(x => x !== id);
  if (on) f.accessories.push(id);
}
// The version options panel: the joining pack. Each version has its own section further down (renderVersionSections).
function renderVersionsForm(f) {
  f.versions = f.versions || [];
  const others = state.gallery.filter(x => x.id !== f.id);
  return `<fieldset class="owner-edit-item versions-fields">
    <legend>Versions (optional)</legend>
    <div class="field-help">Add a version with the box at the top of this form (type its name, tap Add version). Every version gets its own section below with its own parts, accessories, pictures and price. Print time, grams and price are for ONE main item; a version with 2 main items uses double. Set the joining pack's own design here, and a version that needs it adds it to the request.</div>
    <div class="field" style="max-width:320px;margin-top:8px;"><label for="gallery-pack">Joining pack (another design)</label>
      <select id="gallery-pack" onchange="updateGalleryForm('packId', this.value)"><option value="">None</option>${others.map(x => `<option value="${esc(x.id)}" ${f.packId === x.id ? 'selected' : ''}>${esc(x.title || 'Untitled')}</option>`).join('')}</select>
      <div class="field-help">Add the accessory pack as its own design first. Customers who order two singles are nudged to the double or the pack.</div></div>
    ${f.versions.length < 8 ? `<button type="button" class="btn-sm" id="add-version" onclick="addVersionQuick('')">+ Add a version</button>` : ''}
  </fieldset>`;
}
// The box at the top of the design form: type a name, and a full set of options for that version appears below
// (and as its own button in the side bar). Parts are filled in from the original; accessories follow the original until changed.
// Version tabs at the top of the design form: "Original" (the main design) and one tab per version, each its own set-up page
// (details, parts, its own color picker, accessories). While a version tab is open, the form's parts and color picture ARE that
// version's (swapped in by openVersionTab), so the usual editors work on it; saving swaps them back first.
function plainOriginal(v, i) { return i === 0 && v && !(v.parts && v.parts.length) && !v.colorMap && !Array.isArray(v.accessories) && !v.photo; }
function renderVersionQuick(f) {
  const vs = f.versions || [], tab = f.tab >= 0 ? f.tab : -1;
  const tabs = vs.map((v, n) => plainOriginal(v, n) ? '' : `<button type="button" class="design-tab ver-tab ${tab === n ? 'on' : ''}" id="ver-tab-${n}" aria-pressed="${tab === n}" onclick="openVersionTab(${n})">${esc(v.name || `Version ${n + 1}`)}</button>`).join('');
  return `<div class="design-tabs" role="group" aria-label="Original and versions of this design">
      <button type="button" class="design-tab ver-tab ${tab < 0 ? 'on' : ''}" id="ver-tab-main" aria-pressed="${tab < 0}" onclick="openVersionTab(-1)">${esc(vs.length && plainOriginal(vs[0], 0) ? vs[0].name || 'Original' : 'Original')}</button>${tabs}
      <button type="button" class="design-tab design-tab-add" id="ver-tab-new" onclick="focusNewVersion()">+ New version</button></div>
    <div class="version-quick" id="version-quick">
    <div class="field"><label for="new-version-name">Add a version</label>
      <div class="version-quick-row"><input type="text" id="new-version-name" maxlength="40" placeholder="e.g. Joined pair" onkeydown="if (event.key === 'Enter') { event.preventDefault(); addVersionQuick(); }" />
      <button type="button" class="btn-sm" id="add-version-quick" onclick="addVersionQuick()">Add version</button></div>
      <div class="field-help">${tab >= 0 ? `You are editing the <strong>${esc((vs[tab] || {}).name || 'version')}</strong> tab. ` : ''}Type a name to add a version. It opens in its own tab, next to Original, with your parts filled in and its own color picker set-up.</div></div>
  </div>`;
}
function focusNewVersion() { document.getElementById('version-quick')?.scrollIntoView({ block: 'center' }); document.getElementById('new-version-name')?.focus(); }
const cloneJson = x => (x == null ? x : JSON.parse(JSON.stringify(x)));
// Puts the open tab's parts and color picture back where they belong (the version, or the main design).
function storeVersionTab() {
  const f = state.galleryForm; if (!f || !(f.tab >= 0) || !f._main) return;
  const v = f.versions[f.tab];
  if (v) { v.parts = (f.parts || []).length ? f.parts : null; v.colorMap = f.colorMap || null; if (v.colorMap) { v.photo = ''; v.photoAlt = ''; } }
  f.parts = f._main.parts; f.colorMap = f._main.colorMap; f._main = null; f.tab = -1;
}
function openVersionTab(n, quiet) {
  const f = state.galleryForm; if (!f) return;
  storeVersionTab();
  const v = n >= 0 ? (f.versions || [])[n] : null;
  if (!quiet) phoneFoldStart(v ? (v.parts && v.parts.length ? v.parts : f.parts) : f.parts, v ? (v.colorMap || (v.photo && f.colorMap)) : f.colorMap);
  if (v) {
    f._main = { parts: f.parts, colorMap: f.colorMap };
    f.parts = v.parts && v.parts.length ? v.parts : (f.parts || []).map(p => ({ ...p, allowed: (p.allowed || []).slice() }));
    // A version's own color picture; one set up the old way (front/back pictures only) starts from the main areas and ideas.
    f.colorMap = v.colorMap || (v.photo && f._main.colorMap ? { ...cloneJson(f._main.colorMap), photo: v.photo, photoAlt: v.photoAlt || '' } : null);
    f.tab = n;
  }
  state.galleryOpt = ''; state.cmJoin = [];
  if (quiet) return;
  render();
  const el = document.getElementById(v ? `ver-tab-${n}` : 'ver-tab-main');
  if (el) { el.focus(); document.getElementById('version-quick')?.scrollIntoView({ block: 'start' }); }
}
function copyMainColorMap() {
  const f = state.galleryForm; if (!f || !(f.tab >= 0) || !f._main || !f._main.colorMap) return;
  f.colorMap = cloneJson(f._main.colorMap);
  render();
  softNote("The original's color picture and ideas are copied. Change the picture for this version. Remember to save.");
}
function addVersionQuick(name) {
  const f = state.galleryForm; if (!f) return;
  const input = document.getElementById('new-version-name');
  const nm = String(name !== undefined && name !== '' ? name : (input ? input.value : '')).replace(/\s+/g, ' ').trim().slice(0, 40);
  f.versions = f.versions || [];
  if (!nm) { softNote('Type a name for the version first.'); input?.focus(); return; }
  if (f.versions.length >= 8) { softNote('Up to 8 versions.'); return; }
  storeVersionTab();
  const stamp = Date.now().toString(36);
  if (!f.versions.length) f.versions.push({ id: 'v' + stamp + 'a', name: 'Original', count: 1, needsPack: false, parts: null, accessories: null, colorMap: null });
  const parts = (f.parts || []).map(p => ({ ...p, allowed: (p.allowed || []).slice() }));
  f.versions.push({ id: 'v' + stamp, name: nm, count: 1, needsPack: false, parts: parts.length ? parts : null, accessories: null, colorMap: null });
  openVersionTab(f.versions.length - 1);
  softNote(`"${nm}" is open in its own tab. Remember to save.`);
}
function removeVersion(n) {
  const f = state.galleryForm; if (!f || !f.versions[n]) return;
  if (f.tab === n && f._main) { f.parts = f._main.parts; f.colorMap = f._main.colorMap; f._main = null; f.tab = -1; }
  else if (f.tab > n) f.tab--;
  f.versions.splice(n, 1);
  if (f.versions.length === 1 && plainOriginal(f.versions[0], 0)) { storeVersionTab(); f.versions = []; }
  render();
}
function useMainParts() {
  const f = state.galleryForm; if (!f || !f._main) return;
  f.parts = (f._main.parts || []).map(p => ({ ...p, allowed: (p.allowed || []).slice() }));
  render();
  softNote('Parts copied again from the original. Remember to save.');
}
function toggleVersionAccessory(n, id, on) {
  const f = state.galleryForm, v = f && f.versions[n]; if (!v) return;
  if (!Array.isArray(v.accessories)) v.accessories = (f.accessories || []).slice();   // from now on this version has its own list
  v.accessories = v.accessories.filter(x => x !== id);
  if (on) v.accessories.push(id);
  render();
  document.querySelector(`.ver-acc-list input[data-id="${id}"]`)?.focus();
}
function versionAccessoriesSame(n) {
  const f = state.galleryForm; if (!f || !f.versions[n]) return;
  f.versions[n].accessories = null;
  render();
}
// A version's details (name, how many main items, price, note and the joining options).
function renderVersionDetails(f, n) {
  const v = f.versions[n];
  return `<fieldset class="owner-edit-item version-section" id="version-sec-${n}"><legend>${esc(v.name || `Version ${n + 1}`)}: details</legend>
      <div class="field"><label for="ver-name-${n}">Version name</label><input type="text" id="ver-name-${n}" maxlength="40" value="${esc(v.name || '')}" placeholder="Single" oninput="state.galleryForm.versions[${n}].name = this.value" /></div>
      <div class="field"><label for="ver-count-${n}">Main items in it</label><input type="number" id="ver-count-${n}" min="1" max="4" step="1" value="${esc(v.count || 1)}" oninput="state.galleryForm.versions[${n}].count = this.value" /></div>
      <div class="field"><label for="ver-price-${n}">Set price, $ (blank = design price x main items)</label><input type="number" id="ver-price-${n}" min="0" step="0.01" value="${esc(v.price || '')}" oninput="state.galleryForm.versions[${n}].price = this.value" /></div>
      <div class="row2"><div class="field"><label for="ver-disc-kind-${n}">Bundle discount</label>
        <select id="ver-disc-kind-${n}" onchange="setVersionDiscount(${n}, this.value, null)"><option value="" ${v.discount ? '' : 'selected'}>None</option><option value="percent" ${v.discount && v.discount.kind === 'percent' ? 'selected' : ''}>Percent off this version</option><option value="amount" ${v.discount && v.discount.kind === 'amount' ? 'selected' : ''}>Dollars off this version</option></select></div>
        ${v.discount ? `<div class="field"><label for="ver-disc-${n}">${v.discount.kind === 'amount' ? 'Dollars off' : 'Percent off (1 to 90)'}</label><input type="number" id="ver-disc-${n}" min="0" step="${v.discount.kind === 'amount' ? '0.5' : '1'}" value="${esc(v.discount.value || '')}" oninput="setVersionDiscount(${n}, null, this.value)" /></div>` : ''}</div>
      <div class="field-help">Takes this off the version's price whenever it's chosen, so a bundle can cost less than buying the single ones. Customers see "Save ..." by the version. A sale on the design (Sales and discounts) can add to it: the bigger discount counts, they don't stack.</div>
      <div class="field"><label for="ver-note-${n}">Note shown under the version</label><input type="text" id="ver-note-${n}" maxlength="300" value="${esc(v.note || '')}" oninput="state.galleryForm.versions[${n}].note = this.value" /></div>
      <div class="ver-checks">
      <label class="special-order-check"><input type="checkbox" id="ver-pack-${n}" ${v.needsPack ? 'checked' : ''} onchange="state.galleryForm.versions[${n}].needsPack = this.checked" /> Needs the joining pack</label>
      <label class="special-order-check"><input type="checkbox" ${v.packIncluded ? 'checked' : ''} onchange="state.galleryForm.versions[${n}].packIncluded = this.checked" /> The joining parts are included in the price</label>
      <label class="special-order-check"><input type="checkbox" ${v.tbd ? 'checked' : ''} onchange="state.galleryForm.versions[${n}].tbd = this.checked" /> Price confirmed in the quote</label>
      <label class="special-order-check"><input type="checkbox" ${v.askOrder ? 'checked' : ''} onchange="state.galleryForm.versions[${n}].askOrder = this.checked" /> Ask for the order number of the one they already own</label></div>
    </fieldset>`;
}
// The set-up page for one version (its tab): details, its parts, its own color picker and its accessories.
function renderVersionPage(f) {
  const n = f.tab, v = f.versions[n], nm = esc(v.name || `Version ${n + 1}`);
  const own = Array.isArray(v.accessories), accs = own ? v.accessories : (f.accessories || []);
  const ids = [...new Set((f.accessories || []).concat(own ? v.accessories : []))];   // only the original's accessories are offered
  const list = ids.map(id => state.gallery.find(x => x.id === id)).filter(Boolean);
  return `${renderVersionDetails(f, n)}
    ${renderDesignPartsForm(f)}
    <button type="button" class="btn-sm" id="ver-useparts" onclick="useMainParts()">Copy the original's parts again</button>
    ${versionPriceCheck(f)}
    ${!f.colorMap && f._main && f._main.colorMap ? `<div class="field-help" style="margin-top:12px;">This version has no color picture of its own yet, so customers see the original's. Upload this version's picture below, or <button type="button" class="btn-link" id="ver-copy-cm" onclick="copyMainColorMap()">start from the original's picture and color ideas</button>.</div>` : ''}
    ${renderColorMapForm(f)}
    <fieldset class="owner-edit-item ver-acc-box"><legend>${nm}: accessories</legend>
      <div class="field-help">${own ? 'This version has its own accessories. Changing them never changes the other versions.' : 'Same accessories as the original. Untick one to leave it out of this version; the other versions stay as they are.'}</div>
      <div class="ver-acc-list">${list.length ? list.map((x, k) => `<label class="special-order-check"><input type="checkbox" data-id="${esc(x.id)}" id="ver-acc-${n}-${k}" ${accs.includes(x.id) ? 'checked' : ''} onchange="toggleVersionAccessory(${n}, '${esc(x.id)}', this.checked)" /> ${esc(x.title || 'Untitled')}${x.published ? '' : ' (hidden)'}</label>`).join('') : '<div class="field-help">The original has no accessories yet. Add them on the original\'s tab with "Add accessories", then choose here which ones this version offers.</div>'}</div>
      ${own ? `<button type="button" class="btn-sm" onclick="versionAccessoriesSame(${n})">Use the original's accessories again</button>` : ''}
    </fieldset>
    <div style="margin-top:10px;"><button type="button" class="btn-sm danger" id="ver-remove-${n}" onclick="removeVersion(${n})" aria-label="Remove version ${nm}">Remove this version</button></div>`;
}
// On the original's tab: the plain "Original" version's own details (how many items, price), when versions exist.
function renderVersionSections(f) {
  return (f.versions || []).length && plainOriginal(f.versions[0], 0) ? renderVersionDetails(f, 0) : '';
}

// ── EDITIONS (Two-Tone / Three-Tone / Four-Tone) ──
function editionOf(g, id) { const es = (g && g.editions) || []; return es.find(e => e.id === id) || es[0] || null; }
function applyEdition(item, g, id) {
  const e = editionOf(g, id);
  if (!e) return item;
  item.editionId = e.id; item.editionName = e.name; item.groupMerge = { ...e.merge };
  if ((item.designParts || []).length) applyPartColors(item);
  return item;
}
function renderEditionPicker(g, selected, onpick) {
  if (!g || !(g.editions || []).length ) return '';
  const e = editionOf(g, selected);
  return `<fieldset class="version-picker"><legend>Color edition</legend>
    ${g.editions.map(x => `<label class="special-order-check"><input type="radio" name="edition-${esc(g.id)}" value="${esc(x.id)}" ${x.id === e.id ? 'checked' : ''} onchange="${onpick(x.id)}" /> ${esc(x.name)}${x.desc ? ` <span class="field-help">${esc(x.desc)}</span>` : ''}</label>`).join('')}</fieldset>`;
}
function setDesignEdition(id, eid) { designOpts(id).edition = eid; refreshDesignPrice(id, ''); }
function setItemEdition(i, eid) {
  const item = state.draftItems[i], g = item && state.gallery.find(x => x.id === item.galleryId);
  if (!item || !g) return;
  applyEdition(item, g, eid);
  render();
  queueDraftSave();
}
// The pairs of color groups that must not share a color, judged after the edition merged groups.
function colorsClash(item) {
  const g = item && item.galleryId && state.gallery.find(x => x.id === item.galleryId);
  if (!g || !(g.contrast || []).length || !(item.designParts || []).length) return false;
  const colorOf = grp => { const p = item.designParts.find(q => q.group === grp && (!q.optional || q.include)); return p ? p.colorId : null; };
  return g.contrast.some(([a, b]) => { const x = colorOf(a), y = colorOf(b); return x && y && x === y; });
}
// Seller-only: what to print for a pre-order, item by item.
function renderFulfilment(b) {
  if (!orderIsPreorder(b)) return '';
  const rules = state.settings, lines = [];
  b.items.forEach(it => {
    const g = state.gallery.find(x => x.id === it.galleryId), ed = g && editionOf(g, it.editionId);
    const colors = {};
    (it.designParts || []).filter(p => !p.optional || p.include).forEach(p => { const k = partGroup(p, it.groupMerge) || p.name; colors[k] = cmColor(p.colorId).name; });
    const adds = (it.designParts || []).filter(p => p.optional && p.include).map(p => p.name);
    lines.push(`<div class="fulfil-item"><strong>${Math.max(1, Number(it.qty) || 1)} x ${esc(it.name || 'Item')}</strong>${it.versionName ? ` - ${esc(it.versionName)}` : ''}${it.editionName ? ` - ${esc(it.editionName)}` : ''}
      ${Object.keys(colors).length ? `<div>${Object.keys(colors).map(k => `${esc(k)}: ${esc(colors[k])}`).join(' · ')}</div>` : (it.color ? `<div>Color: ${esc(it.color)}</div>` : '')}
      ${it.packIncluded ? '<div>Includes: 1 x Joining Kit</div>' : ''}${adds.length ? `<div>Add-ons: ${esc(adds.join(', '))}</div>` : ''}
      ${it.matchOrder ? `<div>Match to order #${esc(it.matchOrder)}</div>` : it.askOrder ? '<div>No order number: check colors with the customer</div>' : ''}
      ${ed && ed.files ? `<div class="field-help">Files: ${esc(ed.files)}</div>` : ''}
      <div class="field-help">${Number(it.grams) > 0 ? `${(Number(it.grams) * Math.max(1, Number(it.qty) || 1)).toFixed(0)} g` : 'grams not entered yet'}${Number(it.knownMinutes || it.minutes) > 0 ? ` · ${fmtTime(Number(it.knownMinutes || it.minutes) * Math.max(1, Number(it.qty) || 1))}` : ' · print time not entered yet'}</div></div>`);
  });
  return `<details class="desk-fold"><summary>Fulfilment summary (what to print)</summary>
    <div class="fulfil">${lines.join('')}<div class="field-help">${esc(preorderEtaText(b) || preorderEstimateText(preorderUnits(b), state.settings))}</div></div></details>`;
}

// ── Pre-order timing (Settings > Prices & rules) ──
function renderPreorderTimingSettings(d) {
  const tm = d.preorderTiming || (d.preorderTiming = JSON.parse(JSON.stringify(PREORDER_TIMING)));
  tm.breaks = tm.breaks || [];
  return `<div class="card" id="preorder-timing">
    <h3 class="card-title">Pre-order timing</h3>
    <div class="field-help">Customers see an estimated ready-to-ship date on pre-orders. Printing starts at the launch date, takes the days below for the first item, and skips your breaks.</div>
    <div class="rules-grid">
      <div class="field"><label for="po-launch">Launch date</label><input type="date" id="po-launch" value="${esc(tm.launch || '')}" oninput="state.settingsDraft.preorderTiming.launch = this.value" /></div>
      <div class="field"><label for="po-days">Days to print the first item</label><input type="number" id="po-days" min="1" step="1" value="${esc(tm.days)}" oninput="state.settingsDraft.preorderTiming.days = Number(this.value) || 5" /></div>
      <div class="field"><label for="po-extra">Extra days for each extra item or unit</label><input type="number" id="po-extra" min="0" step="0.5" value="${esc(tm.extraDays)}" oninput="state.settingsDraft.preorderTiming.extraDays = Number(this.value) || 0" /></div>
    </div>
    <div class="owner-order-summary-label" style="margin-top:10px;">Breaks (no printing)</div>
    ${tm.breaks.map((b, n) => `<div class="rules-grid"><div class="field"><label for="po-bn-${n}">Name</label><input type="text" id="po-bn-${n}" maxlength="40" value="${esc(b.name || '')}" oninput="state.settingsDraft.preorderTiming.breaks[${n}].name = this.value" /></div>
      <div class="field"><label for="po-bf-${n}">From</label><input type="date" id="po-bf-${n}" value="${esc(b.from || '')}" oninput="state.settingsDraft.preorderTiming.breaks[${n}].from = this.value" /></div>
      <div class="field"><label for="po-bt-${n}">To</label><input type="date" id="po-bt-${n}" value="${esc(b.to || '')}" oninput="state.settingsDraft.preorderTiming.breaks[${n}].to = this.value" /></div>
      <button type="button" class="btn-sm danger" onclick="state.settingsDraft.preorderTiming.breaks.splice(${n}, 1); render();" aria-label="Remove break ${n + 1}">Remove</button></div>`).join('')}
    ${tm.breaks.length < 8 ? `<button type="button" class="btn-sm" id="po-add-break" onclick="state.settingsDraft.preorderTiming.breaks.push({ id: 'b' + Date.now().toString(36), name: '', from: '', to: '' }); render();">+ Add a break</button>` : ''}
    <div class="field-help">A break with no dates is ignored until you fill them in (type the Christmas break dates here).</div>
  </div>`;
}

function renderEditionsForm(f) {
  f.editions = f.editions || [];
  return `<fieldset class="owner-edit-item editions-fields">
    <legend>Color editions (optional)</legend>
    <div class="field-help">For Two-Tone, Three-Tone and so on. Give parts a "Color group" first. "Merge groups" says which groups share a color in that edition, like <em>Drawer colour &gt; Accent colour; Tab colour &gt; Shell colour</em>.</div>
    ${f.editions.map((e, n) => `<div class="part-form-row"><div class="row2" style="flex:1;min-width:0;">
      <div class="field"><label for="ed-name-${n}">Edition ${n + 1} name</label><input type="text" id="ed-name-${n}" maxlength="40" value="${esc(e.name || '')}" oninput="state.galleryForm.editions[${n}].name = this.value" /></div>
      <div class="field"><label for="ed-desc-${n}">Description</label><input type="text" id="ed-desc-${n}" maxlength="300" value="${esc(e.desc || '')}" oninput="state.galleryForm.editions[${n}].desc = this.value" /></div>
      <div class="field"><label for="ed-merge-${n}">Merge groups</label><input type="text" id="ed-merge-${n}" maxlength="200" value="${esc(e.mergeText ?? mergeText(e.merge))}" oninput="state.galleryForm.editions[${n}].mergeText = this.value" /></div>
      <div class="field"><label for="ed-files-${n}">Print files (only you see this)</label><input type="text" id="ed-files-${n}" maxlength="400" value="${esc(e.files || '')}" oninput="state.galleryForm.editions[${n}].files = this.value" /></div></div>
      <div class="part-form-actions"><button type="button" class="btn-sm danger" onclick="state.galleryForm.editions.splice(${n}, 1); render();" aria-label="Remove edition ${n + 1}">Remove</button></div></div>`).join('')}
    ${f.editions.length < 5 ? `<button type="button" class="btn-sm" id="add-edition" onclick="state.galleryForm.editions.push({ id: 'e' + Date.now().toString(36), name: '', desc: '', mergeText: '', files: '' }); render();">+ Add an edition</button>` : ''}
    <div class="field" style="max-width:420px;margin-top:8px;"><label for="gallery-contrast">Groups that must not share a color (optional)</label>
      <input type="text" id="gallery-contrast" maxlength="120" value="${esc(f.contrastText ?? (f.contrast || []).map(p => p.join(' / ')).join('; '))}" placeholder="Accent colour / Drawer colour" oninput="state.galleryForm.contrastText = this.value" /></div>
    <label class="special-order-check"><input type="checkbox" ${f.colorFeeIncluded ? 'checked' : ''} onchange="state.galleryForm.colorFeeIncluded = this.checked" /> The price already includes extra colors (no more-than-2-colors charge)</label>
  </fieldset>`;
}

// ── PREVIEW MODE (owner) ──
// A private copy of the site's settings and designs (owner_private key `preview`). While preview mode is on, the
// owner sees the site through it (the customer view too) and every settings or design change is saved there, not
// on the live site. "Push preview live" then copies what changed onto the live site. Orders, emails and customers
// are never affected. { settings, base, gallery (rows), baseGallery (rows), startedAt }: `base`/`baseGallery` are
// the live copy it started from, so only what you changed is pushed and newer live changes elsewhere stay.
const PREVIEW_FLAG = 'soloprint-preview-on';
function previewData() { const p = state.ownerPrivate && state.ownerPrivate.preview; return p && p.settings ? p : null; }
function previewWanted() {
  if (state.previewOn === undefined) { try { state.previewOn = localStorage.getItem(PREVIEW_FLAG) === '1'; } catch (e) { state.previewOn = false; } }
  return !!state.previewOn;
}
function previewActive() { return !!(state.ownerUnlocked && previewWanted() && previewData()); }
function setPreviewWanted(on) {
  state.previewOn = !!on;
  try { localStorage.setItem(PREVIEW_FLAG, on ? '1' : ''); } catch (e) { /* not kept */ }
}
function previewGalleryRows() {
  return previewData().gallery.slice().sort((a, b) => (a.sort_order - b.sort_order) || String(b.created_at).localeCompare(String(a.created_at)));
}
// After the owner's private data loads: show the preview's settings and designs.
function applyPreview() {
  if (!previewActive()) return;
  state.settings = cleanSettings(previewData().settings);
  state.gallery = previewGalleryRows().map(cleanGalleryItem).filter(Boolean);
}
async function savePreview() {
  try { await saveOwnerPrivate('preview'); }
  catch (e) { alert("Couldn't save the preview. If you were logged out, log in again and retry."); throw e; }
}
async function reloadSiteData() { await loadSettings(); await loadGallery(); render(); }
async function startPreview() {
  if (!previewData()) {
    if (!state.settingsLoaded) await loadSettings();
    if (!state.galleryLoaded) await loadGallery();
    const live = state.liveSettings || state.settings, rows = JSON.parse(JSON.stringify(state.liveGalleryRows || []));
    state.ownerPrivate.preview = { startedAt: new Date().toISOString(), settings: JSON.parse(JSON.stringify(live)), base: JSON.parse(JSON.stringify(live)),
      gallery: JSON.parse(JSON.stringify(rows)), baseGallery: rows };
    await savePreview();
  }
  setPreviewWanted(true);
  await reloadSiteData();
}
async function exitPreview() { setPreviewWanted(false); await reloadSiteData(); }
async function discardPreview() {
  if (!confirm('Throw away every change you made in the preview? The live site is not touched.')) return;
  state.ownerPrivate.preview = {};
  setPreviewWanted(false);
  try { await savePreview(); } catch (e) { return; }
  await reloadSiteData();
}
const PREVIEW_SETTING_NAMES = { about: 'About you', links: 'Contact links', colors: 'Filament colors', reviews: 'Customer reviews', emails: 'Email wording', vacation: 'Vacation mode', rules: 'Prices and rules',
  materialNote: 'Material note', howItWorks: 'How it works', designTerms: 'Custom design terms', galleryNote: 'Gallery note', siteText: 'Site wording', faq: 'FAQ', features: 'Show or hide', preorderTiming: 'Pre-order timing' };
// What would change on the live site.
function previewChanges() {
  const pv = previewData();
  if (!pv) return { settings: [], designs: [] };
  const cur = cleanSettings(pv.settings), base = cleanSettings(pv.base);
  const settings = Object.keys(PREVIEW_SETTING_NAMES).filter(k => JSON.stringify(cur[k]) !== JSON.stringify(base[k])).map(k => PREVIEW_SETTING_NAMES[k]);
  const baseRows = Object.fromEntries((pv.baseGallery || []).map(x => [x.id, x])), designs = [];
  const title = row => (row.data && row.data.title) || 'Untitled';
  pv.gallery.forEach(row => { const b = baseRows[row.id]; if (!b) designs.push({ title: title(row), kind: 'new' }); else if (JSON.stringify([row.published, row.data]) !== JSON.stringify([b.published, b.data])) designs.push({ title: title(row), kind: 'changed' }); });
  (pv.baseGallery || []).forEach(b => { if (!pv.gallery.some(x => x.id === b.id)) designs.push({ title: title(b), kind: 'removed' }); });
  return { settings, designs };
}
async function pushPreviewLive() {
  const pv = previewData(), ch = previewChanges();
  if (!pv) return;
  if (!ch.settings.length && !ch.designs.length) { alert('Nothing has changed in the preview yet.'); return; }
  if (!confirm(`Push the preview live? Customers will see these changes right away:\n\n${ch.settings.map(s => '• ' + s).concat(ch.designs.map(d => `• Design "${d.title}" (${d.kind})`)).join('\n')}`)) return;
  const btn = document.getElementById('preview-push');
  if (btn) { btn.disabled = true; btn.textContent = 'Pushing...'; }
  try {
    setPreviewWanted(false);   // writes below go to the live site
    await saveSettings(pv.settings, pv.base);
    const baseRows = Object.fromEntries((pv.baseGallery || []).map(x => [x.id, x]));
    for (const row of pv.gallery) {
      const b = baseRows[row.id];
      if (b && JSON.stringify([row.published, row.data]) === JSON.stringify([b.published, b.data])) continue;
      await supaFetch('/gallery_items', { method: 'POST', headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ id: row.id, published: row.published, sort_order: row.sort_order, data: row.data }) });
    }
    for (const b of pv.baseGallery || []) if (!pv.gallery.some(x => x.id === b.id)) await supaFetch(`/gallery_items?id=eq.${encodeURIComponent(b.id)}`, { method: 'DELETE' });
    state.ownerPrivate.preview = {};
    await saveOwnerPrivate('preview');
    state.previewJustPushed = true;
  } catch (e) {
    console.error('Push preview error:', e);
    setPreviewWanted(true);
    alert("Couldn't push the preview live. Nothing was lost; the preview is still here. If you were logged out, log in again and retry.");
    if (btn) { btn.disabled = false; btn.textContent = 'Push preview live'; }
    return;
  }
  await reloadSiteData();
}
// The bar across the top while preview mode is on.
function renderPreviewBar() {
  if (!previewActive()) return '';
  const n = previewChanges(), count = n.settings.length + n.designs.length;
  return `<div class="preview-bar" role="region" aria-label="Preview mode">
    <span><strong>PREVIEW</strong> You're seeing the site with your changes. Customers still see the live site. ${count ? `${count} change${count === 1 ? '' : 's'} waiting.` : 'No changes yet.'}</span>
    <span class="preview-bar-actions"><button type="button" class="btn-sm" onclick="pushPreviewLive()">Push preview live</button>
    <button type="button" class="btn-sm" onclick="setOwnerTab('preview')">Details</button></span></div>`;
}
function renderPreviewPage() {
  const has = !!previewData(), on = previewActive(), ch = previewChanges();
  const list = [...ch.settings.map(s => `<li>${esc(s)}</li>`), ...ch.designs.map(d => `<li>Design "${esc(d.title)}" (${esc(d.kind)})</li>`)];
  return `
    <div class="owner-page-header"><div class="section-header"><div><h2 class="section-title">Preview</h2>
      <div class="section-sub">Try changes and see them on the site before customers do</div></div></div></div>
    ${state.previewJustPushed ? `<div class="alert success" style="display:block;">The preview is live now. Customers see it.</div>` : ''}
    <div class="card" id="preview-card">
      <h3 class="card-title">${on ? 'Preview mode is on' : has ? 'You have a saved preview' : 'Start a preview'}</h3>
      <div class="field-help">${on
        ? 'Your changes to Settings and Designs are saved to the preview only. Use "Client view" (top right) to see the site the way customers will. Orders, emails and customers are never touched by the preview.'
        : 'A preview is a private copy of your site settings and designs. While it is on, every change you make there is saved to the preview, and customers keep seeing the live site until you push it live.'}</div>
      ${on ? `<div class="owner-order-summary-label" style="margin-top:12px;">Waiting to go live</div>${list.length ? `<ul class="preview-list">${list.join('')}</ul>` : '<div class="field-help">No changes yet. Edit something in Settings or Designs.</div>'}` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        ${on ? `<button type="button" class="btn-sm btn-primary" id="preview-push" onclick="pushPreviewLive()">Push preview live</button>
          <button type="button" class="btn-sm" onclick="showClientView()">See it as a customer</button>
          <button type="button" class="btn-sm" onclick="exitPreview()">Turn preview off (keep my changes)</button>
          <button type="button" class="btn-sm danger" onclick="discardPreview()">Throw away the preview</button>`
        : has ? `<button type="button" class="btn-sm btn-primary" id="preview-start" onclick="startPreview()">Turn preview on</button>
          <button type="button" class="btn-sm danger" onclick="discardPreview()">Throw away the preview</button>`
        : `<button type="button" class="btn-sm btn-primary" id="preview-start" onclick="startPreview()">Start a preview</button>`}
      </div>
      <div class="field-help" style="margin-top:10px;">Pushing live copies only what you changed. If you changed something on the live site meanwhile (like approving a review), it stays.</div>
    </div>`;
}

// ── PRE-ORDER STEP 1: NAME AND EMAIL ──
// A pre-order design asks for a name and email first; nothing else shows until they're given. The moment they
// continue, the lead is saved to the owner-readable request_drafts (the same table as unfinished requests), so
// anyone who walks away can be followed up (Designs page "People interested").
const LEAD_KEY = 'soloprint_preorder_lead';
function leadSaved() { try { return JSON.parse(localStorage.getItem(LEAD_KEY) || 'null'); } catch (e) { return null; } }
function leadForDraft(email) {
  const l = leadSaved();
  return l && l.email === String(email || '').trim().toLowerCase() ? { designs: (l.designs || []).slice(0, 12), at: l.at } : null;
}
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function preorderLeadOk() {
  const email = String(state.clientEmail || '').trim().toLowerCase(), l = leadSaved();
  return EMAIL_OK.test(email) && String(state.clientName || '').trim().length >= 2 && !!l && l.email === email;
}
function renderPreorderGate(g) {
  return `<div class="preorder-gate" id="preorder-gate">
    <h3 class="gate-title">Step 2: your name and email</h3>
    <div class="field-help">Pre-orders are first come, first served. The colors and options you picked above are saved with your place in line. Tell me who you are so I can hold it and follow up with you. I only use this to contact you about your pre-order.</div>
    <div class="field"><label for="preorder-name">Your name</label><input type="text" id="preorder-name" value="${esc(state.clientName || '')}" autocomplete="name" maxlength="120" /></div>
    <div class="field"><label for="preorder-email">Your email</label><input type="email" id="preorder-email" value="${esc(state.clientEmail || '')}" autocomplete="email" maxlength="200" /></div>
    <div class="alert error" id="preorder-gate-err" role="alert"></div>
    <button type="button" class="btn-sm btn-primary" id="preorder-continue" onclick="preorderContinue('${esc(g.id)}')">Continue to choose your options</button>
  </div>`;
}
// What the lead saves: the draft row for this email, keeping any request already started.
async function saveLead(lead) {
  const items = (state.draftItems || []).filter(it => hasModeContent(it) || Object.keys(it.modeDrafts || {}).length)
    .map(it => ({ ...cleanItem(it), mode: it.mode, printHours: cleanText(it.printHours, 6), printMinutes: cleanText(it.printMinutes, 6) }));
  await supaFetch('/rpc/save_request_draft', { method: 'POST', body: JSON.stringify({ p_email: lead.email, p_name: lead.name.slice(0, 120), p_data: { items, lead: { designs: lead.designs.slice(0, 12), at: lead.at } } }) });
}
async function preorderContinue(gid) {
  const name = String((document.getElementById('preorder-name') || {}).value || '').trim();
  const email = String((document.getElementById('preorder-email') || {}).value || '').trim();
  if (name.length < 2) { showAlert('preorder-gate-err', 'Please type your name.', 'error'); document.getElementById('preorder-name')?.focus(); return; }
  if (!EMAIL_OK.test(email)) { showAlert('preorder-gate-err', 'Please type a valid email, so I can reach you.', 'error'); document.getElementById('preorder-email')?.focus(); return; }
  const g = state.gallery.find(x => x.id === gid);
  const old = leadSaved(), same = old && old.email === email.toLowerCase();
  const designs = (same ? old.designs || [] : []).filter(d => d.id !== gid).concat(g ? [{ id: g.id, title: g.title, pick: preorderPickText(g), link: shareColorsQuery(g.id) }] : []);
  const lead = { email: email.toLowerCase(), name, designs, at: same && old.at ? old.at : new Date().toISOString() };
  state.clientName = name; state.clientEmail = email;
  try { localStorage.setItem(LEAD_KEY, JSON.stringify(lead)); } catch (e) { /* kept for this visit only */ }
  const btn = document.getElementById('preorder-continue');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
  // Saved right away, before they go on. If it fails they still continue, and it is retried with the next save.
  try { await saveLead(lead); } catch (e) { try { localStorage.setItem(LEAD_KEY, JSON.stringify({ ...lead, pending: true })); } catch (e2) { /* ignore */ } }
  render();
  document.getElementById('work-price')?.scrollIntoView({ block: 'center' });
  softNote('Thanks! Emails from me can land in spam, so check there and mark me "not spam".');
}
// The colors and options a customer picked on the pre-order page, in words (saved with their lead and shown to the owner).
function preorderPickText(g) {
  const o = designOpts(g.id), bits = [];
  { const colors = cmViewColors(g.id); if (colors && curParts(g).length) bits.push(cmDescribe(curParts(g), colors)); }
  const v = (g.versions || []).find(x => x.id === o.version); if (v) bits.push(v.name);
  return cleanText(bits.join(' · '), 240);
}
// Owner: people who gave their name and email on a pre-order and haven't ordered.
async function fetchLeads() {
  try { state.leads = await supaFetch('/request_drafts?select=email,name,data,updated_at&order=updated_at.desc') || []; }
  catch (e) { state.leads = []; }
  state.leadsLoaded = true;
}
function leadList() {
  const ordered = new Set((state.batches || []).map(b => String(b.clientEmail || '').trim().toLowerCase()));
  return (state.leads || []).filter(l => l && l.data && (l.data.lead || (l.data.items || []).some(it => it && it.preorder)) && !ordered.has(String(l.email || '').trim().toLowerCase()));
}
// A spreadsheet of everyone interested in a pre-order: people who left their name and email, and every pre-order request.
function preorderInterestRows() {
  const rows = [['Date', 'Name', 'Email', 'Design', 'Their choices', 'Status', 'Deposit paid', 'Place in line']];
  leadList().forEach(l => {
    const d = (l.data.lead && l.data.lead.designs) || [];
    rows.push([String((l.data.lead && l.data.lead.at) || l.updated_at || l.created_at || '').slice(0, 10), l.name || '', l.email || '', d.map(x => x.title).join(', ') || 'a pre-order', d.map(x => x.pick || '').filter(Boolean).join('; '), 'Interested, no request yet', '', '']);
  });
  state.batches.filter(b => (b.items || []).some(it => it.preorder === true)).forEach(b => {
    const its = (b.items || []).filter(it => it.preorder === true);
    const gid = (its[0] || {}).galleryId || '', place = queueTime(b) ? preorderQueue(gid).indexOf(b) + 1 : 0;
    rows.push([String(b.createdAt || '').slice(0, 10), b.clientName || '', b.clientEmail || '', its.map(it => it.name || 'Item').join(', '),
      its.map(it => [it.versionName, it.editionName, (it.designParts || []).filter(p => !p.optional || p.include).map(p => `${p.name}: ${cmColor(p.colorId).name}`).join(', ')].filter(Boolean).join(' · ')).filter(Boolean).join('; '),
      phaseLabel(b.phase || 'estimate'), queueTime(b) ? String(queueTime(b)).slice(0, 10) : '', place || '']);
  });
  return rows;
}
function downloadPreorderInterest() {
  const rows = preorderInterestRows();
  if (typeof XLSX === 'undefined') { softNote("The spreadsheet tool didn't load. Check your connection and try again."); return; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Pre-order interest');
  XLSX.writeFile(wb, `soloprint-preorder-interest-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
function renderPreorderLeads() {
  if (!state.leadsLoaded) { if (!state.leadsLoading) { state.leadsLoading = true; fetchLeads().then(() => { state.leadsLoading = false; render(); }); } return ''; }
  const list = leadList();
  if (!list.length) return '';
  return `<div class="card" id="preorder-leads">
    <h3 class="card-title">People interested (${list.length})</h3>
    <div class="field-help">They gave their name and email on a pre-order and haven't sent a request. Follow up with them.</div>
    <ul class="lead-list">${list.map(l => { const d = (l.data.lead && l.data.lead.designs) || [], started = (l.data.items || []).some(it => it && (it.name || it.notes));
      return `<li><strong>${esc(l.name || 'No name')}</strong> · <a href="mailto:${esc(l.email)}">${esc(l.email)}</a> · ${esc(d.map(x => x.title + (x.pick ? ' (' + x.pick + ')' : '')).join(', ') || 'a pre-order')}${started ? ' · started a request' : ''} · ${esc(new Date(l.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</li>`; }).join('')}</ul>
    <div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn-sm" id="leads-copy" onclick="copyLeadEmails()">Copy all emails</button>
      <button type="button" class="btn-sm" id="leads-email" onclick="openInterestEmail()">Email everyone interested</button>
      <button type="button" class="btn-sm" onclick="state.leadsLoaded = false; render();">Refresh</button></div>
  </div>`;
}
async function copyLeadEmails() {
  const text = leadList().map(l => l.email).join(', ');
  try { await navigator.clipboard.writeText(text); const b = document.getElementById('leads-copy'); if (b) { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy all emails'; }, 2000); } }
  catch (e) { prompt('Copy these emails:', text); }
}
// A lead that couldn't be saved is saved on the next page load.
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => {
  const l = leadSaved();
  if (l && l.pending && EMAIL_OK.test(l.email)) saveLead(l).then(() => { try { localStorage.setItem(LEAD_KEY, JSON.stringify({ ...l, pending: false })); } catch (e) { /* ignore */ } }).catch(() => {});
});

// Notes the owner asked to keep: added once to Help > My notes (never added again, even if deleted).
const SEEDED_NOTES = [];
async function seedWikiNotes() {
  if (!state.ownerPrivate || state.ownerPrivateError) return;
  const d = state.ownerPrivate.wiki || {}, done = Array.isArray(d.seeded) ? d.seeded : [];
  const todo = SEEDED_NOTES.filter(n => !done.includes(n.id));
  if (!todo.length) return;
  state.ownerPrivate = { ...state.ownerPrivate, wiki: { entries: todo.map(n => ({ id: n.id, title: n.title, text: n.text })).concat(ownerWikiNotes()), seeded: done.concat(todo.map(n => n.id)) } };
  try { await saveOwnerPrivate('wiki'); } catch (e) { /* tried again next time */ }
}

// ── Choose a design photo from customers' review photos (Designs form, next to Upload photos) ──
function reviewPhotoChoices() {
  const seen = new Set(), out = [];
  const add = (urls, who, note) => (urls || []).forEach(u => { if (u && !seen.has(u)) { seen.add(u); out.push({ url: u, who: who || 'A customer', note }); } });
  (state.settings.reviews || []).forEach(rv => add(rv.photos, rv.name, 'shown on the site'));
  (state.customerReviews || []).forEach(rv => add(rv.photos, rv.name, 'waiting for approval'));
  return out;
}
function toggleReviewPhotoPicker() {
  state.reviewPicker = !state.reviewPicker;
  if (state.reviewPicker && !state.customerReviews && !state.customerReviewsError && typeof loadCustomerReviews === 'function') loadCustomerReviews().then(() => render()).catch(() => {});
  render();
  document.getElementById('review-photo-open')?.focus();
}
function renderReviewPhotoPicker() {
  const list = reviewPhotoChoices(), have = parseImageLinks((state.galleryForm || {}).photos || '');
  return `<div class="review-photo-picker" id="review-photo-picker" role="group" aria-label="Review photos">
    <div class="field-help">Tap a photo to add it to this design (up to 5). Ask the customer first if you can use their picture.</div>
    ${list.length ? `<div class="review-photo-grid">${list.map((p, i) => `<button type="button" class="review-photo-choice" onclick="addReviewPhotoToDesign(${i})" ${have.includes(p.url) ? 'aria-pressed="true"' : 'aria-pressed="false"'} aria-label="Add the photo from ${esc(p.who)} to this design">
      <img src="${esc(p.url)}" alt="" loading="lazy" referrerpolicy="no-referrer" /><span>${esc(p.who)}${have.includes(p.url) ? ' (added)' : ''}</span></button>`).join('')}</div>`
      : '<div class="field-help">No review photos yet. Photos customers add to their reviews show up here.</div>'}
  </div>`;
}
function addReviewPhotoToDesign(i) {
  const p = reviewPhotoChoices()[i], f = state.galleryForm;
  if (!p || !f) return;
  const current = parseImageLinks(f.photos || '');
  if (current.includes(p.url)) return;
  if (current.length >= 5) { const s = document.getElementById('gallery-upload-status'); if (s) s.textContent = 'This design already has 5 photos.'; return; }
  f.photos = current.concat(p.url).join('\n');
  updateGalleryForm('photos', f.photos);
  render();
  const s = document.getElementById('gallery-upload-status');
  if (s) s.textContent = 'Added. Remember to save.';
  document.getElementById('review-photo-open')?.focus();
}

// ── SET-UPS: reuse any design (with its accessories and joining pack) for future items ──
// Saved in owner_private key `setups` ({ items: [{ id, name, note, at, designs: [rows], links }] }). A set-up is a
// copy of a design's options (parts, groups, versions, pre-order settings, prices...) without its photos unless
// asked; "Use" makes hidden copies you then fill in.
function savedSetups() { const d = (state.ownerPrivate && state.ownerPrivate.setups) || {}; return Array.isArray(d.items) ? d.items : []; }
async function writeSetups(items) {
  state.ownerPrivate = { ...(state.ownerPrivate || {}), setups: { items } };
  try { await saveOwnerPrivate('setups'); return true; }
  catch (e) { showAlert('setup-err', "Couldn't save. If you were logged out, log in again and retry.", 'error'); return false; }
}
function setupParts(g) {
  const pieces = [];
  if ((g.parts || []).length) pieces.push(`${g.parts.length} part${g.parts.length === 1 ? '' : 's'}`);
  if ((g.versions || []).length) pieces.push(`${g.versions.length} version${g.versions.length === 1 ? '' : 's'}`);
  if (g.preorder) pieces.push('pre-order');
  if (g.price > 0) pieces.push(`$${Number(g.price).toFixed(2)}`);
  return pieces;
}
function setupSummary(s) {
  const main = s.designs[s.links.main] || {}, d = main.data || {};
  const extra = s.designs.length - 1;
  const bits = setupParts({ parts: d.parts, versions: d.versions, preorder: d.preorder, price: d.price });
  return `${bits.join(', ') || 'a plain design'}${extra > 0 ? `, plus ${extra} linked design${extra === 1 ? '' : 's'} (accessories or joining pack)` : ''}`;
}
function openSetupSave(id) {
  state.setupSaveId = id;
  state.galleryFolds = { ...(state.galleryFolds || {}), 'Set-ups': true };
  render();
  const el = document.getElementById('setup-save-card');
  if (el) { el.scrollIntoView({ block: 'center' }); document.getElementById('setup-name')?.focus(); }
}
function renderSetups() {
  const saved = savedSetups(), designs = state.gallery.filter(g => !isAccessory(g));
  const pick = state.setupSaveId && designs.some(g => g.id === state.setupSaveId) ? state.setupSaveId : (designs[0] || {}).id;
  return `<div class="setups">
    <div class="field-help">A set-up is a design's options saved so you can start the next item from it, with no retyping. Save one from any design, then press <strong>Use</strong> to make a new hidden design with the same parts, groups, versions and pre-order settings.</div>
    <h4 class="setup-head">Start a new design from a set-up</h4>
    ${saved.length ? `<ul class="setup-list">${saved.map(s => `<li class="setup-item" id="setup-${esc(s.id)}">
      <div><strong>${esc(s.name)}</strong>${s.note ? ` <span class="field-help">${esc(s.note)}</span>` : ''}</div>
      <div class="field-help">Includes: ${esc(setupSummary(s))}</div>
      <div class="setup-use"><label for="setup-new-${esc(s.id)}" class="sr-only">Name for the new design</label>
        <input type="text" id="setup-new-${esc(s.id)}" maxlength="120" placeholder="Name of the new design" />
        <button type="button" class="btn-sm btn-primary" onclick="useSetup('${esc(s.id)}')">Use this set-up</button>
        <button type="button" class="btn-sm" onclick="renameSetup('${esc(s.id)}')">Rename</button>
        <button type="button" class="btn-sm danger" onclick="deleteSetup('${esc(s.id)}')">Delete</button></div></li>`).join('')}</ul>`
      : '<div class="field-help">No saved set-ups yet. Save one below, or tap "Save as set-up" on any design card.</div>'}
    <h4 class="setup-head">Save a design as a set-up</h4>
    <div class="card setup-save" id="setup-save-card">
      ${designs.length ? `<div class="field"><label for="setup-design">Design to save</label><select id="setup-design">${designs.map(g => `<option value="${esc(g.id)}" ${g.id === pick ? 'selected' : ''}>${esc(g.title || 'Untitled')}</option>`).join('')}</select></div>
      <div class="field"><label for="setup-name">Name for the set-up</label><input type="text" id="setup-name" maxlength="80" placeholder="e.g. Rack with accessories" /></div>
      <label class="special-order-check"><input type="checkbox" id="setup-photos" /> Also keep its photos</label>
      <div class="field-help">Its accessories and joining pack are saved with it.</div>
      <button type="button" class="btn-sm btn-primary" id="setup-save" onclick="saveSetup()">Save this set-up</button>`
      : '<div class="field-help">Add a design first, then you can save it as a set-up.</div>'}
      <div class="alert error" id="setup-err" role="alert"></div>
      <div class="alert success" id="setup-ok" role="status"></div>
    </div>
  </div>`;
}
async function saveSetup() {
  const id = (document.getElementById('setup-design') || {}).value, name = String((document.getElementById('setup-name') || {}).value || '').trim().slice(0, 80);
  const g = state.gallery.find(x => x.id === id);
  if (!g) { showAlert('setup-err', 'Pick a design first.', 'error'); return; }
  if (!name) { showAlert('setup-err', 'Give the set-up a name.', 'error'); document.getElementById('setup-name')?.focus(); return; }
  const photos = !!(document.getElementById('setup-photos') || {}).checked;
  const ids = [g.id].concat((g.accessories || []).filter(x => x !== g.id), g.packId && g.packId !== g.id && !(g.accessories || []).includes(g.packId) ? [g.packId] : []);
  const rows = ids.map(x => state.gallery.find(y => y.id === x)).filter(Boolean).map(x => {
    const row = galleryRowOf({ ...x, published: false });
    if (!photos) { row.data.photos = []; row.data.realPhotos = []; row.data.colorMap = null; row.data.parts = (row.data.parts || []).map(p => ({ ...p, photo: '' })); }
    return JSON.parse(JSON.stringify(row));
  });
  const order = rows.map(x => x.id);
  const links = { main: 0 };
  rows.forEach(x => { x.data.accessories = (x.data.accessories || []).map(a => order.indexOf(a)).filter(i => i >= 0); x.data.packId = order.indexOf(x.data.packId); });
  const next = [{ id: 's' + Date.now().toString(36), name, note: '', at: new Date().toISOString(), designs: rows, links }].concat(savedSetups()).slice(0, 40);
  if (await writeSetups(next)) { state.setupSaveId = ''; render(); showAlert('setup-ok', `Saved "${name}". It's under "Start a new design from a set-up".`, 'success'); }
}
async function useSetup(id) {
  const s = savedSetups().find(x => x.id === id);
  if (!s) return;
  const title = String((document.getElementById(`setup-new-${id}`) || {}).value || '').trim().slice(0, 120);
  if (!title) { alert('Type a name for the new design first.'); document.getElementById(`setup-new-${id}`)?.focus(); return; }
  const stamp = Date.now().toString(36), newIds = s.designs.map((d, i) => `g${stamp}${i}`);
  try {
    for (let i = 0; i < s.designs.length; i++) {
      const row = JSON.parse(JSON.stringify(s.designs[i])), d = row.data;
      d.accessories = (d.accessories || []).map(k => newIds[k]).filter(Boolean);
      d.packId = d.packId >= 0 && newIds[d.packId] ? newIds[d.packId] : '';
      const item = cleanGalleryItem({ id: newIds[i], published: false, sort_order: 0, created_at: new Date().toISOString(), data: { ...d, title: i === s.links.main ? title : d.title } });
      if (item) await writeGalleryItem(item);
    }
  } catch (e) { alert("Couldn't create the design. If you were logged out, log in again and retry."); return; }
  await loadGallery();
  render();
  alert(`Created "${title}"${s.designs.length > 1 ? ` and ${s.designs.length - 1} linked design${s.designs.length === 2 ? '' : 's'}` : ''}, hidden. Open it to add photos and details, then tap Show.`);
}
async function renameSetup(id) {
  const s = savedSetups().find(x => x.id === id);
  const name = s && prompt('New name for this set-up:', s.name);
  if (!s || !name || !name.trim()) return;
  if (await writeSetups(savedSetups().map(x => (x.id === id ? { ...x, name: name.trim().slice(0, 80) } : x)))) render();
}
async function deleteSetup(id) {
  const s = savedSetups().find(x => x.id === id);
  if (!s || !confirm(`Delete the set-up "${s.name}"? Designs already made from it are not affected.`)) return;
  if (await writeSetups(savedSetups().filter(x => x.id !== id))) render();
}

function renderGalleryPhotosField(f) {
  return `<div class="field" id="real-photos-field"><label>Real photos (the finished print, in real life)</label>
        <div class="field-help">Customers see these first. Upload up to 5, or paste image links. No real photos yet? The photos below are used instead.</div>
        <label class="btn-sm" style="display:inline-block;margin-bottom:8px;">Upload real photos
          <input type="file" id="real-photo-file" accept="image/*" multiple onchange="uploadGalleryPhotos(this.files, 'realPhotos'); this.value='';" style="display:none;" />
        </label>
        <span class="field-help" id="gallery-upload-status-realPhotos" style="margin-left:8px;"></span>
        <textarea id="gallery-realPhotos" placeholder="https://..." style="min-height:52px;" oninput="updateGalleryForm('realPhotos', this.value)">${esc(f.realPhotos || '')}</textarea>
        <div id="gallery-form-realPhotos">${renderPhotoLinks(parseImageLinks(f.realPhotos || ''))}</div>
      </div>
      <div class="field"><label>Photos</label>
        <div class="field-help">Upload up to 5 photos (they're resized and stored in your Supabase storage), or paste image links, one per line. The first photo is the main one. No photo here? The color ideas photo below is used instead.</div>
        <label class="btn-sm" style="display:inline-block;margin-bottom:8px;">Upload photos
          <input type="file" accept="image/*" multiple onchange="uploadGalleryPhotos(this.files); this.value='';" style="display:none;" />
        </label>
        <button type="button" class="btn-sm" id="review-photo-open" style="margin-bottom:8px;" aria-expanded="${state.reviewPicker ? 'true' : 'false'}" onclick="toggleReviewPhotoPicker()">Choose from review photos</button>
        <span class="field-help" id="gallery-upload-status" style="margin-left:8px;"></span>
        ${state.reviewPicker ? renderReviewPhotoPicker() : ''}
        <textarea id="gallery-photos" placeholder="https://..." style="min-height:52px;" oninput="updateGalleryForm('photos', this.value)">${esc(f.photos)}</textarea>
        <div id="gallery-form-photos">${renderPhotoLinks(parseImageLinks(f.photos))}</div>
      </div>`;
}

// ── ADD A DESIGN: a step-by-step wizard (Designs > Add a design) ──
// It fills the same form as the Designs page (state.galleryForm), one small step at a time, then saves it with
// saveGalleryItem. The new design starts hidden unless "Show it on the site now" is ticked.
// Steps depend on the answers: a pre-order adds its settings step, parts add the color-ideas step, and each
// optional extra is a yes/no question that opens its own form.
const WIZ_LABELS = { name: 'Name', photos: 'Photos', price: 'Price and time', parts: 'Parts and colors', colors: 'Color ideas', accessories: 'Accessories', versions: 'Versions', editions: 'Color editions', preorder: 'Pre-order settings', finish: 'Finish' };
function wizList(f) {
  const l = ['name', 'photos', 'price', 'parts'];
  if (f && wizHas('parts', f)) l.push('colors');
  l.push('accessories', 'versions', 'editions');
  if (f && f.preorder) l.push('preorder');
  l.push('finish');
  return l;
}
function wizHas(key, f) {
  const on = state.wiz && state.wiz.on && state.wiz.on[key];
  if (on !== undefined) return on;
  if (key === 'parts') return (f.parts || []).length > 0;
  if (key === 'accessories') return (f.accessories || []).length > 0;
  if (key === 'versions') return (f.versions || []).length > 0;
  if (key === 'editions') return (f.editions || []).length > 0;
  return false;
}
function wizAsk(key, yes) {
  const f = state.galleryForm; if (!f || !state.wiz) return;
  state.wiz.on = state.wiz.on || {};
  state.wiz.on[key] = !!yes;
  if (!yes) {
    if (key === 'parts') { f.parts = []; f.colorMap = null; }
    if (key === 'accessories') f.accessories = [];
    if (key === 'versions') { f.versions = []; f.packId = ''; }
    if (key === 'editions') { f.editions = []; f.contrast = []; }
  }
  render();
}
function wizPreorder(yes) { if (!state.galleryForm) return; state.galleryForm.preorder = !!yes; render(); }
function wizYesNo(key, question, help) {
  const f = state.galleryForm, yes = wizHas(key, f);
  return `<div class="wiz-ask" role="group" aria-label="${esc(question)}"><div class="wiz-q">${esc(question)}</div>${help ? `<div class="field-help">${esc(help)}</div>` : ''}
    <div class="wiz-yn"><button type="button" class="btn-sm ${yes ? 'btn-primary' : ''}" id="wiz-${key}-yes" aria-pressed="${yes}" onclick="wizAsk('${key}', true)">Yes</button>
    <button type="button" class="btn-sm ${!yes ? 'btn-primary' : ''}" id="wiz-${key}-no" aria-pressed="${!yes}" onclick="wizAsk('${key}', false)">No</button></div></div>`;
}
function startDesignWizard() {
  state.galleryForm = blankGalleryForm();
  state.galleryForm.published = false;
  state.galleryOpt = '';
  state.reviewPicker = false;
  state.wiz = { step: 'name', done: '', on: {} };
}
function wizGo(id) {
  const f = state.galleryForm;
  if (!state.wiz || !f) return;
  const list = wizList(f);
  if (typeof id === 'number') id = list[Math.max(0, Math.min(list.length - 1, id - 1))];
  if (id !== 'name' && !String(f.title || '').trim()) { state.wiz.step = 'name'; state.wiz.err = 'Give the design a name first.'; render(); document.getElementById('gallery-title')?.focus(); return; }
  state.wiz.err = ''; state.wiz.step = list.includes(id) ? id : 'name';
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function wizMove(d) {
  const list = wizList(state.galleryForm), i = list.indexOf(state.wiz.step);
  wizGo(list[Math.max(0, Math.min(list.length - 1, i + d))]);
}
async function wizCreate() {
  const f = state.galleryForm, title = f ? String(f.title || '').trim() : '';
  if (!f || !title) { wizGo('name'); return; }
  state.wiz.lastTitle = title;
  await saveGalleryItem();
  if (!state.galleryForm) { state.wiz = { step: 'done', done: title, on: {} }; render(); }
}
function wizNew() { startDesignWizard(); render(); }
function wizSteps(list) {
  const cur = list.indexOf(state.wiz.step);
  return `<ol class="wiz-steps" aria-label="Steps">${list.map((s, i) => `<li><button type="button" class="wiz-step ${cur === i ? 'active' : ''} ${cur > i ? 'done' : ''}" ${cur === i ? 'aria-current="step"' : ''} onclick="wizGo('${s}')"><span class="wiz-n">${i + 1}</span> ${esc(WIZ_LABELS[s])}</button></li>`).join('')}</ol>`;
}
function renderDesignWizard() {
  if (!state.wiz) startDesignWizard();
  const w = state.wiz;
  if (!state.galleryForm && w.step !== 'done') { w.done = w.lastTitle || 'The design'; w.step = 'done'; }   // saved: the form was cleared
  const head = `<div class="owner-page-header"><div class="section-header"><div><h2 class="section-title">Add a design</h2><div class="section-sub">Answer a few questions and your design is made. You can skip anything and fill it in later.</div></div></div></div>`;
  if (w.step === 'done') return `${head}<div class="card"><h3 class="card-title">Done</h3>
    <div class="alert success" style="display:block;">"${esc(w.done)}" is saved${state.gallery.find(g => g.title === w.done && g.published) ? ' and showing on the site' : ', hidden for now. Open it under Designs and tap Show when it is ready'}.</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;"><button type="button" class="btn-sm btn-primary" onclick="wizNew()">Add another design</button>
      <button type="button" class="btn-sm" onclick="setOwnerTab('gallery')">Go to Designs</button></div></div>`;
  const f = state.galleryForm, list = wizList(f);
  if (!list.includes(w.step)) w.step = 'name';
  const i = list.indexOf(w.step), last = i === list.length - 1;
  const nav = `<div class="wiz-nav">${i > 0 ? `<button type="button" class="btn-sm" id="wiz-back" onclick="wizMove(-1)">Back</button>` : ''}
    ${!last ? `<button type="button" class="btn-sm btn-primary" id="wiz-next" onclick="wizMove(1)">${i > 0 && w.step !== 'preorder' ? 'Next (you can skip this)' : 'Next'}</button>` : ''}</div>`;
  const s = w.step;
  let body = '';
  if (s === 'name') body = `<div class="field"><label for="gallery-title">Name of the design</label><input type="text" id="gallery-title" value="${esc(f.title)}" placeholder="Articulated dragon" oninput="updateGalleryForm('title', this.value); state.wiz.err = ''" /></div>
    <div class="field"><label for="gallery-desc">Write-up (optional)</label><textarea id="gallery-desc" style="min-height:96px;" placeholder="What it is, size, colors, the story..." oninput="updateGalleryForm('description', this.value)">${esc(f.description)}</textarea></div>
    <div class="wiz-ask" role="group" aria-label="Is this a pre-order?"><div class="wiz-q">Is this a pre-order?</div><div class="field-help">A new product that isn't ready yet. Choosing Yes adds a Pre-order settings step near the end.</div>
      <div class="wiz-yn"><button type="button" class="btn-sm ${f.preorder ? 'btn-primary' : ''}" id="wiz-preorder-yes" aria-pressed="${!!f.preorder}" onclick="wizPreorder(true)">Yes</button>
      <button type="button" class="btn-sm ${!f.preorder ? 'btn-primary' : ''}" id="wiz-preorder-no" aria-pressed="${!f.preorder}" onclick="wizPreorder(false)">No</button></div></div>
    ${w.err ? `<div class="alert error" style="display:block;" role="alert">${esc(w.err)}</div>` : ''}`;
  else if (s === 'photos') body = `${renderGalleryPhotosField(f)}
    <div class="field"><label for="gallery-videos">YouTube videos (optional)</label><textarea id="gallery-videos" placeholder="https://youtu.be/..." style="min-height:52px;" oninput="updateGalleryForm('videos', this.value)">${esc(f.videos || '')}</textarea><div class="field-help">One link per line. Videos play only on the design's own page.</div></div>`;
  else if (s === 'price') body = `<div class="gallery-form-grid">
      <div class="field"><label for="gallery-fil">Color</label><select id="gallery-fil" onchange="setGalleryFormColor(this.value)">${calcColorOptions(f.colorId || f.filType)}</select></div>
      <div class="field"><label for="gallery-hours">Hours</label><input type="number" id="gallery-hours" min="0" step="1" value="${esc(f.hours)}" placeholder="2" oninput="updateGalleryForm('hours', this.value)" /></div>
      <div class="field"><label for="gallery-mins">Minutes</label><input type="number" id="gallery-mins" min="0" max="59" step="1" value="${esc(f.minutes)}" placeholder="30" oninput="updateGalleryForm('minutes', this.value)" /></div>
      <div class="field"><label for="gallery-grams">Filament (g)</label><input type="number" id="gallery-grams" min="0" step="0.1" value="${esc(f.grams)}" placeholder="85.4" oninput="updateGalleryForm('grams', this.value)" /></div></div>
    <div class="field" style="max-width:260px;"><label for="gallery-price">Set price, $ each (optional)</label><input type="number" id="gallery-price" min="0" step="0.01" value="${esc(f.price || '')}" placeholder="Use the estimate" oninput="updateGalleryForm('price', this.value)" />
      <div class="field-help">Leave print time, grams and price blank to fill in later: customers see "Price confirmed in your quote".</div></div>
    <div class="price-preview-box" id="gallery-form-price">${renderGalleryFormPrice()}</div>`;
  else if (s === 'parts') body = `${wizYesNo('parts', 'Does it have several parts that customers color separately?', 'Say No for one color for the whole thing. Parts you group always share one color.')}${wizHas('parts', f) ? renderDesignPartsForm(f) : ''}`;
  else if (s === 'colors') body = `<div class="field-help" style="margin-bottom:6px;">Optional: upload a picture and match each colored area to a part. Customers then see ready-made color ideas and can pick their own colors on the picture.</div>${renderColorMapForm(f)}`;
  else if (s === 'accessories') body = `${wizYesNo('accessories', 'Does it have accessories?', 'Other designs customers can add when ordering this one.')}${wizHas('accessories', f) ? renderAccessoriesForm(f) : ''}`;
  else if (s === 'versions') body = `${wizYesNo('versions', 'Does it come in versions (for example single and double)?', 'Each version has its own count of the main item.')}${wizHas('versions', f) ? renderVersionsForm(f) : ''}`;
  else if (s === 'editions') body = `${wizYesNo('editions', 'Does it have color editions?', 'Editions merge color groups, for example a two-tone version.')}${wizHas('editions', f) ? renderEditionsForm(f) : ''}`;
  else if (s === 'preorder') body = `<div class="field-help" style="margin-bottom:6px;">Customers see the pre-order note and your terms, enter their name and email first, and pay in full by Venmo. Print dates and the shared pre-order wording are set in Settings > Prices &amp; rules and Settings > Wording &amp; FAQ.</div>${renderPreorderFormFields(f)}`;
  else body = `<ul class="wiz-summary">
      <li><strong>${esc(f.title || 'Untitled')}</strong>${f.preorder ? ' <span class="preorder-badge">Pre-order</span>' : ''}</li>
      <li>${parseImageLinks(f.photos).length} photo${parseImageLinks(f.photos).length === 1 ? '' : 's'}</li>
      <li>${esc(totalPrintMinutes(f.hours, f.minutes) ? fmtTime(totalPrintMinutes(f.hours, f.minutes)) : 'print time later')} · ${esc(f.grams ? f.grams + ' g' : 'grams later')} · ${esc(parseFloat(f.price) > 0 ? '$' + Number(f.price).toFixed(2) + ' set price' : 'price from the estimate')}</li>
      <li>${(f.parts || []).length ? `${f.parts.length} part${f.parts.length === 1 ? '' : 's'}` : 'one color'}${f.colorMap ? ' · color ideas' : ''}${(f.versions || []).length ? ` · ${f.versions.length} versions` : ''}${(f.accessories || []).length ? ` · ${f.accessories.length} accessories` : ''}${(f.editions || []).length ? ` · ${f.editions.length} editions` : ''}</li></ul>
    <label class="special-order-check"><input type="checkbox" id="wiz-publish" ${f.published ? 'checked' : ''} onchange="state.galleryForm.published = this.checked" /> Show it on the site now (leave unticked to keep it hidden while you finish it)</label>
    <div class="alert error" id="gallery-err" role="alert"></div>
    <button type="button" class="btn-sm btn-primary" id="gallery-save" onclick="wizCreate()">Create the design</button>`;
  return `${head}<div class="card" id="wizard">${wizSteps(list)}<h3 class="card-title">Step ${i + 1} of ${list.length}: ${esc(WIZ_LABELS[s])}</h3>${body}${nav}</div>`;
}

// Photos open in a pop-up on the page (never a new tab), everywhere on the site.
document.addEventListener('click', e => {
  if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const a = e.target.closest && e.target.closest('a[href]');
  const img = a && a.querySelector('img');
  if (!a || !img || a.closest('#photo-viewer') || a.classList.contains('broken') || !/^(https?:|\.?\/?previews\/|blob:|data:image)/i.test(a.getAttribute('href') || '')) return;
  if (a.target !== '_blank' && !a.classList.contains('photo-link') && !a.classList.contains('work-reel-photo')) return;
  e.preventDefault();
  openPhotoViewer(a.href, img.alt || 'Photo', img.alt || '');
});


// ══ OWNER EXTRAS: today list, version price check, low-stock notes, undo for saves, interest e-mail ══

// Orders page: one card with what to do today, in the order to do it.
function renderTodayCard() {
  const groups = [['Answer', 'Customer wrote'], ['Confirm', 'Confirm order'], ['Print', 'Print it'], ['Ship', 'Ship it'], ['New requests', 'New request']];
  const rows = {};
  state.batches.forEach(b => orderNeeds(b).filter(n => n[1] === 'red').forEach(n => { const g = groups.find(x => x[1] === n[0]); if (g) (rows[g[0]] = rows[g[0]] || []).push(b); }));
  const total = Object.values(rows).reduce((a, l) => a + l.length, 0);
  if (!total) return '';
  return `<div class="card today-card" id="today-list">
    <h3 class="card-title">Today: ${total} thing${total === 1 ? '' : 's'} to do</h3>
    <div class="today-groups">${groups.filter(g => rows[g[0]]).map(g => `<div class="today-group"><h4 class="sub-title" style="margin-top:0;padding-top:0;border:0;">${esc(g[0])} (${rows[g[0]].length})</h4>
      <ul class="lead-list">${rows[g[0]].slice(0, 8).map(b => `<li><button type="button" class="btn-link" onclick="focusOwnerOrder('${esc(b.id)}')">${esc(b.clientName || 'A customer')}</button> · ${esc(orderTitle(b))}</li>`).join('')}${rows[g[0]].length > 8 ? `<li class="field-help">and ${rows[g[0]].length - 8} more</li>` : ''}</ul></div>`).join('')}</div>
  </div>`;
}

// Version tab: what a customer would pay for this version in the starting colors, and with a different color on every part.
function versionPriceCheck(f) {
  const v = f.versions && f.versions[f.tab];
  if (!v) return '';
  const parts = cleanDesignParts(f.parts), vers = cleanVersions(f.versions, parts);
  const vi = vers.find(x => x.id === v.id);
  if (!vi) return '';
  if (parts.length) vi.parts = parts;
  const g = { id: f.id || 'x', title: f.title, price: parseFloat(f.price) || 0, minutes: totalPrintMinutes(f.hours, f.minutes), filType: f.filType, colorId: f.colorId || '', parts,
    grams: parseFloat(f.grams) || (f._main ? f._main.parts : f.parts || []).filter(p => !p.optional).reduce((s, p) => s + (Number(p.grams) || 0), 0) || null, photos: [], versions: vers };
  const opts = { include: {}, logo: false, version: v.id, edition: '', acc: {}, skipMain: false };
  let a = null, b = null;
  try {
    a = designEstimate(g, null, opts);
    const choices = partColorChoices(), colors = {};
    parts.filter(p => !p.optional).forEach((p, i) => { if (choices.length) colors[p.id] = choices[i % choices.length].key; });
    b = designEstimate(g, colors, opts);
  } catch (e) { /* shown as no price */ }
  if (a === null) return `<div class="price-preview-box" id="ver-price-check"><div class="field-help">Price check: ${v.tbd ? 'this version says "Price confirmed in the quote".' : 'enter print time and grams (on the Original tab) or a set price to see what customers pay for this version.'}</div></div>`;
  return `<div class="price-preview-box" id="ver-price-check"><strong>Price check for ${esc(v.name || 'this version')}</strong>
    <div>Starting colors: <span class="price-big" style="font-size:1.2em;">$${a.toFixed(2)}</span>${b !== null && Math.abs(b - a) > 0.004 ? ` · a different color on every part: <strong>$${b.toFixed(2)}</strong>` : ''}</div>
    <div class="field-help">Per ${(Number(v.count) || 1) > 1 ? `set of ${Number(v.count)} main items` : 'item'}, before add-ons, accessories and shipping.</div></div>`;
}

// Low filament: a bell note for each color running low, and which designs use it.
function lowStockNotifications() {
  const at = state.lowStockAt || (state.lowStockAt = new Date().toISOString());
  return lowStockColors().map(c => ({ id: `low-${c.id}-${stockFor(c.id).grams <= 0 ? 'out' : 'low'}`, batchId: '', at,
    title: `Running low: ${c.name}`, body: `${Math.max(0, stockFor(c.id).grams).toFixed(0)} g left${stockFor(c.id).grams <= 0 ? ', hidden from customers' : ''}. Tap to update stock.` }));
}
function designColorIds(g) {
  const ids = new Set();
  if (g.colorId) ids.add(g.colorId);
  (g.parts || []).forEach(p => { if (p.defaultColor) ids.add(p.defaultColor); });
  return ids;
}
function lowStockDesignNote(g) {
  const low = lowStockColors().filter(c => designColorIds(g).has(c.id));
  return low.length ? ` <span class="badge low-badge" title="Running low on this color">Low on ${esc(low.map(c => c.name).join(', '))}</span>` : '';
}

// Undo for design saves: the last few saved versions of each design, kept on this device.
const DESIGN_HISTORY_KEY = 'soloprint_design_history_v1';
function designHistory() { try { return JSON.parse(localStorage.getItem(DESIGN_HISTORY_KEY) || '{}') || {}; } catch (e) { return {}; } }
function pushDesignHistory(g) {
  if (!g) return;
  try {
    const all = designHistory(), list = all[g.id] || [];
    const row = galleryRowOf(g);
    if (list[0] && JSON.stringify(list[0].row) === JSON.stringify(row)) return;
    all[g.id] = [{ at: new Date().toISOString(), row }].concat(list).slice(0, 5);
    localStorage.setItem(DESIGN_HISTORY_KEY, JSON.stringify(all));
  } catch (e) { /* kept only when there is room */ }
}
function renderDesignHistory(f) {
  const list = designHistory()[f.id] || [];
  if (!list.length) return '';
  return `<details class="design-history" id="design-history"><summary>Put back an earlier save (${list.length})</summary>
    <div class="field-help">Each time you save, the design as it was before is kept on this device. Pick one to put back; what you have now is kept too, so you can undo the undo.</div>
    <ul class="lead-list">${list.map((h, k) => `<li>${esc(fmtShort(h.at))} · ${esc((h.row.data && h.row.data.title) || 'Untitled')} <button type="button" class="btn-sm" id="history-put-${k}" onclick="restoreDesignSave(${k})">Put back</button></li>`).join('')}</ul></details>`;
}
async function restoreDesignSave(k) {
  const f = state.galleryForm, cur = f && state.gallery.find(x => x.id === f.id);
  const h = (designHistory()[f && f.id] || [])[k];
  if (!h || !cur) return;
  if (!confirm('Put back this earlier save? Your current version is kept so you can undo this.')) return;
  pushDesignHistory(cur);
  try { await writeGalleryItem(cleanGalleryItem({ ...h.row, id: cur.id })); }
  catch (e) { softNote("Couldn't put it back. Check you're logged in."); return; }
  await loadGallery();
  editGalleryItem(cur.id);
  softNote('Put back. Your earlier version is kept in the list too.');
}

// People interested: write to all of them at once from your own email app (nothing is sent by the site).
function openInterestEmail() {
  const list = leadList().filter(l => EMAIL_OK.test(String(l.email || '')));
  if (!list.length) { softNote('Nobody to write to yet.'); return; }
  const names = [...new Set(list.flatMap(l => ((l.data.lead && l.data.lead.designs) || []).map(d => d.title)).filter(Boolean))];
  const subject = names.length === 1 ? `An update on the ${names[0]}` : 'An update on your pre-order';
  const body = `Hi,\\n\\nThanks for your interest${names.length === 1 ? ` in the ${names[0]}` : ''}. Here is where things stand: \\n\\n\\n\\nIf you still want one, you can request it here: ${location.origin}\\n\\nThanks,\\n`.replace(/\\n/g, '\n');
  closeInterestEmail();
  const box = document.createElement('div');
  box.id = 'interest-email'; box.className = 'modal-backdrop mail-modal'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Email everyone interested');
  box.innerHTML = `<div class="modal-card"><h3 class="card-title">Email ${list.length} interested ${list.length === 1 ? 'person' : 'people'}</h3>
    <div class="field-help">This opens your email app with everyone in the hidden (Bcc) line, so they don't see each other. Change the text first if you like. Nobody who already requested is included.</div>
    <div class="field"><label for="ie-subject">Subject</label><input type="text" id="ie-subject" value="${esc(subject)}" maxlength="150" /></div>
    <div class="field"><label for="ie-body">Message</label><textarea id="ie-body" class="autogrow" style="min-height:140px;">${esc(body)}</textarea></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn-sm" id="ie-open">Open in my email app</button><button type="button" class="btn-sm" onclick="closeInterestEmail()">Cancel</button></div></div>`;
  document.body.appendChild(box);
  document.getElementById('ie-open').onclick = () => {
    const bcc = list.map(l => l.email).join(','), sub = document.getElementById('ie-subject').value, msg = document.getElementById('ie-body').value;
    location.href = `mailto:?bcc=${encodeURIComponent(bcc)}&subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(msg)}`;
    closeInterestEmail();
  };
  document.getElementById('ie-subject').focus();
}
function closeInterestEmail() { document.getElementById('interest-email')?.remove(); }


// ══ CUSTOMER EXTRAS: share colors, compare versions, remembered pre-order choices, "tell me when it's back" ══

// A link to the colors on show: ?design=<name>&v=<version>&c=part:color,part:color
// Just the "?design=...&v=...&c=..." part (the email script adds the site address).
function shareColorsQuery(id) { try { return new URL(shareColorsLink(id)).search; } catch (e) { return ''; } }
let leadLinkTimer = null;
// Their picks changed: keep the link saved with their pre-order note up to date (a few seconds after they stop).
function refreshLeadLink(id) {
  const l = leadSaved();
  if (!l || !EMAIL_OK.test(l.email || '') || !(l.designs || []).some(d => d.id === id)) return;
  clearTimeout(leadLinkTimer);
  leadLinkTimer = setTimeout(async () => {
    const cur = leadSaved(), g = state.gallery.find(x => x.id === id);
    if (!cur || !g) return;
    const next = { ...cur, designs: cur.designs.map(d => d.id === id ? { ...d, pick: preorderPickText(g), link: shareColorsQuery(id) } : d) };
    try { localStorage.setItem(LEAD_KEY, JSON.stringify(next)); await saveLead(next); } catch (e) { /* tried again on the next change */ }
  }, 4000);
}
function shareColorsLink(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g) return '';
  const colors = cmViewColors(id) || {}, o = designOpts(id);
  const c = Object.entries(colors).map(([p, k]) => `${p}:${k}`).join(',');
  return `${designLink(id)}${o.version ? `&v=${encodeURIComponent(o.version)}` : ''}${c ? `&c=${encodeURIComponent(c)}` : ''}`;
}
async function copyShareColors(id) {
  const url = shareColorsLink(id);
  try { await navigator.clipboard.writeText(url); softNote('Link copied. Anyone who opens it sees these colors.'); }
  catch (e) { prompt('Copy this link to share these colors:', url); }
}
// On a design page opened from such a link, the colors and version are picked once.
function applyShareParams(g) {
  state.sharedApplied = state.sharedApplied || {};
  if (state.sharedApplied[g.id]) return;
  state.sharedApplied[g.id] = true;
  const q = new URLSearchParams(location.search), c = q.get('c'), v = q.get('v');
  if (!c && !v) return;
  if (v && (g.versions || []).some(x => x.id === v)) designOpts(g.id).version = v;
  if (c) {
    const parts = curParts(g), keys = partColorChoices(g.id).map(x => x.key), own = {};
    c.split(',').slice(0, 30).forEach(pair => { const [p, k] = pair.split(':'); if (parts.some(x => x.id === p) && keys.includes(k)) own[p] = k; });
    if (Object.keys(own).length) { state.cmView = state.cmView || {}; state.cmView[g.id] = { pick: 'own', own: { ...cmPartColors(parts, {}, partColorChoices(g.id)), ...own } }; }
  }
  try { const u = new URL(location.href); u.searchParams.delete('c'); u.searchParams.delete('v'); history.replaceState(history.state, '', u); } catch (e) { /* ignore */ }
}

// Pre-order choices stay on this device, so coming back later shows what they picked.
const PREORDER_PICKS_KEY = 'soloprint_preorder_picks_v1';
function preorderPicksAll() { try { return JSON.parse(localStorage.getItem(PREORDER_PICKS_KEY) || '{}') || {}; } catch (e) { return {}; } }
function savePreorderPicks(id) {
  const g = state.gallery.find(x => x.id === id);
  if (!g || !g.preorder) return;
  const o = designOpts(id), v = (state.cmView || {})[id];
  try {
    const all = preorderPicksAll();
    all[id] = { version: o.version, edition: o.edition, side: o.side || '', include: o.include, logo: !!o.logo, acc: o.acc, pick: v ? v.pick : '', own: v ? v.own : {}, at: Date.now() };
    const keep = Object.entries(all).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 12);
    localStorage.setItem(PREORDER_PICKS_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch (e) { /* kept only when there is room */ }
  refreshLeadLink(id);
}
function restorePreorderPicks(g) {
  state.picksRestored = state.picksRestored || {};
  if (!g.preorder || state.picksRestored[g.id] || (state.designOpts || {})[g.id]) return;
  state.picksRestored[g.id] = true;
  const p = preorderPicksAll()[g.id];
  if (!p) return;
  const o = designOpts(g.id);
  if ((g.versions || []).some(x => x.id === p.version)) o.version = p.version;
  if ((g.editions || []).some(x => x.id === p.edition)) o.edition = p.edition;
  o.side = p.side || ''; o.include = p.include || {}; o.logo = !!p.logo; o.acc = p.acc || {};
  const keys = partColorChoices(g.id).map(x => x.key);
  if (p.pick === 'own' && p.own && Object.values(p.own).every(k => keys.includes(k))) { state.cmView = state.cmView || {}; state.cmView[g.id] = { pick: 'own', own: p.own }; }
  else if (p.pick) { state.cmView = state.cmView || {}; state.cmView[g.id] = { pick: p.pick, own: p.own || {} }; }
}

// Versions side by side (only when a design has two or more).
function renderVersionCompare(g) {
  const vs = g.versions || [];
  if (vs.length < 2) return '';
  const base = designOpts(g.id);
  const rows = vs.map(v => {
    const price = designEstimate(g, null, { ...base, include: {}, version: v.id, acc: {}, skipMain: false });
    const parts = curParts(g, v.id), acc = (Array.isArray(v.accessories) ? v.accessories : (g.accessories || [])).map(id => state.gallery.find(x => x.id === id && x.published)).filter(Boolean);
    return `<tr><th scope="row">${esc(v.name)}</th><td>${esc(v.count || 1)}</td><td>${price !== null ? '$' + price.toFixed(2) : 'In your quote'}</td><td>${parts.filter(p => !p.optional).length || 'one color'}</td><td>${acc.length ? esc(acc.map(a => a.title).join(', ')) : 'none'}</td></tr>`;
  }).join('');
  return `<details class="version-compare" id="version-compare"><summary>Compare versions</summary>
    <div class="table-scroll"><table class="compare-table"><thead><tr><th scope="col">Version</th><th scope="col">Main items</th><th scope="col">Price from</th><th scope="col">Color areas</th><th scope="col">Accessories</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

// Colors that are out of stock: "tell me when it's back" (saved as a note for the owner, like a pre-order lead).
function soldOutColorsFor(g) {
  const rel = new Set(designColorIds(g));
  curParts(g).forEach(p => (p.allowed || []).forEach(k => rel.add(k)));
  const all = state.settings.colors.filter(c => c.outOfStock);
  return (rel.size ? all.filter(c => rel.has(c.id)) : all).slice(0, 4);
}
function renderSoldOutNotes(g) {
  if (state.ownerUnlocked && state.view === 'owner') return '';
  const list = soldOutColorsFor(g);
  if (!list.length) return '';
  const asking = state.notifyFor && state.notifyFor.gid === g.id ? state.notifyFor : null;
  const l = leadSaved();
  return `<div class="soldout-note" id="soldout-note"><div class="field-help">Out of stock for now: ${list.map(c => esc(c.name)).join(', ')}.</div>
    ${asking ? `<div class="field-help">We'll email you when <strong>${esc(cmColor(asking.colorId).name)}</strong> is back.</div>
      <div class="row2"><div class="field"><label for="notify-name">Your name</label><input type="text" id="notify-name" maxlength="120" value="${esc(state.clientName || (l && l.name) || '')}" autocomplete="name" /></div>
      <div class="field"><label for="notify-email">Your email</label><input type="email" id="notify-email" maxlength="200" value="${esc(state.clientEmail || (l && l.email) || '')}" autocomplete="email" /></div></div>
      <div class="alert error" id="notify-err" role="alert"></div>
      <button type="button" class="btn-sm" id="notify-send" onclick="sendNotifyColor()">Tell me when it's back</button> <button type="button" class="btn-sm" onclick="state.notifyFor = null; refreshDesignPrice('${esc(g.id)}', '')">Cancel</button>`
    : list.map(c => `<button type="button" class="btn-sm" id="notify-${esc(c.id)}" onclick="askNotifyColor('${esc(g.id)}', '${esc(c.id)}')">Tell me when ${esc(c.name)} is back</button>`).join(' ')}</div>`;
}
function askNotifyColor(gid, colorId) { state.notifyFor = { gid, colorId }; refreshDesignPrice(gid, ''); document.getElementById('notify-email')?.focus(); }
async function sendNotifyColor() {
  const a = state.notifyFor; if (!a) return;
  const name = String((document.getElementById('notify-name') || {}).value || '').trim(), email = String((document.getElementById('notify-email') || {}).value || '').trim();
  if (name.length < 2) { showAlert('notify-err', 'Please type your name.', 'error'); return; }
  if (!EMAIL_OK.test(email)) { showAlert('notify-err', 'Please type a valid email.', 'error'); return; }
  const g = state.gallery.find(x => x.id === a.gid);
  const old = leadSaved(), same = old && old.email === email.toLowerCase();
  const entry = { id: `n-${a.gid}-${a.colorId}`.slice(0, 80), title: g ? g.title : 'A design', pick: `Tell me when ${cmColor(a.colorId).name} is back` };
  const designs = (same ? old.designs || [] : []).filter(d => d.id !== entry.id).concat([entry]);
  const lead = { email: email.toLowerCase(), name, designs, at: same && old.at ? old.at : new Date().toISOString() };
  state.clientName = name; state.clientEmail = email;
  try { localStorage.setItem(LEAD_KEY, JSON.stringify(lead)); } catch (e) { /* ignore */ }
  try { await saveLead(lead); } catch (e) { try { localStorage.setItem(LEAD_KEY, JSON.stringify({ ...lead, pending: true })); } catch (e2) { /* ignore */ } }
  state.notifyFor = null;
  refreshDesignPrice(a.gid, '');
  softNote("Got it. I'll email you when it's back. Emails from me can land in spam, so check there and mark me \"not spam\".");
}

function blankGalleryItemFor(g) { return { ...blankItem(), ...galleryItemFields(g), mode: 'gallery' }; }


// ══ PRE-ORDER EXTRAS: check your pre-order, gift option, owner dashboard and deposit reminders ══

function cleanGift(g) {
  if (!g || !g.on) return undefined;
  return { on: true, name: cleanText(g.name, 120).trim(), note: cleanText(g.note, 500).trim() };
}
function giftState() { return state.gift || (state.gift = { on: false, name: '', note: '' }); }
// Request form: is this a gift? (a name and a message for the card or note in the box)
function renderGiftCard() {
  const g = giftState();
  return `<div class="gift-card" id="gift-card">
    <label class="special-order-check"><input type="checkbox" id="gift-on" ${g.on ? 'checked' : ''} onchange="setGift('on', this.checked); render(); document.getElementById('gift-name')?.focus();" /> <strong>This is a gift</strong></label>
    ${g.on ? `<div class="row2"><div class="field"><label for="gift-name">Who is it for?</label><input type="text" id="gift-name" maxlength="120" value="${esc(g.name)}" oninput="setGift('name', this.value)" placeholder="Their name" /></div>
      <div class="field"><label for="gift-note">Message for a card or note in the box (optional)</label><textarea id="gift-note" maxlength="500" oninput="setGift('note', this.value)" style="min-height:64px;">${esc(g.note)}</textarea></div></div>
      <div class="field-help">Who it is for and your message are saved with your order. Need it shipped to someone else? Say where in an item's notes, or message me after you send this.</div>` : ''}
  </div>`;
}
function setGift(key, value) { giftState()[key] = key === 'on' ? !!value : String(value); }
function giftLine(b) {
  const g = b && b.gift;
  return g && g.on ? `Gift${g.name ? ` for ${g.name}` : ''}${g.note ? `: "${g.note}"` : ''}` : '';
}

// Request form, pre-orders only: everything in one place before they send it.
function renderPreorderSummary() {
  const items = (state.draftItems || []).filter(it => it.preorder === true || (it.accessoryFor || it.packFor));
  if (!items.some(it => it.preorder === true)) return '';
  const rows = items.filter(it => String(it.name || '').trim()).map(it => {
    const qty = Math.max(1, Number(it.qty) || 1);
    let each = null;
    try {
      if (fixedPrice(it) !== null) each = calcPerPrint(0, 0, it);
      else { const mins = Number(it.knownMinutes) || totalPrintMinutes(it.printHours, it.printMinutes); if (mins && Number(it.grams) > 0) each = calcPerPrint(mins, it.grams, it); }
    } catch (e) { each = null; }
    const parts = (it.designParts || []).filter(p => !p.optional || p.include);
    const colors = parts.length ? cmDescribe(parts, Object.fromEntries(parts.map(p => [p.id, p.colorId]))) : (it.color ? `Color: ${it.color}` : '');
    return { it, qty, each, line: [it.versionName, it.editionName, colors, (it.designParts || []).filter(p => p.optional && p.include).map(p => `+ ${p.name}`).join(', ')].filter(Boolean).join(' · ') };
  });
  if (!rows.length) return '';
  const known = rows.every(r => r.each !== null), total = rows.reduce((s, r) => s + (r.each || 0) * r.qty, 0);
  const pct = Number(currentRules().depositPercent) || 0, deposit = Math.round(total * pct) / 100;
  const units = preorderUnits({ items: rows.map(r => r.it) });
  const g = giftState();
  return `<div class="preorder-summary" id="preorder-summary">
    <h4 class="sub-title" style="margin-top:0;padding-top:0;border:0;">Check your pre-order</h4>
    <ul class="summary-list">${rows.map(r => `<li><div class="summary-pic">${cmRequestPreview(r.it)}</div><div><strong>${esc(r.it.name)}</strong> × ${r.qty}${r.line ? `<div class="field-help">${esc(r.line)}</div>` : ''}<div>${r.each !== null ? `$${(r.each * r.qty).toFixed(2)}` : 'Price confirmed in your quote'}</div></div></li>`).join('')}</ul>
    <div class="summary-total">${known ? `Estimated total: <strong>$${total.toFixed(2)}</strong>${pct > 0 ? ` · deposit about <strong>$${deposit.toFixed(2)}</strong> (${pct}%) after I confirm your quote` : ''}` : 'The total is confirmed in your quote.'}</div>
    <div class="field-help">${esc(preorderEstimateText(units, state.settings))}</div>
    ${g.on ? `<div class="field-help">${esc(giftLine({ gift: g }))}</div>` : ''}
    <div class="field-help preorder-ship-tip">${esc(t('preorderShipTip'))}</div>
  </div>`;
}

// Owner: Designs > "Pre-order dashboard": where each pre-order stands, what it needs, and who still owes a deposit.
function preorderDashboardRows() {
  const designs = state.gallery.filter(g => g.preorder), rows = [];
  const all = state.batches.filter(b => (b.phase || 'estimate') !== 'delivered' && orderIsPreorder(b));
  const forDesign = g => all.filter(b => (b.items || []).some(it => it.preorder === true && it.galleryId === g.id));
  const mk = (title, id, orders) => {
    const items = orders.flatMap(b => (b.items || []).filter(it => it.preorder === true && (!id || it.galleryId === id)).map(it => ({ it, b })));
    const units = items.reduce((s, x) => s + Math.max(1, Number(x.it.qty) || 1) * Math.max(1, Number(x.it.versionCount) || 1), 0);
    const paid = orders.filter(b => queueTime(b));
    const mins = items.reduce((s, x) => s + (Number(x.it.knownMinutes || x.it.minutes) || 0) * Math.max(1, Number(x.it.qty) || 1), 0);
    const grams = {};
    orders.forEach(b => Object.entries(orderColorGrams(b)).forEach(([c, gm]) => { grams[c] = (grams[c] || 0) + gm; }));
    const interested = id ? leadList().filter(l => ((l.data.lead && l.data.lead.designs) || []).some(d => d.id === id)).length : 0;
    const waiting = orders.filter(b => b.phase === 'order_received' && !queueTime(b) && b.paymentStatus !== 'payment_recieved');
    return { title, id, orders, paid, waiting, units, mins, grams, interested };
  };
  designs.forEach(g => rows.push(mk(g.title || 'Untitled', g.id, forDesign(g))));
  const rest = all.filter(b => !designs.some(g => forDesign(g).includes(b)));
  if (rest.length) rows.push(mk('Other pre-orders', '', rest));
  return rows;
}
function renderPreorderDashboard() {
  const rows = preorderDashboardRows();
  if (!rows.length) return '';
  return `<div class="card" id="preorder-dashboard">
    <h3 class="card-title">Pre-order dashboard</h3>
    <div class="field-help">Every pre-order is kept: nothing here limits how many you take. This shows what it adds up to, so you can see how long it will take and what to buy.</div>
    ${rows.map(r => {
      const need = Object.entries(r.grams).map(([c, gm]) => { const st = stockFor(c), short = st ? gm - st.grams : 0; return `<li>${esc(cmColor(c).name)}: ${gm.toFixed(0)} g${st ? ` (on hand ${Math.max(0, st.grams).toFixed(0)} g${short > 0 ? `, <strong>short ${short.toFixed(0)} g</strong>` : ''})` : ''}</li>`; }).join('');
      return `<div class="dash-design"><h4 class="preorder-design">${esc(r.title)}</h4>
        <div class="dash-stats"><span><strong>${r.interested}</strong> interested</span><span><strong>${r.orders.length}</strong> requests</span><span><strong>${r.paid.length}</strong> deposits paid</span><span><strong>${r.waiting.length}</strong> waiting on a deposit</span><span><strong>${r.units}</strong> to make</span>${r.mins ? `<span><strong>${esc(fmtTime(r.mins))}</strong> of printing</span>` : ''}</div>
        ${r.units ? `<div class="field-help">${esc(preorderEstimateText(r.units, state.settings))}</div>` : ''}
        ${need ? `<div class="field-help">Filament these need:</div><ul class="lead-list">${need}</ul>` : ''}
        ${r.waiting.length ? `<div class="field-help">Waiting on a deposit:</div><ul class="lead-list">${r.waiting.map(b => `<li>${esc(b.clientName || 'A customer')} · ${esc(orderTitle(b))} ${hasEmailAddress(b) ? `<button type="button" class="btn-sm" id="remind-${esc(b.id)}" onclick="askSendEmail('${esc(b.id)}', 'confirmed')">Remind about the deposit</button>` : ''} <button type="button" class="btn-link" onclick="focusOwnerOrder('${esc(b.id)}')">Open</button></li>`).join('')}</ul>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}


// ══ CUSTOMER PHOTOS (shared by customers, shown only after the owner approves) ══
const PHOTO_ONLY_TEXT = 'Photo shared by a customer.';
// Design page: approved photos of finished prints from customers.
function renderCustomerPhotos(g) {
  const list = (state.settings.customerPhotos || []).filter(p => p.designId === g.id && (p.photos || []).length);
  if (!list.length || !featureOn('reviews')) return '';
  const urls = list.flatMap(p => p.photos.map(u => ({ u, who: p.name })));
  return `<div class="card customer-photos" id="customer-photos"><h3 class="card-title">Photos from customers</h3>
    <div class="photo-strip">${urls.map((x, n) => `<a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer" class="photo-link"><img src="${esc(x.u)}" alt="Photo from ${esc(x.who || 'a customer')} of their ${esc(g.title)}" loading="lazy" referrerpolicy="no-referrer" /></a>`).join('')}</div></div>`;
}
// A delivered order: share a photo of the print (no rating needed; the owner approves it first).
function openPhotoShare(id) {
  state.reviewFor = { id, sent: false, focus: true, photoOnly: true };
  render();
  document.getElementById('review-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}


// ══ START HERE, IDEAS COMING SOON, AND THE OWNER'S INBOX ══

// Home page: three clear ways in (hidden once they have started a request).
function renderStartHere() {
  const items = state.draftItems || [];
  const untouched = items.length === 1 && !items[0].mode && !String(items[0].name || items[0].notes || items[0].link || '').trim();
  if (!featureOn('startHere') || !untouched || state.resumedDraft) return '';
  const opt = (id, title, sub, icon, go) => `<button type="button" class="mode-option" id="start-${id}" onclick="${go}"><span class="mode-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span><span><span class="mode-title">${esc(title)}</span><span class="mode-sub">${esc(sub)}</span></span></button>`;
  return `<div class="card start-here" id="start-here"><h2 class="card-title">${esc(t('startTitle'))}</h2>
    <div class="mode-options">
      ${opt('designs', t('startDesigns'), t('startDesignsSub'), '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>', "setTab('gallery')")}
      ${opt('idea', t('startIdea'), t('startIdeaSub'), '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>', "startHere('idea')")}
      ${opt('part', t('startPart'), t('startPartSub'), '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.1-.6-.6-2.1z"/>', "startHere('part')")}
    </div></div>`;
}
// "Not seeing it?" under the Shop: a link, an idea or a custom part (opens the request form on that choice).
function renderNotSeeing() {
  const opt = (id, title, sub, go) => `<button type="button" class="mode-option" id="notsee-${id}" onclick="${go}"><span><span class="mode-title">${esc(title)}</span><span class="mode-sub">${esc(sub)}</span></span></button>`;
  return `<div class="card not-seeing" id="not-seeing"><h2 class="card-title">Don't see what you need?</h2>
    <div class="mode-options">
      ${opt('link', t('modeLink'), t('modeLinkSub'), "startHere('link')")}
      ${opt('idea', t('modeIdea'), t('modeIdeaSub'), "startHere('idea')")}
      ${opt('part', t('startPart'), t('startPartSub'), "startHere('part')")}
    </div></div>`;
}
function startHere(kind) {
  state.startHint = kind === 'part' ? 'part' : '';
  state.clientTab = 'submit';
  const first = (state.draftItems || [])[0];
  if (first && !String(first.name || first.notes || first.link || '').trim()) first.mode = '';
  setItemMode(0, kind === 'link' ? 'link' : 'idea');
  render();
  document.getElementById('request-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setTimeout(() => document.getElementById('notes-0')?.focus({ preventScroll: true }), 350);
}

// Ideas coming soon: ideas the owner may make, with an "I'd buy this" for each (saved as a note for the owner, with their email).
const SOON_VOTES_KEY = 'soloprint_soon_votes_v1';
function soonVotes() { try { return JSON.parse(localStorage.getItem(SOON_VOTES_KEY) || '{}') || {}; } catch (e) { return {}; } }
function renderSoonIdeas() {
  const list = (state.settings.soonIdeas || []).filter(x => x.live);
  if (!featureOn('soonIdeas') || !list.length) return '';
  const votes = soonVotes(), l = leadSaved();
  return `<div class="card soon-ideas" id="soon-ideas"><h2 class="card-title">${esc(t('soonTitle'))}</h2>
    <div class="field-help">${esc(t('soonNote'))}</div>
    <div class="soon-grid">${list.map(x => `<div class="soon-card">
      ${x.photo ? `<img class="soon-photo" src="${esc(x.photo)}" alt="${esc(x.title)}" loading="lazy" referrerpolicy="no-referrer" />` : ''}
      <div class="soon-title">${esc(x.title)}</div>${x.text ? `<div class="field-help">${esc(x.text)}</div>` : ''}${Number(state.settings.soonShowAt) > 0 && x.wanted >= Number(state.settings.soonShowAt) ? `<div class="field-help soon-count"><strong>${x.wanted}</strong> people want this</div>` : ''}
      ${votes[x.id] ? `<div class="field-help" role="status">Thanks! I'll let you know if I make it.</div>`
        : state.soonFor === x.id ? `<div class="field"><label for="soon-name">Your name</label><input type="text" id="soon-name" maxlength="120" value="${esc(state.clientName || (l && l.name) || '')}" autocomplete="name" /></div>
          <div class="field"><label for="soon-email">Your email</label><input type="email" id="soon-email" maxlength="200" value="${esc(state.clientEmail || (l && l.email) || '')}" autocomplete="email" /></div>
          <div class="alert error" id="soon-err" role="alert"></div>
          <button type="button" class="btn-sm" id="soon-send" onclick="sendSoon()">Send</button> <button type="button" class="btn-sm" onclick="state.soonFor = ''; render();">Cancel</button>`
        : `<button type="button" class="btn-sm" id="soon-want-${esc(x.id)}" onclick="askSoon('${esc(x.id)}')">${esc(t('soonButton'))}</button>`}
    </div>`).join('')}</div></div>`;
}
function askSoon(id) { state.soonFor = id; render(); document.getElementById('soon-email')?.focus(); }
async function sendSoon() {
  const id = state.soonFor, idea = (state.settings.soonIdeas || []).find(x => x.id === id); if (!idea) return;
  const name = String((document.getElementById('soon-name') || {}).value || '').trim(), email = String((document.getElementById('soon-email') || {}).value || '').trim();
  if (name.length < 2) { showAlert('soon-err', 'Please type your name.', 'error'); return; }
  if (!EMAIL_OK.test(email)) { showAlert('soon-err', 'Please type a valid email.', 'error'); return; }
  const old = leadSaved(), same = old && old.email === email.toLowerCase();
  const entry = { id: `soon-${id}`, title: idea.title, pick: "I'd buy this" };
  const lead = { email: email.toLowerCase(), name, designs: (same ? old.designs || [] : []).filter(d => d.id !== entry.id).concat([entry]), at: same && old.at ? old.at : new Date().toISOString() };
  state.clientName = name; state.clientEmail = email;
  try { localStorage.setItem(LEAD_KEY, JSON.stringify(lead)); } catch (e) { /* ignore */ }
  try { await saveLead(lead); } catch (e) { try { localStorage.setItem(LEAD_KEY, JSON.stringify({ ...lead, pending: true })); } catch (e2) { /* ignore */ } }
  try { const v = soonVotes(); v[id] = true; localStorage.setItem(SOON_VOTES_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ }
  state.soonFor = '';
  render();
  softNote("Thanks! I'll email you if I make it. Emails from me can land in spam, so check there and mark me \"not spam\".");
}

// Owner: Designs > "Ideas coming soon".
function soonWanted(id) { return (state.leads || []).filter(l => ((l.data && l.data.lead && l.data.lead.designs) || []).some(d => d.id === `soon-${id}`)); }
function renderSoonOwner() {
  const f = state.soonForm || (state.soonForm = { title: '', text: '', photo: '' }), list = state.settings.soonIdeas || [];
  return `<div class="card" id="soon-owner"><h3 class="card-title">Ideas coming soon</h3>
    <div class="field-help">Post ideas you might make. Customers see them on the home page and tap "${esc(t('soonButton'))}" (with their email). You see how many want each one, and can turn a popular one into a design.</div>
    <div class="field" style="max-width:420px;"><label for="soon-show-at">Show "N people want this" on the site once at least this many do (0 = never show a number)</label><input type="number" id="soon-show-at" min="0" max="1000" step="1" value="${esc(state.settings.soonShowAt ?? 5)}" onchange="setSoonShowAt(this.value)" /></div>
    <div class="row2"><div class="field"><label for="soon-title">Idea name</label><input type="text" id="soon-title" maxlength="80" value="${esc(f.title)}" oninput="state.soonForm.title = this.value" /></div>
      <div class="field"><label for="soon-text">A line about it (optional)</label><input type="text" id="soon-text" maxlength="300" value="${esc(f.text)}" oninput="state.soonForm.text = this.value" /></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
      <span class="field-help">Best: a clear photo or render, wider than tall, at least 800 pixels across (it shows about 200 pixels wide).</span>
      <label class="btn-sm">${f.photo ? 'Change picture' : 'Add a picture'}<input type="file" id="soon-photo-file" accept="image/*" onchange="uploadSoonPhoto(this.files[0])" style="display:none;" /></label>
      ${f.photo ? `<img src="${esc(f.photo)}" alt="Picture for the new idea" style="height:48px;border-radius:8px;" referrerpolicy="no-referrer" />` : ''}
      <button type="button" class="btn-sm" id="soon-add" onclick="addSoonIdea()">Add idea</button><span class="field-help" id="soon-status" role="status"></span></div>
    ${list.length ? `<ul class="soon-owner-list">${list.map((x, n) => { const want = soonWanted(x.id); return `<li><div>${x.photo ? `<img src="${esc(x.photo)}" alt="" style="height:40px;border-radius:6px;vertical-align:middle;" referrerpolicy="no-referrer" /> ` : ''}<strong>${esc(x.title)}</strong>${x.live ? '' : ' <span class="gallery-meta">(hidden)</span>'} · <strong>${want.length}</strong> want${want.length === 1 ? 's' : ''} it${x.text ? `<div class="field-help">${esc(x.text)}</div>` : ''}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn-sm" onclick="makeSoonDesign('${esc(x.id)}')">Make it a design</button>${want.length ? `<button type="button" class="btn-sm" onclick="copySoonEmails('${esc(x.id)}', this)">Copy their emails</button>` : ''}<button type="button" class="btn-sm" onclick="toggleSoon('${esc(x.id)}')">${x.live ? 'Hide' : 'Show'}</button><button type="button" class="btn-sm danger" onclick="removeSoon('${esc(x.id)}')">Remove</button></div></li>`; }).join('')}</ul>` : ''}
  </div>`;
}
async function saveSoonIdeas(next, extra) {
  try { await saveSettings({ ...state.settings, ...(extra || {}), soonIdeas: next }); state.settingsDraft = null; render(); return true; }
  catch (e) { softNote("Couldn't save. Check you're logged in."); return false; }
}
async function uploadSoonPhoto(file) {
  const f = state.soonForm, token = getOwnerToken(), say = x => { const el = document.getElementById('soon-status'); if (el) el.textContent = x; };
  if (!f || !file) return;
  if (!token) { say('Please log in again to upload.'); return; }
  say('Uploading...');
  try {
    const blob = await resizePhoto(file); if (!blob) throw new Error('resize failed');
    const path = `soon/${Date.now()}.jpg`;
    await uploadStoredPhoto(path, blob, token);
    f.photo = GALLERY_PUBLIC_PREFIX + path;
    render();
  } catch (e) { say("Couldn't upload that picture. Try a JPG or PNG."); }
}
async function addSoonIdea() {
  const f = state.soonForm; if (!f) return;
  if (!String(f.title).trim()) { const el = document.getElementById('soon-status'); if (el) el.textContent = 'Type a name for the idea first.'; document.getElementById('soon-title')?.focus(); return; }
  const list = (state.settings.soonIdeas || []).concat([{ id: 's' + Date.now().toString(36), title: f.title.trim(), text: f.text.trim(), photo: f.photo || '', live: true }]).slice(-12);
  if (await saveSoonIdeas(list)) { state.soonForm = { title: '', text: '', photo: '' }; render(); softNote('Idea added. Customers can see it on the home page.'); }
}
function toggleSoon(id) { saveSoonIdeas((state.settings.soonIdeas || []).map(x => x.id === id ? { ...x, live: !x.live } : x)); }
function removeSoon(id) { if (confirm('Remove this idea?')) saveSoonIdeas((state.settings.soonIdeas || []).filter(x => x.id !== id)); }
async function copySoonEmails(id, btn) {
  const text = soonWanted(id).map(l => l.email).join(', ');
  try { await navigator.clipboard.writeText(text); if (btn) { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = 'Copy their emails'; }, 2000); } } catch (e) { prompt('Copy these emails:', text); }
}
function makeSoonDesign(id) {
  const x = (state.settings.soonIdeas || []).find(y => y.id === id); if (!x) return;
  state.galleryForm = { ...blankGalleryForm(), title: x.title, description: x.text || '', photos: x.photo || '', published: false };
  state.ownerTab = 'gallery'; render(); window.scrollTo(0, 0);
  softNote('Started a new hidden design from this idea. Fill it in and save.');
}

// ── Inbox: one checklist of everything waiting on the owner ──
function inboxDone() { return ((state.ownerPrivate && state.ownerPrivate.inbox) || {}).done || {}; }
function inboxItems() {
  const items = [];
  state.batches.forEach(b => orderNeeds(b).filter(n => n[1] === 'red').forEach(n => {
    const wrote = n[0] === 'Customer wrote';
    items.push({ id: `order-${b.id}-${wrote ? 'msg' + messagesFor(b.id).length : (b.phase || 'estimate')}`, kind: wrote ? 'Message' : n[0], title: `${wrote ? 'Message from' : n[0] + ':'} ${b.clientName || 'a customer'}`, body: orderTitle(b), at: b.createdAt,
      actions: `<button type="button" class="btn-sm" onclick="focusOwnerOrder('${esc(b.id)}')">Open order</button>` });
  }));
  (state.colorIdeas || []).forEach(c => { const g = state.gallery.find(x => x.id === c.design_id); items.push({ id: `idea-${c.id}`, kind: 'Color idea', title: `Color idea: "${c.name || 'Untitled'}"`, body: g ? g.title : '', at: c.created_at, actions: `<button type="button" class="btn-sm" onclick="openColorIdeaInbox()">Publish or dismiss</button>` }); });
  (state.customerReviews || []).forEach(r => {
    const photo = r.text === PHOTO_ONLY_TEXT;
    items.push({ id: `review-${r.job_id}`, kind: photo ? 'Photo' : 'Review', title: photo ? `Photo from ${r.name || 'a customer'}` : `Review from ${r.name || 'a customer'}${r.rating ? ` (${r.rating} stars)` : ''}`, body: photo ? '' : r.text, at: r.created_at, noTick: true,
      extra: (r.photos || []).length ? `<div class="photo-strip">${r.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" class="photo-link"><img src="${esc(u)}" alt="Photo from a customer" loading="lazy" referrerpolicy="no-referrer" /></a>`).join('')}</div>` : '',
      actions: `<button type="button" class="btn-sm" id="inbox-approve-${esc(r.job_id)}" onclick="decideReview('${esc(r.job_id)}', true)">Approve</button><button type="button" class="btn-sm danger" onclick="decideReview('${esc(r.job_id)}', false)">Dismiss</button>` });
  });
  (state.leads || []).forEach(l => ((l.data && l.data.lead && l.data.lead.designs) || []).filter(d => /^Tell me when/.test(d.pick || '') || /^soon-/.test(d.id || '')).forEach(d => {
    items.push({ id: `lead-${l.email}-${d.id}`, kind: 'Interest', title: `${l.name || 'Someone'}: ${d.title}`, body: `${d.pick || ''} · ${l.email}`, at: l.updated_at || (l.data.lead || {}).at, actions: `<a class="btn-sm" href="mailto:${esc(l.email)}">Email them</a>` });
  }));
  lowStockColors().forEach(c => items.push({ id: `low-${c.id}-${stockFor(c.id).grams <= 0 ? 'out' : 'low'}`, kind: 'Filament', title: `Running low: ${c.name}`, body: `${Math.max(0, stockFor(c.id).grams).toFixed(0)} g left`, at: new Date().toISOString(), actions: `<button type="button" class="btn-sm" onclick="setOwnerTab('filament')">Update stock</button>` }));
  return items.sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0));
}
function inboxOpenCount() { const done = inboxDone(); return inboxItems().filter(i => !done[i.id]).length; }
async function tickInbox(id, on) {
  if (!state.ownerPrivate) return;
  const cur = state.ownerPrivate.inbox || { done: {} }, done = { ...(cur.done || {}) };
  if (on) done[id] = new Date().toISOString(); else delete done[id];
  const keep = Object.entries(done).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 300);
  state.ownerPrivate.inbox = { done: Object.fromEntries(keep) };
  render();
  try { await saveOwnerPrivate('inbox'); } catch (e) { softNote("Couldn't save that tick. Check you're logged in."); }
}
const INBOX_GROUPS = [['all', 'All'], ['orders', 'Orders'], ['messages', 'Messages'], ['photos', 'Photos and reviews'], ['ideas', 'Ideas and notes'], ['filament', 'Filament']];
function inboxGroupOf(i) { return i.kind === 'Message' ? 'messages' : i.kind === 'Photo' || i.kind === 'Review' ? 'photos' : i.kind === 'Color idea' || i.kind === 'Interest' ? 'ideas' : i.kind === 'Filament' ? 'filament' : 'orders'; }
function setInboxFilter(g) { state.inboxFilter = g; render(); document.getElementById(`inbox-filter-${g}`)?.focus(); }
async function inboxMarkAllDone() {
  const done = { ...inboxDone() }, f = state.inboxFilter || 'all';
  const list = inboxItems().filter(i => !done[i.id] && !i.noTick && (f === 'all' || inboxGroupOf(i) === f));
  if (!list.length) return;
  if (!confirm(`Mark ${list.length} item${list.length === 1 ? '' : 's'} as done? (Photos and reviews waiting for your approval stay.)`)) return;
  const now = new Date().toISOString();
  list.forEach(i => { done[i.id] = now; });
  const keep = Object.entries(done).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, 300);
  state.ownerPrivate.inbox = { done: Object.fromEntries(keep) };
  render();
  try { await saveOwnerPrivate('inbox'); } catch (e) { softNote("Couldn't save that. Check you're logged in."); }
}
function renderInboxPage() {
  if (!state.inboxLoaded) {
    if (!state.inboxLoading) { state.inboxLoading = true; Promise.all([fetchLeads(), loadCustomerReviews(), fetchColorIdeas()]).catch(() => {}).then(() => { state.inboxLoaded = true; state.inboxLoading = false; render(); }); }
  }
  const done = inboxDone(), every = inboxItems(), f = state.inboxFilter || 'all';
  const all = f === 'all' ? every : every.filter(i => inboxGroupOf(i) === f), todo = all.filter(i => !done[i.id]), fin = all.filter(i => done[i.id]);
  const cnt = g => every.filter(i => !done[i.id] && (g === 'all' || inboxGroupOf(i) === g)).length;
  const row = (i, ticked) => `<li class="inbox-item ${ticked ? 'ticked' : ''}"><label class="special-order-check inbox-tick"><input type="checkbox" id="inbox-tick-${esc(i.id)}" ${ticked ? 'checked' : ''} onchange="tickInbox('${esc(i.id)}', this.checked)" /><span class="sr-only">Done: ${esc(i.title)}</span></label>
    <div class="inbox-main"><div><span class="status inbox-kind">${esc(i.kind)}</span> <strong>${esc(i.title)}</strong></div>${i.body ? `<div class="field-help">${esc(i.body)}</div>` : ''}${i.extra || ''}<div class="inbox-actions">${i.actions || ''}</div></div></li>`;
  return `<div class="owner-page-header"><div class="section-header"><div class="section-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/></svg></div>
    <div><h2 class="section-title">Inbox</h2><div class="section-sub">${todo.length ? `${todo.length} to do` : 'All caught up'}. Tick each one when you've dealt with it.</div></div></div></div>
    <div class="inbox-filters" role="group" aria-label="Show">${INBOX_GROUPS.map(([g, label]) => `<button type="button" class="btn-sm ${f === g ? 'on' : ''}" id="inbox-filter-${g}" aria-pressed="${f === g}" onclick="setInboxFilter('${g}')">${esc(label)} (${cnt(g)})</button>`).join('')}${todo.some(i => !i.noTick) ? '<button type="button" class="btn-sm" id="inbox-mark-all" onclick="inboxMarkAllDone()">Mark all done</button>' : ''}</div>
    <div class="card" id="inbox-todo"><h3 class="card-title">To do (${todo.length})</h3>
      ${todo.length ? `<ul class="inbox-list">${todo.map(i => row(i, false)).join('')}</ul>` : '<div class="field-help">Nothing waiting. New requests, messages, photos, color ideas and notes from customers show up here.</div>'}</div>
    ${fin.length ? `<details class="card fold-card" id="inbox-done"><summary class="fold-summary"><h3 class="card-title">Done (${fin.length})</h3></summary><ul class="inbox-list">${fin.slice(0, 40).map(i => row(i, true)).join('')}</ul></details>` : ''}`;
}

// Bell notes for what lands in the Inbox that isn't an order (reviews and photos waiting, interest notes).
function inboxNotifications() {
  const out = [];
  (state.customerReviews || []).forEach(r => out.push({ id: `review-${r.job_id}`, batchId: '', at: r.created_at, title: r.text === PHOTO_ONLY_TEXT ? `New photo from ${r.name || 'a customer'}` : `New review from ${r.name || 'a customer'}`, body: 'Waiting for you to approve it in the Inbox.' }));
  (state.leads || []).forEach(l => ((l.data && l.data.lead && l.data.lead.designs) || []).filter(d => /^Tell me when/.test(d.pick || '') || /^soon-/.test(d.id || '')).forEach(d => out.push({ id: `lead-${l.email}-${d.id}`, batchId: '', at: l.updated_at, title: `${l.name || 'Someone'}: ${d.title}`, body: d.pick || '' })));
  return out;
}


// The steps to the deposit, under the main order button (the wording is editable in Settings > Wording).
function renderDepositSteps() {
  const pct = Number(currentRules().depositPercent) || 0;
  const steps = [1, 2, 3, 4].map(n => t('depositStep' + n).replace(/\{depositPercent\}/g, String(pct)).replace(/\{shippingFee\}/g, (Number(currentRules().shippingFee) || 0).toFixed(0))).filter(Boolean);
  if (!steps.length) return '';
  return `<div class="deposit-steps" id="deposit-steps"><div class="deposit-steps-title">${esc(t('depositStepsTitle'))}</div>
    <ol>${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>`;
}


// Phones: the price and the main order button stay at the bottom of a design page while they read and pick colors.
function buyBarPrice(g) {
  try { const colors = cmViewColors(g.id), price = designEstimate(g, colors || null, designOpts(g.id)); return price; } catch (e) { return null; }
}
function renderBuyBar(g) {
  const price = buyBarPrice(g), opts = designOpts(g.id);
  if (price === null && !g.preorder && !(g.versions || []).length && !accessoryDesigns(g).length) return '';
  if (opts.skipMain && accessoryDesigns(g).length) return '';
  return `<div class="buy-bar" id="buy-bar"><div class="buy-bar-price" aria-live="polite">${price !== null ? `<strong>$${price.toFixed(2)}</strong><span class="gallery-meta"> in these colors</span>` : '<span class="gallery-meta">Price in your quote</span>'}</div>
    <button type="button" class="btn-sm btn-buy" id="buy-bar-btn" onclick="requestGalleryItem('${esc(g.id)}', cmViewColors('${esc(g.id)}'))">${esc(t('colorIdeasRequest'))}</button></div>`;
}
function refreshBuyBar(id) {
  const g = state.gallery.find(x => x.id === id), el = document.getElementById('buy-bar');
  if (g && el) el.outerHTML = renderBuyBar(g);
}


// The request form's last stop: the pre-order check, the gift option and the current wait, in one card.
// Ship it (the shipping deposit is part of the one payment) or pick it up (no shipping charge).
// Shipping address: asked when it will be mailed (not for pickup). Kept on the order as `shipAddress`.
function renderShipAddress() {
  if (state.delivery === 'pickup') return '';
  return `<div class="field" id="ship-address-field"><label for="ship-address">Shipping address</label>
    <textarea id="ship-address" rows="3" maxlength="300" autocomplete="street-address" placeholder="Name, street, apartment, city, state, ZIP" oninput="state.shipAddress = this.value">${esc(state.shipAddress || '')}</textarea>
    <div class="field-help">Where I should mail it. Only I see this.</div></div>`;
}
function renderDeliveryChoice() {
  const fee = (Number(currentRules().shippingFee) || 0).toFixed(2), pick = state.delivery === 'pickup';
  return `<fieldset class="delivery-choice" id="delivery-choice"><legend>How do you want to get it?</legend>
    <label class="special-order-check"><input type="radio" name="delivery" id="delivery-ship" ${pick ? '' : 'checked'} onchange="state.delivery = 'ship'; render(); document.getElementById('delivery-ship')?.focus();" /> Ship it to me</label>
    <label class="special-order-check"><input type="radio" name="delivery" id="delivery-pickup" ${pick ? 'checked' : ''} onchange="state.delivery = 'pickup'; render(); document.getElementById('delivery-pickup')?.focus();" /> I'll pick it up</label>
    <div class="field-help">${pick ? 'No shipping charge. I will message you to arrange the pickup.' : `Your one Venmo payment includes a $${fee} shipping deposit. After I mail it, I refund the part that isn't spent on packaging and postage, based on the real cost.`}</div></fieldset>`;
}
function renderBeforeSend() {
  const sum = renderPreorderSummary(), gift = renderGiftCard(), q = renderQueueNotice(), del = renderDeliveryChoice();
  return `<div class="card before-send step-card step-3 ${stepDone(3) ? 'step-done' : ''}" data-step="3" id="before-send"><h3 class="card-title">${stepChip(3)} Before you send</h3>${del}${renderShipAddress()}${sum}${gift}${q}</div>`;
}

async function setSoonShowAt(v) { await saveSoonIdeas([...(state.settings.soonIdeas || [])], { soonShowAt: Math.max(0, parseInt(v, 10) || 0) }); }
// The public can't read who said "I'd buy this", so the owner's page keeps a count on each idea.
async function syncSoonCounts() {
  if (previewActive() || !state.leadsLoaded) return;
  const ideas = state.settings.soonIdeas || [];
  const next = ideas.map(x => ({ ...x, wanted: soonWanted(x.id).length }));
  if (!ideas.length || next.every((x, i) => x.wanted === (ideas[i].wanted || 0))) return;
  try { await saveSettings({ ...state.settings, soonIdeas: next }); state.settingsDraft = null; } catch (e) { /* tried again next time */ }
}


// ══ FOOTER, POLICY PAGES, SIZE AND MATERIAL ══
const POLICY_KEYS = ['shipping', 'returns', 'privacy'];
// Starting text, written from how the shop works. The owner reads and edits each one in Settings > About, links & reviews.
const POLICY_DEFAULTS = {
  shipping: { title: 'Shipping and timing', text: [
    'How long it takes: every order is printed to order, so timing depends on the line. The request form and your quote show the current wait. Custom designs add design time first. Pre-orders have their own ready dates on the design page.',
    'How ordering works: you send a request, I send a quote with the final price, you tap "Looks good", and I email you a Venmo link for the deposit (or you can pay it all at once). Your place in line starts when your payment arrives.',
    'Shipping cost: shipping is separate. When your print is done I collect a shipping deposit that covers packaging and postage. After I mail it, I refund the part that was not spent, based on the actual cost. Put everything in one request and shipping can be combined.',
    'Getting it: orders ship by tracked mail and the tracking details are emailed to you and shown on your order page. Local pickup or hand-off may be possible: just ask me.'
  ].join('\n\n') },
  returns: { title: 'If something goes wrong', text: [
    'Everything is made to order for you, so I cannot resell a print if you change your mind. That is why the quote and your colors are shown to you before you pay.',
    'Damaged or not what we agreed: message me within 7 days of it arriving, with a photo. I will repair it, reprint it or refund you, whichever works best.',
    'Cancelling: tell me as soon as you can. Before I start printing you can cancel. Once printing has begun I cannot cancel it (pre-orders have their own terms on the design page, and custom designs follow the custom design terms you agree to).',
    'Shipping problems: if a tracked package is lost or stuck, message me and I will help sort it out with the carrier.',
    'Refunds go back by Venmo. The shipping deposit is only partly refunded, based on the real packaging and postage cost.',
    'Safety: 3D prints are not tested or certified for safety, food contact, heavy loads, medical use or use by young children.'
  ].join('\n\n') },
  privacy: { title: 'Privacy', text: [
    'What I collect: the name and email you type on a request, what you ask for (links, notes, colors and any photos you add), your order and payment status, and the messages you send me. If you leave your email on a pre-order, a "tell me when it is back" or an "I would buy this", I keep that note so I can follow up.',
    'How I use it: to quote, make and ship your order, to email you about it, and to answer you. I do not sell your information or share it for advertising.',
    'Where it is kept: orders and messages are stored with Supabase, emails are sent from my Gmail account, and the site is hosted on Vercel. Payments happen on Venmo, never on this site, so I do not see or store your card or bank details. Your address is only used to ship your order.',
    'On your device: the site saves a few things in your browser so it works, like your order links, colors you save and a half-filled request. You can clear them by clearing this site\'s data.',
    'Photos you send with a review or of your print are only shown after I approve them.',
    'Questions, or want your information removed? Message me (see Contact below) and I will delete it, except records I need to keep for my taxes and accounts.'
  ].join('\n\n') }
};
function cleanPolicies(raw) {
  const out = {};
  POLICY_KEYS.forEach(k => {
    const p = (raw && raw[k]) || {}, txt = cleanText(p.text, 6000).trim();
    out[k] = { text: txt === POLICY_DEFAULTS[k].text ? '' : txt, live: p.live !== false };
  });
  return out;
}
function policyText(k) { const p = (state.settings.policies || {})[k]; return (p && p.text) || POLICY_DEFAULTS[k].text; }
function policyLive(k) { const p = (state.settings.policies || {})[k]; return !(p && p.live === false); }
function policyTitle(k) { return POLICY_DEFAULTS[k] ? POLICY_DEFAULTS[k].title : 'Policy'; }
function setPolicy(k) {
  if (!POLICY_DEFAULTS[k]) return;
  if (state.clientTab !== 'policy') state.prevTab = state.clientTab;
  state.policyKey = k; state.clientTab = 'policy';
  if (state.galleryOpen) { state.galleryOpen = ''; setDesignUrl(''); }
  render();
  window.scrollTo(0, 0);
}
function renderPolicyPage() {
  const k = state.policyKey;
  if (!POLICY_DEFAULTS[k] || !policyLive(k)) return `<div class="card"><div class="field-help">That page isn't available.</div><button type="button" class="btn-sm" onclick="setTab('submit')">Back to the shop</button></div>`;
  return `<div class="card policy-page" id="policy-page"><h2 class="card-title">${esc(policyTitle(k))}</h2>
    <div class="work-writeup">${renderWriteup(policyText(k))}</div>
    <button type="button" class="btn-sm" id="policy-back" onclick="setTab(state.prevTab && state.prevTab !== 'policy' ? state.prevTab : 'submit')">Back</button></div>`;
}
// Bottom of every customer page: where's my order, the policy pages and how to reach me.
function renderFooter() {
  if (!featureOn('footer')) return '';
  const l = state.settings.links || {}, about = state.settings.about || {};
  const pages = POLICY_KEYS.filter(policyLive);
  const contact = [
    l.messenger ? `<a class="btn-link" href="${esc(l.messenger)}" target="_blank" rel="noopener noreferrer">Message me on Messenger</a>` : '',
    l.email ? `<a class="btn-link" href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : '',
    l.etsy ? `<a class="btn-link" href="${esc(l.etsy)}" target="_blank" rel="noopener noreferrer">My Etsy shop</a>` : ''
  ].filter(Boolean);
  return `<div class="site-footer" id="site-footer">
    <nav aria-label="Orders and policies" class="footer-links"><button type="button" class="btn-link" id="footer-track" onclick="setTab('jobs')">Where's my order?</button>${pages.map(k => `<button type="button" class="btn-link" id="footer-${k}" onclick="setPolicy('${k}')">${esc(policyTitle(k))}</button>`).join('')}</nav>
    ${contact.length || about.replyTime ? `<div class="footer-contact" id="footer-contact"><strong>Questions?</strong> ${contact.join(' · ')}${about.replyTime ? `<div class="field-help">${esc(about.replyTime)}</div>` : ''}</div>` : ''}
  </div>`;
}
// Settings > About, links & reviews: the contact email and the wording of the policy pages.
function renderPolicySettings(d) {
  d.policies = d.policies || {};
  return `<div class="card" id="policy-settings"><h3 class="card-title">Footer: contact and policy pages</h3>
    <div class="field-help">These pages are linked at the bottom of every customer page. I wrote starting text from how your shop works: read each one and change anything that isn't how you want it. This isn't legal advice.</div>
    <div class="field" style="max-width:420px;"><label for="set-email">Contact email shown in the footer (optional)</label><input type="email" id="set-email" value="${esc(d.links.email || '')}" placeholder="you@example.com" oninput="state.settingsDraft.links.email = this.value" /></div>
    ${POLICY_KEYS.map(k => `<div class="policy-edit"><h4 class="sub-title">${esc(policyTitle(k))}</h4>
      <label class="special-order-check"><input type="checkbox" id="policy-live-${k}" ${(d.policies[k] || {}).live === false ? '' : 'checked'} onchange="setPolicyDraft('${k}', 'live', this.checked)" /> Show this page in the footer</label>
      <label class="sr-only" for="policy-text-${k}">Text of the ${esc(policyTitle(k))} page</label>
      <textarea id="policy-text-${k}" class="autogrow" style="min-height:180px;" oninput="setPolicyDraft('${k}', 'text', this.value)">${esc((d.policies[k] || {}).text || POLICY_DEFAULTS[k].text)}</textarea>
      <button type="button" class="btn-sm" onclick="setPolicyDraft('${k}', 'text', ''); render();">Use the starting text again</button></div>`).join('')}
  </div>`;
}
function setPolicyDraft(k, key, v) {
  const d = state.settingsDraft; if (!d) return;
  d.policies = d.policies || {};
  d.policies[k] = { text: '', live: true, ...(d.policies[k] || {}), [key]: v };
}

// Height, width and depth of the fully built design, and a photo to show them on.
function cleanDims(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = v => { const x = Number(v); return x > 0 && x <= 1000 ? Math.round(x * 10) / 10 : 0; };
  const d = { h: n(raw.h), w: n(raw.w), d: n(raw.d), unit: raw.unit === 'cm' ? 'cm' : 'in' };
  return d.h || d.w || d.d ? d : null;
}
function dimText(n, unit) { return `${String(Math.round(n * 10) / 10).replace(/\.0$/, '')} ${unit}`; }
function renderSizePreview(f) {
  const dims = cleanDims({ h: f.dimH, w: f.dimW, d: f.dimD, unit: f.dimUnit });
  const photos = parseImageLinks(f.realPhotos || '').concat(parseImageLinks(f.photos || ''));
  if (!dims || !f.sizePhoto || !photos.includes(f.sizePhoto)) return '<div class="field-help">Pick a photo above and fill in a size to preview how customers see it.</div>';
  return sizePhotoHtml(f.sizePhoto, dims, f.title || 'Design');
}
function renderSizeFields(f) {
  const photos = [...new Set(parseImageLinks(f.realPhotos || '').concat(parseImageLinks(f.photos || '')))];
  return `<h4 class="sub-title jump-title">Size and material</h4>
    <div class="field-help">The size of the fully built design. Customers see it on the design page.</div>
    <div class="row2 size-inputs">
      <div class="field"><label for="gallery-dim-h">Height</label><input type="number" id="gallery-dim-h" min="0" step="0.1" value="${esc(f.dimH || '')}" oninput="updateGalleryForm('dimH', this.value)" onchange="refreshSizePreview()" /></div>
      <div class="field"><label for="gallery-dim-w">Width</label><input type="number" id="gallery-dim-w" min="0" step="0.1" value="${esc(f.dimW || '')}" oninput="updateGalleryForm('dimW', this.value)" onchange="refreshSizePreview()" /></div>
      <div class="field"><label for="gallery-dim-d">Depth</label><input type="number" id="gallery-dim-d" min="0" step="0.1" value="${esc(f.dimD || '')}" oninput="updateGalleryForm('dimD', this.value)" onchange="refreshSizePreview()" /></div>
      <div class="field"><label for="gallery-dim-unit">Measured in</label><select id="gallery-dim-unit" onchange="updateGalleryForm('dimUnit', this.value); refreshSizePreview()"><option value="in" ${f.dimUnit === 'cm' ? '' : 'selected'}>inches</option><option value="cm" ${f.dimUnit === 'cm' ? 'selected' : ''}>centimeters</option></select></div>
    </div>
    <div class="field"><label for="gallery-material">Material (leave blank for PLA)</label><input type="text" id="gallery-material" maxlength="40" value="${esc(f.material || '')}" placeholder="PLA" oninput="updateGalleryForm('material', this.value)" /><div class="field-help">All prints are PLA unless you type something else here.</div></div>
    <div class="field"><span class="field-label" id="size-photo-label">Photo to show the height, width and depth on</span>
      <div class="size-photo-pick" role="group" aria-labelledby="size-photo-label">
        <button type="button" class="btn-sm ${f.sizePhoto ? '' : 'on'}" id="size-photo-none" aria-pressed="${!f.sizePhoto}" onclick="setSizePhoto('')">No photo (text only)</button>
        ${photos.map((u, n) => `<button type="button" class="size-photo-choice ${f.sizePhoto === u ? 'on' : ''}" id="size-photo-${n}" aria-pressed="${f.sizePhoto === u}" aria-label="Use photo ${n + 1}" onclick="setSizePhoto(${esc(JSON.stringify(u)).replace(/&quot;/g, '&#39;')})"><img src="${esc(u)}" alt="" referrerpolicy="no-referrer" /></button>`).join('')}
      </div>
      <div id="size-preview">${renderSizePreview(f)}</div></div>`;
}
function setSizePhoto(u) { if (state.galleryForm) { state.galleryForm.sizePhoto = u || ''; render(); } }
function refreshSizePreview() { const el = document.getElementById('size-preview'); if (el && state.galleryForm) el.innerHTML = renderSizePreview(state.galleryForm); }
// The photo with its measurements drawn on: height down the left side, width along the bottom, depth in the corner.
function sizePhotoHtml(url, dims, title) {
  const u = dims.unit;
  return `<div class="size-photo"><img src="${esc(url)}" alt="${esc(title)}, with its height, width and depth marked" referrerpolicy="no-referrer" />
    ${dims.h ? `<span class="dim-line dim-line-h" aria-hidden="true"></span><span class="dim-label dim-h">H ${esc(dimText(dims.h, u))}</span>` : ''}
    ${dims.w ? `<span class="dim-line dim-line-w" aria-hidden="true"></span><span class="dim-label dim-w">W ${esc(dimText(dims.w, u))}</span>` : ''}
    ${dims.d ? `<span class="dim-line dim-line-d" aria-hidden="true"></span><span class="dim-label dim-d">D ${esc(dimText(dims.d, u))}</span>` : ''}</div>`;
}
// Design page: size and material.
function renderDesignSize(g) {
  const mat = g.material || 'PLA';
  if (!g.dims) return `<div class="field-help design-material" id="design-material">Material: <strong>${esc(mat)}</strong>${g.material ? '' : '. All my prints are PLA unless noted.'}</div>`;
  const d = g.dims, u = d.unit, photo = g.sizePhoto && (g.photos || []).includes(g.sizePhoto) ? g.sizePhoto : '';
  return `<div class="card design-size" id="design-size"><h3 class="card-title">Size and material</h3>
    <div class="size-layout">${photo ? sizePhotoHtml(photo, d, g.title) : ''}
      <div><dl class="size-list">${d.h ? `<div><dt>Height</dt><dd>${esc(dimText(d.h, u))}</dd></div>` : ''}${d.w ? `<div><dt>Width</dt><dd>${esc(dimText(d.w, u))}</dd></div>` : ''}${d.d ? `<div><dt>Depth</dt><dd>${esc(dimText(d.d, u))}</dd></div>` : ''}</dl>
        <div>Material: <strong>${esc(mat)}</strong></div>
        <div class="field-help">Measured on the fully built design.${g.material ? '' : ' All my prints are PLA unless noted.'}</div></div></div></div>`;
}


// After sending a request: it stays on screen on My Requests (the page used to flash a message and move on).
// The colors sold on the Etsy listings (names as on Etsy). One tap adds the ones the site's color list doesn't have yet; Save settings keeps them.
const ETSY_COLORS = [
  ['Black', '#1e1e24', false], ['White', '#f4f4f4', false], ['Blue', '#2a5db0', false], ['Brown', '#6b4226', false], ['Green', '#2e8b3d', false],
  ['Orange', '#f28a1f', false], ['Pink', '#f06fa8', false], ['Red', '#d22b2b', false], ['Yellow', '#f5d130', false], ['Beige', '#d9c4a0', false],
  ['Gold', '#d4af37', true], ['Silver', '#b8bcc4', true], ['Copper', '#b87333', true], ['Bronze', '#8c6b32', true]
];
function missingEtsyColors(d) {
  const have = new Set((d.colors || []).map(c => String(c.name || '').trim().toLowerCase()));
  return ETSY_COLORS.filter(c => !have.has(c[0].toLowerCase()));
}
function renderEtsyColorsButton(d) {
  const n = missingEtsyColors(d).length;
  return n ? ` <button class="btn-sm" type="button" id="add-etsy-colors" onclick="addEtsyColors()">Add my Etsy colors (${n} not here yet)</button>
    <div class="field-help">Black, White, Blue, Brown, Green, Orange, Pink, Red, Yellow, Beige, and the metallics Gold, Silver, Copper and Bronze (those use the special rate). Colors you already have are left alone. Then tap Save settings.</div>` : ' <div class="field-help" id="etsy-colors-done">All your Etsy colors are already here.</div>';
}
function addEtsyColors() {
  const d = state.settingsDraft;
  if (!d) return;
  missingEtsyColors(d).forEach(([name, hex, special]) => d.colors.push({ id: settingsId(), name, hex, special, hexManual: true }));
  render();
}
// Confetti and fireworks over the page for a few seconds after a request is sent. Skipped for people who ask for less motion.
function celebrate() {
  try {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.getElementById('celebrate-canvas')?.remove();
    const cv = document.createElement('canvas');
    cv.id = 'celebrate-canvas'; cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;';
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.width = Math.round(innerWidth * dpr), H = cv.height = Math.round(innerHeight * dpr);
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d'), colors = ['#ff4d6d', '#ffd23f', '#4cc9f0', '#7ae582', '#b388ff', '#ff9f1c'], bits = [], sparks = [];
    const rand = (a, b) => a + Math.random() * (b - a), start = performance.now();
    for (let i = 0; i < 140; i++) bits.push({ x: rand(0, W), y: rand(-H * 0.6, 0), vx: rand(-1, 1) * dpr, vy: rand(2, 5) * dpr, w: rand(6, 11) * dpr, h: rand(3, 6) * dpr, r: rand(0, 6.28), vr: rand(-0.2, 0.2), c: colors[i % colors.length] });
    const burst = () => { const x = rand(W * 0.15, W * 0.85), y = rand(H * 0.12, H * 0.45), c = colors[Math.floor(rand(0, colors.length))]; for (let i = 0; i < 46; i++) { const a = (i / 46) * 6.283, s = rand(2, 6) * dpr; sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c }); } };
    let nextBurst = 250;
    const frame = now => {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      if (t > nextBurst && t < 2600) { burst(); nextBurst += rand(350, 650); }
      bits.forEach(b => { b.x += b.vx; b.y += b.vy; b.r += b.vr; ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.globalAlpha = Math.max(0, Math.min(1, (5200 - t) / 1200)); ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore(); });
      sparks.forEach(s => { s.x += s.vx; s.y += s.vy; s.vy += 0.06 * dpr; s.vx *= 0.985; s.life -= 0.014; if (s.life > 0) { ctx.globalAlpha = s.life; ctx.fillStyle = s.c; ctx.beginPath(); ctx.arc(s.x, s.y, 2.6 * dpr, 0, 6.283); ctx.fill(); } });
      ctx.globalAlpha = 1;
      if (t < 5400) requestAnimationFrame(frame); else cv.remove();
    };
    requestAnimationFrame(frame);
  } catch (e) { /* a celebration is never worth an error */ }
}
function renderSentNote() {
  const n = state.sentNote;
  if (!n) return '';
  const sentOrder = n.orderId && state.batches.find(b => b.id === n.orderId);
  const payNow = sentOrder ? renderCheckoutPay(sentOrder, true) : '';
  return `<div class="alert success sent-note" id="sent-note" role="status" style="display:block;"><strong>Thank you! I've received your request for ${n.n} item${n.n === 1 ? '' : 's'}.</strong>
    <div>I'll look it over and email a quote to ${esc(n.email)}${state.settings.about.replyTime ? ` (${esc(state.settings.about.replyTime.replace(/^I\s+/i, 'I '))})` : ''}. ${payNow ? 'You can pay the automated price now, or wait for the quote: it is up to you.' : 'Nothing is charged until you tap "Looks good" on the quote.'} Your request is below, and you can track it here.</div>
    ${payNow}
    <div class="email-check-note" id="email-check-note"><strong>Watch for my email.</strong> ${esc(t('emailCheckNote').replace(/\{email\}/g, n.email))}</div>
    <div class="what-next" id="what-next"><strong>What happens next</strong>
      <ol><li>I email you a quote.</li><li>You tap "Looks good".</li><li>${payNow ? 'If you have not paid already, you' : 'You'} pay once by Venmo${(Number(currentRules().shippingFee) || 0) > 0 ? ` (a $${(Number(currentRules().shippingFee) || 0).toFixed(2)} shipping deposit is included when it ships; the unused part is refunded)` : ''}.</li><li>I print it and ship it, and you can follow along under Your Order Status.</li></ol>
      <div>Changed your mind? You get a full refund until I start printing.</div></div>
    <button type="button" class="btn-sm" onclick="state.sentNote = null; render();">Got it</button></div>`;
}


// ── SALES AND DISCOUNTS ──────────────────────────────────────────────────
// settings.sales [{ id, name, kind 'percent' | 'amount', value, designs [ids] (none = every design), starts, ends, live }].
// A running sale puts a shiny sticker on its designs and takes the discount off the price (item.salePct / saleOff).
function saleRunning(x, today) {
  const d = today || new Date().toLocaleDateString('en-CA');
  return x.live !== false && (!x.starts || x.starts <= d) && (!x.ends || x.ends >= d);
}
// A version's saving (its bundle discount or a running sale on it), shown by the version choice.
function versionSaveTag(g, v) {
  const f = saleFieldsFor(g, v.id);
  return f.salePct || f.saleOff ? ` <span class="version-save" id="version-save-${esc(v.id)}">Save ${esc(saleLabel(f).replace(' OFF', ''))}</span>` : '';
}
function setVersionDiscount(n, kind, value) {
  const v = state.galleryForm && state.galleryForm.versions[n];
  if (!v) return;
  if (kind !== null) { v.discount = kind ? { kind, value: v.discount ? v.discount.value : '' } : null; render(); return; }
  if (v.discount) v.discount.value = value;
}
// The discount a design gets. `versionId` = the version being priced: sales that cover only other versions don't count, and the
// version's own bundle discount does. `anyVersion` (the gallery sticker) counts every sale on the design whatever the version.
// The best of everything that applies wins (they don't stack).
function saleFieldsFor(g, versionId, anyVersion) {
  if (!g || !g.id || !state.settings) return {};
  const v = versionId ? (g.versions || []).find(x => x.id === versionId) : null;
  const list = featureOn('sales') ? (state.settings.sales || []).filter(x => saleRunning(x) && (!(x.designs || []).length || x.designs.includes(g.id))
    && (anyVersion || !((x.versions || {})[g.id] || []).length || (v && x.versions[g.id].includes(v.id)))) : [];
  // "$ off each print": a pack of 4 gets it four times. (A version's own bundle discount is for the whole version.)
  const each = v && v.count > 1 ? v.count : 1;
  list.forEach((x, k) => { if (x.kind === 'amount' && each > 1) list[k] = { ...x, value: x.value * each }; });
  if (v && v.discount && v.discount.value > 0) list.push({ kind: v.discount.kind, value: v.discount.value, name: `${v.name} bundle` });
  if (!list.length) return {};
  const base = (v && v.price > 0 ? v.price : (Number(g.price) > 0 ? Number(g.price) : 20) * (v ? v.count || 1 : 1));   // to pick the better of a % and a $ discount
  const worth = x => x.kind === 'amount' ? x.value : base * x.value / 100;
  const best = list.slice().sort((a, b) => worth(b) - worth(a))[0];
  return best.kind === 'amount' ? { salePct: 0, saleOff: best.value, saleName: best.name } : { salePct: best.value, saleOff: 0, saleName: best.name };
}
// The price before any sale (shown crossed out beside the lower price).
function designWasPrice(g, colors, opts) {
  const saved = state.settings.sales;
  state.settings.sales = [];
  try { return designEstimate({ ...g, versions: (g.versions || []).map(v => ({ ...v, discount: null })) }, colors, opts); } finally { state.settings.sales = saved; }
}
// Card and design-page price: "$20.00" crossed out when a sale lowers it, then the price to pay.
function priceWithSale(g, price, colors, opts) {
  if (price === null) return '';
  const was = designWasPrice(g, colors, opts);
  const some = !(was > price + 0.004) && (g.versions || []).some(v => { const x = saleFieldsFor(g, v.id); return x.salePct || x.saleOff; });
  if (some) return `$${price.toFixed(2)} <span class="version-save">Sale on some versions</span>`;
  return (was !== null && was > price + 0.004 ? `<s class="price-was"><span class="sr-only">Was </span>$${was.toFixed(2)}</s> ` : '') + `$${price.toFixed(2)}`;
}
function saleLabel(f) { return f.salePct ? `${Math.round(f.salePct)}% OFF` : `$${Number(f.saleOff).toFixed(Number(f.saleOff) % 1 ? 2 : 0)} OFF`; }
function renderSaleSticker(g, inline) {
  const f = saleFieldsFor(g, null, true);
  if (!f.salePct && !f.saleOff) return '';
  return `<span class="sale-sticker${inline ? ' inline' : ''}" role="img" aria-label="On sale: ${esc(f.saleName)}, ${saleLabel(f)}"><b>SALE</b><span>${esc(saleLabel(f))}</span></span>`;
}
function renderSalesOwner() {
  const f = state.saleForm || (state.saleForm = { name: '', kind: 'percent', value: '', designs: [], starts: '', ends: '' });
  const list = state.settings.sales || [], designs = (state.gallery || []).filter(g => g.title).sort((a, b) => String(a.title).localeCompare(String(b.title)));
  const when = x => x.starts || x.ends ? `${x.starts ? 'from ' + x.starts : ''}${x.starts && x.ends ? ' ' : ''}${x.ends ? 'to ' + x.ends : ''}` : 'no dates';
  const names = x => (x.designs || []).length ? x.designs.map(id => { const g = (state.gallery || []).find(d => d.id === id), vs = (x.versions || {})[id] || []; return ((g || {}).title || 'a removed design') + (vs.length && g ? ' (' + vs.map(v => ((g.versions || []).find(y => y.id === v) || {}).name || 'a removed version').join(', ') + ' only)' : ''); }).join(', ') : 'every design';
  return `<div class="card" id="sales-owner"><h3 class="card-title">Sales and discounts</h3>
    ${f.editId ? `<div class="alert" style="display:block;" id="sale-editing" role="status">You're changing the sale "${esc(f.name || 'Untitled')}". Change anything below, then tap Save changes.</div>` : ''}
    <div class="field-help">A running sale puts a big shiny SALE sticker on its designs (on the gallery and the design page) and takes the discount off the price customers see and are quoted. Your own typed prices on an order are never changed.</div>
    <div class="row2"><div class="field"><label for="sale-name">Sale name</label><input type="text" id="sale-name" maxlength="60" value="${esc(f.name)}" placeholder="e.g. Holiday sale" oninput="state.saleForm.name = this.value" /></div>
      <fieldset class="field sale-kind-box"><legend>Take off</legend>
        <label class="special-order-check"><input type="radio" name="sale-kind" id="sale-kind-percent" ${f.kind === 'percent' ? 'checked' : ''} onchange="state.saleForm.kind = 'percent'; render();" /> Percent (like 20% off)</label>
        <label class="special-order-check"><input type="radio" name="sale-kind" id="sale-kind-amount" ${f.kind === 'amount' ? 'checked' : ''} onchange="state.saleForm.kind = 'amount'; render();" /> Dollars (like $5 off each print)</label></fieldset></div>
    <div class="row2"><div class="field"><label for="sale-value">${f.kind === 'amount' ? 'Dollars off' : 'Percent off (1 to 90)'}</label><input type="number" id="sale-value" min="0" step="${f.kind === 'amount' ? '0.5' : '1'}" value="${esc(f.value)}" oninput="state.saleForm.value = this.value" /></div>
      <div class="field"><label for="sale-starts">Starts (optional)</label><input type="date" id="sale-starts" value="${esc(f.starts)}" oninput="state.saleForm.starts = this.value" /></div></div>
    <div class="row2"><div class="field"><label for="sale-ends">Ends (optional, last day)</label><input type="date" id="sale-ends" value="${esc(f.ends)}" oninput="state.saleForm.ends = this.value" /></div></div>
    <fieldset class="sale-designs"><legend>Which designs (tick none for every design)</legend>
      ${designs.length ? `<div class="sale-grid">${designs.map(g => `<label class="sale-tile ${f.designs.includes(g.id) ? 'on' : ''}" for="sale-d-${esc(g.id)}">
        ${(g.photos || [])[0] ? `<img src="${esc(g.photos[0])}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '<span class="sale-tile-blank" aria-hidden="true"></span>'}
        <span class="sale-tile-name"><input type="checkbox" id="sale-d-${esc(g.id)}" ${f.designs.includes(g.id) ? 'checked' : ''} onchange="toggleSaleDesign('${esc(g.id)}', this.checked); this.closest('.sale-tile').classList.toggle('on', this.checked);" /> ${esc(g.title)}</span></label>`).join('')}</div>` : '<div class="field-help">Add designs first.</div>'}
    </fieldset>
    ${designs.filter(g => f.designs.includes(g.id) && (g.versions || []).length).map(g => `<fieldset class="sale-versions"><legend>Which versions of ${esc(g.title)} (tick none for every version)</legend>
      ${g.versions.map(v => `<label class="special-order-check"><input type="checkbox" id="sale-v-${esc(g.id)}-${esc(v.id)}" ${((f.versions || {})[g.id] || []).includes(v.id) ? 'checked' : ''} onchange="toggleSaleVersion('${esc(g.id)}', '${esc(v.id)}', this.checked)" /> ${esc(v.name)}${v.count > 1 ? ` (${v.count} of the main item)` : ''}</label>`).join('')}</fieldset>`).join('')}
    <div style="margin-top:8px;"><button type="button" class="btn-sm" id="sale-add" onclick="addSale()">${f.editId ? 'Save changes' : 'Add sale'}</button> ${f.editId ? '<button type="button" class="btn-sm" id="sale-cancel" onclick="cancelSaleEdit()">Cancel</button> ' : ''}<span class="field-help" id="sale-status" role="status"></span></div>
    ${list.length ? `<ul class="soon-owner-list">${list.map(x => `<li><div><strong>${esc(x.name)}</strong> · ${x.kind === 'amount' ? '$' + x.value + ' off' : x.value + '% off'} · ${esc(when(x))}<div class="field-help">${esc(names(x))}${saleRunning(x) ? ' · running now' : x.live === false ? ' · switched off' : ' · not running today'}</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn-sm" id="sale-edit-${esc(x.id)}" onclick="editSale('${esc(x.id)}')">Edit</button><button type="button" class="btn-sm" onclick="toggleSale('${esc(x.id)}')">${x.live === false ? 'Turn on' : 'Turn off'}</button><button type="button" class="btn-sm danger" onclick="removeSale('${esc(x.id)}')">Remove</button></div></li>`).join('')}</ul>` : '<p class="field-help">No sales yet.</p>'}
  </div>`;
}
function toggleSaleDesign(id, on) {
  const f = state.saleForm; if (!f) return;
  f.designs = on ? f.designs.concat([id]) : f.designs.filter(x => x !== id);
  if (!on && f.versions) delete f.versions[id];
  render();
}
function toggleSaleVersion(id, vid, on) {
  const f = state.saleForm; if (!f) return;
  f.versions = f.versions || {};
  const list = (f.versions[id] || []).filter(x => x !== vid).concat(on ? [vid] : []);
  if (list.length) f.versions[id] = list; else delete f.versions[id];
}
async function saveSales(next) {
  try { await saveSettings({ ...state.settings, sales: next }); state.settingsDraft = null; render(); return true; }
  catch (e) { softNote("Couldn't save. Check you're logged in."); return false; }
}
async function addSale() {
  const f = state.saleForm, say = x => { const el = document.getElementById('sale-status'); if (el) el.textContent = x; };
  if (!f) return;
  const value = Number(f.value);
  if (!String(f.name).trim()) { say('Give the sale a name.'); return; }
  if (!(value > 0) || (f.kind === 'percent' && value > 90)) { say(f.kind === 'percent' ? 'Type a percent from 1 to 90.' : 'Type the dollars off.'); return; }
  if (f.starts && f.ends && f.ends < f.starts) { say('The end date is before the start date.'); return; }
  const made = { name: f.name.trim(), kind: f.kind, value, designs: f.designs.slice(), versions: Object.fromEntries(Object.entries(f.versions || {}).filter(([d, l]) => f.designs.includes(d) && l.length)), starts: f.starts, ends: f.ends };
  const old = f.editId && (state.settings.sales || []).find(x => x.id === f.editId);
  const list = old
    ? (state.settings.sales || []).map(x => x.id === f.editId ? { ...x, ...made } : x)
    : (state.settings.sales || []).concat([{ id: 'sale-' + Date.now().toString(36), ...made, live: true }]).slice(-20);
  if (await saveSales(list)) { state.saleForm = { name: '', kind: 'percent', value: '', designs: [], starts: '', ends: '' }; render(); softNote(old ? 'Sale changed.' : 'Sale added.'); }
}
// Edit: puts a sale back in the form above (same fields as adding one); Save changes keeps its on/off setting.
function editSale(id) {
  const x = (state.settings.sales || []).find(s => s.id === id);
  if (!x) return;
  state.saleForm = { editId: id, name: x.name, kind: x.kind === 'amount' ? 'amount' : 'percent', value: String(x.value), designs: (x.designs || []).slice(), versions: JSON.parse(JSON.stringify(x.versions || {})), starts: x.starts || '', ends: x.ends || '' };
  render();
  document.getElementById('sales-owner')?.scrollIntoView({ block: 'start' });
  document.getElementById('sale-name')?.focus();
}
function cancelSaleEdit() { state.saleForm = { name: '', kind: 'percent', value: '', designs: [], starts: '', ends: '' }; render(); }
function toggleSale(id) { saveSales((state.settings.sales || []).map(x => x.id === id ? { ...x, live: x.live === false } : x)); }
function removeSale(id) { if (confirm('Remove this sale?')) saveSales((state.settings.sales || []).filter(x => x.id !== id)); }

// ── Pictures from 3D files (STL / 3MF) ───────────────────────────────────────
// Owner mode only. The files are read in the browser and are never uploaded or saved: only the finished
// pictures (the whole unit from the front and from the back, every part its own solid color) are saved, as the
// design's colorMap. Parts switched off are left out of the drawing completely, and the Detail slider melts
// small features (clips, mechanisms) into simple shapes, so the customer picture is an illustration.
// Because the site draws each part in a color it picked itself, it already knows which area is which part.
let CM3D = null;   // { formId, parts: [{ uid, name, tris: Float32Array (9 numbers per triangle), show, size }], detail, turn, style, up }
const CM3D_MAX_PARTS = 12, CM3D_OUTLINE = '#1a1a1a', cm3dCache = new Map();
let cm3dUid = 0, cm3dTimer = 0;

// Binary or text STL -> Float32Array of triangles (9 numbers each), or null.
function cm3dParseStl(buf) {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 84) {
    const dv = new DataView(buf), n = dv.getUint32(80, true);
    if (84 + n * 50 === bytes.length && n > 0) {
      const out = new Float32Array(n * 9);
      for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; for (let k = 0; k < 9; k++) out[t * 9 + k] = dv.getFloat32(o + k * 4, true); }
      return out;
    }
  }
  const text = new TextDecoder().decode(bytes), nums = [], re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  let m;
  while ((m = re.exec(text))) nums.push(+m[1], +m[2], +m[3]);
  return nums.length >= 9 && nums.length % 9 === 0 && nums.every(Number.isFinite) ? Float32Array.from(nums) : null;
}

// The few files we need from a .3mf (a zip): name -> a function that returns its bytes.
function cm3dUnzip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf), files = new Map();
  let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65600); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip');
  const count = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u8.subarray(start, start + csize);
    if (/\.model$/i.test(name)) files.set(name.replace(/^\//, ''), async () => method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
    p += 46 + nlen + elen + clen;
  }
  return files;
}
function cm3dMatrix(s) {
  const a = String(s || '').trim().split(/\s+/).map(Number);
  return a.length === 12 && a.every(Number.isFinite) ? a : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
}
// Apply `a` first, then `b` (3MF writes row vectors: x' = x*m0 + y*m3 + z*m6 + m9).
function cm3dCompose(a, b) {
  const big = m => [[m[0], m[1], m[2], 0], [m[3], m[4], m[5], 0], [m[6], m[7], m[8], 0], [m[9], m[10], m[11], 1]], A = big(a), B = big(b), r = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) r.push(A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j] + A[i][3] * B[3][j]);
  return r;
}
// A .3mf -> [{ name, tris }] (every item on the plate, components merged into one part).
async function cm3dParse3mf(buf) {
  const files = cm3dUnzip(buf), docs = {};
  for (const [name, get] of files) docs[name] = new DOMParser().parseFromString(new TextDecoder().decode(await get()), 'application/xml');
  const objects = new Map();
  for (const [path, doc] of Object.entries(docs)) for (const o of doc.getElementsByTagName('object')) {
    const key = path + '|' + o.getAttribute('id'), name = o.getAttribute('name') || '', mesh = o.getElementsByTagName('mesh')[0];
    if (mesh) {
      const vs = mesh.getElementsByTagName('vertex'), ts = mesh.getElementsByTagName('triangle'), v = new Float32Array(vs.length * 3), t = new Uint32Array(ts.length * 3);
      for (let i = 0; i < vs.length; i++) { v[i * 3] = +vs[i].getAttribute('x'); v[i * 3 + 1] = +vs[i].getAttribute('y'); v[i * 3 + 2] = +vs[i].getAttribute('z'); }
      for (let i = 0; i < ts.length; i++) { t[i * 3] = +ts[i].getAttribute('v1'); t[i * 3 + 1] = +ts[i].getAttribute('v2'); t[i * 3 + 2] = +ts[i].getAttribute('v3'); }
      objects.set(key, { name, v, t });
    } else {
      objects.set(key, { name, comps: [...o.getElementsByTagName('component')].map(c => ({ path: (c.getAttribute('p:path') || path).replace(/^\//, ''), id: c.getAttribute('objectid'), m: cm3dMatrix(c.getAttribute('transform')) })) });
    }
  }
  const emit = (key, m, out, depth) => {
    const o = objects.get(key);
    if (!o || depth > 8) return;
    if (o.t) {
      const p = (i, k) => { const x = o.v[i * 3], y = o.v[i * 3 + 1], z = o.v[i * 3 + 2]; return m[k] * x + m[k + 3] * y + m[k + 6] * z + m[k + 9]; };
      for (let t = 0; t < o.t.length; t += 3) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) out.push(p(o.t[t + c], k));
    } else (o.comps || []).forEach(c => emit(c.path + '|' + c.id, cm3dCompose(c.m, m), out, depth + 1));
  };
  const parts = [];
  const main = Object.keys(docs).find(n => docs[n].getElementsByTagName('item').length) || '';
  const items = main ? [...docs[main].getElementsByTagName('item')] : [];
  const list = items.length ? items.map(it => ({ key: main + '|' + it.getAttribute('objectid'), m: cm3dMatrix(it.getAttribute('transform')) }))
    : [...objects.keys()].filter(k => objects.get(k).t).map(k => ({ key: k, m: cm3dMatrix('') }));
  list.forEach((it, n) => {
    const out = [];
    emit(it.key, it.m, out, 0);
    if (out.length >= 9) parts.push({ name: (objects.get(it.key) || {}).name || `Part ${n + 1}`, tris: Float32Array.from(out) });
  });
  return parts;
}

// Separate pieces of one mesh (triangles that share corners belong together), biggest first.
function cm3dShells(tris) {
  const n = tris.length / 9, q = x => Math.round(x * 1000), seen = new Map(), parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const key = q(tris[t * 9 + k * 3]) + ',' + q(tris[t * 9 + k * 3 + 1]) + ',' + q(tris[t * 9 + k * 3 + 2]), o = seen.get(key);
    if (o === undefined) seen.set(key, t); else { const a = find(o), b = find(t); if (a !== b) parent[a] = b; }
  }
  const groups = new Map();
  for (let t = 0; t < n; t++) { const r = find(t); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); }
  return [...groups.values()].sort((a, b) => b.length - a.length).map(list => {
    const out = new Float32Array(list.length * 9);
    list.forEach((t, i) => out.set(tris.subarray(t * 9, t * 9 + 9), i * 9));
    return out;
  });
}
function cm3dBounds(list) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  list.forEach(tris => { for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { const v = tris[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } });
  return { lo, hi, diag: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1 };
}

// Detail 100 keeps the shape as it is; lower values merge corners that sit close together (a bigger grid each
// step), so notches, teeth and small mechanisms melt into simple rounded shapes. -> { v, i } (indexed mesh).
function cm3dSimplify(tris, detail, lo, diag) {
  const cell = diag * (0.0004 + (detail >= 100 ? 0 : Math.pow(1 - detail / 100, 2) * 0.05));
  const ids = new Map(), sum = [], cnt = [], idx = [];
  const at = (x, y, z) => {
    const key = Math.floor((x - lo[0]) / cell) + Math.floor((y - lo[1]) / cell) * 65536 + Math.floor((z - lo[2]) / cell) * 4294967296;
    let i = ids.get(key);
    if (i === undefined) { i = cnt.length; ids.set(key, i); cnt.push(0); sum.push(0, 0, 0); }
    sum[i * 3] += x; sum[i * 3 + 1] += y; sum[i * 3 + 2] += z; cnt[i]++;
    return i;
  };
  for (let t = 0; t < tris.length; t += 9) {
    const a = at(tris[t], tris[t + 1], tris[t + 2]), b = at(tris[t + 3], tris[t + 4], tris[t + 5]), c = at(tris[t + 6], tris[t + 7], tris[t + 8]);
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  const v = new Float32Array(cnt.length * 3);
  for (let i = 0; i < cnt.length; i++) { v[i * 3] = sum[i * 3] / cnt[i]; v[i * 3 + 1] = sum[i * 3 + 1] / cnt[i]; v[i * 3 + 2] = sum[i * 3 + 2] / cnt[i]; }
  return { v, i: Uint32Array.from(idx) };
}
// A shading normal for each triangle corner: neighbors that bend away less than ~40 degrees are averaged
// (smooth curves), sharper edges stay crisp. -> Float32Array, 9 numbers per triangle.
function cm3dCorners(mesh) {
  const { v, i } = mesh, nt = i.length / 3, fn = new Float32Array(nt * 3), fa = new Float32Array(nt * 3), start = new Uint32Array(v.length / 3 + 1);
  for (let t = 0; t < nt; t++) {
    const a = i[t * 3] * 3, b = i[t * 3 + 1] * 3, c = i[t * 3 + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    fa[t * 3] = x; fa[t * 3 + 1] = y; fa[t * 3 + 2] = z; fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l;
    for (let k = 0; k < 3; k++) start[i[t * 3 + k] + 1]++;
  }
  for (let k = 0; k < start.length - 1; k++) start[k + 1] += start[k];
  const fill = start.slice(0, -1), list = new Uint32Array(nt * 3);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) list[fill[i[t * 3 + k]]++] = t;
  const out = new Float32Array(nt * 9);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const vi = i[t * 3 + k];
    let x = 0, y = 0, z = 0;
    for (let s = start[vi]; s < start[vi + 1]; s++) {
      const u = list[s];
      if (fn[t * 3] * fn[u * 3] + fn[t * 3 + 1] * fn[u * 3 + 1] + fn[t * 3 + 2] * fn[u * 3 + 2] > 0.76) { x += fa[u * 3]; y += fa[u * 3 + 1]; z += fa[u * 3 + 2]; }
    }
    const l = Math.hypot(x, y, z) || 1, o = t * 9 + k * 3;
    out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
  }
  return out;
}
// The solid color a part is drawn in (well spread hues, so the site can tell the parts apart exactly).
function cm3dHex(j) { return cmHex(cmFromHsl((j * 0.61803398875) % 1, 0.85, 0.5)); }

// Draws the parts ([{ mesh, corners }] in order) from one side. -> { width, height, data (RGBA), shares, centers, hexes }
function cm3dRender(parts, o) {
  const SS = 2, size = o.size || 420, a = (o.turn || 0) * Math.PI / 180, e = (o.tilt == null ? 25 : o.tilt) * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), flat = o.style === 'illustrated';
  const proj = (x, y, z) => {
    if (o.up === 'y') { const t = y; y = -z; z = t; }
    const x1 = x * ca - y * sa, y1 = x * sa + y * ca;
    return [x1, y1 * se + z * ce, y1 * ce - z * se];   // across, up, away from the camera
  };
  const light = (() => { const l = Math.hypot(-0.45, 0.55, -0.7); return [-0.45 / l, 0.55 / l, -0.7 / l]; })();
  const views = parts.map(p => {
    const n = p.mesh.v.length / 3, pv = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { const r = proj(p.mesh.v[k * 3], p.mesh.v[k * 3 + 1], p.mesh.v[k * 3 + 2]); pv[k * 3] = r[0]; pv[k * 3 + 1] = r[1]; pv[k * 3 + 2] = r[2]; }
    return pv;
  });
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  views.forEach(pv => { for (let k = 0; k < pv.length; k += 3) { if (pv[k] < x0) x0 = pv[k]; if (pv[k] > x1) x1 = pv[k]; if (pv[k + 1] < y0) y0 = pv[k + 1]; if (pv[k + 1] > y1) y1 = pv[k + 1]; } });
  const rx = (x1 - x0) || 1, ry = (y1 - y0) || 1, pad = 0.03 * size * SS, sc = (size * SS * 0.94) / Math.max(rx, ry);
  const Wo = Math.max(2, Math.ceil(rx * sc / SS + 0.06 * size)), Ho = Math.max(2, Math.ceil(ry * sc / SS + 0.06 * size)), W = Wo * SS, H = Ho * SS;
  const ox = (W - rx * sc) / 2, oy = (H - ry * sc) / 2;
  const zb = new Float32Array(W * H).fill(Infinity), id = new Uint8Array(W * H).fill(255), sh = new Float32Array(W * H);
  const shadeOf = (nx, ny, nz) => {
    const r = proj(nx, ny, nz);
    const f = r[2] > 0 ? -1 : 1;   // two-sided: a surface turned away is lit as if turned toward us
    const d = Math.max(0, f * (r[0] * light[0] + r[1] * light[1] + r[2] * light[2]));
    return 0.42 + 0.58 * d;
  };
  parts.forEach((p, pi) => {
    const pv = views[pi], { i, } = p.mesh, cn = p.corners;
    for (let t = 0; t < i.length / 3; t++) {
      const X = [], Y = [], Z = [], S = [];
      for (let k = 0; k < 3; k++) {
        const vi = i[t * 3 + k] * 3;
        X.push((pv[vi] - x0) * sc + ox); Y.push(H - ((pv[vi + 1] - y0) * sc + oy)); Z.push(pv[vi + 2]);
        S.push(shadeOf(cn[t * 9 + k * 3], cn[t * 9 + k * 3 + 1], cn[t * 9 + k * 3 + 2]));
      }
      const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
      if (Math.abs(area) < 1e-9) continue;
      const minX = Math.max(0, Math.floor(Math.min(X[0], X[1], X[2]))), maxX = Math.min(W - 1, Math.ceil(Math.max(X[0], X[1], X[2])));
      const minY = Math.max(0, Math.floor(Math.min(Y[0], Y[1], Y[2]))), maxY = Math.min(H - 1, Math.ceil(Math.max(Y[0], Y[1], Y[2])));
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((X[1] - px) * (Y[2] - py) - (X[2] - px) * (Y[1] - py)) / area;
        const w1 = ((X[2] - px) * (Y[0] - py) - (X[0] - px) * (Y[2] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const z = w0 * Z[0] + w1 * Z[1] + w2 * Z[2], q = y * W + x;
        if (z < zb[q]) { zb[q] = z; id[q] = pi; sh[q] = w0 * S[0] + w1 * S[1] + w2 * S[2]; }
      }
    }
  });
  const rgb = parts.map((p, j) => cmRgb(cm3dHex(j))), line = cmRgb(CM3D_OUTLINE), band = s => (s < 0.5 ? 0.55 : s < 0.68 ? 0.7 : s < 0.84 ? 0.86 : 1);
  const edge = new Uint8Array(W * H);
  if (flat) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = y * W + x;
    if (id[q] === 255) continue;
    if ((x >= 2 && id[q - 2] !== id[q]) || (x < W - 2 && id[q + 2] !== id[q]) || (y >= 2 && id[q - 2 * W] !== id[q]) || (y < H - 2 && id[q + 2 * W] !== id[q])) edge[q] = 1;
  }
  const data = new Uint8ClampedArray(Wo * Ho * 4), shares = new Array(parts.length).fill(0), sx = new Float64Array(parts.length), sy = new Float64Array(parts.length);
  let covered = 0, hasLine = 0;
  for (let y = 0; y < Ho; y++) for (let x = 0; x < Wo; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
      const q = (y * SS + dy) * W + x * SS + dx, pi = id[q];
      if (pi === 255) continue;
      n++; covered++;
      if (edge[q]) { r += line[0]; g += line[1]; b += line[2]; hasLine++; }
      else { const s = flat ? band(sh[q]) : sh[q]; r += rgb[pi][0] * s; g += rgb[pi][1] * s; b += rgb[pi][2] * s; shares[pi]++; sx[pi] += x * SS + dx; sy[pi] += y * SS + dy; }
    }
    const o2 = (y * Wo + x) * 4;
    if (n) { data[o2] = r / n; data[o2 + 1] = g / n; data[o2 + 2] = b / n; data[o2 + 3] = 255 * n / (SS * SS); }
  }
  const total = covered || 1;
  return {
    width: Wo, height: Ho, data, hexes: parts.map((p, j) => cm3dHex(j)),
    shares: shares.map(n => Math.round(n / total * 1000) / 1000), lineShare: Math.round(hasLine / total * 1000) / 1000,
    centers: shares.map((n, j) => (n ? [sx[j] / n / SS, sy[j] / n / SS] : null))
  };
}

// ── The owner's panel ──
function cm3dFormOk() { const f = state.galleryForm; if (CM3D && (!f || CM3D.formId !== f.id)) CM3D = null; return CM3D; }
function cm3dVisible() { return CM3D ? CM3D.parts.filter(p => p.show).slice(0, CM3D_MAX_PARTS) : []; }
function cm3dDraw(size, turn) {
  const all = CM3D.parts.map(p => p.tris), { lo, diag } = cm3dBounds(all), vis = cm3dVisible();
  const parts = vis.map(p => {
    const key = `${p.uid}|${CM3D.detail}`;
    if (!cm3dCache.has(key)) { const mesh = cm3dSimplify(p.tris, CM3D.detail, lo, diag); cm3dCache.set(key, { mesh, corners: cm3dCorners(mesh) }); }
    return cm3dCache.get(key);
  });
  return cm3dRender(parts, { size, turn, up: CM3D.up, style: CM3D.style });
}
function renderCm3d() {
  cm3dFormOk();
  const vis = cm3dVisible(), many = CM3D && CM3D.parts.filter(p => p.show).length > CM3D_MAX_PARTS;
  return `<details class="cm-3d" id="cm-3d" ${CM3D ? 'open' : ''}><summary>Make the picture from 3D files (STL or 3MF)</summary>
    <div class="field-help">Pick one STL file per part (the file name becomes the part name) or one 3MF. The site draws the whole unit from the front and the back, each part in its own color, and matches every area to its part for you. <strong>Your files are read on this device only. They are never uploaded or saved: only the finished pictures are.</strong></div>
    <label class="btn-sm">Choose STL or 3MF files<input type="file" id="cm3d-files" accept=".stl,.3mf" multiple onchange="cm3dChosen(this.files); this.value='';" style="display:none;" /></label>
    <span class="field-help" id="cm3d-status" role="status"></span>
    ${CM3D ? `
      <div class="cm3d-parts">${CM3D.parts.map((p, n) => {
        const j = vis.indexOf(p);
        return `<div class="cm3d-part"><span class="swatch" style="background:${j >= 0 ? esc(cm3dHex(j)) : '#c8c8c8'}" aria-hidden="true"></span>
          <input type="text" id="cm3d-name-${n}" value="${esc(p.name)}" maxlength="80" aria-label="Part ${n + 1} name" oninput="CM3D.parts[${n}].name = this.value" />
          <label class="special-order-check"><input type="checkbox" id="cm3d-show-${n}" ${p.show ? 'checked' : ''} onchange="cm3dShow(${n}, this.checked)" /> Show in the picture</label>
          <span class="field-help">${esc(p.size.map(x => Math.round(x * 10) / 10).join(' x '))}</span>
          <button type="button" class="btn-sm" id="cm3d-split-${n}" onclick="cm3dSplit(${n})">Split into pieces</button>
          <button type="button" class="btn-sm danger" id="cm3d-remove-${n}" onclick="cm3dRemove(${n})">Remove</button></div>`;
      }).join('')}</div>
      ${many ? `<div class="alert error" style="display:block;">Only the first ${CM3D_MAX_PARTS} parts that are switched on are drawn. Switch some off, or join pieces into one file.</div>` : ''}
      <div class="field"><label for="cm3d-detail">Detail: <span id="cm3d-detail-val">${CM3D.detail}</span></label>
        <input type="range" id="cm3d-detail" min="0" max="100" value="${CM3D.detail}" oninput="cm3dSet('detail', this.value)" />
        <div class="field-help">Move left to simplify: small clips, teeth and mechanisms melt into plain shapes. Move right for the exact shape.</div></div>
      <div class="field"><label for="cm3d-turn">Turn the model: <span id="cm3d-turn-val">${CM3D.turn}</span> degrees</label>
        <input type="range" id="cm3d-turn" min="0" max="359" value="${CM3D.turn}" oninput="cm3dSet('turn', this.value)" />
        <div class="field-help">The back picture is drawn from the opposite side.</div></div>
      <div class="field cm3d-row"><label for="cm3d-style">Style</label>
        <select id="cm3d-style" onchange="cm3dSet('style', this.value)"><option value="illustrated" ${CM3D.style === 'illustrated' ? 'selected' : ''}>Illustration (flat shading, outlines)</option><option value="smooth" ${CM3D.style === 'smooth' ? 'selected' : ''}>Smooth shading</option></select>
        <label for="cm3d-up">Which way is up?</label>
        <select id="cm3d-up" onchange="cm3dSet('up', this.value)"><option value="z" ${CM3D.up === 'z' ? 'selected' : ''}>Z (most slicers)</option><option value="y" ${CM3D.up === 'y' ? 'selected' : ''}>Y</option></select></div>
      <div class="cm3d-preview"><div><canvas id="cm3d-front" class="cm3d-prev" role="img" aria-label="Front view preview"></canvas><div class="field-help">Front</div></div>
        <div><canvas id="cm3d-back" class="cm3d-prev" role="img" aria-label="Back view preview"></canvas><div class="field-help">Back</div></div></div>
      <ul class="cm-live-legend" id="cm3d-legend">${vis.map((p, j) => `<li><span class="swatch" style="background:${esc(cm3dHex(j))}" aria-hidden="true"></span>${j + 1}. ${esc(p.name)}</li>`).join('')}</ul>
      <div class="field-help">Parts switched off are left out of both pictures completely. Anything you want to keep private: switch it off.</div>
      <button type="button" class="btn-primary" id="cm3d-use" onclick="cm3dUse()" ${vis.length ? '' : 'disabled'}>Use these pictures</button>
      <button type="button" class="btn-sm" id="cm3d-dims" onclick="cm3dFillSize()">Use the model's size in "Size and material"</button>
      <button type="button" class="btn-sm danger" id="cm3d-clear" onclick="cm3dClear()">Clear the files</button>
    ` : ''}
  </details>`;
}
function cm3dSay(t) { const s = document.getElementById('cm3d-status'); if (s) s.textContent = t; }
async function cm3dChosen(files) {
  const f = state.galleryForm;
  if (!f || !files || !files.length) return;
  if (!CM3D || CM3D.formId !== f.id) { CM3D = { formId: f.id, parts: [], detail: 55, turn: 30, style: 'illustrated', up: 'z' }; cm3dCache.clear(); }
  cm3dSay('Reading the files...');
  const bad = [];
  for (const file of Array.from(files)) {
    try {
      if (file.size > 250 * 1024 * 1024) throw new Error('big');
      const buf = await file.arrayBuffer(), list = /\.3mf$/i.test(file.name) ? await cm3dParse3mf(buf) : [{ name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Part', tris: cm3dParseStl(buf) }];
      const ok = list.filter(x => x.tris && x.tris.length >= 9);
      if (!ok.length) throw new Error('empty');
      ok.forEach(x => { if (CM3D.parts.length < 20) { const b = cm3dBounds([x.tris]); CM3D.parts.push({ uid: ++cm3dUid, name: x.name, tris: x.tris, show: true, size: [b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]] }); } });
    } catch (e) { bad.push(file.name); }
  }
  render();
  cm3dSay(bad.length ? `Couldn't read: ${bad.join(', ')}. Use binary or text STL files, or a 3MF.` : `Added ${CM3D.parts.length} part${CM3D.parts.length === 1 ? '' : 's'}. Switch off anything you don't want in the picture.`);
}
function cm3dShow(n, on) { if (CM3D && CM3D.parts[n]) { CM3D.parts[n].show = !!on; render(); document.getElementById(`cm3d-show-${n}`)?.focus(); } }
function cm3dRemove(n) { if (!CM3D) return; CM3D.parts.splice(n, 1); if (!CM3D.parts.length) CM3D = null; render(); }
function cm3dClear() { CM3D = null; cm3dCache.clear(); render(); }
function cm3dSplit(n) {
  const p = CM3D && CM3D.parts[n];
  if (!p) return;
  const shells = cm3dShells(p.tris);
  if (shells.length < 2) { cm3dSay(`"${p.name}" is one solid piece, so there is nothing to split.`); return; }
  const made = shells.slice(0, 20).map((tris, k) => { const b = cm3dBounds([tris]); return { uid: ++cm3dUid, name: `${p.name} ${k + 1}`, tris, show: true, size: [b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]] }; });
  CM3D.parts.splice(n, 1, ...made);
  render();
  cm3dSay(`Split "${p.name}" into ${made.length} pieces. Rename them, and switch off any you don't want shown.`);
}
function cm3dSet(key, val) {
  if (!CM3D) return;
  CM3D[key] = key === 'detail' || key === 'turn' ? Number(val) : String(val);
  const s = document.getElementById(`cm3d-${key}-val`);
  if (s) s.textContent = CM3D[key];
  cm3dSchedule();
}
function cm3dSchedule() { clearTimeout(cm3dTimer); cm3dTimer = setTimeout(cm3dPaint, 140); }
// The two live previews, with each part's number written on it (numbers are only on the preview, never saved).
function cm3dPaint() {
  const fc = document.getElementById('cm3d-front'), bc = document.getElementById('cm3d-back');
  if (!CM3D || !fc || !bc) return;
  if (!cm3dVisible().length) { [fc, bc].forEach(c => c.getContext('2d').clearRect(0, 0, c.width, c.height)); return; }
  [[fc, CM3D.turn], [bc, CM3D.turn + 180]].forEach(([c, turn]) => {
    const r = cm3dDraw(420, turn);
    c.width = r.width; c.height = r.height;
    const ctx = c.getContext('2d');
    ctx.putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
    ctx.font = `bold ${Math.max(12, Math.round(r.width / 22))}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    r.centers.forEach((p, j) => {
      if (!p) return;
      const t = String(j + 1), w = ctx.measureText(t).width + 10;
      ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillRect(p[0] - w / 2, p[1] - 11, w, 22);
      ctx.fillStyle = '#111'; ctx.fillText(t, p[0], p[1]);
    });
    c.dataset.drawn = '1';
  });
}
function cm3dFillSize() {
  const f = state.galleryForm;
  if (!f || !CM3D) return;
  const b = cm3dBounds(CM3D.parts.map(p => p.tris)), d = [b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]].map(x => Math.round(x / 10 * 10) / 10);
  const [w, deep, h] = CM3D.up === 'y' ? [d[0], d[2], d[1]] : [d[0], d[1], d[2]];
  f.dimH = String(h); f.dimW = String(w); f.dimD = String(deep); f.dimUnit = 'cm';
  render();
  cm3dSay(`Size set to ${h} x ${w} x ${deep} cm (height, width, depth), assuming the files are in millimetres. Change it under "Size and material" if needed.`);
}
async function cm3dUse() {
  const f = state.galleryForm, token = getOwnerToken();
  if (!f || !CM3D) return;
  const vis = cm3dVisible();
  if (!vis.length) { cm3dSay('Switch on at least one part to show.'); return; }
  if (!token) { cm3dSay('Please log in again to upload.'); return; }
  cm3dSay('Drawing and saving the pictures...');
  try {
    const front = cm3dDraw(900, CM3D.turn), back = cm3dDraw(900, CM3D.turn + 180);
    const save = async (r, tag) => {
      const c = document.createElement('canvas'), img = new ImageData(r.data, r.width, r.height);
      c.width = r.width; c.height = r.height; c.getContext('2d').putImageData(img, 0, 0);
      const blob = await new Promise(res => c.toBlob(res, 'image/png'));
      if (!blob) throw new Error('png failed');
      const path = `${f.id}/colors-${tag}-${Date.now()}.png`;
      await uploadStoredPhoto(path, blob, token, false, 'image/png');
      const photo = GALLERY_PUBLIC_PREFIX + path;
      cmImages.set(photo, Promise.resolve(img));
      return photo;
    };
    const photo = await save(front, 'front'), photoAlt = await save(back, 'back');
    // Each shown part becomes (or finds) a part of the design with the same name.
    f.parts = f.parts || [];
    const ids = vis.map((p, j) => {
      const name = String(p.name || `Part ${j + 1}`).trim();
      let part = f.parts.find(x => String(x.name || '').trim().toLowerCase() === name.toLowerCase());
      if (!part && f.parts.length < 20) { part = { id: 'p' + Date.now().toString(36) + j, name, grams: '', photo: '' }; f.parts.push(part); }
      return part ? part.id : '';
    });
    const regions = vis.map((p, j) => ({ hexes: [front.hexes[j]], share: front.shares[j], part: ids[j] }));
    if (CM3D.style === 'illustrated' && front.lineShare > 0) regions.push({ hexes: [CM3D_OUTLINE], share: front.lineShare, part: '' });
    state.cmJoin = [];
    f.colorMap = { photo, photoAlt, regions, combos: (f.colorMap && f.colorMap.combos) || [] };
    render();
    cm3dSay(`Done: ${vis.length} part${vis.length === 1 ? '' : 's'} matched, front and back pictures added. Add color ideas, then save the design.`);
    softNote('Pictures made from your 3D files. Remember to save.');
  } catch (e) {
    console.error('3D picture error:', e);
    cm3dSay("Couldn't make or upload the pictures. Check that you're logged in and try again.");
  }
}


// ── NEW LOOK PREVIEW (owner only) ────────────────────────────────────────────
// A modern restyle of the Shop home page, drawn from the real settings and designs. It lives only on the owner's
// Help > "New look preview" page (frame `.nl`, styles at the end of styles.css, every rule scoped under `.nl`), so
// customers never get it. The frame is `inert`: nothing inside it can be tapped.
function renderNewLookPage() {
  if (!document.getElementById('nl-font')) {
    const l = document.createElement('link'); l.id = 'nl-font'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;600;800&display=swap';
    document.head.appendChild(l);
  }
  const mode = state.nlMode || 'auto', phone = !!state.nlPhone;
  const pick = (k, label, cur, go) => `<button type="button" class="btn-sm" id="nl-${k}" aria-pressed="${cur}" onclick="${go}">${label}</button>`;
  const published = state.gallery.filter(g => g.published && !isAccessory(g));
  const gal = state.galleryLoaded ? renderGalleryTab() : '<div class="empty-state"><div class="empty-state-text">Loading...</div></div>';
  return `<div class="card" id="nl-controls"><h2 class="card-title">New look preview</h2>
    <p class="field-help">This is your real home page (${published.length} design${published.length === 1 ? '' : 's'}, your about text, reviews and how it works) in a modern style. Only you can see it here; customers still see the current look. Nothing in the preview can be tapped.</p>
    <div class="nl-ctl"><span class="field-help">Size:</span>
      ${pick('wide', 'Wide', !phone, 'state.nlPhone = false; render();')}${pick('phone', 'Phone', phone, 'state.nlPhone = true; render();')}
      <span class="field-help">Colors:</span>
      ${pick('auto', 'Match my device', mode === 'auto', "state.nlMode = 'auto'; render();")}${pick('light', 'Light', mode === 'light', "state.nlMode = 'light'; render();")}${pick('dark', 'Dark', mode === 'dark', "state.nlMode = 'dark'; render();")}</div>
    <p class="field-help">To use it for real, tell me "make the new look live".</p></div>
  <div class="nl-stage"><div class="nl nl-${mode}${phone ? ' nl-phone' : ''}" inert aria-label="Preview of the new look">
    <header class="nl-top"><div class="nl-logo">SoloPrint</div>
      <ul class="nl-menu"><li class="on">${esc(galleryName())}</li><li>${esc(t('navJobs'))}</li></ul></header>
    <section class="nl-hero"><h1>3D prints, made for you.</h1>
      <p>Pick something from the shop or tell me what you need. You get a quote first, and pay by Venmo only once you say yes.</p>
      <span class="nl-cta">Start a request</span></section>
    <div class="nl-body">${gal}</div>
  </div></div>`;
}


// Every review of this design (Etsy or SoloPrint) with a photo gallery of the pictures in them, right under the order
// button on the design page. Reviews are matched to a design by `designId` (set when approved, or when Etsy reviews are imported).
function renderDesignReviews(g) {
  if (!featureOn('reviews')) return '';
  const mine = (state.settings.reviews || []).filter(r => r.designId === g.id);
  if (!mine.length) return '';
  const pics = [];
  mine.forEach(r => (r.photos || []).forEach(u => pics.push({ u, who: r.name || 'A customer' })));
  const gallery = pics.length ? `<div class="review-gallery" id="review-gallery" aria-label="Photos from reviews of ${esc(g.title || 'this design')}">${pics.slice(0, 12).map(x =>
    `<a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer"><img src="${esc(x.u)}" alt="Photo from ${esc(x.who)}'s review" loading="lazy" /></a>`).join('')}</div>` : '';
  const counts = {};
  mine.forEach(r => { const k = reviewSourceName(r); counts[k] = (counts[k] || 0) + 1; });
  const from = Object.keys(counts).map(k => `${counts[k]} on ${k}`).join(' · ');
  return `<div id="design-reviews">${gallery ? `<div class="card"><h3 class="card-title">Photos from reviews</h3>${gallery}</div>` : ''}${renderReviews(mine, `Reviews for this design (${from})`, true)}</div>`;
}


// Where a review came from: blank = SoloPrint.
const REVIEW_SOURCES = [['', 'SoloPrint'], ['etsy', 'Etsy'], ['google', 'Google'], ['facebook', 'Facebook'], ['yelp', 'Yelp'], ['other', 'Somewhere else']];
function reviewSourceName(r) {
  if (r && r.source === 'other') return r.sourceName || 'elsewhere';
  const hit = REVIEW_SOURCES.find(x => x[0] === (r && r.source || ''));
  return hit ? hit[1] : 'SoloPrint';
}
// Owner: reviews added in this visit show first and open; the rest are folded (tap to open and edit).
function reviewEditOrder(list) {
  const fresh = state.reviewNew || [];
  const idx = list.map((r, n) => n);
  return [...idx.filter(n => fresh.includes(list[n].id)).reverse(), ...idx.filter(n => !fresh.includes(list[n].id))];
}
function addReviewByHand() {
  const id = settingsId();
  state.reviewNew = [...(state.reviewNew || []), id];
  state.settingsDraft.reviews.push({ id, name: '', text: '', designId: '', source: '' });
  render();
}
function reviewToggle(id, open) {
  state.reviewOpen = (state.reviewOpen || []).filter(x => x !== id);
  if (open) state.reviewOpen.push(id);
}
function renderReviewEditCard(r, n, designs) {
  const isNew = (state.reviewNew || []).includes(r.id), open = isNew || (state.reviewOpen || []).includes(r.id);
  const R = `state.settingsDraft.reviews[${n}]`;
  const stars = r.rating ? `${r.rating}★` : 'no stars';
  const summary = `<summary class="review-edit-sum"><strong>${esc(r.name || 'New review')}</strong> · ${esc(stars)} · on ${esc(reviewSourceName(r))}${(r.photos || []).length ? ` · ${(r.photos || []).length} photo${r.photos.length === 1 ? '' : 's'}` : ''}<span class="review-edit-snip">${esc((r.text || '').slice(0, 90))}</span><span class="btn-sm review-edit-open">Edit</span></summary>`;
  return `<details class="item-block review-edit" ${open ? 'open' : ''} ontoggle="reviewToggle('${esc(r.id)}', this.open)">
    ${summary}
    <div class="field"><label>Customer name</label><input type="text" value="${esc(r.name)}" placeholder="Jane S." oninput="${R}.name = this.value" /></div>
    <div class="field"><label>Design (optional)</label>
      <select onchange="${R}.designId = this.value">
        <option value="">Not linked to a design</option>
        ${designs.map(g => `<option value="${esc(g.id)}" ${r.designId === g.id ? 'selected' : ''}>${esc(g.title || 'Untitled')}</option>`).join('')}
      </select></div>
    <div class="field"><label>Where it came from</label>
      <select id="rv-source-${n}" onchange="${R}.source = this.value; render();">
        ${REVIEW_SOURCES.map(x => `<option value="${x[0]}" ${(r.source || '') === x[0] ? 'selected' : ''}>${x[1]}</option>`).join('')}
      </select></div>
    ${r.source === 'other' ? `<div class="field"><label>Name of the place</label><input type="text" maxlength="30" value="${esc(r.sourceName || '')}" placeholder="e.g. Nextdoor" oninput="${R}.sourceName = this.value" /></div>` : ''}
    <div class="field"><label>Review</label><textarea placeholder="What they said" oninput="${R}.text = this.value">${esc(r.text)}</textarea></div>
    <div class="field"><label for="rv-stars-${n}">Stars</label><select id="rv-stars-${n}" onchange="${R}.rating = this.value ? Number(this.value) : null">
      <option value="">No stars shown</option>${[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1].map(v => `<option value="${v}" ${Number(r.rating) === v ? 'selected' : ''}>${v} star${v === 1 ? '' : 's'}</option>`).join('')}</select>
      ${r.date ? `<div class="field-help">Date ${esc(r.date)}</div>` : ''}</div>
    ${renderReviewPhotoEditor(r, n)}
    <button class="btn-sm danger" type="button" onclick="state.settingsDraft.reviews.splice(${n}, 1); render();">Remove review</button>
  </details>`;
}

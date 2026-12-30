# SoloPrint: guide for Claude Code

A one-person 3D-print shop site: customers request quotes, approve them, pay by Venmo and track orders;
the owner quotes, tracks production, filament stock and money. Plain HTML/CSS/JS (no build step),
Supabase for data, a Google Apps Script for emails. Read this before exploring; it should answer
"where does X live" without opening every file.

## The owner (who you're working for)

- Not a developer. Works mostly from a phone. Wants plain-language, step-by-step instructions with
  direct links for anything they must do by hand (Supabase SQL, Apps Script), and as few manual steps
  as possible.
- When a change is done and the checks pass, merge it to `main` and confirm it's live (they expect this).
- Has said no to: a shipping tool, "typical prices" on the site, a QR code, a custom domain, Stripe or any
  card payments (Venmo only; customers may also pay the automated price at checkout, see "Pay at checkout").
- Never add anything about veterans, military or "vets". (An early flyer's "vet" was misread; it means
  veterinarian, and the owner wants none of it on the site.)
- Prices, roll rules, reminder timing, the Venmo username, the material note, "How it works" and every
  email's wording are owner-editable on the site. Prefer adding a setting over hardcoding anything the
  owner might want to change.
- Doesn't want repeated boilerplate in replies: don't mention Help entries, test counts, "no SQL needed" or "all tests passed" unless something needs the owner's action. Say what changed in plain words, when it's live, and anything they must do.
- Keeps Claude usage down: don't watch PRs (no `subscribe_pr_activity`, no check-ins); open the PR, turn on
  auto-merge, and say it will be live in a few minutes (the site's "Updated N min ago" corner confirms it).
  Keep screenshots and repeat test runs to what a change needs. Whenever a request doesn't need Opus (wording,
  a color, a one-line fix, a quick question, a lookup, a checklist, a small doc edit), reply with only one line
  suggesting Sonnet (`/model`, or the app's model picker) and stop: don't start the task until the owner
  answers (they switch, then say go; if they answer without switching, just do it). Big features, tricky
  bugs and careful planning or research stay on Opus, with no suggestion.

## Open ideas (offered, not started)

- Automatic Supabase updates: a GitHub job running `supabase/*.sql` on merge via a `SUPABASE_ACCESS_TOKEN`
  secret; `email-trigger.sql` would first need to keep the saved webhook URL/secret when its placeholders are blank.
- Photos in order messages (site uploads both ways; Gmail attachments saved to the owner's Drive).
- Order-flow problems still open (diagram https://claude.ai/artifact/5tgxMcnutahHxZ6FkbpBpu): "Payment Requested" set at
  quote time. (The order desk fixed the phase-list quote skip, printing unpaid, paid-in-full final email, and the two
  emails for one payment.)

## Files

| File | What's in it |
| --- | --- |
| `index.html` | Page shell, link-preview tags, app manifest. Loads `email-templates.js`, `app.js`, `features.js`. |
| `email-templates.js` | **Shared with the email script.** Default email text (`EMAIL_TEMPLATES`, `{placeholders}`), shop rules and pricing (`RULE_DEFAULTS`, `shopRules`, `orderRules`, `printPrice`, `rollCharge`), leftover rolls (`leftoverRolls`, `itemParts`), `vacationText`. |
| `app.js` | Everything else on the site: state, Supabase calls, customer request form, My Requests. Orders opens with a "When do emails go out?" guide (`renderEmailGuide`, features.js) and every phase/payment/shipping change that emails the customer first asks (`confirmEmail`, `emailForPhase`, `emailForPayment`: keep these in step with Code.gs `emailsFor`; the Numbers page must never change a phase or payment step). Customer menu has a 4th button, FAQ (`faq` tab; hidden when no questions are live), and the FAQ also sits at the bottom of every customer page. Owner tabs: Orders (`dashboard`, "order desk", `renderOwnerDashboard`: a list of orders in tabs Needs me / Waiting on them / Done (`deskTone`, from `orderNeeds`), search looks in every tab; the chosen order beside it (`state.deskOrder`; on a phone separate screens, `state.deskOpen`). The order screen (`renderOwnerBatch`) has a 6-step bar (`deskStep`), ONE next-step card with one main button (`renderNextStep`: Send quote = `renderQuoteForm`/`approveBatch`, Confirm order `deskConfirm`, Deposit received / They paid it all `deskPayment` with an amount box, Printing done `deskPrinted` (paid in full: straight to ready_to_ship, no email), Payment received (also moves to ready_to_ship), Save tracking and mark Shipped `saveDeliveryInfo`, Handed over in person `deskHandOver`), each with an "Email ..." tickbox; one feed of messages, emails and steps (`renderOwnerConversation` + `orderEvents`); folded details (`renderOrderFolds`: their request, price, notes and photos, About customer with client notes and their other orders); rare actions only in the More menu (`renderOrderMenu`: change the quote, go back a step `deskBack`, print without a deposit `printWithoutDeposit`, fix numbers, delete). No phase or payment dropdowns: keep it that way. `focusOwnerOrder(id)` opens an order (used by `?admin=` links, notifications and Money & Sales); old tabs `orders`/`clients` map here through `MERGED_TABS`; sub-menu: Orders, "Fix numbers" = `numbers`; the Orders tab shows how many orders need the owner),  Designs (`gallery`; sub-menu Calculator & Models = `calculator` + saved models; under the calculator, "Compare several links" = `renderLinkCompare`/`compareLinks` in features.js, nothing saved), Money & Sales (`money` + `renderOwnerOrdersList`, every order by date, + sales data), Numbers page (`numbers`, `renderNumbersPage` in features.js: fix typed amounts on any order: deposit, balance and shipping deposit paid (`balancePaid`, `shippingDepositPaid`; paying everything marks the order paid), postage, refund sent (`refundSent`), special order roll, added charges), Settings (`settings`, sub-tabs in `SETTINGS_TABS`: about, colors (+ stock), prices, wording, vacation, reviews, emails, updates). Old tab ids map through `MERGED_TABS`. Owner top menu is Orders, Designs, Money & Sales, Settings, Help; Practice (`practice`) and Preview (`preview`) are Help's sub-menu (`ownerSection` = help) and the password card is Settings > Password (`renderSetPasswordCard(true)`); Settings sub-tabs are about (About, links & reviews: also the Customer reviews card), colors, prices, wording (Wording & FAQ: also site text and FAQ), features (Show / hide & vacation), emails, account (Password & updates; the old `reviews`, `password`, `updates` ids still open them through `SETTINGS_TAB_ALIASES`) (`SETTINGS_TAB_ALIASES` keep `text`/`faq`/`vacation` links working); the design form (first thing on Designs) has a labeled button row (`renderDesignOptions`: "Make this a pre-order", "Add accessories (n)", "Versions", "Color editions"; `toggleDesignOpt`, `state.galleryOpt` opens one section at a time); the owner's design cards show badges (pre-order, N accessories, "Accessory of ...") and an "Add accessories" shortcut (`editGalleryItemOpt`); customers see "Accessories available" on the gallery card and a jump button on the design page; **rule: anything a customer or the owner may need must be a visible labeled button, never buried;** the owner menu wraps to two rows on a phone so every button shows; folded sections (`.fold-card`) show an arrow and a bold title; the order's rare actions are the "More actions" button; under the design list the pre-order lists, people interested and one-tap set-ups sit in folds (`renderDesignFolds`); Money & Sales cards fold (`renderMoneyFolds`/`foldOwnerCards`: the first card stays open, the others open one at a time or with "Open all sections", `state.moneyFold`/`moneyOpenAll`; the jump buttons open a fold). Global functions called from inline `onclick`; `render()` redraws the whole page from `state`. |
| `features.js` | Newer features: Settings → Updates (`loadSiteUpdates`, merged PRs from GitHub), vacation mode, Order again, leftover-roll card, finished-print photos, reviews (form + owner approval), private notes, Filament tab, Money tab, Prices/Wording settings cards, site text/FAQ/show-hide settings, service worker registration. |
| `styles.css` | Theme variables on `:root` (retro purple, customers). Owner mode has its own plain white/grey/blue colors: `html.owner-mode` (set in `render()`) redefines the variables. Contrast is checked by the tests (WCAG 2.2 AA). |
| `api/design.js` | Vercel function: `/?design=<name>` links (rewritten here by `vercel.json`) get that design's title, description and photo in the link-preview tags. Its `designSlug` must match app.js (a test checks). Tested by `tests/share.test.js`. |
| `sw.js`, `manifest.webmanifest`, `icons/` | Install as an app. The service worker is network-first. A page left open keeps its old code: when `loadLastUpdate` (app.js) sees a production deploy newer than the one at page load (`pageDeployAt`), `showNewVersionBar` offers "Reload now". |
| `previews/*.jpg`, `tests/make-previews.js` | Small "where this shows" pictures in the Settings tabs (`AREA_PREVIEWS`, `areaPreview` in features.js), taken with sample content. Re-run the script after a big change to one of those areas. |
| `email/Code.gs` | The Apps Script: order emails (`emailsFor`), daily jobs (`sendQuoteReminders` runs quote reminders, review requests, roll reminders, Monday summary), weekly Drive backup, MakerWorld lookups, `healthCheck`. Contains an exact copy of `email-templates.js` between the `SHARED EMAIL TEMPLATES` markers. |
| `email/Loader.gs` | The only code pasted into Apps Script. Runs the latest `email/Code.gs` from GitHub `main` (checked every 15 min), keeps a saved copy, emails the owner on problems. |
| `supabase/*.sql` | Run by the owner in the Supabase SQL Editor, in this order: `security`, `gallery`, `email-trigger`, `library-and-backups`, `site-settings`, `owner-tools`, `drafts`, `queue`, `messages`, `order-links` (last: it holds every function customers can call). All must stay safe to re-run. |

## Owner login

Supabase Auth password login. "Keep me logged in on this device for 30 days" (`owner-remember`) stores the refresh token in
localStorage (`OWNER_REMEMBER_KEY`, `refreshOwnerSession`, also retried on a 401 in `supaFetch` and at start in `init`); unticked = the old
1-hour login. When the login runs out with the page open, `supaFetch` renews it or shows the login again (never asks as a logged-out visitor, which made the shop look empty); a failed owner load shows `#load-failed` (`state.loadFailed`) with Try again. Logout and "Log out everywhere" (`logoutEverywhere`, in the Change Password card) revoke the login on Supabase. New passwords go through
`weakPasswordReason` (12+ characters, no common words); the card lists safety tips. Supabase dashboard settings the owner can add: 2-step on the login Gmail,
Auth → Sessions "time-box"/"inactivity timeout" (Pro), and leaked-password protection (Pro).

## Payments wording

Venmo note (`venmoNote`, email-templates.js, shared): "SoloPrint" + up to 3 words of the first item + deposit / balance / full; never "order" or a number
(owner doesn't want it to look like a business). Every customer message about paying explains the choice (pay in full = one Venmo payment, or deposit now and
the rest later = two) and that the shipping deposit is only partly refunded, based on the real packaging and postage cost (quote, reminder, confirmed,
deposit, printing done, payment, shipped emails; site order action; `shippingDepositNote`). Keep that when editing these texts.

## One payment (no deposits)

Orders made on the request form carry `delivery` ('ship' | 'pickup', `renderDeliveryChoice` in the "Before you send" card, `state.delivery`, kept by `cleanBatch`); `payUpFront(order)` (shared, email-templates.js) is true for those. They pay ONE Venmo payment: `amountLeft` = total + `shipDue` (rule `shippingFee`, 0 for pickup); `depositAmount` = total; `finalPayment` = { fee: shipDue, remainder: 0 once paid }. The owner has one "Payment received" button (`renderNextStep` case 'deposit'; amount starts at `expectedPayment`). Paid in full goes straight through the old paid-in-full path (Printing done → Ready to ship with no extra email). The shipping deposit refund (postage typed with tracking) is unchanged. `shopRules` forces `depositPercent` 0 (the Settings field is gone), so `payWording` is always the pay-in-full wording; orders with no `delivery` (made earlier) keep their old way, including "Deposit received", the final payment and the shipping deposit at the end. New email variables `payNote`, `shippingNote`, `cancelNote` (`payExtras`): refund rule = full refund until printing starts; after that custom designs aren't refunded and past-work designs may get a partial refund. Pre-orders pay in full like everything else.

## Pay at checkout (automated price)

When a request is sent and every item has an automated price (`isBatchQuoteReady`) and it has a `delivery` choice, `submitBatch` saves `checkoutPay` { amount, at } on the order (`checkoutAmount`: `orderSum` + `shipDue`, so the print plus the shipping deposit when it ships; `cleanCheckoutPay` in `normalizeBatch`; `submit_job` needs no SQL change). Customers see "Pay $X by Venmo now" (`renderCheckoutPay`: in the sent note first, then on the order card until the owner confirms; site text `checkoutPayButton`/`checkoutPayNote`, switch `checkoutPay` in Settings > Show / hide). It is only an offer and a note: the order stays unpaid and follows the normal steps, the owner sees "Offered Venmo at checkout" on the order screen (`#checkout-owner-note`), matches it in Venmo, and refunds the difference or asks for more later. Emails: `customer_received` carries `{checkoutNote}` + `{checkoutLink}` (Code.gs `emailVars`, blank when switched off), `owner_new` has `{checkoutOwnerNote}`, quote and confirmed emails say `{paidEarlyNote}` ("if you already paid at checkout you don't need to pay again"). Not recorded as a deposit or payment on purpose: `finalPayment`/the confirmed email would then ask again.

## Etsy price list

Settings > Prices has "Etsy price list" (`renderEtsyPrices`, features.js; `etsyPrice(site, rules, addOn)` is shared in email-templates.js): each design's site price and the Etsy price that keeps it after Etsy's fees, `(site + etsyFeeFixed) / (1 - etsyFeePct/100)` rounded up to end in `etsyEnd` (.99); add-ons and variations skip the fixed fee. Defaults are 9.5%, $0.45, .99, editable in the "Etsy prices" boxes (rules, so `cleanRules` keeps them). Designs priced by the calculation get a row per material (`etsyColorTiers`: black or white, a regular color, a special color, each with its own $/g), set-price designs one row; optional parts become "+ Part" add-on rows. There is also a one-price calculator and "Copy this list". Nothing is saved except the three fee rules.

Designs > "Etsy calculator" (`etsycalc` tab, `renderEtsyCalcPage`, `etsyQuote`, features.js; owner only) takes one price plus shipping and an Offsite Ads rate and shows the Etsy price with each fee, using the same three rules; "Etsy → SoloPrint" goes the other way (`etsyReverseQuote`, no .99 rounding). Nothing is saved.

## Color ideas: reverse, save, share

On a design with parts and a color-ideas picture, customers see "Reverse colors" (`reverseColors`, `reverseCmColors`; only when exactly 2 different colors are on show; also on the request form's part colors, `reversePartColors`),
can save a combination with a name on their own device (`saveCmColors`, localStorage `soloprint_saved_colors_v1`, shown as "Name (mine)"), and send it (`sendCmColors`,
RPC `submit_color_idea` -> table `color_ideas`, owner-tools.sql; 20 waiting per design, 200 in all). The owner sees them on the Designs page (`renderColorIdeasInbox`),
is told on the bell (`colorIdeaNotifications`, loaded with the orders by `fetchColorIdeas`; tapping opens the inbox, `openColorIdeaInbox`), renames and publishes (`publishColorIdea` adds to the design's `colorMap.combos`, now up to 16) or dismisses. The design's color-map form also has "Paste several color ideas at once" (`importCmCombos`: one `Name, color, color` line per idea, a color per part in the part order shown; any bad line adds nothing). The owner must run supabase/owner-tools.sql once for sending to work. New parts carry no grams: the site's own rule then splits the design's total weight evenly between the colors (`applyPartColors`); never invent a split.

Every design's color-map form has "Make 10 color ideas for me" (`makeCmIdeas`, themes in `IDEA_THEMES`, no AI service: named schemes matched to the owner's color names, one color per group, `allowed` lists respected, no repeats, up to 16 ideas).
"Re-use color ideas from another design" (`renderCmReuse`, `reuseCmIdeas`) copies another design's ideas, each color following the part with the same name (else same group, else the next unused part).
Saving in owner mode never leaves the page: `saveGalleryItem` keeps the design open (a new one becomes an edit of itself; the wizard still ends on its Done screen) and the order's Edit request form stays open, with a fading `softNote('Saved...')`.

## Reviews: half stars

Review ratings run 1 to 5 in half steps (`customer_reviews.rating` numeric(2,1), converted once by owner-tools.sql; `submit_review(..., p_rating numeric, ...)` in order-links.sql). The form has a left and right half on each star
(`.review-stars`, each half at least 24px wide for the accessibility check). Until the owner re-runs owner-tools.sql then order-links.sql, `sendReview` falls back to the whole star below a half so no review is lost.

## Etsy sales

Money page card "Etsy sales" (`renderEtsyCard` in features.js), data in `owner_private` key `etsy` ({ orders, costs, seen }; never in an order, no addresses kept).
Upload Etsy's Orders CSV (Shop Manager > Settings > Options > Download Data), Order Items CSV (item names) or a monthly statement CSV (fees, shipping labels, listing fees/ads);
`etsyPlan` reads columns by name and shows a preview, `applyEtsyImport` saves. Re-imports update by Etsy order id (orders edited by hand stay as they are: `edited`), statement lines are
fingerprinted in `seen` so nothing counts twice, and a statement "Processing fee" is skipped when the Orders file already gave the card fee. Every sale is editable or typed by hand
(`renderEtsyForm`/`saveEtsyForm`); material = typed $ or grams x the Money page cost per kg. `etsyProfit` = sale + shipping paid - refund - fees - label - material (sales tax not counted). `label` is all shipping costs: labels plus Etsy's "Transaction fee: Shipping" (`etsyShipFee`; statements imported before that rule are moved once by `etsyMoveShipFees`, flag `shipFeesMoved`).
Marketing: an order's `ads` (Offsite Ads fee from a statement "Marketing" line with its order number) and costs with `kind: 'ads'` (Etsy Ads; older costs without a kind count as ads when the name says so, `etsyCostIsAds`); "Etsy marketing" stat, column, export column; old imports' Offsite Ads fees move once with the shipping fees (flag `adsMoved`).
Upload takes many files at once (up to 60, e.g. a year or two: Orders, Order Items and 12+ statements; `etsyFileChosen`): files are sorted Orders, Order Items, statements (oldest first), each planned on the result of the one before (`etsyPlan` then `etsyApplyPlan`, on a copy), shown as one preview (`state.etsyImport = { plans, bad, result }`) and saved once by `applyEtsyImport`.
Statements: every money line counts except deposits, reserves and payments of the Etsy bill ("Card Payment"; older imports' credits for them are ignored, `etsyIsBillPayment`) (and buyers' sales tax): a Sale row for an order not in an Orders file becomes a sale (`fromStatement`; a later Orders file updates it, swapping the statement's processing fee `stmtCardFee` for its card fee and keeping refunds `stmtRefund`), Refund rows add to that order's refund, positive lines are credits (negative charges); a buyer's sales-tax line takes the tax back out of a sale read from the statement (`f.tax`), since Etsy's Sale row includes it. Charges naming an order that isn't uploaded are flagged (`etsyOrphanCharges`, `#etsy-orphans`) and move onto the order once it arrives (`etsyRelinkCosts`). Loose charges are classed by `etsyCostKind` (ads / shipping / fees; `kind` 'ads', 'label' or 'fee').
A hand-typed sale with `summary: true` is a yearly summary (the owner's Etsy activity summary): it counts until a monthly statement is uploaded for every month it covers (plus the Orders file for months with sales: `statementMonths`, `saleMonths`, `ordersMonths`, `etsySummaryMissing`), then `etsyApplyPlan` removes it (with charges typed by hand on its date, `etsySummaryPart`, which count with it meanwhile); months before the first statement ever uploaded are before the shop opened and not required. Uploads inside an active summary are saved but not counted (`etsyPending`), shown "Not counted yet"; the card lists the months still needed.
Card layout (`renderEtsyCard`, `renderEtsyTabs`; each kind has its own color, `--sec-orders/ads/fees/shipping/profit` in styles.css, classes `sec-*`): always all years (all-time profit box with "How this is worked out" and stat row; the "Both shops" line uses the Money page year). Tabs (`etsyTab`): "Profit & loss" (default, `renderEtsyOverview`: tiles for this month, last month, this year, last year, all time with the change on the period before; then each year folds open to a table of its months: sales #, sales, fees, shipping, marketing, material, profit, margin; a month opens its orders, `etsyOpenMonth`), Orders, Marketing, Fees, Shipping. Every period total comes from `etsyPeriod(prefix)` / `etsyCalc` (loose charges included), so months add up to years. Months without sales still show (`etsyAllMonths`: first activity to now): P&L rows, Orders headings with "No sales this month" and their costs, and a total row per month in the Spreadsheet when sorted by date. Search (`etsyQuery`), Group by (`etsyGroup`: default "Year, then month" nests years then months, `etsyGrouped`; also week/month/year/all; newest open, or `state.etsyOpenGroup`). Orders: each sale folds open to its costs (List) or a sortable Spreadsheet (`ETSY_COLUMNS`, `ETSY_SORTS`); the cost tabs list every charge with its order number (`etsyTabRows`, tap to open the order, `etsyOpenOrder`) and an "Add ... by hand" form. Tab, view and grouping are remembered per device (localStorage `soloprint_etsyTab`, `soloprint_etsyView`, `soloprint_etsyGroup`).
The yearly Excel export has an Etsy sheet and "both shops" totals. SoloPrint's own ad spending is `money.ads` ([{ id, date, where, amount }], `renderAdsCard`, `addAdCost`), shown as its own stat, monthly column and export sheet, and subtracted in "Sales minus expenses and ads" and the both-shops total.

Owner photos on reviews: each review in Settings > Reviews has "Add photos" (`renderReviewPhotoEditor`, `uploadReviewPhotos`, `removeReviewPhoto`, up to 4, stored in the gallery bucket under `reviews/`); `cleanSettings` keeps 4 per review (customers' own uploads stay at 2).

## Reviews from Etsy

Settings > Reviews has "Import reviews from Etsy (reviews.json)" (`etsyReviewsChosen`, `renderEtsyReviewImport`, `addEtsyReviews` at the end of features.js): Etsy's file is
[{ reviewer, date_reviewed 'MM/DD/YYYY', star_rating, message, order_id }]; the owner ticks which to add (ones whose text is already on the site are left out; "Sign in with Apple user" shows as "A customer"),
links each to a design (guessed from the uploaded Etsy sale's item names), then Saves. Site reviews keep `rating` (half steps), `source: 'etsy'` and `date` (`cleanSettings`); `renderReviews` shows the stars and "on Etsy".
Approved customer reviews keep their rating too (`decideReview`). Up to 40 reviews (`ETSY_REVIEW_MAX`, the `cleanSettings` limit).

## To make (print list: site orders and Etsy orders)

Orders > More > "To make" (`etsytodo` tab) is one list for both: Etsy orders from `etsy_todo` plus every site order that is Confirmed & Printing (`siteTodoOrders`: one line per part and color, `todoOpenOrders` merges them; site lines have `site: true` and tick boxes saved in `owner_private` key `site_todo` { ticks: { lineId: printed } } by `siteTick`; they have an "Open order" button instead of Shipped/Edit/Delete). "Print this list" (`printTodoList`, print styles under `html.printing-todo`) prints just `#todo-orders`. A design with no uploaded photos uses its color-ideas photo as its photo (`cleanGalleryItem`: `photos` falls back to `colorMap.photo`, `ownPhotos` is what the owner uploaded and is what gets saved; api/design.js does the same for link previews). Owner-mode photos for color ideas and parts are large (`.cm-big`, `.cm-mask`, `.part-thumb`).

## Etsy to make (the Etsy half of the list above)

Orders > More > "To make" (`etsytodo` tab, `renderEtsyTodoPage` at the end of features.js): Etsy orders still to print, in `owner_private` key `etsy_todo` (keys must be lowercase a-z and _, the table's check)
({ orders: [{ id, etsyId, buyer, due (ship by), note, done, doneAt, lines: [{ id, what, color (name text), qty, printed }] }] }). One list of waiting orders (no separate print list): color buttons on top show how many are left in each color and filter the list to that color (`state.todoColor`); each part has tick boxes per piece (`todoPieces`), Change (inline what/color/qty, `todoLineForm`/`todoLineSave`) and Remove (`todoLineRemove`); each order Shipped: done (`todoFinish`, asks first), Edit order, Delete order; finished orders can be put back or deleted.
Add by hand (`state.todoDraft`), from a design's parts with a color idea (`todoAddDesign`, `colorMap.combos`), or unshipped rows of Etsy's Order Items
file (`todoImport`: no Date Shipped, skips order numbers already listed; Variations become the color text). Never touches the Etsy sales numbers.
Waiting orders show open (not folded), like the edit screen: Etsy's listing title (`title`, only on orders from the Order Items file; editable in Edit), then each part with its picture (`todoPicture`: the design's color-ideas photo in this order's colors with that part alone, `cmCanvas(..., focus)`; else the part's or design's photo; lines remember `galleryId`/`partId` when added from a design, older ones are matched from "Part (Design)" by `todoLink`) and a tick box per piece printed (`todoPieces`/`todoSetPrinted`; a counter past 12).

## Amazon invoices

"Read an Amazon invoice" (`renderInvoiceReader('money' | 'stock')`, Money > Expenses and Settings > Colors > Stock on hand; features.js): photos/screenshots via Tesseract OCR, PDFs via pdf.js (both loaded on first use from jsdelivr/cdnjs, `INVOICE_LIBS`).
`parseInvoiceText` reads the invoice ("1 of:" rows, price = one item x qty), the saved "Order Details" page (name above "Sold by", price after; stops at "Pick up where you left off" so ads are ignored), or any priced lines;
`invoiceLines` makes one line per color (packs split evenly; grams from kg/g, packs, qty). Only filament is added (`invoiceIsFilament`: PLA/PETG/TPU/ABS/ASA..., not nozzles, glue, dryers...), plus the filament's share of tax, shipping and discounts.
Nothing saves until the owner checks the review (`renderInvoiceReview`) and taps Add (`applyInvoice`): new colors into Settings colors, grams onto `inventory`, one expense per line (`invoice` = Amazon order number, `money.invoices` warns on repeats), optional cost per kg.
Tests: `tests/fixtures/amazon-invoice.pdf` and `amazon-order-details.pdf` (made-up data), read with `pdfjs-dist` from tests/node_modules (the cdnjs URL is routed to it).

## Owner Help (wiki)

Owner menu "Help" (`help` tab, `renderWikiPage` in features.js): step-by-step entries for everything in owner mode (`OWNER_WIKI`: { id, area, title, keys, steps, go: [ownerTab, settingsTab] } for "Take me there", `wikiGo`),
a search box matching every typed word against title, area, keywords and steps (`wikiMatches`, results redrawn in place so typing keeps focus), and the owner's own notes (owner_private key `wiki`, { entries: [{ id, title, text }] }, shown as "My notes").
**When you add or change an owner feature, add or update its entry in `OWNER_WIKI`** (exact button names).

## Owner quick find

A search box under the owner menu (`renderQuickFind` in features.js, shown by `renderOwnerNav`): typing lists up to 7 matching `OWNER_WIKI` entries (`quickFindList`, ranked by title, then keywords), redrawn in place (`quickFind`); tapping one goes there with `wikiGo` (`quickGo`; entries without `go` open Help on that entry). It searches the wiki, so every owner feature needs its `OWNER_WIKI` entry with good `keys` and a `go`.

## Section buttons (owner)

Every owner page with 2+ sections gets a button per section on the right that stays in view (`buildJumpNav` at the end of features.js, `#jump-nav` outside `#app-root`;
under 1000px wide a "Sections" button opens the list). Built from the page after each redraw (a MutationObserver): each top-level `.card`'s heading, plus `.wiki-area` and
`.email-group-title`, so a new card with a `.card-title` gets its button by itself. Highlights the section in view (`markJumpActive`).

## Pre-orders

A design with the "Pre-order" box (`preorder`, `preorderReady` on gallery data; `renderPreorderFormFields`) shows a badge, "Pre-order this" (`requestLabel`) and the first come, first served note (`renderPreorderNote`, site text `preorderNote`/`preorderBadge`/`preorderThis`).
Requested items keep `preorder: true` (`galleryItemFields`, `cleanItem`). Shared `orderIsPreorder`, `preorderNoteText(settings)` (the owner's live site text or `DEFAULT_PREORDER_NOTE`), `preorderQueueNote`: the quote, confirmed and deposit emails' `{queueNote}` is that note instead of a days estimate (Code.gs `queueNote`, site `stepEmailPreview` vars). `{detailsItems}` lists "Pre-order".
Owner: Designs page "Pre-orders" card (`renderPreorderLists`, `preorderQueue`: paid deposits by `queueTime`, then the rest by request time), a desk chip and "Number N of M" on the order (`preorderPlace`). Normal order steps and deposits; nothing new in the database.
The line customers see: `settings.preorderLine` ({ designId: [deposit times] }, times only, kept by `syncTopWork` via `preorderLineFromOrders` and after every owner order save/delete; `cleanPreorderLine`) feeds shared `preorderLine`/`preorderLineText`, so the customer's order and the emails say "You're number N in line" (or how many are ahead before their deposit). The owner types `preorderEta` ("Expected print and ship time", `renderPreorderEta`, `savePreorderEta`; card and order screen); shared `preorderEtaText` shows it to the customer.

## Versions, joining pack, color groups

Gallery data: `versions` ([{ id, name, count, needsPack }], `cleanVersions`), `packId` (the joining pack's own design), parts' `group` (same group = one shared color: `partLead`, `syncGroupColors` run inside `applyPartColors`; the request form shows one row per group, `setPartColor` sets the whole group, design-page "pick your own" is per group) and color ideas' `photo` (`uploadComboPhoto`; a picked idea with a photo shows it instead of the repainted picture, `cmUsable` is true when any idea has a photo; "Pick your own" hides when no area is mapped).
Print time, grams and price are for one main item: `applyVersion` (and `applyPartColors` via `item.versionCount`) multiply them by the version's `count`. Items keep `versionId/versionName/versionCount/needsPack/packFor`. `requestGalleryItem` and `setItemVersion` add or remove the pack item (`packItemFor`, `packFor` = the main design). A design with versions or Pre-order can be requested before it has a price ("Price confirmed in your quote").
Parts also have `allowed` (color ids; empty = every color; owner form "Limit colors", `togglePartAllowed`): `partAllowed`/`partChoicesFor` give a part or group (intersection of its members' lists) only those colors in the request form, color ideas "Pick your own", `cmPartColors` and `applyPartColors`.
Owner side bar: the page's main Save button is repeated there (`pageSaveButton`, `PAGE_SAVE_IDS`, `clickPageSave`, `#jump-save`); new pages with a main save button should add its id to `PAGE_SAVE_IDS`. Color-map areas on the design form are tiles (`.cm-regions` grid).
Owner form (Parts): "Grouped with other parts" (`part-group-list` datalist of names already used, `partGroupSummary` lists the groups); color ideas honor groups too (`setCmComboColor` sets the whole group, `cmPartColors` gives a group the color of its first part).
The nudge: `joinHint` on the request form (their `state.batches` history: `singleUnits`, `hasPackFor`) and `joinSuggestion(b)` for the owner (all orders with the same email; chip "Joining pack?"). Details emails list "Version: ...". The extra colors charge still applies by color count.

## Parts that replace each other

A part with `swap` (owner form "Replaces other parts", e.g. "Drawer layout") is forced `optional`; parts sharing a swap name are alternatives and exactly one is `include`d (`swapDefaults` at the top of `applyPartColors` makes the first one the start; `swapPick` on a change). Customers pick on the design page in the color picker area (`renderSwapPicker`, inside `versionEditionPickers`; `swapChosen`, `setDesignAddOn`), and on the request form (`setPartIncluded`) and the owner's edit form (`oePartInclude`) with round buttons; the Parts list only mentions that a part is a choice; grams, time, price, colors and emails follow the one included, as for any optional part.

## Design page order, company logo part

The design page (`renderWorkDetail`) runs: photos, description, size, color picker (`renderColorIdeas`, with version/edition/choice pickers), Parts, the buy card with the price and request button, then videos, customer photos and reviews. The company logo is no longer its own section: it is an optional part in the Parts card on every design (`#logo-part`, `setDesignLogo`; switch `logoAddOn` in Show / hide) at rule `logoPrice` (default $2.00, editable in Settings > Prices).

## Accessories (part of ordering the main design)

Gallery data `accessories` ([design ids], `cleanGalleryItem`, `galleryRowOf`; owner ticks them under "Accessories (optional)" in the design form, `renderAccessoriesForm`). A design listed under another's `accessories` (`isAccessory`) is not shown on its own: left out of the gallery grid, home page and the request form's design picker. On the main design's page `renderAccessoryPicker` (inside `renderWorkPrice`) gives a quantity per shown accessory and "I only want accessories" (`designOpts(id).acc / .skipMain`, `setAccessoryQty`, `setAccessoriesOnly`). `requestGalleryItem` adds the main item (unless accessories only; with none picked it asks for one) plus one item per accessory (`accessoryItemFor`, item `accessoryFor` = the main design, qty = quantity). The Joining Kit still works through `packId`.

## Add a design wizard + compact spacing

Designs > "Add a design (wizard)" (`newdesign` tab, `renderDesignWizard`, features.js end): steps that adapt to the answers (`wizList`: Name with a pre-order yes/no, Photos + videos, Price and time, Parts (yes/no), Color ideas (only with parts), Accessories, Versions, Color editions (each yes/no, `wizAsk`; No clears that data), Pre-order settings (only for pre-orders), Finish) that fill the same `state.galleryForm` as the Designs form (`startDesignWizard`, `wizGo`, `wizCreate` -> `saveGalleryItem`); starts hidden unless "Show it on the site now" is ticked; leaving the tab clears the form. The photos field is shared (`renderGalleryPhotosField`). Color areas on the design form have a sticky live preview (`renderCmLive`, `setCmLive`). Desktop spacing is tightened in a `@media (min-width: 900px) and (hover: hover) and (pointer: fine)` block at the end of styles.css (cards, fields, inputs, tick boxes stay 24px for the target-size check); touch devices keep the larger sizes. Settings > Emails editors fold (`details.email-card`, `state.emailOpen`).

## Set-ups (reusable, Designs > Set-ups fold)

`renderSetups` (features.js, end; fold title "Set-ups", `renderDesignFolds`): saved set-ups in owner_private key `setups` ({ items: [{ id, name, designs: [gallery rows], links: { main } }] }, `savedSetups`/`writeSetups`). "Save as set-up" button on each design card (`openSetupSave`) or the "Save a design as a set-up" form (`saveSetup`: the design plus its `accessories` and `packId` design, photos only if ticked, links stored as indexes); "Use this set-up" (`useSetup`) makes hidden copies with new ids and remapped links through `writeGalleryItem` (preview-aware); `renameSetup`, `deleteSetup`. 
## Pre-order step 1: name and email

A design with Pre-order shows its color/version/edition pickers (`designPicker`) and under them `renderPreorderGate` (Step 2: name and email, in place of the Request button) until `preorderLeadOk()` (valid email + name, and the device's localStorage `soloprint_preorder_lead` matches that email). `requestGalleryItem` and `pickGalleryForItem` send them to the gate instead. `preorderContinue` saves the lead (with the picks in words, `preorderPickText`, shown to the owner under People interested) immediately (`saveLead` -> RPC `save_request_draft`, so it needs supabase/drafts.sql; data `{ items, lead: { designs, at } }`, kept by later draft saves via `leadForDraft`), without the 3 second draft delay; if the save fails it is retried on the next page load (`pending`). Owner: Designs page "People interested" (`renderPreorderLeads`, reads request_drafts with the owner login, hides emails that already have an order, "Copy all emails"). The fold's "Download pre-order interest (spreadsheet)" (`downloadPreorderInterest`, rows from `preorderInterestRows`: leads plus every pre-order request, Excel via the SheetJS script) is the owner's record. Code.gs `draftReminderEmails` skips drafts with no items, so a pure lead gets no automatic email; the owner follows up.

## Combine-shipping pop-up

When a customer adds their first item from the store (`requestGalleryItem` -> `showShipCombine`, features.js) a pop-up says shipping can be combined on more than one item: once per visit, "Don't show this again" kept on the device (`soloprint_shipnote_off`), owner wording in Settings > Wording & FAQ (site text `shipCombineTitle`/`shipCombineText`), switch `shipCombine` in Settings > Show / hide. Never shown in owner mode. The tests' `open()` turns it off by default.

## Custom color delay note

Site text `colorDelayNote` (default `DEFAULT_COLOR_DELAY_NOTE`, shared; `colorDelayText(settings)` reads the owner's live override): custom colors can mean ordering more material first, which can delay starting. Shown as `.color-delay-note` (`colorDelayNote()`) on the request form's color area, design pages (`renderWorkPrice`), unfinished customer order cards (`renderCustomerOrderExtras`), and added to the `{materialNote}` email variable (Code.gs and the site's previews).

## Preview mode (owner)

Owner menu "Preview" (`renderPreviewPage`; bar `renderPreviewBar` on every page while on; features.js, end): a private copy of the site's settings and designs in `owner_private` key `preview` ({ settings, base, gallery (gallery_items rows), baseGallery, startedAt }). `previewActive()` (= owner logged in + device flag `soloprint-preview-on` + a saved preview) makes `loadSettings`/`loadGallery` show the preview (`applyPreview`), `saveSettings` and `writeGalleryItem` (via `galleryRowOf`)/`deleteGalleryItem` write to it instead of the live tables, and `syncTopWork` stand down. The customer view as owner shows the preview too; real customers, orders, emails and Code.gs never see it. `pushPreviewLive` confirms with the list from `previewChanges()`, then writes only what differs from `base`/`baseGallery` (settings per top-level key on top of the latest live settings via `saveSettings(pv.settings, pv.base)`, changed or new designs, removed designs) and clears the preview. `startPreview`, `exitPreview` (keeps changes), `discardPreview`. Any new site-wide setting or design field must be written through `saveSettings`/`writeGalleryItem` to be previewable.

## Send an email now

Order screen fold "Send an email now" (`renderSendEmailFold`, `MANUAL_EMAILS`, `askSendEmail`, `sendManualEmail` in features.js): the owner previews the exact email and confirms; the site saves
`manualEmail { key, at }` (+ `manualEmails` log) on the order and Code.gs `emailsFor` sends that one email when `manualEmail.at` is new (keys in `MANUAL_EMAIL_KEYS`, keep both lists in step).
A manual review request / quote reminder also sets `reviewRequestedAt` / `reminderSentAt` so the daily job doesn't repeat it. The pop-up's subject and text are editable: if the owner changes them, `manualEmail` also carries `subject`/`body` and Code.gs sends exactly that (else it fills the template itself).

## Data

- `jobs` (id, data jsonb): orders. Owner-only table; customers use RPCs `submit_job` (returns the new order's key), `customer_orders(keys)`,
  `customer_approve_quote`, `submit_review` (up to 2 review photos: customers upload into the gallery bucket's `reviews/` folder, allowed for anon by a storage policy in owner-tools.sql; `customer_reviews.photos`, copied to the site review on approval). Anything in an order's data is visible to that customer, so
  private owner data goes in `owner_private` (keys: `notes`, `inventory`, `money`).
- Private order links (supabase/order-links.sql): each order has a 12-character random key (`jobs.access_token`, alphabet without look-alikes,
  never changed; a trigger also copies it into the order's data as `accessToken`; earlier long keys are kept in `old_access_token` and still open).
  Emails link to `/?o=<key>` (Code.gs `orderLink`; site `orderLinkFor`; `&review=1` opens the review form); the site keeps the keys it has seen in
  localStorage (`state.tokens`, `addOrderKey`) and removes the key from the address bar. Customers see, approve, message and review only with a key;
  an email address alone opens nothing. Lost links: "Email me my links" (`request_order_links` -> `LINKS` webhook -> Code.gs `linksEmail`; same answer
  for every address; one email per address per hour). Old `?requests=email` links open nothing and offer that form.
  Never put a customer's email in a URL, and never add a customer function that takes an email as proof.
- Emails to the owner link to `/?admin=<order number>` (Code.gs `ownerLink`; site `handleOwnerLink`/`showPendingOwnerOrder`): it opens owner mode and,
  after the normal password login, the order. It grants nothing by itself.
- "Looks good" confirms the order: `customer_approve_quote` also moves it to order_received (which emails the deposit request) unless the owner switched off
  `features.autoDeposit` (Settings > Show or hide). The Practice tab mirrors this (`practiceApprove`).
- Every owner step that emails the customer (Send quote `approveBatch`, and each order step via `askMail(id, code, key)`) first shows that exact email, editable, in `emailPopup` (features.js), built by `stepEmailPreview` from a copy of the order with the step applied (`stepPreviewOrder`; place-in-line text is the shared `queueNoteText`). A changed email is saved as `emailEdits { at, list: { key: { subject, body } } }` with the step (`quietIfUnticked`), and Code.gs `emailsFor`'s `send` uses that text when `emailEdits.at` is new in the save. The pop-up (`askMail` in app.js: "Send email and continue" / "Don't send email, continue" / Cancel; it sets a hidden `step-mail-<id>` box that the step reads): not sending saves `quietEmails: { at, keys }` (keys = email names: confirmed, deposit, payment, final_payment_needed, delivered, ...) with that change; Code.gs `emailsFor` skips those customer emails only when `quietEmails.at` is new in that save. Go back a step and Handed over never email.
- Payment receipts say how much was paid: marking Deposit Received or Payment Received asks for the amount first (`askPaymentAmount`; saved as
  `depositAmount` / `balancePaid`); Code.gs `emailsFor` sends the receipt only when that amount is on the order (else it emails the owner a notice).
- `site_settings` (id=1, data jsonb): public read, owner write. Holds about, links, colors, reviews,
  `emails` (edited email text), colors may have `photo` (real-life picture, `swatchHtml`), `vacation`, `rules`, `materialNote`, `howItWorks`, `designTerms`, `galleryNote`, `topWork`
  (best-selling gallery ids for the home page, recomputed by `syncTopWork` when the owner dashboard loads).
  `siteText` ({key: {text, live}}, keys and defaults in `SITE_TEXT` in features.js; use `t(key)` for any customer-facing
  text the owner might want to change, including step names), `faq` ([{id, q, a, live}]), `features` ({key: false} for
  switched-off parts, `featureOn(key)`; Code.gs `featureOff`). Drafts (not live) show only to the owner with `previewDrafts` on. Cleaned by
  `cleanSettings` in app.js; add new fields there or they're dropped on save.
- Order queue: `order_queue()` (supabase/queue.sql) lists confirmed/printing orders as { at, printing, custom } only, `at` =
  `queueTime` (deposit or full-payment time; null = waiting for a deposit, last in line; deposit % is rule `depositPercent`, default 75 so later price rises rarely need a second deposit);
  `queueEstimate` in email-templates.js turns it into orders ahead and days (rules printDaysMin/Max, customDesignDays).
- `order_messages` (supabase/messages.sql): one conversation per order (`sender` owner/customer, `via` site/email/auto). Owner reads/writes the table;
  customers use `customer_messages(key)`/`customer_send_message(key, body)`; site messages fire a `MESSAGE` webhook (Code.gs `messageEmail`); Code.gs logs its emails
  (`logSentEmails`) and `collectReplies` (every 5 min, `REPLY_CHECK_MINUTES`; `scheduleReplies` resets the trigger from `healthCheck`; needs Loader v2+ for Gmail) records Gmail replies via secret RPC `record_messages`. Site: messages section of features.js.
  Links: any web address in page text becomes a link (`linkifyPage`, run by a MutationObserver in features.js); every email is sent with an
  `htmlBody` (Code.gs `mail`/`emailHtml`) so links work in all mail apps. `{detailsItems}` = full breakdown with prices or estimates and total
  (site `detailsBreakdown`, Code.gs `emailVars`); the "printing done" email uses `{total}`, `{deposit}` (typed on the order after it's paid, `setDepositAmount`), `{remainder}` = total − deposit + rule `shippingFee` (a shipping DEPOSIT, always called that to customers: $15 = rule `packagingFee` $1 + postage; the unused part is refunded; `finalPayment`, `postageRefund`) and `{remainderLink}`; the Shipped email adds `{invoiceSummary}`, `{refundNote}` from the owner's typed `postageCost` (saving tracking on Ready to Ship ships the order, `saveDeliveryInfo`); placeholders match in any capitals. Message text goes through `linkifyText` (links tappable); `.autogrow` boxes grow to fit (`growMessageBoxes` after render). The owner's first message on an
  order starts from site text `firstReply` (`ownerMessageDraft`). "Edit their request" in the conversation (before the quote) opens the edit form beside it (`.chat-edit`).
  Client notes (Clients page) live in `owner_private` key `clients`, never in orders.
- Practice tab (owner, `renderPracticePage` in features.js): a pretend order in `state.practice` only, never saved or emailed; its emails are
  rendered from the real templates into the chat by `practiceChange` (mirrors Code.gs `emailsFor`; keep in step). A test checks it makes no writes.
  Conversations are text-message style (`renderThread`); the step bar (`renderTrackerSteps`) sits above them.
- `request_drafts`: unsent requests (one per email), saved through `save_request_draft` once an email is typed,
  reopened by `?resume=<id>` (`get_request_draft`), cleared on submit.
- Script-only RPCs need the shared secret (`private.email_settings`): `backup_export`, `due_quote_reminders`,
  `due_review_requests`, `due_draft_reminders`, `owner_report_data`.
- Order fields worth knowing: `phase` (estimate → details_check ("Confirming Details" is part of the Reviewing step, not its own step in the dropdown or tracker; optional: `detailsQuestions`, `detailsEmail` {subject, body} the owner approved, sent as is by Code.gs; `renderDetailsCheck` in features.js; `beforeQuote(phase)` covers both pre-quote phases) → quote_sent → order_received → order_received ("Confirmed & Printing"; old `production` orders are read as this in `cleanBatch`, stock is taken when printing is done) → final_payment_needed → ready_to_ship (paid; the owner enters carrier + tracking in `deliveryTracking`) → delivered (labelled "Shipped"; its email carries `{delivery}`)),
  `paymentStatus` (unpaid → payment_requested → deposit_received (optional; sets `depositAt`, `depositAmount`) → payment_recieved, spelling is historical), `rates` (prices
  saved when the quote was sent), `designTerms` (custom design terms text the customer must agree to before approving), `specialOrderCost`, `extraCharges` ([{label, amount}], the owner's added charges; customers see label and amount), `ownerEditedAt`, `finishedPhotos`, `stockTaken`, `paidAt`. The owner edits a request in the estimate phase with "Edit request" (`renderOwnerEditForm` in features.js); `submit_job` strips owner-only fields.
- Extra colors charge: a print with more different colors than rule `freeColors` (2) costs rule `colorFee` ($2) more per print (`colorCount`, `colorCharge`, `addOnCharge` in email-templates.js, added in `printPrice` like the logo; never on top of `ownerPrice`). Both are in `RATE_KEYS`, so quotes keep them; quotes saved before the charge existed get `colorFee: 0` (`orderRules`). Customers see `colorFeeNote` (site text `colorFeeNote`) where they pick extra colors or part colors; it's explained as extra color changes and work, never as a privilege.
- Items: `ownerPrice` (owner's own price per print, beats everything; 0 allowed), `setPrice` (past-work set price), see `fixedPrice`; `logo` (customer ticked "Add my company logo": `logoCharge` adds rule `logoPrice` per print in `printPrice`, not on top of `ownerPrice`);
  `filType` black/white/color/special/special_order; `colorId`/`color`; `specialColor`,
  `useLeftover`, `leftoverFrom`; `extraColors` (multi-color prints; each may have `parts` (customer: which parts) and `grams` (owner: that color's weight; then
  item `grams` is the first color's, else it's the total split evenly, see `colorGrams`/`partGrams(it, part)`)), `mainParts`; `galleryId` and `setPrice` (a past-work design's set
  price, which replaces the calculation; re-read from the gallery when the owner quotes, never trusted from the customer).
- Gallery items (`gallery_items.data`): title, description, photos, filType, `colorId` (the design's color, blank = White), minutes, grams, `price` (optional set price);
  shown prices come from `designEstimate(g)` (features.js), which prices the design as a request would start (`designEstimateItem`),
  `colorMap` ({ photo (PNG), regions [{hexes (joined found colors), part}], combos [{id, name, colors {partId: colorKey}}]}: "Color ideas", the photo repainted per part;
  `findColorRegions`/`labelPixels`/`recolorPixels`, `renderColorMapForm` (owner), `renderColorIdeas` (design page), `cmRequestPreview` (request form) in features.js),
  `videos` (YouTube ids, `youtubeId`; played only on the design page by `renderVideos`, never thumbnails or preview images).
  `parts` ([{id, name, grams, photo, optional, price, minutes, defaultColor}] (defaultColor = owner's starting color; else White, `defaultColor()` in app.js) (minutes = add-on print time, added to `baseMinutes`), features.js `cleanDesignParts`; optional = add-on the customer ticks (`include`),
  price = add-on price on set-price designs, added by `ownerSetPrice` from the gallery): copied to a requested item as `designParts` with a
  `colorId` per part; `applyPartColors` groups them into the item's main color + `extraColors` (grams, parts).

## Rules that are easy to break

- Edit shared logic in `email-templates.js`, then copy the whole file into `email/Code.gs` between the
  markers. A test fails if the copies differ. Snippet:
  `python3 - <<'EOF'` … read both, replace between `// ── SHARED EMAIL TEMPLATES` line end and
  `// ── END SHARED EMAIL TEMPLATES` … `EOF`.
- Keep `email/Code.gs` under 100,000 characters (`python3 -c "print(len(open('email/Code.gs',encoding='utf8').read()))"`): the Apps Script cache refuses longer values ("Argument too large: value"), which stopped new versions loading once. The newest Loader (`cachePut_`) copes, but only after the owner pastes it into Apps Script, so site-only code belongs in features.js, not in the shared email-templates.js.
- `email/Code.gs` goes live from `main` within ~20 minutes with no review step, through the loader. Keep
  its checks green; the loader refuses a version that fails its sample email but can't catch everything.
- Colors in settings can have their own `rate` ($/g); `shopRules` turns them into `rules.colorRates`, `partRate` uses them,
  and quotes save them in `rates.colorRates` (`cleanQuoteRates`), so a sent quote keeps its color prices.
- Every estimate shows per-color lines with `colorLines`/`renderColorLines` (features.js) when an item has several colors or a color with its own rate.
- Prices: always go through `printPrice` with `rulesFor(batch)` (an order's own prices) or `currentRules()`
  (today's, for new estimates). Never hardcode rates. An order quoted before `rates` existed uses
  `LEGACY_RATES`.
- The site starts (`init`) on DOMContentLoaded, after all three scripts load; features.js functions can be
  used anywhere at run time, but not in app.js top-level code.
- Top-level `const`s in app.js are created in file order; one used in another top-level value must be
  defined above it (EMAIL_SAMPLE once broke on this).
- New SQL: add it to a `supabase/*.sql` file, add checks in `tests/sql/checks.sql`, and add the file to
  `tests/sql/run.sh` if it's new. The owner must run it by hand; tell them, with the link
  https://supabase.com/dashboard/project/xpssamjjyarajtwtrwqx/sql/new.

## Checks

Run all three before pushing (CI runs the same on every push):

```bash
cd tests && npm install   # done for you at session start by .claude/hooks/session-start.sh
CHROMIUM_PATH=/opt/pw-browsers/chromium node site.test.js   # pages, axe accessibility, phone widths, features
node email.test.js                                         # Code.gs and Loader.gs with Google stubbed
node share.test.js                                         # api/design.js link previews
# Database rules, against a scratch Postgres 16:
D=/var/tmp/soloprint-pg; B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); rm -rf $D; mkdir -p $D; chown postgres $D
su postgres -c "$B/initdb -D $D/data -A trust >/dev/null && $B/pg_ctl -D $D/data -o '-p 5499 -k $D' -l $D/log start >/dev/null"
sleep 2; PGHOST=$D PGPORT=5499 PGUSER=postgres tests/sql/run.sh; su postgres -c "$B/pg_ctl -D $D/data stop"; rm -rf $D
```

`tests/site.test.js` mocks Supabase with an in-memory `db` (same access rules as the SQL); add routes there
for new tables. `STATES` lists the pages checked for accessibility and sideways scrolling.

## Shipping a change

1. `git fetch origin main && git checkout -B <your claude/ branch> origin/main` (merged branches restart from main).
2. Make the change, run the checks, commit, push.
3. Open a PR and turn on auto-merge for it (GitHub MCP `enable_pr_auto_merge`, merge method "merge"), then
   stop (don't subscribe to its activity): a ruleset on `main` requires the `site-and-email` and `database` checks, and GitHub merges by itself
   once they pass. No need to poll CI. If a check fails, the PR stays open; fix and push to the same branch.
   Branches are only checked through their PR, so open the PR right after the first push.
   GitHub's auto-merge sometimes doesn't fire: at the start of the next request, if an earlier PR is still open
   with both checks passed, merge it with `merge_pull_request`.
4. Vercel publishes `main` (project "project-jfaha", https://soloprint.vercel.app; `claude/*` branches don't
   build). Confirm production is the new commit:
   `curl -s "https://api.github.com/repos/jeffsolo49/soloprint/deployments?environment=Production&per_page=1"`.
   This sandbox can't open vercel.app or supabase.co directly.
5. Tell the owner what changed in plain words, and any manual step (SQL to run) with links.

## Generic pre-order set-up (nothing product-specific)

No product-specific rules live on the site (the owner removed them all): a pre-order is just a design with the Pre-order box and generic, owner-controlled options. The owner controls: parts, color groups ("Grouped with other parts"), "Limit colors" per part, color-ideas pictures, versions, editions, accessories, pre-order wording and timing.
Version tabs (top of the design form, `renderVersionQuick`): "Original" plus a tab per version (`openVersionTab`; a version tab swaps that version's `parts` and `colorMap` into the form so the normal editors work, `storeVersionTab` puts them back, `saveGalleryItem` swaps back before saving and reopens the tab). The tab page is `renderVersionPage` (details, parts, its own color picker `versions[].colorMap`, accessories limited to the original's). Customers get the chosen version's picture through `curColorMap`. Color pictures: the design's color picture has an optional back view (`colorMap.photoAlt`, Front / Back buttons for customers: `cmSides`, `setCmSide`, `designOpts(id).side`) and each version can have its own front and back picture (`versions[].photo`/`photoAlt`, `uploadVersionPhoto`, shown by `cmMapFor` when that version is chosen; they must use the same solid color for each part as the main picture so the same area matching applies). The price follows the colors and the version's item count as for any design.

## Owner and customer extras (added together)

Owner: Orders opens with `renderTodayCard` (what to do, from `orderNeeds`); a version tab shows `versionPriceCheck`; low filament also reaches the bell (`lowStockNotifications`, ids `low-<color>-low|out`) and shows a "Low on ..." tag on design cards (`lowStockDesignNote`); each design save keeps the earlier version on the device (`pushDesignHistory`, `renderDesignHistory`, `restoreDesignSave`, localStorage `soloprint_design_history_v1`, 5 per design); People interested has "Email everyone interested" (`openInterestEmail`: a mailto Bcc, the site sends nothing); on phones the parts list and color ideas start folded (`phoneFoldStart`, `formFolded`, `openFormFold`). Not built: a live Google Sheet for pre-order interest (needs a new Google permission and SQL; the Excel download covers it).
Customer: "Copy a link to these colors" (`shareColorsLink`, `applyShareParams`: `&v=<version>&c=part:color,...`), "Compare versions" (`renderVersionCompare`), pre-order choices come back on the same device (`savePreorderPicks`, `restorePreorderPicks`, `soloprint_preorder_picks_v1`), "Tell me when <color> is back" on sold-out colors (`renderSoldOutNotes`, `sendNotifyColor`: saved as a pre-order lead entry with pick "Tell me when X is back", so the owner sees it under People interested), the order tracker shows "Next" under the coming step (and the pre-order ready time on the last), and "Make this again" on shipped orders restores the gallery design's version, edition and part colors (`orderAgain`). The design page already shows the price for the colors picked (`#cm-price`).
`ONLY=<text> node site.test.js` runs just the checks whose name contains the text.

## Pre-order extras (check box, gift, dashboard)

Pre-orders are never capped (the owner's point is that they can't make them fast, not that they want fewer sales). Request form: `renderPreorderSummary` ("Check your pre-order": colors, total, deposit from rule `depositPercent`, ready date, tip site text `preorderShipTip`) and `renderGiftCard` (`state.gift`, saved on the order as `gift { on, name, note }` via `cleanGift`; `submit_job` needs no change; owner sees GIFT in `renderOrderFolds`, `giftLine`). Owner: Designs fold "Pre-order dashboard" (`renderPreorderDashboard`, `preorderDashboardRows`: interested, requests, deposits, waiting, units, print time, filament vs stock, ready date) with "Remind about the deposit" = `askSendEmail(id, 'confirmed')` (the existing deposit-request email, shown first).

## Inbox, real photos, customer photos, start here, ideas coming soon, nudges

Owner **Inbox** (a sub-tab of Orders next to Orders, To make and Fix numbers: `inbox` tab, filters `INBOX_GROUPS`, "Mark all done" `inboxMarkAllDone`, `renderInboxPage`, `inboxItems`): orders needing the owner (`orderNeeds`), customer messages, color ideas, reviews and customer photos waiting (`state.customerReviews`, approve/dismiss inline via `decideReview`), leads that are "Tell me when X is back" or "soon-" ideas (`state.leads`), low filament. Ticks are `owner_private` key `inbox` ({ done: { itemId: iso } }, `tickInbox`; item ids change with the order step or message count so a new step is a new item). Bell notes for ideas, low stock, reviews/photos and leads open the Inbox (`openNotif`; order notes still open the order). The nav badge is `inboxOpenCount`.
Designs: `realPhotos` (owner form "Real photos", `uploadGalleryPhotos(files, 'realPhotos')`); `cleanGalleryItem` puts them first in `photos` (api/design.js too); `ownPhotos` stays what the owner uploaded. The design page order is photos, color ideas, the buy card, description, videos, parts, customer photos, reviews (`renderWorkDetail`).
Customer photos: a delivered order has "Share a photo of your print" (`openPhotoShare`: a `reviewFor` with `photoOnly`, sent through `submit_review` with the text `PHOTO_ONLY_TEXT`); approving it (Inbox or Settings > Reviews) adds `settings.customerPhotos` ([{ id, name, designId (from the order's first gallery item), photos, date }], 60 max, `cleanSettings`) and the design page shows them (`renderCustomerPhotos`).
Home page: `renderStartHere` (site text `startTitle`..., switch `startHere`; hides once a request is started; "custom part" sets `state.startHint`) and `renderSoonIdeas` (`settings.soonIdeas` [{ id, title, text, photo, live }], switch `soonIdeas`; "I'd buy this" saves a lead entry `{ id: 'soon-<id>', title, pick }` through `saveLead`, no new SQL). Owner: Designs fold "Ideas coming soon" (`renderSoonOwner`: counts from `state.leads`, copy emails, `makeSoonDesign`).
Emails: the quote `reminder` default text now offers help (colors, questions, size); new `preorder_nudge` (shared template; Code.gs `leadNudgeEmails`; SQL `due_lead_nudges` in drafts.sql, called from `sendQuoteReminders` and skipped silently until the owner re-runs drafts.sql). A lead's design entry keeps `link` (`shareColorsQuery`, refreshed by `refreshLeadLink` when picks change); only entries with a valid `?design=...` link get the nudge.

## Phone and layout pass

Design page on a phone (max-width 700px): `renderBuyBar` keeps the price and the main order button at the bottom (`refreshBuyBar` after price changes), the description and parts are `<details>` that start closed on phones and open on wide screens, the pre-order terms fold under "Read the pre-order terms" (the key lines stay), and parts without a photo show no picture box. The request form's pre-order check, gift option and current wait are one "Before you send" card (`renderBeforeSend`). "Start here" replaces the big Request button while it shows. Tick rows are whole-row targets with 24px boxes on phones. Designs page folds: "Ideas coming soon", "Pre-orders" (dashboard, spreadsheet, lists, people interested), "Set-ups". Ideas coming soon: each idea keeps `wanted` (kept in step by the owner's page, `syncSoonCounts`, because the public can't read the notes) and `settings.soonShowAt` (default 5; 0 = never) decides when "N people want this" shows.

## Menu merges (latest)

Orders sub-menu is Orders, Inbox and a **More** button (`#sub-more`, `state.subMore`) that opens To make and Fix numbers. Help's sub-menu is Help and **Practice & preview** (one tab showing `renderPracticePage` then `renderPreviewPage`; the `preview` tab id still works). The customer menu is Request, Previous Design Work and My Requests: the FAQ lives at the bottom of every page (`renderFaq`, `#faq-list`; "Show all questions" opens it fully); the `faq` tab still exists for old links.

## Footer, policy pages, size and material

Every customer page ends with `renderFooter` (switch `footer`): "Where's my order?" (opens My Requests), the policy pages in `POLICY_KEYS` (Shipping and timing, If something goes wrong, Privacy; starting text in `POLICY_DEFAULTS`, owner text in `settings.policies` { key: { text (blank = default), live } } via `cleanPolicies`, edited in Settings > About, links & reviews, `renderPolicySettings`) and contact (`settings.links.messenger`/`etsy`/`email`, `about.replyTime`). A policy opens as clientTab `policy` (`setPolicy`, `renderPolicyPage`; `?policy=privacy` works too). The starting texts are drafts written from how the shop works: the owner reads and edits them (not legal advice).
Designs have `dims` ({ h, w, d, unit 'in' | 'cm' }, `cleanDims`), `material` (blank = PLA) and `sizePhoto` (one of the design's photos). Owner form "Size and material" (`renderSizeFields`, preview `renderSizePreview`); customers see `renderDesignSize` on the design page (the photo with H, W and D drawn on it by `sizePhotoHtml`, a list, and "Material: PLA").
After sending a request the customer lands at the top of My Requests with a lasting `renderSentNote`. Gallery cards open the design from the photo and the name (not only "Read more").
Walk-through script idea: the customer flows were tested as a phone user (390px) with a made-up regular product and pre-order; keep checking sideways scroll, tap targets (44px for standalone rows) and that the last content is not under the floating Sections / back-to-top buttons (`.main` has bottom padding for customers).

## Default colors: black and white

`defaultColor` prefers Black, then White, then the first regular color (single-color designs and new items start Black). On designs with parts `applyPartColors` starts the main body (first required part and its color group) White and every other part Black; a part's own starting color (`defaultColor`) still wins. `customerColors` lists Black then White first in every picker and keeps them even when marked out of stock. Picking a past-work design on the request form shows its options only: the design name is plain text and the notes box is folded under "Add a note about this item (optional)". Past work is the default selection on a fresh form (`inferMode`).

## Timed out (archive)

Orders before printing (new request, confirming details, quote sent, confirmed but no deposit) can be archived with More actions > "Mark as timed out (archive)" (`deskTimeOut`, `canTimeOut`): the order gets `timedOut: { at }`, lands in the desk's fourth tab "Timed out" (`deskTone` = 'timed', `isTimedOut`), leaves needs/bell notes, and Code.gs skips it for quote reminders and the weekly "waiting for approval" count. "Restore to active orders" (`deskRestore`) clears it; it also lifts by itself when the customer approves after `timedOut.at` or writes (`conversationStatus` 'you'). Nothing is emailed either way; no SQL.

## Editable wait, bold owner text in emails, design link

`renderWaitEditor` (To make page and the Orders overview queue note) edits rules `printDaysMin/Max/customDesignDays` in place (`saveWaitDays`, same values as Settings > Prices). In emails the owner's own words are bold and the automatic text normal: `mail` sends `htmlBody: emailHtml(body, m.bold)`; `m.bold` = lines of an owner message, details-check email, or lines changed in an edited/manual email (`ownerLines(written, automatic)`). Design share links are always `origin/?design=...` so the preview function (`api/design.js`) answers.

Pre-orders take the same deposit as every order (rule `depositPercent`): `orderRules`/`payWording` no longer force "pay in full", so the confirmed email carries `{depositLink}` for pre-orders too.

## Hidden price add, sales and discounts

The owner's editable flat fee is `baseFee` (Settings > Prices, "Flat fee added to every print"); there is no secret extra cost. `minPrice` (floor on a calculated print, "Flat fee and lowest price") lives in `printPrice` (shared) and `RATE_KEYS`, so sent quotes keep it (older quotes get 0 in `orderRules`). Grams, minutes and stock stay real; fixed/set/own prices skip them. Each design can also have its own flat fee (`flatFee` on the gallery row, owner form "Flat fee for this design only", `flatFeeSum` hint) that is added to `baseFee`: items carry it as `designFee` (`galleryItemFields`, re-read from the gallery at quote time by `ownerDesignFee`, so customers can't forge it); `printPrice` adds it in the calculated branch only. Customers never see a breakdown. Sales: `settings.sales` ([{ id, name, kind 'percent'|'amount', value, designs [], starts, ends, live }], `cleanSettings`, switch `sales`), owner fold "Sales and discounts" on Designs (`renderSalesOwner`, `addSale`, `toggleSale`, `removeSale`). A running sale gives a design's requested items `salePct/saleOff/saleName` (`saleFieldsFor`, via `galleryItemFields`) and `saleAdjust` (in `printPrice`; never applied to the owner's typed `ownerPrice`) takes it off; `renderSaleSticker` shows the shiny sticker on gallery cards and the design page.

## Saved Models: your designs and part breakdown

Owner > Designs > Calculator & Models, "Saved Models" page (`renderOwnerLibraryPage`): the card "Your designs" (`renderLibraryDesigns`) lists every design from the Designs page with its time and weight and, when the design has parts, a breakdown per part (`designPartsBreakdown`: name, optional, grams, minutes). "Add N missing designs to Saved Models" (`addDesignsToLibrary`) saves each design that has a time and weight and no saved model of that name. Saved rows also show the parts of a design with the same name. Breakdowns are read live from the gallery, never copied into the library.

## Shop as home, steps, cart bar (customer flow)

The customer menu has two buttons: Shop (`gallery` tab, default and `goHome`; also lit on the request page via `renderBubble(..., also)`) and Your Order Status (`jobs`). The Shop (`renderGalleryTab`) holds the vacation banner, about card, designs (`topWork` first, "Best seller" `.best-badge`), `renderNotSeeing` (link / idea / custom part; `startHere(kind)` opens the request form), ideas coming soon, how it works and reviews. The request form (`renderSubmitTab`, tab id `submit`) has no copy of the gallery: the item choices are only "I have a link" and "I have an idea" (no big past-work button; the Shop is the menu tab, `#keep-shopping` and the cart bar), an empty gallery item shows `#empty-pick-N`. While shopping `renderCartBar` (`#cart-bar`) keeps "My request (N items)" in reach. Request steps are colored numbered cards (`data-step` 1 items, 2 name and email, 3 Before you send, 4 Check and send; `stepDone`, `stepChip`, `refreshSteps`, run after render and on input) with a sticky `#send-bar` total (`requestTotalText`). The item counter shows only with 2+ items. Order status steps carry `ts-N` colors (styles.css `.tracker-step.ts-N`, ending green at Shipped). `renderSentNote` has a `#what-next` strip (steps, shipping deposit, refund line). `renderReviewSummary` (`#review-summary`) shows average stars, review count and customer photos by the design's order button. SITE_TEXT renames: navGallery 'Shop', navJobs 'Your Order Status', modeGallery 'Choose from the Shop'.

## Pictures from 3D files (color ideas photo, owner)

Designs > design form > "Color ideas photo" > fold "Make the picture from 3D files (STL or 3MF)" (`renderCm3d`, end of features.js, state in the module variable `CM3D`, never in `state`). The owner picks one STL per part (file name = part name) or a 3MF (`cm3dParse3mf`: reads the zip itself, `DecompressionStream`, items/components/transforms); `cm3dSplit` splits one file into its separate shells. The site draws the whole unit from the front and back with its own software renderer (`cm3dRender`: orthographic, z-buffer, 2x antialiasing; no libraries) with every part in its own solid hue (`cm3dHex(j)`), so each area is matched to its part exactly (the normal `labelPixels` path then recolors it for customers). Illustration style adds dark outlines (`CM3D_OUTLINE`, saved as a "Not a part" area) and flat shading bands; Smooth keeps gradients. "Show in the picture" off = the part is left out completely (the owner's way to keep clips/mechanisms private; it is not added to the design's Parts). The Detail slider (`cm3dSimplify`, vertex clustering by grid size) only roughens small features; it does not guarantee they vanish. **Files are read in the browser and never uploaded or saved: only the two PNGs are** (`cm3dUse` -> `uploadStoredPhoto`; a test checks no .stl/.3mf upload and that every upload is a PNG). Parts are matched to the design's parts by name (missing shown parts are added, max 20); regions follow the show order, max 12 shown parts. Also "Use the model's size" fills Size and material (cm, assumes mm files).

## New look preview (owner only)

Owner Help > "New look preview" (`newlook` tab, `renderNewLookPage`, end of features.js): the real Shop home page (`renderGalleryTab`, settings, reviews) restyled in a modern look by CSS scoped under `.nl` at the end of styles.css (Hanken Grotesk loaded on that page only). The frame is `inert`, with Wide/Phone and Match device/Light/Dark buttons (`state.nlPhone`, `state.nlMode`). Customers never get it. Making it live would mean applying the `.nl` rules to the customer page (drop the `.nl-` hero/menu mock, use the real header).

## Apps Script permission limit

email/README.md "Limit what the script can do": the owner's `appsscript.json` has an explicit `oauthScopes` list (send_mail, external_request, scriptapp, drive, gmail.readonly), so Gmail is read-only even if `main` were compromised. Any Code.gs/Loader.gs change that uses a new Google service (Sheets, Calendar, Docs, Gmail send/modify...) needs its scope added to that list by the owner (tell them) and a re-Allow. Keep the list in the README in step with the services Code.gs uses.

## Mark as done

Order screen button "Mark as done" (`renderDoneButton`, `deskDone`, `deskUndone`; shown for orders that can't be timed out, i.e. printing or later) sets `doneAt`: `isMarkedDone` puts the order in the Done tab (`deskTone`), `orderNeeds` returns nothing, and `conversationStatus` says 'handled' for customer messages sent before `doneAt` (so no "Waiting on you"). A newer customer message reopens it by itself. Nothing is emailed; Code.gs doesn't know about it. "Not done: put it back" deletes `doneAt`.

## Hidden colors (e.g. TPU)

Settings > Colors: "Only on products I choose" sets `hidden` on a color (`cleanSettings`). `customerColors(gid)` / `stockedColors(gid)` / `partColorChoices(gid)` leave hidden colors out unless the design's `showColors` ([color ids], `cleanGalleryItem`, owner form `renderShowColorsField`, "Extra colors this design offers") lists them; pass the design id (`item.galleryId`, `g.id`) wherever customers pick colors. Owner edit forms still list every color.

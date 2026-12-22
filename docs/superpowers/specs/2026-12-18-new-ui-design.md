# New UI: the Crema prototype look

Date: 18 Dec 2026 · Branch: `new-ui-experimental` (from `develop`) · Owner: Joshy

## Intent

Replace the app's current look (dark espresso and gold, Cormorant Garamond serif, handbook 9.3 to 9.6)
with the look of **`Crema prototype/index.html`** (the main reference). **`Crema & Co. look sample.pdf`**
(repo root, 3 pages) is guidance on top of it. This becomes the app's look for everyone.

The main concern is **not causing bugs**. The app works today and has 476 passing tests. The new look
changes how things look and how the parts the PDF shows are laid out, not what the app does.

## Which reference wins

1. **Look** (colours, type, radii, shadows, buttons, fields, chips, tables, header, footer, home
   page sections): from the prototype's CSS (lines 9 to 200 of `index.html`).
2. **Layout of the parts the PDF shows** (product card, cart summary, staff deliveries): from the
   PDF. The user picked "match the PDF fully" for these.
3. **Glass**: always liquid-glass-react, never the prototype's CSS `.glass`/`.glass-strong` (the
   user's decision, see "Glass" below).
4. **Pages neither one shows**: the prototype's page of the same name (`R.cart`, `R.product` and so
   on) is the layout reference. Pages the app doesn't have are not added.

This order is **my reading** of "build upon the prototype's look; the PDF is just guidance" combined
with "match the PDF fully". The user should check it.

## Goals

- Every page in `frontend/src` uses the prototype's design system: the 8 neutral colours,
  Instrument Sans, white panels on a porcelain page, steel hairlines, the glass bar on top.
- The home page follows `R.home` in the prototype: a full-screen hero with rotating videos and a
  glass box, "Shop by section", the milk-pour video band, the "How do you take it?" cups band,
  and "What people are buying". The footer gets the prototype's video band and wordmark.
- The product card, cart summary and staff deliveries are laid out as on the PDF.
- Each CSS file is restyled properly, with clean token names (approach C).

## Non-goals

- No change to behaviour, routes, API calls or data.
- **Header links stay as they are** (the user's decision): Home, Shop, Orders, Wishlist, plus
  Admin/Support for staff, styled like the prototype. Search, account, cart, the mobile menu and
  the staff link stay.
- The prototype's extra pages (invoices, pricing, reports, refunds, notifications, queue,
  categories) and its extra features (offline strip, prototype role switcher, chat file uploads)
  are not built.
- No dark mode.

## Anti-goals: these count as failure even if the page looks right

- A behaviour test breaks. Tests may change only where the user picked a new layout or new copy:
  the home page, the product card and deliveries. Each changed assertion must check the same
  behaviour as before (same link targets, same API calls, same accessible names wherever the
  element survives).
- Class names, roles, labels or `data-testid`s that other code or untouched tests rely on are
  renamed or removed (`status-*`, `site-nav-open`, `site-nav-link active`, `order-step-*`,
  `qty-stepper-over`, `toast-error`, `cart-count`, `wishlist-count`).
- Text that fails WCAG AA contrast. Steel `#8C9197` is never text.
- The header covers content, can't be reached by keyboard, or the mobile menu breaks. The hero
  video has no pause control (the prototype has one; WCAG 2.2.2).

## Constraints

- **Team rules** (`TEAM_INSTRUCTIONS.md`): "don't touch global.css" and "no libraries that aren't
  on the list". This work does both (it rewrites `global.css`, upgrades React 18 to 19 and adds
  liquid-glass-react). The user decided to do it anyway; **the PR says so up front and needs the
  Scrum Master's OK.** PRs go to `develop`; no force push.
- **React 19** is on this branch already (liquid-glass-react 1.1.1 needs React 19 or newer); all
  476 tests pass. `tests/CartPage.test.jsx` "Loading your cart" got a `waitFor`.
- **How liquid-glass-react places itself** (read from `dist/index.esm.js`):
  - It always sets `transform: translate(-50%, -50%)` plus a mouse offset, and puts `top`/`left`
    at `50%` unless `style` sets them. So **`style.top`/`style.left` place its centre**, and any
    `transform` you pass is replaced.
  - `position` defaults to `relative`; set it explicitly.
  - It measures its size on mount and window resize only, not when its content changes.
  - It renders several layered siblings (glass, border spans with blend modes, an SVG filter).
  - Its `onClick` sits on a `div`; never use it. Put real `<button>`/`<a>` elements inside.
  - Safari and Firefox show the blur and tint, not the warp. That's acceptable.
- **Tests run in jsdom** (zero-size rects, no SVG filters). Header and HomePage tests must still
  render `<LiquidGlass>` without errors.
- **Assets.** Videos and photos come from `Crema prototype/` and go in `frontend/public/videos/`
  and `frontend/public/images/home/`. The eight videos total 36 MB, which is a lot for git.
  Re-encode them for the web (H.264, `-crf 26`, `+faststart`, no audio) after upscaling (below).

## Approaches (the user picked C)

- **A. Change the token values in `global.css`.** Smallest diff, but names like `--accent` end up
  holding black. Not picked.
- **B. An override stylesheet after `global.css`.** Easy to undo, but every colour lives in two
  places. Not picked.
- **C. Restyle every CSS file, with new token names.** The closest match and clean names, but the
  biggest diff (about 25 CSS files) and the most likely to conflict with teammates. **Picked.**

## The design, as decided

### Tokens (replace `:root` in `src/styles/global.css`)

`--black #14100D`, `--ink #221B16` (all text), `--brown #3A322C` (focus ring), `--iron #4A4440`
(dark UI: chips that are on, delivered status, your own chat messages), `--porcelain #F6F4F1`
(page), `--paper #FFFFFF` (panels), `--steel-light #C9CCD0` (borders, disabled), `--steel #8C9197`
(dividers, never text), `--soft rgba(34,27,22,.62)` (quiet text), `--line rgba(34,27,22,.12)`
(hairlines), `--error #8A2B20` (from the prototype's `.err`). The old tokens are deleted, not
aliased, so a missed reference shows as a missing colour.

### Type

Instrument Sans 400, 500 and 600 (Google Fonts, in `index.html`, replacing the current link).
Outfit 300 only for the 404 number and the footer wordmark, as in the prototype. Headings 500 with
`-0.02em` letter-spacing; h1 `clamp(32px, 4.4vw, 52px)`, h2 `clamp(24px, 2.6vw, 32px)`, h3 18px.
Prices use `tabular-nums`. The old italic gold `<em>` in headings becomes plain text.

### Shared pieces (`global.css`, same class names, prototype look)

- `.btn-primary` = prototype `.btn` (iron gradient, white text, 10px radius, 46px tall).
  `.btn-secondary` = prototype `.btn.ghost`. Disabled at 45% opacity.
- `.card`/panels = prototype `.panel` (white, 14px radius, hairline). Photo tiles = `.ph`.
- `.input` = the prototype's field: 46px, 10px radius, hairline border, label above in `--soft`.
- `.chip`/`.chip-active` = prototype `.chip`/`.chip.on`.
- `.status-pill` = prototype `.status` (small grey label; delivered is iron with white text;
  cancelled is outlined). The `status-*` class names stay.
- Tables = prototype `table`/`th`/`td`, numbers right-aligned. Timeline = prototype `.tl`.
- Toasts, dialog and chat box = the prototype's.

### Glass (changed on 18 Dec, after the first version)

**liquid-glass-react is out.** In Chromium it only blurred: its displacement filter sits on `filter`,
which did not bend the page behind it (checked on one video frame, also at 4x strength). The
tints on top, up to 90% white, hid the rest. `GlassPane` now draws the glass itself:

- `utils/lens.js` makes a displacement map for the pane's size: flat in the middle, bending
  towards the middle along the rim. `GlassPane` uses it inside `backdrop-filter`.
- Chrome, Edge and Opera show the bending. Safari and Firefox show frosted glass.
- Tints are light (`--glass-tint`), the rim light follows the pointer, and the header turns to dark
  glass with white text over sections marked `data-dark`.
- Glass is also used for the section names on the home tiles, all video pause buttons, the search
  panel, the chat button and the toasts.
- Never animate `opacity` on a parent of a pane: the glass then loses sight of the page.

Motion: entrances on page load, tiles and cards that rise as they scroll in (CSS `view()`
timelines), a nav pill that slides, drifting videos, and hover and press effects. All of it stops under
`prefers-reduced-motion`.

The rest of this section is the first version, kept for the record.


Glass is used only where it sits over a photo or video, which is where the effect shows:

- the header bar (over the hero, then over the page as you scroll)
- the hero box
- the "How do you take it?" box
- the hero pause button

Elsewhere the prototype used CSS glass over the plain page (cards, menus, chat, toasts). Those
become plain white panels: there's nothing behind them to refract, and every `<LiquidGlass>` adds
an SVG filter and mouse listeners. **This is my call.**

Every `<LiquidGlass>` sets `elasticity={0}` except the hero box. The hero box gets the default
wobble; the builder tunes it.

### Header (`Header.jsx` + `Header.css`)

The prototype's `.hdr`/`.bar`: a pill that floats 14px from the top, up to 1120px wide and 58px
high, inside `<LiquidGlass cornerRadius={999} style={{ position: 'fixed', top: '43px', left: '50%' }}>`.
The logo reads "Crema & Co." (600 weight, no tagline). The active nav link gets the prototype's
sliding white pill. The cart count is a black badge. The mobile menu is the prototype's `.sheet`
(a plain white panel). Every existing link, label, `data-testid` and class stays. `.app-main`
gets 120px top padding, and the home hero pulls up under the bar (`margin-top: -120px`).

### Home page (`HomePage.jsx` + `HomePage.css`), from `R.home`

1. **Hero**: 100vh, six videos crossfading (`hero-beans-falling`, `coffee-machines`,
   `manual-brewers`, `grinders`, `text-bg-crema`, `latte-art`), with a shade gradient. A glass box
   holds "Make the coffee you'd queue for." and two buttons. The pause button is glass.
   `prefers-reduced-motion` shows the first poster only. Videos play only while on screen
   (`IntersectionObserver`), as in the prototype.
2. **Shop by section**: five tiles (Coffee Machines, Manual Brewers, Grinders, Coffee,
   Accessories) with the prototype's `img/*.jpg`. Each links to one existing category, because
   the shop filters by one category at a time: machines → `/shop/espresso-machines`,
   brewers → `/shop/french-press-moka`, grinders → `/shop/grinders`, coffee → `/shop/coffee`,
   accessories → `/shop/care-accessories`. No product counts. **My call.**
3. **Band**: the `milk-pour` video, "Café quality, at your counter.", "About us" → `/about`.
4. **Cups band**: `cup-colours-zoom.jpg`, a glass box, "How do you take it?",
   "Find your coffee" → `/shop/coffee`.
5. **What people are buying**: four product cards from the existing featured/products call.
   **Builder:** check which endpoint `HomePage.jsx` already uses.

The hero's copy and buttons replace today's ("Better coffee, starts at home.", the stats and the
featured card). `HomePage.test.jsx` is updated to the new copy and keeps its link-target checks.

### Footer

The prototype's footer: link columns, a base row, and a 280px `home-bottom-beans` video band with
the "Crema & Co." wordmark. Existing links stay.

### Product card (PDF page 2)

Photo tile on top, then name (18 / 500), then the category on the left and the stock on the right
("Only 1 left", "80 in stock", "Sold out"). The footer row holds the price (tabular) and a text
**"Add to cart"** button, which shows "Sold out" and is disabled when out of stock. The button
keeps its accessible name `Add <name> to cart`. The wishlist heart stays top right, as in the
prototype. BEST SELLER/SOLD OUT badges: keep BEST SELLER as a small label on the photo; SOLD OUT
moves into the stock line. **My call.** `ProductCard.test.jsx` is updated to match.

### Cart summary (PDF page 3)

One line per item (`<name> × <qty>`, line total), a hairline, then **Total** in 600 weight and a
full-width Checkout button. The PDF's "Delivery: Free" row is **left out**: the app has no delivery
fee rule, and the row would be a new claim about the business. **My call.**

### Staff deliveries (PDF page 3, the prototype's `R.deliveries`)

- One white card per order. The card header holds "Order <id>", then the customer and address in
  `--soft`, then the status and one action button ("Mark in transit" or "Mark delivered") on the
  right.
- Below the header, a table of that order's deliveries: Product, Delivery, Qty, Total.
- The prototype's To deliver / Completed / All chips go above the cards.
- The behaviour is unchanged: `moveOrder(orderId, status)` already moves a whole order. Only the
  grouping is new.
- `deliveriesPage.test.jsx` swaps `.closest('tr')` for the order card wherever it means the order.

### Everything else

Cart, checkout, product page, catalog, orders, order detail, profile, wishlist, login/register,
help/about/terms/privacy, 404/no access, support chat and the admin pages (products, stock,
comments) are restyled with the shared pieces above. Each follows the prototype page of the same
name for layout. Their JSX changes only where that layout needs a wrapper, and their tests don't
change.

### Video upscaling (separate, already requested)

The five section videos in the hero (coffee-machines, manual-brewers, grinders, text-bg-crema,
latte-art) are 1080p frames of soft, low-detail footage. They are upscaled with **Video2X 6.4.0**
(Real-ESRGAN, AMD GPU over Vulkan) to 2560×1440 to match the hero clip, then re-encoded for the
web. The originals in `Crema prototype/videos/` are kept.

### Checking it

- `npm test` and `npm run build` pass.
- Screenshot every route at 1280px and 390px wide (headless Chrome) and compare with the
  prototype and the PDF.
- Grep: no old token names, and no hex colours outside `global.css`.
- Keyboard pass on the header, hero pause, product card and deliveries.

## Left to the builder

- Spacings and radii the references don't show.
- How to split the work into commits, and in what order.
- The hero box's wobble settings.
- Mobile: follow the prototype's breakpoints (900, 860, 640 and 440px).

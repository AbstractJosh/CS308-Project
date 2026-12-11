# Progress demo checklist (SCRUM-93)

Progress demo: week 11 (11 Dec). Requirements checked: 1, 3, 4, 5, 7 and 9 of the course project.
First checked against `develop` on 24 Nov 2026 (after #50, #55, #56). Updated on 3 Dec 2026 against `develop` 847d3a2 together with the open PRs #63 to #71, and the bugs found then.

Legend: **Done** = works on develop now. **Sprint 3** = a planned Sprint 3 card covers it. **Gap** = nothing covers it yet, a new card is needed. **Bug** = it exists but does not work right; the card fixes it.

## Req 1: categories, select a product, add to cart

| Check | Status | Where |
|---|---|---|
| Products are shown in categories (`/shop`, category chips) | Done | CatalogPage, `GET /categories`, `GET /products?category=` |
| A product page can be opened from the catalog | Done | ProductPage |
| Add to cart from the card and from the product page | Done | `useAddToCart`, CartContext (SCRUM-71) |
| The product page quantity counts what is already in the cart, and the toast says how many were really added | **Bug** | SCRUM-143 (Sezin), SCRUM-144 (Neslihan) |
| Cart page: change quantity, remove | Done | CartPage, cart API (SCRUM-33) |

## Req 3: stock, delivery department, order status

| Check | Status | Where |
|---|---|---|
| Stock is shown when a product is selected | Done | ProductPage stock row and card stock label |
| Quantity in the cart can never go above stock | Done | cart API (SCRUM-33) |
| When stock drops below what is in a cart, the cart page shows the real amount and asks to lower it | **Bug** | SCRUM-145 (Sezin); payment already refuses with "has only N left" |
| Buying lowers the stock and raises popularity | Done | `placeOrder` transaction (SCRUM-35) |
| The order reaches the delivery department | Done | delivery rows, `/admin/deliveries` (SCRUM-57) |
| Order history shows processing / in transit / delivered | Done | OrderHistoryPage (SCRUM-40), order status buttons (SCRUM-60) |

## Req 4: guest cart, login before paying, bank, invoice, email

| Check | Status | Where |
|---|---|---|
| A guest can browse and add to the cart | Done | guest cart in localStorage (SCRUM-71) |
| Checkout asks a guest to log in, then comes back | Done | SCRUM-42 |
| The guest cart is kept after login | Done | `POST /cart/merge` (SCRUM-34) |
| The mock bank approves 4242 4242 4242 4242 and rejects 4000 0000 0000 0002 | Done | `bankService.charge`, `POST /checkout` (SCRUM-44, SCRUM-59) |
| The invoice is shown on the screen after payment | **Bug** | the confirmation shows the order and only the invoice number; SCRUM-147 (Sezin) shows the invoice itself |
| A PDF of the invoice is emailed | Done | Ethereal test inbox, preview link in the backend log (SCRUM-50); a real inbox on the demo laptop: SCRUM-148 (Murat) |
| The PDF can be downloaded | Done | `GET /invoices/:id/pdf` (SCRUM-49, SCRUM-54) |

### Invoice email to a real inbox on the demo laptop (SCRUM-148, Murat)

Requirement 4 needs the invoice PDF emailed to the user. Without SMTP settings it goes to an Ethereal test inbox (link in the backend log), which the TA cannot see, so the demo laptop sends through a demo Gmail instead. No code change: `email.service.js` uses the SMTP server whenever `SMTP_HOST` is set (SCRUM-48).

Setup on the demo laptop (Neslihan), once:

1. Murat made a separate Gmail for the demo with 2-Step Verification on, and an App password named "Crema demo" (Google Account > Security > App passwords). He sent the address and the app password to Neslihan in a private message. They are never written in Jira, WhatsApp or git.
2. In `backend/.env` (it is in `.gitignore`):
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=<demo Gmail address>
   SMTP_PASS=<the 16-letter app password, no spaces>
   MAIL_FROM=Crema & Co. <demo Gmail address>
   ```
3. Restart the backend (`.env` is only read at start).

For every run (video, rehearsal, live demo):

- Step 12, sign up with the demo address plus a new tag: `<name>+1@gmail.com`, `<name>+2@gmail.com`, ... The site sees a new customer each time (an address can sign up only once), but Gmail delivers all of them to the same demo inbox.
- Keep the demo inbox open in a browser tab. At step 15, show the email "Your Crema & Co. invoice INV-..." with the PDF attached.
- If the email fails, the confirmation page says "We could not email the invoice this time, but your order is placed" and offers "Download invoice (PDF)"; the order stays (SCRUM-50). The backend log shows the reason, for example `Invalid login` when the app password is wrong.

| Check | Status | Where |
|---|---|---|
| The invoice email with the PDF reaches a real Gmail inbox | Done | checked on 9 Dec 2026 on Murat's laptop, develop `a9fda04`: signed up as `<name>+1@gmail.com`, paid with 4242, the email with `INV-000003.pdf` arrived in the demo inbox |
| A failed email still keeps the order and says so on the confirmation page | Done | same check with a wrong app password: order #2 was placed and the confirmation offered the PDF download |

## Req 5: ratings and comments

| Check | Status | Where |
|---|---|---|
| Reviews table and API | Done | SCRUM-72, SCRUM-73 (Luis), #65 |
| Only products in a delivered order can be rated and commented | Done | SCRUM-73 (#65); delivered status from SCRUM-60 |
| Rating 1 to 5 is visible at once, comment waits for approval | Done | SCRUM-73 (#65) |
| Star rating and comment form on the product page | Sprint 3 | SCRUM-85 done on fake data; SCRUM-87 (Sezin) connects it to the API, priority Highest |
| Product manager approves or rejects comments | Sprint 3 | SCRUM-90 (Sidar), SCRUM-83 / SCRUM-91 (Ulukan, Sidar), #68 |
| Whole flow tested end to end | Sprint 3 | SCRUM-74, SCRUM-75 (Luis), SCRUM-88 (Sezin), SCRUM-96 (Neslihan) |
| Demo data: the demo customer has a delivered order, and there is one approved and one pending comment, so req 5 can be shown without placing and delivering an order live | Sprint 3 | SCRUM-115 (Murat), #71 |

## Req 7: search and sort

| Check | Status | Where |
|---|---|---|
| Search by name or description | Done | SCRUM-37 |
| Search works with Turkish letters (ı, İ, ş, ğ, ç, ö, ü) | Done | SCRUM-114 (#55) |
| Sort by price and by popularity | Done | SCRUM-38 |
| An out-of-stock product is still found by search | Done | SCRUM-37 |
| An out-of-stock product cannot be added to the cart | Done | card button disabled, product page buttons disabled, cart API refuses |

## Req 9: product properties

| Check | Status | Where |
|---|---|---|
| ID, name, model, serial number, description, quantity in stock, price, warranty status, distributor | Done | `products` table (001_init), product page spec list |

## Not a demo requirement, but it affects the demo

| Check | Status | Where |
|---|---|---|
| The site looks consistent and professional (req 6) | Sprint 3 | SCRUM-94 new look, SCRUM-95 empty / loading / error states (Neslihan) |
| Admin area on a narrow screen, small buttons in the delivery list (Sidar's notes on #50) | Sprint 3 | SCRUM-95 (Neslihan) |
| The demo runs on someone else's laptop from a fresh clone (README steps) | Sprint 3 | SCRUM-98 to SCRUM-103 (everyone) |
| Demo script: who shows what, in which order | Sprint 3 | SCRUM-97 (Neslihan) |

## Result

- Requirements 7 and 9 are done on develop.
- Requirements 1, 3 and 4 work, with bugs to fix before the demo: SCRUM-143, 144, 145, 147 and 148.
- Requirement 5: the backend is done (#65); the demo data is in #71; the product page still needs SCRUM-87, which is the most important card before 11 Dec.
- The click order and who presents each part are planned in SCRUM-97.

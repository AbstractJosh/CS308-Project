# Crema & Co. API

Base URL: `http://localhost:4000/api`. JSON in and out.
Protected routes need the header `Authorization: Bearer <token>`.

Every error looks like this (`details` only on validation errors):

```json
{ "error": "Enter a valid email", "details": [{ "field": "email", "message": "Enter a valid email" }] }
```

The full contracts are in the project handbook, section 8. Add your endpoint here in the
same PR that adds it, inside your area's section. Shared file: only add lines in your own
section, never rewrite or delete other people's lines.

## System

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET /health | - | - | 200 `{ "status": "ok" }` | - |

## Auth (Ulukan)

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| POST /auth/register | - | `{ name, email, password, taxId, homeAddress }` | 201 `{ user, token }` | 400, 409, 429 |
| POST /auth/login | - | `{ email, password }` | 200 `{ user, token }` | 400, 401, 429 |
| GET /auth/me | user | - | 200 `{ user }` | 401, 404 |

`user` is `{ id, name, email, taxId, homeAddress, role, createdAt, updatedAt }`, never the password hash.
429: login and register allow 50 requests per 15 minutes per IP.

## Catalog (Luis, Sidar)

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET /categories | - | - | 200 `{ categories }` | - |
| GET /products | - | query `category` (slug, optional) | 200 `{ products }` | 400 (bad category) |
| GET /products/:id | - | - | 200 `{ product }` | 400 (bad id), 404 |
| GET /products?q= | - | query `q` (search, optional, up to 100 characters), works with `category` | 200 `{ products }` | 400 (search too long) |
| GET /products?sort= | - | query `sort`: `price_asc`, `price_desc`, `popularity` or `newest` (optional), works with `category` and `q` | 200 `{ products }` | 400 (bad sort) |

`category` is `{ id, name, slug, section, description, productCount }` (productCount counts active products only).
`section` (SCRUM-154) is the shop menu section the category shows under: `machines`, `brewers`, `grinders`, `coffee` or `accessories`. Every category has one.
`product` is `{ id, name, model, serialNumber, description, quantityInStock, price, listPrice, discountPercent, warrantyStatus, distributor, imageCount, popularity, categoryId, createdAt, updatedAt, inStock, category: { id, name, slug } }`, never `cost` or `isActive`.
`price` is what the customer pays now. `listPrice` is the price without the discount and `discountPercent` the running discount, 0 to 99 (SCRUM-119). Without a discount `discountPercent` is `0` and both prices are the same.
Sprint 3 (Luis): every Product object (catalog, cart, wishlist, admin) also has `averageRating` (every rating of the product, rounded to 1 decimal, `0` with no ratings) and `ratingCount`. Ratings count at once; comments do not change them.
Only active products are returned; out-of-stock products are still listed with `inStock: false`. An unknown category slug gives `{ "products": [] }`. Products come in id order.
Search (`q`) matches the name or the description, without caring about upper or lower case. `%`, `_` and `\` in the term are searched as plain characters. A blank `q` is ignored. Out-of-stock products are found too, with `inStock: false`.
Turkish letters are folded on both sides (ı and İ to i, ş to s, ğ to g, ç to c, ö to o, ü to u), so `fabrikasi`, `FABRİKASI` and `Fabrikası` all find "Kahve Fabrikası" (SCRUM-114).
Sort: `popularity` and `newest` put the highest first. Products with the same price or popularity stay in id order, so the order never jumps between requests. Without `sort` products come in id order.

## Cart (Luis)

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET /cart | customer | - | 200 `{ cart, lowered }` | 401, 403 |
| POST /cart/items | customer | `{ productId, quantity }` | 200 `{ cart }` | 400, 401, 403, 404 |
| PATCH /cart/items/:productId | customer | `{ quantity }` | 200 `{ cart }` | 400, 401, 403, 404 |
| DELETE /cart/items/:productId | customer | - | 200 `{ cart }` | 400 (bad id), 401, 403 |
| DELETE /cart | customer | - | 200 `{ cart }` | 401, 403 |
| POST /cart/merge | customer | `{ items: [{ productId, quantity }] }` (max 50) | 200 `{ cart, lowered }` | 400, 401, 403 |

`cart` is `{ items: [{ productId, quantity, product }], itemCount, subtotal }`. `product` is the Product object above, `itemCount` counts units (2 grinders = 2) and `subtotal` is rounded to 2 decimals. Every cart route answers with the whole cart, so the page can just replace its state. Lines come in the order they were added; removed products are not shown.

Guests keep their cart in `localStorage` (`crema_guest_cart`); these routes are only for logged-in customers. Staff cannot buy, so they get 403 on every cart route (SCRUM-146, req 17).

- `quantity` is a whole number from 1 to 99 (400 otherwise).
- POST /cart/items adds to what is already in the cart, capped at stock. Missing or removed product: 404 `Product not found`. No stock: 400 `This product is out of stock`. The cart already holds all the stock: 400 `Only N in stock`.
- PATCH sets the quantity. Above stock: 400 `Only N in stock`. Product not in the cart: 404 `This product is not in your cart`.
- DELETE of a product that is not in the cart is not an error.
- POST /cart/merge runs once after login with the guest cart. Quantities of the same product are added and capped at stock; products that are gone or out of stock are dropped. It runs in one transaction. The frontend then clears `crema_guest_cart`.

**Lowered lines (SCRUM-156).** A saved cart never holds more than the stock. When the product manager lowers the stock (`PATCH /admin/products/:id/stock`, or `quantityInStock` in `PATCH /admin/products/:id`) or a purchase takes units, every cart line above the new stock is set to it, or removed at 0, in the same transaction.

`lowered` tells the customer about it: `[{ productId, name, from, to }]`, for example `[{ "productId": 5, "name": "Sage The Bambino Plus", "from": 5, "to": 2 }]`. It is always there, `[]` when nothing was lowered.

- Only `GET /cart` and `POST /cart/merge` send it (at login the frontend calls one or the other). **Each line is sent once**: the next call answers `[]`, so keep it in state for as long as the note is shown.
- `to: 0` means the line was removed. It is no longer in `cart.items`, so `name` is sent here.
- Lowered twice before the customer looked is one line: `from` is what they last saw, `to` is the latest.
- Adding, changing or removing that product in the cart drops its unsent line.
- A cart with unsent lines cannot be paid: `POST /checkout` answers 409 `<name> has only N left`, so nobody pays for fewer items than the page showed. Load the cart again (`GET /cart`), then pay.

## Orders (Luis, Ulukan)

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET /orders | user | - | 200 `{ orders }` newest first | 401 |
| GET /orders/:id | the order's customer, sales manager, product manager, support agent | - | 200 `{ order }` | 400 (bad id), 401, 403, 404 `Order not found` |
| POST /checkout | customer | `{ deliveryAddress, card: { number, holderName, expiryMonth, expiryYear, cvv } }` | 201 `{ order, invoice: { id, invoiceNumber }, emailSent }` | 400, 401, 402, 403 (staff), 409 |
| POST /orders/:id/cancel | the order's customer | - | 200 `{ order }` with status `CANCELLED` | 400 (bad id, not `PROCESSING`), 401, 403 (staff, another customer), 404 `Order not found` |

`order` is the Order object of handbook 8.1: `{ id, status, total, deliveryAddress, cardLast4, createdAt, deliveredAt, items: [{ id, productId, name, model, quantity, unitPrice }], invoice: { id, invoiceNumber } }`. `total` and `unitPrice` are numbers; `unitPrice` is the price paid at checkout, not today's price. `deliveredAt` is `null` until the order is delivered. `invoice` (SCRUM-152) is the same object as in the `POST /checkout` answer, or `null` if the order has no invoice; use its `id` for `GET /invoices/:id/pdf`. A support agent sees it here but gets 403 for the PDF.

- GET /orders gives only the logged-in user's own orders (staff too), each with its items. No orders: `{ "orders": [] }`. Orders with the same `createdAt` put the higher id first.
- GET /orders/:id: any other customer gets 403, even for an order that exists.
- POST /orders/:id/cancel (SCRUM-81, req 14): only a `PROCESSING` order can be cancelled; any other gives 400, for example `This order is IN_TRANSIT, so it can no longer be cancelled`. One transaction locks the order, sets `CANCELLED` and puts every item's quantity back into stock and off popularity. Two cancels at the same time: one gets 200, the other 400. The payment is not refunded here.

### Fake bank rules (Ulukan)

No real bank is called, so use only these test cards, with any valid expiry and CVV.

| Card number | Result |
|---|---|
| `4242 4242 4242 4242` | Approved: 201 |
| `4000 0000 0000 0002` | Rejected by the bank: 402 |
| `4242 4242 4242 4241` | Invalid number (fails the Luhn check): 400 |

The bank approves every valid number except those ending in `0002`.
`bankService.charge({ cardNumber, amount })` in `backend/src/services/bank.service.js` returns `{ approved, reference }`.
`reference` is `BNK-` plus 16 characters when approved and `null` when rejected. An `amount` of zero or less is never approved.

`card` in the body of `POST /checkout` is `{ number, holderName, expiryMonth, expiryYear, cvv }`:

- `number`: string, 13 to 19 digits, passes the Luhn check. Spaces are removed first.
- `holderName`: string, 2 to 100 characters after trimming.
- `expiryMonth`: whole number, 1 to 12.
- `expiryYear`: whole number with 4 digits. A form that shows MM/YY sends `2029` for `29`.
- Expiry must be this month or later, by the server's date. A card ending 11/2026 works until the end of November 2026.
- `cvv`: string, 3 or 4 digits for every card. It is a string so a leading zero is kept.

A wrong field gives 400 with `details`, where `field` is the name below:

| `details[].field` | `message` |
|---|---|
| `card` | `Card details are required` (the body has no `card` object) |
| `card.number` | `Card number is required`, `Enter a valid card number` |
| `card.holderName` | `Name on card is required`, `Name on card must be 2 to 100 characters` |
| `card.expiryMonth` | `Expiry month is required`, `Enter a valid expiry month`, `This card has expired` |
| `card.expiryYear` | `Expiry year is required`, `Enter a valid expiry year` |
| `card.cvv` | `CVV is required`, `CVV must be 3 or 4 digits` |

Rejected by the bank: 402 `{ "error": "Payment was rejected by the bank" }`. Nothing is saved and the cart and stock stay the same, so the user can try another card.

Checks run in this order: card fields (400), lines lowered but not sent yet (409, see Cart), empty cart (400 `Your cart is empty`), stock (409), bank (402).

### Checkout (Luis, Neslihan, SCRUM-59)

- `deliveryAddress`: 10 to 300 characters after trimming. Messages: `Delivery address is required`, `Delivery address must be 10 to 300 characters` (`details[].field` is `deliveryAddress`).
- Not enough stock: 409 with `details: [{ field: "productId", message: "<name> has only N left" }]`.
- Everything runs in one transaction: order, items, deliveries, payment and invoice are saved together, stock goes down, popularity goes up and the cart is emptied. Any error saves nothing.
- The invoice email is sent after the commit; `emailSent` is `false` if it failed, and the order stays.
- Only customers can check out; staff get 403.

Only the last 4 digits and a salted hash of the number are saved, never the full number or the CVV.

## Wishlist (Ulukan)

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET /wishlist | customer | - | 200 `{ products }` | 401, 403 |
| POST /wishlist | customer | `{ productId }` | 200 `{ products }` | 400, 401, 403, 404 `Product not found` |
| DELETE /wishlist/:productId | customer | - | 200 `{ products }` | 400 (bad id), 401, 403 |

`products` is a list of Product objects, oldest first. Every route answers with the whole wishlist, so the page can just replace its state. Removed products are not shown. Staff get 403.

- One row per user and product: adding a product that is already there is not an error.
- POST with a missing or removed product: 404. DELETE of a product that is not there is not an error.

## Chat (Ulukan)

Live chat between a customer or guest and a support agent (req 13, handbook 7.7, SCRUM-123 to
125). It runs on **Socket.IO** on the API's port, path `/api/socket.io` (through Vite in
development, so the client connects to the page's own origin):

```js
import { io } from 'socket.io-client';
const socket = io({ path: '/api/socket.io', auth: { token } }); // customer or support agent
const socket = io({ path: '/api/socket.io', auth: { guestToken } }); // guest; leave it out before the first chat
```

A bad or expired login token, or a product or sales manager, gets `connect_error` with the error text as `err.message`.

Every event the client sends takes an acknowledgement callback, which gets the answer like an HTTP response: the data on success, or `{ error, status, details? }` (`status` is the HTTP code it would have had).

| Client sends | Who | Payload | Answer | Errors |
|---|---|---|---|---|
| `chat:start` | customer, guest | `{}` | `{ conversation, messages }` of the current chat, or `{ conversation: null, messages: [] }` | 403 (agent) |
| `chat:start` | customer, guest | `{ body }` | `{ conversation, messages, guestToken? }` | 400, 403 (agent), 429 |
| `message:send` | the chat's customer or guest, the agent who claimed it | `{ conversationId, body }` | `{ message }` | 400, 401, 403, 404, 409 `This chat is closed` |
| `chat:claim` | support agent | `{ conversationId }` | `{ conversation, messages }` with status `ACTIVE` | 400, 403, 404, 409 `This chat is no longer waiting` |
| `chat:close` | the chat's customer or guest, the agent who claimed it | `{ conversationId }` | `{ conversation }` with status `CLOSED` | 400, 401, 403, 404 |
| `context:get` | support agent | `{ conversationId }` | `{ customer, orders, cart, wishlist }` | 400, 403, 404 |
| `messages:get` | the support agent who claimed the chat | `{ conversationId }` | `{ conversation, messages }`, all of them, oldest first | 400, 403, 404 |
| `queue:update` | support agent | `{}` | `{ conversations }` | 403 |

| Server sends | To | Payload |
|---|---|---|
| `message:send` | everyone in the chat | `{ conversation, message }` (the sender gets it too; also for a message with a file) |
| `chat:claim` | everyone in the chat | `{ conversation }`: an agent took it |
| `chat:close` | everyone in the chat | `{ conversation }`: it ended |
| `queue:update` | every support agent | `{ conversations }`: every chat that is not closed, oldest first |

"Everyone in the chat" is the customer or guest sockets that ran `chat:start` for it and the agent who claimed it.

`conversation` is `{ id, status, customerId, customerName, agentId, createdAt, updatedAt }`: `status` is `WAITING`, `ACTIVE` or `CLOSED`, and a guest's chat has `customerId: null` and `customerName: "Guest"`. `message` is `{ id, conversationId, senderType, senderId, body, createdAt, attachment }`: `senderType` is `CUSTOMER` (customer or guest) or `AGENT`, `senderId` is `null` for a guest, and `attachment` is `{ id, fileName, mimeType, sizeBytes }` or `null`. A message with a file can have an empty `body`.

- `body` is trimmed text of 1 to 2000 characters (400 `Write a message`).
- Guests: the first `chat:start { body }` answers a `guestToken` once. Keep it (for example in `localStorage`) and connect with `auth: { guestToken }` after a reload; `chat:start {}` then brings the chat back, also when it has ended. Only the token's SHA-256 is stored, so a lost token cannot be recovered. A guest whose chat ended gets a new token with their next chat.
- A customer has at most one chat that is not closed: `chat:start { body }` while one is open adds the message to it.
- Call `chat:start {}` again after every reconnect (the `connect` event): the server forgets the socket's chats when it disconnects, and live events are not replayed. Agents rejoin the chats they claimed by themselves.
- Agents: `queue:update` lists every chat that is not closed, so an agent shows the `WAITING` ones as the queue and the `ACTIVE` ones whose `agentId` is theirs as their chats. They reply after `chat:claim`. Two agents claiming the same chat: the second gets 409.
- `context:get` (SCRUM-125) is read only, for the agent's side panel: `customer` is `{ id, name, email, homeAddress }`, `orders` are the Order objects of GET /orders (newest first, with their delivery status), `cart` is the cart of GET /cart and `wishlist` the Product objects of GET /wishlist. A guest's chat answers `{ customer: null, orders: [], cart: null, wishlist: [] }`.
- Starting chats is limited to 20 per 15 minutes per IP (429).
- `messages:get` (SCRUM-169) is for an agent who reloaded the page: `chat:claim` gives the messages only once, and claiming again is a 409. Send it for each of the agent's own chats; another agent gets 403.

### Files in the chat (SCRUM-169)

Files go over HTTP, not over the socket. Log in with `Authorization: Bearer <token>` (customer or support agent) or, as a guest, send the chat's guest token in the header `X-Guest-Token`.

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| POST /chat/attachments?conversationId= | the chat's customer or guest, the agent who claimed it | `multipart/form-data`: `file`, and `body` (text, optional, up to 2000 characters) | 201 `{ message }` | 400, 401, 403, 404, 409 `This chat is closed`, 413 (too big), 429 |
| GET /chat/attachments/:id | the same people, also after the chat ended | - | 200, the file | 400, 401, 403, 404 |

- PDF, images (JPEG, PNG, GIF, WebP) and videos (MP4, MOV, WebM), up to 20 MB, one file per message. The server checks the file's content, so a renamed file is a 400 `Only PDF files, images and videos can be sent`.
- Everyone in the chat gets the message at once with `message:send`, its `attachment` included. The sender gets it twice (this answer and the event), so drop doubles by `id`.
- A file needs a chat: a visitor without one sends `chat:start { body }` first.
- `GET /chat/attachments/:id` needs the header, so an `<img src>` or a plain link cannot open it: fetch it, then show `URL.createObjectURL(blob)`.
- 60 files per 15 minutes per IP (429). The files are kept in `backend/uploads/chat` (or `UPLOADS_DIR`), not in git.

## Reviews (Luis)

Ratings and comments, Sprint 3 (req 5, handbook 7.7, 8.4).

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| GET /products/:id/reviews | - (token optional) | - | 200 `{ reviews, averageRating, ratingCount, myReview }` | 400 (bad id), 404 `Product not found` |
| POST /products/:id/reviews | customer | `{ rating, comment? }` | 201 `{ review }` | 400, 401, 403, 404 `Product not found`, 409 `You have already reviewed this product` |
| GET /admin/comments | product manager | query `status=PENDING\|APPROVED\|REJECTED` (optional) | 200 `{ comments: [review] }` | 400 (bad status), 401, 403 |
| PATCH /admin/comments/:id | product manager | `{ status: "APPROVED" \| "REJECTED" }` | 200 `{ comment: review }` | 400, 401, 403, 404 `Comment not found` |

`review` is `{ id, productId, productName, customerName, rating, comment, status, createdAt }`, the same object on the product page (Sezin, SCRUM-85) and the comment approval page (Sidar, SCRUM-90).
`status` is the comment's state: `PENDING`, `APPROVED` or `REJECTED`. A rating without a comment has `comment: null` and `status: null`.

- **Who can review**: only a customer who has the product in an order with status `DELIVERED`. Anyone else gets 403 `You can only review products from a delivered order`; staff get 403 from the role check. One review per customer and product (409 for a second one).
- **Body**: `rating` is a whole number 1 to 5 (a number, not `"5"`). `comment` is optional, trimmed, at most 1000 characters; a blank comment is the same as none.
- **Rating at once, comment after approval**: the rating counts in `averageRating` and `ratingCount` (here and on every Product) as soon as it is posted. A comment starts `PENDING`; `reviews` on the product page lists only `APPROVED` comments, newest first.
- **`myReview`**: the logged-in viewer's own review with any status, so the page can say "waiting for approval" or "not approved". `null` for guests and for users without a review. A missing or expired token is treated as a guest, never 401.
- **Approval**: the product manager lists comments (newest first, every status without `status`) and sets `APPROVED` or `REJECTED`. A decision can be changed later. A rating without a comment is not a comment: 404.

## Refunds (Luis)

A customer returns a delivered product and asks for the money back, Sprint 4 (req 16, handbook 7.5, 7.7, 8.4).
SCRUM-116 adds the table and the customer routes; SCRUM-117 adds the sales manager routes.

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| POST /refunds | customer | `{ orderItemId, quantity? }` | 201 `{ refund }` with status `PENDING` | 400, 401, 403 (staff), 404 `Order item not found`, 409 `A refund was already requested for this product` |
| GET /refunds | customer | - | 200 `{ refunds }` own requests, newest first | 401, 403 (staff) |
| GET /admin/refunds | sales manager | query `status=PENDING\|APPROVED\|REJECTED` (optional) | 200 `{ refunds: [adminRefund] }` newest first | 400 (bad status), 401, 403 |
| PATCH /admin/refunds/:id | sales manager | `{ status: "APPROVED" \| "REJECTED" }` | 200 `{ refund: adminRefund, emailSent }` | 400 (bad id or status, `This refund request is already APPROVED`), 401, 403, 404 `Refund request not found` |

`refund` is `{ id, orderId, orderItemId, productId, productName, quantity, amount, status, createdAt, decidedAt }`.
`amount` is a number: the `unitPrice` paid at checkout × `quantity`, so a product bought with a discount is refunded at the discounted price even after the campaign ends. `status` is `PENDING`, `APPROVED` or `REJECTED`. `decidedAt` is `null` while `PENDING`.
`adminRefund` is `refund` plus `customerName` and `customerEmail`, for the sales manager's page.

- **What can be refunded**: one item of the customer's own order (`orderItemId` is `order.items[].id` from GET /orders), only when the order is `DELIVERED` and at most 30 days after the purchase (`createdAt`, handbook 7.5), not after delivery. Otherwise 400, with one of these messages:
  - `This order is IN_TRANSIT, so it cannot be refunded yet. Only delivered products can be returned`
  - `Refunds are only possible within 30 days of purchase`
  - `You bought only 2 of this product`
- **Body**: `orderItemId` is a whole number (a number, not `"41"`). `quantity` is optional, 1 to 99; without it every unit of the item is returned.
- **Someone else's item** gives 404, the same as a missing one, so other customers' order item ids stay hidden.
- **One request per order item**, even after a rejection: a second one gives 409. Two requests sent at the same time: one gets 201, the other 409.
- **Nothing else changes when a customer asks**: the order keeps its status, and stock and money stay the same.
- **Decision (SCRUM-117)**: only a `PENDING` request can be decided, and the decision is final; deciding again gives 400 `This refund request is already APPROVED` (or `REJECTED`). Two managers deciding at the same time: one gets 200, the other 400, so the stock goes back only once.
- **On approval**, in one transaction: the returned units go back into `quantityInStock` and come off `popularity` (never below 0), and the sales manager and the time are saved. The refund is the `amount` saved with the request, so the price paid with any discount. The order keeps its status.
- **Email**: after an approval the customer gets "Your Crema & Co. refund of ₺… was approved" with the amount, the product and the card's last 4 digits. A failed email is logged and does not undo the approval; the answer then has `emailSent: false`. A rejection sends no email (`emailSent: false`).
- **Order history button (Sezin, SCRUM-127)**: show "Request refund" for an item when the order is `DELIVERED`, its `createdAt` is less than 30 days ago and GET /refunds has no request with that `orderItemId`; otherwise show the request's status. The backend checks the same rules again.

## Invoices (Murat)

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| `GET /invoices/:id/pdf` | the order's customer, product manager, sales manager | - | 200 `application/pdf` (`Content-Disposition: inline; filename="INV-000123.pdf"`) | 400 (bad id), 401, 403, 404 `Invoice not found` |

The checkout writes one invoice per order, numbered `INV-` plus the order id padded to 6 digits (order 123 is `INV-000123`).
`POST /checkout` answers with `invoice: { id, invoiceNumber }`, and every Order object has the same `invoice`; use that `id` here.
The PDF shows the invoice number, date, customer name, email and tax ID, delivery address, every item with quantity, unit price and line total, and the total (handbook 7.6). Only the last 4 card digits are printed.
Any other customer gets 403, even for an invoice that exists.

After a successful checkout the customer also gets the PDF by email (SCRUM-50): `invoiceService.sendInvoiceForOrder(orderId)` runs after the commit and returns `true` or `false`, which `POST /checkout` passes on as `emailSent`. A failed email never cancels the order (req 4). In development the backend console prints an Ethereal preview link (see the README).

The frontend opens it with the login token, for example `fetch('/api/invoices/7/pdf', { headers: { Authorization: 'Bearer ' + token } })`, then shows the blob in a new tab. A plain link cannot send the token.

## Admin (Neslihan, Murat, Sidar)

| Method and path | Auth | Request | Success | Errors |
|---|---|---|---|---|
| `GET /admin/deliveries` | product manager | query `completed=true\|false` (optional) | 200 `{ deliveries: [{ id, orderId, customerId, productId, productName, quantity, totalPrice, deliveryAddress, completed, orderStatus }] }` | 400 (bad `completed`), 401, 403 |
| `PATCH /admin/orders/:id/status` | product manager | `{ status: "IN_TRANSIT" \| "DELIVERED" }` | 200 `{ order }` | 400 (bad id, bad status, bad move), 401, 403, 404 `Order not found` |
| `GET /admin/products` | product manager, sales manager | - | 200 `{ products: [adminProduct] }` | 401, 403 |
| `POST /admin/products` | product manager | `productBody` | 201 `{ product: adminProduct }` | 400 (bad field, unknown category), 401, 403, 409 (serial number taken) |
| `PATCH /admin/products/:id` | product manager | any fields of `productBody`, at least one | 200 `{ product: adminProduct }` | 400, 401, 403, 404 `Product not found`, 409 (serial number taken) |
| `DELETE /admin/products/:id` | product manager | - | 204 (no body) | 400 (bad id), 401, 403, 404 `Product not found` |
| `PATCH /admin/products/:id/stock` | product manager | `{ quantityInStock }` | 200 `{ product: adminProduct }` | 400, 401, 403, 404 `Product not found` |
| `PATCH /admin/products/:id/price` | sales manager | `{ listPrice?, discountPercent? }`, at least one | 200 `{ product: adminProduct, notified }` | 400, 401, 403, 404 `Product not found` |
| `POST /admin/categories` | product manager | `{ name, section, slug?, description? }` | 201 `{ category }` | 400, 401, 403, 409 (name or slug taken) |
| `PATCH /admin/categories/:id` | product manager | `{ section }` | 200 `{ category }` | 400 (bad id, missing or wrong section), 401, 403, 404 `Category not found` |
| `DELETE /admin/categories/:id` | product manager | - | 204 (no body) | 400 (bad id), 401, 403, 404 `Category not found`, 409 `This category still has products` |
| `GET /admin/invoices` | product manager, sales manager | query `from`, `to` (`YYYY-MM-DD`, both optional) | 200 `{ invoices: [adminInvoice] }` | 400 (bad date, `from` after `to`), 401, 403 |
| `GET /admin/reports/profit` | sales manager | query `from`, `to` (`YYYY-MM-DD`, both required) | 200 `{ days: [{ date, revenue, cost, profit }] }` | 400 (missing or bad date, `from` after `to`, more than 366 days), 401, 403 |

### Delivery list (Neslihan, SCRUM-57)

One delivery row per order item, written when the order is placed (SCRUM-35). Open deliveries (`completed: false`) come first, then the newest first.
`totalPrice` is the line total the customer paid. `orderStatus` is the order's status (`PROCESSING`, `IN_TRANSIT`, `DELIVERED`, `CANCELLED`).
`completed` becomes `true` when the product manager moves the order to `DELIVERED` (`PATCH /admin/orders/:id/status`, SCRUM-60).
`completed=false` leaves out cancelled orders (SCRUM-81), since there is nothing left to deliver; without the filter they are listed with `orderStatus: "CANCELLED"`.

### Order status (Neslihan, SCRUM-60)

The product manager moves an order forward one step at a time: `PROCESSING` -> `IN_TRANSIT` -> `DELIVERED` (handbook 7.5).
Any other move gives 400, for example `This order is PROCESSING, so it can only be moved to IN_TRANSIT, not DELIVERED`. A `DELIVERED` or `CANCELLED` order cannot be moved: `This order is DELIVERED and cannot be moved any more`.
Moving to `DELIVERED` sets the order's `deliveredAt` and marks every delivery row of the order `completed: true`, in the same transaction. The customer sees the new status in their order history.
The order row is locked while it changes, so two clicks at the same time cannot move it twice.

### Products and categories for the product manager (Murat, SCRUM-76, SCRUM-77)

These are the product manager's tools (req 12); every route needs the `PRODUCT_MANAGER` role, other users get 403 (req 17). Only `GET /admin/products` is also open to the sales manager, for the pricing page (SCRUM-119).
The admin products page (Sidar, SCRUM-89) and the stock page (SCRUM-90) use these routes; their fake data in `ProductsPage.fakeData.js` already has these shapes.

`productBody` is what the product form sends (`toProductBody` in `pages/admin/productForm.js`):

```json
{
  "name": "Sage The Bambino Plus",
  "model": "SES500 BSS",
  "serialNumber": "CRM-EM-1005",
  "description": "Compact espresso machine with fast heat-up and automatic milk frothing.",
  "categoryId": 1,
  "price": 49999,
  "cost": null,
  "quantityInStock": 12,
  "warrantyStatus": "2 years manufacturer warranty",
  "distributor": "Sage official distributor"
}
```

| Field | Rule (the same limits as the database, handbook 6.1) |
|---|---|
| `name` | text, 1 to 150 characters after trimming |
| `model` | text, 1 to 100 characters |
| `serialNumber` | text, 1 to 60 characters; unique, also among removed products |
| `description` | text, not empty |
| `categoryId` | id of an existing category, else 400 `Category not found` |
| `price` | number, 0 or more, at most 2 decimals, below 100,000,000 |
| `cost` | `null` or a number like `price`; `null` means profit uses 50% of the price (req 11) |
| `quantityInStock` | whole number, 0 or more |
| `warrantyStatus` | text, 1 to 100 characters |
| `distributor` | text, 1 to 150 characters |

Text is trimmed before it is saved. A bad field gives 400 with `details`, one entry per field, for example
`{ "error": "Price must be a number, 0 or more", "details": [{ "field": "price", "message": "Price must be a number, 0 or more" }] }`.
A serial number that is already used gives 409 `A product with this serial number already exists`.

`adminProduct` is the public `product` (Catalog section) plus `cost` (number or `null`): `{ id, name, model, serialNumber, description, quantityInStock, price, listPrice, discountPercent, cost, warrantyStatus, distributor, imageCount, popularity, categoryId, createdAt, updatedAt, inStock, category: { id, name, slug } }`. `cost` is only ever sent on these admin routes.

- `GET /admin/products` lists every active product in id order, out-of-stock ones too.
- `POST /admin/products` starts the product with `imageCount: 1` and `popularity: 0`. It has no photos yet (`/images/products/<serialNumber>/01.jpg` does not exist), so pages show their placeholder image.
- `PATCH /admin/products/:id` changes only the fields that are sent and sets `updatedAt`. Sending `cost: null` clears the cost. A new `price` becomes the list price and ends a running discount; the same `price` as now changes nothing, so the discount stays (SCRUM-119).
- `DELETE /admin/products/:id` does not delete the row: it sets `is_active = false`, so the product disappears from the shop, carts can no longer add it, and old orders and invoices still point to it (handbook 6.1). A removed product answers 404 on every admin route.
- `PATCH /admin/products/:id/stock` sets the new stock number (not an amount to add), for example `{ "quantityInStock": 20 }`. The shop shows the new stock right away; `inStock` follows it. Carts that hold more are lowered to it (SCRUM-156, see Cart).

`POST /admin/categories` body: `name` (1 to 80 characters), `section` (required, one of `machines`, `brewers`, `grinders`, `coffee`, `accessories`; missing gives 400 `Choose a section`, anything else 400 `Section must be one of: machines, brewers, grinders, coffee, accessories`), `slug` (optional, 1 to 80 characters, lowercase letters, digits and `-`; made from the name when left out, `Milk Frothers` -> `milk-frothers`), `description` (optional text). Answers 201 with the same `category` object as `GET /categories`, with `productCount: 0`.
`PATCH /admin/categories/:id` (SCRUM-154) moves a category to another menu section. Body `{ "section": "brewers" }`, same rules as above. Answers 200 with the same `category` object as `GET /categories`. Only the section can be changed here.
`DELETE /admin/categories/:id` only works on an empty category: if any product, active or removed, still points to it, it answers 409 `This category still has products`. Move or remove the products first.
The admin pages read the category list from the public `GET /categories`.

### Prices and discounts for the sales manager (Murat, SCRUM-119)

`PATCH /admin/products/:id/price` (req 15) needs the `SALES_MANAGER` role. Examples: `{ "discountPercent": 20 }`, `{ "listPrice": 1499.90 }`, or both together.

- `discountPercent` is a whole number from 0 to 99, else 400 `Discount must be a whole number from 0 to 99`. `0` ends the discount.
- `listPrice` is a number above 0 with at most 2 decimals. A new list price keeps the running discount.
- The API computes `price` = `listPrice` × (1 − `discountPercent` / 100), rounded to 2 decimals. The shop, search, sorting by price, the cart, the wishlist and the checkout all read `price`, so the new price shows everywhere at once. Old orders and invoices keep the price that was paid.
- **Wishlist email**: when the discount gets bigger and the price goes down, every customer with the product in their wishlist gets an email with the old and the new price. `notified` is how many emails were sent. Saving the same discount again, a smaller one or `0` sends nothing (`notified: 0`).
- A failed email is logged in the backend and does not undo the new price.
- One request changes one product; the discounts page sends one per picked product.

### Invoices for the managers (Murat, SCRUM-77, SCRUM-120)

`GET /admin/invoices` lists all invoices, the newest first (req 12, 15). The product manager and the sales manager get the same list.
`from` and `to` filter by the invoice date in Istanbul time and include both days, for example `?from=2026-11-01&to=2026-11-30`. Either one can be left out.

`adminInvoice` is `{ id, invoiceNumber, orderId, total, createdAt, customer: { id, name, email } }`. Open one with `GET /invoices/:id/pdf` (Invoices section); both managers may open every invoice. The browser shows the PDF in a tab, where it can be printed or saved.

### Revenue and profit report (Murat, SCRUM-121)

`GET /admin/reports/profit?from=2026-12-01&to=2026-12-31` (req 15) answers one entry per day, oldest first, both days included. Days without sales are there too, with zeros, so the chart has no gaps. The numbers are TRY; a negative `profit` is a loss.

- `revenue`: price paid × quantity of the orders placed that day (Istanbul time), minus the refunds approved that day. So a day with a refund and few sales can be negative.
- `cost`: the unit cost saved on each order item × quantity. The checkout saves the product's cost, or 50% of the price when it has none (req 11).
- `profit`: `revenue` − `cost`.
- Cancelled orders do not count. A refund does not lower the cost (handbook 7.7).

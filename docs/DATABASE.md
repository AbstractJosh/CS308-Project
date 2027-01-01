# Crema & Co. database design

SCRUM-7 (Murat). This page explains the Sprint 1 tables: users (with roles), categories and
products, plus the carts tables that come in the same first migration. The exact columns are
the contract in handbook section 6.1; this page only draws them and explains why they look
like this. The migration that creates them is `backend/db/migrations/20261105_001_init.js`
(SCRUM-12), and the demo data is `backend/db/seeds/01_catalog_and_users.js` (SCRUM-12).

Database: PostgreSQL 16. Tables and columns are `snake_case`; `src/db/knex.js` turns row keys
into `camelCase`, so JavaScript code and the API always see `quantityInStock`, never
`quantity_in_stock`.

## Diagram (Sprint 1, migration 001)

```mermaid
erDiagram
    users ||--o| carts : "has one cart"
    carts ||--o{ cart_items : "holds"
    products ||--o{ cart_items : "appears in"
    categories ||--o{ products : "contains"

    users {
        serial id PK
        varchar name "100, not null"
        varchar email UK "255, not null"
        varchar password_hash "255, not null, bcrypt"
        varchar tax_id "20, not null"
        varchar home_address "300, not null"
        user_role role "enum, not null, default CUSTOMER"
        timestamp created_at "default now"
        timestamp updated_at "default now"
    }

    categories {
        serial id PK
        varchar name UK "80, not null"
        varchar slug UK "80, not null"
        text description
        category_section section "not null, migration 009"
    }

    products {
        serial id PK
        varchar name "150, not null"
        varchar model "100, not null"
        varchar serial_number UK "60, not null"
        text description "not null"
        int quantity_in_stock "not null, default 0, CHECK >= 0"
        decimal price "10.2, not null, CHECK >= 0"
        decimal cost "10.2, null = 50 percent of price"
        decimal list_price "10.2, not null, CHECK >= 0, migration 011"
        int discount_percent "not null, default 0, CHECK 0 to 99, migration 011"
        varchar warranty_status "100, not null"
        varchar distributor "150, not null"
        int image_count "not null, default 1"
        int popularity "not null, default 0"
        boolean is_active "not null, default true"
        int category_id FK "not null, indexed"
        timestamp created_at "default now"
        timestamp updated_at "default now"
    }

    carts {
        serial id PK
        int user_id FK "not null, unique, on delete cascade"
        timestamp created_at "default now"
        timestamp updated_at "default now"
    }

    cart_items {
        serial id PK
        int cart_id FK "not null, on delete cascade"
        int product_id FK "not null"
        int quantity "not null, CHECK > 0"
    }
```

How to read the lines: `||--o{` means "one to many" (one category has zero or more
products), `||--o|` means "one to zero or one" (a user has at most one cart).

## The role field (requirement 10)

`users.role` is a PostgreSQL enum type named `user_role` with exactly four values:

| Value | Who | How the account is made |
|---|---|---|
| `CUSTOMER` | People who shop | `POST /api/auth/register` (always this role) |
| `PRODUCT_MANAGER` | Products, categories, stock, deliveries, comments | Seed file only |
| `SALES_MANAGER` | Prices, discounts, invoices, revenue, refunds | Seed file only |
| `SUPPORT_AGENT` | Live chat | Seed file only |

Why an enum and not a plain text column: the database itself refuses any other value, so a
typo like `'ADMIN'` or `'customer'` can never be saved, even if the code has a bug.
Why one `role` column and not a separate roles table: every user has exactly one role, the
four roles are fixed by the course (req 10), and the role goes straight into the login token
(`{ sub: userId, role }`, handbook 7.2), so a lookup table would add a join for nothing.

Registration ignores any `role` field in the request body and the column defaults to
`CUSTOMER`, so nobody can make themselves a manager. Staff routes check the role with
`requireRole(...)`, and the role always comes from the signed token, never from the request
(req 17).

The seed creates one demo account per role (handbook 6.4): `customer@crema.com`,
`pm@crema.com`, `sales@crema.com`, `support@crema.com`, all with password `Demo1234`.

## Demo data for ratings and comments (SCRUM-115)

`npm run db:seed` also runs `backend/db/seeds/02_demo_orders_and_reviews.js`, right after the catalog seed.
A product can only be rated once it was delivered (req 5), so `customer@crema.com` gets one
DELIVERED order (ordered 10 days ago, delivered 5 days ago) with its completed delivery rows,
payment and invoice:

| Product | Review |
|---|---|
| Sage The Bambino Plus (x1) | 5 stars, APPROVED comment: shown on the product page |
| Hola Sol Turkish Coffee 250 g (x2) | 4 stars, PENDING comment: the product manager approves it |
| Bialetti Moka Express 1 Cup (x1) | no review: the customer can rate it live in the demo |

Running the seed again gives the same data, because the catalog seed empties the order and
review tables first.

## Where each requirement lives

| Requirement | Columns |
|---|---|
| 9: ID, name, model, serial number, description, quantity in stock, price, warranty status, distributor | `products.id`, `name`, `model`, `serial_number`, `description`, `quantity_in_stock`, `price`, `warranty_status`, `distributor` |
| 10: four roles | `users.role` (`user_role` enum) |
| 14: customer ID, name, tax ID, email, home address, password | `users.id`, `name`, `tax_id`, `email`, `home_address`, `password_hash` |
| 1: products in categories | `products.category_id` → `categories.id` |
| Shop menu: five sections | `categories.section` (`category_section` enum, SCRUM-154) |
| 3: stock shown, goes down on purchase | `products.quantity_in_stock` with `CHECK >= 0` |
| 7: sort by popularity | `products.popularity` (units sold) |
| 11: cost defaults to 50% of the price | `products.cost` (null means 50% of `price`) |
| 17: hashed passwords | `users.password_hash` (bcrypt, never the plain password) |

## Design choices, one line each

- **`serial` ids**: PostgreSQL numbers new rows itself (1, 2, 3 ...); the API uses these ids in URLs like `/products/5`.
- **`email` unique**: one account per email; the database stops a duplicate even if two people register at the same moment. The API turns this into 409.
- **`password_hash`, not `password`**: only the bcrypt hash is stored. The API removes this column from every user object it sends.
- **`tax_id` is `varchar`, not a number**: it is an identifier (10 or 11 digits), it is never used in maths, and a number type would drop leading zeros.
- **`categories.slug`**: a URL-friendly name (`espresso-machines`) so pages can be `/shop/espresso-machines` instead of `/shop/1`. Unique, like the name.
- **`serial_number` unique**: it is our own product code (`CRM-EM-1001`) and also the photo folder name (`/images/products/CRM-EM-1001/01.jpg`), so two products must never share it.
- **`price` and `cost` are `DECIMAL(10,2)`**: exact money with 2 decimals. A float would give rounding errors like 0.1 + 0.2 = 0.30000000000000004. `pg` returns decimals as strings, so services convert them with `Number()`.
- **`CHECK (quantity_in_stock >= 0)` and `CHECK (price >= 0)`**: the database refuses negative stock or a negative price. This is the last safety net when two people buy the last item at the same time (req 18).
- **`list_price` and `discount_percent` (SCRUM-119)**: `price` stays the price the customer pays, computed as `list_price` × (1 − `discount_percent` / 100) when the sales manager saves. So every query that reads `price` shows the discount without a change, and ending a discount brings the exact list price back.
- **`cost` can be null**: until a product manager enters a cost, profit uses 50% of the price (req 11).
- **`image_count`**: how many photos the product has (`01.jpg` to `NN.jpg`), so the product page knows how many thumbnails to show without asking the server.
- **`popularity`**: units sold; checkout adds the bought quantity. Sorting by popularity reads this one column.
- **`is_active` instead of deleting**: a removed product is hidden (`is_active = false`) but stays in the table, so old orders and invoices still point to a real product. Every list query filters `is_active = true`.
- **`categories.section` enum (SCRUM-154)**: the shop menu has five sections (`machines`, `brewers`, `grinders`, `coffee`, `accessories`) and every category shows under one. A native enum, like `user_role`, so no other value can be stored. Migration 009 fills the existing rows by slug (unknown ones go to `accessories`) and only then makes the column NOT NULL, so it also runs on a database that already has data.
- **`products.category_id` index**: the catalog filters by category on every page, so the index makes that fast.
- **`products.category_id` without cascade**: a category that still has products cannot be deleted by accident; the products would be orphaned otherwise.
- **`carts.user_id` unique**: each logged-in user has exactly one cart. Guests have no row; their cart is in the browser (`crema_guest_cart`).
- **`on delete cascade` on carts and cart items**: deleting a user deletes their cart, and deleting a cart deletes its items. A cart has no meaning without its owner.
- **`unique (cart_id, product_id)`**: a product appears once per cart; adding it again raises the quantity instead of making a second row.
- **`CHECK (quantity > 0)` on cart items**: a line with 0 items is removed, never stored.
- **`created_at` / `updated_at`**: when the row was made and last changed; useful for sorting by newest and for debugging.

## Later tables (other owners and sprints)

These come in their own migrations (handbook 6.2 and 6.3). They point back to the Sprint 1
tables, which is why migration 001 must be merged first.

```mermaid
erDiagram
    users ||--o{ orders : "places"
    orders ||--|{ order_items : "contains"
    products ||--o{ order_items : "sold as"
    order_items ||--o| deliveries : "shipped as"
    orders ||--o| payments : "paid by"
    orders ||--o| invoices : "billed by"
    users ||--o{ reviews : "writes"
    products ||--o{ reviews : "rated in"
    order_items ||--o{ reviews : "proves purchase"
    users ||--o{ chat_conversations : "chats in"
    chat_conversations ||--|{ chat_messages : "holds"
    chat_messages ||--o| chat_attachments : "carries"
```

| Migration | Owner | Tables |
|---|---|---|
| `20261105_001_init.js` | Murat (SCRUM-12) | users, categories, products, carts, cart_items |
| `20261110_002_orders.js` | Luis | orders, order_items, deliveries |
| `20261110_003_payments.js` | Ulukan | payments |
| `20261110_004_invoices.js` | Murat | invoices |
| `20261124_005_wishlist.js` | Ulukan (SCRUM-80) | wishlist_items: PK (user_id, product_id), cascade on user delete |
| `20261129_006_reviews.js` | Luis | reviews: rating 1 to 5 (`CHECK`), comment up to 1000, `comment_status` enum PENDING / APPROVED / REJECTED (null without a comment), `order_item_id` of the delivered item, unique (user_id, product_id), cascade on user delete |
| `20261208_007_chat.js` | Ulukan (SCRUM-123) | chat_conversations: `customer_id` (null for a guest), `guest_token` (SHA-256 of the guest's token, unique), `agent_id`, `chat_status` enum WAITING / ACTIVE / CLOSED, exactly one owner (`CHECK`), one open chat per customer (partial unique index); chat_messages: `sender_type` enum CUSTOMER / AGENT, `sender_id` (null for a guest), body; cascade on user and conversation delete |
| `20261210_008_refunds.js` | Luis (SCRUM-116) | refund_requests: `order_item_id` (unique: one request per item), `user_id` (cascade on user delete), quantity > 0, amount = unit price paid × quantity, `status` enum PENDING / APPROVED / REJECTED default PENDING, `decided_by` and `decided_at` (both set only once decided, `CHECK`). Number 008 because the chat migration is 007 |
| `20261218_009_category_sections.js` | Murat (SCRUM-154) | categories gets `section`: `category_section` enum machines / brewers / grinders / coffee / accessories, not null. Existing rows are filled by slug first; down drops the column and the type |
| `20261225_011_product_discounts.js` | Murat (SCRUM-119) | products gets `list_price` (filled with the price, then not null) and `discount_percent` (0 to 99, default 0); down sets every price back to the list price. Number 011 because the lowered carts migration (SCRUM-156) is 010 |
| `20261224_010_cart_lowered.js` | Luis (SCRUM-156) | cart_lowered: PK (cart_id, product_id), `from_quantity` > `to_quantity` >= 0 (`CHECK`), cascade on cart delete. Cart lines lowered because the stock went down, kept until the customer loads the cart. Not a column on cart_items, because a line lowered to 0 is removed |
| `20261231_012_chat_attachments.js` | Ulukan (SCRUM-169) | chat_attachments: `message_id` (unique: one file per message, cascade on message delete), `file_name`, `mime_type` (found from the content), `size_bytes`, `storage_path` (random name in `uploads/chat`). The files are on the disk, not in the database |
| Sprint 3 to 5 | set at sprint planning | reviews, wishlist_items, notifications, refund_requests, chat tables |

Never edit a migration that is already on `develop`; add a new one instead (handbook 1.1).

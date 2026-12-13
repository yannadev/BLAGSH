# BLAGSH — Complete System Flow, Permissions & Architecture

This document defines the complete functionality, role permissions (**Guest**, **Customer**, **Admin**), database rules, page flows, and backend API contract for the **BLAGSH** muffin bakery web application.

---

## 1. Project Structure

```text
chesca/
├── schema.sql                # SQLite database schema (5 tables, indexes, triggers)
├── complete_flow.md          # Complete system flow & rules (this document)
├── login.html                # Unified Sign-In page (routes customer vs admin by role)
├── signup.html               # Customer registration (with optional checkout auto-fill)
├── admin/
│   ├── dashboard.html        # Admin KPIs, multi-item order table, status updates & detail drawer
│   ├── add_products.html     # Add, edit, delete muffins & toggle daily availability
│   └── manage_customer.html  # Admin CRUD for customer accounts & saved checkout details
├── client/
│   ├── home.html             # Brand editorial showcase + moving reviews marquee
│   ├── products.html         # Full menu, search/sort, multi-muffin bag, review composer & marquee
│   ├── about.html            # BLAGSH story & the 6 co-founders (B-L-A-G-S-H)
│   ├── checkout.html         # Multi-muffin bag, delivery/pickup, COD & Online InstaPay QR flow
│   └── orders.html           # Customer order history, 3-step tracker, cancel & reorder
└── assets/
    ├── muffiness-logo.png    # Brand emblem
    ├── muffiness-hero.jpg    # Classic Moringa & Mung Bean Muffin
    ├── muffiness-oat.jpg     # Honey Oat Moringa Muffin
    ├── muffiness-cacao.jpg   # Dark Cacao Mung Bean Muffin
    ├── muffiness-crumb.jpg   # Toasted Coconut Moringa Muffin / warm crumb shot
    ├── muffiness-box.jpg     # BLAGSH Morning Box of 4
    └── instapay-qr.jpg       # Online payment InstaPay QR code
```

---

## 2. Database Entity Overview (`schema.sql`)

```mermaid
erDiagram
    ACCOUNTS ||--o{ TRANSACTIONS : places
    ACCOUNTS ||--o{ REVIEWS : writes
    PRODUCTS ||--o{ REVIEWS : receives
    TRANSACTIONS ||--|{ TRANSACTION_ITEMS : contains
    PRODUCTS ||--o{ TRANSACTION_ITEMS : ordered_in

    ACCOUNTS {
        int account_id PK
        text name
        text email UK
        text password
        text role "customer | admin"
        text phone "nullable"
        text address "nullable"
        datetime created_at
        datetime updated_at
    }

    PRODUCTS {
        int product_id PK
        text name
        text description
        real price ">= 0"
        text image_url
        int is_available "0 | 1"
        datetime created_at
        datetime updated_at
    }

    REVIEWS {
        int review_id PK
        int account_id FK "NOT NULL"
        int product_id FK "NULL = shop review"
        int ratings "1..5"
        text feedback
        datetime created_at
        datetime updated_at
    }

    TRANSACTIONS {
        int transaction_id PK
        int account_id FK "NOT NULL"
        real total ">= 0"
        text fulfillment_type "delivery | pickup"
        text delivery_address "required if delivery"
        text contact_phone "NOT NULL"
        text payment_method "cod | online"
        text payment_status "unpaid | paid"
        text status "pending | confirmed | completed | cancelled"
        datetime created_at
    }

    TRANSACTION_ITEMS {
        int item_id PK
        int transaction_id FK "ON DELETE CASCADE"
        int product_id FK
        int quantity "> 0"
        real unit_price "price snapshot"
        real subtotal
    }
```

### Key Database Constraints
- **Orders require an account**: `transactions.account_id` is `NOT NULL` (`FOREIGN KEY → accounts`). Guests cannot submit an order until they sign in or register.
- **Reviews require an account**: `reviews.account_id` is `NOT NULL`. `product_id` may be `NULL` (general BLAGSH shop review) or a valid `products.product_id` (specific muffin review).
- **Multiple flavors per order**: One `transactions` row (order header) links to 1 or more `transaction_items` rows, each capturing a `unit_price` snapshot so later menu price edits never alter past receipts.
- **Payment tracking**: Every order records `payment_method` (`cod` or `online`) and `payment_status` (`unpaid` or `paid`).
- **Timestamps**: `updated_at` auto-updates via SQLite triggers on `accounts`, `products`, and `reviews`.

---

## 3. Roles & Permissions Matrix (Can vs. Cannot)

### A. Guest (Not Signed In)
| Action | Allowed? | System Behavior |
|---|---|---|
| View `client/home.html`, `client/products.html`, `client/about.html` | **Yes** | Public browsing of brand story, full menu, prices, availability, and moving customer reviews. |
| Add/remove muffins in the Bag (`localStorage`) | **Yes** | Bag persists locally so guests don't lose selections before signing in. |
| Register (`signup.html`) or Sign in (`login.html`) | **Yes** | Top-right navbar button shows **`Sign in`** (never `Sign out`). |
| Place an order (`client/checkout.html`) | **No** | Redirects to `login.html?next=client/checkout.html`; returns to checkout with bag intact after login. |
| View order history (`client/orders.html`) | **No** | Redirects to `login.html?next=client/orders.html`. |
| Post a review on `client/products.html` | **No** | Prompts guest to sign in before posting (`reviews.account_id` is required). |
| Access `admin/*` pages or admin APIs | **No** | Blocked (`401 Unauthorized` → redirects to `login.html`). |

### B. Customer (`accounts.role = 'customer'`)
| Action | Allowed? | System Behavior |
|---|---|---|
| Browse `home.html`, `products.html`, `about.html` | **Yes** | Top-right navbar displays **`Sign out`** (and optionally customer name). |
| Build a multi-muffin bag & place orders (`checkout.html`) | **Yes** | Can order multiple flavors & quantities (`quantity > 0`) of any muffin where `is_available = 1`. |
| Choose Delivery or Pickup | **Yes** | `delivery` requires `delivery_address`; `pickup` stores `delivery_address = NULL`. Auto-fills from saved `accounts.phone` & `accounts.address` and can update saved defaults. |
| Choose Cash on Delivery/Pickup or Online Payment | **Yes** | `cod` → `payment_status = 'unpaid'`; `online` (InstaPay QR) → 5s verification → `payment_status = 'paid'`. |
| View own order history (`client/orders.html`) | **Yes** | Strictly scoped to `WHERE transactions.account_id = session.account_id`. |
| Cancel own order | **Conditional** | **Only while `status = 'pending'`**. Cannot cancel once `confirmed`, `completed`, or already `cancelled`. |
| Reorder past orders (`Order again`) | **Yes** | Reloads all `transaction_items` from that order back into the bag and opens `checkout.html`. |
| Post shop or muffin reviews (`products.html`) | **Yes** | Inserts into `reviews` with `ratings` (1–5) and `feedback`, immediately refreshing the moving marquee. |
| View other customers' orders or edit order statuses | **No** | Rejected (`403 Forbidden`). |
| Access `admin/dashboard.html` or `admin/add_products.html` | **No** | Rejected (`403 Forbidden` → redirects to `client/home.html`). |
| Order sold-out muffins (`is_available = 0`) | **No** | Disabled on menu (`Sold out today`) and rejected server-side at checkout (`400 Bad Request`). |

### C. Admin (`accounts.role = 'admin'`)
| Action | Allowed? | System Behavior |
|---|---|---|
| Sign in via `login.html` | **Yes** | Automatically routed to `admin/dashboard.html` based on `accounts.role === 'admin'`. |
| View live KPIs (`admin/dashboard.html`) | **Yes** | Revenue (non-cancelled orders), pending count, confirmed & completed breakdown, total muffins ordered across `transaction_items`. |
| View all customer orders & itemized details | **Yes** | Filter by status (`all`, `pending`, `confirmed`, `completed`, `cancelled`), fulfillment (`delivery`, `pickup`), or search; inspect full itemized breakdown, address, phone, and payment status in the detail drawer. |
| Update any order status | **Yes** | Inline 1-click transition between `pending`, `confirmed`, `completed`, `cancelled`. When a `cod` order is marked `completed`, backend can also mark `payment_status = 'paid'`. |
| Add new muffins (`admin/add_products.html`) | **Yes** | Inserts into `products` (`name`, `price >= 0`, `description`, `image_url`, `is_available`). |
| Edit muffin details & pricing | **Yes** | Updates `products` (auto-updating `updated_at`); past `transaction_items.unit_price` snapshots remain untouched. |
| Toggle muffin availability (`is_available`) | **Yes** | 1-click switch (`1` ↔ `0`) immediately updates storefront visibility (`Available` vs `Sold out`). |
| Delete a muffin | **Conditional** | Allowed if never ordered. If referenced by existing `transaction_items`, foreign key protects order history — admin should toggle **`Unavailable`** (`is_available = 0`) instead of hard deleting. |
| Manage customer accounts (`admin/manage_customer.html`) | **Yes** | Create, view, search, edit (name, email, phone, address, optional password reset), and delete customer accounts (`role = 'customer'`). Accounts with past orders are protected from deletion (`409 Conflict`) to preserve order history. |
| Self-register as admin via `signup.html` | **No** | `signup.html` **always** creates `role = 'customer'`. Admin accounts are seeded or promoted directly in the database. |

---

## 4. End-to-End Flows

### Flow 1 — Authentication & Session Routing
```mermaid
flowchart TD
    A[Visitor opens BLAGSH] --> B{Signed in?}
    B -- No --> C["Navbar shows 'Sign in'"]
    C --> D[Browses home / menu / about & adds muffins to bag]
    D --> E{Clicks Checkout, My Orders, or Review?}
    E -- Yes --> F[Redirect to login.html?next=...]
    F --> G{Has account?}
    G -- No --> H[signup.html -> creates role='customer' + starts session]
    G -- Yes --> I[login.html -> verifies hashed password]
    H --> J[Redirect to saved ?next page or client/home.html]
    I --> K{accounts.role}
    K -- customer --> J
    K -- admin --> L[Redirect to admin/dashboard.html]
    B -- Yes --> M["Navbar shows 'Sign out'"]
    M --> N[Clicks Sign out -> POST /api/auth/logout -> destroys session]
```

### Flow 2 — Customer Multi-Muffin Ordering & Payment
```mermaid
flowchart LR
    A[client/products.html] -->|Add 1 or more flavors| B[Floating Bag Bar]
    B -->|Proceed to checkout| C[client/checkout.html]
    C -->|Auto-fills phone & address| D{Fulfillment}
    D -- Delivery --> E[Requires delivery_address]
    D -- Pickup --> F[Hides address, delivery_address = NULL]
    E --> G{Payment Method}
    F --> G
    G -- Cash on Delivery/Pickup --> H["POST /api/transactions (payment_method='cod', payment_status='unpaid')"]
    H --> I["Modal: 'Order placed!' + Receipt"]
    G -- Online Payment --> J["Modal: InstaPay QR + 5s countdown"]
    J -->|Cancel| C
    J -->|5s complete| K["POST /api/transactions (payment_method='online', payment_status='paid')"]
    K --> L["Modal: 'Payment successful!' (1.6s)"]
    L --> I
    I -->|Clears bag & View my orders| M[client/orders.html?placed=ID]
```

### Flow 3 — Order Lifecycle (Customer & Admin)
```mermaid
stateDiagram-v2
    [*] --> pending : Customer places order
    pending --> confirmed : Admin confirms batch
    pending --> cancelled : Customer or Admin cancels
    confirmed --> completed : Delivered or picked up
    confirmed --> cancelled : Admin cancels if needed
    completed --> [*]
    cancelled --> [*]
```
- **Pending**: Customer can still cancel (`client/orders.html`); admin sees amber indicator dot on `Pending orders` KPI (`admin/dashboard.html`).
- **Confirmed**: Muffins are being baked / prepared; customer can no longer self-cancel.
- **Completed**: Order fulfilled; `Leave a review` shortcut unlocks on the customer's order card (`client/orders.html` → `products.html#reviews`).
- **Cancelled**: Excluded from revenue and total muffins ordered KPIs on `admin/dashboard.html`.

### Flow 4 — Reviews & Moving Marquee
1. Both `client/home.html` and `client/products.html` display customer reviews in a continuous **right-to-left moving marquee** (pauses on hover/focus).
2. Adding reviews lives exclusively in **Menu (`client/products.html#reviews`)**:
   - Customer picks `1–5` stars, selects either **`General shop review`** (`product_id = NULL`) or a specific muffin (`product_id = <id>`), and writes feedback.
   - `POST /api/reviews` stores the row in `reviews` and immediately prepends the new card to the moving marquee and updates the average rating.

---

## 5. Backend API Contract

Every frontend HTML file is already wired to these endpoints:

### Auth & Account
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/signup` | Public | Creates `accounts` row (`role = 'customer'`, hashed password, optional `phone`/`address`), starts session cookie. |
| `POST` | `/api/auth/login` | Public | Verifies `email` + hashed `password`, starts session cookie, returns `{ account: { account_id, name, email, role } }`. |
| `POST` | `/api/auth/logout` | Signed-in | Clears session cookie. |
| `POST` | `/api/auth/forgot-password` | Public | Triggers password reset flow for registered email. |
| `GET` | `/api/account/me` | Signed-in | Returns current signed-in account (`account_id`, `name`, `email`, `role`, `phone`, `address`) for navbar state & checkout auto-fill. |

### Customer Storefront & Orders
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/products` | Public | Lists all `products` joined with average rating & review count from `reviews`. |
| `GET` | `/api/reviews` | Public | Lists recent `reviews` joined with customer `name` and optional muffin `name`. |
| `POST` | `/api/reviews` | Customer / Admin | Inserts a new review (`product_id` nullable, `ratings` 1–5, `feedback`). |
| `POST` | `/api/transactions` | Customer | Validates all `items` exist and have `is_available = 1`, recalculates `unit_price`, `subtotal`, and `total` server-side inside a SQLite transaction, inserts into `transactions` + `transaction_items`, and optionally updates `accounts.phone`/`address` when `save_defaults = true`. |
| `GET` | `/api/orders/me` | Customer | Returns the signed-in customer's `transactions` with nested `items` array. |
| `PATCH` | `/api/transactions/:id/cancel` | Customer (owner) | Cancels order **only if** `account_id` matches session and `status = 'pending'`. |

### Admin Operations
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/admin/transactions` | Admin only | Returns all `transactions` with customer info (`name`, `email`) and nested `items` array. |
| `PATCH` | `/api/admin/transactions/:id/status` | Admin only | Updates `status` (`pending`, `confirmed`, `completed`, `cancelled`). |
| `GET` | `/api/admin/products` | Admin only | Lists all `products` for catalog management. |
| `POST` | `/api/admin/products` | Admin only | Creates a new muffin in `products`. |
| `PUT` | `/api/admin/products/:id` | Admin only | Updates muffin `name`, `price`, `description`, `image_url`, `is_available`. |
| `PATCH` | `/api/admin/products/:id/availability` | Admin only | Toggles `is_available` (`0` or `1`). |
| `DELETE` | `/api/admin/products/:id` | Admin only | Deletes muffin if unreferenced by `transaction_items`; otherwise returns `409 Conflict` advising admin to toggle unavailable instead. |
| `GET` | `/api/admin/customers` | Admin only | Lists all `customer` accounts with order counts, total spent, and review counts (never returns password hashes). |
| `POST` | `/api/admin/customers` | Admin only | Creates a new `customer` account (`name`, `email`, hashed `password`, optional `phone`/`address`). |
| `PUT` | `/api/admin/customers/:id` | Admin only | Updates customer `name`, `email`, `phone`, `address`, and optionally resets `password`. |
| `DELETE` | `/api/admin/customers/:id` | Admin only | Deletes a `customer` account if they have 0 orders; returns `409 Conflict` if past orders exist. |

---

## 6. Security & Integrity Rules (Must Enforce on Backend)

1. **Never trust client-sent totals**: On `POST /api/transactions`, look up each `product_id`'s current `price` and `is_available` directly from SQLite, compute `subtotal = price * quantity` and `total = SUM(subtotal)` on the server, and reject unavailable products.
2. **Hash all passwords**: Store `accounts.password` using `bcrypt` or `argon2` — never plaintext.
3. **Use HTTP-only session cookies**: Keep authentication in signed/HTTP-only cookies (`SameSite=Lax`) so JavaScript cannot tamper with `role` or `account_id`.
4. **Enforce role guards on every route**: Check `session.role === 'admin'` on all `/api/admin/*` endpoints and verify `order.account_id === session.account_id` on customer order cancellation.
5. **Atomic multi-item inserts**: Wrap `INSERT INTO transactions` + all `INSERT INTO transaction_items` inside a single SQLite `BEGIN ... COMMIT` transaction so partial orders can never exist.

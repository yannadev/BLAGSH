# BLAGSH — Project File Structure

Complete folder and file layout for the **BLAGSH** web application (Pure Vanilla HTML/CSS/JS frontend + Pure Vanilla Node.js 24 backend + SQLite + Docker for Railway deployment).

## Full Directory Tree

```text
blagsh/
├── .env                        # Local environment variables (loaded natively by server.mjs; never commit secrets)
├── .env.example                # Safe template showing required variables for Railway
├── Dockerfile                  # Node 24 Alpine container for Railway (mounts /data persistent volume)
├── package.json                # Node >=22.5 metadata & "start": "node server.mjs" (zero dependencies)
├── server.mjs                  # Pure vanilla Node.js HTTP server, SQLite API, sessions & static hosting
├── schema.sql                  # SQLite schema (accounts, products, reviews, transactions, transaction_items)
├── complete_flow.md            # Full system flow, role permissions matrix & REST API reference
├── file_structure.md           # Project directory tree & file guide (this file)
├── index.html                  # Root entry redirect -> client/home.html
├── login.html                  # Unified Sign-In page (routes customer vs admin by accounts.role)
├── signup.html                 # Customer registration (with optional saved phone & address auto-fill)
├── admin/
│   ├── dashboard.html          # Admin KPIs, multi-item orders table, status updates & detail drawer
│   ├── add_products.html       # Add, edit, delete muffins, photo dropzone upload & availability toggle
│   └── manage_customer.html    # Admin CRUD for customer accounts, saved defaults & order metrics
├── client/
│   ├── home.html               # BLAGSH editorial showcase + moving right-to-left reviews marquee
│   ├── products.html           # Full muffin menu, search/sort, multi-muffin bag, review composer & marquee
│   ├── about.html              # BLAGSH brand story & the 6 co-founders (B-L-A-G-S-H)
│   ├── checkout.html           # Multi-muffin bag, Delivery/Pickup, COD & Online InstaPay QR (5s) flow
│   └── orders.html             # Customer order history, 3-step tracker, cancel & reorder
└── assets/
    ├── auth.js                 # Shared live Sign in / Sign out navbar state & guest/admin route guards
    ├── modal.js                # Shared accessible semantic confirmation modals (danger / warning / brand)
    ├── muffiness-logo.png      # Brand emblem
    ├── muffiness-hero.jpg      # Classic Moringa & Mung Bean Muffin
    ├── muffiness-oat.jpg       # Honey Oat Moringa Muffin
    ├── muffiness-cacao.jpg     # Dark Cacao Mung Bean Muffin
    ├── muffiness-crumb.jpg     # Toasted Coconut Moringa Muffin / warm split crumb
    ├── muffiness-box.jpg       # BLAGSH Morning Box of 4
    └── instapay-qr.jpg         # Online payment InstaPay QR code
```

## Runtime Data (Generated Automatically — Not Committed to Git)

```text
# Local development (next to server.mjs)
blagsh.db                       # SQLite database initialized automatically from schema.sql
uploads/                        # Admin-uploaded muffin photos served at /uploads/<filename>

# Production on Railway (Persistent Volume mounted at /data)
/data/blagsh.db                 # Persistent SQLite database (DB_PATH=/data/blagsh.db)
/data/uploads/                  # Persistent uploaded photos (UPLOADS_DIR=/data/uploads)
```

## File Responsibilities Summary

| Path | Role |
|---|---|
| `Dockerfile` | Builds a lightweight `node:24-alpine` container for Railway with `/data` volume paths pre-configured. |
| `package.json` | Declares ES module mode (`"type": "module"`), Node 22.5+/24 engine, and `npm start` with zero npm dependencies. |
| `server.mjs` | Single-file vanilla Node.js backend using `node:http`, `node:sqlite`, and `node:crypto` (`scrypt` + signed `HttpOnly` cookies). |
| `schema.sql` | Creates the 5 SQLite tables (`accounts`, `products`, `reviews`, `transactions`, `transaction_items`), indexes, and `updated_at` triggers. |
| `login.html` / `signup.html` | Public authentication pages handling customer registration and role-based sign-in routing. |
| `client/*` | Customer-facing storefront (`home`, `products` full menu, `about` team, multi-item `checkout`, and `orders` tracker). |
| `admin/*` | Protected admin portal for managing orders (`dashboard.html`), the muffin catalog (`add_products.html`), and customer accounts (`manage_customer.html`). |
| `assets/*` | Brand logo, muffin catalog photography, InstaPay QR image, shared `auth.js` session helper, and `modal.js` semantic confirmations. |

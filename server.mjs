import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================
// Native .env Loader (Zero Dependencies)
// =========================================
function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}
loadDotEnv();

// =========================================
// Configuration (Local & Railway ready)
// =========================================
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const DB_PATH = path.resolve(__dirname, process.env.DB_PATH || 'blagsh.db');
const UPLOADS_DIR = path.resolve(__dirname, process.env.UPLOADS_DIR || path.join(path.dirname(DB_PATH), 'uploads'));
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  (process.env.NODE_ENV === 'production'
    ? crypto.randomBytes(32).toString('hex')
    : 'blagsh-local-dev-secret-change-in-production');
const SESSION_COOKIE = 'blagsh_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7 days

if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  console.warn('[BLAGSH] Warning: SESSION_SECRET is not set. Set SESSION_SECRET in Railway Variables so sessions persist across restarts.');
}

function getConfiguredAdmins() {
  const suffixes = ['', '2', '3', '4', '5'];
  const list = [];
  for (const s of suffixes) {
    const email = (process.env[`ADMIN${s}_EMAIL`] || '').trim().toLowerCase();
    const password = process.env[`ADMIN${s}_PASSWORD`] || '';
    if (!email || !password) continue;
    const name = (process.env[`ADMIN${s}_NAME`] || 'BLAGSH Admin').trim();
    const phone = (process.env[`ADMIN${s}_PHONE`] || '').trim() || null;
    list.push({ name, email, phone, password });
  }
  return list;
}

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// =========================================
// Database Initialization & Seeding
// =========================================
const db = new DatabaseSync(DB_PATH);
const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schemaSql);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function seedInitialData() {
  // 1. Ensure all configured admin accounts exist (never overwrites existing accounts)
  const configuredAdmins = getConfiguredAdmins();
  const findByEmail = db.prepare('SELECT account_id FROM accounts WHERE email = ? LIMIT 1');
  const insertAdmin = db.prepare(
    `INSERT INTO accounts (name, email, password, role, phone)
     VALUES (?, ?, ?, 'admin', ?)`
  );

  for (const adm of configuredAdmins) {
    if (!findByEmail.get(adm.email)) {
      insertAdmin.run(adm.name, adm.email, hashPassword(adm.password), adm.phone);
      console.log(`[BLAGSH] Seeded admin account: ${adm.name}`);
    }
  }

  const anyAdmin = db.prepare('SELECT account_id FROM accounts WHERE role = ? LIMIT 1').get('admin');
  if (!anyAdmin) {
    console.warn('[BLAGSH] No admin account exists yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in environment variables to create one.');
  }

  // 2. Seed initial muffin catalog if empty
  const prodCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (prodCount === 0) {
    const insertProduct = db.prepare(
      `INSERT INTO products (name, description, price, image_url, is_available)
       VALUES (?, ?, ?, ?, ?)`
    );
    const starterProducts = [
      [
        'Classic Moringa & Mung Bean Muffin',
        'Tender golden crumb folded with fresh malunggay leaves and lightly sweetened roasted mung beans.',
        85.0,
        '../assets/muffiness-hero.jpg',
        1
      ],
      [
        'Honey Oat Moringa Muffin',
        'Wildflower honey glazed dome topped with toasted rolled oats and fresh moringa flecks.',
        95.0,
        '../assets/muffiness-oat.jpg',
        1
      ],
      [
        'Dark Cacao Mung Bean Muffin',
        'Rich single-origin cacao batter blended with creamy mung bean puree and dark chocolate chunks.',
        95.0,
        '../assets/muffiness-cacao.jpg',
        1
      ],
      [
        'Toasted Coconut Moringa Muffin',
        'Moist moringa crumb finished with fragrant toasted coconut flakes and subtle vanilla.',
        95.0,
        '../assets/muffiness-crumb.jpg',
        1
      ],
      [
        'BLAGSH Morning Box of 4',
        'Four freshly baked golden moringa muffins packed warm in our unbleached kraft bakery box.',
        340.0,
        '../assets/muffiness-box.jpg',
        1
      ]
    ];
    for (const row of starterProducts) {
      insertProduct.run(...row);
    }
    console.log('[BLAGSH] Seeded 5 starter muffin products.');
  }
}

seedInitialData();

// =========================================
// Session Cookie Helpers (Signed HMAC-SHA256)
// =========================================
function signSession(payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.account_id || (parsed.exp && Date.now() > parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = decodeURIComponent(part.slice(eq + 1).trim());
    out[key] = val;
  }
  return out;
}

function isSecureRequest(req) {
  return (
    process.env.NODE_ENV === 'production' ||
    req.headers['x-forwarded-proto'] === 'https'
  );
}

function buildSessionCookie(req, account, remember) {
  const maxAge = remember ? SESSION_MAX_AGE_SEC : 60 * 60 * 24;
  const token = signSession({
    account_id: account.account_id,
    role: account.role,
    exp: Date.now() + maxAge * 1000
  });
  const flags = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`
  ];
  if (isSecureRequest(req)) flags.push('Secure');
  return flags.join('; ');
}

function buildClearCookie(req) {
  const flags = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isSecureRequest(req)) flags.push('Secure');
  return flags.join('; ');
}

function getCurrentAccount(req) {
  const cookies = parseCookies(req);
  const session = verifySession(cookies[SESSION_COOKIE]);
  if (!session) return null;
  const account = db
    .prepare(
      `SELECT account_id, name, email, role, phone, address, created_at
       FROM accounts WHERE account_id = ?`
    )
    .get(session.account_id);
  return account || null;
}

// =========================================
// HTTP Utilities
// =========================================
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function attachTransactionItems(txRows) {
  if (txRows.length === 0) return [];
  const itemStmt = db.prepare(
    `SELECT ti.item_id, ti.transaction_id, ti.product_id, ti.quantity,
            ti.unit_price, ti.subtotal,
            p.name AS product_name, p.image_url AS product_image
     FROM transaction_items ti
     LEFT JOIN products p ON p.product_id = ti.product_id
     WHERE ti.transaction_id = ?
     ORDER BY ti.item_id ASC`
  );
  return txRows.map((tx) => ({
    ...tx,
    items: itemStmt.all(tx.transaction_id)
  }));
}

function serveStaticFile(req, res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isCodeAsset = ext === '.html' || ext === '.js' || ext === '.css';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': isCodeAsset ? 'no-cache' : 'public, max-age=3600'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

// =========================================
// API Route Handler
// =========================================
async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method.toUpperCase();

  // Health check for Railway
  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'blagsh' });
  }

  // ---------- AUTH ----------
  if (method === 'POST' && pathname === '/api/auth/signup') {
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const phone = body.phone ? String(body.phone).trim() : null;
    const address = body.address ? String(body.address).trim() : null;

    if (name.length < 2) {
      return sendJson(res, 400, { error: 'Enter your full name.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return sendJson(res, 400, { error: 'Enter a valid email address.' });
    }
    if (password.length < 8) {
      return sendJson(res, 400, { error: 'Password must be at least 8 characters long.' });
    }

    const exists = db.prepare('SELECT account_id FROM accounts WHERE email = ?').get(email);
    if (exists) {
      return sendJson(res, 409, { error: 'An account with this email already exists.' });
    }

    const resInsert = db
      .prepare(
        `INSERT INTO accounts (name, email, password, role, phone, address)
         VALUES (?, ?, ?, 'customer', ?, ?)`
      )
      .run(name, email, hashPassword(password), phone, address);

    const account = {
      account_id: Number(resInsert.lastInsertRowid),
      name,
      email,
      role: 'customer',
      phone,
      address
    };

    return sendJson(
      res,
      201,
      { account },
      { 'Set-Cookie': buildSessionCookie(req, account, true) }
    );
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const remember = Boolean(body.remember);

    if (!email || !password) {
      return sendJson(res, 400, { error: 'Enter your email and password.' });
    }

    const row = db
      .prepare('SELECT account_id, name, email, password, role, phone, address FROM accounts WHERE email = ?')
      .get(email);

    if (!row || !verifyPassword(password, row.password)) {
      return sendJson(res, 401, {
        error: 'We could not match that email and password. Check your details and try again.'
      });
    }

    const account = {
      account_id: row.account_id,
      name: row.name,
      email: row.email,
      role: row.role,
      phone: row.phone,
      address: row.address
    };

    return sendJson(
      res,
      200,
      { account, role: account.role },
      { 'Set-Cookie': buildSessionCookie(req, account, remember) }
    );
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildClearCookie(req) });
  }

  if (method === 'POST' && pathname === '/api/auth/forgot-password') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return sendJson(res, 400, { error: 'Enter a valid email address.' });
    }
    return sendJson(res, 200, {
      ok: true,
      message: 'If an account matches that email, reset instructions have been sent.'
    });
  }

  if (method === 'GET' && pathname === '/api/account/me') {
    const account = getCurrentAccount(req);
    if (!account) return sendJson(res, 401, { error: 'Not signed in.' });
    return sendJson(res, 200, account);
  }

  // ---------- PUBLIC STOREFRONT (PRODUCTS & REVIEWS) ----------
  if (method === 'GET' && pathname === '/api/products') {
    const rows = db
      .prepare(
        `SELECT p.product_id, p.name, p.description, p.price, p.image_url, p.is_available,
                p.created_at, p.updated_at,
                COALESCE(ROUND(AVG(r.ratings), 1), 0) AS avg_rating,
                COUNT(r.review_id) AS review_count
         FROM products p
         LEFT JOIN reviews r ON r.product_id = p.product_id
         GROUP BY p.product_id
         ORDER BY p.is_available DESC, p.product_id ASC`
      )
      .all();
    return sendJson(res, 200, rows);
  }

  if (method === 'GET' && pathname === '/api/reviews') {
    const rows = db
      .prepare(
        `SELECT r.review_id, r.account_id, r.product_id, r.ratings, r.feedback, r.created_at,
                a.name AS customer_name,
                p.name AS product_name
         FROM reviews r
         JOIN accounts a ON a.account_id = r.account_id
         LEFT JOIN products p ON p.product_id = r.product_id
         ORDER BY r.created_at DESC, r.review_id DESC
         LIMIT 30`
      )
      .all();
    return sendJson(res, 200, rows);
  }

  if (method === 'POST' && pathname === '/api/reviews') {
    const account = getCurrentAccount(req);
    if (!account) {
      return sendJson(res, 401, { error: 'Please sign in to post a review.' });
    }
    const body = await readJsonBody(req);
    const ratings = Number(body.ratings);
    const feedback = String(body.feedback || '').trim();
    const productId = body.product_id ? Number(body.product_id) : null;

    if (!Number.isInteger(ratings) || ratings < 1 || ratings > 5) {
      return sendJson(res, 400, { error: 'Rating must be between 1 and 5.' });
    }
    if (!feedback) {
      return sendJson(res, 400, { error: 'Please write your review feedback.' });
    }
    if (productId !== null) {
      const prod = db.prepare('SELECT product_id FROM products WHERE product_id = ?').get(productId);
      if (!prod) return sendJson(res, 400, { error: 'Selected muffin was not found.' });
    }

    const resInsert = db
      .prepare('INSERT INTO reviews (account_id, product_id, ratings, feedback) VALUES (?, ?, ?, ?)')
      .run(account.account_id, productId, ratings, feedback);

    return sendJson(res, 201, {
      review_id: Number(resInsert.lastInsertRowid),
      customer_name: account.name,
      product_id: productId,
      ratings,
      feedback
    });
  }

  // ---------- CUSTOMER ORDERS ----------
  if (method === 'POST' && pathname === '/api/transactions') {
    const account = getCurrentAccount(req);
    if (!account) {
      return sendJson(res, 401, { error: 'Please sign in to place an order.' });
    }

    const body = await readJsonBody(req);
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const fulfillmentType = body.fulfillment_type === 'pickup' ? 'pickup' : 'delivery';
    const deliveryAddress =
      fulfillmentType === 'delivery' ? String(body.delivery_address || '').trim() : null;
    const contactPhone = String(body.contact_phone || '').trim();
    const paymentMethod = body.payment_method === 'online' ? 'online' : 'cod';
    const paymentStatus = paymentMethod === 'online' ? 'paid' : 'unpaid';
    const saveDefaults = Boolean(body.save_defaults);

    if (rawItems.length === 0) {
      return sendJson(res, 400, { error: 'Add at least one muffin to your order.' });
    }
    if (!contactPhone) {
      return sendJson(res, 400, { error: 'Contact phone is required.' });
    }
    if (fulfillmentType === 'delivery' && (!deliveryAddress || deliveryAddress.length < 5)) {
      return sendJson(res, 400, { error: 'Delivery address is required for delivery orders.' });
    }

    // Validate products & recalculate totals strictly server-side
    const prodStmt = db.prepare(
      'SELECT product_id, name, price, is_available FROM products WHERE product_id = ?'
    );
    const verifiedItems = [];
    let computedTotal = 0;

    for (const entry of rawItems) {
      const pid = Number(entry.product_id);
      const qty = Number(entry.quantity);
      if (!Number.isInteger(pid) || !Number.isInteger(qty) || qty < 1 || qty > 50) {
        return sendJson(res, 400, { error: 'Invalid product or quantity in your bag.' });
      }
      const product = prodStmt.get(pid);
      if (!product) {
        return sendJson(res, 400, { error: 'One of the selected muffins no longer exists.' });
      }
      if (Number(product.is_available) !== 1) {
        return sendJson(res, 400, { error: `${product.name} is currently sold out.` });
      }
      const unitPrice = Number(product.price);
      const subtotal = Number((unitPrice * qty).toFixed(2));
      computedTotal = Number((computedTotal + subtotal).toFixed(2));
      verifiedItems.push({ product_id: pid, quantity: qty, unit_price: unitPrice, subtotal });
    }

    db.exec('BEGIN');
    try {
      const txRes = db
        .prepare(
          `INSERT INTO transactions
             (account_id, total, fulfillment_type, delivery_address, contact_phone, payment_method, payment_status, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
        .run(
          account.account_id,
          computedTotal,
          fulfillmentType,
          deliveryAddress,
          contactPhone,
          paymentMethod,
          paymentStatus
        );

      const transactionId = Number(txRes.lastInsertRowid);
      const itemInsert = db.prepare(
        `INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price, subtotal)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const item of verifiedItems) {
        itemInsert.run(
          transactionId,
          item.product_id,
          item.quantity,
          item.unit_price,
          item.subtotal
        );
      }

      if (saveDefaults) {
        db.prepare(
          `UPDATE accounts
           SET phone = ?, address = COALESCE(?, address)
           WHERE account_id = ?`
        ).run(contactPhone, deliveryAddress, account.account_id);
      }

      db.exec('COMMIT');

      return sendJson(res, 201, {
        transaction_id: transactionId,
        total: computedTotal,
        fulfillment_type: fulfillmentType,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        status: 'pending'
      });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  if (method === 'GET' && pathname === '/api/orders/me') {
    const account = getCurrentAccount(req);
    if (!account) return sendJson(res, 401, { error: 'Sign in to view your orders.' });

    const txRows = db
      .prepare(
        `SELECT transaction_id, account_id, total, fulfillment_type, delivery_address,
                contact_phone, payment_method, payment_status, status, created_at
         FROM transactions
         WHERE account_id = ?
         ORDER BY created_at DESC, transaction_id DESC`
      )
      .all(account.account_id);

    return sendJson(res, 200, attachTransactionItems(txRows));
  }

  const cancelMatch = pathname.match(/^\/api\/transactions\/(\d+)\/cancel$/);
  if (method === 'PATCH' && cancelMatch) {
    const account = getCurrentAccount(req);
    if (!account) return sendJson(res, 401, { error: 'Sign in required.' });

    const txId = Number(cancelMatch[1]);
    const tx = db
      .prepare('SELECT transaction_id, account_id, status FROM transactions WHERE transaction_id = ?')
      .get(txId);

    if (!tx || tx.account_id !== account.account_id) {
      return sendJson(res, 404, { error: 'Order not found.' });
    }
    if (tx.status !== 'pending') {
      return sendJson(res, 400, { error: 'Only pending orders can be cancelled.' });
    }

    db.prepare("UPDATE transactions SET status = 'cancelled' WHERE transaction_id = ?").run(txId);
    return sendJson(res, 200, { transaction_id: txId, status: 'cancelled' });
  }

  // ---------- ADMIN ROUTES (role = 'admin' required) ----------
  if (pathname.startsWith('/api/admin/')) {
    const account = getCurrentAccount(req);
    if (!account) return sendJson(res, 401, { error: 'Admin sign-in required.' });
    if (account.role !== 'admin') return sendJson(res, 403, { error: 'Admin access only.' });

    // List all transactions
    if (method === 'GET' && pathname === '/api/admin/transactions') {
      const txRows = db
        .prepare(
          `SELECT t.transaction_id, t.account_id, t.total, t.fulfillment_type,
                  t.delivery_address, t.contact_phone, t.payment_method,
                  t.payment_status, t.status, t.created_at,
                  a.name AS customer_name, a.email AS customer_email
           FROM transactions t
           JOIN accounts a ON a.account_id = t.account_id
           ORDER BY t.created_at DESC, t.transaction_id DESC`
        )
        .all();
      return sendJson(res, 200, attachTransactionItems(txRows));
    }

    // Update transaction status
    const statusMatch = pathname.match(/^\/api\/admin\/transactions\/(\d+)\/status$/);
    if (method === 'PATCH' && statusMatch) {
      const txId = Number(statusMatch[1]);
      const body = await readJsonBody(req);
      const nextStatus = String(body.status || '');
      if (!['pending', 'confirmed', 'completed', 'cancelled'].includes(nextStatus)) {
        return sendJson(res, 400, { error: 'Invalid order status.' });
      }
      const existing = db
        .prepare('SELECT transaction_id, payment_method FROM transactions WHERE transaction_id = ?')
        .get(txId);
      if (!existing) return sendJson(res, 404, { error: 'Order not found.' });

      if (nextStatus === 'completed' && existing.payment_method === 'cod') {
        db.prepare(
          "UPDATE transactions SET status = ?, payment_status = 'paid' WHERE transaction_id = ?"
        ).run(nextStatus, txId);
      } else {
        db.prepare('UPDATE transactions SET status = ? WHERE transaction_id = ?').run(nextStatus, txId);
      }

      return sendJson(res, 200, { transaction_id: txId, status: nextStatus });
    }

    // Admin product list
    if (method === 'GET' && pathname === '/api/admin/products') {
      const rows = db
        .prepare('SELECT * FROM products ORDER BY product_id DESC')
        .all();
      return sendJson(res, 200, rows);
    }

    // Admin image upload (base64 data URL -> saved into persistent UPLOADS_DIR)
    if (method === 'POST' && pathname === '/api/admin/upload') {
      const body = await readJsonBody(req, 6 * 1024 * 1024);
      const dataUrl = String(body.dataUrl || '');
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (!match) {
        return sendJson(res, 400, { error: 'Upload a valid PNG, JPG, or WebP image.' });
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 4 * 1024 * 1024) {
        return sendJson(res, 400, { error: 'Image must be smaller than 4MB.' });
      }
      const filename = `muffin-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      return sendJson(res, 201, { image_url: `/uploads/${filename}` });
    }

    // Admin create product
    if (method === 'POST' && pathname === '/api/admin/products') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const description = body.description ? String(body.description).trim() : null;
      const price = Number(body.price);
      const imageUrl = body.image_url ? String(body.image_url).trim() : null;
      const isAvailable = Number(body.is_available) === 0 ? 0 : 1;

      if (!name) return sendJson(res, 400, { error: 'Muffin name is required.' });
      if (Number.isNaN(price) || price < 0) {
        return sendJson(res, 400, { error: 'Enter a valid price of 0 or more.' });
      }

      const resInsert = db
        .prepare(
          `INSERT INTO products (name, description, price, image_url, is_available)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(name, description, Number(price.toFixed(2)), imageUrl, isAvailable);

      const created = db
        .prepare('SELECT * FROM products WHERE product_id = ?')
        .get(Number(resInsert.lastInsertRowid));
      return sendJson(res, 201, created);
    }

    // Admin toggle availability
    const availMatch = pathname.match(/^\/api\/admin\/products\/(\d+)\/availability$/);
    if (method === 'PATCH' && availMatch) {
      const pid = Number(availMatch[1]);
      const body = await readJsonBody(req);
      const isAvailable = Number(body.is_available) === 1 ? 1 : 0;
      const existing = db.prepare('SELECT product_id FROM products WHERE product_id = ?').get(pid);
      if (!existing) return sendJson(res, 404, { error: 'Product not found.' });

      db.prepare('UPDATE products SET is_available = ? WHERE product_id = ?').run(isAvailable, pid);
      return sendJson(res, 200, { product_id: pid, is_available: isAvailable });
    }

    // Admin update or delete product
    const prodMatch = pathname.match(/^\/api\/admin\/products\/(\d+)$/);
    if (prodMatch) {
      const pid = Number(prodMatch[1]);
      const existing = db.prepare('SELECT product_id FROM products WHERE product_id = ?').get(pid);
      if (!existing) return sendJson(res, 404, { error: 'Product not found.' });

      if (method === 'PUT') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const description = body.description ? String(body.description).trim() : null;
        const price = Number(body.price);
        const imageUrl = body.image_url ? String(body.image_url).trim() : null;
        const isAvailable = Number(body.is_available) === 0 ? 0 : 1;

        if (!name) return sendJson(res, 400, { error: 'Muffin name is required.' });
        if (Number.isNaN(price) || price < 0) {
          return sendJson(res, 400, { error: 'Enter a valid price of 0 or more.' });
        }

        db.prepare(
          `UPDATE products
           SET name = ?, description = ?, price = ?, image_url = ?, is_available = ?
           WHERE product_id = ?`
        ).run(name, description, Number(price.toFixed(2)), imageUrl, isAvailable, pid);

        const updated = db.prepare('SELECT * FROM products WHERE product_id = ?').get(pid);
        return sendJson(res, 200, updated);
      }

      if (method === 'DELETE') {
        const refCount = db
          .prepare('SELECT COUNT(*) AS count FROM transaction_items WHERE product_id = ?')
          .get(pid).count;
        if (refCount > 0) {
          return sendJson(res, 409, {
            error: 'This muffin appears in past orders. Toggle it Unavailable instead of deleting.'
          });
        }
        db.prepare('DELETE FROM reviews WHERE product_id = ?').run(pid);
        db.prepare('DELETE FROM products WHERE product_id = ?').run(pid);
        return sendJson(res, 200, { ok: true, product_id: pid });
      }
    }

    // ---------- ADMIN CUSTOMER ACCOUNTS CRUD ----------
    if (method === 'GET' && pathname === '/api/admin/customers') {
      const rows = db
        .prepare(
          `SELECT a.account_id, a.name, a.email, a.role, a.phone, a.address,
                  a.created_at, a.updated_at,
                  (SELECT COUNT(*) FROM transactions t WHERE t.account_id = a.account_id) AS order_count,
                  (SELECT COALESCE(SUM(CASE WHEN t.status != 'cancelled' THEN t.total ELSE 0 END), 0)
                     FROM transactions t WHERE t.account_id = a.account_id) AS total_spent,
                  (SELECT COUNT(*) FROM reviews r WHERE r.account_id = a.account_id) AS review_count
           FROM accounts a
           WHERE a.role = 'customer'
           ORDER BY a.created_at DESC, a.account_id DESC`
        )
        .all();
      return sendJson(res, 200, rows);
    }

    if (method === 'POST' && pathname === '/api/admin/customers') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const phone = body.phone ? String(body.phone).trim() : null;
      const address = body.address ? String(body.address).trim() : null;

      if (name.length < 2) {
        return sendJson(res, 400, { error: 'Enter the customer full name (at least 2 characters).' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return sendJson(res, 400, { error: 'Enter a valid email address.' });
      }
      if (password.length < 8) {
        return sendJson(res, 400, { error: 'Password must be at least 8 characters long.' });
      }

      const exists = db.prepare('SELECT account_id FROM accounts WHERE email = ?').get(email);
      if (exists) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }

      const resInsert = db
        .prepare(
          `INSERT INTO accounts (name, email, password, role, phone, address)
           VALUES (?, ?, ?, 'customer', ?, ?)`
        )
        .run(name, email, hashPassword(password), phone, address);

      const created = db
        .prepare(
          `SELECT account_id, name, email, role, phone, address, created_at, updated_at,
                  0 AS order_count, 0 AS total_spent, 0 AS review_count
           FROM accounts WHERE account_id = ?`
        )
        .get(Number(resInsert.lastInsertRowid));
      return sendJson(res, 201, created);
    }

    const custMatch = pathname.match(/^\/api\/admin\/customers\/(\d+)$/);
    if (custMatch) {
      const cid = Number(custMatch[1]);
      const existing = db
        .prepare('SELECT account_id, role FROM accounts WHERE account_id = ?')
        .get(cid);
      if (!existing || existing.role !== 'customer') {
        return sendJson(res, 404, { error: 'Customer account not found.' });
      }

      if (method === 'PUT') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = body.password ? String(body.password) : '';
        const phone = body.phone ? String(body.phone).trim() : null;
        const address = body.address ? String(body.address).trim() : null;

        if (name.length < 2) {
          return sendJson(res, 400, { error: 'Enter the customer full name (at least 2 characters).' });
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
          return sendJson(res, 400, { error: 'Enter a valid email address.' });
        }
        if (password && password.length < 8) {
          return sendJson(res, 400, { error: 'New password must be at least 8 characters long.' });
        }

        const conflict = db
          .prepare('SELECT account_id FROM accounts WHERE email = ? AND account_id != ?')
          .get(email, cid);
        if (conflict) {
          return sendJson(res, 409, { error: 'Another account already uses this email address.' });
        }

        if (password) {
          db.prepare(
            `UPDATE accounts
             SET name = ?, email = ?, password = ?, phone = ?, address = ?
             WHERE account_id = ? AND role = 'customer'`
          ).run(name, email, hashPassword(password), phone, address, cid);
        } else {
          db.prepare(
            `UPDATE accounts
             SET name = ?, email = ?, phone = ?, address = ?
             WHERE account_id = ? AND role = 'customer'`
          ).run(name, email, phone, address, cid);
        }

        const updated = db
          .prepare(
            `SELECT a.account_id, a.name, a.email, a.role, a.phone, a.address,
                    a.created_at, a.updated_at,
                    (SELECT COUNT(*) FROM transactions t WHERE t.account_id = a.account_id) AS order_count,
                    (SELECT COALESCE(SUM(CASE WHEN t.status != 'cancelled' THEN t.total ELSE 0 END), 0)
                       FROM transactions t WHERE t.account_id = a.account_id) AS total_spent,
                    (SELECT COUNT(*) FROM reviews r WHERE r.account_id = a.account_id) AS review_count
             FROM accounts a WHERE a.account_id = ?`
          )
          .get(cid);
        return sendJson(res, 200, updated);
      }

      if (method === 'DELETE') {
        db.exec('BEGIN');
        try {
          db.prepare('DELETE FROM transactions WHERE account_id = ?').run(cid);
          db.prepare('DELETE FROM reviews WHERE account_id = ?').run(cid);
          db.prepare("DELETE FROM accounts WHERE account_id = ? AND role = 'customer'").run(cid);
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
        return sendJson(res, 200, { ok: true, account_id: cid });
      }
    }
  }

  return sendJson(res, 404, { error: 'API route not found.' });
}

// =========================================
// Main HTTP Server
// =========================================
const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }

    // Serve uploaded product images from persistent UPLOADS_DIR
    if (pathname.startsWith('/uploads/')) {
      const safeName = path.basename(pathname);
      const target = path.join(UPLOADS_DIR, safeName);
      serveStaticFile(req, res, target);
      return;
    }

    // Root -> BLAGSH homepage
    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(302, { Location: '/client/home.html' });
      res.end();
      return;
    }

    // Block direct access to dotfiles, server, env, and database files
    const baseName = path.basename(pathname);
    const hasDotSegment = pathname.split('/').some((seg) => seg.startsWith('.'));
    const blocked = ['/server.mjs', '/package.json', '/schema.sql', '/blagsh.db', '/complete_flow.md', '/file_structure.md', '/Dockerfile'];
    if (
      hasDotSegment ||
      blocked.includes(pathname) ||
      baseName.startsWith('.env') ||
      pathname.endsWith('.db') ||
      pathname.endsWith('.db-wal') ||
      pathname.endsWith('.db-shm') ||
      pathname.endsWith('.sql')
    ) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    // Safe static file resolution inside project directory
    const relPath = pathname.replace(/^\/+/, '');
    const resolved = path.resolve(__dirname, relPath);
    const safeRoot = __dirname.endsWith(path.sep) ? __dirname : __dirname + path.sep;
    if (!resolved.startsWith(safeRoot)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    serveStaticFile(req, res, resolved);
  } catch (err) {
    if (err && err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'Request payload too large.' });
    }
    if (err && err.message === 'INVALID_JSON') {
      return sendJson(res, 400, { error: 'Invalid JSON body.' });
    }
    console.error('[BLAGSH Error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal server error.' });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[BLAGSH] Server running on http://${HOST}:${PORT}`);
  console.log(`[BLAGSH] SQLite database: ${DB_PATH}`);
});

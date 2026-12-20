const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config({ path: path.join(__dirname, '.env') });

const pool = require('./config/database');

const app = express();
const jsonBody = express.json();
app.use((req, res, next) => (req.path === '/api/payments/flouci/webhook' ? next() : jsonBody(req, res, next)));

const port = Number(process.env.PORT) || 3002;
const sessionSecret = process.env.JWT_SECRET;

function getHostIp() {
  const candidates = [];
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (/virtual|vmware|hyper-v|veth|loopback|bluetooth/i.test(name)) continue;
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal && /^10\.|^172\.(1[6-9]|2\d|3[01])\.|^192\.168\./.test(address.address)) {
        if (/^192\.168\.(56|94)\./.test(address.address)) continue;
        candidates.push({
          address: address.address,
          preferred: /wi-fi|wlan|wireless/i.test(name) ? 0 : /ethernet|lan/i.test(name) ? 1 : 2,
        });
      }
    }
  }
  candidates.sort((left, right) => left.preferred - right.preferred);
  return candidates[0]?.address || null;
}

const hostIp = getHostIp() || process.env.PC_IP || process.env.HOST_IP;
if (!hostIp || /^127\./.test(hostIp) || /^(\d{1,3}\.){3}\d{1,3}$/.test(hostIp) === false) {
  throw new Error('HOST_IP must be an IPv4 LAN address, not localhost or 127.0.0.1');
}

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters');
}

// Payment provider: 'demo' (default: in-app simulated payment, no real money, no account needed)
// or 'flouci' (Tunisian gateway in TND, needs a verified Flouci merchant account).
const paymentProvider = (process.env.PAYMENT_PROVIDER || 'demo').trim().toLowerCase();
if (!['demo', 'flouci'].includes(paymentProvider)) {
  throw new Error("PAYMENT_PROVIDER must be 'demo' or 'flouci'");
}

// Flouci (Tunisian payment gateway, TND). Keys: Flouci dashboard > Developers > your app (TEST APP for testing).
const flouciPublicKey = process.env.FLOUCI_PUBLIC_KEY || '';
const flouciPrivateKey = process.env.FLOUCI_PRIVATE_KEY || '';
const flouciConfigured = Boolean(flouciPublicKey && flouciPrivateKey);
// Optional public HTTPS URL of this backend's webhook route (e.g. through ngrok). Without it,
// payments are confirmed when the passenger lands back on /checkout/success.
const flouciWebhookUrl = process.env.FLOUCI_WEBHOOK_URL || '';
const paymentReady = paymentProvider === 'demo' || flouciConfigured;
if (paymentProvider === 'demo') {
  console.warn('Paiement en MODE DÉMO : aucun paiement réel n’est encaissé. Mettez PAYMENT_PROVIDER=flouci pour encaisser de vrais paiements.');
} else if (!flouciConfigured) {
  console.warn('Flouci non configuré : ajoutez FLOUCI_PUBLIC_KEY et FLOUCI_PRIVATE_KEY dans transport-backend/.env puis redémarrez. Les réservations sont bloquées en attendant.');
}
// Public URL of the Next.js frontend, used for Flouci's success/fail redirects.
const appUrl = (process.env.APP_URL || `http://${hostIp}:3000`).replace(/\/$/, '');

function cookieValue(req, name) {
  const cookies = (req.headers.cookie || '').split(';');
  for (const item of cookies) {
    const [key, ...rest] = item.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

// Drivers log in by scanning a personal badge (a QR code) handed out by the administration,
// never with an e-mail and password. The badge holds the driver's account id and an HMAC of a
// random nonce kept in the database: issuing a new badge (or revoking it) changes the nonce,
// which makes the old badge useless and closes every session that was opened with it.
const BADGE_PREFIX = 'TRANSTU-CHAUFFEUR:v1';
const BADGE_PATTERN = /^TRANSTU-CHAUFFEUR:v1\|(\d{1,9})\|([A-Za-z0-9_-]{43})$/;

function badgeCode(userId, nonce) {
  const signature = crypto.createHmac('sha256', sessionSecret)
    .update(`${BADGE_PREFIX}|${userId}|${nonce}`)
    .digest('base64url');
  return `${BADGE_PREFIX}|${userId}|${signature}`;
}

/** Short fingerprint of the badge a driver session was opened with (the nonce itself never leaves the server). */
function badgeVersion(nonce) {
  return crypto.createHash('sha256').update(`badge-session|${nonce}`).digest('base64url').slice(0, 16);
}

function setSession(res, user, badgeNonce = null) {
  const token = jwt.sign(
    { sub: String(user.id), role: user.role, ...(badgeNonce ? { bv: badgeVersion(badgeNonce) } : {}) },
    sessionSecret,
    { algorithm: 'HS256', expiresIn: '7d' },
  );
  res.setHeader('Set-Cookie', `transport_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`);
}

async function getSession(req) {
  const token = cookieValue(req, 'transport_session');
  if (!token) return null;
  try {
    const payload = jwt.verify(token, sessionSecret, { algorithms: ['HS256'] });
    const id = Number(payload.sub);
    if (!Number.isInteger(id)) return null;
    const result = await pool.query(
      'SELECT id, full_name, email, role, phone, created_at, login_badge_nonce FROM users WHERE id = $1',
      [id],
    );
    const user = result.rows[0];
    if (!user) return null;
    const { login_badge_nonce: badgeNonce, ...publicUser } = user;
    // A driver stays signed in only while the badge used to log in is still the current one.
    if (user.role === 'chauffeur' && (!badgeNonce || payload.bv !== badgeVersion(badgeNonce))) return null;
    return publicUser;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  getSession(req).then((user) => {
    if (!user) return res.status(401).json({ error: 'Authentification requise.' });
    req.user = user;
    next();
  }).catch(next);
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès interdit.' });
    }
    next();
  };
}

function userDto(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derived.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [salt, expectedHex] = String(stored || '').split(':');
  if (!salt || !expectedHex) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function ticketToken(reservation) {
  const fields = [
    'TRANSTU:v1',
    reservation.reference,
    String(reservation.seatNumber),
    reservation.trip.departAt.slice(0, 10),
    reservation.trip.departAt.slice(11, 16),
  ].join('|');
  const signature = crypto.createHmac('sha256', sessionSecret).update(fields).digest('hex');
  return `${fields}|${signature}`;
}

// 'carte' (bank card) / 'mobile' (mobile wallet) come from the payment provider.
// 'especes' is kept only so older reservations still display.
const PAYMENT_LABELS = { carte: 'Carte bancaire', mobile: 'Paiement mobile', especes: 'Espèces' };
const MAX_TRIP_PRICE = 10000;
// A passenger may hold at most this many confirmed reservations (seats) on the same trip.
const MAX_RESERVATIONS_PER_TRIP = 3;
const LIMIT_REACHED_MESSAGE = `Vous avez déjà ${MAX_RESERVATIONS_PER_TRIP} réservations sur ce trajet, le maximum autorisé par passager.`;

async function countUserReservations(db, userId, tripId, excludedReservationId = null) {
  const result = await db.query(
    `SELECT COUNT(*)::int AS count FROM reservations
     WHERE user_id = $1 AND trip_id = $2 AND status = 'confirmee' AND id <> COALESCE($3, -1)`,
    [userId, tripId, excludedReservationId],
  );
  return result.rows[0].count;
}

function money(value) {
  return value === null || value === undefined ? null : Number(value);
}

/** Positive integer id from a route parameter, or null (so '/x/abc' answers 404 instead of a database error). */
function positiveId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

/** Calendar day in Tunis (YYYY-MM-DD) of a date. */
function tunisDate(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

async function ensureSchema() {
  await pool.query(`
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS price NUMERIC(10,3);
    -- Trips created before prices existed get a starting fare from their duration (3 DT + 4.5 DT/h, rounded to 0.5 DT).
    UPDATE trips
    SET price = GREATEST(3, ROUND((3 + EXTRACT(EPOCH FROM (COALESCE(arrive_at, depart_at + INTERVAL '2 hours') - depart_at)) / 3600 * 4.5) * 2) / 2)
    WHERE price IS NULL;
    ALTER TABLE trips ALTER COLUMN price SET NOT NULL;
    DO $$ BEGIN
      ALTER TABLE trips ADD CONSTRAINT trips_price_check CHECK (price >= 0);
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    ALTER TABLE reservations ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20);
    ALTER TABLE reservations ALTER COLUMN payment_method DROP DEFAULT;
    ALTER TABLE reservations ALTER COLUMN payment_method DROP NOT NULL;
    ALTER TABLE reservations ADD COLUMN IF NOT EXISTS amount NUMERIC(10,3);
    DO $$ BEGIN
      ALTER TABLE reservations ADD CONSTRAINT reservations_payment_method_check
        CHECK (payment_method IN ('especes', 'carte', 'mobile'));
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    -- Columns first created for Stripe are renamed to provider-neutral names.
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_name = 'reservations' AND column_name = 'stripe_payment_intent') THEN
        ALTER TABLE reservations RENAME COLUMN stripe_payment_intent TO payment_ref;
      END IF;
      IF EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_name = 'checkout_holds' AND column_name = 'stripe_session_id') THEN
        ALTER TABLE checkout_holds RENAME COLUMN stripe_session_id TO payment_id;
      END IF;
    END $$;
    ALTER TABLE reservations ADD COLUMN IF NOT EXISTS payment_ref VARCHAR(255);
    -- Passengers may now book up to MAX_RESERVATIONS_PER_TRIP seats on one trip (checked in code).
    DROP INDEX IF EXISTS reservations_active_trip_user_unique;
    ALTER TABLE reservations ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

    -- A seat held while the passenger pays on Flouci. The reservation itself
    -- is only created once Flouci reports the payment as successful.
    CREATE TABLE IF NOT EXISTS checkout_holds (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      seat_number INTEGER NOT NULL,
      amount NUMERIC(10,3) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      payment_id VARCHAR(255) UNIQUE,
      reservation_id INTEGER REFERENCES reservations(id) ON DELETE SET NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE checkout_holds DROP CONSTRAINT IF EXISTS checkout_holds_status_check;
    ALTER TABLE checkout_holds ADD CONSTRAINT checkout_holds_status_check
      CHECK (status IN ('pending', 'paid', 'cancelled', 'expired', 'refund_pending', 'refunded'));
    CREATE INDEX IF NOT EXISTS checkout_holds_pending_idx
      ON checkout_holds(trip_id, seat_number) WHERE status = 'pending';
  `);

  await pool.query(`
    -- Driver badges: drivers log in by scanning a QR code, so their accounts need no e-mail.
    ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS login_badge_nonce TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS login_badge_issued_at TIMESTAMPTZ;
    ALTER TABLE drivers ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS drivers_user_unique ON drivers(user_id) WHERE user_id IS NOT NULL;
    -- Driver accounts made before badges existed are linked to the driver with the same name.
    UPDATE drivers d SET user_id = u.id
    FROM users u
    WHERE d.user_id IS NULL
      AND u.role = 'chauffeur'
      AND lower(trim(u.full_name)) = lower(trim(d.full_name))
      AND NOT EXISTS (SELECT 1 FROM drivers other WHERE other.user_id = u.id)
      AND (SELECT COUNT(*) FROM drivers same WHERE lower(trim(same.full_name)) = lower(trim(d.full_name))) = 1;
  `);
}

// The Flouci payment page stays open 30 minutes; the seat hold outlives it by a few
// minutes so a payment finished at the last second still finds its seat.
const PAYMENT_SESSION_MINUTES = 30;
const HOLD_MINUTES = 35;
const ACTIVE_HOLD = "status = 'pending' AND expires_at > NOW()";
const FLOUCI_API = 'https://developers.flouci.com/api/v2';

// TND has three decimals; Flouci amounts are in millimes.
function toMillimes(price) {
  return Math.round(Number(price) * 1000);
}

async function flouciRequest(pathname, { method = 'GET', body } = {}) {
  const response = await fetch(`${FLOUCI_API}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${flouciPublicKey}:${flouciPrivateKey}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

async function refundFlouciPayment(holdId, paymentId) {
  try {
    const refund = await flouciRequest('/refund_payment', { method: 'POST', body: { payment_id: paymentId } });
    if (refund.ok && refund.data && refund.data.status === 'success') {
      await pool.query("UPDATE checkout_holds SET status = 'refunded', updated_at = NOW() WHERE id = $1", [holdId]);
      return 'refunded';
    }
    console.error(`Remboursement Flouci refusé pour la réservation en attente ${holdId} :`, refund.status, JSON.stringify(refund.data));
  } catch (error) {
    console.error(`Remboursement Flouci impossible pour la réservation en attente ${holdId} :`, error.message);
  }
  return 'refund_pending'; // to refund by hand from the Flouci dashboard
}

/**
 * Turns a paid hold into a confirmed reservation, unless the seat was taken in the meantime
 * (hold cancelled or lapsed), in which case it returns { status: 'conflict' } and marks the
 * hold 'refund_pending'. Safe to call twice: a hold is only ever claimed once.
 */
async function claimHold(holdId, method) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query('SELECT * FROM checkout_holds WHERE id = $1 FOR UPDATE', [holdId]);
    const hold = locked.rows[0];
    if (hold.status === 'paid') {
      await client.query('COMMIT');
      return { status: 'paid', reservationId: hold.reservation_id };
    }
    if (hold.status === 'refunded' || hold.status === 'refund_pending') {
      await client.query('COMMIT');
      return { status: hold.status };
    }
    await client.query('SELECT pg_advisory_xact_lock(3, $1)', [hold.trip_id]);
    const tripNow = await client.query('SELECT status FROM trips WHERE id = $1', [hold.trip_id]);
    if (!tripNow.rows[0] || tripNow.rows[0].status === 'annule') {
      await client.query("UPDATE checkout_holds SET status = 'refund_pending', updated_at = NOW() WHERE id = $1", [hold.id]);
      await client.query('COMMIT');
      return { status: 'conflict', reason: 'trip' };
    }
    const taken = await client.query(
      `SELECT 1 FROM reservations
        WHERE trip_id = $1 AND status = 'confirmee' AND seat_number = $2
       UNION ALL
       SELECT 1 FROM checkout_holds
        WHERE trip_id = $1 AND seat_number = $2 AND id <> $3 AND ${ACTIVE_HOLD}
       LIMIT 1`,
      [hold.trip_id, hold.seat_number, hold.id],
    );
    const atLimit = await countUserReservations(client, hold.user_id, hold.trip_id) >= MAX_RESERVATIONS_PER_TRIP;
    if (taken.rows[0] || atLimit) {
      await client.query("UPDATE checkout_holds SET status = 'refund_pending', updated_at = NOW() WHERE id = $1", [hold.id]);
      await client.query('COMMIT');
      return { status: 'conflict', reason: taken.rows[0] ? 'seat' : 'limit' };
    }
    const reference = `RSV-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const created = await client.query(
      `INSERT INTO reservations(reference, user_id, trip_id, seat_number, status, payment_method, amount,
                                payment_ref, paid_at)
       VALUES ($1, $2, $3, $4, 'confirmee', $5, $6, $7, NOW()) RETURNING id`,
      [reference, hold.user_id, hold.trip_id, hold.seat_number, method, hold.amount, hold.payment_id],
    );
    await client.query(
      "UPDATE checkout_holds SET status = 'paid', reservation_id = $2, updated_at = NOW() WHERE id = $1",
      [hold.id, created.rows[0].id],
    );
    await client.query('COMMIT');
    return { status: 'paid', reservationId: created.rows[0].id };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Brings a hold up to date with the payment provider and returns where it stands.
 * Safe to call many times (webhook retries, success-page reloads).
 */
async function finalizeHold(holdId) {
  const snapshotResult = await pool.query('SELECT * FROM checkout_holds WHERE id = $1', [holdId]);
  const snapshot = snapshotResult.rows[0];
  if (!snapshot) return { status: 'unknown' };
  const base = { tripId: snapshot.trip_id, holdId: snapshot.id };
  if (snapshot.status === 'paid') return { ...base, status: 'paid', reservationId: snapshot.reservation_id };
  if (snapshot.status === 'refunded' || snapshot.status === 'refund_pending') return { ...base, status: snapshot.status };

  if (paymentProvider === 'demo') {
    // Demo payments only change through the demo payment page; here we only expire old holds.
    if (snapshot.status === 'pending' && new Date(snapshot.expires_at) <= new Date()) {
      await pool.query("UPDATE checkout_holds SET status = 'expired', updated_at = NOW() WHERE id = $1 AND status = 'pending'", [holdId]);
      return { ...base, status: 'expired' };
    }
    return { ...base, status: snapshot.status };
  }

  if (!snapshot.payment_id) return { ...base, status: snapshot.status };
  const verify = await flouciRequest(`/verify_payment/${encodeURIComponent(snapshot.payment_id)}`);
  const payment = verify.data && verify.data.success === true ? verify.data.result : null;
  if (!payment) {
    console.error(`Vérification Flouci impossible (réservation en attente ${holdId}) :`, verify.status, JSON.stringify(verify.data));
    return { ...base, status: snapshot.status === 'pending' ? 'pending' : snapshot.status };
  }
  if (payment.status === 'PENDING') return { ...base, status: snapshot.status === 'pending' ? 'pending' : snapshot.status };
  if (payment.status !== 'SUCCESS') {
    await pool.query("UPDATE checkout_holds SET status = 'expired', updated_at = NOW() WHERE id = $1 AND status = 'pending'", [holdId]);
    return { ...base, status: 'expired' };
  }
  if (Number(payment.amount) !== toMillimes(snapshot.amount)) {
    console.error(`Montant Flouci inattendu (réservation en attente ${holdId}) : ${payment.amount} au lieu de ${toMillimes(snapshot.amount)} millimes.`);
    return { ...base, status: 'error' };
  }
  const claimed = await claimHold(holdId, payment.type === 'card' ? 'carte' : 'mobile');
  if (claimed.status === 'conflict') {
    // The seat was taken while the passenger was paying: give the money back.
    return { ...base, status: await refundFlouciPayment(snapshot.id, snapshot.payment_id) };
  }
  return { ...base, ...claimed };
}

function effectiveTripStatus(row, now = new Date()) {
  if (row.status === 'annule') return 'annule';
  const departAt = row.depart_at instanceof Date ? row.depart_at : new Date(row.depart_at);
  const arriveAt = row.arrive_at
    ? (row.arrive_at instanceof Date ? row.arrive_at : new Date(row.arrive_at))
    : new Date(departAt.getTime() + 2 * 60 * 60 * 1000);
  if (now < departAt) return 'planifie';
  if (now < arriveAt) return 'en_cours';
  return 'termine';
}

async function syncTripStatuses(db) {
  await db.query(`
    UPDATE trips
    SET status = CASE
      WHEN status::text = 'annule' THEN 'annule'::trip_status
      WHEN depart_at > NOW() THEN 'planifie'::trip_status
      WHEN COALESCE(arrive_at, depart_at + INTERVAL '2 hours') > NOW() THEN 'en_cours'::trip_status
      ELSE 'termine'::trip_status
    END
    WHERE status::text <> 'annule'
      AND status::text <> CASE
        WHEN depart_at > NOW() THEN 'planifie'
        WHEN COALESCE(arrive_at, depart_at + INTERVAL '2 hours') > NOW() THEN 'en_cours'
        ELSE 'termine'
      END
  `);
}

// `viewerId` (optional): the signed-in passenger looking at the trip. A seat they are still paying
// for is not shown as taken to them; it comes back as `myHeldSeat` so the page can reselect it.
// Takes an options object because tripDto is also used directly as an Array#map callback.
async function tripDto(row, options) {
  const viewerId = options && Number.isInteger(options.viewerId) ? options.viewerId : null;
  const occupied = await pool.query(
    `SELECT seat_number FROM reservations WHERE trip_id = $1 AND status = 'confirmee'
     UNION
     SELECT seat_number FROM checkout_holds
      WHERE trip_id = $1 AND ${ACTIVE_HOLD} AND user_id IS DISTINCT FROM $2::integer`,
    [row.id, viewerId],
  );
  const occupiedSeats = occupied.rows.map((item) => item.seat_number).sort((a, b) => a - b);
  let myHeldSeat = null;
  if (viewerId) {
    const held = await pool.query(
      `SELECT seat_number FROM checkout_holds
       WHERE trip_id = $1 AND user_id = $2 AND ${ACTIVE_HOLD}
       ORDER BY created_at DESC LIMIT 1`,
      [row.id, viewerId],
    );
    // Only offer it back if nobody confirmed that seat in the meantime.
    if (held.rows[0] && !occupiedSeats.includes(held.rows[0].seat_number)) myHeldSeat = held.rows[0].seat_number;
  }
  const capacity = row.capacity || 0;
  return {
    id: row.id,
    departure: row.departure,
    destination: row.destination,
    departAt: row.depart_at.toISOString(),
    arriveAt: row.arrive_at ? row.arrive_at.toISOString() : null,
    busId: row.bus_id,
    driverId: row.driver_id,
    price: money(row.price) ?? 0,
    status: effectiveTripStatus(row),
    createdAt: row.created_at.toISOString(),
    bus: row.bus_id ? {
      id: row.bus_id,
      registration: row.registration,
      brand: row.brand,
      model: row.bus_model,
      capacity: row.capacity,
      seatColumns: row.seat_columns,
      aisleAfter: row.aisle_after,
      status: row.bus_status,
      createdAt: row.bus_created_at.toISOString(),
    } : null,
    driver: row.driver_id ? {
      id: row.driver_id,
      fullName: row.driver_full_name,
      licenseNumber: row.license_number,
      // Trip data is public: the driver's phone number stays in the admin driver list only.
      phone: null,
      status: row.driver_status,
      createdAt: row.driver_created_at.toISOString(),
    } : null,
    bookedSeats: occupiedSeats.length,
    capacity,
    availableSeats: Math.max(0, capacity - occupiedSeats.length),
    occupiedSeats,
    myHeldSeat,
  };
}

const tripSelect = `
  SELECT t.*, b.registration, b.brand, b.model AS bus_model, b.capacity,
         b.seat_columns, b.aisle_after, b.status AS bus_status, b.created_at AS bus_created_at,
         d.full_name AS driver_full_name, d.license_number, d.phone AS driver_phone,
         d.status AS driver_status, d.created_at AS driver_created_at
  FROM trips t
  LEFT JOIN buses b ON b.id = t.bus_id
  LEFT JOIN drivers d ON d.id = t.driver_id
`;

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'transport-backend' });
});

app.get('/test-db', async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT NOW() AS date_actuelle');
    res.json({ message: 'Connexion PostgreSQL réussie !', date: result.rows[0].date_actuelle });
  } catch (error) {
    next(error);
  }
});

// Slows down password guessing. After too many failed logins for one e-mail address, or from one
// browser address, further attempts are refused until the window has passed.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES_PER_EMAIL = 8;
const LOGIN_MAX_FAILURES_PER_CLIENT = 30;
const loginFailures = new Map(); // key -> { count, resetAt }
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of loginFailures) if (entry.resetAt <= now) loginFailures.delete(key);
}, 60 * 1000).unref();

function clientAddress(req) {
  // Browser requests reach this server through the Next.js server, which passes their address on.
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

function loginLimitKeys(req, email) {
  const keys = [[`client:${clientAddress(req)}`, LOGIN_MAX_FAILURES_PER_CLIENT]];
  if (email) keys.push([`email:${email.trim().toLowerCase()}`, LOGIN_MAX_FAILURES_PER_EMAIL]);
  return keys;
}

/** Milliseconds left before another attempt is allowed, or 0. */
function loginWait(keys) {
  const now = Date.now();
  let wait = 0;
  for (const [key, max] of keys) {
    const entry = loginFailures.get(key);
    if (entry && entry.resetAt > now && entry.count >= max) wait = Math.max(wait, entry.resetAt - now);
  }
  return wait;
}

function recordLoginFailure(keys) {
  const now = Date.now();
  for (const [key] of keys) {
    const entry = loginFailures.get(key);
    if (entry && entry.resetAt > now) entry.count += 1;
    else loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  }
}

function refuseTooManyLogins(res, wait) {
  const minutes = Math.ceil(wait / 60000);
  res.setHeader('Retry-After', String(Math.ceil(wait / 1000)));
  return res.status(429).json({ error: `Trop de tentatives de connexion. Réessayez dans ${minutes} minute${minutes > 1 ? 's' : ''}.` });
}

app.post('/api/auth/register', async (req, res) => {
  const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
  const password = req.body.password;
  if (!fullName || !email || typeof password !== 'string') {
    return res.status(400).json({ error: 'Veuillez renseigner tous les champs obligatoires.' });
  }
  if (fullName.length < 2 || fullName.length > 100) {
    return res.status(400).json({ error: 'Le nom complet doit contenir entre 2 et 100 caractères.' });
  }
  if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Veuillez saisir une adresse e-mail valide.' });
  }
  if (password.length < 8 || password.length > 200) {
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
  }
  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (!/^\+?[\d\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
      return res.status(400).json({ error: 'Veuillez saisir un numéro de téléphone valide (7 à 15 chiffres).' });
    }
  }
  try {
    const result = await pool.query(
      `INSERT INTO users(full_name, email, password_hash, role, phone)
       VALUES ($1, $2, $3, 'client', $4)
       RETURNING id, full_name, email, role, phone, created_at`,
      [fullName, email, hashPassword(password), phone || null],
    );
    const user = result.rows[0];
    setSession(res, user);
    res.status(201).json({ user: userDto(user) });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Cette adresse e-mail est déjà inscrite.' });
    throw error;
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return res.status(400).json({ error: 'E-mail et mot de passe requis.' });
  }
  const limitKeys = loginLimitKeys(req, email);
  const wait = loginWait(limitKeys);
  if (wait) return refuseTooManyLogins(res, wait);
  const result = await pool.query(
    'SELECT id, full_name, email, password_hash, role, phone, created_at FROM users WHERE LOWER(email) = LOWER($1)',
    [email],
  );
  const user = result.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    recordLoginFailure(limitKeys);
    return res.status(401).json({ error: 'Identifiants incorrects.' });
  }
  loginFailures.delete(limitKeys[1][0]); // the right password clears the count for this e-mail
  if (user.role === 'chauffeur') {
    return res.status(403).json({ error: 'Les chauffeurs se connectent en scannant leur badge QR : choisissez « Badge chauffeur ».' });
  }
  setSession(res, user);
  res.json({ user: userDto(user) });
});

app.post('/api/auth/badge-login', async (req, res) => {
  const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
  const match = code.match(BADGE_PATTERN);
  const limitKeys = loginLimitKeys(req, null);
  const wait = loginWait(limitKeys);
  if (wait) return refuseTooManyLogins(res, wait);
  if (!match) return res.status(400).json({ error: "Ce QR code n'est pas un badge chauffeur TRANSTU." });
  const result = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.role, u.phone, u.created_at, u.login_badge_nonce, d.status AS driver_status
       FROM users u
       LEFT JOIN drivers d ON d.user_id = u.id
      WHERE u.id = $1 AND u.role = 'chauffeur'`,
    [Number(match[1])],
  );
  const user = result.rows[0];
  const expected = user?.login_badge_nonce ? Buffer.from(badgeCode(user.id, user.login_badge_nonce)) : null;
  const given = Buffer.from(code);
  if (!expected || expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    recordLoginFailure(limitKeys);
    return res.status(401).json({ error: "Badge non reconnu : il a peut-être été remplacé ou désactivé. Demandez un nouveau badge à l'administration." });
  }
  if (user.driver_status === 'inactif') {
    return res.status(403).json({ error: "Votre fiche chauffeur est marquée inactive. Contactez l'administration." });
  }
  setSession(res, user, user.login_badge_nonce);
  res.json({ user: userDto(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: userDto(req.user) });
});

app.patch('/api/auth/me', requireAuth, async (req, res) => {
  const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : null;
  if (fullName.length < 2 || fullName.length > 100) {
    return res.status(400).json({ error: 'Le nom complet doit contenir entre 2 et 100 caractères.' });
  }
  const emailOptional = req.user.role === 'chauffeur' && !email;
  if (!emailOptional && (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return res.status(400).json({ error: 'Veuillez saisir une adresse e-mail valide.' });
  }
  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (!/^\+?[\d\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
      return res.status(400).json({ error: 'Veuillez saisir un numéro de téléphone valide (7 à 15 chiffres).' });
    }
  }
  try {
    const result = await pool.query(
      `UPDATE users SET full_name = $1, email = $2, phone = $3
       WHERE id = $4 RETURNING id, full_name, email, role, phone, created_at`,
      [fullName, email || null, phone || null, req.user.id],
    );
    res.json({ user: userDto(result.rows[0]) });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Cette adresse e-mail est déjà inscrite.' });
    throw error;
  }
});

app.post('/api/auth/logout', (_req, res) => {
  res.setHeader('Set-Cookie', 'transport_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

// Every route served from today on (Tunis time), for the search suggestions: departure,
// destination, how many departures can still be booked, and the lowest price.
app.get('/api/routes', async (_req, res) => {
  try {
    await syncTripStatuses(pool);
    const result = await pool.query(`
      SELECT departure, destination,
             COUNT(*) FILTER (WHERE status = 'planifie' AND depart_at > NOW())::int AS upcoming,
             MIN(price) FILTER (WHERE status = 'planifie' AND depart_at > NOW()) AS min_price
      FROM trips
      WHERE status <> 'annule'
        AND (depart_at AT TIME ZONE 'Africa/Tunis')::date >= (NOW() AT TIME ZONE 'Africa/Tunis')::date
      GROUP BY departure, destination
      ORDER BY departure, destination`);
    res.json({
      routes: result.rows.map((row) => ({
        departure: row.departure,
        destination: row.destination,
        upcoming: row.upcoming,
        minPrice: row.min_price === null ? null : Number(row.min_price),
      })),
    });
  } catch (error) {
    console.error('Database unavailable while listing routes:', error.message);
    res.status(503).json({ error: 'Base de données temporairement indisponible.', routes: [] });
  }
});

app.get('/api/trips', async (req, res) => {
  await syncTripStatuses(pool);
  // Every departure of today (Tunis time) stays listed, so the ones already gone show as closed.
  const conditions = [
    "t.status <> 'annule'",
    "(t.depart_at AT TIME ZONE 'Africa/Tunis')::date >= (NOW() AT TIME ZONE 'Africa/Tunis')::date",
  ];
  const values = [];
  if (req.query.departure) {
    values.push(`%${req.query.departure}%`);
    conditions.push(`t.departure ILIKE $${values.length}`);
  }
  if (req.query.destination) {
    values.push(`%${req.query.destination}%`);
    conditions.push(`t.destination ILIKE $${values.length}`);
  }
  if (req.query.date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date)) || Number.isNaN(Date.parse(String(req.query.date)))) {
      return res.status(400).json({ error: 'Date invalide.', trips: [] });
    }
    values.push(String(req.query.date));
    conditions.push(`(t.depart_at AT TIME ZONE 'Africa/Tunis')::date = $${values.length}::date`);
  }
  try {
    const result = await pool.query(`${tripSelect} WHERE ${conditions.join(' AND ')} ORDER BY t.depart_at`, values);
    res.json({ trips: await Promise.all(result.rows.map(tripDto)) });
  } catch (error) {
    console.error('Database unavailable while listing trips:', error.message);
    res.status(503).json({ error: 'Base de données temporairement indisponible.', trips: [] });
  }
});

app.get('/api/trips/:id', async (req, res) => {
  const tripId = positiveId(req.params.id);
  if (!tripId) return res.status(404).json({ error: 'Trajet introuvable.' });
  await syncTripStatuses(pool);
  const result = await pool.query(`${tripSelect} WHERE t.id = $1`, [tripId]);
  if (!result.rows[0]) return res.status(404).json({ error: 'Trajet introuvable.' });
  const viewer = await getSession(req); // optional: the page is public
  const viewerId = viewer ? viewer.id : null;
  const row = result.rows[0];
  const sameDay = await pool.query(
    `${tripSelect}
     WHERE t.departure = $1 AND t.destination = $2 AND t.status <> 'annule'
       AND (t.depart_at AT TIME ZONE 'Africa/Tunis')::date = ($3::timestamptz AT TIME ZONE 'Africa/Tunis')::date
     ORDER BY t.depart_at`,
    [row.departure, row.destination, row.depart_at],
  );
  const departures = await Promise.all(sameDay.rows.map(async (item) => {
    const dto = await tripDto(item, { viewerId });
    return {
      id: dto.id,
      departAt: dto.departAt,
      arriveAt: dto.arriveAt,
      status: dto.status,
      price: dto.price,
      capacity: dto.capacity,
      availableSeats: dto.availableSeats,
    };
  }));
  res.json({ trip: { ...(await tripDto(row, { viewerId })), departures } });
});

app.get('/api/reservations', requireAuth, async (req, res) => {
  const result = await pool.query(
    `SELECT r.*, t.departure, t.destination, t.depart_at, t.arrive_at
     FROM reservations r JOIN trips t ON t.id = r.trip_id
     WHERE r.user_id = $1 ORDER BY r.created_at DESC`,
    [req.user.id],
  );
  const reservations = await Promise.all(result.rows.map(async (row) => {
    const tripResult = await pool.query(`${tripSelect} WHERE t.id = $1`, [row.trip_id]);
    const reservation = {
      id: row.id,
      reference: row.reference,
      seatNumber: row.seat_number,
      paymentMethod: row.payment_method,
      amount: money(row.amount),
      status: row.status,
      validatedAt: row.validated_at ? row.validated_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      trip: await tripDto(tripResult.rows[0]),
    };
    reservation.ticketToken = ticketToken(reservation);
    return reservation;
  }));
  res.json({ reservations });
});

app.post('/api/reservations', requireAuth, async (req, res) => {
  if (!paymentReady) {
    return res.status(503).json({ error: 'Le paiement en ligne n’est pas encore configuré. Réessayez plus tard.' });
  }
  const tripId = Number(req.body.tripId);
  const seatNumber = Number(req.body.seatNumber);
  if (!Number.isInteger(tripId) || !Number.isInteger(seatNumber)) {
    return res.status(400).json({ error: 'Trajet et siège requis.' });
  }
  const tripResult = await pool.query(`${tripSelect} WHERE t.id = $1`, [tripId]);
  if (!tripResult.rows[0]) return res.status(404).json({ error: 'Trajet introuvable.' });
  const trip = await tripDto(tripResult.rows[0]);
  if (trip.status !== 'planifie') {
    if (trip.status === 'annule') return res.status(409).json({ error: 'Ce trajet est annulé.' });
    if (trip.status === 'en_cours') return res.status(409).json({ error: 'Ce trajet est déjà en cours.' });
    return res.status(409).json({ error: 'Ce trajet est terminé.' });
  }
  if (seatNumber < 1 || seatNumber > trip.capacity) {
    return res.status(400).json({ error: `Le siège doit être compris entre 1 et ${trip.capacity}.` });
  }
  const amountMillimes = toMillimes(trip.price);
  if (!(amountMillimes > 0)) {
    return res.status(409).json({ error: 'Le tarif de ce trajet n’est pas encore défini.' });
  }

  const client = await pool.connect();
  let hold;
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(3, $1)', [tripId]);
    if (await countUserReservations(client, req.user.id, tripId) >= MAX_RESERVATIONS_PER_TRIP) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: LIMIT_REACHED_MESSAGE });
    }
    // Starting a new payment replaces any unfinished one for this trip.
    await client.query(
      `UPDATE checkout_holds SET status = 'cancelled', updated_at = NOW()
       WHERE user_id = $1 AND trip_id = $2 AND status = 'pending'`,
      [req.user.id, tripId],
    );
    const taken = await client.query(
      `SELECT 1 FROM reservations WHERE trip_id = $1 AND seat_number = $2 AND status = 'confirmee'
       UNION ALL
       SELECT 1 FROM checkout_holds WHERE trip_id = $1 AND seat_number = $2 AND ${ACTIVE_HOLD}
       LIMIT 1`,
      [tripId, seatNumber],
    );
    if (taken.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Ce siège vient d’être réservé.' });
    }
    const inserted = await client.query(
      `INSERT INTO checkout_holds(user_id, trip_id, seat_number, amount, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + make_interval(mins => $5)) RETURNING id`,
      [req.user.id, tripId, seatNumber, amountMillimes / 1000, HOLD_MINUTES],
    );
    hold = inserted.rows[0];
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  if (paymentProvider === 'demo') {
    await pool.query(
      'UPDATE checkout_holds SET payment_id = $2, updated_at = NOW() WHERE id = $1',
      [hold.id, `demo_${crypto.randomBytes(8).toString('hex')}`],
    );
    return res.status(201).json({ checkoutUrl: `/checkout/demo?hold=${hold.id}`, holdId: hold.id });
  }

  let payment = null;
  try {
    const generated = await flouciRequest('/generate_payment', {
      method: 'POST',
      body: {
        amount: String(amountMillimes),
        success_link: `${appUrl}/checkout/success?hold=${hold.id}`,
        fail_link: `${appUrl}/trips/${tripId}?checkout=cancelled&hold=${hold.id}`,
        developer_tracking_id: `hold-${hold.id}`,
        session_timeout_secs: PAYMENT_SESSION_MINUTES * 60,
        accept_card: true,
        ...(flouciWebhookUrl ? { webhook: flouciWebhookUrl, webhook_version: 2 } : {}),
      },
    });
    const result = generated.data && generated.data.result;
    if (generated.ok && result && result.success === true && result.link && result.payment_id) {
      payment = result;
    } else {
      console.error('Création du paiement Flouci refusée :', generated.status, JSON.stringify(generated.data));
    }
  } catch (error) {
    console.error('Création du paiement Flouci impossible :', error.message);
  }
  if (!payment) {
    await pool.query("UPDATE checkout_holds SET status = 'cancelled', updated_at = NOW() WHERE id = $1", [hold.id]);
    return res.status(502).json({ error: 'Impossible d’ouvrir la page de paiement. Veuillez réessayer.' });
  }
  await pool.query(
    'UPDATE checkout_holds SET payment_id = $2, updated_at = NOW() WHERE id = $1',
    [hold.id, payment.payment_id],
  );
  res.status(201).json({ checkoutUrl: payment.link, holdId: hold.id });
});

// Used by the payment pages: current status plus the details to show.
app.get('/api/checkout/holds/:id', requireAuth, async (req, res) => {
  if (!paymentReady) return res.status(503).json({ error: 'Le paiement en ligne n’est pas configuré.' });
  const owned = await pool.query(
    `SELECT h.id, h.seat_number, h.amount, h.expires_at, t.departure, t.destination, t.depart_at
     FROM checkout_holds h JOIN trips t ON t.id = h.trip_id
     WHERE h.id = $1 AND h.user_id = $2`,
    [Number(req.params.id), req.user.id],
  );
  const row = owned.rows[0];
  if (!row) return res.status(404).json({ error: 'Paiement introuvable.' });
  const outcome = await finalizeHold(row.id);
  res.json({
    ...outcome,
    provider: paymentProvider,
    seatNumber: row.seat_number,
    amount: money(row.amount),
    expiresAt: row.expires_at.toISOString(),
    trip: { departure: row.departure, destination: row.destination, departAt: row.depart_at.toISOString() },
  });
});

// Demo mode only: simulates the bank's answer. The browser checks the full test card number
// and sends only its last 4 digits, so no card number ever reaches the server.
const DEMO_TEST_CARDS = { 4242: 'success', '0002': 'declined' }; // 4242 4242 4242 4242 / 4000 0000 0000 0002
app.post('/api/checkout/holds/:id/demo-pay', requireAuth, async (req, res) => {
  if (paymentProvider !== 'demo') return res.status(404).json({ error: 'Mode démo désactivé.' });
  const method = req.body.method === 'mobile' ? 'mobile' : 'carte';
  if (method === 'carte') {
    const outcome = DEMO_TEST_CARDS[String(req.body.testCard || '')];
    if (!outcome) return res.status(400).json({ error: 'Mode démo : utilisez une des cartes de test affichées.' });
    if (outcome === 'declined') return res.status(402).json({ error: 'Paiement refusé par la banque (carte de test de refus). Essayez une autre carte.' });
  }
  const owned = await pool.query(
    'SELECT id, status, reservation_id, expires_at FROM checkout_holds WHERE id = $1 AND user_id = $2',
    [Number(req.params.id), req.user.id],
  );
  const hold = owned.rows[0];
  if (!hold) return res.status(404).json({ error: 'Paiement introuvable.' });
  if (hold.status === 'paid') return res.json({ status: 'paid', reservationId: hold.reservation_id });
  if (hold.status !== 'pending' || new Date(hold.expires_at) <= new Date()) {
    return res.status(409).json({ error: 'Le délai de paiement est dépassé. Choisissez à nouveau votre siège.' });
  }
  const claimed = await claimHold(hold.id, method);
  if (claimed.status === 'conflict') {
    await pool.query("UPDATE checkout_holds SET status = 'refunded', updated_at = NOW() WHERE id = $1", [hold.id]);
    return res.status(409).json({
      error: claimed.reason === 'limit'
        ? `${LIMIT_REACHED_MESSAGE} Aucun montant n’a été débité.`
        : claimed.reason === 'trip'
          ? 'Ce trajet vient d’être annulé. Aucun montant n’a été débité.'
          : 'Ce siège vient d’être attribué à un autre passager. Aucun montant n’a été débité.',
    });
  }
  res.json(claimed);
});

// Called when the passenger leaves the payment page without paying: frees the seat.
app.delete('/api/checkout/holds/:id', requireAuth, async (req, res) => {
  const owned = await pool.query(
    "SELECT id, payment_id FROM checkout_holds WHERE id = $1 AND user_id = $2 AND status = 'pending'",
    [Number(req.params.id), req.user.id],
  );
  const hold = owned.rows[0];
  if (!hold) return res.json({ ok: true, released: false });
  // Never release a seat that was in fact paid for.
  if (hold.payment_id && paymentProvider === 'flouci' && flouciConfigured) {
    const outcome = await finalizeHold(hold.id);
    if (outcome.status === 'paid') return res.json({ ok: true, released: false, reservationId: outcome.reservationId });
  }
  await pool.query(
    "UPDATE checkout_holds SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND status = 'pending'",
    [hold.id],
  );
  res.json({ ok: true, released: true });
});

// Flouci webhook (version 2, signed). Only used when FLOUCI_WEBHOOK_URL is set.
app.post('/api/payments/flouci/webhook', express.raw({ type: '*/*' }), async (req, res) => {
  if (!flouciConfigured) return res.status(503).send('Flouci not configured');
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const parts = Object.fromEntries(String(req.headers['x-flouci-signature'] || '').split(',').map((part) => {
    const index = part.indexOf('=');
    return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }));
  const timestamp = Number(parts.t);
  if (!parts.v1 || !Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) {
    return res.status(400).send('Invalid signature');
  }
  const expected = Buffer.from(crypto.createHmac('sha256', flouciPrivateKey).update(`${parts.t}.${raw}`).digest('hex'), 'hex');
  const received = Buffer.from(parts.v1, 'hex');
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    return res.status(400).send('Invalid signature');
  }
  let event;
  try { event = JSON.parse(raw); } catch { return res.status(400).send('Invalid JSON'); }
  try {
    const hold = await pool.query('SELECT id FROM checkout_holds WHERE payment_id = $1', [String(event.payment_id || '')]);
    if (hold.rows[0]) await finalizeHold(hold.rows[0].id); // re-checks the status with Flouci
    res.json({ received: true });
  } catch (error) {
    console.error('Webhook Flouci en échec :', error);
    res.status(500).send('Webhook handler failed'); // Flouci retries later.
  }
});

app.get('/api/reservations/:id', requireAuth, async (req, res) => {
  const result = await pool.query(
    `SELECT r.*, u.full_name, u.email, u.role, u.phone, u.created_at AS user_created_at
     FROM reservations r
     JOIN users u ON u.id = r.user_id
     WHERE r.id = $1 AND ($2 = 'admin' OR r.user_id = $3)`,
    [positiveId(req.params.id), req.user.role, req.user.id],
  );
  const row = result.rows[0];
  if (!row) return res.status(404).json({ error: 'Réservation introuvable.' });
  const tripResult = await pool.query(`${tripSelect} WHERE t.id = $1`, [row.trip_id]);
  const trip = await tripDto(tripResult.rows[0]);
  const reservation = {
      id: row.id,
      reference: row.reference,
      seatNumber: row.seat_number,
      paymentMethod: row.payment_method,
      amount: money(row.amount),
      status: row.status,
      validatedAt: row.validated_at ? row.validated_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      trip,
      user: {
        id: row.user_id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        phone: row.phone,
        createdAt: row.user_created_at.toISOString(),
      },
  };
  reservation.ticketToken = ticketToken(reservation);
  res.json({ reservation });
});

app.patch('/api/reservations/:id', requireAuth, async (req, res) => {
  const reservationId = Number(req.params.id);
  const tripId = Number(req.body.tripId);
  const seatNumber = Number(req.body.seatNumber);
  if (!Number.isInteger(reservationId) || !Number.isInteger(tripId) || !Number.isInteger(seatNumber) || seatNumber < 1) {
    return res.status(400).json({ error: 'Date, trajet et siège requis.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const reservationResult = await client.query(
      `SELECT r.id, r.status, r.user_id, r.validated_at, r.amount, t.status AS trip_status, t.depart_at, t.arrive_at,
              t.departure, t.destination, b.capacity
       FROM reservations r
       JOIN trips t ON t.id = r.trip_id
       LEFT JOIN buses b ON b.id = t.bus_id
       WHERE r.id = $1
       FOR UPDATE OF r`,
      [reservationId],
    );
    const current = reservationResult.rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Réservation introuvable.' });
    }
    if (req.user.role !== 'admin' && current.user_id !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Vous ne pouvez modifier que votre propre réservation.' });
    }
    if (current.status !== 'confirmee') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Une réservation annulée ne peut pas être modifiée.' });
    }
    if (current.validated_at) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Ce billet a déjà été validé à bord : il ne peut plus être modifié.' });
    }
    if (effectiveTripStatus({ status: current.trip_status, depart_at: current.depart_at, arrive_at: current.arrive_at }) !== 'planifie') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Ce trajet est déjà parti ou annulé : la réservation ne peut plus être modifiée.' });
    }

    await client.query('SELECT pg_advisory_xact_lock(3, $1)', [tripId]);
    const tripResult = await client.query(
      `SELECT t.id, t.status, t.depart_at, t.arrive_at, t.departure, t.destination, t.price, b.capacity
       FROM trips t
       LEFT JOIN buses b ON b.id = t.bus_id
       WHERE t.id = $1
       FOR UPDATE OF t`,
      [tripId],
    );
    const trip = tripResult.rows[0];
    if (!trip) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Trajet introuvable.' });
    }
    if (trip.departure !== current.departure || trip.destination !== current.destination) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Seuls les autres horaires du même itinéraire sont proposés.' });
    }
    if (current.amount !== null && Number(trip.price) > Number(current.amount)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Ce départ est plus cher que votre billet : annulez puis réservez-le à son tarif.' });
    }
    const effectiveStatus = effectiveTripStatus(trip);
    if (effectiveStatus !== 'planifie') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: effectiveStatus === 'annule'
          ? 'Ce trajet est annulé.'
          : effectiveStatus === 'en_cours'
            ? 'Ce trajet est déjà en cours.'
            : 'Ce trajet est terminé.',
      });
    }
    if (!trip.capacity) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Aucun véhicule n’est assigné à ce trajet.' });
    }
    if (seatNumber > trip.capacity) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Le siège doit être compris entre 1 et ${trip.capacity}.` });
    }

    const occupiedResult = await client.query(
      `SELECT id FROM reservations
       WHERE trip_id = $1
         AND seat_number = $2
         AND status = 'confirmee'
         AND id <> $3
       UNION ALL
       SELECT id FROM checkout_holds
       WHERE trip_id = $1 AND seat_number = $2 AND ${ACTIVE_HOLD}
       LIMIT 1`,
      [tripId, seatNumber, reservationId],
    );
    if (occupiedResult.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Ce siège vient d’être réservé.' });
    }
    if (await countUserReservations(client, current.user_id, tripId, reservationId) >= MAX_RESERVATIONS_PER_TRIP) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: LIMIT_REACHED_MESSAGE });
    }

    const updated = await client.query(
      `UPDATE reservations
       SET trip_id = $1, seat_number = $2, updated_at = NOW(), validated_at = NULL
       WHERE id = $3
       RETURNING id`,
      [tripId, seatNumber, reservationId],
    );
    await client.query('COMMIT');
    res.json({ reservation: { id: updated.rows[0].id } });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Ce siège vient d’être réservé.' });
    }
    throw error;
  } finally {
    client.release();
  }
});

/**
 * Gives the money back for a ticket the passenger cancelled. Returns 'refunded', 'demo' (demo mode:
 * nothing was charged), 'refund_pending' (Flouci refused or could not be reached: refund it by hand
 * from the Flouci dashboard) or 'none' (the ticket was not paid online).
 */
async function refundCancelledReservation(reservationId, paymentRef) {
  if (!paymentRef) return 'none';
  const claimed = await pool.query(
    "UPDATE checkout_holds SET status = 'refund_pending', updated_at = NOW() WHERE payment_id = $1 AND status = 'paid' RETURNING id",
    [paymentRef],
  );
  const hold = claimed.rows[0];
  if (!hold) return 'none';
  if (paymentRef.startsWith('demo_')) {
    await pool.query("UPDATE checkout_holds SET status = 'refunded', updated_at = NOW() WHERE id = $1", [hold.id]);
    return 'demo';
  }
  if (!flouciConfigured) {
    console.error(`Réservation ${reservationId} annulée : remboursement Flouci à faire à la main (clés Flouci absentes).`);
    return 'refund_pending';
  }
  return refundFlouciPayment(hold.id, paymentRef);
}

app.delete('/api/reservations/:id', requireAuth, async (req, res) => {
  const reservationId = positiveId(req.params.id);
  if (!reservationId) return res.status(404).json({ error: 'Réservation introuvable.' });
  const found = await pool.query(
    `SELECT r.validated_at, r.payment_ref, t.status, t.depart_at, t.arrive_at
       FROM reservations r JOIN trips t ON t.id = r.trip_id
      WHERE r.id = $1 AND r.user_id = $2 AND r.status = 'confirmee'`,
    [reservationId, req.user.id],
  );
  if (!found.rows[0]) return res.status(404).json({ error: 'Réservation introuvable.' });
  if (found.rows[0].validated_at) {
    return res.status(409).json({ error: 'Ce billet a déjà été validé à bord : il ne peut plus être annulé.' });
  }
  const tripState = effectiveTripStatus(found.rows[0]);
  if (tripState === 'en_cours' || tripState === 'termine') {
    return res.status(409).json({ error: 'Ce trajet est déjà parti : la réservation ne peut plus être annulée.' });
  }
  const result = await pool.query(
    `UPDATE reservations SET status = 'annulee', updated_at = NOW()
     WHERE id = $1 AND user_id = $2 AND status = 'confirmee' AND validated_at IS NULL RETURNING id`,
    [reservationId, req.user.id],
  );
  if (!result.rows[0]) return res.status(404).json({ error: 'Réservation introuvable.' });
  const refund = await refundCancelledReservation(result.rows[0].id, found.rows[0].payment_ref);
  res.json({ reservation: { id: result.rows[0].id, status: 'annulee' }, refund });
});

function busDto(row) {
  return {
    id: row.id, registration: row.registration, brand: row.brand, model: row.model,
    capacity: row.capacity, seatColumns: row.seat_columns, aisleAfter: row.aisle_after,
    status: row.status, createdAt: row.created_at.toISOString(),
  };
}

app.get('/api/admin/buses', requireAuth, requireRoles('admin'), async (_req, res) => {
  const result = await pool.query('SELECT * FROM buses ORDER BY registration');
  res.json({ buses: result.rows.map(busDto) });
});

app.post('/api/admin/buses', requireAuth, requireRoles('admin'), async (req, res) => {
  const b = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO buses(registration, brand, model, capacity, seat_columns, aisle_after, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [String(b.registration).toUpperCase(), b.brand, b.model, b.capacity, b.seatColumns || null, b.aisleAfter || null, b.status || 'disponible'],
    );
    res.status(201).json({ bus: busDto(result.rows[0]) });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Cette immatriculation existe déjà.' });
    throw error;
  }
});

function adminIdParam(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function trimmedText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

const BUS_STATUSES = ['disponible', 'en_service', 'maintenance'];

/** Merges a (possibly partial) bus payload into the current row; an absent field keeps its value. */
function busUpdateValues(body, current) {
  const pick = (key, column) => (body[key] === undefined ? current[column] : body[key]);
  const registration = trimmedText(pick('registration', 'registration')).toUpperCase();
  const brand = trimmedText(pick('brand', 'brand'));
  const model = trimmedText(pick('model', 'model'));
  const capacity = Number(pick('capacity', 'capacity'));
  const columnsInput = pick('seatColumns', 'seat_columns');
  const seatColumns = columnsInput === null || columnsInput === '' || columnsInput === 0 ? null : Number(columnsInput);
  const aisleInput = seatColumns ? pick('aisleAfter', 'aisle_after') : null;
  const aisleAfter = aisleInput === null || aisleInput === '' || aisleInput === 0 ? null : Number(aisleInput);
  const status = pick('status', 'status');

  if (!registration || !brand || !model) return { error: 'Immatriculation, marque et modèle requis.' };
  if (registration.length > 40 || brand.length > 80 || model.length > 80) return { error: 'Un des champs est trop long.' };
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 200) return { error: 'La capacité doit être comprise entre 1 et 200 sièges.' };
  if (seatColumns !== null && (!Number.isInteger(seatColumns) || seatColumns < 1 || seatColumns > 6)) {
    return { error: 'Le nombre de sièges par rangée doit être compris entre 1 et 6.' };
  }
  if (aisleAfter !== null && (!Number.isInteger(aisleAfter) || aisleAfter < 1 || aisleAfter >= seatColumns)) {
    return { error: `L'allée doit se trouver après un siège compris entre 1 et ${Math.max(1, seatColumns - 1)}.` };
  }
  if (!BUS_STATUSES.includes(status)) return { error: 'Statut de véhicule invalide.' };
  return { values: [registration, brand, model, capacity, seatColumns, aisleAfter, status] };
}

app.patch('/api/admin/buses/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = adminIdParam(req);
  if (!id) return res.status(404).json({ error: 'Véhicule introuvable.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT * FROM buses WHERE id = $1 FOR UPDATE', [id]);
    const current = found.rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Véhicule introuvable.' });
    }
    const update = busUpdateValues(req.body || {}, current);
    if (update.error) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: update.error });
    }
    const capacity = update.values[3];
    if (capacity < current.capacity) {
      // Seats already sold or being paid for on upcoming trips of this bus must still exist.
      const taken = await client.query(
        `SELECT MAX(seat_number) AS max_seat FROM (
           SELECT r.seat_number FROM reservations r JOIN trips t ON t.id = r.trip_id
            WHERE t.bus_id = $1 AND t.status IN ('planifie', 'en_cours') AND r.status = 'confirmee'
           UNION ALL
           SELECT h.seat_number FROM checkout_holds h JOIN trips t ON t.id = h.trip_id
            WHERE t.bus_id = $1 AND t.status IN ('planifie', 'en_cours') AND h.status = 'pending' AND h.expires_at > NOW()
         ) seats`,
        [id],
      );
      const maxSeat = taken.rows[0].max_seat;
      if (maxSeat && maxSeat > capacity) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: `Le siège ${maxSeat} est déjà réservé sur un trajet à venir de ce véhicule : la capacité ne peut pas descendre sous ${maxSeat}.` });
      }
    }
    const result = await client.query(
      `UPDATE buses
          SET registration = $2, brand = $3, model = $4, capacity = $5, seat_columns = $6, aisle_after = $7, status = $8
        WHERE id = $1 RETURNING *`,
      [id, ...update.values],
    );
    await client.query('COMMIT');
    res.json({ bus: busDto(result.rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return res.status(409).json({ error: 'Cette immatriculation existe déjà.' });
    throw error;
  } finally {
    client.release();
  }
});

// Refused while the bus is assigned to an upcoming trip with tickets sold. Otherwise, trips that
// used the bus are kept (with their reservations) and simply lose their vehicle.
app.delete('/api/admin/buses/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = adminIdParam(req);
  if (!id) return res.status(404).json({ error: 'Véhicule introuvable.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(1, $1)', [id]); // same lock as assigning this bus to a trip
    const booked = await client.query(
      `SELECT t.departure, t.destination, t.depart_at
         FROM trips t
        WHERE t.bus_id = $1 AND t.status <> 'annule'
          AND COALESCE(t.arrive_at, t.depart_at + INTERVAL '2 hours') > NOW()
          AND (EXISTS (SELECT 1 FROM reservations r WHERE r.trip_id = t.id AND r.status = 'confirmee')
               OR EXISTS (SELECT 1 FROM checkout_holds h WHERE h.trip_id = t.id AND h.status = 'pending' AND h.expires_at > NOW()))
        ORDER BY t.depart_at`,
      [id],
    );
    if (booked.rows.length) {
      await client.query('ROLLBACK');
      const next = booked.rows[0];
      const when = next.depart_at.toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return res.status(409).json({
        error: `Des passagers ont un billet sur ${booked.rows.length} trajet(s) à venir avec ce véhicule (prochain : ${next.departure} → ${next.destination} le ${when}). Affectez d'abord un autre véhicule à ces trajets.`,
      });
    }
    // trips.bus_id is ON DELETE SET NULL; clearing it explicitly keeps that true on any database.
    await client.query('UPDATE trips SET bus_id = NULL WHERE bus_id = $1', [id]);
    const deleted = await client.query('DELETE FROM buses WHERE id = $1 RETURNING id', [id]);
    if (!deleted.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Véhicule introuvable.' });
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
});

function driverDto(row) {
  return {
    id: row.id, fullName: row.full_name, licenseNumber: row.license_number, phone: row.phone,
    status: row.status, createdAt: row.created_at.toISOString(),
    badgeIssuedAt: row.login_badge_issued_at ? row.login_badge_issued_at.toISOString() : null,
  };
}

app.get('/api/admin/drivers', requireAuth, requireRoles('admin'), async (_req, res) => {
  const result = await pool.query(
    `SELECT d.*, u.login_badge_issued_at
       FROM drivers d
       LEFT JOIN users u ON u.id = d.user_id AND u.login_badge_nonce IS NOT NULL
      ORDER BY d.full_name`,
  );
  res.json({ drivers: result.rows.map(driverDto) });
});

function driverIdParam(req) {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// The current login badge of a driver, so the administration can show or print it again.
app.get('/api/admin/drivers/:id/badge', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = driverIdParam(req);
  if (!id) return res.status(404).json({ error: 'Chauffeur introuvable.' });
  const result = await pool.query(
    `SELECT d.id, u.id AS user_id, u.login_badge_nonce, u.login_badge_issued_at
       FROM drivers d
       LEFT JOIN users u ON u.id = d.user_id AND u.role = 'chauffeur'
      WHERE d.id = $1`,
    [id],
  );
  const row = result.rows[0];
  if (!row) return res.status(404).json({ error: 'Chauffeur introuvable.' });
  if (!row.login_badge_nonce) return res.json({ badge: null });
  res.json({ badge: { code: badgeCode(row.user_id, row.login_badge_nonce), issuedAt: row.login_badge_issued_at.toISOString() } });
});

// Issues a new login badge: creates the driver's account on first use, and makes any older badge useless.
app.post('/api/admin/drivers/:id/badge', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = driverIdParam(req);
  if (!id) return res.status(404).json({ error: 'Chauffeur introuvable.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT * FROM drivers WHERE id = $1 FOR UPDATE', [id]);
    const driver = found.rows[0];
    if (!driver) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Chauffeur introuvable.' });
    }
    const nonce = crypto.randomBytes(24).toString('base64url');
    let account = null;
    if (driver.user_id) {
      const updated = await client.query(
        `UPDATE users
            SET full_name = $2, phone = COALESCE($3, phone), login_badge_nonce = $4, login_badge_issued_at = NOW()
          WHERE id = $1 AND role = 'chauffeur'
          RETURNING id, login_badge_issued_at`,
        [driver.user_id, driver.full_name, driver.phone, nonce],
      );
      account = updated.rows[0] || null;
    }
    if (!account) {
      // No password can open this account: its only way in is the badge.
      const created = await client.query(
        `INSERT INTO users(full_name, email, password_hash, role, phone, login_badge_nonce, login_badge_issued_at)
         VALUES ($1, NULL, $2, 'chauffeur', $3, $4, NOW())
         RETURNING id, login_badge_issued_at`,
        [driver.full_name, hashPassword(crypto.randomBytes(32).toString('hex')), driver.phone, nonce],
      );
      account = created.rows[0];
      await client.query('UPDATE drivers SET user_id = $1 WHERE id = $2', [account.id, driver.id]);
    }
    await client.query('COMMIT');
    res.status(201).json({ badge: { code: badgeCode(account.id, nonce), issuedAt: account.login_badge_issued_at.toISOString() } });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
});

// Revokes the driver's badge: it stops working and the driver is signed out everywhere.
app.delete('/api/admin/drivers/:id/badge', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = driverIdParam(req);
  if (!id) return res.status(404).json({ error: 'Chauffeur introuvable.' });
  const found = await pool.query('SELECT user_id FROM drivers WHERE id = $1', [id]);
  if (!found.rows[0]) return res.status(404).json({ error: 'Chauffeur introuvable.' });
  if (found.rows[0].user_id) {
    await pool.query(
      `UPDATE users SET login_badge_nonce = NULL, login_badge_issued_at = NULL WHERE id = $1 AND role = 'chauffeur'`,
      [found.rows[0].user_id],
    );
  }
  res.json({ ok: true });
});

app.post('/api/admin/drivers', requireAuth, requireRoles('admin'), async (req, res) => {
  const d = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO drivers(full_name, license_number, phone, status)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [d.fullName, d.licenseNumber, d.phone || null, d.status || 'disponible'],
    );
    res.status(201).json({ driver: driverDto(result.rows[0]) });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Ce permis existe déjà.' });
    throw error;
  }
});

const DRIVER_STATUSES = ['disponible', 'en_service', 'inactif'];

/** Merges a (possibly partial) driver payload into the current row; an absent field keeps its value. */
function driverUpdateValues(body, current) {
  const fullName = trimmedText(body.fullName === undefined ? current.full_name : body.fullName);
  const licenseNumber = trimmedText(body.licenseNumber === undefined ? current.license_number : body.licenseNumber);
  const phone = trimmedText(body.phone === undefined ? current.phone : body.phone) || null;
  const status = body.status === undefined ? current.status : body.status;
  if (!fullName || !licenseNumber) return { error: 'Nom complet et numéro de permis requis.' };
  if (fullName.length > 160 || licenseNumber.length > 60 || (phone && phone.length > 40)) return { error: 'Un des champs est trop long.' };
  if (!DRIVER_STATUSES.includes(status)) return { error: 'Statut de chauffeur invalide.' };
  return { fullName, licenseNumber, phone, status };
}

app.patch('/api/admin/drivers/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = driverIdParam(req);
  if (!id) return res.status(404).json({ error: 'Chauffeur introuvable.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT * FROM drivers WHERE id = $1 FOR UPDATE', [id]);
    const current = found.rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Chauffeur introuvable.' });
    }
    const update = driverUpdateValues(req.body || {}, current);
    if (update.error) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: update.error });
    }
    await client.query(
      'UPDATE drivers SET full_name = $2, license_number = $3, phone = $4, status = $5 WHERE id = $1',
      [id, update.fullName, update.licenseNumber, update.phone, update.status],
    );
    if (current.user_id) {
      // The driver's badge account carries the same name and phone as the driver record.
      await client.query(
        `UPDATE users SET full_name = $2, phone = $3 WHERE id = $1 AND role = 'chauffeur'`,
        [current.user_id, update.fullName, update.phone],
      );
    }
    const result = await client.query(
      `SELECT d.*, u.login_badge_issued_at
         FROM drivers d
         LEFT JOIN users u ON u.id = d.user_id AND u.login_badge_nonce IS NOT NULL
        WHERE d.id = $1`,
      [id],
    );
    await client.query('COMMIT');
    res.json({ driver: driverDto(result.rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return res.status(409).json({ error: 'Ce permis existe déjà.' });
    throw error;
  } finally {
    client.release();
  }
});

// Deleting a driver revokes their badge first (so they can no longer log in and every open
// session closes); their trips keep their history without a driver. The account itself is kept.
app.delete('/api/admin/drivers/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = driverIdParam(req);
  if (!id) return res.status(404).json({ error: 'Chauffeur introuvable.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT user_id FROM drivers WHERE id = $1 FOR UPDATE', [id]);
    const driver = found.rows[0];
    if (!driver) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Chauffeur introuvable.' });
    }
    if (driver.user_id) {
      await client.query(
        `UPDATE users SET login_badge_nonce = NULL, login_badge_issued_at = NULL WHERE id = $1 AND role = 'chauffeur'`,
        [driver.user_id],
      );
    }
    // trips.driver_id is ON DELETE SET NULL; clearing it explicitly keeps that true on any database.
    await client.query('UPDATE trips SET driver_id = NULL WHERE driver_id = $1', [id]);
    await client.query('DELETE FROM drivers WHERE id = $1', [id]);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
});

app.get('/api/admin/trips', requireAuth, requireRoles('admin'), async (_req, res) => {
  await syncTripStatuses(pool);
  const result = await pool.query(`${tripSelect} ORDER BY t.depart_at`);
  res.json({ trips: await Promise.all(result.rows.map(tripDto)) });
});

function validateTripPayload(t) {
  if (!t.departure || !String(t.departure).trim() || !t.destination || !String(t.destination).trim() || !t.departAt) {
    return { error: 'Départ, destination et date de départ requis.' };
  }
  if (!['planifie', 'en_cours', 'termine', 'annule'].includes(t.status)) {
    return { error: 'Statut de trajet invalide.' };
  }

  const departAt = new Date(t.departAt);
  const arriveAt = t.arriveAt ? new Date(t.arriveAt) : null;
  if (Number.isNaN(departAt.getTime()) || (arriveAt && Number.isNaN(arriveAt.getTime()))) {
    return { error: 'Date ou heure invalide.' };
  }
  if (arriveAt && arriveAt <= departAt) {
    return { error: "L'heure d'arrivée doit être postérieure à l'heure de départ." };
  }
  const price = Number(t.price);
  if (!Number.isFinite(price) || price <= 0 || price > MAX_TRIP_PRICE) {
    return { error: `Le prix doit être compris entre 0,001 et ${MAX_TRIP_PRICE} DT.` };
  }
  const status = t.status === 'annule'
    ? 'annule'
    : effectiveTripStatus({ status: 'planifie', depart_at: departAt, arrive_at: arriveAt });

  return {
    values: [
      String(t.departure).trim(),
      String(t.destination).trim(),
      departAt.toISOString(),
      arriveAt ? arriveAt.toISOString() : null,
      t.busId ? Number(t.busId) : null,
      t.driverId ? Number(t.driverId) : null,
      status,
      Math.round(price * 1000) / 1000,
    ],
  };
}

async function findTripResourceConflict(db, values, excludedTripId) {
  const [, , departAt, arriveAt, busId, driverId, status] = values;
  if (status === 'termine' || status === 'annule') return null;

  const candidateEnd = arriveAt || new Date(new Date(departAt).getTime() + 2 * 60 * 60 * 1000).toISOString();
  if (busId) {
    await db.query('SELECT pg_advisory_xact_lock(1, $1)', [busId]);
    const busConflict = await db.query(
      `SELECT t.id, t.departure, t.destination
       FROM trips t
       WHERE t.id <> COALESCE($1, -1)
         AND t.status <> 'annule'
         AND COALESCE(t.arrive_at, t.depart_at + INTERVAL '2 hours') >= NOW()
         AND t.bus_id = $2
         AND $3::timestamptz < COALESCE(t.arrive_at, t.depart_at + INTERVAL '2 hours')
         AND COALESCE($4::timestamptz, $3::timestamptz + INTERVAL '2 hours') > t.depart_at
       LIMIT 1`,
      [excludedTripId, busId, departAt, arriveAt || candidateEnd],
    );
    if (busConflict.rows[0]) {
      return `Ce véhicule est déjà affecté au trajet ${busConflict.rows[0].departure} → ${busConflict.rows[0].destination} sur cette plage horaire.`;
    }
  }

  if (driverId) {
    await db.query('SELECT pg_advisory_xact_lock(2, $1)', [driverId]);
    const driverConflict = await db.query(
      `SELECT t.id, t.departure, t.destination
       FROM trips t
       WHERE t.id <> COALESCE($1, -1)
         AND t.status <> 'annule'
         AND COALESCE(t.arrive_at, t.depart_at + INTERVAL '2 hours') >= NOW()
         AND t.driver_id = $2
         AND $3::timestamptz < COALESCE(t.arrive_at, t.depart_at + INTERVAL '2 hours')
         AND COALESCE($4::timestamptz, $3::timestamptz + INTERVAL '2 hours') > t.depart_at
       LIMIT 1`,
      [excludedTripId, driverId, departAt, arriveAt || candidateEnd],
    );
    if (driverConflict.rows[0]) {
      return `Ce chauffeur est déjà affecté au trajet ${driverConflict.rows[0].departure} → ${driverConflict.rows[0].destination} sur cette plage horaire.`;
    }
  }
  return null;
}

// ---- Daily departures: every route runs DAILY_DEPARTURES times a day, DEPARTURE_SPACING_HOURS apart.
const DAILY_DEPARTURES = 3;
const DEPARTURE_SPACING_HOURS = 4;
const FIRST_DEPARTURE_HOUR = 5;  // local time (Africa/Tunis)
const LAST_DEPARTURE_HOUR = 21;
const tunisDayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis', year: 'numeric', month: '2-digit', day: '2-digit' });
const tunisHourFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Tunis', hour: '2-digit', hourCycle: 'h23' });
const tunisDay = (date) => tunisDayFormat.format(date);
const tunisHour = (date) => Number(tunisHourFormat.format(date));

/**
 * Picks `needed` new departure times on the same local day as `anchor`, spaced like
 * 08:00 / 12:00 / 16:00, kept inside opening hours, in the future, and at least 90 minutes
 * away from the departures that already exist.
 */
function plannedDepartureTimes(anchor, existing, needed) {
  if (needed <= 0) return [];
  const step = DEPARTURE_SPACING_HOURS * 60 * 60 * 1000;
  const day = tunisDay(anchor);
  const usable = (date) => tunisDay(date) === day
    && tunisHour(date) >= FIRST_DEPARTURE_HOUR && tunisHour(date) <= LAST_DEPARTURE_HOUR
    && date.getTime() > Date.now() + 30 * 60 * 1000
    && existing.every((other) => Math.abs(other.getTime() - date.getTime()) >= 90 * 60 * 1000);
  // Prefer later departures, then shift earlier for trips that already leave late in the day.
  for (const offsets of [[1, 2], [-1, 1], [-2, -1], [1, 2, -1, -2]]) {
    const times = offsets.map((k) => new Date(anchor.getTime() + k * step)).filter(usable);
    if (times.length >= needed) return times.slice(0, needed).sort((a, b) => a - b);
  }
  return [];
}

/** First bus or driver that is free over the given slot, preferring the one passed first. */
async function findFreeResource(db, kind, preferredId, slotValues) {
  const table = kind === 'bus' ? 'buses' : 'drivers';
  const unavailable = kind === 'bus' ? 'maintenance' : 'inactif';
  const candidates = await db.query(`SELECT id FROM ${table} WHERE status::text <> $1 ORDER BY id`, [unavailable]);
  const ids = [preferredId, ...candidates.rows.map((row) => row.id).filter((id) => id !== preferredId)].filter(Boolean);
  for (const id of ids) {
    const values = [...slotValues];
    values[4] = kind === 'bus' ? id : null;
    values[5] = kind === 'driver' ? id : null;
    if (!(await findTripResourceConflict(db, values, null))) return id;
  }
  return null;
}

/** Creates one extra departure of `base` (a trips row) leaving at `departAt`. */
async function createExtraDeparture(db, base, departAt) {
  const baseStart = new Date(base.depart_at);
  const duration = base.arrive_at ? new Date(base.arrive_at).getTime() - baseStart.getTime() : null;
  const arriveAt = duration ? new Date(departAt.getTime() + duration) : null;
  const slot = [base.departure, base.destination, departAt.toISOString(), arriveAt ? arriveAt.toISOString() : null, null, null, 'planifie', money(base.price)];
  const busId = await findFreeResource(db, 'bus', base.bus_id, slot);
  const driverId = await findFreeResource(db, 'driver', base.driver_id, slot);
  slot[4] = busId;
  slot[5] = driverId;
  const inserted = await db.query(
    `INSERT INTO trips(departure,destination,depart_at,arrive_at,bus_id,driver_id,status,price)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    slot,
  );
  return { id: inserted.rows[0].id, missingBus: !busId, missingDriver: !driverId };
}

app.post('/api/admin/trips', requireAuth, requireRoles('admin'), async (req, res) => {
  const t = req.body;
  const valid = validateTripPayload(t);
  if (valid.error) return res.status(400).json({ error: valid.error });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const conflict = await findTripResourceConflict(client, valid.values, null);
    if (conflict) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: conflict });
    }
    const result = await client.query(
      `INSERT INTO trips(departure,destination,depart_at,arrive_at,bus_id,driver_id,status,price)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      valid.values,
    );
    const extras = [];
    if (t.extraDepartures && valid.values[6] === 'planifie') {
      const base = result.rows[0];
      const times = plannedDepartureTimes(new Date(base.depart_at), [new Date(base.depart_at)], DAILY_DEPARTURES - 1);
      for (const time of times) extras.push(await createExtraDeparture(client, base, time));
    }
    await client.query('COMMIT');
    const trip = await pool.query(`${tripSelect} WHERE t.id = $1`, [result.rows[0].id]);
    res.status(201).json({
      trip: await tripDto(trip.rows[0]),
      extraDepartures: extras.length,
      incompleteDepartures: extras.filter((item) => item.missingBus || item.missingDriver).length,
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23503') return res.status(400).json({ error: 'Véhicule ou chauffeur introuvable.' });
    throw error;
  } finally {
    client.release();
  }
});

app.post('/api/admin/trips/fill-departures', requireAuth, requireRoles('admin'), async (_req, res) => {
  await syncTripStatuses(pool);
  const upcoming = await pool.query(
    "SELECT * FROM trips WHERE status = 'planifie' AND depart_at > NOW() ORDER BY depart_at",
  );
  const groups = new Map();
  for (const row of upcoming.rows) {
    const key = `${row.departure}|${row.destination}|${tunisDay(new Date(row.depart_at))}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const client = await pool.connect();
  const created = [];
  try {
    await client.query('BEGIN');
    for (const rows of groups.values()) {
      if (rows.length >= DAILY_DEPARTURES) continue;
      const existing = rows.map((row) => new Date(row.depart_at));
      const times = plannedDepartureTimes(existing[0], existing, DAILY_DEPARTURES - rows.length);
      for (const time of times) created.push(await createExtraDeparture(client, rows[0], time));
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  res.json({
    created: created.length,
    incomplete: created.filter((item) => item.missingBus || item.missingDriver).length,
  });
});

/**
 * Cancels the unused tickets of a trip being cancelled, inside the caller's transaction.
 * Tickets already validated on board stay as they are. Returns the tickets to refund after COMMIT.
 */
async function cancelTripTickets(db, tripId) {
  await db.query('SELECT pg_advisory_xact_lock(3, $1)', [tripId]); // no payment can turn into a ticket meanwhile
  const result = await db.query(
    `UPDATE reservations SET status = 'annulee', updated_at = NOW()
      WHERE trip_id = $1 AND status = 'confirmee' AND validated_at IS NULL
      RETURNING id, payment_ref`,
    [tripId],
  );
  return result.rows;
}

/** Refunds the tickets of a cancelled trip and sums up what happened. */
async function refundTripTickets(tickets) {
  const outcomes = await Promise.all(tickets.map((ticket) => refundCancelledReservation(ticket.id, ticket.payment_ref).catch((error) => {
    console.error(`Remboursement impossible pour la réservation ${ticket.id} :`, error.message);
    return 'refund_pending';
  })));
  const count = (outcome) => outcomes.filter((item) => item === outcome).length;
  return { cancelled: tickets.length, refunded: count('refunded'), demo: count('demo'), toRefund: count('refund_pending'), notPaidOnline: count('none') };
}

// Cancels a trip: every unused ticket is cancelled and its online payment refunded.
app.post('/api/admin/trips/:id/cancel', requireAuth, requireRoles('admin'), async (req, res) => {
  const tripId = positiveId(req.params.id);
  if (!tripId) return res.status(404).json({ error: 'Trajet introuvable.' });
  const client = await pool.connect();
  let tickets;
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT * FROM trips WHERE id = $1 FOR UPDATE', [tripId]);
    const trip = found.rows[0];
    if (!trip) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Trajet introuvable.' });
    }
    const state = effectiveTripStatus(trip);
    if (state === 'annule' || state === 'termine') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: state === 'annule' ? 'Ce trajet est déjà annulé.' : 'Ce trajet est terminé : il ne peut plus être annulé.' });
    }
    await client.query("UPDATE trips SET status = 'annule' WHERE id = $1", [tripId]);
    tickets = await cancelTripTickets(client, tripId);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  res.json({ ok: true, ...(await refundTripTickets(tickets)) });
});

app.patch('/api/admin/trips/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const tripId = Number(req.params.id);
  const t = req.body;
  if (!Number.isInteger(tripId)) return res.status(400).json({ error: 'Identifiant de trajet invalide.' });
  const valid = validateTripPayload(t);
  if (valid.error) return res.status(400).json({ error: valid.error });

  const client = await pool.connect();
  let cancelledTickets = null;
  try {
    await client.query('BEGIN');
    const before = await client.query('SELECT status FROM trips WHERE id = $1 FOR UPDATE', [tripId]);
    const conflict = await findTripResourceConflict(client, valid.values, tripId);
    if (conflict) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: conflict });
    }
    const [, , , , busId, , status] = valid.values;
    if (status === 'annule' && before.rows[0] && before.rows[0].status !== 'annule') {
      cancelledTickets = await cancelTripTickets(client, tripId);
    }
    if (status === 'planifie' || status === 'en_cours') {
      await client.query('SELECT pg_advisory_xact_lock(3, $1)', [tripId]); // same lock as booking a seat
      const sold = await client.query(
        `SELECT COUNT(*)::int AS count, MAX(seat_number) AS max_seat FROM (
           SELECT seat_number FROM reservations WHERE trip_id = $1 AND status = 'confirmee'
           UNION ALL
           SELECT seat_number FROM checkout_holds WHERE trip_id = $1 AND ${ACTIVE_HOLD}
         ) seats`,
        [tripId],
      );
      const { count, max_seat: maxSeat } = sold.rows[0];
      if (count > 0) {
        if (!busId) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: `${count} siège(s) déjà réservé(s) sur ce trajet : il doit garder un véhicule.` });
        }
        const bus = await client.query('SELECT capacity FROM buses WHERE id = $1', [busId]);
        if (bus.rows[0] && bus.rows[0].capacity < maxSeat) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: `Le siège ${maxSeat} est déjà réservé sur ce trajet : choisissez un véhicule d'au moins ${maxSeat} places.` });
        }
      }
    }
    const result = await client.query(
      `UPDATE trips
       SET departure=$1, destination=$2, depart_at=$3, arrive_at=$4,
           bus_id=$5, driver_id=$6, status=$7, price=$8
       WHERE id=$9 RETURNING id`,
      [...valid.values, tripId],
    );
    if (!result.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Trajet introuvable.' });
    }

    await client.query('COMMIT');
    const cancellation = cancelledTickets ? await refundTripTickets(cancelledTickets) : null;
    const trip = await pool.query(`${tripSelect} WHERE t.id = $1`, [tripId]);
    res.json({ trip: await tripDto(trip.rows[0]), ...(cancellation ? { cancellation } : {}) });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23503') return res.status(400).json({ error: 'Véhicule ou chauffeur introuvable.' });
    throw error;
  } finally {
    client.release();
  }
});

app.delete('/api/admin/trips/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const tripId = Number(req.params.id);
  if (!Number.isInteger(tripId)) return res.status(400).json({ error: 'Identifiant de trajet invalide.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sold = await client.query(
      "SELECT COUNT(*)::int AS count FROM reservations WHERE trip_id = $1 AND status = 'confirmee'",
      [tripId],
    );
    if (sold.rows[0].count > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: `${sold.rows[0].count} billet(s) payé(s) sur ce trajet : utilisez « Annuler le trajet » plutôt que de le supprimer : les passagers sont remboursés et la trace est gardée.`,
      });
    }
    await client.query('DELETE FROM reservations WHERE trip_id = $1', [tripId]);
    const deleted = await client.query('DELETE FROM trips WHERE id = $1 RETURNING id', [tripId]);
    await client.query('COMMIT');
    if (!deleted.rows[0]) return res.status(404).json({ error: 'Trajet introuvable.' });
    res.json({ ok: true });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

app.get('/api/admin/reservations', requireAuth, requireRoles('admin'), async (req, res) => {
  const conditions = [];
  const values = [];
  if (req.query.status === 'confirmee' || req.query.status === 'annulee') {
    values.push(req.query.status);
    conditions.push(`r.status = $${values.length}`);
  }
  if (req.query.search) {
    values.push(`%${String(req.query.search).trim()}%`);
    const index = values.length;
    conditions.push(`(r.reference ILIKE $${index} OR u.full_name ILIKE $${index} OR u.email ILIKE $${index} OR t.departure ILIKE $${index} OR t.destination ILIKE $${index})`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await pool.query(
    `SELECT r.*, u.full_name, u.email, u.role, u.phone, u.created_at AS user_created_at,
            t.id AS trip_id,
            (SELECT h.status FROM checkout_holds h
              WHERE h.payment_id = r.payment_ref AND h.status IN ('refunded', 'refund_pending') LIMIT 1) AS refund_status
     FROM reservations r
     JOIN users u ON u.id = r.user_id
     JOIN trips t ON t.id = r.trip_id
     ${where}
     ORDER BY r.created_at DESC`,
    values,
  );
  const reservations = await Promise.all(result.rows.map(async (row) => {
    const tripResult = await pool.query(`${tripSelect} WHERE t.id = $1`, [row.trip_id]);
    const reservation = {
      id: row.id,
      reference: row.reference,
      seatNumber: row.seat_number,
      paymentMethod: row.payment_method,
      amount: money(row.amount),
      status: row.status,
      validatedAt: row.validated_at ? row.validated_at.toISOString() : null,
      refundStatus: row.refund_status === 'refunded' && String(row.payment_ref).startsWith('demo_') ? 'demo' : row.refund_status,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      trip: await tripDto(tripResult.rows[0]),
      user: {
        id: row.user_id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        phone: row.phone,
        createdAt: row.user_created_at.toISOString(),
      },
    };
    reservation.ticketToken = ticketToken(reservation);
    return reservation;
  }));
  res.json({ reservations });
});

app.post('/api/admin/verify', requireAuth, requireRoles('admin', 'chauffeur'), async (req, res) => {
  const token = String(req.body.token || '');
  const trimmed = token.trim();
  const reference = trimmed.startsWith('TRANSTU:v1|')
    ? trimmed.split('|')[1]
    : trimmed.match(/^RSV-[A-Z0-9]{10,24}$/i)?.[0]?.toUpperCase();
  if (!reference) return res.json({ valid: false, state: 'invalid_format', message: 'Format de billet invalide.' });
  const result = await pool.query(
    `SELECT r.*, u.full_name, u.email, u.role, u.phone, u.created_at AS user_created_at
       FROM reservations r JOIN users u ON u.id = r.user_id
      WHERE upper(r.reference) = upper($1)`,
    [reference],
  );
  const row = result.rows[0];
  if (!row) return res.json({ valid: false, state: 'not_found', message: 'Aucune réservation ne correspond.' });
  const tripResult = await pool.query(`${tripSelect} WHERE t.id = $1`, [row.trip_id]);
  const tripRow = tripResult.rows[0];
  const details = async (validatedAt) => ({
    id: row.id,
    reference: row.reference,
    seatNumber: row.seat_number,
    paymentMethod: row.payment_method,
    amount: money(row.amount),
    status: row.status,
    validatedAt: validatedAt ? validatedAt.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ticketToken: '',
    trip: await tripDto(tripRow),
    user: { id: row.user_id, fullName: row.full_name, email: row.email, role: row.role, phone: null, createdAt: row.user_created_at.toISOString() },
  });
  const refuse = async (state, message) => res.json({ valid: false, state, message, reservation: await details(row.validated_at) });
  if (req.user.role === 'chauffeur') {
    const me = await pool.query('SELECT id FROM drivers WHERE user_id = $1', [req.user.id]);
    if (!me.rows[0] || tripRow.driver_id !== me.rows[0].id) {
      const when = tripRow.depart_at.toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return res.json({
        valid: false,
        state: 'wrong_trip',
        message: `Ce billet est pour le trajet ${tripRow.departure} → ${tripRow.destination} du ${when}, qui ne vous est pas affecté.`,
      });
    }
  }
  if (row.status === 'annulee') return refuse('cancelled', 'Réservation annulée.');
  if (row.validated_at) return refuse('already_used', 'Billet déjà validé.');
  const tripState = effectiveTripStatus(tripRow);
  if (tripState === 'annule') return refuse('trip_cancelled', 'Ce trajet a été annulé : le billet ne permet pas de voyager.');
  if (tripState === 'termine') return refuse('trip_over', 'Ce trajet est terminé : le billet n’est plus valable.');
  // A ticket is valid on the day of its departure (Tunis time) only.
  if (tunisDate(tripRow.depart_at) !== tunisDate(new Date())) {
    return refuse('wrong_day', `Ce billet est valable le ${tripRow.depart_at.toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' })}, pas aujourd’hui.`);
  }
  // Only one scan can win, even when two happen at the same moment.
  const claimed = await pool.query(
    `UPDATE reservations SET validated_at = NOW(), updated_at = NOW()
      WHERE id = $1 AND validated_at IS NULL AND status = 'confirmee' RETURNING validated_at`,
    [row.id],
  );
  if (!claimed.rows[0]) return refuse('already_used', 'Billet déjà validé.');
  res.json({ valid: true, state: 'valid', message: 'Billet valide. Bon voyage !', reservation: await details(claimed.rows[0].validated_at) });
});

app.get('/api/admin/stats', requireAuth, requireRoles('admin'), async (_req, res) => {
  await syncTripStatuses(pool);
  const [reservations, trips, buses, drivers] = await Promise.all([
    pool.query('SELECT * FROM reservations'),
    pool.query('SELECT * FROM trips'),
    pool.query('SELECT * FROM buses'),
    pool.query('SELECT * FROM drivers'),
  ]);
  const confirmed = reservations.rows.filter((row) => row.status === 'confirmee').length;
  const activityMap = new Map();
  for (const row of reservations.rows) {
    const date = row.created_at.toISOString().slice(0, 10);
    const entry = activityMap.get(date) || { date, reservations: 0, cancellations: 0 };
    entry.reservations += 1;
    if (row.status === 'annulee') entry.cancellations += 1;
    activityMap.set(date, entry);
  }
  const activity = [...activityMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  const recentResult = await pool.query(
    `SELECT r.*, u.full_name, u.email, u.role, u.phone, u.created_at AS user_created_at,
            t.id AS trip_id
     FROM reservations r
     JOIN users u ON u.id = r.user_id
     JOIN trips t ON t.id = r.trip_id
     ORDER BY r.created_at DESC
     LIMIT 6`,
  );
  const recentReservations = await Promise.all(recentResult.rows.map(async (row) => {
    const tripResult = await pool.query(`${tripSelect} WHERE t.id = $1`, [row.trip_id]);
    const trip = await tripDto(tripResult.rows[0]);
    const reservation = {
      id: row.id,
      reference: row.reference,
      seatNumber: row.seat_number,
      paymentMethod: row.payment_method,
      amount: money(row.amount),
      status: row.status,
      validatedAt: row.validated_at ? row.validated_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      trip,
      user: {
        id: row.user_id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        phone: row.phone,
        createdAt: row.user_created_at.toISOString(),
      },
    };
    reservation.ticketToken = ticketToken(reservation);
    return reservation;
  }));
  res.json({
    totalReservations: reservations.rows.length,
    confirmedReservations: confirmed,
    cancelledReservations: reservations.rows.length - confirmed,
    cancellationRate: reservations.rows.length
      ? Math.round(((reservations.rows.length - confirmed) / reservations.rows.length) * 1000) / 10
      : 0,
    totalTrips: trips.rows.length,
    upcomingTrips: trips.rows.filter((row) => (
      row.status !== 'annule'
      && row.depart_at >= new Date()
    )).length,
    availableBuses: buses.rows.filter((row) => row.status === 'disponible').length,
    totalBuses: buses.rows.length,
    totalDrivers: drivers.rows.length,
    validatedTickets: reservations.rows.filter((row) => row.validated_at).length,
    recentReservations,
    activity,
  });
});

async function buildReport(req) {
  const from = String(req.query.from || '');
  const to = String(req.query.to || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const error = new Error('Période invalide.');
    error.statusCode = 400;
    throw error;
  }
  const result = await pool.query(
    `SELECT r.*, u.full_name, u.email, u.role, u.phone, u.created_at AS user_created_at,
            t.id AS trip_id
     FROM reservations r
     JOIN users u ON u.id = r.user_id
     JOIN trips t ON t.id = r.trip_id
     WHERE r.created_at >= $1::date
       AND r.created_at < ($2::date + INTERVAL '1 day')
     ORDER BY r.created_at DESC`,
    [from, to],
  );
  const reservations = await Promise.all(result.rows.map(async (row) => {
    const tripResult = await pool.query(`${tripSelect} WHERE t.id = $1`, [row.trip_id]);
    const trip = await tripDto(tripResult.rows[0]);
    return {
      id: row.id,
      reference: row.reference,
      seatNumber: row.seat_number,
      paymentMethod: row.payment_method,
      amount: money(row.amount),
      status: row.status,
      validatedAt: row.validated_at ? row.validated_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      ticketToken: '',
      trip,
      user: {
        id: row.user_id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        phone: row.phone,
        createdAt: row.user_created_at.toISOString(),
      },
    };
  }));
  const tripResult = await pool.query(
    `SELECT t.*,
            b.registration, b.brand, b.model AS bus_model, b.capacity,
            b.seat_columns, b.aisle_after, b.status AS bus_status, b.created_at AS bus_created_at,
            d.full_name AS driver_full_name, d.license_number, d.phone AS driver_phone,
            d.status AS driver_status, d.created_at AS driver_created_at
     FROM trips t
     LEFT JOIN buses b ON b.id = t.bus_id
     LEFT JOIN drivers d ON d.id = t.driver_id
     WHERE t.depart_at >= $1::date
       AND t.depart_at < ($2::date + INTERVAL '1 day')
     ORDER BY t.depart_at`,
    [from, to],
  );
  const trips = await Promise.all(tripResult.rows.map(tripDto));
  const confirmed = reservations.filter((row) => row.status === 'confirmee').length;
  const cancelled = reservations.length - confirmed;
  const seriesMap = new Map();
  for (const row of reservations) {
    const date = row.createdAt.slice(0, 10);
    const entry = seriesMap.get(date) || { date, reservations: 0, cancellations: 0 };
    entry.reservations += 1;
    if (row.status === 'annulee') entry.cancellations += 1;
    seriesMap.set(date, entry);
  }
  const byTripMap = new Map();
  for (const row of reservations) {
    const key = String(row.trip.id);
    const entry = byTripMap.get(key) || {
      id: row.trip.id,
      departure: row.trip.departure,
      destination: row.trip.destination,
      departAt: row.trip.departAt,
      reservations: 0,
      cancellations: 0,
    };
    entry.reservations += 1;
    if (row.status === 'annulee') entry.cancellations += 1;
    byTripMap.set(key, entry);
  }
  for (const row of trips) {
    if (!byTripMap.has(String(row.id))) {
      byTripMap.set(String(row.id), {
        id: row.id,
        departure: row.departure,
        destination: row.destination,
        departAt: row.departAt,
        reservations: 0,
        cancellations: 0,
      });
    }
  }
  return {
    from,
    to,
    totals: {
      reservations: reservations.length,
      confirmed,
      cancelled,
      cancellationRate: reservations.length ? Math.round((cancelled / reservations.length) * 1000) / 10 : 0,
      trips: trips.length,
    },
    series: [...seriesMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    byTrip: [...byTripMap.values()].sort((a, b) => a.departAt.localeCompare(b.departAt)),
    reservations,
  };
}

app.get('/api/admin/reports', requireAuth, requireRoles('admin'), async (req, res, next) => {
  try {
    res.json(await buildReport(req));
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    next(error);
  }
});

function csvCell(value) {
  let text = String(value ?? '');
  // A cell starting with = + - @ would run as a formula in Excel: show it as plain text.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

app.get('/api/admin/reports/export', requireAuth, requireRoles('admin'), async (req, res, next) => {
  try {
    const report = await buildReport(req);
    const headers = ['Référence', 'Passager', 'E-mail', 'Départ', 'Destination', 'Siège', 'Montant (DT)', 'Paiement', 'Statut', 'Créée le'];
    const rows = report.reservations.map((row) => [
      row.reference,
      row.user?.fullName || '',
      row.user?.email || '',
      row.trip.departure,
      row.trip.destination,
      row.seatNumber,
      row.amount === null ? '' : row.amount.toFixed(3),
      PAYMENT_LABELS[row.paymentMethod] || row.paymentMethod || '',
      row.status,
      row.createdAt,
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="rapport-reservations-${report.from}-${report.to}.csv"`);
    res.send(csv);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

ensureSchema()
  .catch((error) => {
    console.error('Migration du moyen de paiement impossible :', error.message);
  })
  .finally(() => {
    app.listen(port, hostIp, () => {
      console.log(`Backend Express démarré sur http://${hostIp}:${port}`);
    });
  });

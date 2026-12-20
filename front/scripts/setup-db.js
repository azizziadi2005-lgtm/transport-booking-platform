const { Pool } = require("pg");
const dns = require("node:dns");
require("dotenv").config({ path: ".env.local" });

dns.setDefaultResultOrder("ipv4first");

function lookupIpv4(hostname, options, callback) {
  if (typeof options === "function") {
    callback = options;
    options = {};
  }
  dns.lookup(hostname, { ...options, family: 4, all: false }, callback);
}

async function hashPassword(password) {
  const crypto = require("node:crypto");
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, value) => error ? reject(error) : resolve(value));
  });
  return `${salt}:${derived.toString("hex")}`;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, lookup: lookupIpv4 });
  try {
    await pool.query(`
      DO $$ BEGIN CREATE TYPE user_role AS ENUM ('client', 'admin', 'chauffeur'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE TYPE bus_status AS ENUM ('disponible', 'en_service', 'maintenance'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE TYPE driver_status AS ENUM ('disponible', 'en_service', 'inactif'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE TYPE trip_status AS ENUM ('planifie', 'en_cours', 'termine', 'annule'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE TYPE reservation_status AS ENUM ('confirmee', 'annulee'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY, full_name VARCHAR(160) NOT NULL,
        email VARCHAR(255) NOT NULL, password_hash TEXT NOT NULL,
        role user_role NOT NULL DEFAULT 'client', phone VARCHAR(40),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email);

      CREATE TABLE IF NOT EXISTS buses (
        id SERIAL PRIMARY KEY, registration VARCHAR(40) NOT NULL,
        brand VARCHAR(80) NOT NULL, model VARCHAR(80) NOT NULL,
        capacity INTEGER NOT NULL, seat_columns INTEGER, aisle_after INTEGER,
        status bus_status NOT NULL DEFAULT 'disponible',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS buses_registration_unique ON buses(registration);

      CREATE TABLE IF NOT EXISTS drivers (
        id SERIAL PRIMARY KEY, full_name VARCHAR(160) NOT NULL,
        license_number VARCHAR(60) NOT NULL, phone VARCHAR(40),
        status driver_status NOT NULL DEFAULT 'disponible',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS drivers_license_unique ON drivers(license_number);

      CREATE TABLE IF NOT EXISTS trips (
        id SERIAL PRIMARY KEY, departure VARCHAR(120) NOT NULL,
        destination VARCHAR(120) NOT NULL,
        depart_at TIMESTAMPTZ NOT NULL, arrive_at TIMESTAMPTZ,
        bus_id INTEGER REFERENCES buses(id) ON DELETE SET NULL,
        driver_id INTEGER REFERENCES drivers(id) ON DELETE SET NULL,
        status trip_status NOT NULL DEFAULT 'planifie',
        price NUMERIC(10,3) NOT NULL CHECK (price >= 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE trips ADD COLUMN IF NOT EXISTS price NUMERIC(10,3);
      UPDATE trips
      SET price = GREATEST(3, ROUND((3 + EXTRACT(EPOCH FROM (COALESCE(arrive_at, depart_at + INTERVAL '2 hours') - depart_at)) / 3600 * 4.5) * 2) / 2)
      WHERE price IS NULL;
      ALTER TABLE trips ALTER COLUMN price SET NOT NULL;
      CREATE INDEX IF NOT EXISTS trips_search_idx ON trips(departure, destination, depart_at);
      CREATE INDEX IF NOT EXISTS trips_date_idx ON trips(depart_at);

      DO $$ BEGIN
        IF to_regclass('public.reservations') IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'reservations'
              AND column_name = 'reference'
          )
        THEN
          IF to_regclass('public.reservations_legacy') IS NOT NULL THEN
            RAISE EXCEPTION 'Both reservations and reservations_legacy exist; migrate the legacy table manually';
          END IF;
          ALTER TABLE reservations RENAME TO reservations_legacy;
        END IF;
      END $$;

      CREATE TABLE IF NOT EXISTS reservations (
        id SERIAL PRIMARY KEY, reference VARCHAR(32) NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE RESTRICT,
        seat_number INTEGER NOT NULL, status reservation_status NOT NULL DEFAULT 'confirmee',
        validated_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS reservations_reference_unique ON reservations(reference);
      CREATE UNIQUE INDEX IF NOT EXISTS reservations_active_seat_unique
        ON reservations(trip_id, seat_number) WHERE status = 'confirmee';
      -- Up to 3 reservations per passenger and trip are allowed (enforced by the backend).
      DROP INDEX IF EXISTS reservations_active_trip_user_unique;
      CREATE INDEX IF NOT EXISTS reservations_user_idx ON reservations(user_id);
      CREATE INDEX IF NOT EXISTS reservations_trip_idx ON reservations(trip_id);
      ALTER TABLE reservations ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20);
      ALTER TABLE reservations ALTER COLUMN payment_method DROP DEFAULT;
      ALTER TABLE reservations ALTER COLUMN payment_method DROP NOT NULL;
      ALTER TABLE reservations ADD COLUMN IF NOT EXISTS amount NUMERIC(10,3);
      DO $$ BEGIN
        ALTER TABLE reservations ADD CONSTRAINT reservations_payment_method_check
          CHECK (payment_method IN ('especes', 'carte', 'mobile'));
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    `);

    await pool.query(`
      DROP TABLE IF EXISTS reservations_legacy CASCADE;
      DROP TABLE IF EXISTS utilisateurs CASCADE;
      DROP TABLE IF EXISTS vehicules CASCADE;
      DROP TABLE IF EXISTS trajets CASCADE;
    `);
    if (process.env.DEMO_SEED === "true") {
      await pool.query(`
        DELETE FROM trips
        WHERE (
          (departure='Casablanca' AND destination='Rabat')
          OR (departure='Marrakech' AND destination='Agadir')
          OR (departure='Gare Centrale' AND destination='Terminal Aéroport')
        )
        AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.trip_id=trips.id)
      `);
      const userCount = await pool.query("SELECT COUNT(*)::int AS count FROM users");
      if (userCount.rows[0].count === 0) {
        const [adminHash, clientHash, driverHash] = await Promise.all([
          hashPassword("Admin1234!"),
          hashPassword("Client1234!"),
          hashPassword("Chauffeur1234!"),
        ]);
        await pool.query(
          `INSERT INTO users(full_name,email,password_hash,role,phone) VALUES
           ($1,$2,$3,'admin','0100000001'),
           ($4,$5,$6,'client','0100000002'),
           ($7,$8,$9,'chauffeur','0100000003')`,
          ["Administrateur Réseau","admin@transport.local",adminHash,
           "Camille Martin","client@transport.local",clientHash,
           "Sofia Benali","chauffeur@transport.local",driverHash],
        );
        await pool.query(`
          INSERT INTO buses(registration,brand,model,capacity,seat_columns,aisle_after,status)
          VALUES ('TR-101-A','Mercedes','Travego',12,4,2,'en_service')
          ON CONFLICT (registration) DO NOTHING
        `);
        await pool.query(`
          INSERT INTO drivers(full_name,license_number,phone,status)
          VALUES ('Sofia Benali','PERMIS-003','0100000003','disponible')
          ON CONFLICT (license_number) DO NOTHING
        `);
        await pool.query(`
          INSERT INTO trips(departure,destination,depart_at,arrive_at,bus_id,driver_id,status,price)
          SELECT 'Tunis','Aéroport Tunis-Carthage',
                 CURRENT_TIMESTAMP + INTERVAL '1 day',
                 CURRENT_TIMESTAMP + INTERVAL '1 day 2 hours',
                 b.id,d.id,'planifie',5
          FROM buses b CROSS JOIN drivers d
          WHERE b.registration='TR-101-A' AND d.license_number='PERMIS-003'
        `);
      }

      await pool.query(`
        INSERT INTO buses(registration,brand,model,capacity,seat_columns,aisle_after,status)
        VALUES
          ('TR-202-B','Volvo','9700',32,4,2,'disponible'),
          ('TR-303-C','Iveco','Crossway',28,4,2,'en_service'),
          ('TR-404-D','Mercedes','Tourismo',40,4,2,'disponible')
        ON CONFLICT (registration) DO NOTHING
      `);
      await pool.query(`
        INSERT INTO drivers(full_name,license_number,phone,status)
        VALUES
          ('Karim Haddad','PERMIS-104','0100000011','disponible'),
          ('Nadia Rahmani','PERMIS-105','0100000012','disponible')
        ON CONFLICT (license_number) DO NOTHING
      `);
      const tunisianRoutes = [
        ["Tunis","Ariana",1.0], ["Tunis","Ben Arous",0.7], ["Tunis","Manouba",0.8],
        ["Tunis","Nabeul",1.2], ["Tunis","Zaghouan",1.0], ["Tunis","Bizerte",1.2],
        ["Tunis","Béja",1.7], ["Tunis","Jendouba",2.0], ["Tunis","Le Kef",2.0],
        ["Tunis","Siliana",1.7], ["Tunis","Kairouan",2.0], ["Tunis","Sousse",2.0],
        ["Tunis","Monastir",2.2], ["Tunis","Mahdia",2.8], ["Tunis","Sfax",3.3],
        ["Tunis","Kasserine",3.2], ["Tunis","Sidi Bouzid",2.8], ["Tunis","Gafsa",4.5],
        ["Tunis","Tozeur",5.0], ["Tunis","Kébili",5.5], ["Tunis","Gabès",5.5],
        ["Tunis","Médenine",6.5], ["Tunis","Tataouine",7.5], ["Tunis","Aéroport Tunis-Carthage",0.4],
        ["Sousse","Monastir",0.5], ["Sousse","Mahdia",1.0], ["Sousse","Sfax",1.5],
        ["Sousse","Kairouan",1.0], ["Sfax","Gabès",2.2], ["Sfax","Gafsa",3.0],
        ["Gabès","Médenine",1.5], ["Médenine","Djerba",1.0], ["Médenine","Tataouine",1.5],
        ["Tozeur","Gafsa",2.0], ["Tozeur","Kébili",1.7], ["Gafsa","Kasserine",1.8],
        ["Bizerte","Nabeul",3.0], ["Béja","Jendouba",1.0], ["Jendouba","Le Kef",1.5],
      ];
      const reverseRoutes = tunisianRoutes
        .filter(([departure, destination]) => departure !== "Tunis")
        .map(([departure, destination, duration]) => [destination, departure, duration]);
      const allRoutes = [...tunisianRoutes, ...reverseRoutes];

      const buses = await pool.query("SELECT id, registration FROM buses ORDER BY id");
      const drivers = await pool.query("SELECT id, license_number FROM drivers ORDER BY id");
      if (buses.rows.length && drivers.rows.length) {
        // Three departures per route and day, four hours apart (e.g. 06:00, 10:00, 14:00).
        for (let index = 0; index < allRoutes.length; index++) {
          const [departure, destination, duration] = allRoutes[index];
          for (let slot = 0; slot < 3; slot++) {
            const departAt = new Date(Date.now() + (index % 14 + 1) * 24 * 60 * 60 * 1000);
            departAt.setHours(6 + (index % 6) + slot * 4, 0, 0, 0);
            const arriveAt = new Date(departAt.getTime() + Math.round(duration * 60) * 60 * 1000);
            const bus = buses.rows[(index + slot) % buses.rows.length];
            const driver = drivers.rows[(index + slot) % drivers.rows.length];
            await pool.query(
              `INSERT INTO trips(departure,destination,depart_at,arrive_at,bus_id,driver_id,status,price)
               SELECT $1::varchar,$2::varchar,$3::timestamptz,$4::timestamptz,$5::integer,$6::integer,'planifie',$7::numeric
               WHERE NOT EXISTS (
                 SELECT 1 FROM trips
                 WHERE departure=$1 AND destination=$2
                   AND depart_at >= $3::timestamptz - INTERVAL '90 minutes'
                   AND depart_at <= $3::timestamptz + INTERVAL '90 minutes'
               )`,
              [departure, destination, departAt.toISOString(), arriveAt.toISOString(), bus.id, driver.id, Math.max(3, Math.round((3 + duration * 4.5) * 2) / 2)],
            );
          }
        }
      }
    }
    console.log("Database ready.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

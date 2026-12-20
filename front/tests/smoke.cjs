const { chromium } = require("playwright");
const fs = require("node:fs");

const BASE = process.env.BASE_URL || "http://localhost:3000";
const results = [];
const consoleErrors = [];

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function capture(page, name) {
  fs.mkdirSync("screenshots", { recursive: true });
  await page.screenshot({ path: `screenshots/${name}.png`, fullPage: true });
}

async function login(page, email, password) {
  await page.goto(`${BASE}/login`);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.waitForURL(/\/$|\/admin$/);
}

let browser;
(async () => {
  browser = await chromium.launch({ headless: true });
  const client = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await client.newPage();
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto(BASE);
  await page.waitForSelector("h1");
  check("Home page renders", (await page.locator("h1").first().innerText()).includes("La route"));
  await capture(page, "01-home-desktop");

  await login(page, "client@transport.local", "Client1234!");
  check("Client login redirects home", new URL(page.url()).pathname === "/");

  await page.goto(`${BASE}/trips`);
  const tripCards = await page.locator(".trip-card").count();
  check("Trip discovery lists database trips", tripCards > 0, `${tripCards} trips`);
  await capture(page, "02-trips-desktop");

  await page.locator(".trip-card .btn").first().click();
  await page.waitForURL(/\/trips\/\d+/);
  check("Trip detail shows seat map", await page.locator(".seat-map").isVisible());
  const available = page.locator('.seat[data-state="available"]');
  const seatCount = await available.count();
  if (seatCount) {
    const seatLabel = await available.first().getAttribute("aria-label");
    await available.first().click();
    await page.getByRole("button", { name: /Confirmer la réservation/ }).click();
    await page.waitForURL(/\/reservations\/\d+\?confirmed=1/, { timeout: 15000 });
    check("Reservation confirmation with real reference", await page.getByText("Réservation confirmée", { exact: true }).first().isVisible(), seatLabel || "");
    await page.waitForSelector(".qr-frame img");
    const qr = await page.locator(".qr-frame img").getAttribute("src");
    check("QR ticket generated from reservation", !!qr && qr.startsWith("data:image/png"));
    await capture(page, "03-ticket-desktop");
    const reference = (await page.locator(".ticket .mono").first().textContent() || "").trim();

    await page.goto(`${BASE}/reservations`);
    check("Reservation appears in passenger history", (await page.locator("body").innerText()).includes(reference));

    await page.goto(page.url().replace(/\/$/, ""));
    await page.locator('select#modify-trip').count();
    const detailUrl = page.url();
    await page.goto(`${BASE}/reservations`);
    await page.locator(`a[href^="/reservations/"]`).filter({ hasText: reference }).first().click();
    check("Reservation detail accessible", (await page.locator("body").innerText()).includes(reference));

    await page.getByRole("button", { name: "Annuler", exact: true }).first().click();
    await page.getByRole("button", { name: "Confirmer l'annulation" }).click();
    await page.waitForTimeout(900);
    check("Cancellation updates reservation", (await page.locator("body").innerText()).includes("Annulée") || (await page.locator("body").innerText()).includes("Annulé"));
    await capture(page, "04-cancelled-reservation");
    global.cancelledReference = reference;
    void detailUrl;
  } else {
    check("Reservation confirmation with real reference", false, "no available seat");
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(BASE);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("Mobile home has no horizontal overflow", overflow <= 2, `${overflow}px`);
  await capture(page, "05-home-mobile");
  await client.close();

  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await adminCtx.newPage();
  admin.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  admin.on("pageerror", (error) => consoleErrors.push(error.message));
  await login(admin, "admin@transport.local", "Admin1234!");
  check("Admin login lands on dashboard", new URL(admin.url()).pathname === "/admin");
  check("Dashboard KPIs render", await admin.getByText("Réservations", { exact: true }).first().isVisible());
  await capture(admin, "06-admin-dashboard");

  await admin.goto(`${BASE}/admin/reservations`);
  await admin.locator(".table tbody tr").first().waitFor({ timeout: 15000 });
  check("Admin reservations table renders", await admin.locator(".table tbody tr").first().isVisible());
  await admin.fill('input[aria-label="Rechercher une réservation"]', "RSV-");
  await admin.getByRole("button", { name: "Filtrer" }).click();
  await admin.waitForTimeout(500);
  check("Admin search filters reservations", (await admin.locator(".table tbody tr").count()) > 0);
  await capture(admin, "07-admin-reservations");

  await admin.goto(`${BASE}/admin/verify`);
  await admin.fill('input[aria-label="Référence de réservation"]', global.cancelledReference || "RSV-INVALID");
  await admin.getByRole("button", { name: "Vérifier la référence" }).click();
  await admin.waitForTimeout(600);
  check("Cancelled ticket rejected by server", (await admin.locator("body").innerText()).includes("Billet non valide"));
  await capture(admin, "08-admin-verify");

  await admin.goto(`${BASE}/admin/buses`);
  await admin.getByRole("button", { name: "Ajouter un véhicule" }).click();
  await admin.fill("#bus-reg", "TEST-001");
  await admin.fill("#bus-brand", "Test");
  await admin.fill("#bus-model", "Citea");
  await admin.fill("#bus-capacity", "8");
  await admin.getByRole("button", { name: "Enregistrer" }).click();
  await admin.waitForTimeout(600);
  check("Bus creation persists", (await admin.locator("body").innerText()).includes("TEST-001"));
  await admin.getByRole("button", { name: "Supprimer TEST-001" }).click();
  await admin.getByRole("button", { name: "Supprimer", exact: true }).click();
  await admin.waitForTimeout(600);
  check("Bus deletion persists", !(await admin.locator("body").innerText()).includes("TEST-001"));

  await admin.goto(`${BASE}/admin/trips`);
  await admin.getByRole("button", { name: "Planifier un trajet" }).click();
  await admin.fill("#trip-from", "Démo Départ");
  await admin.fill("#trip-to", "Démo Arrivée");
  const future = new Date(Date.now() + 3 * 86400000);
  const pad = (n) => String(n).padStart(2, "0");
  const local = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}T10:00`;
  await admin.fill("#trip-depart", local);
  await admin.getByRole("button", { name: "Enregistrer" }).click();
  await admin.waitForTimeout(700);
  check("Trip creation persists", (await admin.locator("body").innerText()).includes("Démo Départ"));
  await capture(admin, "09-admin-trips");

  await admin.goto(`${BASE}/admin/reports`);
  await admin.getByRole("button", { name: "Générer" }).click();
  await admin.waitForTimeout(700);
  check("Reporting renders real totals", await admin.getByText("Taux d'annulation").isVisible());
  const exportResponse = await admin.request.get(`${BASE}/api/admin/reports/export?from=2020-01-01&to=2030-01-01`);
  check("CSV export works", exportResponse.ok() && (await exportResponse.text()).includes("Référence"));
  await capture(admin, "10-admin-reports");

  await admin.setViewportSize({ width: 390, height: 844 });
  await admin.goto(`${BASE}/admin`);
  const adminOverflow = await admin.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("Mobile admin has no horizontal overflow", adminOverflow <= 2, `${adminOverflow}px`);
  await capture(admin, "11-admin-mobile");
  await adminCtx.close();

  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(`${BASE}/admin`);
  check("Guest cannot access admin route", new URL(guestPage.url()).pathname === "/login");
  await guest.close();

  const secondClient = await browser.newContext();
  const clientPage = await secondClient.newPage();
  await login(clientPage, "client@transport.local", "Client1234!");
  await clientPage.goto(`${BASE}/admin`);
  check("Client cannot access admin route", new URL(clientPage.url()).pathname === "/");
  await secondClient.close();

  check("No browser console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  await browser.close();

  const failed = results.filter((item) => !item.ok);
  fs.writeFileSync("screenshots/results.json", JSON.stringify({ results, consoleErrors }, null, 2));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
})().catch(async (error) => { console.error(error); process.exitCode = 1; if (browser) await browser.close().catch(() => {}); });

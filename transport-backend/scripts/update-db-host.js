#!/usr/bin/env node
/*
 * Finds the Ubuntu machine running PostgreSQL and writes its IP into DB_HOST in .env.
 *
 * Runs automatically before `npm start` / `npm run dev` (prestart / predev),
 * or by hand with `npm run db:host`.
 *
 * Search order:
 *   1. the DB_HOST already in .env (kept if it still works)
 *   2. IPs reported by running VirtualBox VMs (needs Guest Additions)
 *   3. a scan of every local /24 network (Wi-Fi, Ethernet, host-only...) for port DB_PORT
 * A candidate is only accepted if it logs in to DB_NAME with DB_USER / DB_PASSWORD,
 * so another PostgreSQL server on the same network is never picked by mistake.
 */
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { Client } = require('pg');

const envPath = path.resolve(__dirname, '..', '.env');
require('dotenv').config({ path: envPath, quiet: true });

const DB_PORT = Number(process.env.DB_PORT) || 5432;
const PROBE_TIMEOUT_MS = 400;
const BATCH_SIZE = 64;

function isIpv4(value) {
    return /^(\d{1,3}\.){3}\d{1,3}$/.test(value || '');
}

function isPrivateIpv4(address) {
    return /^10\./.test(address)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(address)
        || /^192\.168\./.test(address);
}

function portOpen(host) {
    return new Promise((resolve) => {
        const socket = net.createConnection({ host, port: DB_PORT, timeout: PROBE_TIMEOUT_MS });
        const done = (ok) => { socket.removeAllListeners(); socket.destroy(); resolve(ok); };
        socket.once('connect', () => done(true));
        socket.once('timeout', () => done(false));
        socket.once('error', () => done(false));
    });
}

async function canLogin(host) {
    const client = new Client({
        host,
        port: DB_PORT,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        connectionTimeoutMillis: 3000,
    });
    try {
        await client.connect();
        await client.query('SELECT 1');
        return true;
    } catch {
        return false;
    } finally {
        client.end().catch(() => {});
    }
}

async function isOurDatabase(host) {
    return isIpv4(host) && await portOpen(host) && await canLogin(host);
}

function localNetworks() {
    const ownIps = new Set();
    const prefixes = [];
    for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
        for (const address of addresses || []) {
            if (address.family !== 'IPv4' || address.internal || !isPrivateIpv4(address.address)) continue;
            ownIps.add(address.address);
            const prefix = address.address.split('.').slice(0, 3).join('.');
            // Wi-Fi / Ethernet first, virtual adapters after.
            const priority = /wi-?fi|wlan|wireless/i.test(name) ? 0 : /virtual|vbox|vmware|vethernet|wsl|docker/i.test(name) ? 2 : 1;
            prefixes.push({ prefix, priority });
        }
    }
    prefixes.sort((a, b) => a.priority - b.priority);
    return { ownIps, prefixes: [...new Set(prefixes.map((p) => p.prefix))] };
}

function virtualBoxGuestIps() {
    const vboxManage = process.platform === 'win32'
        ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Oracle', 'VirtualBox', 'VBoxManage.exe')
        : 'VBoxManage';
    const run = (args) => new Promise((resolve) => {
        execFile(vboxManage, args, { timeout: 5000, windowsHide: true }, (error, stdout) => resolve(error ? '' : stdout));
    });
    return (async () => {
        const vms = [...(await run(['list', 'runningvms'])).matchAll(/\{([0-9a-f-]+)\}/gi)].map((m) => m[1]);
        const ips = [];
        for (const vm of vms) {
            const props = await run(['guestproperty', 'enumerate', vm]);
            for (const m of props.matchAll(/Net\/\d+\/V4\/IP\s*=\s*'?([\d.]+)/g)) ips.push(m[1]);
        }
        return ips;
    })();
}

async function scan(prefixes, ownIps) {
    for (const prefix of prefixes) {
        const hosts = [];
        for (let d = 1; d < 255; d++) {
            const ip = `${prefix}.${d}`;
            if (!ownIps.has(ip)) hosts.push(ip);
        }
        for (let i = 0; i < hosts.length; i += BATCH_SIZE) {
            const batch = hosts.slice(i, i + BATCH_SIZE);
            const open = (await Promise.all(batch.map(async (ip) => (await portOpen(ip) ? ip : null)))).filter(Boolean);
            for (const ip of open) {
                if (await canLogin(ip)) return ip;
                console.log(`  ${ip}:${DB_PORT} is open but did not accept the .env credentials, skipping`);
            }
        }
    }
    return null;
}

function writeDbHost(ip) {
    const raw = fs.readFileSync(envPath, 'utf8');
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const lines = raw.split(/\r?\n/);
    let found = false;
    const updated = lines.map((line) => {
        const m = line.match(/^(\uFEFF?\s*(?:export\s+)?DB_HOST\s*=\s*)(.*)$/);
        if (!m) return line;
        found = true;
        return `${m[1]}${ip}`;
    });
    if (!found) updated.unshift(`DB_HOST=${ip}`);
    fs.writeFileSync(envPath, updated.join(eol));
}

async function main() {
    if (!fs.existsSync(envPath)) {
        console.warn(`[db-host] ${envPath} not found, skipping`);
        return;
    }
    const current = process.env.DB_HOST;

    if (await isOurDatabase(current)) {
        console.log(`[db-host] DB_HOST=${current} is reachable, nothing to change`);
        return;
    }
    console.log(`[db-host] DB_HOST=${current || '(empty)'} is not reachable, searching for the Ubuntu PostgreSQL server...`);

    let found = null;
    for (const ip of await virtualBoxGuestIps()) {
        if (await isOurDatabase(ip)) { found = ip; break; }
    }
    if (!found) {
        const { ownIps, prefixes } = localNetworks();
        console.log(`[db-host] scanning ${prefixes.map((p) => `${p}.0/24`).join(', ')}`);
        found = await scan(prefixes, ownIps);
    }

    if (!found) {
        console.warn('[db-host] PostgreSQL not found. Is the Ubuntu VM on, with PostgreSQL listening on the network');
        console.warn('[db-host] (listen_addresses / pg_hba.conf) and a network adapter the PC can reach? .env left unchanged.');
        return;
    }

    writeDbHost(found);
    console.log(`[db-host] Found PostgreSQL at ${found}, updated DB_HOST in .env`);
}

main().catch((error) => {
    // Never block the server from starting because of this helper.
    console.warn(`[db-host] ${error.message}`);
});

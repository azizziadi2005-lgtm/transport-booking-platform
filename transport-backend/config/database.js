const { Pool } = require('pg');
const dns = require('node:dns');
const net = require('node:net');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config();

dns.setDefaultResultOrder('ipv4first');

const hostCachePath = path.join(__dirname, 'postgres-host-cache.txt');

function probePostgres(address) {
    return new Promise((resolve) => {
        const socket = net.createConnection({
            host: address,
            port: Number(process.env.DB_PORT) || 5432,
            timeout: 150,
        });
        const done = (success) => {
            socket.removeAllListeners();
            socket.destroy();
            resolve(success);
        };
        socket.once('connect', () => done(true));
        socket.once('timeout', () => done(false));
        socket.once('error', () => done(false));
    });
}

function subnetCandidates() {
    const candidates = new Set();
    for (const addresses of Object.values(os.networkInterfaces())) {
        for (const address of addresses || []) {
            if (address.family !== 'IPv4' || address.internal) continue;
            const [a, b, c] = address.address.split('.').map(Number);
            if ((address.address.startsWith('10.') || address.address.startsWith('192.168.') || address.address.startsWith('172.')) && b !== undefined) {
                for (let d = 1; d < 255; d++) candidates.add(`${a}.${b}.${c}.${d}`);
            }
        }
    }
    return [...candidates];
}

async function discoverPostgresHost() {
    try {
        if (fs.existsSync(hostCachePath)) {
            const cached = fs.readFileSync(hostCachePath, 'utf8').trim();
            if (cached && await probePostgres(cached)) return cached;
        }
    } catch {}

    const candidates = subnetCandidates();
    const batchSize = 32;
    for (let i = 0; i < candidates.length; i += batchSize) {
        const batch = candidates.slice(i, i + batchSize);
        const results = await Promise.all(batch.map(async (address) => (
            await probePostgres(address) ? address : null
        )));
        const found = results.find(Boolean);
        if (found) {
            try { fs.writeFileSync(hostCachePath, found); } catch {}
            return found;
        }
    }
    throw new Error(`PostgreSQL hostname ${process.env.DB_HOST} could not be resolved or discovered`);
}

function lookupIpv4(hostname, options, callback) {
    if (typeof options === 'function') {
        callback = options;
        options = {};
    }
    dns.lookup(hostname, { ...options, family: 4, all: false }, async (error, address, family) => {
        if (!error) {
            callback(null, address, family);
            return;
        }
        try {
            const discovered = await discoverPostgresHost();
            callback(null, discovered, 4);
        } catch (discoveryError) {
            callback(discoveryError);
        }
    });
}

const pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
    idleTimeoutMillis: 10000,
    lookup: lookupIpv4,
});

module.exports = pool;

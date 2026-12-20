
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const envPath = path.resolve(__dirname, "..", "..", ".env");
require("dotenv").config({
  path: envPath
});

function isPrivateIpv4(address) {
  return /^10\./.test(address)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(address)
    || /^192\.168\./.test(address);
}

function getHostIp() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addresses] of Object.entries(interfaces)) {
    if (/virtual|vmware|hyper-v|veth|loopback|bluetooth/i.test(name)) continue;

    for (const address of addresses || []) {
      if (
        address.family === "IPv4" &&
        !address.internal &&
        isPrivateIpv4(address.address)
      ) {
        if (/^192\.168\.(56|94)\./.test(address.address)) continue;

        candidates.push({
          address: address.address,
          preferred: /wi-fi|wlan|wireless/i.test(name)
            ? 0
            : /ethernet|lan/i.test(name) ? 1 : 2,
        });
      }
    }
  }

  candidates.sort((left, right) => left.preferred - right.preferred);
  return candidates[0]?.address || null;
}

const hostIp = getHostIp() || process.env.PC_IP || process.env.HOST_IP;

if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(hostIp) || hostIp === "127.0.0.1") {
  throw new Error("HOST_IP must be an IPv4 LAN address, not localhost or 127.0.0.1.");
}

if (updateEnvHostIp(envPath, hostIp)) {
  console.log(`Updated PC_IP in .env to ${hostIp}`);
}

const nextBin = path.join(
  __dirname,
  "..",
  "node_modules",
  "next",
  "dist",
  "bin",
  "next"
);

// Existing certificates generated with mkcert
const certDir = path.resolve(
  __dirname,
  "..",
  "..",
  "transport-backend",
  "certs"
);

const keyPath = path.join(certDir, "server-key.pem");
const certPath = path.join(certDir, "server.pem");

console.log("Starting HTTPS frontend on localhost:3000");

const child = spawn(
  process.execPath,
  [
    nextBin,
    "dev",
    "--hostname",
    "0.0.0.0",
    "--experimental-https",
    "--experimental-https-key",
    keyPath,
    "--experimental-https-cert",
    certPath,
  ],
  {
    cwd: path.join(__dirname, ".."),
    env: {
      ...process.env,
      PC_IP: hostIp,
      HOST_IP: hostIp,
      BACKEND_URL: `http://${hostIp}:3002`,
    },
    stdio: ["inherit", "pipe", "inherit"],
  }
);

let outputBuffer = "";
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  outputBuffer += chunk;

  let newlineIndex = outputBuffer.indexOf("\n");
  while (newlineIndex !== -1) {
    const line = outputBuffer.slice(0, newlineIndex + 1);
    outputBuffer = outputBuffer.slice(newlineIndex + 1);
    process.stdout.write(formatNetworkUrl(line, hostIp));
    newlineIndex = outputBuffer.indexOf("\n");
  }
});

child.stdout.on("end", () => {
  if (outputBuffer) process.stdout.write(formatNetworkUrl(outputBuffer, hostIp));
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

child.on("exit", (code, signal) => {
  if (signal) process.exitCode = 0;
  else process.exitCode = code ?? 1;
});

function formatNetworkUrl(line, ip) {
  if (!line.includes("- Network:")) return line;
  return line.replace("https://0.0.0.0:", `https://${ip}:`);
}

function updateEnvHostIp(filePath, ip) {
  const contents = fs.readFileSync(filePath, "utf8");
  const newline = contents.includes("\r\n") ? "\r\n" : "\n";
  const endsWithNewline = /(?:\r\n|\n)$/.test(contents);
  const lines = contents ? contents.split(/\r\n|\n/) : [];

  if (endsWithNewline) lines.pop();

  let found = false;
  const updatedLines = lines.map((line) => {
    const match = line.match(/^(\uFEFF?\s*(?:export\s+)?PC_IP\s*=\s*)(.*)$/);
    if (!match) return line;

    found = true;
    const commentIndex = match[2].search(/\s+#/);
    const comment = commentIndex === -1 ? "" : match[2].slice(commentIndex);
    return `${match[1]}${ip}${comment}`;
  });

  if (!found) updatedLines.push(`PC_IP=${ip}`);

  const updatedContents = updatedLines.join(newline) + (endsWithNewline ? newline : "");
  if (updatedContents === contents) return false;

  fs.writeFileSync(filePath, updatedContents, "utf8");
  return true;
}

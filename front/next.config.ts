import type { NextConfig } from "next";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "..", ".env") });

const hostIp = process.env.PC_IP || process.env.HOST_IP;
const backendUrl = process.env.BACKEND_URL || (hostIp ? `http://${hostIp}:3002` : "");

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  devIndicators: false,
  allowedDevOrigins: [
    hostIp,
  ].filter((origin): origin is string => Boolean(origin)),
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;

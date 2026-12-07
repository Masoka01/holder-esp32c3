import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // mqtt menarik modul Node opsional (ws/net/tls). Biarkan Node me-resolve
  // paket ini saat runtime server (route /api/cmd) alih-alih dibundel.
  serverExternalPackages: ["mqtt"],
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@intercom/types"],
  reactStrictMode: true,
};

export default nextConfig;

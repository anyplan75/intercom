import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@intercom/types"],
  reactStrictMode: true,
  // 시그널링 서버(:3100)가 apps/web/out 을 그대로 서빙해 Funnel 443 하나로 웹+시그널링 공개
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;

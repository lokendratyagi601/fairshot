import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf-parse reads its bundled pdf.js at runtime; keep it out of the server bundle
  serverExternalPackages: ["pdf-parse"],
  cacheComponents: true,
  // hide the floating Next.js dev badge (bottom-left); the account menu lives there
  devIndicators: false,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

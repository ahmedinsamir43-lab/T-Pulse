import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Eigenständiger Server unter .next/standalone für das Container-Image (Cloud Run)
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
};

export default nextConfig;

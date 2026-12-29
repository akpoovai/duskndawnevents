import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.DUSK_FIREBASE_MODE === "emulator" ? ".next-test" : ".next",
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.duskndawnevents.com" }],
        destination: "https://duskndawnevents.com/:path*",
        permanent: true,
      },
      { source: "/admin", destination: "/admin/create-gallery", permanent: false },
      { source: "/portfolio", destination: "/portfolio/pre-post-wedding", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
        ],
      },
      {
        source: "/images/l/logo-1920.png",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  serverExternalPackages: ["firebase-admin"],
  experimental: {
    agentFeedback: true,
  },
  logging: {
    incomingRequests: {
      ignore: [/\/api\/instagram\/callback/],
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.cdninstagram.com", pathname: "/**" },
      { protocol: "https", hostname: "**.fbcdn.net", pathname: "/**" },
    ],
  },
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

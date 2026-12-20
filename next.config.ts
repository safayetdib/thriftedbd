import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Set only by .github/workflows/deploy.yml: a self-contained build for the VPS
  // (deploy/vps). Netlify and Render builds leave it unset and are unaffected.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  images: {
    // Product/media images are served from Cloudflare R2 (R2_PUBLIC_URL is a
    // pub-*.r2.dev subdomain). If you move R2 behind a custom domain, add that
    // hostname here. The old placehold.co / cdn.scenesku.com hosts were only
    // used by dummy seed data and are intentionally not allowed in production.
    remotePatterns: [{ protocol: "https", hostname: "*.r2.dev" }],
    // R2 object keys are `products/<uuid>.<ext>` (upload.service.ts) - a new
    // upload always gets a new key, an old key is never overwritten, only
    // deleted. So a given image URL's bytes never change, and the Netlify/
    // Next Image CDN cache for it can be kept for a full year instead of the
    // 4-hour default.
    minimumCacheTTL: 31536000,
  },
};

export default withNextIntl(nextConfig);

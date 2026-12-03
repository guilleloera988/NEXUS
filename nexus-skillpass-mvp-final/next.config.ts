import type { NextConfig } from 'next';

// Content-Security-Policy is set per request in src/proxy.ts (it needs a fresh script nonce).
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // PGlite (local DEMO database) ships WASM + data files; keep it out of the server bundle.
  // jsonld (Open Badges signing) is CommonJS with an optional network loader that need not be bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'jsonld'],
  // SQL migrations, seed and demo files are read at runtime by the local DEMO.
  outputFileTracingIncludes: { '/**/*': ['./supabase/**/*'] },
  experimental: {
    serverActions: {
      // Evidence uploads go through a Server Action; the app enforces MAX_UPLOAD_MB (default 4 MB)
      // so uploads also fit the 4.5 MB request limit of Vercel functions.
      bodySizeLimit: '5mb',
    },
  },
  images: { formats: ['image/avif', 'image/webp'] },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
    ];
  },
};

export default config;

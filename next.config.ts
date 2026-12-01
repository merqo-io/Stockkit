import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // sharp is only next's optional peer; Vercel optimizes images itself, so keep its binary out of every function.
  outputFileTracingExcludes: {
    '*': ['node_modules/@img/**', 'node_modules/sharp/**'],
  },

  images: {
    remotePatterns: [
      // Local Supabase CLI (`supabase start`) serves Storage from
      // 127.0.0.1:54321 — needed since this project has no hosted Supabase
      // project configured (see AGENTS.md), so local dev is the only way
      // to exercise avatar uploads at all.
      { protocol: 'http', hostname: '127.0.0.1', port: '54321' },
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '*.googleusercontent.com' },
    ],
  },

  async headers() {
    const isProd = process.env.NODE_ENV === 'production';

    const responseHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'X-XSS-Protection', value: '0' },
      // HSTS — browsers ignore HSTS received over HTTP, so this is only effective over HTTPS.
      { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
    ];
    if (isProd) responseHeaders.unshift({ key: 'X-Frame-Options', value: 'DENY' });

    return [
      {
        source: '/(.*)',
        headers: responseHeaders,
      },
    ];
  },
};

export default nextConfig;

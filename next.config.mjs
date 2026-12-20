const extraServerActionOrigins = (process.env.SERVER_ACTION_ALLOWED_ORIGINS || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  allowedDevOrigins: [
    '**.run.app',
    '**.aistudio.google.com',
    'localhost',
    '127.0.0.1',
  ],
  experimental: {
    serverActions: {
      allowedOrigins: [
        'localhost:3000',
        '**.run.app',
        '*.app.github.dev',
        '*.github.dev',
        ...extraServerActionOrigins,
      ],
    },
  },
};

export default nextConfig;
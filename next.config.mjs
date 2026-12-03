/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: [
        "friendly-trout-gxpjxww9j6qj3wqgg-3005.app.github.dev",
        "*.app.github.dev",
        "localhost:3000",
        "localhost:3005"
      ],
    },
  },
  experimental: {
    serverActions: {
      allowedOrigins: [
        "localhost:3000",
        "*.app.github.dev",
        "*.github.dev",
      ],
    },
  },
};

export default nextConfig;
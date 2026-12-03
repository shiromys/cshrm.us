import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone", // Required for Railway / Docker deployment
  serverExternalPackages: ["pg-boss", "postgres", "drizzle-orm"],
  async redirects() {
    return [
      // "/requirements" is the user-facing label but the page lives at /campaigns
      {
        source: "/requirements",
        destination: "/campaigns",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

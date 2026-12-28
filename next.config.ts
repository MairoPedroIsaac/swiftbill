import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lint is run separately (npm run lint); type errors still fail the build.
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] },
      // Signed-in and sign-in pages cannot be shown inside another website's frame
      ...["/dashboard/:path*", "/auth/:path*"].map((source) => ({
        source,
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          // Password reset links carry a token in the address, so never pass it on
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      })),
    ];
  },
};

export default nextConfig;

const tesseractRuntimeAssets = [
  "./node_modules/tesseract.js-core/*.wasm",
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.HARMONY_PREVIEW_DIST_DIR || ".next",
  async headers() {
    if (process.env.VERCEL_TARGET_ENV !== "advertising-qa") return [];
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  async redirects() {
    return [
      { source: "/guide", destination: "/articles", permanent: true },
      { source: "/events/:path*", destination: "/articles", permanent: true },
      { source: "/goods/:path*", destination: "/articles", permanent: true },
      { source: "/around/:path*", destination: "/articles", permanent: true },
    ];
  },
  serverExternalPackages: ["@napi-rs/canvas", "pdfjs-dist", "pdfkit", "tesseract.js", "sharp"],
  outputFileTracingIncludes: {
    "/api/admin/import/official": [
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      ...tesseractRuntimeAssets,
    ],
    "/api/cron/import-schedules": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/admin/advertising/documents/*": ["./assets/advertising/*.ttf"],
    "/api/admin/advertising": ["./assets/advertising/*.ttf"],
    "/api/advertising/inquiry": ["./assets/advertising/*.ttf"],
    "/api/cron/advertising": ["./assets/advertising/*.ttf"],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

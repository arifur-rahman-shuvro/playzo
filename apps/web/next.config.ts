import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  transpilePackages: ["@playzo/ui"],
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default createNextIntlPlugin("./i18n/request.ts")(config);

import { resolve } from "node:path";
const basePath = process.env.BOOKWORM_BASE_PATH ?? "/bookworm";

const config = {
  output: "export",
  trailingSlash: true,
  basePath,
  turbopack: { root: resolve(import.meta.dirname, "..") },
  env: { NEXT_PUBLIC_BOOKWORM_STATIC: "true", NEXT_PUBLIC_BOOKWORM_PATH: basePath },
};

export default config;

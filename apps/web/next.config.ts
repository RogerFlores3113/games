import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Wave 0: default config. Transpile shared workspace packages that are
  // consumed as TypeScript source (no build step) rather than pre-built JS.
  transpilePackages: ["@games/schema", "@games/rules"],
  // Type-check production code only: test files import root devDependencies
  // (vitest) that Vercel does not install for this workspace.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  // Explicit rather than relying on the App Router's default (Plan 12-08):
  // SCENE-01's Strict-Mode-safe Phaser mount (ExpeditionPhaserMount.tsx) is
  // verified under Strict Mode's dev-only double mount/unmount/mount.
  reactStrictMode: true,
  // The dev-only route indicator sits over the canvas's bottom-left corner,
  // covering game labels in screenshots.
  devIndicators: false,
  // Dev mode's web gate (lib/dev/dev-gate.ts) reads NEXT_PUBLIC_DEV_MODE.
  // Next inlines a NEXT_PUBLIC_ var only when it is set at build time; left
  // unset, the read stays a runtime lookup and the dev tools' chunks still
  // ship. Defining it ("" when unset) makes the gate a build-time constant,
  // so a production build drops the dev tools entirely.
  env: { NEXT_PUBLIC_DEV_MODE: process.env.NEXT_PUBLIC_DEV_MODE ?? "" },
};

export default nextConfig;

import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";
import { fileURLToPath } from "node:url";

/*
  Tests that need a real Postgres (pnpm test:integration). They are kept out of
  `pnpm test`, and unlike vitest.config.ts this does not stub @/lib/prisma. The
  setup file refuses any database that is not on this machine.
*/
export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./test/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["test/integration/**/*.itest.ts"],
    setupFiles: ["test/integration/setup.ts"],
    // The tests count the connections waiting on a lock in the whole database.
    fileParallelism: false,
    testTimeout: 60_000,
  },
});

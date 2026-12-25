import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.{ts,mjs}"],
    testTimeout: 20000,
    // Most tests also spawn the CLI and a fake argocd, so peak memory grows with
    // the worker count, which Vitest otherwise takes from the machine's cores.
    maxWorkers: 4,
  },
});

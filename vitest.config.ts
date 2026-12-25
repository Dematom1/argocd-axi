import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.{ts,mjs}"],
    testTimeout: 20000,
    // Most tests also spawn the CLI and a fake argocd, so peak memory grows with
    // the worker count. Vitest's own default for a single run is one less than
    // the cores; a plain 4 would raise it on CI runners with 4 cores or fewer.
    maxWorkers: Math.min(4, Math.max(1, availableParallelism() - 1)),
  },
});

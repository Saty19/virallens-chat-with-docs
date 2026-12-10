import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    testTimeout: 20000,
    env: { EMBEDDING_PROVIDER: "hash", LLM_PROVIDER: "none", NODE_ENV: "test", MIN_SIMILARITY: "0.3" },
  },
});

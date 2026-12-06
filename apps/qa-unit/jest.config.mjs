// apps/qa-unit/jest.config.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";

export default {
  rootDir: path.dirname(fileURLToPath(import.meta.url)),
  testEnvironment: "node",
  verbose: true,
  silent: true, // set to false while debugging if you want console output
  setupFiles: ["<rootDir>/jest.setup.js"],
  testMatch: ["**/*.test.js", "**/*.spec.js"],
  transform: {}, // no Babel, pure Node ESM
};

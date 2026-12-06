// Loads <workspace>/.env before each test file (replaces dotenv/config).
import { loadWorkspaceEnv } from "../../core/workspace.js";
loadWorkspaceEnv();

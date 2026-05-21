import { existsSync } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";

function findWorkspaceRoot() {
  let currentDir = process.cwd();

  while (true) {
    if (existsSync(path.join(currentDir, "pnpm-workspace.yaml"))) {
      return currentDir;
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      return process.cwd();
    }

    currentDir = parentDir;
  }
}

export async function readPrompt(relativePath: string) {
  const workspaceRoot = findWorkspaceRoot();
  return fs.readFile(path.join(workspaceRoot, "prompts", relativePath), "utf8");
}

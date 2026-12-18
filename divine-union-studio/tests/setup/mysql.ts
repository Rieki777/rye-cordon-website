// Starts one throwaway MySQL for the whole test run. Each test file makes
// its own database in it (tests/helpers/db.ts). First run downloads MySQL
// unless one is installed; no Docker needed.
import { createDB } from "mysql-memory-server";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    mysqlPort: number;
    mysqlUser: string;
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const server = await createDB({ logLevel: "ERROR" });
  project.provide("mysqlPort", server.port);
  project.provide("mysqlUser", server.username);
  return async () => {
    await server.stop();
  };
}

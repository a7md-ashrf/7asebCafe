import fs from "node:fs";

export function loadEnvFile(envPath: string): void {
  if (!fs.existsSync(envPath)) return;
  if (typeof process.loadEnvFile !== "function") return;

  try {
    process.loadEnvFile(envPath);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[7aseb] Ignoring unreadable .env file at ${envPath}: ${reason}`);
  }
}

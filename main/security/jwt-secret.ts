import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SECRET_FILE_NAME = "jwt-secret";
const MIN_SECRET_LENGTH = 32;

export function loadOrCreateJwtSecret(
  dataDir: string,
  environment: NodeJS.ProcessEnv = process.env,
): string {
  const envSecret = environment.JWT_SECRET?.trim();
  if (envSecret) {
    if (envSecret.length < MIN_SECRET_LENGTH) {
      throw new Error("JWT_SECRET must be at least 32 characters");
    }
    return envSecret;
  }

  const resolvedDir = path.resolve(dataDir);
  const secretPath = path.join(resolvedDir, SECRET_FILE_NAME);

  if (fs.existsSync(secretPath)) {
    const stored = fs.readFileSync(secretPath, "utf8").trim();
    if (stored.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `Stored JWT secret at ${secretPath} is invalid; remove it to generate a new secret`,
      );
    }
    return stored;
  }

  fs.mkdirSync(resolvedDir, { recursive: true });
  const generated = randomBytes(48).toString("hex");

  try {
    fs.writeFileSync(secretPath, generated, { encoding: "utf8", mode: 0o600, flag: "wx" });
    return generated;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      const existing = fs.readFileSync(secretPath, "utf8").trim();
      if (existing.length >= MIN_SECRET_LENGTH) return existing;
    }
    throw error;
  }
}

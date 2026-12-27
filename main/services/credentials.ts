import bcrypt from "bcryptjs";

const HASH_ROUNDS = 10;

export async function hashSecret(secret: string): Promise<string> {
  return bcrypt.hash(secret, HASH_ROUNDS);
}

export async function verifySecret(
  secret: string,
  hash: string | null | undefined,
): Promise<boolean> {
  if (!hash) return false;

  try {
    return await bcrypt.compare(secret, hash);
  } catch {
    return false;
  }
}

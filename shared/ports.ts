export const DEFAULT_PORTS = Object.freeze({
  pos: 3001,
  kds: 3002,
  serverApp: 3003,
});

export function resolvePort(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error(`Invalid port value: ${value}`);
  }

  return parsed;
}

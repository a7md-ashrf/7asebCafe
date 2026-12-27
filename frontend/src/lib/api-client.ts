import { getStoredAuthToken } from "./auth-token";

export interface ApiValidationIssue {
  field: string;
  message: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    issues?: ApiValidationIssue[];
    operationId?: string;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: readonly ApiValidationIssue[];
  readonly operationId?: string;

  constructor(input: {
    status: number;
    code: string;
    message: string;
    issues?: readonly ApiValidationIssue[];
    operationId?: string;
  }) {
    super(input.message);
    this.name = "ApiError";
    this.status = input.status;
    this.code = input.code;
    this.issues = input.issues ?? [];
    if (input.operationId) this.operationId = input.operationId;
  }
}

export type ApiMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface ApiRequestOptions {
  method?: ApiMethod;
  body?: unknown;
  operationId?: string;
  signal?: AbortSignal;
}

export interface ApiClient {
  request<T>(path: string, options?: ApiRequestOptions): Promise<T>;
}

export interface ApiClientConfig {
  origin?: string;
  fetchImpl?: typeof fetch;
  createOperationId?: () => string;
  getAuthToken?: () => string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function defaultOperationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getRuntimeOrigin(): string | undefined {
  const runtime = globalThis as { window?: { location?: { origin?: unknown } } };
  const origin = runtime.window?.location?.origin;
  return typeof origin === "string" ? origin : undefined;
}

function resolveOrigin(config: ApiClientConfig): string {
  const candidate = config.origin ?? getRuntimeOrigin();

  if (!candidate) {
    throw new ApiError({
      status: 0,
      code: "invalid_origin",
      message: "API origin is not available",
    });
  }

  try {
    return new URL(candidate).origin;
  } catch {
    throw new ApiError({
      status: 0,
      code: "invalid_origin",
      message: "API origin is not a valid URL",
    });
  }
}

function buildRequestUrl(origin: string, path: string): URL {
  if (!path.startsWith("/api/")) {
    throw new ApiError({
      status: 0,
      code: "invalid_path",
      message: "API path must start with /api/",
    });
  }

  const base = new URL(origin);
  const url = new URL(path, base);
  if (url.origin !== base.origin || !url.pathname.startsWith("/api/")) {
    throw new ApiError({
      status: 0,
      code: "invalid_path",
      message: "API path must stay on the configured origin",
    });
  }
  return url;
}

function parseIssues(value: unknown): ApiValidationIssue[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const issues: ApiValidationIssue[] = [];

  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.field !== "string" || typeof entry.message !== "string") {
      continue;
    }
    issues.push({ field: entry.field, message: entry.message });
  }
  return issues;
}

function parseErrorPayload(parsed: unknown): ApiErrorPayload["error"] | null {
  if (!isRecord(parsed) || !isRecord(parsed.error)) return null;

  const error = parsed.error;
  if (typeof error.code !== "string" || typeof error.message !== "string") return null;

  const issues = parseIssues(error.issues);
  const operationId = typeof error.operationId === "string" ? error.operationId : undefined;
  return {
    code: error.code,
    message: error.message,
    ...(issues ? { issues } : {}),
    ...(operationId ? { operationId } : {}),
  };
}

function parseJsonText(text: string): { ok: true; value: unknown } | { ok: false } {
  if (text.trim() === "") return { ok: true, value: undefined };

  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function toApiError(response: Response, parsed: unknown, fallbackOperationId: string): ApiError {
  const payload = parseErrorPayload(parsed);
  const responseOperationId = response.headers.get("x-operation-id") ?? undefined;

  return new ApiError({
    status: response.status,
    code: payload?.code ?? "http_error",
    message: payload?.message ?? `Request failed with status ${response.status}`,
    issues: payload?.issues,
    operationId: payload?.operationId ?? responseOperationId ?? fallbackOperationId,
  });
}

export function createApiClient(config: ApiClientConfig = {}): ApiClient {
  const createOperationId = config.createOperationId ?? defaultOperationId;
  const fetchImpl = config.fetchImpl ?? fetch;
  const getAuthToken = config.getAuthToken ?? getStoredAuthToken;

  return {
    async request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
      const operationId = options.operationId?.trim() || createOperationId();
      const url = buildRequestUrl(resolveOrigin(config), path);
      const headers: Record<string, string> = {
        Accept: "application/json",
        "X-Operation-Id": operationId,
      };
      const authToken = getAuthToken();
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      let body: string | undefined;

      if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(options.body);
      }

      let response: Response;
      try {
        response = await fetchImpl(url.toString(), {
          method: options.method ?? "GET",
          headers,
          body,
          credentials: "same-origin",
          signal: options.signal,
        });
      } catch {
        if (options.signal?.aborted) {
          throw new ApiError({
            status: 0,
            code: "request_aborted",
            message: "Request was cancelled",
            operationId,
          });
        }
        throw new ApiError({
          status: 0,
          code: "network_error",
          message: "Unable to reach the server",
          operationId,
        });
      }

      const parsedText = parseJsonText(await response.text());

      if (!response.ok) {
        throw toApiError(response, parsedText.ok ? parsedText.value : undefined, operationId);
      }

      if (!parsedText.ok) {
        throw new ApiError({
          status: response.status,
          code: "invalid_response",
          message: "Server returned an invalid response",
          operationId,
        });
      }

      return parsedText.value as T;
    },
  };
}

export const apiClient = createApiClient();

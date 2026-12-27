import { rateLimit } from "express-rate-limit";
import { sendApiError } from "./errors";
import { getOperationId } from "./operation-context";

export interface ApiRateLimitOptions {
  windowMs?: number;
  limit?: number;
}

export function createApiRateLimiter(options: ApiRateLimitOptions = {}) {
  return rateLimit({
    windowMs: options.windowMs ?? 60_000,
    limit: options.limit ?? 600,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, response) => {
      sendApiError(response, 429, "rate_limited", "Too many requests. Please try again later.", {
        operationId: getOperationId(response),
      });
    },
  });
}

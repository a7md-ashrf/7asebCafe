import type { ErrorRequestHandler, Response } from "express";
import { ValidationError, type ValidationIssue } from "../../shared/errors";
import type { Logger } from "../logging/logger";
import { ServiceError } from "../services/service-error";
import { getOperationId } from "./operation-context";

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    issues?: readonly ValidationIssue[];
    operationId?: string;
  };
}

export interface SendApiErrorOptions {
  issues?: readonly ValidationIssue[];
  operationId?: string;
}

export function sendApiError(
  res: Response,
  status: number,
  code: string,
  message: string,
  options: SendApiErrorOptions = {},
): void {
  const payload: ApiErrorPayload = {
    error: {
      code,
      message,
      ...(options.issues && options.issues.length > 0 ? { issues: options.issues } : {}),
      ...(options.operationId ? { operationId: options.operationId } : {}),
    },
  };
  res.status(status).json(payload);
}

function isBodyParserError(error: unknown, type: string): boolean {
  return typeof error === "object" && error !== null && (error as { type?: unknown }).type === type;
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const operationId = getOperationId(res);

    if (error instanceof ValidationError) {
      sendApiError(res, 400, "validation_error", "Validation failed", {
        issues: error.issues,
        operationId,
      });
      return;
    }

    if (error instanceof ServiceError) {
      sendApiError(res, error.status, error.code, error.message, { operationId });
      return;
    }

    if (isBodyParserError(error, "entity.parse.failed")) {
      sendApiError(res, 400, "invalid_json", "Request body must be valid JSON", {
        operationId,
      });
      return;
    }

    if (isBodyParserError(error, "entity.too.large")) {
      sendApiError(res, 413, "payload_too_large", "Request body is too large", {
        operationId,
      });
      return;
    }

    logger.error("Unhandled request error", {
      operationId,
      error: error instanceof Error ? error.message : String(error),
    });
    sendApiError(res, 500, "internal_error", "Unexpected server error", { operationId });
  };
}

import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const OPERATION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

export function resolveOperationId(headerValue: string | string[] | undefined): string {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const candidate = raw?.trim();
  return candidate && OPERATION_ID_PATTERN.test(candidate) ? candidate : randomUUID();
}

export function operationContext(req: Request, res: Response, next: NextFunction): void {
  const operationId = resolveOperationId(req.headers["x-operation-id"]);
  res.locals.operationId = operationId;
  res.setHeader("X-Operation-Id", operationId);
  next();
}

export function getOperationId(res: Response): string {
  const value: unknown = res.locals.operationId;
  return typeof value === "string" ? value : "unknown";
}

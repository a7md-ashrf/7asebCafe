export interface ValidationIssue {
  field: string;
  message: string;
}

export class ValidationError extends Error {
  readonly code = "validation_error" as const;
  readonly issues: readonly ValidationIssue[];

  constructor(issues: readonly ValidationIssue[]) {
    super("Validation failed");
    this.name = "ValidationError";
    this.issues = issues;
  }
}

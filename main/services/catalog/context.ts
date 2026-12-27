import type { PublicUser } from "../../../shared/auth";

export interface CatalogMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

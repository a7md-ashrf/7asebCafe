import type { PublicUser } from "../../../shared/auth";

export interface InventoryMutationContext {
  actor: PublicUser;
  operationId?: string;
  now?: Date;
}

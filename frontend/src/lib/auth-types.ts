export const USER_ROLES = ["owner", "manager", "cashier", "server", "chef"] as const;
export type UserRole = (typeof USER_ROLES)[number];

const PERMISSIONS = [
  "dashboard.view",
  "pos.access",
  "orders.view",
  "orders.manage",
  "tables.view",
  "tables.manage",
  "kitchen.view",
  "kitchen.manage",
  "catalog.view",
  "catalog.manage",
  "inventory.view",
  "inventory.manage",
  "customers.view",
  "customers.manage",
  "coupons.manage",
  "reports.view",
  "staff.view",
  "staff.manage",
  "settings.view",
  "settings.manage",
  "audit.view",
  "backup.manage",
  "masterPin.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  hasPin: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface QuickSwitchUser {
  id: string;
  displayName: string;
  role: UserRole;
}

export interface AuthStatus {
  setupCompleted: boolean;
}

export interface SetupPayload {
  storeName: string;
  locale: "ar" | "en";
  currency: string;
  country: string;
  timezone: string;
  taxEnabled: boolean;
  taxRate: number;
  ownerName: string;
  username: string;
  password: string;
  pin?: string;
}

export interface SessionResponse {
  token: string;
  expiresAt: string;
  user: PublicUser;
  permissions: Permission[];
}

export interface MeResponse {
  user: PublicUser;
  permissions: Permission[];
  session: {
    expiresAt: string;
  };
}

export interface CreateUserInput {
  username: string;
  displayName: string;
  role: UserRole;
  password: string;
  pin?: string;
}

export interface UpdateUserInput {
  displayName?: string;
  role?: UserRole;
  active?: boolean;
  password?: string;
  pin?: string | null;
}

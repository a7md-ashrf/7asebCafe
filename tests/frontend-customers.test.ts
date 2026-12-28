import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient, ApiRequestOptions } from "../frontend/src/lib/api-client";
import { createCouponsApi } from "../frontend/src/lib/coupons-api";
import { createCustomersApi } from "../frontend/src/lib/customers-api";
import { createOrdersApi } from "../frontend/src/lib/orders-api";

function recordingClient() {
  const calls: Array<{ path: string; options: ApiRequestOptions | undefined }> = [];
  const client: ApiClient = {
    async request<T>(path: string, options?: ApiRequestOptions): Promise<T> {
      calls.push({ path, options });
      if (path.startsWith("/api/orders/")) return { order: { id: "o1" } } as T;
      if (path === "/api/coupons" && options === undefined) {
        return { coupons: [{ id: "cp1" }] } as T;
      }
      if (path === "/api/coupons" && options?.method === "POST") {
        return { coupon: { id: "cp2" } } as T;
      }
      if (path.startsWith("/api/coupons/") && options?.method === "PUT") {
        return { coupon: { id: "cp1" } } as T;
      }
      if (path.startsWith("/api/coupons/") && options?.method === "DELETE") {
        return { ok: true } as T;
      }
      if (path.includes("/loyalty")) return { customer: { id: "c1", loyaltyPoints: 20 } } as T;
      if (
        options === undefined &&
        (path === "/api/customers" || path.startsWith("/api/customers?"))
      ) {
        return { customers: [{ id: "c1" }] } as T;
      }
      if (path === "/api/customers" && options?.method === "POST") {
        return { customer: { id: "c2" } } as T;
      }
      if (path.startsWith("/api/customers/") && options === undefined) {
        return { customer: { id: "c1" } } as T;
      }
      if (path.startsWith("/api/customers/") && options?.method === "PATCH") {
        return { customer: { id: "c1" } } as T;
      }
      if (path.startsWith("/api/customers/") && options?.method === "DELETE") {
        return { ok: true } as T;
      }
      throw new Error(`Unexpected request ${path}`);
    },
  };
  return { calls, client };
}

test("customers API client builds query strings and customer endpoints", async () => {
  const { calls, client } = recordingClient();
  const api = createCustomersApi(client);

  const list = await api.list({ search: "mona", active: true });
  assert.equal(list[0]?.id, "c1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/customers?search=mona&active=true",
    options: undefined,
  });
  await api.list();
  assert.deepEqual(calls.at(-1), { path: "/api/customers", options: undefined });

  const created = await api.create({ name: "Mona", phone: "01001234567" });
  assert.equal(created.id, "c2");
  assert.deepEqual(calls.at(-1), {
    path: "/api/customers",
    options: { method: "POST", body: { name: "Mona", phone: "01001234567" } },
  });

  await api.get("c 1");
  assert.deepEqual(calls.at(-1), { path: "/api/customers/c%201", options: undefined });

  await api.update("c1", { active: false });
  assert.deepEqual(calls.at(-1), {
    path: "/api/customers/c1",
    options: { method: "PATCH", body: { active: false } },
  });

  const adjusted = await api.adjustLoyalty("c1", { points: 5, reason: "Bonus" });
  assert.equal(adjusted.loyaltyPoints, 20);
  assert.deepEqual(calls.at(-1), {
    path: "/api/customers/c1/loyalty",
    options: { method: "POST", body: { points: 5, reason: "Bonus" } },
  });

  await api.remove("c1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/customers/c1",
    options: { method: "DELETE" },
  });
});

test("coupons API client and order coupon endpoints use expected paths and payloads", async () => {
  const { calls, client } = recordingClient();
  const coupons = createCouponsApi(client);

  const list = await coupons.list();
  assert.equal(list[0]?.id, "cp1");
  assert.deepEqual(calls.at(-1), { path: "/api/coupons", options: undefined });

  const created = await coupons.create({
    code: "SAVE10",
    adjustment: { type: "fixed", amountMinor: 1000 },
    maxUses: 2,
    active: true,
  });
  assert.equal(created.id, "cp2");
  assert.deepEqual(calls.at(-1), {
    path: "/api/coupons",
    options: {
      method: "POST",
      body: {
        code: "SAVE10",
        adjustment: { type: "fixed", amountMinor: 1000 },
        maxUses: 2,
        active: true,
      },
    },
  });

  await coupons.update("cp 1", {
    code: "SAVE15",
    adjustment: { type: "percent", basisPoints: 1500 },
    active: false,
  });
  assert.deepEqual(calls.at(-1), {
    path: "/api/coupons/cp%201",
    options: {
      method: "PUT",
      body: {
        code: "SAVE15",
        adjustment: { type: "percent", basisPoints: 1500 },
        active: false,
      },
    },
  });

  await coupons.remove("cp1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/coupons/cp1",
    options: { method: "DELETE" },
  });

  const orders = createOrdersApi(client);
  const applied = await orders.applyCoupon("order/1", "SAVE10");
  assert.equal(applied.id, "o1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/order%2F1/coupon",
    options: { method: "POST", body: { code: "SAVE10" } },
  });
  await orders.removeCoupon("order/1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/order%2F1/coupon",
    options: { method: "DELETE" },
  });
});

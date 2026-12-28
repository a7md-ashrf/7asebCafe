import assert from "node:assert/strict";
import test from "node:test";
import {
  basisPointsToPercentInput,
  minorToAmountInput,
  parseAmountToMinor,
  parsePercentToBasisPoints,
} from "../frontend/src/lib/amount";
import type { ApiClient, ApiRequestOptions } from "../frontend/src/lib/api-client";
import { createOrdersApi, type Order } from "../frontend/src/lib/orders-api";
import { createPaymentMethodsApi } from "../frontend/src/lib/payments-api";
import { createStoreApi } from "../frontend/src/lib/store-api";

test("amount helpers parse and format minor units and basis points", () => {
  assert.equal(parseAmountToMinor("0"), 0);
  assert.equal(parseAmountToMinor("12"), 1200);
  assert.equal(parseAmountToMinor("12.3"), 1230);
  assert.equal(parseAmountToMinor("12.34"), 1234);
  assert.equal(parseAmountToMinor(" 5.50 "), 550);
  assert.equal(parseAmountToMinor("10000000.00"), 1_000_000_000);
  for (const invalid of ["", " ", "-1", "1.234", "abc", "1,000", "10000000.01", ".5", "5."]) {
    assert.equal(parseAmountToMinor(invalid), null, invalid);
  }

  assert.equal(minorToAmountInput(0), "0.00");
  assert.equal(minorToAmountInput(5), "0.05");
  assert.equal(minorToAmountInput(1234), "12.34");
  assert.equal(minorToAmountInput(-50), "0.00");

  assert.equal(parsePercentToBasisPoints("0"), 0);
  assert.equal(parsePercentToBasisPoints("14"), 1400);
  assert.equal(parsePercentToBasisPoints("14.25"), 1425);
  assert.equal(parsePercentToBasisPoints("0.5"), 50);
  assert.equal(parsePercentToBasisPoints("100"), 10_000);
  for (const invalid of ["", "-1", "100.01", "1.234", "abc"]) {
    assert.equal(parsePercentToBasisPoints(invalid), null, invalid);
  }

  assert.equal(basisPointsToPercentInput(0), "0");
  assert.equal(basisPointsToPercentInput(50), "0.5");
  assert.equal(basisPointsToPercentInput(1400), "14");
  assert.equal(basisPointsToPercentInput(1425), "14.25");
  assert.equal(basisPointsToPercentInput(10_000), "100");
});

test("orders API client builds encoded paths, methods, and payloads", async () => {
  const calls: Array<{ path: string; options: ApiRequestOptions | undefined }> = [];
  const client: ApiClient = {
    async request<T>(path: string, options?: ApiRequestOptions): Promise<T> {
      calls.push({ path, options });
      if (path.includes("/items")) return { order: { id: "order-1" } } as T;
      if (path.includes("/refunds")) return { order: { id: "order-1" } } as T;
      return { order: { id: "order-1" }, orders: [{ id: "order-1" }] } as T;
    },
  };
  const api = createOrdersApi(client);

  const list = await api.list({ status: "open", orderType: "dine_in" });
  assert.equal(list[0]?.id, "order-1");
  assert.equal(calls.at(-1)?.path, "/api/orders?status=open&orderType=dine_in");
  assert.equal(calls.at(-1)?.options, undefined);
  await api.list();
  assert.equal(calls.at(-1)?.path, "/api/orders");

  const order = await api.get("order/1");
  assert.equal(order.id, "order-1");
  assert.equal(calls.at(-1)?.path, "/api/orders/order%2F1");

  await api.create({ orderType: "takeaway", notes: "Table 2" });
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders",
    options: { method: "POST", body: { orderType: "takeaway", notes: "Table 2" } },
  });

  await api.update("o1", { notes: "Updated" });
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1",
    options: { method: "PATCH", body: { notes: "Updated" } },
  });

  await api.addItem("o1", { productId: "p1", quantity: 2 });
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1/items",
    options: { method: "POST", body: { productId: "p1", quantity: 2 } },
  });

  await api.updateItem("o1", "i 1", { quantity: 3, addons: [{ addonId: "a1", quantity: 2 }] });
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1/items/i%201",
    options: {
      method: "PATCH",
      body: { quantity: 3, addons: [{ addonId: "a1", quantity: 2 }] },
    },
  });

  await api.removeItem("o1", "i1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1/items/i1",
    options: { method: "DELETE" },
  });

  await api.hold("o1");
  assert.deepEqual(calls.at(-1), { path: "/api/orders/o1/hold", options: { method: "POST" } });
  await api.resume("o1");
  assert.deepEqual(calls.at(-1), { path: "/api/orders/o1/resume", options: { method: "POST" } });
  await api.cancel("o1", "Customer left");
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1/cancel",
    options: { method: "POST", body: { reason: "Customer left" } },
  });
  await api.cancel("o1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1/cancel",
    options: { method: "POST", body: {} },
  });

  await api.recordPayment("o1", {
    methodId: "m1",
    amountMinor: 500,
    tenderedMinor: 1000,
    reference: "AUTH",
  });
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1/payments",
    options: {
      method: "POST",
      body: { methodId: "m1", amountMinor: 500, tenderedMinor: 1000, reference: "AUTH" },
    },
  });
  await api.complete("o1");
  assert.deepEqual(calls.at(-1), { path: "/api/orders/o1/complete", options: { method: "POST" } });
  await api.refund("o1", { methodId: "m1", amountMinor: 200, reason: "Cold" });
  assert.deepEqual(calls.at(-1), {
    path: "/api/orders/o1/refunds",
    options: { method: "POST", body: { methodId: "m1", amountMinor: 200, reason: "Cold" } },
  });

  const typed: Order = order;
  assert.equal(typed.id, "order-1");
});

test("payment methods and store profile clients use the expected endpoints", async () => {
  const calls: Array<{ path: string; options: ApiRequestOptions | undefined }> = [];
  const client: ApiClient = {
    async request<T>(path: string, options?: ApiRequestOptions): Promise<T> {
      calls.push({ path, options });
      if (path === "/api/payment-methods" && (!options || options.method === "GET")) {
        return { methods: [{ id: "m1", name: "Cash" }] } as T;
      }
      if (path === "/api/payment-methods" && options?.method === "POST") {
        return { method: { id: "m2", name: "Wallet" } } as T;
      }
      if (path === "/api/payment-methods/m2" && options?.method === "PATCH") {
        return { method: { id: "m2", name: "E-Wallet" } } as T;
      }
      if (path === "/api/payment-methods/m2" && options?.method === "DELETE") {
        return { ok: true } as T;
      }
      return { profile: { storeName: "7aseb", currency: "SAR" } } as T;
    },
  };

  const payments = createPaymentMethodsApi(client);
  const list = await payments.list();
  assert.equal(list[0]?.id, "m1");
  assert.equal(calls.at(-1)?.path, "/api/payment-methods");

  await payments.create({ name: "Wallet", kind: "custom", sortOrder: 2 });
  assert.deepEqual(calls.at(-1), {
    path: "/api/payment-methods",
    options: { method: "POST", body: { name: "Wallet", kind: "custom", sortOrder: 2 } },
  });
  await payments.update("m2", { active: false });
  assert.deepEqual(calls.at(-1), {
    path: "/api/payment-methods/m2",
    options: { method: "PATCH", body: { active: false } },
  });
  await payments.remove("m2");
  assert.deepEqual(calls.at(-1), {
    path: "/api/payment-methods/m2",
    options: { method: "DELETE" },
  });

  const store = createStoreApi(client);
  const profile = await store.getProfile();
  assert.equal(profile.currency, "SAR");
  assert.equal(calls.at(-1)?.path, "/api/store/profile");
});

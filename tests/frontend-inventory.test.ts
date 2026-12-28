import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient, ApiRequestOptions } from "../frontend/src/lib/api-client";
import { createInventoryApi } from "../frontend/src/lib/inventory-api";
import {
  formatQuantityMilli,
  formatSignedQuantityMilli,
  parseQuantityToMilli,
  parseSignedQuantityToMilli,
} from "../frontend/src/lib/inventory-format";

function recordingClient() {
  const calls: Array<{ path: string; options: ApiRequestOptions | undefined }> = [];
  const client: ApiClient = {
    async request<T>(path: string, options?: ApiRequestOptions): Promise<T> {
      calls.push({ path, options });
      if (path.includes("/movements") && options?.method === "POST") {
        return { item: { id: "i1" }, movement: { id: "m1" } } as T;
      }
      if (path.startsWith("/api/inventory/movements")) {
        return { movements: [{ id: "m1" }] } as T;
      }
      if (path.startsWith("/api/inventory/recipes")) {
        if (options?.method === "PUT") {
          return { recipe: { productId: "p 1", lines: [] } } as T;
        }
        return { recipes: [{ productId: "p1", lines: [] }] } as T;
      }
      if (path.startsWith("/api/inventory/suppliers")) {
        if (options?.method === "DELETE") return { ok: true } as T;
        if (path.split("?")[0] === "/api/inventory/suppliers" && options === undefined) {
          return { suppliers: [{ id: "s1" }] } as T;
        }
        return { supplier: { id: "s1" } } as T;
      }
      if (path.startsWith("/api/inventory/items")) {
        if (options?.method === "DELETE") return { ok: true } as T;
        if (path.split("?")[0] === "/api/inventory/items" && options === undefined) {
          return { items: [{ id: "i1" }] } as T;
        }
        return { item: { id: "i1" } } as T;
      }
      throw new Error(`Unexpected request ${path}`);
    },
  };
  return { calls, client };
}

test("inventory API client builds supplier and item requests with encoded ids", async () => {
  const { calls, client } = recordingClient();
  const api = createInventoryApi(client);

  const suppliers = await api.listSuppliers({ search: "roast", active: true });
  assert.equal(suppliers[0]?.id, "s1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/suppliers?search=roast&active=true",
    options: undefined,
  });
  await api.listSuppliers();
  assert.deepEqual(calls.at(-1), { path: "/api/inventory/suppliers", options: undefined });

  await api.createSupplier({
    name: "Roasters",
    contactName: "",
    phone: "",
    email: "",
    notes: "",
    active: true,
  });
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/suppliers",
    options: {
      method: "POST",
      body: { name: "Roasters", contactName: "", phone: "", email: "", notes: "", active: true },
    },
  });
  await api.updateSupplier("s 1", { active: false });
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/suppliers/s%201",
    options: { method: "PATCH", body: { active: false } },
  });
  await api.deleteSupplier("s1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/suppliers/s1",
    options: { method: "DELETE" },
  });

  const items = await api.listItems({ active: false });
  assert.equal(items[0]?.id, "i1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/items?active=false",
    options: undefined,
  });
  await api.getItem("i 1");
  assert.deepEqual(calls.at(-1), { path: "/api/inventory/items/i%201", options: undefined });
  await api.createItem({
    name: "Milk",
    unit: "ml",
    supplierId: "s1",
    reorderLevelMilli: 1000,
    openingStockMilli: 5000,
    notes: "",
    active: true,
  });
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/items",
    options: {
      method: "POST",
      body: {
        name: "Milk",
        unit: "ml",
        supplierId: "s1",
        reorderLevelMilli: 1000,
        openingStockMilli: 5000,
        notes: "",
        active: true,
      },
    },
  });
  await api.updateItem("i1", { reorderLevelMilli: 500 });
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/items/i1",
    options: { method: "PATCH", body: { reorderLevelMilli: 500 } },
  });
  await api.deleteItem("i1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/items/i1",
    options: { method: "DELETE" },
  });
});

test("inventory API client builds movement and recipe requests", async () => {
  const { calls, client } = recordingClient();
  const api = createInventoryApi(client);

  const recorded = await api.recordMovement("i 1", {
    type: "waste",
    quantityMilli: 500,
    note: "Expired",
  });
  assert.equal(recorded.movement.id, "m1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/items/i%201/movements",
    options: { method: "POST", body: { type: "waste", quantityMilli: 500, note: "Expired" } },
  });

  const movements = await api.listMovements({ itemId: "i1", type: "usage", limit: 200 });
  assert.equal(movements[0]?.id, "m1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/movements?itemId=i1&type=usage&limit=200",
    options: undefined,
  });
  await api.listMovements();
  assert.deepEqual(calls.at(-1), { path: "/api/inventory/movements", options: undefined });

  const recipes = await api.listRecipes();
  assert.equal(recipes[0]?.productId, "p1");
  assert.deepEqual(calls.at(-1), { path: "/api/inventory/recipes", options: undefined });
  const saved = await api.saveRecipe("p 1", { items: [{ itemId: "i1", quantityMilli: 1500 }] });
  assert.equal(saved.productId, "p 1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/inventory/recipes/p%201",
    options: {
      method: "PUT",
      body: { items: [{ itemId: "i1", quantityMilli: 1500 }] },
    },
  });
});

test("inventory quantity helpers parse decimals and format milli quantities", () => {
  assert.equal(parseQuantityToMilli("0"), 0);
  assert.equal(parseQuantityToMilli(" 1.5 "), 1500);
  assert.equal(parseQuantityToMilli("18.005"), 18005);
  assert.equal(parseQuantityToMilli("1000000"), 1_000_000_000);
  for (const invalid of ["", "-1", "1.2345", "abc", "1000000.001", "1,5"]) {
    assert.equal(parseQuantityToMilli(invalid), null, invalid);
  }
  assert.equal(parseSignedQuantityToMilli("-1.5"), -1500);
  assert.equal(parseSignedQuantityToMilli("2.25"), 2250);
  assert.equal(parseSignedQuantityToMilli("-0"), -0);
  assert.equal(parseSignedQuantityToMilli("+1"), null);

  assert.equal(formatQuantityMilli(1500), "1.5");
  assert.equal(formatQuantityMilli(2000), "2");
  assert.equal(formatQuantityMilli(250), "0.25");
  assert.equal(formatQuantityMilli(5), "0.005");
  assert.equal(formatQuantityMilli(0), "0");
  assert.equal(formatQuantityMilli(-500), "-0.5");
  assert.equal(formatQuantityMilli(-1234), "-1.234");
  assert.equal(formatSignedQuantityMilli(1500), "+1.5");
  assert.equal(formatSignedQuantityMilli(-1500), "-1.5");
  assert.equal(formatSignedQuantityMilli(0), "0");
});

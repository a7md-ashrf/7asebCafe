import assert from "node:assert/strict";
import test from "node:test";
import type { ApiClient, ApiRequestOptions } from "../frontend/src/lib/api-client";
import { createKitchenApi } from "../frontend/src/lib/kitchen-api";
import { createTablesApi } from "../frontend/src/lib/tables-api";

function recordingClient(responseFor: (path: string, options?: ApiRequestOptions) => unknown) {
  const calls: Array<{ path: string; options: ApiRequestOptions | undefined }> = [];
  const client: ApiClient = {
    async request<T>(path: string, options?: ApiRequestOptions): Promise<T> {
      calls.push({ path, options });
      return responseFor(path, options) as T;
    },
  };
  return { calls, client };
}

test("tables API client builds floor and table endpoints and payloads", async () => {
  const { calls, client } = recordingClient((path, options) => {
    if (path === "/api/tables/floors" && options?.method === "POST") {
      return { floor: { id: "f1", name: "Main" } };
    }
    if (path === "/api/tables/floors" && options === undefined) {
      return { floors: [{ id: "f1", name: "Main" }] };
    }
    if (path === "/api/tables/floors/f1" && options?.method === "PATCH") {
      return { floor: { id: "f1", name: "Indoor" } };
    }
    if (path === "/api/tables/floors/f1" && options?.method === "DELETE") {
      return { ok: true };
    }
    if (path === "/api/tables/tables" && options?.method === "POST") {
      return { table: { id: "t1", name: "T1" } };
    }
    if (path === "/api/tables/tables" && options === undefined) {
      return { tables: [{ id: "t1", name: "T1" }] };
    }
    if (path === "/api/tables/tables/t1" && options?.method === "PATCH") {
      return { table: { id: "t1", name: "T2" } };
    }
    if (path === "/api/tables/tables/t1" && options?.method === "DELETE") {
      return { ok: true };
    }
    throw new Error(`Unexpected request ${path}`);
  });
  const api = createTablesApi(client);

  const floors = await api.listFloors();
  assert.equal(floors[0]?.id, "f1");
  assert.deepEqual(calls.at(-1), { path: "/api/tables/floors", options: undefined });

  await api.createFloor({ name: "Main", sortOrder: 1 });
  assert.deepEqual(calls.at(-1), {
    path: "/api/tables/floors",
    options: { method: "POST", body: { name: "Main", sortOrder: 1 } },
  });
  await api.updateFloor("f1", { name: "Indoor" });
  assert.deepEqual(calls.at(-1), {
    path: "/api/tables/floors/f1",
    options: { method: "PATCH", body: { name: "Indoor" } },
  });
  await api.removeFloor("f1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/tables/floors/f1",
    options: { method: "DELETE" },
  });

  const tables = await api.listTables();
  assert.equal(tables[0]?.id, "t1");
  assert.deepEqual(calls.at(-1), { path: "/api/tables/tables", options: undefined });
  await api.createTable({ floorId: "f1", name: "T1", seats: 4 });
  assert.deepEqual(calls.at(-1), {
    path: "/api/tables/tables",
    options: { method: "POST", body: { floorId: "f1", name: "T1", seats: 4 } },
  });
  await api.updateTable("t1", { name: "T2", active: false });
  assert.deepEqual(calls.at(-1), {
    path: "/api/tables/tables/t1",
    options: { method: "PATCH", body: { name: "T2", active: false } },
  });
  await api.removeTable("t1");
  assert.deepEqual(calls.at(-1), {
    path: "/api/tables/tables/t1",
    options: { method: "DELETE" },
  });
});

test("kitchen API client lists tickets and updates item statuses", async () => {
  const { calls, client } = recordingClient((path, options) => {
    if (path === "/api/kitchen/tickets" && options === undefined) {
      return { tickets: [{ orderId: "o1", orderNumber: 1, items: [] }] };
    }
    if (path === "/api/kitchen/tickets/o%2F1/items" && options?.method === "PATCH") {
      return { ticket: null };
    }
    throw new Error(`Unexpected request ${path}`);
  });
  const api = createKitchenApi(client);

  const tickets = await api.listTickets();
  assert.equal(tickets[0]?.orderId, "o1");
  assert.deepEqual(calls.at(-1), { path: "/api/kitchen/tickets", options: undefined });

  const updated = await api.updateTicketItems("o/1", {
    itemIds: ["i1", "i2"],
    kitchenStatus: "ready",
  });
  assert.equal(updated, null);
  assert.deepEqual(calls.at(-1), {
    path: "/api/kitchen/tickets/o%2F1/items",
    options: {
      method: "PATCH",
      body: { itemIds: ["i1", "i2"], kitchenStatus: "ready" },
    },
  });
});

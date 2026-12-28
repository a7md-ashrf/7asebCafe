import assert from "node:assert/strict";
import test from "node:test";
import {
  ApiError,
  createApiClient,
  type ApiClient,
  type ApiRequestOptions,
} from "../frontend/src/lib/api-client";
import { createSettingsApi, type AppSettings } from "../frontend/src/lib/settings-api";

const sampleSettings: AppSettings = {
  storeName: "7aseb",
  locale: "ar",
  currency: "EGP",
  country: "EG",
  timezone: "Africa/Cairo",
  taxEnabled: false,
  taxRate: 0,
  setupCompleted: false,
};

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  return new Response(JSON.stringify(body), { ...init, headers });
}

const validationErrorFetch: typeof fetch = async () =>
  jsonResponse(
    {
      error: {
        code: "validation_error",
        message: "Validation failed",
        issues: [{ field: "locale", message: "Locale must be ar or en" }],
        operationId: "server-operation",
      },
    },
    { status: 400, headers: { "x-operation-id": "header-operation" } },
  );

test("createApiClient sends JSON requests with an operation id and parses JSON responses", async () => {
  const calls: Array<{ url: string; options: RequestInit | undefined }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), options: init });
    return jsonResponse({ settings: sampleSettings });
  };
  const client = createApiClient({
    origin: "http://127.0.0.1:3001/",
    fetchImpl,
    createOperationId: () => "fixed-operation",
    getAuthToken: () => "session-token",
  });

  const result = await client.request<{ settings: AppSettings }>("/api/settings", {
    method: "PATCH",
    body: { locale: "en" },
  });

  assert.deepEqual(result, { settings: sampleSettings });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "http://127.0.0.1:3001/api/settings");
  assert.equal(calls[0].options?.method, "PATCH");
  assert.equal(calls[0].options?.body, JSON.stringify({ locale: "en" }));
  assert.equal(calls[0].options?.credentials, "same-origin");
  const headers = calls[0].options?.headers as Record<string, string>;
  assert.equal(headers.Accept, "application/json");
  assert.equal(headers["Content-Type"], "application/json");
  assert.equal(headers["X-Operation-Id"], "fixed-operation");
  assert.equal(headers.Authorization, "Bearer session-token");
});

test("createApiClient maps structured error envelopes to ApiError", async () => {
  const client = createApiClient({
    origin: "http://127.0.0.1:3001",
    fetchImpl: validationErrorFetch,
  });

  await assert.rejects(
    client.request("/api/settings", { method: "PATCH", body: { locale: "fr" } }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 400);
      assert.equal(error.code, "validation_error");
      assert.equal(error.message, "Validation failed");
      assert.deepEqual(error.issues, [{ field: "locale", message: "Locale must be ar or en" }]);
      assert.equal(error.operationId, "server-operation");
      return true;
    },
  );
});

test("createApiClient falls back gracefully for non-JSON errors and invalid success bodies", async () => {
  const errorClient = createApiClient({
    origin: "http://127.0.0.1:3001",
    createOperationId: () => "client-operation",
    fetchImpl: async () =>
      new Response("<html>bad gateway</html>", {
        status: 502,
        headers: { "x-operation-id": "header-operation" },
      }),
  });

  await assert.rejects(errorClient.request("/api/settings"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "http_error");
    assert.equal(error.status, 502);
    assert.equal(error.message, "Request failed with status 502");
    assert.equal(error.operationId, "header-operation");
    return true;
  });

  const invalidSuccessClient = createApiClient({
    origin: "http://127.0.0.1:3001",
    createOperationId: () => "client-operation",
    fetchImpl: async () => new Response("not json", { status: 200 }),
  });

  await assert.rejects(invalidSuccessClient.request("/api/settings"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "invalid_response");
    assert.equal(error.operationId, "client-operation");
    return true;
  });
});

test("createApiClient wraps network failures and aborted requests", async () => {
  const networkClient = createApiClient({
    origin: "http://127.0.0.1:3001",
    createOperationId: () => "network-operation",
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
  });

  await assert.rejects(networkClient.request("/api/settings"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, "network_error");
    assert.equal(error.status, 0);
    assert.equal(error.operationId, "network-operation");
    return true;
  });

  const controller = new AbortController();
  controller.abort();
  const abortedClient = createApiClient({
    origin: "http://127.0.0.1:3001",
    createOperationId: () => "abort-operation",
    fetchImpl: async () => {
      throw new DOMException("Aborted", "AbortError");
    },
  });

  await assert.rejects(
    abortedClient.request("/api/settings", { signal: controller.signal }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "request_aborted");
      assert.equal(error.operationId, "abort-operation");
      return true;
    },
  );
});

test("createApiClient rejects paths outside /api on the configured origin", async () => {
  let fetchCalled = false;
  const client = createApiClient({
    origin: "http://127.0.0.1:3001",
    fetchImpl: async () => {
      fetchCalled = true;
      return jsonResponse({});
    },
  });

  for (const path of [
    "/settings",
    "https://evil.example/api/settings",
    "//evil.example/api/settings",
    "/api/../secret",
  ]) {
    await assert.rejects(client.request(path), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "invalid_path");
      return true;
    });
  }
  assert.equal(fetchCalled, false);
});

test("createSettingsApi delegates get and update to the injected client", async () => {
  const requests: Array<{ path: string; options: ApiRequestOptions | undefined }> = [];
  const fakeClient: ApiClient = {
    async request<T>(path: string, options?: ApiRequestOptions): Promise<T> {
      requests.push({ path, options });
      return { settings: { ...sampleSettings, locale: "en" } } as T;
    },
  };
  const settingsApi = createSettingsApi(fakeClient);

  const loaded = await settingsApi.get();
  assert.equal(loaded.locale, "en");
  const updated = await settingsApi.update({ locale: "en", storeName: "Café" });
  assert.equal(updated.storeName, "7aseb");
  assert.deepEqual(requests[0], { path: "/api/settings", options: undefined });
  assert.deepEqual(requests[1], {
    path: "/api/settings",
    options: { method: "PATCH", body: { locale: "en", storeName: "Café" } },
  });
});

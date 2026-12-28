import assert from "node:assert/strict";
import test from "node:test";
import { CONTENT_SECURITY_POLICY, createSecureWebPreferences } from "../shared/security-policy";
import { createMainWindowOptions } from "../main/window-options";

test("content security policy blocks plugins, framing, and eval", () => {
  assert.match(CONTENT_SECURITY_POLICY, /default-src 'self'/);
  assert.match(CONTENT_SECURITY_POLICY, /object-src 'none'/);
  assert.match(CONTENT_SECURITY_POLICY, /frame-ancestors 'none'/);
  assert.doesNotMatch(CONTENT_SECURITY_POLICY, /unsafe-eval/);
});

test("renderer web preferences isolate and sandbox the renderer", () => {
  const prefs = createSecureWebPreferences("/app/dist/main/preload.js");

  assert.equal(prefs.preload, "/app/dist/main/preload.js");
  assert.equal(prefs.nodeIntegration, false);
  assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.sandbox, true);
  assert.equal(prefs.webSecurity, true);
  assert.equal(prefs.allowRunningInsecureContent, false);
  assert.equal(prefs.webviewTag, false);
});

test("main window options apply the branding and secure preferences", () => {
  const options = createMainWindowOptions({
    preloadPath: "/app/dist/main/preload.js",
    iconPath: "/app/frontend/out/brand/7-logo.png",
  });

  assert.equal(options.title, "7aseb");
  assert.equal(options.backgroundColor, "#f6f7fd");
  assert.equal(options.show, false);
  assert.equal(options.icon, "/app/frontend/out/brand/7-logo.png");
  assert.equal(options.webPreferences?.preload, "/app/dist/main/preload.js");
  assert.equal(options.webPreferences?.nodeIntegration, false);
  assert.equal(options.webPreferences?.contextIsolation, true);
});

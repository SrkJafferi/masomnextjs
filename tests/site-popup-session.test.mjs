import assert from "node:assert/strict";
import test from "node:test";

import {
  markPopupSeen,
  SITE_POPUP_SESSION_KEY,
  wasPopupSeen,
} from "../src/components/website/site-popup-session.ts";

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
}

test("uses one stable namespaced key for every route and settings version", () => {
  assert.equal(SITE_POPUP_SESSION_KEY, "masom:website-popup:seen");
});

test("marks and reads a popup seen in the current browser session", () => {
  const storage = memoryStorage();
  assert.equal(wasPopupSeen(storage), false);
  markPopupSeen(storage);
  assert.equal(wasPopupSeen(storage), true);
});

test("unavailable or throwing storage fails safely without crashing", () => {
  const unavailable = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };

  assert.equal(wasPopupSeen(null), false);
  assert.equal(wasPopupSeen(unavailable), false);
  assert.doesNotThrow(() => markPopupSeen(null));
  assert.doesNotThrow(() => markPopupSeen(unavailable));
});

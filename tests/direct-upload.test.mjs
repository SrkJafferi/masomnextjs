import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInThisContext } from "node:vm";

import ts from "typescript";

const require = createRequire(import.meta.url);

function loadTs(path, dependencies = {}) {
  const filename = new URL(path, import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const loadedModule = { exports: {} };
  const localRequire = (name) =>
    Object.hasOwn(dependencies, name) ? dependencies[name] : require(name);
  runInThisContext(`(function(require, module, exports) {${outputText}\n})`, {
    filename: filename.pathname,
  })(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

const imageValidation = loadTs("../src/lib/media/image-validation.ts");

test("detectImageTypeFromBytes recognizes JPEG, PNG, and WebP and rejects non-images", () => {
  assert.equal(
    imageValidation.detectImageTypeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
    "image/jpeg",
  );
  assert.equal(
    imageValidation.detectImageTypeFromBytes(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    ),
    "image/png",
  );
  assert.equal(
    imageValidation.detectImageTypeFromBytes(
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
    ),
    "image/webp",
  );
  assert.equal(
    imageValidation.detectImageTypeFromBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00])),
    null,
  );
});

test("isValidUuidImageName enforces server-generated UUID format and matching extension", () => {
  const uuidJpg = "11111111-2222-3333-4444-555555555555.jpg";
  assert.equal(imageValidation.isValidUuidImageName(uuidJpg, "image/jpeg"), true);
  assert.equal(imageValidation.isValidUuidImageName(uuidJpg, "image/png"), false);
  assert.equal(imageValidation.isValidUuidImageName("../evil.jpg"), false);
  assert.equal(imageValidation.isValidUuidImageName("custom-name.jpg"), false);
});

test("verifyUploadedCmsImage checks magic bytes over Range fetch and deletes spoofed uploads", async () => {
  const removed = [];
  const validPath = "11111111-2222-3333-4444-555555555555.jpg";
  const storage = loadTs("../src/lib/media/storage.ts", {
    "server-only": {},
    "@/config/env": {
      getSupabasePublicEnv: () => ({
        url: "https://example.supabase.co",
        anonKey: "anon",
      }),
    },
    "@/lib/supabase/server": {
      createSupabaseServerClient: async () => ({
        storage: {
          from: (bucket) => ({
            remove: async (paths) => {
              removed.push({ bucket, paths });
              return { error: null };
            },
          }),
        },
      }),
    },
    "./image-validation": imageValidation,
  });

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(
        url,
        `https://example.supabase.co/storage/v1/object/public/programs/${validPath}`,
      );
      assert.equal(init.headers.Range, "bytes=0-11");
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]), {
        status: 206,
      });
    };
    const okResult = await storage.verifyUploadedCmsImage("programs", validPath);
    assert.deepEqual(okResult, { ok: true, path: validPath });
    assert.equal(removed.length, 0);

    // Spoofed executable uploaded with .jpg name must be rejected and deleted.
    globalThis.fetch = async () =>
      new Response(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]), { status: 206 });
    const badResult = await storage.verifyUploadedCmsImage("programs", validPath);
    assert.equal(badResult.ok, false);
    assert.deepEqual(removed, [{ bucket: "programs", paths: [validPath] }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

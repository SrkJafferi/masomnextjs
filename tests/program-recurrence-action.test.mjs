import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInThisContext } from "node:vm";

import ts from "typescript";

const require = createRequire(import.meta.url);

// Load the real validation/action code with service boundaries replaced below.
// No Supabase credentials, network calls, or production writes are used.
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

const validation = loadTs("../src/lib/cms/validation.ts");
const recurrence = loadTs("../src/features/programs/recurrence.ts");
const schema = loadTs("../src/features/programs/schema.ts", {
  "@/lib/cms/validation": validation,
  "./recurrence": recurrence,
});

function actionHarness({
  existing = null,
  createdCount,
  skippedCount = 0,
  databaseError = null,
  uploadReferences = 0,
} = {}) {
  const recurringSaves = [];
  const inserts = [];
  const updates = [];
  const uploads = [];
  const removed = [];
  const revalidations = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "admin" } } }) },
    rpc(name, args) {
      assert.equal(name, "save_program_recurrence");
      recurringSaves.push(args);
      return {
        single: async () => ({
          data: databaseError
            ? null
            : {
                program_id: args.p_id ?? "new-program",
                created_count: createdCount ?? args.p_dates.length,
                skipped_count: skippedCount,
                previous_poster_path: existing?.poster_path ?? null,
              },
          error: databaseError,
        }),
      };
    },
    from(table) {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: { role: "admin" } }) }),
          }),
        };
      }
      assert.equal(table, "programs");
      return {
        select: () => ({ eq: async () => ({ count: uploadReferences, error: null }) }),
        insert(row) {
          inserts.push(row);
          return {
            select: () => ({
              single: async () => ({ data: { id: "new-program" }, error: databaseError }),
            }),
          };
        },
        update(values) {
          return {
            eq: (column, id) => {
              assert.equal(column, "id");
              updates.push({ id, values });
              return {
                select: () => ({
                  maybeSingle: async () => ({ data: { id }, error: databaseError }),
                }),
              };
            },
          };
        },
      };
    },
  };
  const actions = loadTs("../src/features/programs/actions.ts", {
    "next/cache": {
      revalidatePath: (path) => revalidations.push(path),
      revalidateTag: (tag) => revalidations.push(tag),
    },
    "@/lib/cms/activity": { logAdminActivity: async () => {} },
    "@/lib/cms/diagnostics": {
      newProgramCorrelationId: () => "PRG-TEST",
      logAdminDiagnostic: async () => {},
      safeDiagnosticMessage: (error) => String(error),
    },
    "@/lib/cms/logging": { logCmsError: () => {} },
    "@/lib/media/storage": {
      CMS_BUCKETS: { programs: "programs" },
      uploadImage: async (bucket, file) => {
        uploads.push({ bucket, file });
        return { ok: true, path: "shared-poster.webp" };
      },
      verifyUploadedCmsImage: async (bucket, path) => {
        uploads.push({ bucket, path });
        return { ok: true, path };
      },
      deleteImage: async (bucket, path) => removed.push({ bucket, path }),
    },
    "@/lib/supabase/server": { createSupabaseServerClient: async () => client },
    "./media": {},
    "./queries": {
      getProgramById: async (id) => (existing?.id === id ? existing : null),
    },
    "./recurrence": recurrence,
    "./schema": schema,
  });
  return {
    ...actions,
    recurringSaves,
    inserts,
    updates,
    uploads,
    removed,
    revalidations,
  };
}

function dailyForm(overrides = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    title: "Daily Majlis",
    description: "Same program each day",
    start_date: "2026-10-22",
    end_date: "",
    start_time: "19:00",
    end_time: "20:00",
    location: "MASOM",
    link_url: "",
    is_published: "true",
    sort_order: "0",
    repeat_enabled: "true",
    recurrence_frequency: "daily",
    recurrence_last_date: "2026-10-24",
    ...overrides,
  }))
    form.set(key, value);
  return form;
}

test("daily add sends all dates and one uploaded poster to the recurrence transaction", async () => {
  const harness = actionHarness();
  const form = dailyForm();
  form.set("poster", new File(["poster"], "poster.webp", { type: "image/webp" }));
  const result = await harness.createProgram(validation.idleResult, form);
  assert.equal(result.status, "success");
  assert.equal(harness.recurringSaves.length, 1);
  assert.equal(harness.inserts.length, 0);
  const save = harness.recurringSaves[0];
  assert.deepEqual(save.p_dates, ["2026-10-22", "2026-10-23", "2026-10-24"]);
  assert.equal(save.p_id, null);
  assert.equal(harness.uploads.length, 1);
  assert.equal(save.p_program.poster_path, "shared-poster.webp");
  assert.equal(save.p_program.start_time, "19:00");
  assert.equal(save.p_program.end_time, "20:00");
  assert.equal(save.p_program.end_date, null);
  assert.equal(save.p_program.is_published, true);
  assert.ok(harness.revalidations.includes("/admin/programs"));
});

test("add reports skipped dates and removes a new unused upload when all dates exist", async () => {
  const partial = actionHarness({ createdCount: 2, skippedCount: 1 });
  const result = await partial.createProgram(validation.idleResult, dailyForm());
  assert.equal(result.status, "success");
  assert.match(result.message, /2 recurring programs created.*1 existing/);
  const complete = actionHarness({ createdCount: 0, skippedCount: 3 });
  const form = dailyForm();
  form.set("poster", new File(["poster"], "poster.webp", { type: "image/webp" }));
  assert.equal(
    (await complete.createProgram(validation.idleResult, form)).status,
    "success",
  );
  assert.deepEqual(complete.removed, [
    { bucket: "programs", path: "shared-poster.webp" },
  ]);
  assert.equal(complete.revalidations.length, 0);
});

test("daily action rejects missing, reversed, impossible and excessive ranges before writing", async () => {
  for (const recurrence_last_date of ["", "2026-10-21", "2026-02-30", "9999-12-31"]) {
    const harness = actionHarness();
    const result = await harness.createProgram(
      validation.idleResult,
      dailyForm({ recurrence_last_date }),
    );
    assert.equal(result.status, "error");
    assert.equal(result.values.start_date, "2026-10-22");
    assert.equal(harness.recurringSaves.length, 0);
    assert.equal(harness.inserts.length, 0);
    assert.equal(harness.uploads.length, 0);
  }
});

test("weekly submissions without the new frequency field keep their previous behavior", async () => {
  const harness = actionHarness();
  const form = dailyForm({ recurrence_month: "2026-10" });
  form.delete("recurrence_frequency");
  form.delete("recurrence_last_date");
  assert.equal(
    (await harness.createProgram(validation.idleResult, form)).status,
    "success",
  );
  assert.deepEqual(harness.recurringSaves[0].p_dates, [
    "2026-10-01",
    "2026-10-08",
    "2026-10-15",
    "2026-10-22",
    "2026-10-29",
  ]);
});

test("disabling repeats creates one ordinary program without a recurrence group", async () => {
  const harness = actionHarness();
  assert.equal(
    (
      await harness.createProgram(
        validation.idleResult,
        dailyForm({
          repeat_enabled: "false",
          recurrence_last_date: "",
        }),
      )
    ).status,
    "success",
  );
  assert.equal(harness.recurringSaves.length, 0);
  assert.equal(harness.inserts.length, 1);
  assert.equal(harness.inserts[0].start_date, "2026-10-22");
  assert.equal(harness.inserts[0].recurrence_group_id, undefined);
});

const jashan = {
  id: "008255e4-3517-4cb8-8035-20d7baf32e28",
  title: "Jashan",
  start_date: "2026-12-11",
  start_time: "19:00:00",
  poster_path: "jashan.webp",
  is_published: true,
};

function editForm(overrides = {}) {
  return dailyForm({
    id: jashan.id,
    title: jashan.title,
    start_date: jashan.start_date,
    recurrence_last_date: "2026-12-12",
    ...overrides,
  });
}

test("edit saves the anchor and reports the existing next day", async () => {
  const harness = actionHarness({ existing: jashan, createdCount: 0, skippedCount: 1 });
  const result = await harness.updateProgram(validation.idleResult, editForm());
  assert.equal(result.status, "success");
  assert.match(result.message, /Program updated.*No new programs.*1 existing occurrence/);
  assert.equal(harness.updates.length, 0);
  assert.equal(harness.recurringSaves[0].p_id, jashan.id);
  assert.deepEqual(harness.recurringSaves[0].p_dates, ["2026-12-11", "2026-12-12"]);
  assert.equal(harness.recurringSaves[0].p_program.poster_path, undefined);
  assert.ok(harness.revalidations.includes("/"));
});

test("edit reports a missing date added and sends the same weekly dates as Add", async () => {
  const daily = actionHarness({ existing: jashan, createdCount: 1, skippedCount: 1 });
  const result = await daily.updateProgram(
    validation.idleResult,
    editForm({ recurrence_last_date: "2026-12-13" }),
  );
  assert.match(result.message, /1 recurring program created.*1 existing occurrence/);

  const weekly = actionHarness({ existing: jashan });
  const weeklyResult = await weekly.updateProgram(
    validation.idleResult,
    editForm({ recurrence_frequency: "weekly", recurrence_month: "2027-01" }),
  );
  assert.equal(weeklyResult.status, "success");
  assert.deepEqual(weekly.recurringSaves[0].p_dates, [
    "2027-01-01",
    "2027-01-08",
    "2027-01-15",
    "2027-01-22",
    "2027-01-29",
  ]);
  assert.equal(weekly.recurringSaves[0].p_program.start_date, "2026-12-11");
});

test("an ordinary edit updates one row and an invalid repeat updates none", async () => {
  const harness = actionHarness({ existing: jashan });
  const ordinary = await harness.updateProgram(
    validation.idleResult,
    editForm({ repeat_enabled: "false" }),
  );
  assert.equal(ordinary.message, "Program updated.");
  assert.equal(harness.recurringSaves.length, 0);
  assert.equal(harness.updates[0].id, jashan.id);
  assert.equal(harness.updates[0].values.poster_path, undefined);

  const rejected = await harness.updateProgram(
    validation.idleResult,
    editForm({ recurrence_last_date: "2026-12-10" }),
  );
  assert.equal(rejected.status, "error");
  assert.equal(harness.updates.length, 1);
  assert.equal(harness.recurringSaves.length, 0);
});

test("failed recurring edits do not fall back to a partial update", async () => {
  for (const [code, uploadReferences] of [
    ["P0002", 0],
    ["08006", 1],
  ]) {
    const harness = actionHarness({
      existing: jashan,
      databaseError: { code },
      uploadReferences,
    });
    const form = editForm();
    form.set("poster", new File(["poster"], "poster.webp", { type: "image/webp" }));
    const result = await harness.updateProgram(validation.idleResult, form);
    assert.equal(result.status, "error");
    assert.equal(harness.updates.length, 0);
    assert.equal(harness.recurringSaves.length, 1);
    assert.equal(harness.revalidations.length, 0);
    assert.equal(harness.removed.length, uploadReferences === 0 ? 1 : 0);
    if (code === "P0002") assert.match(result.message, /no longer exists/);
  }
});

test("direct signed upload path verifies without multipart upload and cleans up on DB failure", async () => {
  const path = "11111111-2222-3333-4444-555555555555.jpg";
  const okHarness = actionHarness();
  const okForm = dailyForm({ repeat_enabled: "false", recurrence_last_date: "" });
  okForm.set("uploaded_poster_path", path);
  const okResult = await okHarness.createProgram(validation.idleResult, okForm);
  assert.equal(okResult.status, "success");
  assert.equal(okHarness.inserts[0].poster_path, path);
  assert.deepEqual(okHarness.uploads, [{ bucket: "programs", path }]);

  const failHarness = actionHarness({ databaseError: { code: "08006" } });
  const failForm = dailyForm({ repeat_enabled: "false", recurrence_last_date: "" });
  failForm.set("uploaded_poster_path", path);
  const failResult = await failHarness.createProgram(validation.idleResult, failForm);
  assert.equal(failResult.status, "error");
  assert.deepEqual(failHarness.removed, [{ bucket: "programs", path }]);
});

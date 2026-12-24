import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";

// Only ever runs against a database on this machine.
const base = process.env.TEST_MONGO_URL || "mongodb://127.0.0.1:27117";
assert.match(base, /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+$/);
const uri = `${base}/catalog-test-${process.pid}`;
process.env.MONGODB_URI = uri;
process.env.MONGODB_OG_URI = uri;

const { ensureCatalog, ensureCoupons } = await import("../src/application/services.ts");
const { CatalogStateModel, CouponModel, TemplateModel, EventModel } = await import("../src/infrastructure/models.ts");
const { default: file } = await import("../src/infrastructure/catalog-seed.json", { with: { type: "json" } });

test("the catalog is written only when it changed", async (context) => {
  await mongoose.connect(uri);
  context.after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  assert.equal(mongoose.connection.host, "127.0.0.1");
  await Promise.all([TemplateModel.init(), EventModel.init(), CatalogStateModel.init(), CouponModel.init()]);

  // Two servers starting together on an empty database.
  await Promise.all([ensureCatalog(), ensureCatalog(), ensureCoupons(), ensureCoupons()]);
  assert.equal(await TemplateModel.countDocuments(), file.templates.length);

  let writes = 0;
  const update = TemplateModel.updateOne.bind(TemplateModel);
  context.mock.method(TemplateModel, "updateOne", (...args) => { writes += 1; return update(...args); });
  await ensureCatalog();
  assert.equal(writes, 0);

  const edited = structuredClone(file);
  edited.templates[0].tagline = "Changed without a new revision";
  await ensureCatalog(edited);
  assert.equal(writes, file.templates.length);
  assert.equal((await TemplateModel.findOne({ id: edited.templates[0].id })).tagline, "Changed without a new revision");
  await ensureCatalog(edited);
  assert.equal(writes, file.templates.length);

  await ensureCatalog({ ...file, revision: file.revision - 1 });
  assert.equal(writes, file.templates.length);

  // A database from before the content was tracked.
  await CatalogStateModel.updateOne({ id: "catalog" }, { $unset: { contentHash: 1 } });
  await ensureCatalog();
  assert.equal(writes, file.templates.length * 2);
});

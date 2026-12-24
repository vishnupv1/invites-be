import { ensureAdmin, ensureCatalog, ensureCoupons } from "../src/application/services.js";
import { connectDb } from "../src/infrastructure/db.js";
import { buildServer } from "../src/interfaces/http.js";
import { serverlessHandler } from "../src/interfaces/serverless.js";

export default serverlessHandler(async () => {
  await connectDb();
  await ensureAdmin();
  await ensureCatalog();
  await ensureCoupons();
  const app = buildServer();
  await app.ready();
  return app;
});

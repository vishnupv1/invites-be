import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import test from "node:test";
import mongoose from "mongoose";

// Starts its own API. It only ever runs against a database on this machine.
const base = process.env.TEST_MONGO_URL || "mongodb://127.0.0.1:27117";
assert.match(base, /^mongodb:\/\/(127\.0\.0\.1|localhost):\d+$/);

async function withApi(port, adminPassword, run) {
  const uri = `${base}/admin-test-${port}-${Date.now()}`;
  const db = await mongoose.createConnection(uri).asPromise();
  const salt = randomBytes(16).toString("hex");
  await db.collection("hosts").insertOne({
    email: "admin@example.com",
    name: "Admin",
    passwordHash: `${salt}:${scryptSync("12345", salt, 32).toString("hex")}`,
    tokenHash: randomBytes(8).toString("hex"),
  });
  let output = "";
  const api = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
    env: { ...process.env, PORT: String(port), MONGODB_URI: uri, MONGODB_OG_URI: uri, ADMIN_EMAIL: "admin@example.com", ADMIN_EMAILS: "admin@example.com", ADMIN_PASSWORD: adminPassword, OPENAI_API_KEY: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "" },
  });
  api.stdout.on("data", (chunk) => { output += chunk; });
  api.stderr.on("data", (chunk) => { output += chunk; });
  const logIn = async (password) => {
    const response = await fetch(`http://127.0.0.1:${port}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@example.com", password }) });
    return response.status;
  };
  try {
    let up = false;
    for (let tries = 0; tries < 100 && !up; tries += 1) {
      up = await fetch(`http://127.0.0.1:${port}/health`).then((response) => response.ok, () => false);
      if (!up) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(up, output);
    await run(logIn, () => output);
  } finally {
    api.kill();
    await db.dropDatabase();
    await db.close();
  }
}

test("without ADMIN_PASSWORD the API starts and the old default is refused", async () => {
  await withApi(4111, "", async (logIn, output) => {
    assert.match(output(), /ADMIN_PASSWORD is not set/);
    assert.equal(await logIn("12345"), 403);
    assert.equal(await logIn("something-else"), 401);
  });
});

test("the old default does not count as a password when it is set", async () => {
  await withApi(4112, "12345", async (logIn) => assert.equal(await logIn("12345"), 403));
});

test("a real ADMIN_PASSWORD replaces the old one", async () => {
  await withApi(4113, "a-real-test-password", async (logIn) => {
    assert.equal(await logIn("12345"), 401);
    assert.equal(await logIn("a-real-test-password"), 200);
  });
});

import assert from "node:assert/strict";
import test from "node:test";

const API = process.env.API_URL || "http://127.0.0.1:4010";
const stamp = Date.now();
const password = "local-regression-pass-1";

async function call(path, { method = "GET", token, body, from } = {}) {
  const headers = {};
  if (from) headers["x-forwarded-for"] = from;
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
}

const fields = {
  event: "marriage",
  hosts: "QA families",
  names: "QA One & QA Two",
  title: "We joyfully invite you to the celebration of our children",
  detail: "",
  date: "2026-12-12",
  time: "16:00",
  venue: "Hall",
  address: "",
  message: "",
  dress: "",
  rsvpBy: "",
  hostEmail: "",
  receptionTime: "",
  receptionVenue: "",
  receptionAddress: "",
  photos: [],
  notes: "",
  audio: "",
  lat: "",
  lng: "",
  lines: "",
  canvas: "",
};

test("passwordless session is issued once and cannot be taken over by email", async () => {
  const email = `qa.session.${stamp}@example.com`;
  const first = await call("/api/session", { method: "POST", body: { email, name: "First" } });
  assert.equal(first.status, 200);
  assert.equal(typeof first.payload.token, "string");
  const second = await call("/api/session", { method: "POST", body: { email, name: "Second" } });
  assert.equal(second.status, 401);
  const still = await call("/api/session", { token: first.payload.token });
  assert.equal(still.status, 200);
  assert.equal(still.payload.name, "First");
});

test("a password account cannot be opened from email alone", async () => {
  const email = `qa.password.${stamp}@example.com`;
  const created = await call("/api/auth/signup", {
    method: "POST",
    body: { name: "QA Host", email, password },
  });
  assert.equal(created.status, 200);
  const stolen = await call("/api/session", { method: "POST", body: { email, name: "Other" } });
  assert.equal(stolen.status, 401);
  const session = await call("/api/session", { token: created.payload.token });
  assert.equal(session.status, 200);
  assert.equal(session.payload.email, email);
});

test("sign-up cannot take over an account without a password", async () => {
  const email = `qa.takeover.${stamp}@example.com`;
  const owner = await call("/api/session", { method: "POST", body: { email, name: "Owner" } });
  assert.equal(owner.status, 200);
  const stolen = await call("/api/auth/signup", { method: "POST", body: { name: "Other", email, password } });
  assert.equal(stolen.status, 409);
  const still = await call("/api/session", { token: owner.payload.token });
  assert.equal(still.status, 200);
  const other = await call("/api/session", { method: "POST", body: { email: `qa.other.${stamp}@example.com`, name: "Other" } });
  const crossed = await call("/api/auth/signup", { method: "POST", token: other.payload.token, body: { name: "Other", email, password } });
  assert.equal(crossed.status, 409);
  const added = await call("/api/auth/signup", { method: "POST", token: owner.payload.token, body: { name: "Owner", email, password } });
  assert.equal(added.status, 200);
  const login = await call("/api/auth/login", { method: "POST", body: { email, password } });
  assert.equal(login.status, 200);
});

test("changing an RSVP updates the same reply", async () => {
  const email = `qa.rsvp.${stamp}@example.com`;
  const created = await call("/api/auth/signup", {
    method: "POST",
    body: { name: "QA Host", email, password },
  });
  assert.equal(created.status, 200);
  const invite = await call("/api/invites", {
    method: "POST",
    token: created.payload.token,
    body: { templateId: "jasmine", fields },
  });
  assert.equal(invite.status, 200);
  const slug = invite.payload.code || invite.payload.slug;
  assert.equal(typeof slug, "string");
  const first = await call(`/api/invites/${slug}/greetings`, {
    method: "POST",
    body: { name: "QA Guest", note: "First wish", attending: true },
  });
  assert.equal(first.status, 200);
  assert.equal(typeof first.payload.replyToken, "string");
  const second = await call(`/api/invites/${slug}/greetings`, {
    method: "POST",
    body: { name: "QA Guest", note: "Updated wish", attending: false, replyToken: first.payload.replyToken },
  });
  assert.equal(second.status, 200);
  assert.equal(second.payload.id, first.payload.id);
  const rows = await call(`/api/invites/${slug}/greetings`, { token: created.payload.token });
  assert.equal(rows.status, 200);
  assert.equal(rows.payload.length, 1);
  assert.equal(rows.payload[0].note, "Updated wish");
  assert.equal(rows.payload[0].attending, false);
});

test("publishing a paid template without a purchase is refused", async () => {
  const email = `qa.paywall.${stamp}@example.com`;
  const created = await call("/api/auth/signup", {
    method: "POST",
    body: { name: "QA Host", email, password },
  });
  assert.equal(created.status, 200);
  const draft = await call("/api/invites/draft", {
    method: "POST",
    token: created.payload.token,
    body: { templateId: "shaadi", fields },
  });
  assert.equal(draft.status, 200);
  const published = await call(`/api/invites/record/${draft.payload.id}/publish`, {
    method: "POST",
    token: created.payload.token,
  });
  assert.equal(published.status, 402);
  const direct = await call("/api/invites", {
    method: "POST",
    token: created.payload.token,
    body: { templateId: "shaadi", fields },
  });
  assert.equal(direct.status, 402);
});

async function liveInvite(label) {
  const host = await call("/api/auth/signup", { method: "POST", body: { name: "QA Host", email: `qa.${label}.${stamp}@example.com`, password } });
  assert.equal(host.status, 200);
  const invite = await call("/api/invites", { method: "POST", token: host.payload.token, body: { templateId: "jasmine", fields } });
  assert.equal(invite.status, 200);
  const slug = invite.payload.code;
  return {
    token: host.payload.token,
    slug,
    id: invite.payload.id,
    reply: (body, from) => call(`/api/invites/${slug}/greetings`, { method: "POST", body, from }),
    rows: async () => (await call(`/api/invites/${slug}/greetings`, { token: host.payload.token })).payload,
    open: async () => (await call(`/api/invites/${slug}`)).payload,
  };
}

test("guest count, functions and details are saved for the host", async () => {
  const invite = await liveInvite("fields");
  assert.equal((await invite.reply({ name: "Old client", note: "2 guests", attending: true })).status, 200);
  const sent = await invite.reply({ name: "Asha", note: "Joy", attending: true, guests: 3, functions: ["Haldi", "Sangeet"], details: "Dinner: Veg" });
  assert.equal(sent.status, 200);
  const rows = await invite.rows();
  const asha = rows.find((row) => row.name === "Asha");
  assert.deepEqual([asha.guests, asha.functions, asha.details, asha.kind, asha.approved], [3, ["Haldi", "Sangeet"], "Dinner: Veg", "reply", false]);
  assert.equal(rows.find((row) => row.name === "Old client").guests, null);
  assert.equal((await invite.reply({ name: "Asha", note: "", attending: false, guests: 3, functions: ["Haldi"], replyToken: sent.payload.replyToken })).status, 200);
  const changed = (await invite.rows()).find((row) => row.name === "Asha");
  assert.deepEqual([changed.attending, changed.guests, changed.functions, changed.details], [false, null, [], ""]);
  assert.equal((await invite.reply({ name: "Too many", attending: true, guests: 21 })).status, 400);
});

test("a wish is kept but never counted as a reply", async () => {
  const invite = await liveInvite("wish");
  const reply = await invite.reply({ name: "Asha", note: "Coming", attending: true });
  assert.equal((await invite.reply({ name: "Asha", note: "Bless you", attending: true, kind: "wish", replyToken: reply.payload.replyToken })).status, 200);
  assert.equal((await invite.reply({ name: "Asha", note: " ", kind: "wish" })).status, 400);
  const rows = await invite.rows();
  assert.equal(rows.length, 2);
  assert.equal(rows.find((row) => row.kind === "wish").attending, false);
  const [listed] = (await call("/api/invites", { token: invite.token })).payload;
  assert.deepEqual([listed.replies, listed.yes], [1, 1]);
  const own = (await call(`/api/invites/record/${invite.id}`, { token: invite.token })).payload;
  assert.deepEqual([own.replies, own.yes], [1, 1]);
});

test("guests see only the messages the host approved", async () => {
  const invite = await liveInvite("private");
  const sent = await invite.reply({ name: "Asha", note: "Private words", attending: false });
  assert.deepEqual((await invite.open()).greetings, []);
  const path = `/api/invites/${invite.slug}/greetings/${sent.payload.id}`;
  const other = await liveInvite("stranger");
  assert.equal((await call(path, { method: "PATCH", token: other.token, body: { approved: true } })).status, 404);
  assert.equal((await call(path.replace(invite.slug, other.slug), { method: "PATCH", token: other.token, body: { approved: true } })).status, 404);
  assert.equal((await call(path, { method: "PATCH", body: { approved: true } })).status, 401);
  assert.equal((await call(`/api/invites/${invite.slug}/greetings/nope`, { method: "PATCH", token: invite.token, body: { approved: true } })).status, 404);
  assert.deepEqual((await invite.open()).greetings, []);
  assert.equal((await call(path, { method: "PATCH", token: invite.token, body: { approved: true } })).status, 200);
  assert.deepEqual((await invite.open()).greetings, [{ name: "Asha", note: "Private words" }]);
  await invite.reply({ name: "Asha", note: "Different words", attending: false, replyToken: sent.payload.replyToken });
  assert.deepEqual((await invite.open()).greetings, []);
});

// These need the API started with TRUST_FORWARDED_ADDRESS=1.
test("each guest has their own reply limit", async () => {
  const invite = await liveInvite("limit");
  const spread = await Promise.all(Array.from({ length: 70 }, (_, index) => invite.reply({ name: `Guest ${index}`, attending: true }, `203.0.113.${index + 1}`)));
  assert.ok(spread.every((item) => item.status === 200));
  const same = await Promise.all(Array.from({ length: 61 }, (_, index) => invite.reply({ name: `Loud ${index}`, attending: true }, "198.51.100.7")));
  assert.equal(same.filter((item) => item.status === 200).length, 60);
  assert.equal(same.filter((item) => item.status === 429).length, 1);
});

test("content of a section that is off stays with the host and never reaches guests", async () => {
  const invite = await liveInvite("hidden");
  const path = `/api/invites/record/${invite.id}`;
  const hidden = { dress: "Secret silk", message: "Secret words", photos: ["/media/secret.jpg"], receptionVenue: "Secret hall" };
  const off = { swatch: "ivory", receptionOn: false, sections: [{ id: "dress", on: false }], hidden };
  const shown = { ...fields, dress: "", message: "", photos: [] };
  assert.equal((await call(path, { method: "PUT", token: invite.token, body: { templateId: "jasmine", fields: shown, editor: off } })).status, 200);
  const own = (await call(path, { token: invite.token })).payload;
  assert.deepEqual(own.editor.hidden, hidden);
  assert.ok(Date.parse(own.updatedAt) >= Date.parse(own.createdAt));
  for (const payload of [await invite.open(), (await call("/api/invites", { token: invite.token })).payload]) {
    assert.doesNotMatch(JSON.stringify(payload), /secret/i);
  }

  // A page opened before this version saves without the hidden part.
  const { hidden: _left, ...old } = off;
  assert.equal((await call(path, { method: "PUT", token: invite.token, body: { templateId: "jasmine", fields: shown, editor: old } })).status, 200);
  assert.deepEqual((await call(path, { token: invite.token })).payload.editor.hidden, hidden);

  const back = { ...off, sections: [{ id: "dress", on: true }], hidden: {} };
  assert.equal((await call(path, { method: "PUT", token: invite.token, body: { templateId: "jasmine", fields: { ...shown, dress: "Silk" }, editor: back } })).status, 200);
  assert.equal((await invite.open()).fields.dress, "Silk");
  assert.deepEqual((await call(path, { token: invite.token })).payload.editor.hidden ?? {}, {});
});

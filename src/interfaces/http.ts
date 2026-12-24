import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import Fastify, { type FastifyRequest } from "fastify";
import { createReadStream } from "node:fs";
import { z } from "zod";
import { addGreeting, adminSummary, approveGreeting, createInvite, createPaymentOrder, deleteInvite, endSession, getCatalogTemplate, getOwnInvite, getPublicInvite, hostFromToken, listEvents, listGreetings, listInvites, listPendingPayments, listPurchaseReceipts, listPurchases, listTemplates, logIn, openSession, publicHost, publishInvite, purchaseTemplate, readMedia, recoverPendingPayment, renameHost, saveFeedback, saveInvite, saveMedia, signInWithGoogle, signUp, verifyCoupon, verifyPayment } from "../application/services.js";
import { suggestTemplates } from "../application/suggest.js";
import { config } from "../config.js";
import { AppError } from "../domain/errors.js";
import { draftFieldsSchema, editorStateSchema, inviteFieldsSchema } from "../domain/invite-fields.js";

function bearer(header: string | undefined) {
  if (!header?.startsWith("Bearer ")) return undefined;
  return header.slice(7);
}

/** Behind Vercel, request.ip is Vercel's own address and is the same for every guest. */
function visitorIp(request: FastifyRequest) {
  if (config.trustForwardedAddress) {
    const forwarded = request.headers["x-vercel-forwarded-for"] ?? request.headers["x-forwarded-for"];
    const first = String(forwarded ?? "").split(",")[0].trim();
    if (first) return first;
  }
  return request.ip || "local";
}

const recentHits = new Map<string, number[]>();

function tooMany(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (recentHits.size > 5000) {
    for (const [other, hits] of recentHits) {
      if (now - (hits.at(-1) ?? 0) >= windowMs) recentHits.delete(other);
    }
  }
  const recent = (recentHits.get(key) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= limit) {
    recentHits.set(key, recent);
    return true;
  }
  recent.push(now);
  recentHits.set(key, recent);
  return false;
}

export function buildServer() {
  const app = Fastify({ logger: true });
  app.register(cors, {
    origin: config.corsOrigin,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
  });
  app.register(multipart, { limits: { fileSize: 4_500_000 } });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) return reply.status(error.status).send({ error: error.message });
    if (error instanceof z.ZodError) return reply.status(400).send({ error: "Check those details." });
    const details = typeof error === "object" && error !== null ? error : {};
    const code = "code" in details ? String(details.code) : "";
    const statusCode = "statusCode" in details ? Number(details.statusCode) : 0;
    if (code === "FST_REQ_FILE_TOO_LARGE" || statusCode === 413) {
      return reply.status(413).send({ error: "That file is larger than 4.5 MB. Choose a smaller one." });
    }
    if (code === "FST_INVALID_MULTIPART_CONTENT_TYPE" || code === "FST_NO_FORM_DATA") {
      return reply.status(400).send({ error: "Choose a photo or an audio file." });
    }
    app.log.error(error);
    return reply.status(500).send({ error: "Could not finish that. Try again." });
  });

  app.get("/health", async () => ({ ok: true }));

  app.get("/api/events", async () => listEvents());

  app.get("/api/templates", async () => listTemplates());

  app.get("/api/templates/:id", async (request) => {
    const { id } = request.params as { id: string };
    const template = await getCatalogTemplate(id);
    if (!template) throw new AppError(404, "Unknown template.");
    return template;
  });

  const suggestHits = new Map<string, number[]>();
  app.post("/api/feedback", async (request, reply) => {
    if (tooMany(`feedback:${visitorIp(request)}`, 8, 60_000)) {
      return reply.status(429).send({ error: "Too many notes. Wait a minute and try again." });
    }
    const body = z
      .object({
        rating: z.number().int().min(1).max(5),
        topic: z.enum(["designs", "editor", "sharing", "replies", "payments", "other", "general"]).default("general"),
        message: z.string().trim().max(1000).default(""),
        name: z.string().trim().max(120).default(""),
        email: z.string().trim().max(200).default(""),
      })
      .parse(request.body);
    if (body.email && !z.string().email().safeParse(body.email).success) {
      return reply.status(400).send({ error: "Check the email address." });
    }
    return saveFeedback(bearer(request.headers.authorization), body);
  });

  app.post("/api/suggest", async (request) => {
    const body = z.object({ query: z.string().trim().min(1).max(400) }).parse(request.body);
    const ip = visitorIp(request);
    const now = Date.now();
    const recent = (suggestHits.get(ip) ?? []).filter((at) => now - at < 60_000);
    if (recent.length >= 20) return { relevant: false, ids: [] };
    recent.push(now);
    suggestHits.set(ip, recent);
    return suggestTemplates(body.query);
  });

  app.get("/api/admin/summary", async (request) => adminSummary(bearer(request.headers.authorization)));

  app.post("/api/auth/signup", async (request) => {
    const body = z
      .object({
        name: z.string().trim().min(1).max(120),
        email: z.string().email(),
        password: z.string().min(8).max(200),
      })
      .parse(request.body);
    return signUp(body.name, body.email, body.password, bearer(request.headers.authorization));
  });

  app.post("/api/auth/login", async (request) => {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(1).max(200),
      })
      .parse(request.body);
    return logIn(body.email, body.password);
  });

  app.get("/api/auth/google", async () => ({ clientId: config.googleClientId }));

  app.post("/api/auth/google", async (request) => {
    const body = z.object({ code: z.string().min(1).max(2048), redirectUri: z.string().url().max(300) }).parse(request.body);
    return signInWithGoogle(body.code, body.redirectUri);
  });

  app.post("/api/session", async (request, reply) => {
    if (tooMany(`session:${visitorIp(request)}`, 20, 60_000)) return reply.status(429).send({ error: "Too many attempts. Wait a minute and try again." });
    const body = z.object({ email: z.string().email(), name: z.string().min(1).max(120) }).parse(request.body);
    return openSession(body.email, body.name);
  });

  app.get("/api/session", async (request) => {
    const host = await hostFromToken(bearer(request.headers.authorization));
    return publicHost(host);
  });

  app.patch("/api/session", async (request) => {
    const body = z.object({ name: z.string().trim().min(1).max(120) }).parse(request.body);
    return renameHost(bearer(request.headers.authorization), body.name);
  });

  app.delete("/api/session", async (request) => {
    await endSession(bearer(request.headers.authorization));
    return { ok: true };
  });

  app.post("/api/coupons/verify", async (request) => {
    const body = z.object({ code: z.string().max(40) }).parse(request.body);
    return verifyCoupon(body.code);
  });

  app.get("/api/purchases", async (request) => listPurchases(bearer(request.headers.authorization)));
  app.get("/api/purchases/receipts", async (request) => listPurchaseReceipts(bearer(request.headers.authorization)));

  app.post("/api/payments/order", async (request) => {
    const body = z.object({ templateId: z.string(), coupon: z.string().max(40).optional() }).parse(request.body);
    return createPaymentOrder(bearer(request.headers.authorization), body.templateId, body.coupon);
  });

  app.post("/api/create-order", async (request) => {
    const body = z.object({ templateId: z.string(), coupon: z.string().max(40).optional() }).parse(request.body);
    return createPaymentOrder(bearer(request.headers.authorization), body.templateId, body.coupon);
  });

  app.get("/api/payments/pending", async (request) => {
    const query = z.object({ templateId: z.string().min(1).max(80) }).parse(request.query);
    return listPendingPayments(bearer(request.headers.authorization), query.templateId);
  });

  app.post("/api/payments/recover", async (request) => {
    const body = z.object({ attemptId: z.string().min(1).max(40), finalize: z.boolean().optional() }).parse(request.body);
    return recoverPendingPayment(bearer(request.headers.authorization), body.attemptId, body.finalize === true);
  });

  app.post("/api/verify-payment", async (request) => {
    const payment = z
      .object({
        razorpay_payment_id: z.string().min(1).max(100),
        razorpay_order_id: z.string().min(1).max(100),
        razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i),
      })
      .parse(request.body);
    return verifyPayment(bearer(request.headers.authorization), payment);
  });

  app.post("/api/purchases", async (request) => {
    const body = z
      .object({
        templateId: z.string(),
        coupon: z.string().max(40).optional(),
        payment: z
          .object({
            razorpay_payment_id: z.string().min(1).max(100),
            razorpay_order_id: z.string().min(1).max(100),
            razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i),
          })
          .optional(),
      })
      .parse(request.body);
    return purchaseTemplate(bearer(request.headers.authorization), body.templateId, body.coupon, body.payment);
  });

  app.get("/api/invites", async (request) => listInvites(bearer(request.headers.authorization)));

  app.post("/api/invites", async (request) => {
    const body = z.object({ templateId: z.string(), fields: inviteFieldsSchema }).parse(request.body);
    return createInvite(bearer(request.headers.authorization), body.templateId, body.fields);
  });

  app.post("/api/invites/draft", async (request) => {
    const body = z
      .object({
        templateId: z.string(),
        fields: draftFieldsSchema,
        editor: editorStateSchema.optional(),
      })
      .parse(request.body);
    return saveInvite(bearer(request.headers.authorization), body);
  });

  app.get("/api/invites/record/:id", async (request) => {
    const { id } = request.params as { id: string };
    return getOwnInvite(bearer(request.headers.authorization), id);
  });

  app.put("/api/invites/record/:id", async (request) => {
    const { id } = request.params as { id: string };
    const body = z
      .object({
        templateId: z.string(),
        fields: draftFieldsSchema,
        editor: editorStateSchema.optional(),
      })
      .parse(request.body);
    return saveInvite(bearer(request.headers.authorization), { ...body, id });
  });

  app.post("/api/invites/record/:id/publish", async (request) => {
    const { id } = request.params as { id: string };
    return publishInvite(bearer(request.headers.authorization), id);
  });

  app.delete("/api/invites/record/:id", async (request) => {
    const { id } = request.params as { id: string };
    return deleteInvite(bearer(request.headers.authorization), id);
  });

  app.get("/api/invites/:slug/greetings", async (request) => {
    const { slug } = request.params as { slug: string };
    return listGreetings(bearer(request.headers.authorization), slug);
  });

  app.patch("/api/invites/:slug/greetings/:id", async (request) => {
    const { slug, id } = request.params as { slug: string; id: string };
    const body = z.object({ approved: z.boolean() }).parse(request.body);
    return approveGreeting(bearer(request.headers.authorization), slug, id, body.approved);
  });

  app.get("/api/invites/:slug", async (request) => {
    const { slug } = request.params as { slug: string };
    return getPublicInvite(slug);
  });

  app.post("/api/invites/:slug/greetings", async (request, reply) => {
    const { slug } = request.params as { slug: string };
    if (tooMany(`greet:${visitorIp(request)}:${slug}`, 60, 60_000)) return reply.status(429).send({ error: "Too many replies. Wait a minute and try again." });
    const body = z
      .object({
        name: z.string().trim().min(1).max(120),
        note: z.string().max(1000).default(""),
        attending: z.boolean().default(true),
        guests: z.number().int().min(1).max(20).optional(),
        functions: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
        details: z.string().max(500).optional(),
        kind: z.enum(["reply", "wish"]).default("reply"),
        replyToken: z.string().max(80).optional(),
      })
      .parse(request.body);
    return addGreeting(slug, body);
  });

  app.post("/api/media", async (request) => {
    const file = await request.file();
    if (!file) throw new AppError(400, "Choose a file.");
    const buffer = await file.toBuffer();
    return saveMedia(bearer(request.headers.authorization), {
      filename: file.filename,
      mimetype: file.mimetype,
      buffer,
    });
  });

  app.get("/media/:filename", async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const file = await readMedia(filename);
    reply.type(file.mime);
    if ("body" in file) return reply.send(file.body);
    return reply.send(createReadStream(file.path));
  });

  return app;
}

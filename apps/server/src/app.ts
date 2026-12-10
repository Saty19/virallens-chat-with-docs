import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import multer from "multer";
import { z } from "zod";
import { createUser, endSession, requireAuth, startSession, verifyUser, type AuthedRequest } from "./auth.js";
import { ask, deleteConversation, getMessages, listConversations } from "./chat.js";
import { config } from "./config.js";
import type { AppContext } from "./context.js";
import { checkpoint } from "./db.js";
import { addVersion, createDocument, deleteDocument, listDocuments, renameDocument } from "./documents.js";
import { HttpError } from "./lib/errors.js";

const credentials = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});
const askBody = z.object({
  question: z.string().trim().min(1, "Ask a question").max(2000),
  conversationId: z.string().uuid().optional(),
  documentIds: z.array(z.string().uuid()).max(200).optional(),
});

type Handler = (req: AuthedRequest, res: Response) => unknown;
/** Express 5 forwards rejected promises, but we also need the authed request type. */
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
  Promise.resolve(fn(req as AuthedRequest, res)).catch(next);

export function createApp(ctx: AppContext) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });
  const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: config.isTest ? 1000 : 30, standardHeaders: true, legacyHeaders: false });
  const auth = requireAuth(ctx.db);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, embeddings: ctx.embedder.id, llm: ctx.llm?.id ?? null });
  });

  // ---- auth
  app.post("/api/auth/signup", authLimiter, h(async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await createUser(ctx.db, email, password);
    startSession(ctx.db, res, user.id);
    res.status(201).json({ user });
  }));
  app.post("/api/auth/login", authLimiter, h(async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await verifyUser(ctx.db, email, password);
    startSession(ctx.db, res, user.id);
    res.json({ user });
  }));
  app.post("/api/auth/logout", h((req, res) => {
    endSession(ctx.db, req, res);
    res.json({ ok: true });
  }));
  app.get("/api/auth/me", auth, h((req, res) => {
    const user = ctx.db.prepare(`SELECT id, email FROM users WHERE id = ?`).get(req.userId);
    res.json({ user, llm: ctx.llm?.id ?? null });
  }));
  /** Delete the account and everything in it. */
  app.delete("/api/auth/me", auth, h((req, res) => {
    endSession(ctx.db, req, res);
    ctx.db.prepare(`DELETE FROM users WHERE id = ?`).run(req.userId);
    checkpoint(ctx.db);
    res.json({ ok: true });
  }));

  // ---- documents
  app.get("/api/documents", auth, h((req, res) => res.json({ documents: listDocuments(ctx, req.userId) })));
  app.post("/api/documents", auth, upload.single("file"), h((req, res) => {
    const { documentId, versionId } = createDocument(ctx, req.userId, req.file);
    res.status(202).json({ documentId, versionId });
  }));
  app.post("/api/documents/:id/versions", auth, upload.single("file"), h((req, res) => {
    const { documentId, versionId } = addVersion(ctx, req.userId, String(req.params.id), req.file);
    res.status(202).json({ documentId, versionId });
  }));
  app.patch("/api/documents/:id", auth, h((req, res) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(200) }).parse(req.body);
    renameDocument(ctx, req.userId, String(req.params.id), name);
    res.json({ ok: true });
  }));
  app.delete("/api/documents/:id", auth, h((req, res) => {
    deleteDocument(ctx, req.userId, String(req.params.id));
    res.json({ ok: true });
  }));

  // ---- chat
  app.get("/api/conversations", auth, h((req, res) => res.json({ conversations: listConversations(ctx, req.userId) })));
  app.get("/api/conversations/:id/messages", auth, h((req, res) => res.json({ messages: getMessages(ctx, req.userId, String(req.params.id)) })));
  app.delete("/api/conversations/:id", auth, h((req, res) => {
    deleteConversation(ctx, req.userId, String(req.params.id));
    res.json({ ok: true });
  }));
  app.post("/api/chat", auth, h(async (req, res) => res.json(await ask(ctx, req.userId, askBody.parse(req.body)))));
  /** Same as /api/chat, but streams progress as NDJSON: {type:"stage",...} lines, then {type:"done",...}. */
  app.post("/api/chat/stream", auth, h(async (req, res) => {
    const body = askBody.parse(req.body);
    res.writeHead(200, { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" });
    const send = (obj: unknown) => res.write(`${JSON.stringify(obj)}\n`);
    try {
      const result = await ask(ctx, req.userId, body, (s) => send({ type: "stage", ...s }));
      send({ type: "done", ...result });
    } catch (err) {
      send({ type: "error", error: err instanceof HttpError ? err.message : "Something went wrong" });
    }
    res.end();
  }));

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? "Invalid request" });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err instanceof multer.MulterError) {
      const msg = err.code === "LIMIT_FILE_SIZE" ? `File is larger than ${config.MAX_UPLOAD_MB} MB` : err.message;
      return res.status(400).json({ error: msg });
    }
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}

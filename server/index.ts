import "dotenv/config";
console.log("🚀 [Startup] Environment Variables Loaded");
import express from "express";
import { createServer } from "http";
import cors from "cors";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "./routers";
import { createContext } from "./_core/context";
import { registerOAuthRoutes } from "./_core/oauth";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { setupVite, serveStatic } from "./_core/vite";
import * as db from "./db";
import { startAIWorker } from "./worker";
import { storageGetSignedUrl, storageHeadObject } from "./storage";
import { isOriginAllowed } from "./_core/cors";
import { resolveRequestActor, evaluateFileAccessForRequest } from "./_core/procedures";
import { buildHealthzPayload, evaluateReadyz } from "./_core/health";
import { getRobotsDirectiveForPath } from "../shared/robotsPolicy";

import helmet from "helmet";
import rateLimit from "express-rate-limit";

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD = process.env.NODE_ENV === "production";

function escapeCdata(value: string): string {
  return value.replace(/]]>/g, "]]]]><![CDATA[>");
}

async function startServer() {
  try {
    console.log("🚀 [Startup] Initializing GITA Engine...");
    const app = express();
    const server = createServer(app);

    // ✅ Trust the first proxy hop (Railway/Render). Without this, req.ip is the
    // proxy's IP and every user would share one rate-limit bucket.
    app.set("trust proxy", 1);

    // ✅ Security Headers (CSP disabled temporarily until a policy is defined)
    app.use(helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: false, // Allow serving images/files cross-origin if needed
    }));

    // ✅ Search-Engine Indexing Control: X-Robots-Tag noindex, nofollow for all routes except `/` and `/privacy`
    app.use((req, res, next) => {
      res.setHeader("X-Robots-Tag", getRobotsDirectiveForPath(req.path));
      next();
    });

    // ✅ Liveness Probe (`GET /healthz`): responds 200 immediately with ZERO database calls (UptimeRobot every 14m)
    const healthHandler = (_req: express.Request, res: express.Response) => {
      res.status(200).json(buildHealthzPayload());
    };
    app.get("/healthz", healthHandler);
    app.get("/health", healthHandler);

    // ✅ Readiness Probe (`GET /readyz`): verifies active TiDB/MySQL connectivity via `SELECT 1`
    const readyzHandler = async (_req: express.Request, res: express.Response) => {
      const result = await evaluateReadyz(() => db.pingDatabase(3000), 3500);
      res.status(result.statusCode).json(result.body);
    };
    app.get("/readyz", readyzHandler);

    // ✅ General API Rate Limiting (per IP)
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 300, // 300 requests per IP per window
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests from this IP, please try again later." }
    });
    app.use("/api/", apiLimiter);

    // ✅ Strict CORS Middleware (explicit production origins; no wildcard hosting domains)
    app.use(cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          console.warn(`⚠️ [CORS] Origin ${origin} blocked.`);
          callback(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'x-trpc-source'],
    }));

    // ✅ Issue 1: Fix Upload Size Limits (Increase to 50MB for large PDFs/Images)
    app.use(express.json({ limit: '50mb' }));
    app.use(express.urlencoded({ limit: '50mb', extended: true }));


    // ✅ Stateless Production Enforcement:
    // On Render, local disk is ephemeral. Never create or serve local `uploads/` in production;
    // all production uploads and downloads go through Backblaze B2 presigned URLs.
    const isRailway = !!process.env.RAILWAY_ENVIRONMENT || !!process.env.RAILWAY_STATIC_URL;
    const UPLOAD_DIR = isRailway
      ? path.join("/tmp", "uploads")
      : path.join(process.cwd(), "uploads");

    if (!IS_PROD) {
      if (!fs.existsSync(UPLOAD_DIR)) {
        fs.mkdirSync(UPLOAD_DIR, { recursive: true });
        console.log(`📁 [Storage] Created dev uploads directory: ${UPLOAD_DIR}`);
      }
      app.use('/uploads', express.static(UPLOAD_DIR, {
        setHeaders: (res) => {
          res.set("Cross-Origin-Resource-Policy", "cross-origin");
          res.set("Cache-Control", "private, max-age=3600");
        },
      }));
      console.log(`📂 [Static] Dev mode serving uploads from: ${UPLOAD_DIR}`);
    } else {
      console.log("☁️ [Storage] Production stateless mode active (Backblaze B2 only; no local disk writes).");
    }

    const cookieParser = require("cookie-parser");
    app.use(cookieParser());

    // ✅ Direct HTTP download route — enforces private/pending/college auth BEFORE incrementing downloads
    app.get("/api/files/download/:fileId", async (req, res) => {
      const sendDownloadError = (status: number, message: string) => {
        if ((req.get("accept") || "").includes("text/html")) {
          const safeMessage = message.replace(/[&<>\"']/g, (character) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            "\"": "&quot;",
            "'": "&#39;",
          })[character] || character);
          res.status(status).type("html").send(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>تعذر تنزيل الملف</title><body style="margin:0;padding:32px;background:#f7f8fa;color:#20272d;font:16px/1.8 system-ui,sans-serif"><main style="max-width:560px;margin:10vh auto;padding:28px;border:1px solid #dfe5e8;border-radius:16px;background:#fff"><h1 style="font-size:22px">تعذر تنزيل الملف</h1><p>${safeMessage}</p><p style="color:#68747c">يمكنك الرجوع إلى الأرشيف والمحاولة لاحقاً، أو إبلاغ إدارة الكلية.</p></main></body></html>`);
          return;
        }
        res.status(status).json({ error: message });
      };
      try {
        const fileId = parseInt(req.params.fileId, 10);
        if (isNaN(fileId)) {
          sendDownloadError(400, "معرّف الملف غير صالح");
          return;
        }
        const file = await db.getAcademicFileById(fileId);
        if (!file || file.deletedAt) {
          sendDownloadError(404, "الملف غير موجود أو تم حذفه");
          return;
        }

        // Strict centralized access control (Admin + Student/Moderator DB-verified session + privacy + college isolation)
        const actor = await resolveRequestActor(req);
        const access = evaluateFileAccessForRequest(file, actor);
        if (!access.allowed) {
          sendDownloadError(access.status, access.message);
          return;
        }

        // Try B2 Cloud first if fileKey exists
        if (file.fileKey && !file.fileKey.startsWith("http")) {
           try {
              const head = await storageHeadObject(file.fileKey);
              if (head.exists) {
                 db.incrementFileDownloads(fileId).catch(() => {});
                 const signedUrl = await storageGetSignedUrl(file.fileKey);
                 res.redirect(302, signedUrl);
                 return;
              }
           } catch (s3Err) {
              console.error(`❌ [Download] Error checking B2 for key: ${file.fileKey}`, s3Err);
           }
        }

        // Fallback for older local files (guarded against path traversal)
        let filePath: string;
        if (file.fileUrl.startsWith("/uploads/")) {
          const key = file.fileUrl.replace("/uploads/", "");
          filePath = path.resolve(UPLOAD_DIR, key);
        } else if (file.fileKey && !file.fileKey.startsWith("http")) {
          filePath = path.resolve(UPLOAD_DIR, file.fileKey);
        } else {
          db.incrementFileDownloads(fileId).catch(() => {});
          res.redirect(302, file.fileUrl);
          return;
        }

        const resolvedUploadRoot = path.resolve(UPLOAD_DIR);
        if (!filePath.startsWith(resolvedUploadRoot + path.sep) && filePath !== resolvedUploadRoot) {
          sendDownloadError(400, "مسار الملف غير صالح");
          return;
        }

        if (!fs.existsSync(filePath)) {
          console.error(`❌ [Download] File not on disk: ${filePath} (fileId=${fileId})`);
          sendDownloadError(404, "نسخة الملف غير متاحة حالياً على الخادم.");
          return;
        }

        db.incrementFileDownloads(fileId).catch(() => {});

        // Serve file directly from local storage
        res.download(filePath, file.fileName, (err) => {
          if (err) {
            console.error("❌ [Download Error]:", err);
            if (!res.headersSent) {
              sendDownloadError(500, "فشل تحميل الملف. حاول مرة أخرى لاحقاً.");
            }
          }
        });
      } catch (err) {
        console.error("❌ [Download Route Error]:", err);
        sendDownloadError(500, "حدث خطأ مؤقت أثناء تجهيز الملف.");
      }
    });

    // ✅ RSS Feed Route (strictly public + approved + non-deleted files only)
    app.get("/api/rss/public-files", async (req, res) => {
      try {
        const { academicFiles } = require("../drizzle/schema");
        const { desc, eq, and, isNull } = require("drizzle-orm");
        const dbInstance = await db.getDb();
        if (!dbInstance) {
          res.status(503).send("Service Unavailable");
          return;
        }
        const files = await dbInstance.select().from(academicFiles)
          .where(and(
            eq(academicFiles.status, "approved"),
            eq(academicFiles.isApproved, true),
            eq(academicFiles.visibility, "public"),
            isNull(academicFiles.deletedAt)
          ))
          .orderBy(desc(academicFiles.createdAt))
          .limit(20);

        const baseUrl = (process.env.FRONTEND_URL || "https://gita.example.com").replace(/\/+$/, "");
        let rss = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
<channel>
  <title>GITA Academic Archive - أحدث الملفات</title>
  <link>${baseUrl}</link>
  <description>أحدث الملفات الأكاديمية المضافة إلى الأرشيف</description>`;
        
        files.forEach((f: any) => {
          rss += `
  <item>
    <title><![CDATA[${escapeCdata(String(f.title || f.fileName || ""))}]]></title>
    <link>${baseUrl}/files/${f.id}</link>
    <description><![CDATA[${escapeCdata(String(f.abstract || f.description || ""))}]]></description>
    <pubDate>${new Date(f.createdAt).toUTCString()}</pubDate>
    <guid>${f.id}</guid>
  </item>`;
        });
        
        rss += `
</channel>
</rss>`;
        
        res.set("Content-Type", "application/rss+xml");
        res.send(rss);
      } catch (err) {
        console.error("❌ [RSS Error]:", err);
        res.status(500).send("Internal Server Error");
      }
    });

    // ✅ API Health & Readiness aliases (kept under /api/* for client/proxy checks)
    app.get("/api/health", healthHandler);
    app.get("/api/healthz", healthHandler);
    app.get("/api/readyz", readyzHandler);

    // ✅ IP Debug Endpoint — strictly disabled by default unless DEBUG_IP=1
    app.get("/debug/ip", (req: express.Request, res: express.Response) => {
      if (process.env.DEBUG_IP !== "1") {
        res.status(404).json({ error: "المسار غير موجود (404 Not Found)" });
        return;
      }
      res.json({
        ip: req.ip,
        ips: req.ips,
        xForwardedFor: req.headers["x-forwarded-for"] || null,
        remoteAddress: req.socket?.remoteAddress || null,
        trustProxy: app.get("trust proxy"),
      });
    });

    // ✅ Admin-only endpoint to export students to .xlsx (id، الاسم، رقم القيد، الإيميل، التخصص، التاريخ)
    app.get("/api/admin/students/export.xlsx", async (req, res) => {
      try {
        const token =
          req.headers.authorization?.replace("Bearer ", "") ||
          req.cookies?.auth_token;
        if (!token) {
          res.status(401).json({ error: "يرجى تسجيل الدخول" });
          return;
        }
        const { verifyAdminToken } = require("./auth");
        const adminDecoded = verifyAdminToken(token);
        if (!adminDecoded) {
          res.status(403).json({ error: "هذه الصلاحية مخصصة للإدارة فقط" });
          return;
        }

        const { buildStudentsXlsxBuffer, toSafeStudentExportRow } = await import("./studentExport");
        const allStudents = await db.getAllStudents();
        const safeRows = allStudents.map((s) => toSafeStudentExportRow(s));
        const xlsxBuf = buildStudentsXlsxBuffer(safeRows);
        const fileName = `gita-students-${new Date().toISOString().slice(0, 10)}.xlsx`;

        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
        res.send(xlsxBuf);
      } catch (err) {
        console.error("❌ [Admin XLSX Export Error]:", err);
        res.status(500).json({ error: "حدث خطأ في الخادم، حاول لاحقاً" });
      }
    });

    console.log("📂 [Startup] Registering OAuth Routes...");
    registerOAuthRoutes(app);

    // ✅ Granular rate limiting is enforced inside tRPC (server/_core/authRateLimit.ts):
    // - auth.login: failed attempts only, 20/15m per IP and 6/15m per IP+studentID
    // - auth.register, auth.forgotPassword, auth.resetPassword: 10/15m per IP (independent counters)
    // - files.createUploadIntent: 30/15m per authenticated user (not per IP)

    // ✅ tRPC Middleware
    console.log("🔗 [Startup] Setting up tRPC Middleware...");
    app.use(
      "/api/trpc",
      createExpressMiddleware({
        router: appRouter,
        createContext,
        batching: {
          enabled: true,
        },
        onError({ error, path }) {
          if (error.code !== "UNAUTHORIZED" && error.code !== "FORBIDDEN") {
            console.error(`❌ [tRPC Error] at "${path}":`, error.message);
          }
        },
      })
    );

    // ✅ Legacy Upload Route Disabled
    app.post("/api/upload-binary", (req, res) => {
       res.status(410).json({ error: "Use presigned upload. This endpoint is permanently disabled in production." });
    });

    // ✅ DB Connection – Initialize without crashing the HTTP listener if DB is temporarily unreachable
    console.log("🗄️ [DB] Attempting to connect to database...");
    try {
      const dbInstance = await db.getDb();
      if (dbInstance) {
        console.log("✅ [DB] Connection Pool Initialized.");
      }
    } catch (dbErr: any) {
      console.warn("⚠️ [DB] Initial database check failed (HTTP server will still listen and return JSON errors):", dbErr?.message || dbErr);
    }

    // ✅ Static/Vite: API-only in production (frontend is on Netlify), Vite dev server in development
    if (process.env.NODE_ENV !== "production") {
      await setupVite(app, server);
    } else {
      console.log("🚀 [Production] Running as API-only backend. Static serving is handled by Netlify.");
    }

    // ✅ Swagger UI (non-production only)
    if (!IS_PROD) {
      const swaggerUi = require('swagger-ui-express');
      const { readFileSync } = require('fs');
      try {
        const swaggerDocument = JSON.parse(readFileSync(path.join(__dirname, 'swagger.json'), 'utf8'));
        app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
        console.log("📝 [Docs] Swagger UI ready at /api/docs");
      } catch (err) {
        console.log("⚠️ [Docs] swagger.json not found, skipping Swagger UI.");
      }
    }

    // ✅ 404 Handler
    app.use((req, res, next) => {
      res.status(404).json({ error: "المسار غير موجود (404 Not Found)" });
    });

    // ✅ Global Error Handler (never leak internal error details in production)
    app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
      console.error("🔥 [Global Error Handler]:", err);
      const status = typeof err?.status === "number" && err.status >= 400 && err.status < 600 ? err.status : 500;
      const clientMessage = status < 500 && err?.message ? err.message : "حدث خطأ داخلي في الخادم";
      res.status(status).json({ error: clientMessage });
    });

    // ✅ Bind strictly to IPv4 on port 4001
    const PORT = Number(process.env.PORT) || 4001;

    server.on("error", (error: any) => {
      console.error("🔥 [Server Error]:", error);
      if (error.code === "EADDRINUSE") {
        console.error(
          `❌ Port ${PORT} is already in use. Kill the process using it first.`
        );
        process.exit(1);
      }
    });

    // Start background jobs
    startAIWorker();

    // ✅ Initialize WebSockets
    const { initWsManager } = require('./ws');
    initWsManager(server);

    server.listen({ port: PORT, host: "0.0.0.0" }, () => {
      console.log(`✨ [Ready] Backend → http://0.0.0.0:${PORT}`);
      console.log(`🔗 [API]   tRPC    → http://0.0.0.0:${PORT}/api/trpc`);
      console.log(`💊 [Probe] Healthz → http://0.0.0.0:${PORT}/healthz`);
      console.log(`🗄️ [Probe] Readyz  → http://0.0.0.0:${PORT}/readyz`);
    });
  } catch (err) {
    console.error("💥 [Critical Startup Failure]:", err);
    process.exit(1);
  }
}

startServer();

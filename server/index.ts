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

import helmet from "helmet";
import rateLimit from "express-rate-limit";

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_PROD = process.env.NODE_ENV === "production";

const ALLOWED_ORIGINS = [
  ...(IS_PROD
    ? []
    : [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "http://localhost:4001",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://127.0.0.1:5175",
        "http://127.0.0.1:4001",
      ]),
  process.env.FRONTEND_URL,
  "https://archiveitgharyan-moadzayeds-projects.vercel.app"
].filter(Boolean) as string[];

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

    // ✅ General API Rate Limiting (per IP)
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 300, // 300 requests per IP per window
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests from this IP, please try again later." }
    });
    app.use("/api/", apiLimiter);

    // ✅ Standard CORS Middleware
    app.use(cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        
        // Allow predefined origins, Vercel deployments, Railway deployments, and local LAN IPs for mobile testing
        const isAllowedOrigin = ALLOWED_ORIGINS.indexOf(origin) !== -1;
        const isVercel = origin.endsWith('.vercel.app');
        const isRailway = origin.endsWith('.railway.app');
        const isRender = origin.endsWith('.onrender.com');
        const isLocalLAN = !IS_PROD && (origin.startsWith('http://192.168.') || origin.startsWith('http://10.'));
        
        if (isAllowedOrigin || isVercel || isRailway || isRender || isLocalLAN) {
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


    // ✅ Issue 2 & 3: Serve Static Files and Ensure Directory Existence
    const isRailway = !!process.env.RAILWAY_ENVIRONMENT || !!process.env.RAILWAY_STATIC_URL;
    const UPLOAD_DIR = isRailway
      ? path.join("/tmp", "uploads")
      : path.join(process.cwd(), "uploads");

    if (!fs.existsSync(UPLOAD_DIR)) {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      console.log(`📁 [Storage] Created uploads directory: ${UPLOAD_DIR}`);
    }

    app.use('/uploads', express.static(UPLOAD_DIR, {
      setHeaders: (res) => {
        res.set("Access-Control-Allow-Origin", "*");
        res.set("Cross-Origin-Resource-Policy", "cross-origin");
        res.set("Cache-Control", "public, max-age=86400");
      },
    }));
    console.log(`📂 [Static] Serving uploads from: ${UPLOAD_DIR}`);

    const cookieParser = require("cookie-parser");
    app.use(cookieParser());

    // ✅ Direct HTTP download route — avoids tRPC overhead and CORS issues
    app.get("/api/files/download/:fileId", async (req, res) => {
      try {
        const fileId = parseInt(req.params.fileId, 10);
        if (isNaN(fileId)) {
          res.status(400).json({ error: "معرّف الملف غير صالح" });
          return;
        }
        const file = await db.getAcademicFileById(fileId);
        if (!file || file.deletedAt) {
          res.status(404).json({ error: "الملف غير موجود أو تم حذفه" });
          return;
        }

        // Increment download counter (fire-and-forget)
        db.incrementFileDownloads(fileId).catch(() => {});

        // Visibility & Pending Status Check (pending files are restricted to owner or admin/moderator)
        const isPendingOrUnapproved = !file.isApproved || file.status !== "approved";
        if ((file as any).visibility === "private" || isPendingOrUnapproved) {
           const token =
             req.headers.authorization?.replace("Bearer ", "") ||
             req.cookies?.auth_token;
           if (!token) {
             res.status(403).json({ error: isPendingOrUnapproved ? "غير مصرح بتحميل ملف قيد المراجعة" : "هذا الملف خاص، يرجى تسجيل الدخول" });
             return;
           }
           const { verifyToken } = require("./auth");
           const decoded = verifyToken(token);
           if (!decoded) {
             res.status(403).json({ error: "جلسة غير صالحة أو غير مصرح بالوصول" });
             return;
           }
           const isModeratorOrAdmin = decoded.role === "admin" || decoded.role === "moderator" || decoded.isModerator || decoded.studentDbId === -1 || decoded.studentDbId === "super-admin";
           const isOwner = decoded.studentDbId === file.uploadedByStudentID;
           if ((file as any).visibility === "private" && decoded.role !== "admin" && decoded.studentDbId !== -1 && decoded.studentDbId !== "super-admin" && !isOwner) {
             res.status(403).json({ error: "هذا الملف خاص بصاحبه فقط" });
             return;
           }
           if (isPendingOrUnapproved && !isModeratorOrAdmin && !isOwner) {
             res.status(403).json({ error: "غير مصرح بتحميل ملف قيد المراجعة" });
             return;
           }
        }

        // Try B2 Cloud first if fileKey exists
        if (file.fileKey && !file.fileKey.startsWith("http")) {
           try {
              const head = await storageHeadObject(file.fileKey);
              if (head.exists) {
                 const signedUrl = await storageGetSignedUrl(file.fileKey);
                 res.redirect(302, signedUrl);
                 return;
              }
           } catch (s3Err) {
              console.error(`❌ [Download] Error checking B2 for key: ${file.fileKey}`, s3Err);
           }
        }

        // Fallback for older local files
        let filePath: string;
        if (file.fileUrl.startsWith("/uploads/")) {
          const key = file.fileUrl.replace("/uploads/", "");
          filePath = path.join(UPLOAD_DIR, key);
        } else if (file.fileKey && !file.fileKey.startsWith("http")) {
          filePath = path.join(UPLOAD_DIR, file.fileKey);
        } else {
          // External URL — redirect
          res.redirect(302, file.fileUrl);
          return;
        }

        if (!fs.existsSync(filePath)) {
          console.error(`❌ [Download] File not on disk: ${filePath} (fileId=${fileId})`);
          res.status(404).json({ error: "الملف غير موجود على الخادم. يرجى التواصل مع الإدارة." });
          return;
        }

        // Force download by setting headers explicitly
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.fileName)}"`);
        res.setHeader('Content-Type', 'application/octet-stream');

        // Serve file directly from local storage
        res.download(filePath, file.fileName, (err) => {
          if (err) {
            console.error("❌ [Download Error]:", err);
            if (!res.headersSent) {
              res.status(500).json({ error: "فشل في تحميل الملف" });
            }
          }
        });
      } catch (err) {
        console.error("❌ [Download Route Error]:", err);
        res.status(500).json({ error: "خطأ داخلي في السيرفر" });
      }
    });

    // ✅ RSS Feed Route
    app.get("/api/rss/public-files", async (req, res) => {
      try {
        const { academicFiles } = require("../drizzle/schema");
        const { desc, eq, and } = require("drizzle-orm");
        const dbInstance = await db.getDb();
        const files = await dbInstance.select().from(academicFiles)
          .where(and(eq(academicFiles.status, "approved"), eq((academicFiles as any).visibility, "public")))
          .orderBy(desc(academicFiles.createdAt))
          .limit(20);

        let rss = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
<channel>
  <title>GITA Academic Archive - أحدث الملفات</title>
  <link>${process.env.FRONTEND_URL || "https://gita.example.com"}</link>
  <description>أحدث الملفات الأكاديمية المضافة إلى الأرشيف</description>`;
        
        files.forEach((f: any) => {
          rss += `
  <item>
    <title><![CDATA[${f.title || f.fileName}]]></title>
    <link>${process.env.FRONTEND_URL || "https://gita.example.com"}/files/${f.id}</link>
    <description><![CDATA[${f.abstract || f.description || ""}]]></description>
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

    // ✅ Health check (Render & API readiness — before tRPC so it's always reachable)
    const healthHandler = (_req: express.Request, res: express.Response) => {
      res.json({
        status: "ok",
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      });
    };
    app.get("/health", healthHandler);
    app.get("/api/health", healthHandler);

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
        const { verifyToken } = require("./auth");
        const decoded = verifyToken(token);
        if (!decoded) {
          res.status(401).json({ error: "انتهت صلاحية الجلسة" });
          return;
        }
        const isSuperAdmin = decoded.studentDbId === -1 || decoded.studentDbId === "super-admin";
        let isAdmin = isSuperAdmin && decoded.role === "admin";
        if (!isAdmin && typeof decoded.studentDbId === "number") {
          const st = await db.getStudentByDbId(decoded.studentDbId);
          isAdmin = st?.role === "admin";
        }
        if (!isAdmin) {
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

    // ✅ Strict auth rate limiting (10 / 15 min per IP) is enforced inside tRPC
    // (server/_core/authRateLimit.ts) so batched calls like
    // /api/trpc/auth.login,files.list cannot bypass it.

    // ✅ Rate Limiting for Uploads
    const uploadLimiter = rateLimit({
      windowMs: 60 * 60 * 1000, // 1 hour
      max: 20, // Limit to 20 uploads per hour
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: { message: "تجاوزت الحد المسموح برفع الملفات، يرجى المحاولة بعد ساعة.", code: "TOO_MANY_REQUESTS" } }
    });
    app.use('/api/trpc/files.createUploadIntent', uploadLimiter);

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

    // ✅ DB Connection – Critical Path
    console.log("🗄️ [DB] Attempting to connect to database...");
    const dbInstance = await db.getDb();
    if (!dbInstance) {
      console.error(
        "❌ [FATAL] Database instance is NULL. Check DATABASE_URL in .env"
      );
      process.exit(1);
    }
    console.log("✅ [DB] Connection Verified.");

    // ✅ Static/Vite: API-only in production (frontend is on Vercel), Vite dev server in development
    if (process.env.NODE_ENV !== "production") {
      await setupVite(app, server);
    } else {
      console.log("🚀 [Production] Running as API-only backend. Static serving is handled by Vercel.");
    }

    // ✅ Swagger UI
    const swaggerUi = require('swagger-ui-express');
    const { readFileSync } = require('fs');
    try {
      const swaggerDocument = JSON.parse(readFileSync('./server/swagger.json', 'utf8'));
      app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
      console.log("📝 [Docs] Swagger UI ready at /api/docs");
    } catch (err) {
      console.log("⚠️ [Docs] swagger.json not found, skipping Swagger UI.");
    }

    // ✅ 404 Handler
    app.use((req, res, next) => {
      res.status(404).json({ error: "المسار غير موجود (404 Not Found)" });
    });

    // ✅ Global Error Handler
    app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
      console.error("🔥 [Global Error Handler]:", err);
      res.status(err.status || 500).json({ error: err.message || "حدث خطأ داخلي في الخادم" });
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
      console.log(`💊 [API]   Health  → http://0.0.0.0:${PORT}/api/health`);
    });
  } catch (err) {
    console.error("💥 [Critical Startup Failure]:", err);
    process.exit(1);
  }
}

startServer();
import { getDb } from "./db.ts";
import { Worker, isMainThread } from "worker_threads";
import { eq, and, asc } from "drizzle-orm";
import { aiJobs, academicFiles, notifications } from "../drizzle/schema.ts";
import { invokeLLM } from "./_core/llm.ts";
import { storageGetSignedUrl } from "./storage.ts";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

function extractAssistantText(result: any): string {
  const raw = result.choices[0]?.message?.content;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .filter((p: any) => typeof p === "object" && p !== null && p.type === "text")
      .map((p: any) => p.text)
      .join("\n");
  }
  return "";
}

async function processNextJob() {
  const db = await getDb();
  if (!db) return;

  try {
    const now = new Date();
    const staleTime = new Date(now.getTime() - 10 * 60 * 1000); // 10 minutes ago

    // 1. Reset any job stuck in 'processing' for more than 10 minutes back to 'pending'
    const { lt } = await import("drizzle-orm");
    await db
      .update(aiJobs)
      .set({ status: "pending", lockedAt: null })
      .where(and(eq(aiJobs.status, "processing"), lt(aiJobs.lockedAt, staleTime)));

    // 2. Find the oldest pending job
    const [job] = await db
      .select()
      .from(aiJobs)
      .where(eq(aiJobs.status, "pending"))
      .orderBy(asc(aiJobs.createdAt))
      .limit(1);

    if (!job) return;

    if (job.attempts >= 3) {
      await db.update(aiJobs).set({ status: "failed", errorReason: "Max attempts reached" }).where(eq(aiJobs.id, job.id));
      return;
    }

    // 2. Mark as processing
    const lockCondition = job.status === "processing" && job.lockedAt ? eq(aiJobs.lockedAt, job.lockedAt) : undefined;
    const updateResult = await db.update(aiJobs)
      .set({ status: "processing", attempts: job.attempts + 1, lockedAt: now })
      .where(and(eq(aiJobs.id, job.id), eq(aiJobs.status, job.status), lockCondition));

    if (updateResult[0].affectedRows === 0) {
      // Another worker grabbed this job already
      return;
    }

    // 3. Get file info
    const [file] = await db
      .select()
      .from(academicFiles)
      .where(eq(academicFiles.id, job.fileId));

    if (!file) {
      await db.update(aiJobs).set({ status: "failed", errorReason: "File not found" }).where(eq(aiJobs.id, job.id));
      return;
    }

    console.log(`🤖 [AI Worker] Processing file ${file.id} (${file.fileName})...`);

    // 4. Generate presigned URL for the LLM or worker to access the file
    const signedUrl = await storageGetSignedUrl(file.fileKey, 3600);

    let summary = "";

    if (file.mimeType === "application/pdf") {
       console.log(`📄 [AI Worker] Fetching and parsing PDF...`);
       const pdfResp = await fetch(signedUrl);
       if (!pdfResp.ok) throw new Error("Failed to fetch PDF from B2");
       const arrayBuf = await pdfResp.arrayBuffer();
       const pdfBuffer = Buffer.from(arrayBuf);
       
       const parsedData = await pdfParse(pdfBuffer);
       let text = parsedData.text || "";
       
       // Limit text length to avoid token limits (e.g. 30,000 chars)
       if (text.length > 30000) {
          text = text.substring(0, 30000) + "... [تم الاقتطاع]";
       }

       console.log(`🤖 [AI Worker] Summarizing PDF (${text.length} chars)...`);
       const result = await invokeLLM({
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Analyze this academic content and output EXACTLY a valid JSON object with the following keys:
- abstract: string (Arabic summary, max 4 lines)
- keywords: string (JSON string array of 3-5 keywords)
- language: string ('ar' or 'en')
Do NOT wrap in markdown code blocks. Just the JSON object.
\n\nContent:\n${text}`,
                }
              ],
            },
          ],
        });
        summary = extractAssistantText(result).trim();

    } else if (file.mimeType.startsWith("image/")) {
       console.log(`🖼️ [AI Worker] Summarizing image...`);
       const result = await invokeLLM({
         messages: [
           {
             role: "user",
             content: [
               {
                 type: "text",
                 text: `Analyze this academic image and output EXACTLY a valid JSON object with the following keys:
- abstract: string (Arabic description, max 4 lines)
- keywords: string (JSON string array of 3-5 keywords)
- language: string ('ar' or 'en')
Do NOT wrap in markdown code blocks. Just the JSON object.`,
               },
               {
                 type: "image_url",
                 image_url: {
                   url: signedUrl,
                 },
               },
             ],
           },
         ],
       });
       summary = extractAssistantText(result).trim();
    } else {
       await db.update(aiJobs).set({ status: "failed", errorReason: "Unsupported file type" }).where(eq(aiJobs.id, job.id));
       return;
    }

    // 6. Parse JSON and update academicFiles
    if (summary) {
      try {
        let cleanJson = summary;
        if (cleanJson.startsWith('```json')) cleanJson = cleanJson.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanJson);
        
        await db.update(academicFiles).set({
          abstract: parsed.abstract || null,
          keywords: typeof parsed.keywords === 'string' ? parsed.keywords : JSON.stringify(parsed.keywords || []),
          language: parsed.language || 'ar',
          extractedText: file.mimeType === "application/pdf" ? "تم استخراج النص بواسطة الذكاء الاصطناعي" : null,
          aiProcessedAt: new Date()
        }).where(eq(academicFiles.id, file.id));
      } catch (e) {
        console.error("Failed to parse AI output:", summary);
      }
    }

    // 7. Mark as completed
    await db.update(aiJobs)
      .set({ status: "completed" })
      .where(eq(aiJobs.id, job.id));

    console.log(`✅ [AI Worker] Successfully processed file ${file.id}`);

  } catch (err: any) {
    const isNetworkError = err.cause && ["ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "HANDSHAKE_SSL_ERROR"].includes(err.cause.code);
    if (isNetworkError || err.code === "ECONNREFUSED") {
      console.warn(`⚠️ [AI Worker] Database connection unavailable (${err.cause?.code || err.code}). Retrying...`);
    } else {
      console.error("❌ [AI Worker Error]:", err);
    }
  }
}

let aiWorkerInterval: NodeJS.Timeout | null = null;

export function startAIWorker() {
  if (aiWorkerInterval) return;
  console.log("🚀 [AI Worker] Starting background job processor in main thread...");
  
  aiWorkerInterval = setInterval(async () => {
    try {
      await processNextJob();
    } catch (err) {
      console.error("❌ [AI Worker Loop Error]:", err);
    }
  }, 10000);
}

export function stopAIWorker() {
  if (aiWorkerInterval) {
    clearInterval(aiWorkerInterval);
    aiWorkerInterval = null;
    console.log("🛑 [AI Worker] Stopped.");
  }
}

if (!isMainThread) {
  console.log("🚀 [AI Worker Thread] Loop started.");
  setInterval(async () => {
    await processNextJob();
  }, 10000);
}

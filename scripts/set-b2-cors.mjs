import { S3Client, PutBucketCorsCommand, GetBucketCorsCommand } from "@aws-sdk/client-s3";
import dotenv from "dotenv";

dotenv.config();

const {
  B2_APPLICATION_KEY_ID,
  B2_APPLICATION_KEY,
  B2_BUCKET_NAME,
  B2_ENDPOINT,
  B2_REGION,
  FRONTEND_URL,
  ALLOWED_ORIGINS,
  NODE_ENV,
} = process.env;

if (!B2_APPLICATION_KEY_ID || !B2_APPLICATION_KEY || !B2_BUCKET_NAME || !B2_ENDPOINT) {
  console.error("❌ Missing required environment variables: B2_APPLICATION_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET_NAME, or B2_ENDPOINT");
  process.exit(1);
}

const s3 = new S3Client({
  endpoint: B2_ENDPOINT,
  region: B2_REGION || "auto",
  credentials: {
    accessKeyId: B2_APPLICATION_KEY_ID,
    secretAccessKey: B2_APPLICATION_KEY,
  },
  forcePathStyle: true,
});

function collectAllowedOrigins() {
  const origins = new Set();

  if (NODE_ENV !== "production") {
    origins.add("http://localhost:5173");
    origins.add("http://localhost:4001");
    origins.add("http://127.0.0.1:5173");
  }

  const addOrigin = (raw) => {
    const trimmed = (raw || "").trim().replace(/\/+$/, "");
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      origins.add(`${parsed.protocol}//${parsed.host}`);
    } catch {
      console.warn(`⚠️ Skipping invalid origin: ${trimmed}`);
    }
  };

  addOrigin(FRONTEND_URL);
  for (const entry of (ALLOWED_ORIGINS || "").split(",")) {
    addOrigin(entry);
  }

  return [...origins];
}

async function setCors() {
  const allowedOrigins = collectAllowedOrigins();
  if (allowedOrigins.length === 0) {
    console.error("❌ No allowed origins configured. Set FRONTEND_URL (your Netlify production URL) or ALLOWED_ORIGINS first.");
    process.exit(1);
  }

  const corsRules = {
    CORSRules: [
      {
        AllowedOrigins: allowedOrigins,
        AllowedMethods: ["GET", "PUT", "HEAD", "POST"],
        AllowedHeaders: ["*"],
        ExposeHeaders: ["ETag", "Content-Length", "Content-Type"],
        MaxAgeSeconds: 3600,
      },
    ],
  };

  try {
    console.log(`Setting strict CORS for bucket: ${B2_BUCKET_NAME}`);
    await s3.send(
      new PutBucketCorsCommand({
        Bucket: B2_BUCKET_NAME,
        CORSConfiguration: corsRules,
      })
    );

    console.log("✅ Successfully set CORS rules.");

    const getCorsResponse = await s3.send(
      new GetBucketCorsCommand({
        Bucket: B2_BUCKET_NAME,
      })
    );
    console.log("Current CORS configuration:", JSON.stringify(getCorsResponse.CORSRules, null, 2));
  } catch (error) {
    console.error("❌ Failed to set or verify CORS rules.");
    console.error("Error Details:", error);
    process.exit(1);
  }
}

setCors();

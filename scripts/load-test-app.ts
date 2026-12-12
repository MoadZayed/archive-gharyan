import express from "express";
import { createServer } from "node:http";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// This adapter is only a child of the test runner, and never loads a .env file.
const db = new URL(process.env.DATABASE_URL ?? "invalid:");
if (!process.send || process.env.LOAD_TEST_CHILD !== "1" || db.hostname !== "127.0.0.1" ||
    !/^\/gita_load_[a-f0-9]{12}$/.test(db.pathname)) throw new Error("Isolated load database required");

const { appRouter } = await import("../server/routers");
const { createContext } = await import("../server/_core/context");
const { getDb } = await import("../server/db");
const { setupWebSocket } = await import("../server/ws");
await getDb();
const app = express();
app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
const server = createServer(app);
setupWebSocket(server);

const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();
let started = performance.now();
let cpu = process.cpuUsage();
let peakRss = process.memoryUsage.rss();
const sampling = setInterval(() => { peakRss = Math.max(peakRss, process.memoryUsage.rss()); }, 50);
sampling.unref();
process.once("disconnect", () => process.exit(0));
process.on("message", (message: { id: number; action: string }) => {
  if (message.action === "start") {
    started = performance.now();
    cpu = process.cpuUsage();
    peakRss = process.memoryUsage.rss();
    delay.reset();
  }
  const elapsed = performance.now() - started;
  const spent = process.cpuUsage(cpu);
  process.send?.({ id: message.id, metrics: {
    averageCpuOneCorePercent: elapsed > 0 ? (spent.user + spent.system) / (elapsed * 10) : 0,
    eventLoopP99Ms: delay.percentile(99) / 1e6,
    maxRssMiB: Math.max(peakRss, process.memoryUsage.rss()) / 1048576,
  } });
});
server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address !== "string") process.send?.({ port: address.port });
});

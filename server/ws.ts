import { createRequire } from "node:module";
import { resolveRequestActor } from "./_core/procedures";
import { isOriginAllowed } from "./_core/cors";

const require = createRequire(import.meta.url);
const { WebSocketServer } = require("ws");

const MAX_WS_PAYLOAD_BYTES = 64 * 1024; // 64 KB
const MAX_SOCKETS_PER_USER = 5;

type ClientEntry = { ws: any; collegeId: number };
const clients = new Map<number, Set<ClientEntry>>();

export function setupWebSocket(server: any) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });

  wss.on("error", (err: any) => {
    console.warn("⚠️ [WS Server Error]:", err?.message || err);
  });

  if (server && typeof server.on === "function") {
    server.on("upgrade", (req: any, socket: any, head: any) => {
      socket?.on?.("error", () => {});

      const protocolHeader = String(req?.headers?.["sec-websocket-protocol"] || "");
      if (protocolHeader.includes("vite-hmr")) {
        // Leave Vite dev HMR WebSocket upgrades untouched
        return;
      }

      const rawUrl = String(req?.url || "/");
      const pathname = rawUrl.split("?")[0] || "/";
      if (pathname !== "/" && pathname !== "/ws" && pathname !== "/api/ws") {
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws: any) => {
        wss.emit("connection", ws, req);
      });
    });
  }

  wss.on("connection", async (ws: any, req: any) => {
    // Attach error listener synchronously before any `await` so malformed frames never crash Node
    ws.on("error", (err: any) => {
      console.warn("⚠️ [WS Client Error]:", err?.message || err);
      try {
        ws.terminate();
      } catch {}
    });

    try {
      const origin = req.headers?.origin;
      if (origin && !isOriginAllowed(origin)) {
        ws.close(1008, "Origin not allowed");
        return;
      }

      // Allow token via Authorization header, auth_token cookie, or ?token= fallback
      if (!req.headers?.authorization && !req.headers?.cookie?.includes("auth_token=") && req.url?.includes("token=")) {
        const params = new URLSearchParams(req.url.split("?")[1]);
        const queryToken = params.get("token");
        if (queryToken) {
          req.headers = { ...req.headers, authorization: `Bearer ${queryToken}` };
        }
      }

      const actor = await resolveRequestActor(req);
      if (!actor || actor.role === "professor" || typeof actor.studentDbId !== "number" || actor.studentDbId <= 0) {
        ws.close(1008, "Unauthorized");
        return;
      }

      const studentId = actor.studentDbId;
      let sockets = clients.get(studentId);
      if (!sockets) {
        sockets = new Set();
        clients.set(studentId, sockets);
      }
      if (sockets.size >= MAX_SOCKETS_PER_USER) {
        const oldest = sockets.values().next().value;
        if (oldest) {
          sockets.delete(oldest);
          try { oldest.ws.close(1000, "Connection limit exceeded"); } catch {}
        }
      }
      const entry: ClientEntry = { ws, collegeId: actor.collegeId };
      sockets.add(entry);

      ws.on("close", () => {
        const set = clients.get(studentId);
        if (set) {
          set.delete(entry);
          if (set.size === 0) clients.delete(studentId);
        }
      });

      // Ping/Pong
      ws.on("message", (msg: any) => {
        if (msg.toString() === "ping") {
          ws.send("pong");
        }
      });
    } catch {
      ws.close(1008, "Unauthorized");
    }
  });

  return {
    sendNotification: (studentId: number, data: any) => {
      const sockets = clients.get(studentId);
      if (!sockets) return;
      const payload = JSON.stringify(data);
      for (const entry of sockets) {
        if (entry.ws.readyState === 1) {
          entry.ws.send(payload);
        }
      }
    },
    broadcast: (data: any, collegeId: number) => {
      const payload = JSON.stringify(data);
      clients.forEach((sockets) => {
        for (const entry of sockets) {
          if (entry.collegeId !== collegeId) continue;
          if (entry.ws.readyState === 1) {
            entry.ws.send(payload);
          }
        }
      });
    },
  };
}

export let wsManager: ReturnType<typeof setupWebSocket> | null = null;

export function initWsManager(server: any) {
  wsManager = setupWebSocket(server);
}

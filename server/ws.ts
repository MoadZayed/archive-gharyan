import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { WebSocketServer } = require('ws');
import { verifyToken } from './auth';

const clients = new Map<number, any>();

export function setupWebSocket(server: any) {
  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws: any, req: any) => {
    // Extract token from cookie or header
    let token = '';
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      const match = cookieHeader.match(/(?:^|;\s*)auth_token=([^;]*)/);
      if (match) token = match[1];
    }
    
    if (!token && req.url?.includes('token=')) {
      const params = new URLSearchParams(req.url.split('?')[1]);
      token = params.get('token') || '';
    }

    if (!token) {
      ws.close(1008, "Unauthorized");
      return;
    }

    const decoded = verifyToken(token);
    if (!decoded || typeof decoded.studentDbId !== 'number') {
      ws.close(1008, "Invalid Token");
      return;
    }

    const studentId = decoded.studentDbId;
    clients.set(studentId, ws);

    ws.on('close', () => {
      if (clients.get(studentId) === ws) {
        clients.delete(studentId);
      }
    });

    // Ping/Pong
    ws.on('message', (msg: any) => {
      if (msg.toString() === 'ping') {
        ws.send('pong');
      }
    });
  });

  return {
    sendNotification: (studentId: number, data: any) => {
      const ws = clients.get(studentId);
      if (ws && ws.readyState === 1) { // 1 is WebSocket.OPEN
        ws.send(JSON.stringify(data));
      }
    },
    broadcast: (data: any) => {
      clients.forEach(ws => {
        if (ws.readyState === 1) { // 1 is WebSocket.OPEN
          ws.send(JSON.stringify(data));
        }
      });
    }
  };
}

export let wsManager: ReturnType<typeof setupWebSocket> | null = null;

export function initWsManager(server: any) {
  wsManager = setupWebSocket(server);
}

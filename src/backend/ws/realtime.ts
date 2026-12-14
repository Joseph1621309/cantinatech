import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifySessionToken } from '../utils/security.ts';
import type { UserRole } from '../../shared/types.ts';

interface ClientMeta {
  ws: WebSocket;
  userId?: number;
  role?: UserRole;
  isPublicMonitor?: boolean;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients: Set<ClientMeta> = new Set();

  attach(server: Server): void {
    this.wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      try {
        const pathname = new URL(req.url || '/', 'http://localhost').pathname;
        if (pathname !== '/ws') return;
        this.wss!.handleUpgrade(req, socket, head, (ws) => {
          this.wss!.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });
    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const token = url.searchParams.get('token');
      const monitor = url.searchParams.get('monitor') === '1';

      const meta: ClientMeta = { ws, isPublicMonitor: monitor };
      if (token) {
        const decoded = verifySessionToken(token);
        if (decoded) {
          meta.userId = decoded.sub;
          meta.role = decoded.role;
        }
      }

      this.clients.add(meta);

      ws.send(JSON.stringify({ type: 'connected', payload: { timestamp: new Date().toISOString() } }));

      ws.on('close', () => {
        this.clients.delete(meta);
      });
      ws.on('error', () => {
        this.clients.delete(meta);
      });
    });
  }

  broadcastPublicMonitor(event: { type: string; payload: unknown }): void {
    const serialized = JSON.stringify(event);
    for (const c of this.clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(serialized);
      }
    }
  }

  broadcastToRoles(roles: UserRole[], event: { type: string; payload: unknown }): void {
    const serialized = JSON.stringify(event);
    for (const c of this.clients) {
      if (c.ws.readyState === WebSocket.OPEN && c.role && roles.includes(c.role)) {
        c.ws.send(serialized);
      }
    }
  }

  sendToUser(userId: number, event: { type: string; payload: unknown }): void {
    const serialized = JSON.stringify(event);
    for (const c of this.clients) {
      if (c.ws.readyState === WebSocket.OPEN && c.userId === userId) {
        c.ws.send(serialized);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();

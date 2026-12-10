import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { verifyToken } from './auth';

let io: Server | null = null;

export function initRealtime(server: HttpServer, origins: string[]) {
  io = new Server(server, { cors: { origin: origins } });
  io.use((socket, next) => {
    try {
      const token = (socket.handshake.auth as { token?: string } | undefined)?.token || '';
      socket.data.user = verifyToken(token);
      next();
    } catch {
      next(new Error('unauthorised'));
    }
  });
  io.on('connection', (socket) => {
    // Each organisation has its own room, so updates never cross organisations.
    socket.join(`org:${socket.data.user.organisationId}`);
  });
  return io;
}

export function emitToOrg(organisationId: string, event: string, payload: unknown) {
  io?.to(`org:${organisationId}`).emit(event, payload);
}

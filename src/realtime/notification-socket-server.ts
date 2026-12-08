import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { verifyNotificationSocketTicket } from "../lib/notification-socket";

const MAX_PUBLISH_BODY_BYTES = 64 * 1024;
const MAX_PUBLISH_RECIPIENTS = 1000;
const SOCKET_AUTH_TIMEOUT_MS = 5000;
const KEEPALIVE_INTERVAL_MS = 30_000;

interface NotificationSocketServerOptions {
  secret: string;
  allowedOrigins?: string[];
}

interface AuthenticatedSocket extends WebSocket {
  isAlive?: boolean;
  authenticatedUserId?: string;
  authenticating?: boolean;
  authTimeout?: ReturnType<typeof setTimeout>;
}

function sendJson(response: ServerResponse, status: number, body: Record<string, unknown>) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function hasValidSecret(request: IncomingMessage, expected: string): boolean {
  const authorization = request.headers.authorization ?? "";
  if (!authorization.startsWith("Bearer ")) return false;
  const received = Buffer.from(authorization.slice(7));
  const expectedBuffer = Buffer.from(expected);
  return received.length === expectedBuffer.length && timingSafeEqual(received, expectedBuffer);
}

function isAllowedOrigin(originHeader: string | undefined, allowedOrigins: Set<string>): boolean {
  if (!originHeader) return true;
  try {
    return allowedOrigins.has(new URL(originHeader).origin);
  } catch {
    return false;
  }
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_PUBLISH_BODY_BYTES) {
      const error = new Error("Publication trop volumineuse.");
      error.name = "PayloadTooLargeError";
      throw error;
    }
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createNotificationSocketServer({
  secret,
  allowedOrigins = [],
}: NotificationSocketServerOptions): {
  server: Server;
  publishToUsers: (userIds: string[]) => number;
  close: () => Promise<void>;
} {
  const recipients = new Map<string, Set<AuthenticatedSocket>>();
  const allowedOriginSet = new Set(allowedOrigins.map((origin) => {
    try {
      return new URL(origin).origin;
    } catch {
      return "";
    }
  }).filter(Boolean));
  const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });

  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (request.method === "GET" && path === "/health") {
      sendJson(response, 200, { status: "ok" });
      return;
    }
    if (request.method !== "POST" || path !== "/publish") {
      sendJson(response, 404, { error: "Not found" });
      return;
    }
    if (!hasValidSecret(request, secret)) {
      sendJson(response, 401, { error: "Unauthorized" });
      return;
    }
    const contentLength = Number(request.headers["content-length"] ?? 0);
    if (contentLength > MAX_PUBLISH_BODY_BYTES) {
      sendJson(response, 413, { error: "Payload too large" });
      return;
    }

    try {
      const body = await readJsonBody(request);
      const userIds = body && typeof body === "object" && "userIds" in body
        ? (body as { userIds?: unknown }).userIds
        : null;
      if (!Array.isArray(userIds) || userIds.length > MAX_PUBLISH_RECIPIENTS ||
          userIds.some((id) => typeof id !== "string" || id.length === 0 || id.length > 200)) {
        sendJson(response, 400, { error: "Invalid recipients" });
        return;
      }
      const delivered = publishToUsers(userIds);
      sendJson(response, 202, { delivered });
    } catch (error) {
      const status = error instanceof Error && error.name === "PayloadTooLargeError" ? 413 : 400;
      sendJson(response, status, { error: status === 413 ? "Payload too large" : "Invalid JSON" });
    }
  });

  server.on("upgrade", (request, socket, head) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path !== "/ws" || !isAllowedOrigin(request.headers.origin, allowedOriginSet)) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    webSocketServer.handleUpgrade(request, socket, head, (client) => {
      webSocketServer.emit("connection", client, request);
    });
  });

  webSocketServer.on("connection", (rawSocket) => {
    const client = rawSocket as AuthenticatedSocket;
    client.isAlive = true;
    client.authTimeout = setTimeout(() => {
      if (!client.authenticatedUserId) client.close(1008, "Authentication required");
    }, SOCKET_AUTH_TIMEOUT_MS);

    client.on("pong", () => {
      client.isAlive = true;
    });
    client.on("message", (data, isBinary) => {
      if (client.authenticatedUserId || client.authenticating || isBinary) {
        client.close(1008, "Unexpected message");
        return;
      }
      client.authenticating = true;
      void (async () => {
        try {
          const message = JSON.parse(data.toString()) as { type?: unknown; ticket?: unknown };
          if (message.type !== "authenticate" || typeof message.ticket !== "string") {
            client.close(1008, "Invalid authentication");
            return;
          }
          const userId = await verifyNotificationSocketTicket(message.ticket, secret);
          if (!userId || client.readyState !== WebSocket.OPEN) {
            client.close(1008, "Invalid authentication");
            return;
          }
          clearTimeout(client.authTimeout);
          client.authenticatedUserId = userId;
          const userSockets = recipients.get(userId) ?? new Set<AuthenticatedSocket>();
          userSockets.add(client);
          recipients.set(userId, userSockets);
          client.send(JSON.stringify({ type: "ready" }));
        } catch {
          client.close(1008, "Invalid authentication");
        }
      })();
    });
    client.on("close", () => {
      clearTimeout(client.authTimeout);
      const userId = client.authenticatedUserId;
      if (!userId) return;
      const userSockets = recipients.get(userId);
      userSockets?.delete(client);
      if (userSockets?.size === 0) recipients.delete(userId);
    });
  });

  const keepalive = setInterval(() => {
    webSocketServer.clients.forEach((rawSocket) => {
      const client = rawSocket as AuthenticatedSocket;
      if (client.readyState !== WebSocket.OPEN) return;
      if (client.isAlive === false) {
        client.terminate();
        return;
      }
      client.isAlive = false;
      client.ping();
    });
  }, KEEPALIVE_INTERVAL_MS);
  keepalive.unref();

  const publishToUsers = (userIds: string[]) => {
    const payload = JSON.stringify({ type: "notifications.updated" });
    let delivered = 0;
    for (const userId of new Set(userIds)) {
      const sockets = recipients.get(userId);
      if (!sockets) continue;
      for (const client of sockets) {
        if (client.readyState !== WebSocket.OPEN) continue;
        client.send(payload, (error) => {
          if (error) client.terminate();
        });
        delivered += 1;
      }
    }
    return delivered;
  };

  const close = async () => {
    clearInterval(keepalive);
    webSocketServer.clients.forEach((client) => client.terminate());
    await new Promise<void>((resolve) => {
      webSocketServer.close(() => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
      });
    });
  };

  return { server, publishToUsers, close };
}
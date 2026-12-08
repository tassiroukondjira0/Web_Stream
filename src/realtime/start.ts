import "dotenv/config";
import { createNotificationSocketServer } from "./notification-socket-server";
import { getNotificationSocketSecret } from "../lib/notification-socket";

const defaultOrigins = [
  "https://cinemax-stream.site",
  "https://www.cinemax-stream.site",
];
if (process.env.NODE_ENV !== "production") {
  defaultOrigins.push("http://localhost:3000", "http://127.0.0.1:3000");
}

const allowedOrigins = process.env.NOTIFICATION_SOCKET_ALLOWED_ORIGINS
  ?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean) ?? defaultOrigins;
const realtimeServer = createNotificationSocketServer({
  secret: getNotificationSocketSecret(),
  allowedOrigins,
});
const port = Number(process.env.PORT ?? 10000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT doit être un port TCP valide.");
}

realtimeServer.server.listen(port, "0.0.0.0", () => {
  console.info(`Service WebSocket de notifications démarré sur le port ${port}.`);
});

const shutdown = () => {
  void realtimeServer.close().finally(() => process.exit(0));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
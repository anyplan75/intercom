import http from "node:http";
import { config } from "./config";
import { createHttpApp } from "./http";
import { attachSignaling } from "./signaling";

const app = createHttpApp();
const server = http.createServer(app);
attachSignaling(server);

server.listen(config.port, () => {
  console.log(
    `[intercom-server] listening on :${config.port} (health=/health ice=/api/ice-config)`,
  );
});

function shutdown(signal: string) {
  console.log(`[intercom-server] ${signal} — shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

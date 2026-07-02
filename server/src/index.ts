import { createServer } from "http";
import { createApp } from "./app";
import { env } from "./config/env";
import { initSocket } from "./socket/io";
import { startScheduler } from "./services/scheduler.service";

const app = createApp();
const httpServer = createServer(app);

initSocket(httpServer);
startScheduler();

httpServer.listen(env.port, () => {
  console.log(`Server listening on http://localhost:${env.port}`);
});

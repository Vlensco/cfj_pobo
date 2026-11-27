import "dotenv/config";
import { createServer } from "http";
import net from "net";
import { createExpressApp } from "./app";
import { startWisePaymentSync } from "../modules/payments/wiseSync";
import { startMidtransPaymentSync } from "../modules/payments/midtransSync";
import { startPaymentExpiry } from "../modules/orders/orderPayments";
import { startShopRateUpdates } from "../modules/payments/shopRate";
import { serveStatic, setupVite } from "./vite";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => server.close(() => resolve(true)));
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) return port;
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = createExpressApp();
  const server = createServer(app);

  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);
  if (port !== preferredPort) console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  server.listen(port, () => console.log(`Server running on http://localhost:${port}/`));
  startWisePaymentSync();
  startMidtransPaymentSync();
  startPaymentExpiry();
  startShopRateUpdates();
}

startServer().catch(console.error);


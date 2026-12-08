import express from "express";
import accountRoutes from "./routes/accountRoutes.js";
import transferRoutes from "./routes/transferRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";

export function createApp({ database } = {}) {
  const app = express();

  app.use(express.json());
  app.get("/health", (_request, response) => response.json({ status: "ok" }));
  app.use("/accounts", accountRoutes({ database }));
  app.use("/transfers", transferRoutes({ database }));
  app.use((_request, response) => response.status(404).json({ error: "route_not_found" }));
  app.use(errorHandler);

  return app;
}

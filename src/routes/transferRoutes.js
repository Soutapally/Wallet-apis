import { Router } from "express";
import { transfer } from "../controllers/transferController.js";

export default function transferRoutes({ database } = {}) {
  const router = Router();
  router.post("/", transfer({ database }));
  return router;
}

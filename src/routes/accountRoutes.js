import { Router } from "express";
import { createAccount, getBalance, deposit } from "../controllers/accountController.js";

export default function accountRoutes({ database } = {}) {
  const router = Router();
  router.post("/", createAccount({ database }));
  router.get("/:accountId/balance", getBalance({ database }));
  router.post("/:accountId/deposits", deposit({ database }));
  return router;
}

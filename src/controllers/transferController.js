import * as walletService from "../services/walletService.js";

export const transfer = ({ database } = {}) => (request, response, next) => {
  try {
    const { fromAccountId, toAccountId, amountPaise } = request.body ?? {};
    response.status(201).json(
      walletService.transfer(
        database,
        fromAccountId,
        toAccountId,
        amountPaise,
        request.get("Idempotency-Key"),
      ),
    );
  } catch (error) {
    next(error);
  }
};

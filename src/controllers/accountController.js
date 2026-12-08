import * as walletService from "../services/walletService.js";

export const createAccount = ({ database } = {}) => (_request, response, next) => {
  try {
    response.status(201).json(walletService.createAccount(database));
  } catch (error) {
    next(error);
  }
};

export const getBalance = ({ database } = {}) => (request, response, next) => {
  try {
    response.json(walletService.getBalance(database, request.params.accountId));
  } catch (error) {
    next(error);
  }
};

export const deposit = ({ database } = {}) => (request, response, next) => {
  try {
    const result = walletService.deposit(
      database,
      request.params.accountId,
      request.body?.amountPaise,
    );
    response.json(result);
  } catch (error) {
    next(error);
  }
};

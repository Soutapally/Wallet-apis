export function errorHandler(error, _request, response, _next) {
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return response.status(400).json({ error: "invalid_json" });
  }

  if (Number.isInteger(error.status) && typeof error.code === "string") {
    return response.status(error.status).json({ error: error.code });
  }

  console.error(error);
  return response.status(500).json({ error: "internal_server_error" });
}

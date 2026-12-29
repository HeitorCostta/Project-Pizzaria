import { STATUS_CODES } from "node:http";
import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler, Request, RequestHandler, Response } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import { ZodError } from "zod";
import { AppError } from "../lib/app-error";

type Controller = (
  req: Request<ParamsDictionary, unknown, unknown>,
  res: Response<unknown>,
) => Promise<void>;

export function asyncHandler(controller: Controller): RequestHandler {
  return (req, res, next) => {
    void controller(req, res).catch(next);
  };
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, "Rota não encontrada."));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    res.status(error.status).json({ error: STATUS_CODES[error.status], message: error.message });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: "Bad Request",
      message: "Dados inválidos.",
      details: error.issues.map(({ path, message }) => ({ path, message })),
    });
    return;
  }

  if (error instanceof SyntaxError && "type" in error && error.type === "entity.parse.failed") {
    res.status(400).json({ error: "Bad Request", message: "JSON inválido." });
    return;
  }

  if (error instanceof URIError) {
    res.status(400).json({ error: "Bad Request", message: "Parâmetro de rota inválido." });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") {
      res.status(404).json({ error: "Not Found", message: "Registro não encontrado." });
      return;
    }

    if (error.code === "P2002" || error.code === "P2003") {
      const message = error.code === "P2002"
        ? "Já existe um registro com estes dados."
        : "A operação conflita com um registro relacionado.";
      res.status(409).json({ error: "Conflict", message });
      return;
    }
  }

  console.error("Erro inesperado na API", error);
  res.status(500).json({ error: "Internal Server Error", message: "Erro interno da API." });
};

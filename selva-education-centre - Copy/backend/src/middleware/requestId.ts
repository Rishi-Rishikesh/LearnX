import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

const SAFE_REQUEST_ID = /^[a-zA-Z0-9_-]{8,128}$/;

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const id = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = id;
  res.setHeader('x-request-id', id);
  next();
}

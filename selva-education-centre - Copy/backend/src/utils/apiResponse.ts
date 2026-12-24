import { Response } from 'express';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function normalizeJsonValue(value: unknown): unknown {
  if (typeof value === 'bigint') {
    return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }
  if (value instanceof Date || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(normalizeJsonValue);
  }
  // Preserve Prisma Decimal / objects with custom toJSON()
  const record = value as Record<string, unknown>;
  if (typeof record.toJSON === 'function') {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = normalizeJsonValue(v);
  }
  return out;
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200, meta?: PaginationMeta): Response {
  return res.status(statusCode).json({
    success: true,
    data: normalizeJsonValue(data),
    ...(meta ? { meta } : {}),
  });
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function getLang(header?: string): 'EN' | 'TA' {
  return header?.toLowerCase().startsWith('ta') ? 'TA' : 'EN';
}

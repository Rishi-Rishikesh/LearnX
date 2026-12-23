import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../config/env';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  purpose?: 'ACCESS';
}

export interface ApplicationTokenPayload {
  sub: string;
  applicationId?: string;
  role: UserRole;
  purpose: 'REGISTRATION_FLOW';
}

export function signAccessToken(payload: Omit<AccessTokenPayload, 'purpose'>): string {
  return jwt.sign({ ...payload, purpose: 'ACCESS' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload & { purpose?: string };
  if (decoded.purpose && decoded.purpose !== 'ACCESS') {
    throw new Error('Scoped token cannot be used as an access token');
  }
  return decoded;
}

export function signApplicationToken(payload: Omit<ApplicationTokenPayload, 'purpose'>): string {
  return jwt.sign(
    { ...payload, purpose: 'REGISTRATION_FLOW' },
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: (env.APPLICATION_TOKEN_EXPIRES_IN || '2h') as SignOptions['expiresIn'],
    },
  );
}

export function verifyApplicationToken(token: string): ApplicationTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as ApplicationTokenPayload;
  if (decoded.purpose !== 'REGISTRATION_FLOW') {
    throw new Error('Invalid registration application token');
  }
  return decoded;
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

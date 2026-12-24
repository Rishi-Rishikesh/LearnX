import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env';

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, env.BCRYPT_SALT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface PasswordStrengthResult {
  valid: boolean;
  issues: string[];
  checks: {
    minLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasNumber: boolean;
    hasSpecial: boolean;
  };
}

export function validatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 8 && password.length <= 128,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9\s]/.test(password),
  };
  const issues: string[] = [];
  if (!checks.minLength) issues.push('Password must be between 8 and 128 characters');
  if (!checks.hasUppercase) issues.push('Password must include at least one uppercase letter');
  if (!checks.hasLowercase) issues.push('Password must include at least one lowercase letter');
  if (!checks.hasNumber) issues.push('Password must include at least one number');
  if (!checks.hasSpecial) issues.push('Password must include at least one special character');

  return {
    valid: issues.length === 0,
    issues,
    checks,
  };
}

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must not exceed 128 characters')
  .superRefine((val, ctx) => {
    const result = validatePasswordStrength(val);
    if (!result.valid) {
      for (const issue of result.issues) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: issue,
        });
      }
    }
  });

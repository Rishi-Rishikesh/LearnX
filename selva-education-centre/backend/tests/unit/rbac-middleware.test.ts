import { Request, Response } from 'express';
import { UserRole } from '@prisma/client';
import { authorizeRoles } from '../../src/middleware/authorize';
import { AppError } from '../../src/utils/apiResponse';

describe('authorizeRoles middleware', () => {
  it('allows matching role to proceed', () => {
    const req = { user: { role: UserRole.TEACHER } } as unknown as Request;
    const res = {} as Response;
    const next = jest.fn();

    authorizeRoles(UserRole.ADMIN, UserRole.TEACHER)(req, res, next);
    expect(next).toHaveBeenCalledWith();
  });

  it('rejects disallowed role with 403 AppError', () => {
    const req = { user: { role: UserRole.STUDENT } } as unknown as Request;
    const res = {} as Response;
    const next = jest.fn();

    authorizeRoles(UserRole.ADMIN)(req, res, next);
    const err = next.mock.calls[0][0] as AppError;
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });
});

import { signAccessToken, verifyAccessToken, generateRefreshToken, hashRefreshToken } from '../../src/utils/jwt';
import { hashPassword, verifyPassword } from '../../src/utils/password';
import { parsePagination, buildPaginationMeta } from '../../src/utils/pagination';
import { UserRole } from '@prisma/client';

describe('Security & Utility Helpers', () => {
  it('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('SelvaTest@2026');
    expect(hash).not.toBe('SelvaTest@2026');
    await expect(verifyPassword('SelvaTest@2026', hash)).resolves.toBe(true);
    await expect(verifyPassword('WrongPassword', hash)).resolves.toBe(false);
  });

  it('signs and verifies JWT access tokens', () => {
    const token = signAccessToken({ sub: 'user-123', role: UserRole.STUDENT });
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe('user-123');
    expect(decoded.role).toBe(UserRole.STUDENT);
  });

  it('generates opaque refresh tokens and deterministic SHA-256 hashes', () => {
    const raw = generateRefreshToken();
    expect(raw).toHaveLength(64);
    const h1 = hashRefreshToken(raw);
    const h2 = hashRefreshToken(raw);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(raw);
  });

  it('parses pagination parameters safely within bounds', () => {
    expect(parsePagination({ page: '2', limit: '15' })).toEqual({ page: 2, limit: 15, skip: 15 });
    expect(parsePagination({ page: '-5', limit: '999' }, 50)).toEqual({ page: 1, limit: 50, skip: 0 });
    expect(buildPaginationMeta(2, 15, 40)).toEqual({ page: 2, limit: 15, total: 40, totalPages: 3 });
  });
});

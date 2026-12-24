import request from 'supertest';
import { createApp } from '../../src/app';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn() },
  },
}));

describe('OpenAPI / Swagger Docs & 404 Handling', () => {
  const app = createApp();

  it('serves OpenAPI 3.0 spec at GET /api/v1/docs/openapi.json', async () => {
    const res = await request(app).get('/api/v1/docs/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.info.title).toBe('Selva Education Centre API');
    expect(res.body.components.securitySchemes.bearerAuth).toBeDefined();
    expect(res.body.paths['/api/v1/health']).toBeDefined();
    expect(res.body.paths['/api/v1/health/ready']).toBeDefined();
    expect(res.body.paths['/api/v1/auth/login']).toBeDefined();
    expect(res.body.paths['/api/v1/exams']).toBeDefined();
    expect(res.body.paths['/api/v1/audit-logs']).toBeDefined();
  });

  it('serves Swagger UI at GET /api/v1/docs/', async () => {
    const res = await request(app).get('/api/v1/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('returns 404 NOT_FOUND (not 401) for unknown /api/v1/* endpoints', async () => {
    const res = await request(app)
      .get('/api/v1/nonexistent-endpoint')
      .set('x-request-id', 'phase2-404-check');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBe('phase2-404-check');
  });
});

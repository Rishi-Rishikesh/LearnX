import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/config/prisma';

jest.mock('../../src/config/prisma', () => ({
  prisma: {
    $queryRaw: jest.fn().mockResolvedValue([1]),
    user: { findUnique: jest.fn() },
  },
}));

describe('Request ID & Health Endpoints', () => {
  const app = createApp();

  beforeEach(() => {
    (prisma.$queryRaw as jest.Mock).mockReset();
    (prisma.$queryRaw as jest.Mock).mockResolvedValue([1]);
  });

  it('generates and returns x-request-id header on requests', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeDefined();
    expect(typeof res.headers['x-request-id']).toBe('string');
    expect(res.headers['x-request-id'].length).toBeGreaterThanOrEqual(8);
  });

  it('echoes a valid incoming x-request-id header', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', 'selva-trace-123456');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('selva-trace-123456');
  });

  it('GET /api/v1/health returns liveness ok without requiring DB', async () => {
    (prisma.$queryRaw as jest.Mock).mockRejectedValueOnce(new Error('DB down'));
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('GET /api/v1/health/ready returns 200 when DB is connected', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ready');
    expect(res.body.data.db).toBe('connected');
  });

  it('GET /api/v1/health/ready returns 503 with requestId when DB is unreachable', async () => {
    (prisma.$queryRaw as jest.Mock).mockRejectedValueOnce(new Error('Connection refused'));
    const res = await request(app)
      .get('/api/v1/health/ready')
      .set('x-request-id', 'ready-fail-0001');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.body.error.requestId).toBe('ready-fail-0001');
  });

  it('includes requestId in 404 error responses', async () => {
    const res = await request(app)
      .get('/does-not-exist')
      .set('x-request-id', 'missing-route-001');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.requestId).toBe('missing-route-001');
  });
});

import { Response } from 'express';
import { AppError, getLang, sendSuccess } from '../../src/utils/apiResponse';

describe('API Response & Localization Helpers', () => {
  it('resolves EN or TA language from Accept-Language header', () => {
    expect(getLang('ta-LK')).toBe('TA');
    expect(getLang('TA')).toBe('TA');
    expect(getLang('en-US')).toBe('EN');
    expect(getLang(undefined)).toBe('EN');
  });

  it('wraps payloads in the standard success envelope', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const res = { status } as unknown as Response;

    sendSuccess(res, { id: '1' }, 201, { page: 1, limit: 20, total: 1, totalPages: 1 });
    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledWith({
      success: true,
      data: { id: '1' },
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });

  it('constructs structured AppError instances', () => {
    const err = new AppError(422, 'UNPROCESSABLE_ENTITY', 'Window closed');
    expect(err.statusCode).toBe(422);
    expect(err.code).toBe('UNPROCESSABLE_ENTITY');
    expect(err.message).toBe('Window closed');
  });
});

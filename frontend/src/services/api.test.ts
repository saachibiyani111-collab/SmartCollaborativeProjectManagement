import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it } from 'vitest';
import { api, ApiError, http } from './api';

/** Makes the next requests end with the given HTTP status and body. */
function answerWith(status: number, data: unknown): AxiosAdapter {
  return async (config: InternalAxiosRequestConfig) => {
    throw new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, null, { status, statusText: '', data, headers: {}, config });
  };
}

/** The error a request ends with (the test fails when the request succeeds). */
const failure = (request: Promise<unknown>): Promise<ApiError> =>
  request.then(
    () => {
      throw new Error('The request should have failed');
    },
    (e: unknown) => e as ApiError,
  );

describe('error messages of the API client', () => {
  const original = http.defaults.adapter;
  afterEach(() => {
    http.defaults.adapter = original;
  });

  it('says that the API server is not running when the proxy answers 502 without a body', async () => {
    http.defaults.adapter = answerWith(502, '');
    const error = await failure(api.post('/auth/register', {}));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('API_DOWN');
    expect(error.message).toMatch(/API server is not running/);
  });

  it('keeps the message of the API when it sends one, also on 503', async () => {
    http.defaults.adapter = answerWith(503, { error: { message: 'The database is not reachable.', code: 'DB_DOWN' } });
    const error = await failure(api.get('/health'));
    expect(error.message).toBe('The database is not reachable.');
    expect(error.code).toBe('DB_DOWN');
  });

  it('keeps the general sentence for other answers without a body', async () => {
    http.defaults.adapter = answerWith(500, '');
    const error = await failure(api.get('/anything'));
    expect(error.message).toBe('Something went wrong. Please try again.');
  });
});

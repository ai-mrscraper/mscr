import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import runConnector from '../../../src/utils/testHarness';

// All HTTP calls are mocked; these tests never reach the live API.
beforeEach(() => {
  process.env.apiKey = 'test-api-key';
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });

test('saves the raw account status response unchanged', async () => {
  const body = {
    message: 'Example response',
    data: {
      id: 'ACCOUNT_ID',
      tokenLimit: 100000,
      tokenUsage: 2500,
      stripeStatus: 'active',
      user: {
        name: 'Example user',
        email: 'user@example.com',
        isVerified: true,
      },
      subscriptionItem: { name: 'Example plan', tokenLimit: 100000 },
      scraperAllowance: { remaining: 97500, plans: [{ remaining: 97500 }] },
    },
  };
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(body));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, { outputVariable: 'account' });

  // No summarizing, no removed fields, no calculated fields
  expect(ctx.outputs['account']).toEqual(body);

  const [requestUrl, init] = fetchMock.mock.calls[0];
  expect(requestUrl).toBe(
    'https://api.app.mrscraper.com/api/v1/subscription-accounts',
  );
  expect(init.method).toBe('GET');
  expect(init.body).toBeUndefined();
  expect(init.headers['x-api-token']).toBe('test-api-key');
  expect(init.headers.Authorization).toBe('Bearer test-api-key');
});

test('reports an invalid API key', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        jsonResponse(
          { message: 'Unauthorized access', error: 'Unauthorized' },
          401,
        ),
      ),
  );

  const { handler } = await import('./handler.ts');
  await expect(
    runConnector(handler, { outputVariable: 'account' }),
  ).rejects.toThrow('Unauthorized or invalid token');
});

test('redacts the API key from API errors', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ message: 'Server error for test-api-key' }, 500),
      ),
  );

  const { handler } = await import('./handler.ts');
  const error = await runConnector(handler, {
    outputVariable: 'account',
  }).catch((err: Error) => err);

  expect((error as Error).message).toContain('HTTP 500');
  expect((error as Error).message).toContain('[REDACTED]');
  expect((error as Error).message).not.toContain('test-api-key');
});

test('stops waiting after the fixed 600 second deadline', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(new Error('aborted')),
        );
      }),
  );
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const result = runConnector(handler, { outputVariable: 'account' }).catch(
    (err: Error) => err,
  );

  await vi.advanceTimersByTimeAsync(599_999);
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(((await result) as Error).message).toBe(
    'MrScraper did not respond within 600 seconds.',
  );
});

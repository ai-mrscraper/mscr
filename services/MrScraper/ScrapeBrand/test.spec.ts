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
    headers: { 'content-type': 'application/json' },
  });

test('sends the documented request and saves the response', async () => {
  const body = {
    data: {
      job_id: 'JOB_ID',
      status: 'succeeded',
      url: 'https://example.com',
      final_url: 'https://example.com',
      brand: {
        name: 'Example brand',
        colors: { background: '#ffffff', text: '#222222' },
        typography: { body: { font_family: 'Example font' } },
      },
      error: null,
      bundle_url: null,
    },
    message: 'Example response',
  };
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(body));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    url: 'https://example.com',
    outputVariable: 'brand',
  });

  expect(ctx.outputs['brand']).toEqual(body);

  const [requestUrl, init] = fetchMock.mock.calls[0];
  // The standard example request
  expect(requestUrl).toBe(
    'https://api.mrscraper.com/?action=brand-scraping&url=https%3A%2F%2Fexample.com&bundle=none',
  );
  expect(init.method).toBe('GET');
  expect(init.headers['x-api-token']).toBe('test-api-key');
  expect(init.headers.Authorization).toBe('Bearer test-api-key');
});

test('ignores page controls', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: {} }));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    timeout: '60',
    geoCode: 'us',
    outputVariable: 'brand',
  });

  const sent = new URL(fetchMock.mock.calls[0][0]);
  expect([...sent.searchParams.keys()]).toEqual(['action', 'url', 'bundle']);
});

test('rejects an invalid URL before calling the API', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await expect(
    runConnector(handler, { url: 'example.com', outputVariable: 'brand' }),
  ).rejects.toThrow('url must be an absolute HTTP or HTTPS URL');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('reports API errors without the API key', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'Unauthorized' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ detail: 'Failed for test-api-key' }, 500),
      ),
  );

  const { handler } = await import('./handler.ts');
  const run = () =>
    runConnector(handler, {
      url: 'https://example.com',
      outputVariable: 'brand',
    });
  await expect(run()).rejects.toThrow('Unauthorized or invalid token');
  const error = await run().catch((err: Error) => err);
  expect((error as Error).message).toContain('HTTP 500');
  expect((error as Error).message).not.toContain('test-api-key');
});

test('stops waiting after the fixed 120 second deadline', async () => {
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
  const result = runConnector(handler, {
    url: 'https://example.com',
    outputVariable: 'brand',
  }).catch((err: Error) => err);

  await vi.advanceTimersByTimeAsync(119_999);
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(((await result) as Error).message).toBe(
    'MrScraper did not respond within 120 seconds.',
  );
});

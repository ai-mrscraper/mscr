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

test('sends the documented request and saves the response', async () => {
  const body = { html: '<html>...</html>', screenshot: 'BASE64_PNG_DATA' };
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(body));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    url: 'https://example.com',
    outputVariable: 'shot',
  });

  expect(ctx.outputs['shot']).toEqual(body);

  const [requestUrl, init] = fetchMock.mock.calls[0];
  const sent = new URL(requestUrl);
  expect(sent.origin + sent.pathname).toBe('https://api.mrscraper.com/');
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['screenshot', 'full'],
    ['html', 'false'],
    ['markdown', 'false'],
    ['browserRendering', 'true'],
    ['timeout', '300'],
    ['saveResult', 'true'],
    ['maxAge', '0'],
  ]);
  // The API key is sent in headers, never in the URL
  expect(requestUrl).not.toContain('test-api-key');
  expect(init.method).toBe('GET');
  expect(init.headers['x-api-token']).toBe('test-api-key');
  expect(init.headers.Authorization).toBe('Bearer test-api-key');
});

test('matches the standard example request', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(jsonResponse({ html: '', screenshot: 'AAAA' }));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    screenshot: 'top',
    timeout: '120',
    tokenCap: '20',
    cookies: 'cookie_name=value',
    outputVariable: 'shot',
  });

  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&screenshot=top&html=false&markdown=false&browserRendering=true&timeout=120&saveResult=true&tokenCap=20&maxAge=0&cookies=cookie_name%3Dvalue',
  );
});

test('sends the remaining options and saves the PNG file', async () => {
  const png = Buffer.from('fake-png-bytes');
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      jsonResponse({ html: '', screenshot: png.toString('base64') }),
    );
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    url: 'https://example.com',
    screenshot: '1920x1080-75',
    waitForSelector: '#app',
    geoCode: 'SG',
    maxAge: '60000',
    maxRetries: '1',
    outputVariable: 'shot',
    screenshotFileVariable: 'shotFile',
  });

  expect(ctx.outputs['shotFile']).toMatch(/^file:\/\/.+\.png$/);
  const sent = new URL(fetchMock.mock.calls[0][0]);
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['screenshot', '1920x1080-75'],
    ['html', 'false'],
    ['markdown', 'false'],
    ['browserRendering', 'true'],
    ['timeout', '300'],
    ['waitForSelector', '#app'],
    ['geoCode', 'sg'],
    ['saveResult', 'true'],
    ['maxAge', '60000'],
    ['maxRetries', '1'],
  ]);
});

test('rejects invalid inputs before calling the API', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const run = (inputs: Record<string, unknown>) =>
    runConnector(handler, {
      url: 'https://example.com',
      outputVariable: 'shot',
      ...inputs,
    });

  await expect(run({ url: 'not a url' })).rejects.toThrow('url');
  await expect(run({ screenshot: 'half' })).rejects.toThrow(
    'screenshot must be full, top, or WIDTHxHEIGHT',
  );
  await expect(run({ screenshot: '99x800' })).rejects.toThrow('screenshot');
  await expect(run({ screenshot: '3841x800' })).rejects.toThrow('screenshot');
  await expect(run({ screenshot: '1280x800-301' })).rejects.toThrow(
    'screenshot',
  );
  await expect(run({ timeout: '331' })).rejects.toThrow('timeout');
  await expect(run({ maxAge: '-1' })).rejects.toThrow('maxAge');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('reports an invalid API key', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(jsonResponse({ message: 'Unauthorized' }, 401)),
  );

  const { handler } = await import('./handler.ts');
  await expect(
    runConnector(handler, {
      url: 'https://example.com',
      outputVariable: 'shot',
    }),
  ).rejects.toThrow('Unauthorized or invalid token');
});

test('stops waiting after timeout + 30 seconds', async () => {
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
    timeout: '10',
    outputVariable: 'shot',
  }).catch((err: Error) => err);

  await vi.advanceTimersByTimeAsync(39_999);
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(((await result) as Error).message).toBe(
    'MrScraper did not respond within 40 seconds.',
  );
});

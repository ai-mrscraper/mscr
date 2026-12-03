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

const textResponse = (body: string, contentType: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': contentType } });

test('sends the documented request and saves the Markdown text', async () => {
  const markdown = '# Example page\n\nExample Markdown content...';
  const fetchMock = vi
    .fn()
    .mockResolvedValue(textResponse(markdown, 'text/markdown; charset=utf-8'));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    url: 'https://example.com',
    outputVariable: 'page',
  });

  expect(ctx.outputs['page']).toBe(markdown);

  const [requestUrl, init] = fetchMock.mock.calls[0];
  const sent = new URL(requestUrl);
  expect(sent.origin + sent.pathname).toBe('https://api.mrscraper.com/');
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['markdown', 'true'],
    ['html', 'false'],
    ['screenshot', 'false'],
    ['timeout', '300'],
    ['warmStart', 'false'],
    ['blockResources', 'false'],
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
    .mockResolvedValue(textResponse('# Example', 'text/markdown'));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    warmStart: 'true',
    maxAge: '86400000',
    tokenCap: '20',
    cookies: 'cookie_name=value',
    outputVariable: 'page',
  });

  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&markdown=true&html=false&screenshot=false&timeout=300&warmStart=true&blockResources=false&saveResult=true&tokenCap=20&maxAge=86400000&cookies=cookie_name%3Dvalue',
  );
});

test('sends every option in the documented order', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(textResponse('# Example', 'text/markdown'));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    browserRendering: 'false',
    timeout: '45',
    warmStart: 'true',
    blockResources: 'true',
    waitForSelector: 'main',
    geoCode: 'ID',
    maxAge: '0',
    maxRetries: '2',
    tokenCap: '5',
    outputVariable: 'page',
  });

  const sent = new URL(fetchMock.mock.calls[0][0]);
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['markdown', 'true'],
    ['html', 'false'],
    ['screenshot', 'false'],
    // waitForSelector forces browser rendering even when false is selected
    ['browserRendering', 'true'],
    ['timeout', '45'],
    ['warmStart', 'true'],
    ['blockResources', 'true'],
    ['waitForSelector', 'main'],
    ['geoCode', 'id'],
    ['saveResult', 'true'],
    ['tokenCap', '5'],
    ['maxAge', '0'],
    ['maxRetries', '2'],
  ]);
});

test('rejects invalid inputs before calling the API', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const run = (inputs: Record<string, unknown>) =>
    runConnector(handler, {
      url: 'https://example.com',
      outputVariable: 'page',
      ...inputs,
    });

  await expect(run({ url: '' })).rejects.toThrow('url');
  await expect(run({ timeout: '12.5' })).rejects.toThrow('timeout');
  await expect(run({ geoCode: '1a' })).rejects.toThrow('geoCode');
  await expect(run({ browserRendering: 'maybe' })).rejects.toThrow(
    'browserRendering must be true or false',
  );
  expect(fetchMock).not.toHaveBeenCalled();
});

test('reports an invalid API key', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        textResponse('{"message":"Unauthorized"}', 'application/json', 401),
      ),
  );

  const { handler } = await import('./handler.ts');
  await expect(
    runConnector(handler, { url: 'https://example.com', outputVariable: 'p' }),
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
    outputVariable: 'page',
  }).catch((err: Error) => err);

  await vi.advanceTimersByTimeAsync(329_999);
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(((await result) as Error).message).toBe(
    'MrScraper did not respond within 330 seconds.',
  );
});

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

test('sends the documented request and saves the HTML text', async () => {
  const html = '<html><body>Example page content...</body></html>';
  const fetchMock = vi
    .fn()
    .mockResolvedValue(textResponse(html, 'text/html; charset=utf-8'));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    url: 'https://example.com',
    outputVariable: 'page',
  });

  expect(ctx.outputs['page']).toBe(html);

  const [requestUrl, init] = fetchMock.mock.calls[0];
  const sent = new URL(requestUrl);
  expect(sent.origin + sent.pathname).toBe('https://api.mrscraper.com/');
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['html', 'true'],
    ['markdown', 'false'],
    ['timeout', '300'],
    ['warmStart', 'false'],
    ['blockResources', 'false'],
    ['saveResult', 'true'],
    ['maxAge', '0'],
    ['screenshot', 'false'],
  ]);
  // The API key is sent in headers, never in the URL
  expect(requestUrl).not.toContain('test-api-key');
  expect(init.method).toBe('GET');
  expect(init.headers['x-api-token']).toBe('test-api-key');
  expect(init.headers.Authorization).toBe('Bearer test-api-key');
  expect(init.body).toBeUndefined();
});

test('matches the standard example request', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(textResponse('<html></html>', 'text/html'));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    browserRendering: 'true',
    warmStart: 'true',
    waitForSelector: 'body',
    timeout: '120',
    tokenCap: '20',
    cookies: 'cookie_name=value',
    outputVariable: 'page',
  });

  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&html=true&markdown=false&browserRendering=true&timeout=120&warmStart=true&blockResources=false&waitForSelector=body&saveResult=true&tokenCap=20&maxAge=0&screenshot=false&cookies=cookie_name%3Dvalue',
  );
});

test('sends every option and saves the JSON screenshot response', async () => {
  const body = { html: '<html>...</html>', screenshot: 'BASE64_IMAGE_DATA' };
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      textResponse(JSON.stringify(body), 'application/json; charset=utf-8'),
    );
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    url: 'https://example.com',
    browserRendering: 'false',
    timeout: '60',
    warmStart: 'true',
    blockResources: 'true',
    geoCode: 'GB',
    maxAge: '86400000',
    maxRetries: '0',
    screenshot: 'true',
    outputVariable: 'page',
  });

  expect(ctx.outputs['page']).toEqual(body);
  const sent = new URL(fetchMock.mock.calls[0][0]);
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['html', 'true'],
    ['markdown', 'false'],
    // A screenshot forces browser rendering
    ['browserRendering', 'true'],
    ['timeout', '60'],
    ['warmStart', 'true'],
    ['blockResources', 'true'],
    ['geoCode', 'gb'],
    ['saveResult', 'true'],
    ['maxAge', '86400000'],
    ['maxRetries', '0'],
    ['screenshot', 'true'],
  ]);
});

test('waitForSelector forces browser rendering even when false is selected', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(textResponse('<html></html>', 'text/html'));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    browserRendering: 'false',
    waitForSelector: '  .content  ',
    outputVariable: 'page',
  });

  const sent = new URL(fetchMock.mock.calls[0][0]);
  expect(sent.searchParams.get('browserRendering')).toBe('true');
  expect(sent.searchParams.get('waitForSelector')).toBe('.content');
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

  await expect(run({ url: 'example.com' })).rejects.toThrow(
    'url must be an absolute HTTP or HTTPS URL',
  );
  await expect(run({ url: 'ftp://example.com' })).rejects.toThrow('url');
  await expect(run({ timeout: '0' })).rejects.toThrow(
    'timeout must be an integer from 1 to 330',
  );
  await expect(run({ timeout: '331' })).rejects.toThrow('timeout');
  await expect(run({ waitForSelector: 'a'.repeat(501) })).rejects.toThrow(
    'waitForSelector must be at most 500 characters',
  );
  await expect(run({ geoCode: 'usa' })).rejects.toThrow('geoCode');
  await expect(run({ tokenCap: '0' })).rejects.toThrow('tokenCap');
  await expect(run({ maxAge: '604800001' })).rejects.toThrow('maxAge');
  await expect(run({ maxRetries: '-1' })).rejects.toThrow('maxRetries');
  await expect(run({ screenshot: 'yes' })).rejects.toThrow('screenshot');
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

test('redacts the API key and cookies from API errors', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        textResponse(
          'Bad request: test-api-key session=secret%3Dvalue',
          'text/plain',
          400,
        ),
      ),
  );

  const { handler } = await import('./handler.ts');
  const error = await runConnector(handler, {
    url: 'https://example.com',
    cookies: 'secret=value',
    outputVariable: 'page',
  }).catch((err: Error) => err);

  expect((error as Error).message).toContain('HTTP 400');
  expect((error as Error).message).not.toContain('test-api-key');
  expect((error as Error).message).not.toContain('secret%3Dvalue');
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
    timeout: '120',
    outputVariable: 'page',
  }).catch((err: Error) => err);

  await vi.advanceTimersByTimeAsync(149_999);
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(((await result) as Error).message).toBe(
    'MrScraper did not respond within 150 seconds.',
  );
});

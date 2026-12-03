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

const extraction = {
  success: true,
  data: [{ title: 'Example item', price: '10.00' }],
  thread_id: 'THREAD_ID',
  token_usage: 1,
  html: '<html>...</html>',
  markdown: '',
  screenshot: '',
  status: 'Results ready',
  error: '',
  runtime: 1.23,
  cookies: [],
};

test('sends the documented request with the default prompt', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(extraction));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    url: 'https://example.com',
    outputVariable: 'result',
  });

  expect(ctx.outputs['result']).toEqual(extraction);

  const [requestUrl, init] = fetchMock.mock.calls[0];
  const sent = new URL(requestUrl);
  expect(sent.origin + sent.pathname).toBe('https://api.mrscraper.com/');
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['prompt', 'Extract all data as complete as possible.'],
    ['agent', 'general'],
    ['html', 'true'],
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
  expect(init.body).toBeUndefined();
  expect(init.headers['x-api-token']).toBe('test-api-key');
  expect(init.headers.Authorization).toBe('Bearer test-api-key');
});

test('matches the standard example request', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(extraction));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    prompt:
      'Extract the first 2 items with title and price. Json Schema: {"type":"array","items":{"type":"object","properties":{"title":{"type":"string"},"price":{"type":"string"}},"required":["title","price"]}}',
    browserRendering: 'true',
    tokenCap: '20',
    outputVariable: 'result',
  });

  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&prompt=Extract+the+first+2+items+with+title+and+price.+Json+Schema%3A+%7B%22type%22%3A%22array%22%2C%22items%22%3A%7B%22type%22%3A%22object%22%2C%22properties%22%3A%7B%22title%22%3A%7B%22type%22%3A%22string%22%7D%2C%22price%22%3A%7B%22type%22%3A%22string%22%7D%7D%2C%22required%22%3A%5B%22title%22%2C%22price%22%5D%7D%7D&agent=general&html=true&browserRendering=true&timeout=300&warmStart=false&blockResources=false&saveResult=true&tokenCap=20&maxAge=0&screenshot=false',
  );
});

test('sends every option in the documented order', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(extraction));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    url: 'https://example.com',
    prompt: 'List the product titles',
    html: 'false',
    browserRendering: 'false',
    timeout: '90',
    warmStart: 'true',
    blockResources: 'true',
    waitForSelector: '.products',
    geoCode: 'DE',
    maxAge: '3600000',
    maxRetries: '4',
    screenshot: 'true',
    tokenCap: '30',
    outputVariable: 'result',
  });

  const sent = new URL(fetchMock.mock.calls[0][0]);
  expect([...sent.searchParams]).toEqual([
    ['url', 'https://example.com'],
    ['prompt', 'List the product titles'],
    ['agent', 'general'],
    ['html', 'false'],
    // waitForSelector forces browser rendering even when false is selected
    ['browserRendering', 'true'],
    ['timeout', '90'],
    ['warmStart', 'true'],
    ['blockResources', 'true'],
    ['waitForSelector', '.products'],
    ['geoCode', 'de'],
    ['saveResult', 'true'],
    ['tokenCap', '30'],
    ['maxAge', '3600000'],
    ['maxRetries', '4'],
    ['screenshot', 'true'],
  ]);
});

test('switches to POST when the GET URL is longer than 8,000 characters', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(extraction));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const longPrompt = `Return these fields: ${'title, '.repeat(1200)}price`;
  await runConnector(handler, {
    url: 'https://example.com',
    prompt: longPrompt,
    outputVariable: 'result',
  });

  const [requestUrl, init] = fetchMock.mock.calls[0];
  expect(init.method).toBe('POST');
  expect(init.headers['Content-Type']).toBe('application/json');
  expect(JSON.parse(init.body)).toEqual({
    url: 'https://example.com',
    prompt: longPrompt,
    agent: 'general',
  });
  // The other fields stay in the query string, in order
  expect([...new URL(requestUrl).searchParams]).toEqual([
    ['html', 'true'],
    ['timeout', '300'],
    ['warmStart', 'false'],
    ['blockResources', 'false'],
    ['saveResult', 'true'],
    ['maxAge', '0'],
    ['screenshot', 'false'],
  ]);
});

test('keeps GET at exactly 8,000 characters', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(extraction));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  // Pad the prompt so that the encoded GET URL is exactly 8,000 characters
  const base =
    'https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&prompt=&agent=general&html=true&timeout=300&warmStart=false&blockResources=false&saveResult=true&maxAge=0&screenshot=false';
  const prompt = 'a'.repeat(8000 - base.length);
  await runConnector(handler, {
    url: 'https://example.com',
    prompt,
    outputVariable: 'result',
  });

  expect(fetchMock.mock.calls[0][0]).toHaveLength(8000);
  expect(fetchMock.mock.calls[0][1].method).toBe('GET');
});

test('rejects invalid inputs before calling the API', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const run = (inputs: Record<string, unknown>) =>
    runConnector(handler, {
      url: 'https://example.com',
      outputVariable: 'result',
      ...inputs,
    });

  await expect(run({ url: 'mailto:user@example.com' })).rejects.toThrow('url');
  await expect(run({ html: 'sometimes' })).rejects.toThrow('html');
  await expect(run({ tokenCap: '1.5' })).rejects.toThrow('tokenCap');
  await expect(run({ timeout: '400' })).rejects.toThrow('timeout');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('reports API errors without the API key', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'Unauthorized' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ message: 'Rejected test-api-key' }, 422),
      ),
  );

  const { handler } = await import('./handler.ts');
  const run = () =>
    runConnector(handler, {
      url: 'https://example.com',
      outputVariable: 'result',
    });
  await expect(run()).rejects.toThrow('Unauthorized or invalid token');
  const error = await run().catch((err: Error) => err);
  expect((error as Error).message).toContain('HTTP 422');
  expect((error as Error).message).not.toContain('test-api-key');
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
    timeout: '1',
    outputVariable: 'result',
  }).catch((err: Error) => err);

  await vi.advanceTimersByTimeAsync(30_999);
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(((await result) as Error).message).toBe(
    'MrScraper did not respond within 31 seconds.',
  );
});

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

const results = {
  success: true,
  message: 'Example response',
  data: [
    {
      rank: 1,
      title: 'Example result',
      url: 'https://example.com',
      description: 'Example result description.',
      source: 'example.com',
    },
  ],
  tokenUsage: 1,
};

test('sends the documented request and saves the results', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(results));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const ctx = await runConnector(handler, {
    query: '  web scraping  ',
    outputVariable: 'results',
  });

  expect(ctx.outputs['results']).toEqual(results);

  const [requestUrl, init] = fetchMock.mock.calls[0];
  const sent = new URL(requestUrl);
  expect(sent.origin + sent.pathname).toBe('https://api.mrscraper.com/');
  // The query is trimmed, country is omitted, numResults defaults to 10
  expect([...sent.searchParams]).toEqual([
    ['action', 'websearch'],
    ['query', 'web scraping'],
    ['numResults', '10'],
  ]);
  expect(requestUrl).not.toContain('test-api-key');
  expect(init.method).toBe('GET');
  expect(init.headers['x-api-token']).toBe('test-api-key');
  expect(init.headers.Authorization).toBe('Bearer test-api-key');
});

test('matches the standard example request', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(results));
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  await runConnector(handler, {
    query: 'site:example.com documentation',
    country: 'ID',
    numResults: '20',
    outputVariable: 'results',
  });

  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://api.mrscraper.com/?action=websearch&query=site%3Aexample.com+documentation&country=id&numResults=20',
  );
});

test('rejects invalid inputs before calling the API', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  const { handler } = await import('./handler.ts');
  const run = (inputs: Record<string, unknown>) =>
    runConnector(handler, {
      query: 'web scraping',
      outputVariable: 'results',
      ...inputs,
    });

  await expect(run({ query: '   ' })).rejects.toThrow(
    'query must be 1 to 1000 characters',
  );
  await expect(run({ query: 'q'.repeat(1001) })).rejects.toThrow('query');
  await expect(run({ country: 'usa' })).rejects.toThrow('country');
  await expect(run({ numResults: '9' })).rejects.toThrow(
    'numResults must be an integer from 10 to 100',
  );
  await expect(run({ numResults: '101' })).rejects.toThrow('numResults');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('reports API errors without the API key', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'Unauthorized' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ message: 'Too many requests for test-api-key' }, 429),
      ),
  );

  const { handler } = await import('./handler.ts');
  const run = () =>
    runConnector(handler, { query: 'web scraping', outputVariable: 'r' });
  await expect(run()).rejects.toThrow('Unauthorized or invalid token');
  const error = await run().catch((err: Error) => err);
  expect((error as Error).message).toContain('HTTP 429');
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
    query: 'web scraping',
    outputVariable: 'results',
  }).catch((err: Error) => err);

  await vi.advanceTimersByTimeAsync(119_999);
  expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(((await result) as Error).message).toBe(
    'MrScraper did not respond within 120 seconds.',
  );
});

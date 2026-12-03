export const handler = async ({
  inputs,
  setOutput,
  log,
}: {
  inputs: Record<string, any>;
  setOutput: (variable: string, value: any) => void;
  log: (message: string) => void;
  uploadFile: (data: Buffer, mimeType: string) => Promise<string>;
}) => {
  const { apiKey } = process.env;
  if (!apiKey) {
    throw new Error(
      'Missing MrScraper API Key. Please add your API key in the service configuration.',
    );
  }

  const { outputVariable } = inputs;

  // Blank fields count as omitted
  const text = (value: unknown): string | undefined => {
    if (value === undefined || value === null) {
      return undefined;
    }
    const trimmed = String(value).trim();
    return trimmed ? trimmed : undefined;
  };
  const integer = (
    name: string,
    value: unknown,
    min: number,
    max?: number,
  ): number | undefined => {
    const raw = text(value);
    if (raw === undefined) {
      return undefined;
    }
    const parsed = Number(raw);
    if (
      !Number.isSafeInteger(parsed) ||
      parsed < min ||
      (max !== undefined && parsed > max)
    ) {
      throw new Error(
        max === undefined
          ? `${name} must be an integer of ${min} or more.`
          : `${name} must be an integer from ${min} to ${max}.`,
      );
    }
    return parsed;
  };
  const boolean = (name: string, value: unknown): boolean | undefined => {
    if (typeof value === 'boolean') {
      return value;
    }
    const raw = text(value)?.toLowerCase();
    if (raw === undefined || raw === 'omit') {
      return undefined;
    }
    if (raw === 'true' || raw === 'false') {
      return raw === 'true';
    }
    throw new Error(`${name} must be true or false.`);
  };

  // Validate inputs the way the MrScraper SDKs do
  const url = text(inputs.url) ?? '';
  let protocol = '';
  try {
    protocol = new URL(url).protocol;
  } catch {
    protocol = '';
  }
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error('url must be an absolute HTTP or HTTPS URL.');
  }
  const timeout = integer('timeout', inputs.timeout, 1, 330) ?? 300;
  const waitForSelector = text(inputs.waitForSelector);
  if (waitForSelector !== undefined && [...waitForSelector].length > 500) {
    throw new Error('waitForSelector must be at most 500 characters.');
  }
  const geoCode = text(inputs.geoCode);
  if (geoCode !== undefined && !/^[a-z]{2}$/i.test(geoCode)) {
    throw new Error('geoCode must be a two-letter country code.');
  }
  // The scraper gateway ignores a cap of 0 or less, so the minimum is 1
  const tokenCap = integer('tokenCap', inputs.tokenCap, 1);
  // Seven days in milliseconds, the oldest cached result the API serves
  const maxAge = integer('maxAge', inputs.maxAge, 0, 604800000) ?? 0;
  const maxRetries = integer('maxRetries', inputs.maxRetries, 0);
  const cookies = text(inputs.cookies);
  const screenshot = boolean('screenshot', inputs.screenshot) ?? false;
  const warmStart = boolean('warmStart', inputs.warmStart) ?? false;
  const blockResources =
    boolean('blockResources', inputs.blockResources) ?? false;
  let browserRendering = boolean('browserRendering', inputs.browserRendering);
  // waitForSelector and a screenshot need a rendered page
  if (waitForSelector !== undefined || screenshot) {
    browserRendering = true;
  }

  // Query fields in the documented order; omitted fields are not sent
  const fields: Array<[string, string | number | boolean | undefined]> = [
    ['url', url],
    ['html', true],
    ['markdown', false],
    ['browserRendering', browserRendering],
    ['timeout', timeout],
    ['warmStart', warmStart],
    ['blockResources', blockResources],
    ['waitForSelector', waitForSelector],
    ['geoCode', geoCode?.toLowerCase()],
    ['saveResult', true],
    ['tokenCap', tokenCap],
    ['maxAge', maxAge],
    ['maxRetries', maxRetries],
    ['screenshot', screenshot],
    ['cookies', cookies],
  ];
  const params = new URLSearchParams();
  for (const [key, value] of fields) {
    if (value !== undefined) {
      params.append(key, String(value));
    }
  }
  const requestUrl = `https://api.mrscraper.com/?${params.toString()}`;
  const deadlineSeconds = timeout + 30;

  // Never echo the API key or cookies back in error messages or logs
  const secrets = [apiKey, cookies ?? '']
    .filter(Boolean)
    .flatMap((value) => {
      const encoded = new URLSearchParams({ value })
        .toString()
        .slice('value='.length);
      return [value, encoded, encoded.split('+').join('%20')];
    })
    .sort((a, b) => b.length - a.length);
  const redact = (message: string) =>
    secrets.reduce(
      (result, value) => result.split(value).join('[REDACTED]'),
      message,
    );

  log(`Scraping HTML from ${url} with MrScraper...`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineSeconds * 1000);
  try {
    // The API key goes in headers only, never in the URL
    const response = await fetch(requestUrl, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'x-api-token': apiKey,
      },
      signal: controller.signal,
    });

    const body = await response.text();
    if (response.status === 401) {
      throw new Error(
        'Unauthorized or invalid token. Please check your MrScraper API key in the service configuration.',
      );
    }
    if (!response.ok) {
      throw new Error(
        `MrScraper API error (HTTP ${response.status}): ${body.slice(0, 500)}`,
      );
    }

    // HTML text by default; JSON with html and screenshot when screenshot=true
    const contentType = (response.headers.get('content-type') ?? '')
      .split(';', 1)[0]
      .trim()
      .toLowerCase();
    let data: unknown = body;
    if (contentType === 'application/json' || contentType.endsWith('+json')) {
      try {
        data = JSON.parse(body);
      } catch {
        throw new Error(
          'MrScraper returned a response that is not valid JSON.',
        );
      }
    }

    setOutput(outputVariable, data);
    log(
      typeof data === 'string'
        ? `Saved ${data.length} characters of HTML.`
        : 'Saved the HTML and screenshot response.',
    );
  } catch (error) {
    const message = controller.signal.aborted
      ? `MrScraper did not respond within ${deadlineSeconds} seconds.`
      : redact(error instanceof Error ? error.message : String(error));
    log(`Error scraping HTML: ${message}`);
    throw new Error(message);
  } finally {
    clearTimeout(timer);
  }
};

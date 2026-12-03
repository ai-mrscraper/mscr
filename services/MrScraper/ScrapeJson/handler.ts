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
  // A blank prompt uses the standard default
  const prompt =
    text(inputs.prompt) === undefined
      ? 'Extract all data as complete as possible.'
      : String(inputs.prompt);
  const html = boolean('html', inputs.html) ?? true;
  const screenshot = boolean('screenshot', inputs.screenshot) ?? false;
  const warmStart = boolean('warmStart', inputs.warmStart) ?? false;
  const blockResources =
    boolean('blockResources', inputs.blockResources) ?? false;
  let browserRendering = boolean('browserRendering', inputs.browserRendering);
  // waitForSelector needs a rendered page
  if (waitForSelector !== undefined) {
    browserRendering = true;
  }

  // Query fields in the documented order; omitted fields are not sent
  const fields: Array<[string, string | number | boolean | undefined]> = [
    ['url', url],
    ['prompt', prompt],
    ['agent', 'general'],
    ['html', html],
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
  ];
  const toQuery = (entries: typeof fields) => {
    const params = new URLSearchParams();
    for (const [key, value] of entries) {
      if (value !== undefined) {
        params.append(key, String(value));
      }
    }
    return `https://api.mrscraper.com/?${params.toString()}`;
  };
  // Long prompts exceed the GET URL limit. Above 8,000 characters, url,
  // prompt and agent move to a JSON body and the other fields stay in the query.
  const getUrl = toQuery(fields);
  const usePost = getUrl.length > 8000;
  const bodyFields = ['url', 'prompt', 'agent'];
  const requestUrl = usePost
    ? toQuery(fields.filter(([key]) => !bodyFields.includes(key)))
    : getUrl;
  const requestBody = usePost
    ? JSON.stringify({ url, prompt, agent: 'general' })
    : undefined;
  const deadlineSeconds = timeout + 30;

  // Never echo the API key back in error messages or logs
  const redact = (message: string) => message.split(apiKey).join('[REDACTED]');

  log(`Extracting JSON from ${url} with MrScraper...`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineSeconds * 1000);
  try {
    // The API key goes in headers only, never in the URL
    const response = await fetch(requestUrl, {
      method: usePost ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'x-api-token': apiKey,
      },
      body: requestBody,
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

    // Extraction results are in data and follow the requested shape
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
    log('Saved the extracted JSON.');
  } catch (error) {
    const message = controller.signal.aborted
      ? `MrScraper did not respond within ${deadlineSeconds} seconds.`
      : redact(error instanceof Error ? error.message : String(error));
    log(`Error extracting JSON: ${message}`);
    throw new Error(message);
  } finally {
    clearTimeout(timer);
  }
};

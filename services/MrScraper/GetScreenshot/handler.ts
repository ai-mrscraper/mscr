export const handler = async ({
  inputs,
  setOutput,
  log,
  uploadFile,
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

  const { outputVariable, screenshotFileVariable } = inputs;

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

  // full, top, or WIDTHxHEIGHT with an optional -ZOOM
  const screenshot = text(inputs.screenshot) ?? 'full';
  const viewport = /^(\d{3,4})x(\d{3,4})(?:-(\d{2,3}))?$/.exec(screenshot);
  const inRange = (value: number, min: number, max: number) =>
    value >= min && value <= max;
  const validArea =
    screenshot === 'full' ||
    screenshot === 'top' ||
    (viewport !== null &&
      inRange(Number(viewport[1]), 100, 3840) &&
      inRange(Number(viewport[2]), 100, 3840) &&
      inRange(viewport[3] === undefined ? 100 : Number(viewport[3]), 25, 300));
  if (!validArea) {
    throw new Error(
      'screenshot must be full, top, or WIDTHxHEIGHT from 100 to 3840 pixels with an optional -ZOOM from 25 to 300, such as 1280x800 or 1920x1080-75.',
    );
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

  // Query fields in the documented order; browser rendering is always on
  const fields: Array<[string, string | number | boolean | undefined]> = [
    ['url', url],
    ['screenshot', screenshot],
    ['html', false],
    ['markdown', false],
    ['browserRendering', true],
    ['timeout', timeout],
    ['waitForSelector', waitForSelector],
    ['geoCode', geoCode?.toLowerCase()],
    ['saveResult', true],
    ['tokenCap', tokenCap],
    ['maxAge', maxAge],
    ['maxRetries', maxRetries],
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

  log(`Capturing a ${screenshot} screenshot of ${url} with MrScraper...`);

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
    // The deadline covers the API call, not the file upload below
    clearTimeout(timer);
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

    // JSON with a base64 PNG screenshot and the page HTML
    const contentType = (response.headers.get('content-type') ?? '')
      .split(';', 1)[0]
      .trim()
      .toLowerCase();
    let data: any = body;
    if (contentType === 'application/json' || contentType.endsWith('+json')) {
      try {
        data = JSON.parse(body);
      } catch {
        throw new Error(
          'MrScraper returned a response that is not valid JSON.',
        );
      }
    }

    if (screenshotFileVariable) {
      const base64 =
        data && typeof data === 'object' && typeof data.screenshot === 'string'
          ? data.screenshot.replace(/^data:image\/[a-z+.-]+;base64,/i, '')
          : '';
      if (base64) {
        const fileUrl = await uploadFile(
          Buffer.from(base64, 'base64'),
          'image/png',
        );
        setOutput(screenshotFileVariable, fileUrl);
        log('Saved the screenshot as a PNG file.');
      } else {
        log('Warning: MrScraper did not return a screenshot for this page.');
      }
    }

    setOutput(outputVariable, data);
    log('Saved the screenshot response.');
  } catch (error) {
    const message = controller.signal.aborted
      ? `MrScraper did not respond within ${deadlineSeconds} seconds.`
      : redact(error instanceof Error ? error.message : String(error));
    log(`Error capturing the screenshot: ${message}`);
    throw new Error(message);
  } finally {
    clearTimeout(timer);
  }
};

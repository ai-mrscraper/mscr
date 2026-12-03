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

  // Validate the URL the way the MrScraper SDKs do
  const url = String(inputs.url ?? '').trim();
  let protocol = '';
  try {
    protocol = new URL(url).protocol;
  } catch {
    protocol = '';
  }
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error('url must be an absolute HTTP or HTTPS URL.');
  }

  // Query fields in the documented order. Page controls are not accepted,
  // and the HTTP deadline is fixed.
  const params = new URLSearchParams();
  params.append('action', 'brand-scraping');
  params.append('url', url);
  params.append('bundle', 'none');
  const requestUrl = `https://api.mrscraper.com/?${params.toString()}`;
  const deadlineSeconds = 120;

  // Never echo the API key back in error messages or logs
  const redact = (message: string) => message.split(apiKey).join('[REDACTED]');

  log(`Scraping brand details from ${url} with MrScraper...`);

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

    // JSON with message and a data object that holds the brand details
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
    log('Saved the brand details.');
  } catch (error) {
    const message = controller.signal.aborted
      ? `MrScraper did not respond within ${deadlineSeconds} seconds.`
      : redact(error instanceof Error ? error.message : String(error));
    log(`Error scraping brand details: ${message}`);
    throw new Error(message);
  } finally {
    clearTimeout(timer);
  }
};

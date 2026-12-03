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

  // Validate inputs the way the MrScraper SDKs do
  const query = String(inputs.query ?? '').trim();
  if (!query || [...query].length > 1000) {
    throw new Error('query must be 1 to 1000 characters.');
  }
  const country = String(inputs.country ?? '').trim();
  if (country && !/^[a-z]{2}$/i.test(country)) {
    throw new Error('country must be a two-letter country code.');
  }
  const numResultsText = String(inputs.numResults ?? '').trim();
  const numResults = numResultsText ? Number(numResultsText) : 10;
  if (
    !Number.isSafeInteger(numResults) ||
    numResults < 10 ||
    numResults > 100
  ) {
    throw new Error('numResults must be an integer from 10 to 100.');
  }

  // Query fields in the documented order; country is omitted unless set.
  // The HTTP deadline is fixed.
  const params = new URLSearchParams();
  params.append('action', 'websearch');
  params.append('query', query);
  if (country) {
    params.append('country', country.toLowerCase());
  }
  params.append('numResults', String(numResults));
  const requestUrl = `https://api.mrscraper.com/?${params.toString()}`;
  const deadlineSeconds = 120;

  // Never echo the API key back in error messages or logs
  const redact = (message: string) => message.split(apiKey).join('[REDACTED]');

  log(`Searching the web for "${query}" with MrScraper...`);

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

    // JSON with success, message, a data array of results, and tokenUsage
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

    setOutput(outputVariable, data);
    log(
      Array.isArray(data?.data)
        ? `Saved ${data.data.length} search results.`
        : 'Saved the search response.',
    );
  } catch (error) {
    const message = controller.signal.aborted
      ? `MrScraper did not respond within ${deadlineSeconds} seconds.`
      : redact(error instanceof Error ? error.message : String(error));
    log(`Error searching the web: ${message}`);
    throw new Error(message);
  } finally {
    clearTimeout(timer);
  }
};

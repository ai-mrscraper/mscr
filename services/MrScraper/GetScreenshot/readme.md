# Get Screenshot - MrScraper

Capture a base64 PNG screenshot of the full page, the first viewport, or a custom viewport. Browser rendering is always enabled.

## What You'll Need

- A MrScraper API key, configured in the MrScraper service settings. You can create one at [app.mrscraper.com/api-tokens](https://app.mrscraper.com/api-tokens). The key is sent in the `x-api-token` header, never in the URL.

## Configuration

### Page

- **URL** (`url`, required): Absolute HTTP or HTTPS URL of the page to process.
- **Screenshot** (`screenshot`, default: full): full (default) captures the entire scroll height, top captures the first viewport, or a custom size WIDTHxHEIGHT with optional -ZOOM, e.g. 1280x800 or 1920x1080-75. Width/height 100 to 3840, zoom 25 to 300.

### Options

- **Timeout (Seconds)** (`timeout`, default: 300): Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.
- **Wait For Selector** (`waitForSelector`, default: omitted): Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.
- **Geo Code** (`geoCode`, default: omitted): Two-letter country code to load the page from, sent in lowercase.
- **Max Age (Milliseconds)** (`maxAge`, default: 0): Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.
- **Max Retries** (`maxRetries`, default: omitted): Maximum number of retries, as a nonnegative integer. Omit this parameter for no limit.
- **Token Cap** (`tokenCap`, default: omitted): Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.
- **Cookies** (`cookies`, default: omitted): Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache.

Leave a field blank to omit it. Limits: `timeout` 1 to 330; `waitForSelector` up to 500 characters; `maxAge` 0 to 604800000 (7 days); `tokenCap` 1 or more.

### Output

- **Output Variable**: The response body is JSON containing a base64 PNG screenshot and the page HTML, which the API includes even though html=false is sent:

```json
{
  "html": "<html>...</html>",
  "screenshot": "BASE64_PNG_DATA"
}
```

- **Screenshot File Variable** (optional): When set, the screenshot is also saved as a PNG file and its URL is stored here, so it can be shown or passed to other blocks.

## Request

`GET https://api.mrscraper.com/` with these query fields, in order: `url`, `screenshot`, `html=false`, `markdown=false`, `browserRendering=true`, `timeout`, [`waitForSelector`], [`geoCode`], `saveResult=true`, [`tokenCap`], `maxAge`, [`maxRetries`], [`cookies`]. Fields in brackets are sent only when set. The step waits up to `timeout` + 30 seconds for a response.

Example for `https://example.com` with Screenshot `top`, Timeout 120, Token Cap 20 and Cookies `cookie_name=value`:

```
GET https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&screenshot=top&html=false&markdown=false&browserRendering=true&timeout=120&saveResult=true&tokenCap=20&maxAge=0&cookies=cookie_name%3Dvalue
x-api-token: <API key>
```

This action follows the MrScraper Standard Service Reference v1.3 (Get screenshot).

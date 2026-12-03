# Scrape HTML - MrScraper

Retrieve the raw HTML of a page. Browser rendering is optional.

## What You'll Need

- A MrScraper API key, configured in the MrScraper service settings. You can create one at [app.mrscraper.com/api-tokens](https://app.mrscraper.com/api-tokens). The key is sent in the `x-api-token` header, never in the URL.

## Configuration

### Page

- **URL** (`url`, required): Absolute HTTP or HTTPS URL of the page to process.

### Options

- **Browser Rendering** (`browserRendering`, default: Omit): Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true.
- **Timeout (Seconds)** (`timeout`, default: 300): Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.
- **Warm Start** (`warmStart`, default: false): Warm up session before going directly to the target URL.
- **Block Resources** (`blockResources`, default: false): Block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.
- **Wait For Selector** (`waitForSelector`, default: omitted): Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.
- **Geo Code** (`geoCode`, default: omitted): Two-letter country code to load the page from, sent in lowercase.
- **Max Age (Milliseconds)** (`maxAge`, default: 0): Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.
- **Max Retries** (`maxRetries`, default: omitted): Maximum number of retries, as a nonnegative integer. Omit this parameter for no limit.
- **Screenshot** (`screenshot`, default: false): Capture a screenshot too (forces browser rendering). Set to true to include a screenshot, or false (default) for none.
- **Token Cap** (`tokenCap`, default: omitted): Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.
- **Cookies** (`cookies`, default: omitted): Cookies to send to the target site, as name=value pairs separated by semicolons (URL-encoded), for pages behind a login session. The gateway sends them as the Cookie header and never forwards the parameter itself. A standard Cookie request header works too; this parameter wins when both are sent. Requests with cookies skip the result cache.

Leave a field blank to omit it. Limits: `timeout` 1 to 330; `waitForSelector` up to 500 characters; `maxAge` 0 to 604800000 (7 days); `tokenCap` 1 or more.

### Output

- **Output Variable**: The response body is HTML text. With a screenshot, the API returns JSON containing html and a base64 screenshot:

```json
{
  "html": "<html>...</html>",
  "screenshot": "BASE64_IMAGE_DATA"
}
```

## Request

`GET https://api.mrscraper.com/` with these query fields, in order: `url`, `html=true`, `markdown=false`, [`browserRendering`], `timeout`, `warmStart`, `blockResources`, [`waitForSelector`], [`geoCode`], `saveResult=true`, [`tokenCap`], `maxAge`, [`maxRetries`], `screenshot`, [`cookies`]. Fields in brackets are sent only when set. When `screenshot` is true, `browserRendering=true` is also sent. The step waits up to `timeout` + 30 seconds for a response.

Example for `https://example.com` with Browser Rendering true, Warm Start true, Wait For Selector `body`, Timeout 120, Token Cap 20 and Cookies `cookie_name=value`:

```
GET https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&html=true&markdown=false&browserRendering=true&timeout=120&warmStart=true&blockResources=false&waitForSelector=body&saveResult=true&tokenCap=20&maxAge=0&screenshot=false&cookies=cookie_name%3Dvalue
x-api-token: <API key>
```

This action follows the MrScraper Standard Service Reference v1.3 (Scrape HTML).

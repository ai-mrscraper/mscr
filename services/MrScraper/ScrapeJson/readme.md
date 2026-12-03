# Scrape JSON - MrScraper

Extract structured JSON from a page using a natural-language prompt.

## What You'll Need

- A MrScraper API key, configured in the MrScraper service settings. You can create one at [app.mrscraper.com/api-tokens](https://app.mrscraper.com/api-tokens). The key is sent in the `x-api-token` header, never in the URL.

## Configuration

### Page

- **URL** (`url`, required): Absolute HTTP or HTTPS URL of the page to process.
- **Prompt** (`prompt`, default: "Extract all data as complete as possible."): Describe the data shape you want back (e.g. fields like title, price, rating). This prompt only parses the scraped content. It cannot instruct the scraper flow itself.

### Options

- **HTML** (`html`, default: true): Whether to include the page HTML in the response.
- **Browser Rendering** (`browserRendering`, default: Omit): Whether to load the page in a browser: true enables it, false disables it unless required. Omit to try without a browser first and switch automatically if blocked. waitForSelector forces true.
- **Timeout (Seconds)** (`timeout`, default: 300): Maximum seconds to wait for the page to fully load before the request times out. Increase for slow or complex pages.
- **Warm Start** (`warmStart`, default: false): Warm up session before going directly to the target URL.
- **Block Resources** (`blockResources`, default: false): Block images, fonts, and stylesheets from loading. Speeds up scraping and reduces bandwidth usage.
- **Wait For Selector** (`waitForSelector`, default: omitted): Pause until a specific CSS selector or text appears on the page. Useful for content that loads asynchronously after the initial page load. Requires a rendered page. Setting this parameter automatically forces browserRendering to true.
- **Geo Code** (`geoCode`, default: omitted): Two-letter country code to load the page from, sent in lowercase.
- **Max Age (Milliseconds)** (`maxAge`, default: 0): Return a cached result of the same request when it is newer than the selected age. Set to 0 to always fetch fresh results. A cached result costs the same tokens as the original scrape.
- **Max Retries** (`maxRetries`, default: omitted): Maximum number of retries, as a nonnegative integer. Omit this parameter for no limit.
- **Screenshot** (`screenshot`, default: false): Whether to include a base64 screenshot in the response.
- **Token Cap** (`tokenCap`, default: omitted): Maximum total tokens the scrape and its retries can use. Automatic retries are bounded by this cap, so the total tokens for a single run stay at or below the value you set. Omit for no limit.

Leave a field blank to omit it (a blank Prompt uses the default). Limits: `timeout` 1 to 330; `waitForSelector` up to 500 characters; `maxAge` 0 to 604800000 (7 days); `tokenCap` 1 or more.

### Output

- **Output Variable**: Extraction results are in the API body's data field and follow the requested schema. Response metadata includes thread_id, token_usage, status, error, runtime, and cookies. html contains the page HTML unless disabled; markdown and screenshot can be empty strings. Shortened example:

```json
{
  "success": true,
  "data": [
    {
      "title": "Example item",
      "price": "10.00"
    }
  ],
  "thread_id": "THREAD_ID",
  "token_usage": 1,
  "html": "<html>...</html>",
  "markdown": "",
  "screenshot": "",
  "status": "Results ready",
  "error": "",
  "runtime": 1.23,
  "cookies": []
}
```

## Request

`GET https://api.mrscraper.com/` with these query fields, in order: `url`, `prompt`, `agent=general`, `html`, [`browserRendering`], `timeout`, `warmStart`, `blockResources`, [`waitForSelector`], [`geoCode`], `saveResult=true`, [`tokenCap`], `maxAge`, [`maxRetries`], `screenshot`. Fields in brackets are sent only when set. The step waits up to `timeout` + 30 seconds for a response.

When the encoded GET URL is longer than 8,000 characters (usually a long prompt), the request is sent as `POST https://api.mrscraper.com/` instead: `url`, `prompt` and `agent` move to a JSON body (`Content-Type: application/json`), and the other fields stay in the query string.

Example for `https://example.com` with a JSON Schema prompt, Browser Rendering true and Token Cap 20:

```
GET https://api.mrscraper.com/?url=https%3A%2F%2Fexample.com&prompt=Extract+the+first+2+items+with+title+and+price.+Json+Schema%3A+%7B%22type%22%3A%22array%22%2C%22items%22%3A%7B%22type%22%3A%22object%22%2C%22properties%22%3A%7B%22title%22%3A%7B%22type%22%3A%22string%22%7D%2C%22price%22%3A%7B%22type%22%3A%22string%22%7D%7D%2C%22required%22%3A%5B%22title%22%2C%22price%22%5D%7D%7D&agent=general&html=true&browserRendering=true&timeout=300&warmStart=false&blockResources=false&saveResult=true&tokenCap=20&maxAge=0&screenshot=false
x-api-token: <API key>
```

This action follows the MrScraper Standard Service Reference v1.3 (Scrape JSON).

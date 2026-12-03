# Scrape Brand - MrScraper

Extract a website's colors, typography, logos, and social links as JSON.

## What You'll Need

- A MrScraper API key, configured in the MrScraper service settings. You can create one at [app.mrscraper.com/api-tokens](https://app.mrscraper.com/api-tokens). The key is sent in the `x-api-token` header, never in the URL.

## Configuration

### Page

- **URL** (`url`, required): Absolute HTTP or HTTPS URL of the page to process.

Page controls are not accepted.

### Output

- **Output Variable**: The API body contains message and a data object with job_id, status, url, final_url, brand, and error. The brand details are in `data.brand`. Shortened example:

```json
{
  "data": {
    "job_id": "JOB_ID",
    "status": "succeeded",
    "url": "https://example.com",
    "final_url": "https://example.com",
    "brand": {
      "name": "Example brand",
      "colors": {
        "background": "#ffffff",
        "text": "#222222"
      },
      "typography": {
        "body": {
          "font_family": "Example font"
        }
      }
    },
    "error": null,
    "bundle_url": null
  },
  "message": "Example response"
}
```

## Request

`GET https://api.mrscraper.com/` with these query fields, in order: `action=brand-scraping`, `url`, `bundle=none`. The step waits up to 120 seconds for a response.

```
GET https://api.mrscraper.com/?action=brand-scraping&url=https%3A%2F%2Fexample.com&bundle=none
x-api-token: <API key>
```

This action follows the MrScraper Standard Service Reference v1.3 (Scrape brand).

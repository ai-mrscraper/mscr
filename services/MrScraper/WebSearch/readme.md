# Web Search - MrScraper

Search the web and return ranked results with titles, URLs, descriptions, and sources.

## What You'll Need

- A MrScraper API key, configured in the MrScraper service settings. You can create one at [app.mrscraper.com/api-tokens](https://app.mrscraper.com/api-tokens). The key is sent in the `x-api-token` header, never in the URL.

## Configuration

### Search

- **Query** (`query`, required): Search query text, trimmed before sending, containing 1 to 1000 characters.
- **Country** (`country`, default: omitted): Two-letter country code to search from, sent in lowercase.
- **Number of Results** (`numResults`, default: 10): Number of search results to request, as an integer from 10 to 100. Fewer results may be returned.

### Output

- **Output Variable**: The API body contains success, message, a data array, and tokenUsage. Each result includes rank, title, url, description, and source. Shortened example:

```json
{
  "success": true,
  "message": "Example response",
  "data": [
    {
      "rank": 1,
      "title": "Example result",
      "url": "https://example.com",
      "description": "Example result description.",
      "source": "example.com"
    }
  ],
  "tokenUsage": 1
}
```

## Request

`GET https://api.mrscraper.com/` with these query fields, in order: `action=websearch`, `query`, [`country`], `numResults`. `country` is omitted unless set. The step waits up to 120 seconds for a response.

```
GET https://api.mrscraper.com/?action=websearch&query=site%3Aexample.com+documentation&country=id&numResults=20
x-api-token: <API key>
```

This action follows the MrScraper Standard Service Reference v1.3 (Web search).

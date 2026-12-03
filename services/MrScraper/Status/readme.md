# Status - MrScraper

Return the raw account status API response without summarizing, redacting body fields, or adding calculated fields.

## What You'll Need

- A MrScraper API key, configured in the MrScraper service settings. You can create one at [app.mrscraper.com/api-tokens](https://app.mrscraper.com/api-tokens). The key is sent in the `x-api-token` header, never in the URL.

## Configuration

No service parameters. Authentication is configured outside the service input.

### Output

- **Output Variable**: The API body contains message and data. Account details remain nested in data, including subscriptionItem and scraperAllowance. Shortened example:

```json
{
  "message": "Example response",
  "data": {
    "id": "ACCOUNT_ID",
    "tokenLimit": 100000,
    "tokenUsage": 2500,
    "stripeStatus": "active",
    "user": {
      "name": "Example user",
      "email": "user@example.com",
      "isVerified": true
    },
    "subscriptionItem": {
      "name": "Example plan",
      "tokenLimit": 100000
    },
    "scraperAllowance": {
      "remaining": 97500,
      "plans": [
        {
          "remaining": 97500
        }
      ]
    }
  }
}
```

The response is stored as returned, so it includes the account details the API sends (such as the account email). Use it to check the remaining tokens in `data.scraperAllowance.remaining`, or as a quick test that the API key works.

## Request

`GET https://api.app.mrscraper.com/api/v1/subscription-accounts` with no query fields. The step waits up to 600 seconds for a response.

```
GET https://api.app.mrscraper.com/api/v1/subscription-accounts
x-api-token: <API key>
```

This action follows the MrScraper Standard Service Reference v1.3 (Status).

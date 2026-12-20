# Next.js Explorer — Anonymous Feedback Worker

A zero-dependency Cloudflare Worker providing a 100% anonymous feedback counter endpoint for the Next.js Explorer browser extension.

## Privacy Guarantees

- **Strict schema:** accepts only `{ rating, version, browser }` (`<= 256` bytes, bounded semver `^\d{1,2}\.\d{1,2}\.\d{1,2}$`) and rejects any unknown keys.
- **Subrequest cap & rate-limiting:** `GET /stats` caps KV reads per invocation (`MAX_STATS_KV_KEYS = 45`) to stay within Cloudflare's subrequest budget. For production deployments, configure a Cloudflare WAF Rate Limiting rule on `POST /vote` (e.g., 10 requests / minute per IP).
- **No personal data:** never reads, logs, or stores IP addresses (`CF-Connecting-IP`), `User-Agent`, `Referer`, cookies, inspected URLs, user IDs, or per-vote timestamps.
- **Aggregate counters only (app-namespaced):** stores only integer totals in Cloudflare KV isolated under `APP_ID = "nextjs-explorer"`:
  - `v1:nextjs-explorer:<version>:<browser>:<rating>`
  - `v1:nextjs-explorer:month:<YYYY-MM>:<rating>` (UTC month only)

## API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/vote` | Records an anonymous vote (`rating`: `great \| good \| okay \| bad`, `version`: `X.Y.Z`, `browser`: `chrome \| firefox`). Returns `200 { "ok": true }`. |
| `OPTIONS` | `/vote` | CORS preflight (`204 No Content`). |
| `GET` | `/health` | Health check (`200 { "ok": true }`). |
| `GET` | `/stats` | Returns `{ app, totals, byVersion, byMonth }` for `nextjs-explorer` only (requires `Authorization: Bearer <ADMIN_TOKEN>`). |

## Local Testing

Requires Node.js 24+ (zero `npm install` needed):

```bash
cd packages/feedback-worker
npm test
```

## Deploy to Cloudflare Workers (Free Tier)

### 1. Authenticate Wrangler

```bash
cd packages/feedback-worker
npx wrangler login
```

### 2. Create the KV Namespace

```bash
npx wrangler kv namespace create FEEDBACK_KV
```

Optional preview namespace for local `wrangler dev`:

```bash
npx wrangler kv namespace create FEEDBACK_KV --preview
```

Uncomment the `[[kv_namespaces]]` section in `wrangler.toml` and paste the returned `id` (and optional `preview_id`):

```toml
[[kv_namespaces]]
binding = "FEEDBACK_KV"
id = "<your-kv-namespace-id>"
preview_id = "<your-preview-kv-namespace-id>"
```

### 3. Configure the Admin Token Secret

Generate a strong random token and store it as a Wrangler secret (used to authenticate `GET /stats`):

```bash
openssl rand -hex 32
npx wrangler secret put ADMIN_TOKEN
```

### 4. Deploy the Worker

```bash
npx wrangler deploy
```

Wrangler will output your deployed worker URL, e.g. `https://nextjs-explorer-feedback.<your-subdomain>.workers.dev`.

Verify the deployment:

```bash
curl https://nextjs-explorer-feedback.<your-subdomain>.workers.dev/health
# {"ok":true}
```

### 5. Configure `FEEDBACK_ENDPOINT` in the Extension

Set `FEEDBACK_ENDPOINT` in `src/helpers/constants.js` to your deployed `/vote` endpoint URL:

```js
export const FEEDBACK_ENDPOINT =
  'https://nextjs-explorer-feedback.<your-subdomain>.workers.dev/vote';
```

Then rebuild the extension (`npm run build`).

### 6. Query Aggregated Stats

```bash
curl -H "Authorization: Bearer <YOUR_ADMIN_TOKEN>" \
  https://nextjs-explorer-feedback.<your-subdomain>.workers.dev/stats
```

Example response:

```json
{
  "app": "nextjs-explorer",
  "totals": { "great": 42, "good": 18, "okay": 4, "bad": 1, "total": 65 },
  "byVersion": {
    "2.1.0": {
      "chrome": { "great": 35, "good": 14, "okay": 3, "bad": 1, "total": 53 },
      "firefox": { "great": 7, "good": 4, "okay": 1, "bad": 0, "total": 12 },
      "total": 65
    }
  },
  "byMonth": {
    "2026-12": { "great": 42, "good": 18, "okay": 4, "bad": 1, "total": 65 }
  }
}
```

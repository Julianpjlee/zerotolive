# ZeroToLive 代管後台（試用版）

填網站名稱和簡介，按「生成」，直接拿到網址。還沒上線，目前只能在本機執行。

```bash
npm ci
npm run dev    # 打開 http://localhost:8787
npm test
```

本機的客戶網址長這樣：`http://site-xxxxxxxx.localhost:8787/`。上線後會是 `https://site-xxxxxxxx.正式網域/`，由 `wrangler.jsonc` 的 `BASE_DOMAIN` 決定。

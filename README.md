# Maps Grounding Lite Lab

A local web app that acts as an **MCP client** to Google's *official, Google-hosted*
**Maps Grounding Lite** MCP server at `https://mapstools.googleapis.com/mcp`.
It exposes Google's 5 official MCP tools in a clean browser UI — no custom
Google Maps REST calls, the UI talks to this server over a small REST surface,
and this server does the MCP call with an API-key header.

## What's inside

| Tool | UI tab | What it does |
|---|---|---|
| `search_places` | Places | Business/POI/address text search with optional location bias |
| `compute_routes` | Routes | DRIVE / WALK origin → destination routes |
| `lookup_weather` | Weather | Current, hourly, and 10-day forecasts at a place |
| `resolve_names` | Resolve Names | Batch-resolve place names/addresses → Place IDs (up to 20) |
| `resolve_maps_urls` | Resolve Links | Batch-resolve `maps.app.goo.gl` links → Place IDs (up to 20) |

## 5-minute setup

1. **Google Cloud Console** (https://console.cloud.google.com/google/maps-apis/credentials)
   → create/select a project → enable **Maps Grounding Lite API** → enable billing
   (standard $200/mo free credit applies).
2. **Create credentials → API key.** Recommended: restrict it to the
   Maps Grounding Lite API only.
3. **Configure the key:**
   ```powershell
   Copy-Item .env.example .env   # then edit .env
   ```
   or set the env var:
   ```powershell
   [Environment]::SetEnvironmentVariable("GOOGLE_MAPS_API_KEY", "AIza...", "User")
   ```
4. **Run:**
   ```bash
   npm install
   npm start
   ```
5. Open **http://localhost:4173** (default port; override with `PORT`).

## Architecture

```
Browser UI (public/) ──REST──▶ server.js ──MCP/Streamable HTTP──▶ Google MCP server
                                  │  (X-Goog-Api-Key header)       mapstools.googleapis.com/mcp
                                  └─ GOOGLE_MAPS_API_KEY (never sent to the browser)
```

- Uses the official `@modelcontextprotocol/sdk` (`StreamableHTTPClientTransport`).
- Lazy reconnecting single client; tools re-listed after a disconnect.
- **Attribution** returned by Google's grounded responses is surfaced in the UI footer
  (required by Google Maps Platform terms when displaying results).
- No API key is hardcoded anywhere and the browser never receives it.

## API surface

| Endpoint | Body | Returns |
|---|---|---|
| `GET /api/health` | — | `{ ok, keyConfigured, connected, tools[], connectError }` |
| `POST /api/call` | `{ tool, arguments }` | `{ ok, tool, text, attribution }` |

Example:
```bash
curl -X POST http://localhost:4173/api/call \
  -H "Content-Type: application/json" \
  -d '{"tool":"search_places","arguments":{"text_query":"coffee shops near Golden Gate Park"}}'
```

## Also configured for AI agents

The same official endpoint is wired into opencode's global config
(`~/.config/opencode/opencode.json`) as the `google-maps` remote MCP server,
authenticated with the same `GOOGLE_MAPS_API_KEY` env var. That makes the 5
tools available to any opencode agent session (after setting the key and
restarting opencode).

## Notes / caveats

- This official toolset covers **search, routes, weather, and resolution** — it
  does **not** include raw address→coords geocoding or map-image rendering.
  For those, a community server like `@cablate/mcp-google-map` is the alternative.
- Google's hosted MCP servers **don't support OAuth Dynamic Client Registration**,
  which is why this uses the documented API-key header path.
- Keep your API key restricted and never commit `.env`.
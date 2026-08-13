/**
 * Maps Grounding Lite MCP Lab
 * ---------------------------
 * Local web app that acts as an MCP *client* to Google's official, Google-hosted
 * Maps Grounding Lite MCP server: https://mapstools.googleapis.com/mcp
 *
 * The browser UI talks to this server via a small REST surface; this server
 * translates those requests into MCP tool calls over Streamable HTTP using the
 * official @modelcontextprotocol/sdk, authenticated with an API key header.
 *
 * Endpoints:
 *   GET  /api/health         -> { ok, keyConfigured, connected, tools[] }
 *   POST /api/call           -> { ok, tool, content[], attribution? }
 *
 * Auth: X-Goog-Api-Key header (see Google Cloud MCP docs). The API key is read
 * from GOOGLE_MAPS_API_KEY (env or .env) and NEVER exposed to the browser.
 */
import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const MCP_URL = process.env.MCP_URL || 'https://mapstools.googleapis.com/mcp';

const API_KEY = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
let mcpClient = null;
let mcpTools = [];
let connectError = null;
let connecting = null;

/**
 * Establish (or re-establish) the MCP connection. Uses a single long-lived
 * client that we lazily (re)connect when needed.
 */
async function ensureConnected() {
  if (mcpClient && mcpTools.length > 0) return mcpClient;
  if (connecting) return connecting;

  connecting = (async () => {
    if (!API_KEY) {
      throw new Error('GOOGLE_MAPS_API_KEY is not set. Copy .env.example to .env and add your key.');
    }

    const client = new Client(
      { name: 'maps-grounding-lab', version: '1.0.0' },
      { capabilities: {} }
    );

    const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'X-Goog-Api-Key': API_KEY,
        },
      },
    });

    client.onerror = (err) => {
      console.error('[mcp] client error:', err.message);
      // Drop the client so the next call reconnects cleanly.
      mcpClient = null;
      mcpTools = [];
    };

    await client.connect(transport);
    const { tools } = await client.listTools();

    mcpClient = client;
    mcpTools = tools || [];
    connectError = null;
    console.log(`[mcp] connected to ${MCP_URL}; ${mcpTools.length} tools available`);
    return client;
  })();

  try {
    return await connecting;
  } catch (err) {
    connectError = err.message;
    mcpClient = null;
    mcpTools = [];
    throw err;
  } finally {
    connecting = null;
  }
}

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', async (_req, res) => {
  const base = {
    ok: true,
    keyConfigured: Boolean(API_KEY),
    connected: Boolean(mcpClient && mcpTools.length > 0),
    connectError: connectError || null,
  };
  if (API_KEY) {
    try {
      await ensureConnected();
      base.connected = true;
      base.tools = mcpTools.map((t) => ({
        name: t.name,
        description: (t.description || '').slice(0, 160),
      }));
      base.connectError = null;
    } catch (err) {
      base.connected = false;
      base.connectError = err.message;
    }
  }
  res.json(base);
});

app.post('/api/call', async (req, res) => {
  const { tool, arguments: args } = req.body || {};
  if (!tool || typeof tool !== 'string') {
    return res.status(400).json({ ok: false, error: 'Missing "tool" in request body.' });
  }

  try {
    const client = await ensureConnected();

    const known = mcpTools.some((t) => t.name === tool);
    if (!known) {
      return res.status(400).json({
        ok: false,
        error: `Unknown tool "${tool}". Available: ${mcpTools.map((t) => t.name).join(', ')}`,
      });
    }

    const result = await client.callTool({ name: tool, arguments: args || {} });

    const textParts = [];
    for (const block of result.content || []) {
      if (block.type === 'text' && block.text) textParts.push(block.text);
    }
    const text = textParts.join('\n');

    // Grounded outputs carry an attribution field that Google requires you to
    // display when results are shown to end users. Surface it if present.
    let attribution = result.attribution || result._meta?.attribution || null;
    if (!attribution) {
      try {
        const parsed = JSON.parse(text);
        attribution = parsed.attribution || parsed.groundedResponse?.attribution || null;
      } catch {
        /* text was not JSON — fine */
      }
    }

    res.json({ ok: true, tool, text, attribution });
  } catch (err) {
    const status = /GOOGLE_MAPS_API_KEY is not set/.test(err.message) ? 401 : 500;
    res.status(status).json({ ok: false, error: err.message });
  }
});

// SPA fallback not needed (single page), but keep API 404s clean:
app.use('/api', (_req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

app.listen(PORT, () => {
  console.log(`[app] Maps Grounding Lite Lab running at http://localhost:${PORT}`);
  if (!API_KEY) {
    console.warn('[app] WARNING: GOOGLE_MAPS_API_KEY is not set — the UI will show setup instructions.');
  }
});

// Maps Grounding Lite Lab — frontend logic.
// Talks to the local Express server (REST), which in turn calls the official
// Google-hosted MCP server. No API key ever touches this code.

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const statusEl = $('#status');
const dotEl = $('.dot');
const setupEl = $('#setup');
const appEl = $('#app');
const attributionEl = $('#attribution');
const toastEl = $('#toast');

async function api(url, opts) {
  const res = await fetch(url, opts);
  let body = null;
  try { body = await res.json(); } catch { /* no json */ }
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `Request failed (${res.status})`);
  }
  return body;
}

function toast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle('error', isError);
  toastEl.classList.remove('hidden');
  setTimeout(() => toastEl.classList.add('hidden'), 4000);
}

function setStatus(kind, label) {
  statusEl.className = `status ${kind}`;
  statusEl.textContent = label;
  dotEl.className = `dot ${kind}`;
}

function renderAttribution(attribution) {
  if (!attribution) {
    attributionEl.classList.add('hidden');
    return;
  }
  attributionEl.textContent = attribution;
  attributionEl.classList.remove('hidden');
}

async function refreshHealth() {
  setStatus('connecting', 'Checking…');
  try {
    const h = await api('/api/health');
    if (!h.keyConfigured) {
      setStatus('error', 'API key required');
      setupEl.classList.remove('hidden');
      appEl.classList.add('hidden');
      return;
    }
    if (h.connected) {
      setStatus('online', `Connected · ${h.tools.length} tools`);
    } else {
      setStatus('offline', 'MCP offline');
      toast(h.connectError || 'Could not connect to the MCP server.', true);
    }
    setupEl.classList.add('hidden');
    appEl.classList.remove('hidden');
  } catch (err) {
    setStatus('error', 'Server unreachable');
    toast(err.message, true);
  }
}

// Tabs
$$('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    $$('.tab').forEach((t) => {
      t.classList.toggle('active', t === tab);
      t.setAttribute('aria-selected', String(t === tab));
    });
    $$('.panel').forEach((p) => p.classList.remove('active'));
    $(`#panel-${tab.dataset.tab}`).classList.add('active');
  });
});

// Weather scope toggles the date/hour inputs
const weatherScope = $('select[name="scope"]');
weatherScope?.addEventListener('change', () => {
  $('#weather-extra').classList.toggle('hidden', weatherScope.value === 'current');
});

// Form -> tool call
$$('.toolform').forEach((form) => {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tool = form.dataset.tool;
    const target = $(`#${form.dataset.result}`);
    const button = form.querySelector('button[type="submit"]');

    button.disabled = true;
    button.textContent = 'Working…';
    target.classList.remove('error', 'empty');
    target.classList.add('empty');
    target.textContent = 'Calling MCP server…';

    try {
      const args = buildArgs(form, tool);
      const result = await api('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, arguments: args }),
      });

      // Try to pretty-print structured JSON when present.
      let text = result.text;
      try {
        const parsed = JSON.parse(text);
        text = JSON.stringify(parsed, null, 2);
      } catch { /* plain text */ }

      target.textContent = text || '(empty response)';
      target.classList.remove('empty');
      renderAttribution(result.attribution);
    } catch (err) {
      target.textContent = err.message;
      target.classList.add('error');
      target.classList.remove('empty');
    } finally {
      button.disabled = false;
      button.textContent = 'Search'.replace('Search', form.tagName === 'FORM' ? '' : '') || 'Submit';
      // restore a sensible label
      const labels = {
        search_places: 'Search places',
        compute_routes: 'Compute route',
        lookup_weather: 'Look up weather',
        resolve_names: 'Resolve to Place IDs',
        resolve_maps_urls: 'Resolve to Place IDs',
      };
      button.textContent = labels[tool] || 'Submit';
    }
  });
});

function buildArgs(form, tool) {
  const fd = new FormData(form);
  const args = {};

  if (tool === 'search_places') {
    args.text_query = fd.get('text_query').trim();
    if (fd.get('location_bias_on') === 'on' && fd.get('lat') && fd.get('lng')) {
      const circle = {
        center: { latitude: Number(fd.get('lat')), longitude: Number(fd.get('lng')) },
      };
      if (fd.get('radius')) circle.radius_meters = Number(fd.get('radius'));
      args.location_bias = { circle };
    }
  } else if (tool === 'compute_routes') {
    args.origin = { address: fd.get('origin_address').trim() };
    args.destination = { address: fd.get('destination_address').trim() };
    args.travel_mode = fd.get('travel_mode');
  } else if (tool === 'lookup_weather') {
    args.location = { address: fd.get('address').trim() };
    const scope = fd.get('scope');
    if (scope === 'hourly') {
      args.date = { year: +fd.get('year'), month: +fd.get('month'), day: +fd.get('day') };
      const h = +fd.get('hour');
      if (!Number.isNaN(h)) args.hour = h;
    } else if (scope === 'daily') {
      args.date = { year: +fd.get('year'), month: +fd.get('month'), day: +fd.get('day') };
    }
    if (fd.get('imperial') === 'on') args.units_system = 'IMPERIAL';
  } else if (tool === 'resolve_names') {
    args.queries = fd
      .get('queries')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20)
      .map((text) => ({ text }));
  } else if (tool === 'resolve_maps_urls') {
    args.urls = fd
      .get('urls')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
  }

  return args;
}

refreshHealth();
setInterval(refreshHealth, 30_000);
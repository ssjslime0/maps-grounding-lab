// Smoke test: verify all 5 tool panels are wired in the built UI.
const base = 'http://localhost:4173';

const [html, js] = await Promise.all([
  fetch(`${base}/`).then((r) => r.text()),
  fetch(`${base}/app.js`).then((r) => r.text()),
]);

const panels = (html.match(/class="panel/g) || []).length;
const tabs = (html.match(/class="tab( |")/g) || []).length; // tab buttons only, not the .tabs nav
const checks = {
  '5 panels rendered': panels === 5,
  '5 tab buttons rendered': tabs === 5,
  'search_places form': html.includes('data-tool="search_places"'),
  'compute_routes form': html.includes('data-tool="compute_routes"'),
  'lookup_weather form': html.includes('data-tool="lookup_weather"'),
  'resolve_names form': html.includes('data-tool="resolve_names"'),
  'resolve_maps_urls form': html.includes('data-tool="resolve_maps_urls"'),
  'app.js urls branch': js.includes("tool === 'resolve_maps_urls'"),
  'app.js names branch': js.includes("tool === 'resolve_names'"),
  'app.js label for resolve_maps_urls': js.includes('resolve_maps_urls:'),
};

let fail = 0;
for (const [name, ok] of Object.entries(checks)) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) fail++;
}
console.log(fail ? `RESULT: ${fail} FAILURES` : 'RESULT: ALL PASS');
process.exit(fail ? 1 : 0);
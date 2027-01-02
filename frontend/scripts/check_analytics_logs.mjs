// Offline regression check: node scripts/check_analytics_logs.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const ts = createRequire(import.meta.url)('typescript');
let states, cursor, pending, requests = [];
const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  useState(initial) {
    const i = cursor++;
    if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
    return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
  },
  useRef(initial) { const i = cursor++; return states[i] ??= { current: initial }; },
  useCallback(fn, deps) {
    const i = cursor++, prev = states[i];
    if (!prev || deps.some((v, n) => v !== prev.deps[n])) states[i] = { value: fn, deps };
    return states[i].value;
  },
  useEffect(fn, deps) {
    const i = cursor++, prev = states[i];
    if (!prev || deps.some((v, n) => v !== prev.deps[n])) {
      states[i] = { deps };
      pending.push(() => { prev?.cleanup?.(); states[i].cleanup = fn(); });
    }
  },
};
const saved = new Map();
const sessionStorage = {
  getItem: key => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, value),
  removeItem: key => saved.delete(key),
};
const words = new Proxy({}, { get: (_, key) => String(key) });
const imports = {
  react, 'lucide-react': {}, '../api/client': {
    apiRequest: async path => path.includes('/summary') ? Promise.reject(new Error('fixture')) : [],
    apiRequestWithMeta: async path => { requests.push(path); return { data: [], headers: new Headers() }; },
  },
  '../i18n': { useI18n: () => ({ t: { logs: words, nav: words, common: words }, language: 'en', tr: text => text }) },
  '../components/StatusBadge': {}, '../components/LoadError': {}, '../components/LogDetailDrawer': {},
  '../utils/requestLogTelemetry': {},
};
const exports = {};
const code = ts.transpileModule(readFileSync(new URL('../src/pages/LogsPage.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
vm.runInNewContext(code, { exports, require: name => imports[name], console, URLSearchParams, Headers,
  window: { sessionStorage, addEventListener() {}, removeEventListener() {} }, sessionStorage, setTimeout, clearTimeout });
let tree;
async function render() {
  cursor = 0; pending = [];
  tree = exports.LogsPage({ onReplay() {} });
  for (const effect of pending) effect();
  await new Promise(resolve => setImmediate(resolve));
}
function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== 'object') return [];
  return [node, ...nodes(node.props?.children)];
}
async function mount() { states = []; await render(); await render(); await render(); }
function latest() { return new URL(requests.at(-1), 'http://fixture.invalid').searchParams; }
saved.set('myairouter_logs_filter', 'provider_id=2&credential_id=4&model=alpha&is_stream=false&hours=72');
await mount();
assert(requests.length > 0 && requests.every(path => new URL(path, 'http://fixture.invalid').searchParams.get('model') === 'alpha'));
assert.equal(latest().get('credential_id'), '4');
assert.equal(latest().get('is_stream'), 'false');
assert.equal(Date.parse(latest().get('end_date')) - Date.parse(latest().get('start_date')), 72 * 3600_000);
requests = [];
await mount();
assert.equal(requests.length, 1);
assert.equal(latest().get('model'), 'alpha');
const reset = nodes(tree).find(n => n.type === 'button' && n.props['aria-label'] === 'Reset');
assert(reset);
reset.props.onClick();
await render(); await render();
assert.equal(saved.has('myairouter_logs_filter'), false);
for (const key of ['provider_id', 'credential_id', 'model', 'is_stream', 'start_date', 'end_date']) assert.equal(latest().has(key), false);
requests = [];
await mount();
assert.equal(latest().has('model'), false);
saved.set('myairouter_logs_filter', 'mode=CACHE&hours=24');
requests = [];
await mount();
assert.equal(latest().get('mode'), 'CACHE');
assert.equal(latest().has('credential_id'), false);
saved.set('myairouter_logs_filter', 'is_stream=true&hours=invalid');
await mount();
assert.equal(latest().get('is_stream'), 'true');
assert.equal(latest().has('start_date'), false);
console.log('PASS: analytics filters, reset, reload, and reopening cache logs');

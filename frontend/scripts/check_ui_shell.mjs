// Offline logic/DOM-contract checks; no API calls, browser, or build output.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
function check(name, fn) { try { fn(); console.log(`PASS ${name}`); passed++; } catch (e) { console.error(`FAIL ${name}: ${e.message}`); failed++; } }
const read = name => fs.readFileSync(path.join(root, 'src', name), 'utf8');
function load(name, { states = [], changes = [], refs = [], effects = [], globals = {}, imports = {} } = {}) {
  let index = 0, refIndex = 0;
  const react = { lazy: fn => fn, Suspense: 'Suspense', useState: initial => { const slot = index++; return [states[slot] ?? (typeof initial === 'function' ? initial() : initial), value => changes.push([slot, value])]; }, useMemo: fn => fn(), useRef: () => ({ current: refs[refIndex++] ?? null }), useId: () => 'test-title', useEffect: fn => effects.push(fn), useLayoutEffect: fn => effects.push(fn) };
  const jsx = (type, props) => ({ type, props: props || {} });
  const exports = {};
  const code = ts.transpileModule(read(name), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports, require: id => imports[id] || (id === 'react' ? react : id.includes('jsx-runtime') ? { jsx, jsxs: jsx } : id === 'react-dom' ? { createPortal: node => node } : id.includes('i18n') ? { useI18n: () => ({ language: 'ru', tr: source => ({ 'API key': 'API-ключ', Module: 'Модуль', Provider: 'Провайдер' }[source] || source), t: { common: { close: 'Close' } } }) } : new Proxy({}, { get: (_, key) => key })), ...globals });
  return exports;
}
function all(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...[node.props?.children].flat(Infinity).flatMap(child => all(child, predicate))];
}
const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : node && typeof node === 'object' ? [node.props?.children].flat(Infinity).map(text).join(' ') : '';
const timeline = [{ requests: 1, tokens: 7, errors: 1, fallbacks: 2, avg_latency_ms: 100, time_label: 'a' }, { requests: 9, tokens: 8, errors: 2, fallbacks: 3, avg_latency_ms: 300, time_label: 'b' }, { requests: 0, tokens: 0, errors: 0, fallbacks: 0, avg_latency_ms: 0, time_label: 'idle' }];
for (const [metric, expected] of [['issues', '8'], ['latency', '280 ms']]) check(`chart ${metric} period summary`, () => {
  const { ActivityChart } = load('components/ActivityChart.tsx', { states: ['area', metric] });
  const tree = ActivityChart({ timeline, period: 'day', formatNum: String });
  const card = all(tree, n => n.props?.className?.includes('bg-slate-950/60') && text(n).includes('Period'))[0];
  assert.ok(card && text(card).includes(expected), text(card));
});
check('known hash pages and invalid fallback', () => {
  const { pageFromHash } = load('App.tsx');
  assert.equal(typeof pageFromHash, 'function');
  const pages = ['dashboard','analytics','providers','modules','credentials','models','routing','judge','fusion','compression','keys','proxies','playground','logs','settings','docs'];
  for (const page of pages) assert.equal(pageFromHash(`#${page}`), page);
  for (const hash of ['', '#unknown', '#__proto__', '#docs/other', '#%ZZ']) assert.equal(pageFromHash(hash), 'dashboard');
  assert.match(read('App.tsx'), /hashchange/);
});
check('native modal accessible name and cancel stays controlled', () => {
  const { Modal } = load('components/Modal.tsx', { globals: { document: { body: {} } } });
  let closes = 0;
  const tree = Modal({ isOpen: true, onClose: () => closes++, title: 'Example', children: 'Body' });
  const dialog = all(tree, n => n.type === 'dialog')[0];
  assert.ok(dialog, 'native dialog missing');
  assert.ok(dialog.props['aria-labelledby']);
  const headings = all(tree, n => n.props?.id === dialog.props['aria-labelledby']);
  assert.equal(text(headings[0]), 'Example');
  let prevented = false;
  dialog.props.onCancel({ preventDefault: () => { prevented = true; }, stopPropagation() {} });
  assert.ok(prevented, 'cancel must not bypass guarded onClose');
  assert.equal(closes, 1);
  assert.ok(all(tree, n => n.type === 'button' && n.props['aria-label']).length);
});
check('modal wraps forward/reverse Tab and noncontrol focus', () => {
  const source = read('components/Modal.tsx');
  assert.match(source, /showModal\(/);
  assert.match(source, /createPortal/);
  assert.doesNotMatch(source, /window\.addEventListener\("keydown"/);
  const document = { body: {}, activeElement: null };
  const { Modal, containDialogFocus } = load('components/Modal.tsx', { globals: { document } });
  const tree = Modal({ isOpen: true, onClose: () => {}, title: 'Tabs', children: '' });
  const handler = all(tree, n => n.type === 'dialog')[0].props.onKeyDown;
  assert.equal(typeof handler, 'function');
  let focused, prevented;
  const control = id => ({ tabIndex: 0, matches: () => false, getClientRects: () => [1], closest: () => null, focus: () => { focused = id; } });
  const first = control('first'), last = control('last');
  const hidden = { ...control('hidden'), checkVisibility: () => false };
  const dialog = { querySelectorAll: () => [first, last, hidden], focus: () => { focused = 'dialog'; } };
  for (const [active, reverse, expected] of [[last, false, 'first'], [first, true, 'last'], [{}, false, 'first'], [{}, true, 'last']]) {
    document.activeElement = active; prevented = false; focused = null;
    containDialogFocus({ key: 'Tab', shiftKey: reverse, currentTarget: dialog, target: { closest: () => dialog }, preventDefault: () => { prevented = true; } });
    assert.ok(prevented); assert.equal(focused, expected);
  }
  prevented = false; document.activeElement = first;
  containDialogFocus({ key: 'Tab', shiftKey: false, currentTarget: dialog, target: { closest: () => dialog }, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, false);
  dialog.querySelectorAll = () => [];
  containDialogFocus({ key: 'Tab', currentTarget: dialog, target: { closest: () => dialog }, preventDefault() {} });
  assert.equal(focused, 'dialog');
});
check('modal lifecycle restores focus; busy ignores cancel and close', () => {
  let shown = 0, closed = 0, restored = 0, callbacks = 0, stopped = 0;
  const opener = { isConnected: true, focus: () => restored++ };
  const document = { body: {}, activeElement: opener };
  const native = { showModal: () => shown++, close: () => { closed++; document.activeElement = document.body; } };
  const effects = [];
  const { Modal } = load('components/Modal.tsx', { effects, refs: [native], globals: { document } });
  const tree = Modal({ isOpen: true, busy: true, onClose: () => callbacks++, title: 'Busy', children: '' });
  const cleanup = effects[0](); assert.equal(shown, 1);
  const dialog = all(tree, n => n.type === 'dialog')[0];
  dialog.props.onCancel({ preventDefault() {}, stopPropagation: () => stopped++ });
  all(tree, n => n.type === 'button')[0].props.onClick();
  assert.equal(callbacks, 0); assert.equal(stopped, 1);
  cleanup(); assert.equal(closed, 1); assert.equal(restored, 1);
});
check('hash listener synchronizes history and normalizes invalid IDs', () => {
  const effects = [], changes = [], listeners = {};
  const window = { location: { hash: '#docs' }, history: { replaceState: (_, __, hash) => { window.location.hash = hash; } }, addEventListener: (name, fn) => { listeners[name] = fn; }, removeEventListener: name => { delete listeners[name]; } };
  const imports = { './i18n/context': { useI18n: () => ({ t: { header: { connecting: 'Connecting' } } }) } };
  const { App } = load('App.tsx', { effects, changes, globals: { window }, imports });
  App(); const cleanup = effects[0]();
  assert.equal(changes[0][1], 'docs');
  for (const page of ['models', 'logs', 'docs']) { window.location.hash = `#${page}`; listeners.hashchange(); assert.equal(changes.at(-2)[1], page); assert.equal(changes.at(-1)[1], false); }
  window.location.hash = '#not-a-page'; listeners.hashchange();
  assert.equal(window.location.hash, '#dashboard'); assert.equal(changes.at(-2)[1], 'dashboard');
  cleanup(); assert.equal(listeners.hashchange, undefined);
});
{
  const effects = [], changes = [];
  const globals = { window: { location: { hash: '' } }, localStorage: { getItem: () => null } };
  const imports = {
    './i18n/context': { useI18n: () => ({ t: { header: { connecting: 'Connecting' } } }) },
    './api/client': { apiRequest: async path => { assert.equal(path, '/api/admin/auth/me'); return { username: 'sso' }; } },
  };
  load('App.tsx', { effects, changes, globals, imports }).App();
  effects.at(-1)();
  await new Promise(resolve => setImmediate(resolve));
  check('cookie-only login restores the authenticated dashboard', () => {
    assert.ok(changes.some(([slot, value]) => slot === 0 && value === true));
    assert.ok(changes.some(([, value]) => value === 'sso'));
  });
}
check('latency missing/idle buckets remain unknown, not zero', () => {
  for (const bucket of [timeline[2], { ...timeline[2], requests: 8, avg_latency_ms: null }, { ...timeline[2], requests: 8, avg_latency_ms: undefined }]) {
    const { ActivityChart } = load('components/ActivityChart.tsx', { states: ['area', 'latency'] });
    const tree = ActivityChart({ timeline: [bucket], period: 'day', formatNum: String });
    assert.ok(text(tree).includes('— ms'), JSON.stringify(bucket) + ' => ' + text(tree));
    assert.equal(all(tree, n => n.type === 'circle').length, 0);
    assert.equal(all(tree, n => n.type === 'path' && n.props.d).length, 0);
  }
});
check('language popup clamps scaled mobile and RTL bounds', () => {
  for (const [viewport, left] of [[360, -100], [390, 100], [1440, -50]]) {
    const effects = [];
    const right = left + Math.min(320 * 1.35, viewport - 32 * 1.35);
    const popup = { style: {}, offsetWidth: (right - left) / 1.35, getBoundingClientRect: () => ({ left, right, width: right - left, top: 80 }) };
    const window = { innerWidth: viewport, innerHeight: 700, addEventListener() {}, removeEventListener() {} };
    const imports = { '../i18n/context': { useI18n: () => ({ language: 'ar', tr: source => source, currentLanguage: { name: 'Arabic' }, t: { header: { language: 'Language' }, common: { search: 'Search…' } } }) }, '../i18n/types': { SUPPORTED_LANGUAGES: [] } };
    const { LanguageSelector } = load('components/LanguageSelector.tsx', { states: [true, ''], effects, refs: [null, popup], globals: { window }, imports });
    LanguageSelector({}); effects[0]();
    const shift = Number(popup.style.transform.match(/\(([-\d.]+)px/)[1]) * 1.35;
    assert.ok(left + shift >= 8 - 1e-8);
    assert.ok(right + shift <= viewport - 8 + 1e-8);
    assert.ok(Number.parseFloat(popup.style.maxHeight) > 0);
  }
});
check('notes key entity and Russian plural forms', () => {
  for (const [count, word] of [[1,'слово'],[2,'слова'],[5,'слов'],[11,'слов'],[21,'слово'],[22,'слова']]) {
    const notes = Array(count).fill('x').join(' ');
    const { NotesModal } = load('components/NotesModal.tsx');
    const tree = NotesModal({ isOpen: true, onClose: () => {}, title: 'N', entityType: 'key', initialNotes: notes, onSave: async () => {} });
    assert.match(text(tree), new RegExp(`${count} ${word}(?: |$)`));
    assert.ok(text(tree).includes('API'), 'key must not be labelled Module');
    assert.ok(tree.props.title, 'modal name missing');
  }
});
check('note word counts use the selected locale', () => {
  for (const [language, count, word] of [['uk', 2, 'слова'], ['uk', 5, 'слів'], ['be', 22, 'словы'], ['be', 11, 'слоў'], ['ar', 3, 'كلمات'], ['ar', 12, 'كلمة']]) {
    const { NotesModal } = load('components/NotesModal.tsx', {
      imports: { '../i18n/context': { useI18n: () => ({ language, tr: source => source }) } },
    });
    const tree = NotesModal({ isOpen: true, title: 'N', initialNotes: Array(count).fill('x').join(' ') });
    assert.ok(text(tree).includes(`${count} ${word}`), language);
  }
});
check('keyboard backup picker uses native button', () => {
  let clicks = 0;
  const { BackupImportModal } = load('components/BackupModals.tsx', { refs: [{ click: () => clicks++ }] });
  const tree = BackupImportModal({ isOpen: true, onClose: () => {}, onSuccess: () => {} });
  const picker = all(tree, n => n.type === 'button' && text(n).includes('Select or drag'))[0];
  assert.ok(picker);
  assert.equal(picker.props.type, 'button');
  picker.props.onClick(); assert.equal(clicks, 1);
  assert.ok(all(tree, n => n.type === 'input' && n.props.type === 'file').length);
});
check('zoom shell/docs/language layout contracts', () => {
  const css = read('index.css');
  assert.match(css, /zoom: 1\.35/); assert.match(css, /zoom: 0\.75/);
  assert.match(css, /--shell-height/); assert.match(css, /--shell-width/);
  assert.doesNotMatch(read('components/Sidebar.tsx'), /h-screen|Connected/);
  assert.doesNotMatch(read('App.tsx'), /gatewayOnline/);
  assert.doesNotMatch(read('components/LanguageSelector.tsx'), /noLogsFound|common\.search\}\.{3}/);
  assert.match(read('components/LanguageSelector.tsx'), /language-popup/);
  assert.match(read('pages/DocsPage.tsx'), /flex-col lg:flex-row/);
});
for (const inDialog of [false, true]) check(`subscription popup ${inDialog ? 'native dialog' : 'body'} portal, zoom, Tab and Escape`, () => {
  const html = { zoom: '1.35', parentElement: null };
  const body = { zoom: '1', parentElement: html };
  const dialog = { zoom: '0.75', parentElement: body };
  let focused = '', portaled, prevented = 0, stopped = 0;
  const events = {}, effects = [], changes = [];
  const first = { focus: () => { focused = 'popup'; } };
  const popup = { querySelector: () => first, contains: () => false };
  const trigger = { closest: () => inDialog ? dialog : null, focus: () => { focused = 'trigger'; } };
  const { SubscriptionLimitsBadge } = load('components/SubscriptionLimitsBadge.tsx', {
    states: [{ status: 'unsupported', limits: [] }, false, false, '', false, { left: 310, bottom: 220 }],
    refs: [false, trigger, popup, null, 0], effects, changes,
    imports: { '../i18n/subscriptionTranslations': load('i18n/subscriptionTranslations.ts'), 'react-dom': { createPortal(node, host) { portaled = { node, host }; return node; } } },
    globals: {
      document: { body, addEventListener() {}, removeEventListener() {} },
      window: { innerWidth: 360, innerHeight: 800, addEventListener: (name, fn) => { events[name] = fn; }, removeEventListener() {} },
      getComputedStyle: node => ({ zoom: node.zoom }),
      localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null },
    },
  });
  const tree = SubscriptionLimitsBadge({ credentialId: 1, moduleId: 'codex_cli' });
  assert.equal(portaled.host, inDialog ? dialog : body, 'dialog descendants cannot portal into inert background');
  const scale = 1.35 * (inDialog ? 0.75 : 1);
  assert.ok(portaled.node.props.style.left * scale >= 0);
  assert.ok((portaled.node.props.style.left + portaled.node.props.style.width) * scale <= 360);
  const button = all(tree, n => n.type === 'button' && n.props['data-subscription-key'] === 1)[0];
  button.props.onKeyDown({ key: 'Tab', shiftKey: false, preventDefault() { prevented++; } });
  assert.equal(focused, 'popup'); assert.equal(prevented, 1);
  effects.find(fn => fn.toString().includes('keydown'))();
  events.keydown({ key: 'Escape', preventDefault() { prevented++; }, stopPropagation() { stopped++; } });
  assert.equal(focused, 'trigger'); assert.equal(stopped, 1);
  assert.deepEqual(changes.at(-1), [5, null]);
});
check('responsive command bars and API-key note identity', () => {
  assert.match(read('pages/PlaygroundPage.tsx'), /Mode Switcher \*\/\}\s*<div className="[^"]*flex-wrap/);
  assert.doesNotMatch(read('pages/PlaygroundPage.tsx'), /placeholder=\{t\.common\.search \+ "\.\.\."\}/);
  assert.match(read('pages/LogsPage.tsx'), /Periods Tabs \*\/\}\s*<div className="[^"]*flex-wrap/);
  assert.match(read('pages/CompressionPage.tsx'), /Tabs \*\/\}\s*<div className="[^"]*flex-wrap/);
  assert.match(read('pages/ApiKeysPage.tsx'), /<NotesModal[\s\S]*?entityType="key"/);
  assert.doesNotMatch(read('pages/ModulesPage.tsx'), /absolute right-0 top-full/);
});
check('latency keeps a measured zero when requests exist', () => {
  const { ActivityChart } = load('components/ActivityChart.tsx', { states: ['area', 'latency'] });
  const tree = ActivityChart({ timeline: [{ requests: 1, tokens: 0, errors: 0, fallbacks: 0, avg_latency_ms: 0, time_label: 'zero' }], period: 'day', formatNum: String });
  const card = all(tree, n => n.props?.className?.includes('bg-slate-950/60') && text(n).includes('Period'))[0];
  assert.ok(card && text(card).includes('0 ms'), 'A measured zero is not missing latency');
});
console.log(`${passed} passed; ${failed} failed (offline logic + source contracts, not browser geometry)`);
if (failed) process.exitCode = 1;

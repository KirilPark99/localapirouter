// Offline regression check: node scripts/verify_audio.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const storage = { getItem: () => "test-token", removeItem() {} };
function load(file, imports, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { exports, require: (name) => imports[name], console, FormData, performance, AbortController,
    URLSearchParams, localStorage: storage, sessionStorage: { getItem: () => null },
    window: { location: { search: "" } }, ...globals });
  return exports;
}
let request;
let failure = false;
let clientStatus = 200, clientError = "", expired = 0;
const client = load("../src/api/client.ts", {}, {
  Event, window: { dispatchEvent: () => { expired++; } },
  fetch: async (path, options) => {
    request = { path, ...options };
    return { ok: clientStatus === 200, status: clientStatus, json: async () => ({ text: "hello" }),
      text: async () => clientError, blob: async () => new Blob(["speech"], { type: "audio/wav" }), headers: new Headers() };
  },
});
const body = new FormData();
body.append("file", new Blob(["audio"], { type: "audio/wav" }), "sample.wav");
await client.apiRequest("/transcribe", { method: "POST", body });
assert.equal(request.headers["Content-Type"], undefined);
assert.equal(request.headers.Authorization, "Bearer test-token");
await client.apiRequest("/json", { method: "POST", body: "{}" });
assert.equal(request.headers["Content-Type"], "application/json");

const speech = await client.apiRequestBlob("/v1/audio/speech", { method: "POST", body: "{}", headers: { "X-Router-Key-Id": "42" } });
assert.equal(speech.type, "audio/wav");
assert.equal(await speech.text(), "speech");
assert.equal(request.headers.Authorization, "Bearer test-token");
assert.equal(request.headers["Content-Type"], "application/json");
assert.equal(request.headers["X-Router-Key-Id"], "42");
clientStatus = 400;
for (const body of ['{"detail":"bad speech"}', '{"error":{"message":"bad speech"}}', 'bad speech']) {
  clientError = body;
  await assert.rejects(client.apiRequestBlob("/v1/audio/speech"), /bad speech/);
}
clientStatus = 401;
await assert.rejects(client.apiRequestBlob("/v1/audio/speech"), /Session expired/);
assert.equal(expired, 1);
clientStatus = 200;

let states = [], effects = [], cursor = 0, effectCursor = 0;
const effectStates = [];
const createdUrls = [], revokedUrls = [];
let speechRequests = 0;
let heldSpeech;
const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  useState(initial) {
    const index = cursor++;
    if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
    return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
  },
  useRef: (current) => { const index = cursor++; return states[index] ??= { current }; },
  useMemo: (fn) => fn(),
  useEffect(fn, deps) {
    const index = effectCursor++;
    const previous = effectStates[index];
    if (!previous || deps.some((value, i) => value !== previous.deps[i])) {
      effects.push(() => {
        previous?.cleanup?.();
        effectStates[index] = { deps, cleanup: fn() };
      });
    }
  },
};
const models = ["openai", "audio", "audio", "jev"].map((model_type, id) => ({
  id, provider_id: 1, provider_model_id: `model-${id}`, canonical_slug: `groq/model-${id}`,
  display_name: `Model ${id}`, is_visible: true, available: true, enabled: true, model_type,
}));
models.push(
  { ...models[0], id: 4, provider_model_id: "native-tts", canonical_slug: "google/native-tts", model_type: "tts" },
  { ...models[0], id: 5, provider_model_id: "gemini-2.5-flash-preview-tts", canonical_slug: "google/gemini-2.5-flash-preview-tts" },
  { ...models[0], id: 6, provider_model_id: "capability-tts", canonical_slug: "google/capability-tts", capabilities: { text_to_speech: true } },
  { ...models[0], id: 7, provider_model_id: "endpoint-tts", canonical_slug: "google/endpoint-tts", supported_endpoints: ["/audio/speech"] },
);
const utils = load("../src/utils/models.ts", {});
for (const model of models.slice(4)) assert(utils.isTtsModel(model), model.canonical_slug);
assert(!utils.isTtsModel(models[0]));
for (const provider_model_id of ["gemini-3.1-flash-tts-preview", "google/gemini-3.8-flash-tts", "tts-1-hd:free", "gpt-4o-mini-tts-2025-03-20"]) {
  assert(utils.isTtsModel({ ...models[0], provider_model_id }), provider_model_id);
}
assert(!utils.isTtsModel({ ...models[0], provider_model_id: "gemini-2.5-flash" }));
const textKeys = new Proxy({}, { get: (_, key) => String(key) });
const { PlaygroundPage } = load("../src/pages/PlaygroundPage.tsx", {
  react, "lucide-react": {}, "../utils/models": utils,
  "../i18n": { useI18n: () => ({ language: "en", tr: source => source, t: { common: textKeys, playground: textKeys, nav: textKeys } }) },
  "../api/client": { apiRequestBlob: async (path, options) => {
    speechRequests++;
    request = { path, ...options };
    if (failure) throw new Error("upstream rejected speech");
    if (heldSpeech) return heldSpeech;
    return new Blob(["speech"], { type: "audio/wav" });
  }, apiRequest: async (path, options) => {
    if (options?.body instanceof FormData) {
      request = { path, ...options };
      if (failure) throw new Error("upstream rejected upload");
      return { text: "Transcribed speech" };
    }
    if (path.endsWith("/models")) return models;
    if (path.endsWith("/keys")) return [{ id: 42, name: "Fixture", permissions: ["direct"] }];
    if (path.endsWith("/providers")) return [{ id: 1, name: "Groq" }];
    if (path.endsWith("/routes")) return [{ slug: "chat", enabled: true, candidates: [] }];
    return [];
  } },
}, { URL: { createObjectURL: (blob) => { assert(blob instanceof Blob); const url = `blob:speech-${createdUrls.length}`; createdUrls.push(url); return url; },
  revokeObjectURL: (url) => revokedUrls.push(url) } });
// Prime the actual component's loaded data without a browser or a live server.
let tree;
function render() { cursor = 0; effectCursor = 0; effects = []; tree = PlaygroundPage(); }
render();
for (const effect of effects) effect();
await new Promise((resolve) => setImmediate(resolve));
function settle() { for (let i = 0; i < 3; i++) { render(); for (const effect of effects) effect(); } render(); }
function nodes(node = tree) {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((child) => nodes(child ?? null));
  return [node, ...nodes(node.props?.children ?? null)];
}
const button = (label) => nodes().find((node) => node.type === "button" && node.props.children.includes(label));
const options = () => nodes().filter((node) => node.type === "option").map((node) => node.props.value);
settle();
assert(!options().includes("groq/model-1"), "audio must not appear in chat targets");
assert(!options().some(value => typeof value === "string" && value.startsWith("google/")), "TTS stays out of chat");
button("Audio (STT)").props.onClick();
settle();
assert(options().includes("groq/model-1"));
assert(options().includes("groq/model-2"));
assert(!options().includes("groq/model-0"));
assert(!options().includes("groq/model-3"));
assert(!options().includes("route/chat"), "no route profiles for audio");
assert(!options().some(value => typeof value === "string" && value.startsWith("google/")), "TTS stays out of STT");
const form = () => nodes().find((node) => node.type === "form");
const beforeUpload = request;
await form().props.onSubmit({ preventDefault() {} });
assert.equal(request, beforeUpload, "no file means no transcription request");
nodes().find((node) => node.type === "input" && node.props.type === "file").props.onChange({
  target: { files: [new Blob(["sample"], { type: "audio/wav" })] },
});
settle();
await form().props.onSubmit({ preventDefault() {} });
assert.equal(request.path, "/v1/audio/transcriptions");
assert.equal(request.method, "POST");
assert.equal(request.body.get("model"), "groq/model-1");
assert.equal(request.body.get("response_format"), "json");
assert(request.body.get("file") instanceof Blob);
assert(!request.body.has("language"));
assert.equal(request.headers["Content-Type"], undefined);
settle();
assert(nodes().some((node) => node.type === "pre" && node.props.children.includes("Transcribed speech")));
nodes().find((node) => node.type === "input" && node.props.placeholder === "Auto-detect").props.onChange({ target: { value: " ru " } });
settle();
await form().props.onSubmit({ preventDefault() {} });
assert.equal(request.body.get("language"), "ru");
failure = true;
settle();
await form().props.onSubmit({ preventDefault() {} });
settle();
assert(nodes().some((node) => node.props?.role === "alert" && node.props.children.includes("upstream rejected upload")));
const previousRequest = request;
nodes().find((node) => node.type === "input" && node.props.type === "file").props.onChange({
  target: { files: [new Blob([new Uint8Array(25_000_000 + 1)])] },
});
settle();
await form().props.onSubmit({ preventDefault() {} });
settle();
assert.equal(request, previousRequest, "oversized uploads must not be sent");
assert(nodes().some((node) => node.props?.role === "alert" && node.props.children.includes("Choose a nonempty audio file up to 25 MB.")));
button("Chat").props.onClick();
settle();
assert(!options().includes("groq/model-1"), "audio stays excluded after switching back");
button("Compare (x2)").props.onClick();
settle();
assert(!options().includes("groq/model-1"), "audio must not appear in either compare target");
assert(!options().some(value => typeof value === "string" && value.startsWith("google/")), "TTS stays out of both compare targets");
button("Speech (TTS)").props.onClick();
settle();
assert.equal(options().filter(value => typeof value === "string" && value.startsWith("google/")).length, 4);
assert(!options().includes("route/chat"));
assert(!options().includes("groq/model-1"));
assert(!options().includes("groq/model-0"));
nodes().find(node => node.type === "select" && nodes(node).some(child => child.props?.value === "google/native-tts")).props.onChange({ target: { value: "google/native-tts" } });
settle();
const field = (label) => nodes().find(node => node.type === "label" && nodes(node).some(child => child.type === "span" && child.props.children.includes(label)));
const control = (label) => nodes(field(label)).find(node => ["input", "textarea", "select"].includes(node.type));
failure = false;
const priorSpeechCount = speechRequests;
await form().props.onSubmit({ preventDefault() {} });
assert.equal(speechRequests, priorSpeechCount, "blank input is not submitted");
control("Text to speak").props.onChange({ target: { value: "Speak this text" } });
nodes().find(node => node.type === "select" && nodes(node).some(child => child.type === "option" && child.props.children.includes("Admin Session (Full Access)"))).props.onChange({ target: { value: "42" } });
settle();
assert.equal(control("Voice").props.value, "", "provider chooses its own default voice");
assert.equal(control("Audio format").props.value, "wav");
await form().props.onSubmit({ preventDefault() {} });
settle();
assert.equal(request.path, "/v1/audio/speech");
assert.equal(request.headers["X-Router-Key-Id"], "42");
assert.equal(request.method, "POST");
assert.deepEqual(JSON.parse(request.body), { model: "google/native-tts", input: "Speak this text", response_format: "wav", speed: 1 });
assert.equal(nodes().find(node => node.type === "audio").props.src, createdUrls[0]);
assert.equal(nodes().find(node => node.type === "audio").props.controls, true);
assert.equal(nodes().find(node => node.type === "a" && node.props.download).props.download, "speech.wav");
const afterGeneration = speechRequests;
settle();
assert.equal(speechRequests, afterGeneration, "rendering does not regenerate speech");
control("Instructions (optional)").props.onChange({ target: { value: " Calmly " } });
control("Voice").props.onChange({ target: { value: " alloy " } });
control("Audio format").props.onChange({ target: { value: "mp3" } });
control("Speech speed").props.onChange({ target: { value: "1.5" } });
settle();
await form().props.onSubmit({ preventDefault() {} });
settle();
assert.equal(JSON.parse(request.body).instructions, "Calmly");
assert.equal(JSON.parse(request.body).voice, "alloy");
assert.equal(JSON.parse(request.body).response_format, "mp3");
assert.equal(JSON.parse(request.body).speed, 1.5);
assert(revokedUrls.includes(createdUrls[0]), "replacement revokes the old URL");
assert.equal(nodes().find(node => node.type === "a" && node.props.download).props.download, "speech.mp3");
for (const [label, value] of [["Text to speak", "x".repeat(4097)], ["Instructions (optional)", "x".repeat(2049)], ["Speech speed", "0.2"], ["Speech speed", "4.1"], ["Speech speed", "NaN"]]) {
  control(label).props.onChange({ target: { value } });
  settle();
  const before = speechRequests;
  await form().props.onSubmit({ preventDefault() {} });
  assert.equal(speechRequests, before, `invalid ${label} is rejected`);
  control(label).props.onChange({ target: { value: label === "Speech speed" ? "1" : label === "Text to speak" ? "Hi" : "" } });
  settle();
}
failure = true;
await form().props.onSubmit({ preventDefault() {} });
settle();
assert(nodes().some(node => node.props?.role === "alert" && node.props.children.includes("upstream rejected speech")));
assert(revokedUrls.includes(createdUrls[1]), "failed replacement also clears the old URL");
failure = false;
await form().props.onSubmit({ preventDefault() {} });
settle();
for (const effect of effectStates) effect?.cleanup?.();
assert(revokedUrls.includes(createdUrls.at(-1)), "unmount revokes the last URL");
let releaseSpeech;
heldSpeech = new Promise(resolve => { releaseSpeech = resolve; });
const pendingSpeech = form().props.onSubmit({ preventDefault() {} });
settle();
const createdBeforeUnmount = createdUrls.length;
for (const effect of effectStates) effect?.cleanup?.();
assert.equal(request.signal.aborted, true, "unmount aborts pending speech");
releaseSpeech(new Blob(["late audio"]));
await pendingSpeech;
assert.equal(createdUrls.length, createdBeforeUnmount, "late response cannot leak a URL after unmount");
models.splice(4, 4);
settle();
assert.equal(nodes().find(node => node.type === "button" && node.props.type === "submit").props.disabled, true);

models.splice(1, 2);
button("Audio (STT)").props.onClick();
settle();
assert(!options().includes("groq/model-0"), "empty audio catalog cannot retain a chat target");
assert(form() && nodes().find((node) => node.type === "button" && node.props.type === "submit").props.disabled);
console.log("PASS: multipart/binary auth, error and 401 handling; chat/STT/TTS isolation; upload and speech payload validation; playback/download, URL replacement/unmount cleanup; no render-triggered generation");

// Catalog controls use the same real-source hook harness, with only offline data.
const catalogFile = new URL("../src/pages/ModelsPage.tsx", import.meta.url);
const catalogSource = readFileSync(catalogFile, "utf8");
const catalogAst = ts.createSourceFile("ModelsPage.tsx", catalogSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let catalogBody;
function findCatalog(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(catalogAst) === "ModelsPage") catalogBody = node.initializer.body;
  ts.forEachChild(node, findCatalog);
}
findCatalog(catalogAst);
const catalogReturn = catalogBody.statements.find(ts.isReturnStatement);
const catalogNames = catalogBody.statements.filter(ts.isVariableStatement).flatMap(statement =>
  statement.declarationList.declarations.flatMap(declaration => ts.isIdentifier(declaration.name)
    ? [declaration.name.text] : declaration.name.elements.map(element => element.name.getText(catalogAst))));
const instrumentedCatalog = catalogSource.slice(0, catalogReturn.getStart(catalogAst))
  + `return { ${catalogNames.join(",")}, view: () => (${catalogReturn.expression.getText(catalogAst)}) };`
  + catalogSource.slice(catalogReturn.end);
let catalogCursor = 0;
const catalogStates = [], catalogWrites = [];
const catalogModels = [
  { id: 10, provider_id: 1, provider_name: "Google", provider_model_id: "gemini-2.5-flash-preview-tts", canonical_slug: "google/tts", display_name: "Google speech", model_type: "openai", available: true, enabled: true, is_visible: true },
  { id: 11, provider_id: 1, provider_name: "Google", provider_model_id: "chat", canonical_slug: "google/chat", display_name: "Chat", model_type: "openai", available: true, enabled: true, is_visible: true },
];
const catalogReact = { ...react,
  useState(initial) { const index = catalogCursor++; if (!(index in catalogStates)) catalogStates[index] = typeof initial === "function" ? initial() : initial;
    return [catalogStates[index], value => { catalogStates[index] = typeof value === "function" ? value(catalogStates[index]) : value; }]; },
  useRef: current => { const index = catalogCursor++; return catalogStates[index] ??= { current }; },
  useEffect() {},
};
const catalogExports = {};
vm.runInNewContext(ts.transpileModule(instrumentedCatalog, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText, {
  exports: catalogExports, console, localStorage: { getItem: () => null }, sessionStorage: { getItem: () => null },
  require: name => ({ react: catalogReact, "lucide-react": {}, "../utils/models": utils,
    "../i18n": { useI18n: () => ({ language: "en", t: { common: textKeys, models: textKeys }, tr: (source, values) => source.replace(/\{(\w+)\}/g, (_, key) => values[key]) }) },
    "../api/client": { apiRequest: async (path, options) => {
      if (options) { const body = JSON.parse(options.body); catalogWrites.push({ path, body }); return { ...catalogModels[1], ...body }; }
      return path.endsWith("/models") ? catalogModels : [{ id: 1, name: "Google" }];
    } }, "../components/Modal": {}, "../components/ModelProbePanel": {}, "../components/LoadError": {}, "../components/ModelIntelligenceBadge": {},
  })[name], alert: message => assert.fail(message),
});
let catalog;
function renderCatalog() { catalogCursor = 0; catalog = catalogExports.ModelsPage(); }
function catalogButton(handler) { return nodes(catalog.view()).find(node => node.type === "button" && node.props.onClick?.toString().includes(handler)); }
renderCatalog();
await catalog.loadModels();
renderCatalog();
assert(nodes(catalog.view()).some(node => node.type === "span" && node.props.children.includes("Speech (TTS)")), "legacy TTS badge");
catalogButton('setModelTypeFilter("tts")').props.onClick();
renderCatalog();
assert.deepEqual(Array.from(catalog.providerGroups.flatMap(group => group.models.map(model => model.id))), [10], "TTS filter recognizes native ID");
catalog.setIsManualModalOpen(true);
renderCatalog();
const typeSelect = nodes(catalog.view()).find(node => node.type === "select" && nodes(node).some(child => child.type === "option" && child.props.value === "tts"));
assert(typeSelect, "manual model type has TTS");
typeSelect.props.onChange({ target: { value: "tts" } });
catalog.setManualModelId("manual-speech");
renderCatalog();
await catalog.handleAddManual({ preventDefault() {} });
assert.equal(catalogWrites.at(-1).body.model_type, "tts");
renderCatalog();
catalog.openModelTypeModal(catalogModels[1]);
renderCatalog();
catalogButton('setSelectedModelType("tts")').props.onClick();
renderCatalog();
await catalog.handleSaveModelType();
assert.equal(catalogWrites.at(-1).body.model_type, "tts");
renderCatalog();
assert(catalog.statusMessage.text.includes("Speech (TTS)"));
catalog.setSelectedModelIds(new Set([10, 11]));
catalog.openBatchModelTypeModal();
renderCatalog();
catalogButton('setBatchSelectedModelType("tts")').props.onClick();
renderCatalog();
await catalog.handleSaveBatchModelType();
assert.deepEqual(catalogWrites.at(-1).body, { model_ids: [10, 11], model_type: "tts" });
renderCatalog();
assert(catalog.statusMessage.text.includes("Speech (TTS)"));
console.log("PASS: catalog legacy TTS badge/filter and manual, single, batch type controls/payloads/success labels");

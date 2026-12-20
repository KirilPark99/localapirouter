import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
try {
  const { csvRows, replayLog } = await server.ssrLoadModule('/src/utils/requestLogTelemetry.ts');
  const { copyText } = await server.ssrLoadModule('/src/utils/clipboard.ts');
  assert.equal(csvRows([['Test "quoted" provider', 'line\n#2'], ['a,b', '']]), '"Test ""quoted"" provider","line\n#2"\r\n"a,b",""');
  assert.deepEqual(replayLog({ mode: 'TTS', requested_model: 'demo/speech', metadata_json: { response_format: 'mp3' } }), { model: 'demo/speech', mode: 'tts', prompt: '', format: 'mp3' });
  assert.equal(replayLog({ mode: 'AUDIO', requested_model: 'demo/stt' }).mode, 'audio');
  assert.equal(replayLog({ mode: 'JEV', requested_model: 'demo/jev' }), null);
  const clipboard = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (text) => assert.equal(text, 'test') } } });
    assert.equal(await copyText('test'), true);
    assert.equal(await copyText('other'), false);
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
    assert.equal(await copyText('test'), false);
  } finally {
    if (clipboard) Object.defineProperty(globalThis, 'navigator', clipboard);
    else delete globalThis.navigator;
  }
  console.log('PASS: CSV escaping, replay mode and rejected clipboard.');
} finally {
  await server.close();
}

export const speechExample = `curl "{{origin}}/v1/audio/speech" \\
  -H "Authorization: Bearer <ROUTER_API_KEY>" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"<TTS_MODEL_ID>","input":"Hello!","response_format":"mp3"}' \\
  -o speech.mp3`;

export const transcriptionExample = `curl "{{origin}}/v1/audio/transcriptions" \\
  -H "Authorization: Bearer <ROUTER_API_KEY>" \\
  -F "model=<STT_MODEL_ID>" \\
  -F "file=@speech.mp3"`;

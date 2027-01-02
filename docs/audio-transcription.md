# Audio transcription and speech generation

Use `model_type: "audio"` for transcription. Model discovery recognizes Whisper models. You can also assign the type on the Models page individually or in a batch.

Set `ROUTER_API_KEY` privately and use the origin of your installation. Confirm that the selected model is visible to your key with `GET /v1/models`. Both examples make real provider requests.

## Transcribe a file

```bash
export ROUTER_URL=http://127.0.0.1:8000
curl --fail-with-body "$ROUTER_URL/v1/audio/transcriptions" \
  -H "Authorization: Bearer $ROUTER_API_KEY" \
  -F model=groq/whisper-large-v3-turbo \
  -F file=@speech.mp3 \
  -F language=ru \
  -F response_format=json
```

`/api/v1/audio/transcriptions` is equivalent. Authentication, key permissions, request quotas, credential RPM/concurrency, configured proxies and safety processing are retained. Audio bytes are neither passed through chat compression nor stored in request logs. Responses support `json`, `text`, and `verbose_json`; repeated `timestamp_granularities[]=word/segment` require `verbose_json`. Language is optional (automatic detection).

The Playground Audio mode uploads a file and displays the transcript. This implementation supports direct models and files up to 25 MB; no recording, URL fetching, chunking, audio translation or routing-profile composition. Unsupported providers/models fail locally. Ambiguous paid submissions (read/write timeout, malformed successful response, upstream 5xx) are never automatically replayed.

STT billing uses audio duration, not text tokens. Existing token TPM and token/USD period quotas therefore fail closed for audio instead of silently bypassing budgets; request-count quotas work. Logs identify mode `AUDIO`, response format, file byte count, duration when supplied and unknown cost (no fabricated token price). Configure an unrestricted or request-count-limited key for STT until audio-duration budgets are added.

## Generate speech

Choose a direct speech model (`model_type: "tts"`) in the Playground or replace `<TTS_MODEL_ID>` below. The speech API accepts JSON and returns audio bytes. Supported voices, formats, speed and instructions depend on the provider.

```bash
curl --fail "$ROUTER_URL/v1/audio/speech" \
  -H "Authorization: Bearer $ROUTER_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"model":"<TTS_MODEL_ID>","input":"Hello","response_format":"mp3"}' \
  -o speech.mp3
```

The equivalent path under the API prefix is `POST /api/v1/audio/speech`. The request schema accepts `voice`, `instructions`, `response_format` (`mp3`, `wav`, `pcm`, `opus`, `aac`, `flac`) and `speed` (0.25–4).

## Regression check

Run this in a secrets-free checkout with a scratch database.

```bash
cd backend
.venv/bin/python -m pytest tests/test_audio_transcription.py tests/test_audio_speech.py -q
```

Reference contract: https://console.groq.com/docs/speech-to-text

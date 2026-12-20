"""Pure speech contract shared by inference and MCP, without Settings or database imports."""
import re
from typing import ClassVar, Literal

from pydantic import BaseModel, Field, model_validator

SPEECH_ENDPOINT = '/audio/speech'
MAX_SPEECH_BYTES = 25_000_000
SPEECH_MEDIA_TYPES = {'mp3': 'audio/mpeg', 'wav': 'audio/wav', 'pcm': 'audio/pcm',
                      'opus': 'audio/ogg', 'aac': 'audio/aac', 'flac': 'audio/flac'}


def is_speech_model(model_id, endpoints=()):
    native = model_id.rsplit('/', 1)[-1].lower().split(':', 1)[0]
    return bool(re.search(r'(?:^|[-_])tts(?:$|[-_])', native)) or any(
        endpoint.rstrip('/').endswith(SPEECH_ENDPOINT) for endpoint in endpoints or ())


def speech_metadata(capabilities):
    return {**(capabilities or {}), **dict.fromkeys(('chat', 'streaming', 'tools', 'vision', 'audio_input',
        'embeddings', 'structured_output', 'reasoning', 'transcription'), False),
        'audio_output': True, 'text_to_speech': True}


class SpeechRequest(BaseModel):
    model_config = {'extra': 'forbid'}
    is_audio_speech: ClassVar[bool] = True
    model: str = Field(min_length=1, max_length=150)
    input: str = Field(min_length=1, max_length=4096)
    voice: str | None = Field(default=None, min_length=1, max_length=128)
    instructions: str | None = Field(default=None, max_length=2048)
    response_format: Literal['mp3', 'wav', 'pcm', 'opus', 'aac', 'flac'] = 'mp3'
    speed: float = Field(default=1, ge=0.25, le=4, allow_inf_nan=False)

    @model_validator(mode='after')
    def validate_text(self):
        if not self.model.strip() or not self.input.strip() or self.voice is not None and not self.voice.strip():
            raise ValueError('Model, input and voice must not be blank')
        self.model = self.model.strip()
        return self


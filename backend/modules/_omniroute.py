"""Chat modules adapted from OmniRoute 3.8.56 (MIT, see LICENSE.omniroute)."""
from pathlib import Path

from app.adapters.base import DiscoveredModelData
from app.core.errors import normalize_upstream_error
from app.modules.base import ModuleManifest
from app.modules.responses import invalid


def catalog(handler: str) -> dict[str, DiscoveredModelData]:
    manifest = ModuleManifest.model_validate_json(Path(handler).with_name("manifest.json").read_bytes())
    return {m.id: DiscoveredModelData(provider_model_id=m.id, display_name=m.name,
                                      context_length=m.context_length, max_output_tokens=m.max_output_tokens,
                                      capabilities=m.capabilities) for m in manifest.default_models}


def model_id(request, ctx, provider: str) -> str:
    request.reject_unknown_parameters(provider)
    if not request.messages or request.n not in (None, 1):
        invalid(f"{provider}: ожидаются messages и n=1")
    model = (ctx.model_id or request.model).removeprefix(provider + "/")
    if not model or not model.isprintable():
        invalid(f"{provider}: не указана модель")
    return model


def varint(value: int) -> bytes:
    data = bytearray()
    while value >= 128:
        data.append(128 | (value & 127))
        value >>= 7
    data.append(value)
    return bytes(data)


def check_status(response, provider: str):
    if not response.is_success:
        status = response.status_code
        raise normalize_upstream_error(status_code=status if status >= 400 else 502,
                                       response_body=f"{provider}: HTTP {status}")

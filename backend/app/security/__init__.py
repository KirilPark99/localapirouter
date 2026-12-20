from importlib import import_module
from app.security.base import BaseGuardrail, GuardrailContext, GuardrailResult

# Pure helpers must not load application Settings or create a database engine.
_LAZY = {
    "PromptInjectionGuardrail": "prompt_injection",
    "CredentialMaskerGuardrail": "credential_masker",
    "redact_credentials": "credential_masker",
    "GuardrailRegistry": "registry",
}


def __getattr__(name):
    if name not in _LAZY:
        raise AttributeError(name)
    value = getattr(import_module(f"{__name__}.{_LAZY[name]}"), name)
    globals()[name] = value
    return value

__all__ = [
    "BaseGuardrail",
    "GuardrailContext",
    "GuardrailResult",
    "PromptInjectionGuardrail",
    "CredentialMaskerGuardrail",
    "redact_credentials",
    "GuardrailRegistry",
]

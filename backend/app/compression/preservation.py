import re
import uuid
from itertools import count
from typing import List, Tuple

class PreservedBlock:
    def __init__(self, placeholder: str, content: str, kind: str):
        self.placeholder = placeholder
        self.content = content
        self.kind = kind

class PreservationGuards:
    """
    Guards structured content (code blocks, inline code, math formulas, URLs)
    from being corrupted by prose or lossy compression stages.
    Replaces protected constructs with unalterable sentinel placeholders,
    allowing stages to operate on the surrounding text, and restores them verbatim.
    """

    FENCED_CODE_RE = re.compile(r'(```[\s\S]*?```)', re.MULTILINE)
    INLINE_CODE_RE = re.compile(r'(`[^`\n]+`)')
    MATH_BLOCK_RE = re.compile(r'(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\])', re.MULTILINE)
    INLINE_MATH_RE = re.compile(r'(?<!\$)\$(?!\s)([^\n\$]+?)(?<!\s)\$(?!\$)')
    QUOTED_RE = re.compile(r"\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\])*'")
    URL_RE = re.compile(r'(https?://[^\s<>"\'\)]+)')

    @classmethod
    def extract(cls, text: str) -> Tuple[str, List[PreservedBlock]]:
        if not text:
            return text, []

        blocks: dict[str, PreservedBlock] = {}
        prefix = f"\0__PRESERVE_{uuid.uuid4().hex[:8]}_"
        while prefix in text:
            prefix += '_'
        marker = re.compile(prefix + r"\d+__\0")
        ids = count()

        def protect(match: re.Match) -> str:
            # Fold nested markers into one literal, also used by the lossy-stage checks.
            content = marker.sub(lambda m: blocks.pop(m[0]).content, match[0])
            ph = f"{prefix}{next(ids)}__\0"
            blocks[ph] = PreservedBlock(ph, content, kind)
            return ph

        for pattern, kind in ((cls.FENCED_CODE_RE, "fenced_code"), (cls.MATH_BLOCK_RE, "math"),
                              (cls.INLINE_CODE_RE, "inline_code"), (cls.INLINE_MATH_RE, "math"),
                              (cls.QUOTED_RE, "inline_code"), (cls.URL_RE, "url")):
            text = pattern.sub(protect, text)
        return text, list(blocks.values())

    @classmethod
    def transform_unprotected(cls, text, transform):
        masked, blocks = cls.extract(text)
        placeholders = {b.placeholder for b in blocks}
        parts = re.split('(' + '|'.join(re.escape(p) for p in placeholders) + ')', masked) if placeholders else [masked]
        return cls.restore(''.join(part if part in placeholders else transform(part) for part in parts), blocks)

    @classmethod
    def restore(cls, text: str, blocks: List[PreservedBlock]) -> str:
        if not blocks:
            return text
        if any(text.count(b.placeholder) != 1 for b in blocks):
            raise ValueError("Protected content was removed or duplicated")

        res = text
        for b in reversed(blocks):
            res = res.replace(b.placeholder, b.content)
        return res

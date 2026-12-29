from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import AppSetting, DiscoveredModel, Provider, RoutingProfile
from app.schemas.chat import ChatMessage


class PromptProfile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    slug: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]*$", max_length=93)
    target: str = Field(min_length=1, max_length=200)
    role: Literal["system", "developer", "user", "assistant"] = "system"
    text: str = Field(min_length=1, max_length=65536)

    def apply(self, messages: list[ChatMessage]) -> None:
        # Inspect the original history, before compression or fallback attempts.
        instructions = ("system", "developer")
        for message in messages:
            if message.role == "assistant":
                return
            if message.role == self.role or (self.role in instructions and message.role in instructions):
                content = message.content
                if isinstance(content, list):
                    if any(isinstance(part.get("text"), str) and part["text"].strip() == self.text for part in content):
                        return
                elif content and content.strip() == self.text:
                    return
        index = 0
        if self.role != "system":
            while index < len(messages) and messages[index].role in instructions:
                index += 1
        messages.insert(index, ChatMessage(role=self.role, content=self.text))


async def prompt_targets(db: AsyncSession) -> dict[str, str]:
    # The catalog needs the target for authorization, never the prompt text.
    rows = await db.execute(select(AppSetting.key, AppSetting.value_json["target"].as_string())
                            .where(AppSetting.key.startswith("prompt/")).order_by(AppSetting.key))
    return dict(rows.all())


async def target_available(db: AsyncSession, target: str) -> bool:
    if target.startswith("route/"):
        query = select(RoutingProfile.id).where(
            RoutingProfile.slug == target.removeprefix("route/"), RoutingProfile.enabled)
    elif target.startswith(("prompt/", "fusion/", "judge/", "smart/")):
        return False
    else:
        query = select(DiscoveredModel.id).where(
            DiscoveredModel.canonical_slug == target, DiscoveredModel.model_type == "openai",
            DiscoveredModel.enabled, DiscoveredModel.available, DiscoveredModel.is_visible,
            DiscoveredModel.provider.has(Provider.enabled))
    return await db.scalar(query.limit(1)) is not None

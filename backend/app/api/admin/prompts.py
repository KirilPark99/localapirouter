from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_admin
from app.core.database import get_db
from app.models.entities import AppSetting
from app.services.prompts import PromptProfile, prompt_targets, target_available

router = APIRouter(prefix="/prompts", tags=["Admin Prompts"], dependencies=[Depends(get_current_admin)])
Db = Annotated[AsyncSession, Depends(get_db)]


async def _setting(slug: str, db: Db) -> AppSetting:
    row = await db.scalar(select(AppSetting).where(AppSetting.key == f"prompt/{slug}"))
    if row is None:
        raise HTTPException(404, "Prompt profile not found")
    return row


@router.get("")
async def list_prompts(db: Db) -> list[dict[str, str]]:
    return [{"slug": key.removeprefix("prompt/"), "target": target}
            for key, target in (await prompt_targets(db)).items()]


@router.get("/{slug}")
async def get_prompt(row: Annotated[AppSetting, Depends(_setting)]) -> PromptProfile:
    return PromptProfile.model_validate(row.value_json)


async def _validated(data: PromptProfile, db: Db) -> PromptProfile:
    if not await target_available(db, data.target):
        raise HTTPException(422, "Select an available chat model or routing profile")
    return data


@router.post("", status_code=201)
async def create_prompt(data: Annotated[PromptProfile, Depends(_validated)], db: Db) -> PromptProfile:
    db.add(AppSetting(key=f"prompt/{data.slug}", value_json=data.model_dump()))
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, "Prompt profile already exists") from exc
    return data


@router.put("/{slug}")
async def update_prompt(slug: str, data: Annotated[PromptProfile, Depends(_validated)], db: Db) -> PromptProfile:
    if slug != data.slug:
        raise HTTPException(422, "Prompt slug cannot be changed")
    row = await _setting(slug, db)
    row.value_json = data.model_dump()
    await db.commit()
    return data


@router.delete("/{slug}")
async def delete_prompt(row: Annotated[AppSetting, Depends(_setting)], db: Db) -> dict[str, str]:
    await db.delete(row)
    await db.commit()
    return {"message": "Prompt profile deleted"}

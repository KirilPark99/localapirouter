"""Lifespan auto-migration on legacy SQLite and create_all schemas."""
import sqlite3
from pathlib import Path

import pytest
from fastapi import FastAPI

from app.core import database as db_module
from app.core.config import settings
from app.core.database import ensure_schema_current


@pytest.mark.asyncio
async def test_lifespan_automigrates_stale_alembic_database(tmp_path, monkeypatch):
    from sqlalchemy import create_engine
    from alembic import command
    from alembic.config import Config

    target = tmp_path / "legacy.db"
    original = settings.DATABASE_URL
    settings.DATABASE_URL = f"sqlite+aiosqlite:///{target}"
    try:
        import asyncio
        cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        await asyncio.to_thread(command.upgrade, cfg, "q0r1s2t3u4v5")
        # Put a model in legacy state with credential ownership and temperature present (create_all drift)
        conn = sqlite3.connect(target)
        conn.execute("PRAGMA table_info(discovered_models)")
        conn.execute("INSERT INTO providers (name,slug,adapter_type,base_url,enabled,auth_type,auth_header,extra_headers,configuration,models_endpoint,chat_endpoint,created_at,updated_at) VALUES ('legacy','legacy','openai','https://fixture.invalid',1,'bearer','Authorization','{}','{}','/models','/chat','2026-01-01','2026-01-01')")
        conn.execute("INSERT INTO provider_credentials (provider_id,name,encrypted_api_key,key_fingerprint,masked_key,enabled,status,consecutive_failures,priority,weight,metadata_json,quota_rules,created_at,updated_at) VALUES (1,'k','enc','fp','mask',1,'HEALTHY',0,1,1,'{}','[]','2026-01-01','2026-01-01')")
        conn.commit()
        conn.close()

        # Point AsyncSessionLocal at this temp DB for lifespan
        from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
        engine = create_async_engine(settings.DATABASE_URL)
        session_local = async_sessionmaker(bind=engine, expire_on_commit=False)
        monkeypatch.setattr(db_module, "AsyncSessionLocal", session_local)
        import app.main as main_module
        monkeypatch.setattr(main_module, "AsyncSessionLocal", session_local)
        # Skip guardrail/admin seed specifics? keep real ones on migrated schema.
        app = FastAPI(lifespan=main_module.lifespan)
        async with app.router.lifespan_context(app):
            pass
        await engine.dispose()

        conn = sqlite3.connect(target)
        assert conn.execute("select version_num from alembic_version").fetchone()[0] == "t3u4v5w6x7y8"
        cols = {r[1] for r in conn.execute("PRAGMA table_info(provider_credentials)")}
        assert {"temperature", "quota_project", "last_generation_at", "catalog_checked_at"} <= (cols | {r[1] for r in conn.execute("PRAGMA table_info(discovered_models)")})
        assert conn.execute("select count(*) from circuit_breaker_limits").fetchone() == (0,)
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        conn.close()
        backups = list(tmp_path.glob("legacy.db.q0r1s2t3u4v5.bak-*"))
        assert len(backups) == 1  # backup was created before migrating
    finally:
        settings.DATABASE_URL = original


@pytest.mark.asyncio
async def test_unstamped_create_all_database_is_stamped_and_migrated(tmp_path, monkeypatch):
    from sqlalchemy.ext.asyncio import create_async_engine
    target = tmp_path / "fresh_create_all.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{target}")
    from app.core.database import Base
    import app.models.entities  # noqa: F401
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()

    original = settings.DATABASE_URL
    settings.DATABASE_URL = f"sqlite+aiosqlite:///{target}"
    try:
        await ensure_schema_current()
        await ensure_schema_current()  # idempotent second call
    finally:
        settings.DATABASE_URL = original
    conn = sqlite3.connect(target)
    assert conn.execute("select version_num from alembic_version").fetchone()[0] == "t3u4v5w6x7y8"
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    conn.close()

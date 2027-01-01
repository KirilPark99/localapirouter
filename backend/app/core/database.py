import asyncio
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator
from anyio import CancelScope
from sqlalchemy import DateTime, event
from sqlalchemy.engine import Engine
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.pool import NullPool
from app.core.config import settings

logger = logging.getLogger(__name__)

engine = create_async_engine(
    settings.DATABASE_URL,
    echo=settings.DEBUG,
    future=True,
    poolclass=NullPool if "sqlite" in settings.DATABASE_URL else None,
    # SQLite requires check_same_thread=False for async connection sharing
    connect_args={"check_same_thread": False} if "sqlite" in settings.DATABASE_URL else {},
)

if "sqlite" in settings.DATABASE_URL:
    @event.listens_for(engine.sync_engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)

class Base(DeclarativeBase):
    pass

class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


def _sqlite_path(url: str) -> Path | None:
    if not url.startswith("sqlite"):
        return None
    raw = url.split("///", 1)[-1]
    if not raw or raw == ":memory:":
        return None
    return Path(raw).expanduser().resolve()


def _migrate_sqlite_sync(db_path: Path) -> None:
    import fcntl
    import logging.config
    import sqlite3
    from alembic import command
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    cfg = Config(str(Path(__file__).resolve().parents[2] / "alembic.ini"))
    head = ScriptDirectory.from_config(cfg).get_current_head()

    def current_version():
        with sqlite3.connect(db_path, timeout=30) as conn:
            tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if "alembic_version" not in tables:
                return None, tables
            row = conn.execute("SELECT version_num FROM alembic_version").fetchone()
            return (row[0] if row else None), tables

    lock_path = db_path.with_name(db_path.name + ".migrate.lock")
    with open(lock_path, "a") as lock_file:
        fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
        try:
            version, tables = current_version()
            if version == head:
                return

            if version is None and tables:
                # Schema created by Base.metadata.create_all or an older unstamped DB: run tail migrations
                # from q0r1s2t3u4v5 onward (all four are guarded by inspector checks).
                command.stamp(cfg, "p9q0r1s2t3u4")

            # Real pre-head database: take a consistent SQLite backup before altering schema.
            if version is not None:
                stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
                backup_path = db_path.with_name(f"{db_path.name}.{version}.bak-{stamp}")
                with sqlite3.connect(db_path) as src, sqlite3.connect(backup_path) as dst:
                    src.backup(dst)
                logger.info("Backed up SQLite database before migration to %s", backup_path)

            # Alembic's fileConfig disables unrelated loggers; keep uvicorn/app loggers alive.
            disabled = {name: lg.disabled for name, lg in logging.Logger.manager.loggerDict.items()
                        if isinstance(lg, logging.Logger)}
            try:
                command.upgrade(cfg, "head")
            finally:
                for name, was_disabled in disabled.items():
                    lg = logging.Logger.manager.loggerDict.get(name)
                    if isinstance(lg, logging.Logger):
                        lg.disabled = was_disabled
        finally:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)


async def ensure_schema_current() -> None:
    """Bring SQLite schema to Alembic head before any lifespan DB queries run."""
    db_path = _sqlite_path(settings.DATABASE_URL)
    if db_path is None or os.getenv("MYAIROUTER_AUTO_MIGRATE", "1").lower() in ("0", "false", "no"):
        return
    await asyncio.to_thread(_migrate_sqlite_sync, db_path)


async def finish_db_cleanup(coro) -> None:
    """Drain cleanup before propagating cancellation, even on repeated disconnects."""
    task = asyncio.create_task(coro)
    cancelled = None
    with CancelScope(shield=True):  # AnyIO re-cancels every checkpoint; Task.cancel() can still interrupt.
        while not task.done():
            try:
                await asyncio.wait((task,))  # Cancelling the waiter never cancels the DB operation.
            except asyncio.CancelledError as exc:
                cancelled = exc
    if cancelled is not None:
        raise cancelled from task.exception()
    task.result()


async def _safe_close_session(session: AsyncSession) -> None:
    try:
        await finish_db_cleanup(session.close())
    except Exception as exc:
        logger.error("Session close failed: %s", type(exc).__name__)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    session = AsyncSessionLocal()
    try:
        yield session
    except Exception:
        try:
            await finish_db_cleanup(session.rollback())
        except Exception as exc:
            logger.error("Session rollback failed: %s", type(exc).__name__)
        raise
    finally:
        await _safe_close_session(session)

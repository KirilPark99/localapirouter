import asyncio
import logging
from datetime import datetime, timezone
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

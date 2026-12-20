"""Reconcile discovered-model temperature on fresh and existing databases."""
from alembic import op
import sqlalchemy as sa

revision = "r1s2t3u4v5w6"
down_revision = "q0r1s2t3u4v5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = sa.inspect(op.get_bind()).get_columns("discovered_models")
    if not any(column["name"] == "temperature" for column in columns):
        op.add_column("discovered_models", sa.Column("temperature", sa.Float(), nullable=True))


def downgrade() -> None:
    # Older application versions already use this column; preserve existing settings.
    pass
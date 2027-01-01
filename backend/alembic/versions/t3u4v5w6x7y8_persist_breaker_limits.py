"""Persist active circuit breaker limits and generation timestamps."""
from alembic import op
import sqlalchemy as sa

revision = "t3u4v5w6x7y8"
down_revision = "s2t3u4v5w6x7"
branch_labels = depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if "circuit_breaker_limits" not in inspector.get_table_names():
        op.create_table("circuit_breaker_limits",
            sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
            sa.Column("kind", sa.String(24), nullable=False),
            sa.Column("owner", sa.String(200), nullable=False),
            sa.Column("model", sa.String(200), nullable=False),
            sa.Column("until", sa.DateTime(timezone=True), nullable=False),
            sa.Column("reason", sa.String(64)),
            sa.Column("source", sa.String(24), nullable=False, server_default="runtime"),
            sa.UniqueConstraint("kind", "owner", "model", name="uq_cb_limit_key"))
    cred_cols = {c["name"] for c in inspector.get_columns("provider_credentials")}
    if "quota_project" not in cred_cols:
        op.add_column("provider_credentials", sa.Column("quota_project", sa.String(200)))
    if "last_generation_at" not in cred_cols:
        op.add_column("provider_credentials", sa.Column("last_generation_at", sa.DateTime(timezone=True)))


def downgrade():
    op.drop_column("provider_credentials", "last_generation_at")
    op.drop_column("provider_credentials", "quota_project")
    op.drop_table("circuit_breaker_limits")

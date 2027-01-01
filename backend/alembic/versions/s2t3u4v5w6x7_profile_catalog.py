"""Keep shared model IDs independent of the first discovering credential."""
from alembic import op
import sqlalchemy as sa

revision = "s2t3u4v5w6x7"
down_revision = "r1s2t3u4v5w6"
branch_labels = depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    cred_cols = {c["name"] for c in inspector.get_columns("provider_credentials")}
    for name in ("catalog_checked_at", "catalog_complete_at"):
        if name not in cred_cols:
            op.add_column("provider_credentials", sa.Column(name, sa.DateTime(timezone=True)))
    if "credential_model_access" not in inspector.get_table_names():
        op.create_table("credential_model_access",
            sa.Column("credential_id", sa.Integer, sa.ForeignKey("provider_credentials.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("model_id", sa.Integer, sa.ForeignKey("discovered_models.id", ondelete="CASCADE"), primary_key=True, index=True),
            sa.Column("allowed", sa.Boolean),
            sa.Column("source", sa.String(32), nullable=False, server_default="unknown"),
            sa.Column("checked_at", sa.DateTime(timezone=True)),
            sa.Column("probes", sa.JSON, nullable=False, server_default=sa.text("'{}'")))
    # Legacy ownership is not proof of access. Keep the models and every route FK.
    op.execute("UPDATE discovered_models SET credential_id=NULL WHERE credential_id IS NOT NULL")


def downgrade():
    op.drop_table("credential_model_access")
    for name in ("catalog_checked_at", "catalog_complete_at"):
        op.drop_column("provider_credentials", name)

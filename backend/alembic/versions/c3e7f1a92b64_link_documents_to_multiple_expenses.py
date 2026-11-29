"""Link documents to multiple expenses.

Revision ID: c3e7f1a92b64
Revises: 59ab6393383a
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c3e7f1a92b64"
down_revision: Union[str, Sequence[str], None] = "59ab6393383a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add the new nullable relationship first. Existing manually-created
    # expenses will keep document_id=NULL.
    op.add_column(
        "expenses",
        sa.Column("document_id", sa.Integer(), nullable=True),
    )

    # Preserve every existing document -> expense association.
    op.execute(
        sa.text(
            """
            UPDATE expenses
            SET document_id = documents.id
            FROM documents
            WHERE documents.expense_id = expenses.id
            """
        )
    )

    op.create_foreign_key(
        "fk_expenses_document_id_documents",
        "expenses",
        "documents",
        ["document_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_index(
        "ix_expenses_document_id",
        "expenses",
        ["document_id"],
        unique=False,
    )

    op.drop_constraint(
        "uq_documents_expense_id",
        "documents",
        type_="unique",
    )

    op.drop_constraint(
        "documents_expense_id_fkey",
        "documents",
        type_="foreignkey",
    )

    op.drop_column("documents", "expense_id")


def downgrade() -> None:
    # A document may now have multiple expenses. Downgrade cannot preserve
    # all those relationships in the old one-to-one structure.
    # Refuse to downgrade rather than silently discard associations.
    connection = op.get_bind()

    multiple_expenses = connection.execute(
        sa.text(
            """
            SELECT document_id
            FROM expenses
            WHERE document_id IS NOT NULL
            GROUP BY document_id
            HAVING COUNT(*) > 1
            LIMIT 1
            """
        )
    ).first()

    if multiple_expenses:
        raise RuntimeError(
            "Cannot downgrade: at least one document has multiple expenses."
        )

    op.add_column(
        "documents",
        sa.Column("expense_id", sa.Integer(), nullable=True),
    )

    op.create_foreign_key(
        "documents_expense_id_fkey",
        "documents",
        "expenses",
        ["expense_id"],
        ["id"],
    )

    op.create_unique_constraint(
        "uq_documents_expense_id",
        "documents",
        ["expense_id"],
    )

    op.execute(
        sa.text(
            """
            UPDATE documents
            SET expense_id = expenses.id
            FROM expenses
            WHERE expenses.document_id = documents.id
            """
        )
    )

    op.drop_index("ix_expenses_document_id", table_name="expenses")

    op.drop_constraint(
        "fk_expenses_document_id_documents",
        "expenses",
        type_="foreignkey",
    )

    op.drop_column("expenses", "document_id")
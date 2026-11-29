
import logging
from datetime import datetime, timezone

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.document import Document, DocumentStatus
from app.services.ai_service import extract_invoice_data
from app.services.document_ocr import extract_document_text
from app.services.document_storage import document_storage

logger = logging.getLogger(__name__)

MANUAL_REVIEW_MESSAGE = (
    "The document text was extracted, but no reliable invoice details "
    "could be identified. Please review the original document and enter "
    "the invoice details manually."
)

EXTRACTION_FAILURE_MESSAGE = (
    "Text was extracted, but invoice data extraction could not be "
    "completed. Please review the document and enter the invoice "
    "details manually."
)


def has_useful_invoice_data(invoice_data: dict) -> bool:
    """Return whether extraction identified at least one useful invoice field."""

    scalar_fields = (
        "vendor",
        "invoice_number",
        "invoice_date",
        "due_date",
        "description",
        "subtotal",
        "tax_amount",
        "total_amount",
        "currency",
    )

    for field in scalar_fields:
        value = invoice_data.get(field)

        if value is not None and str(value).strip():
            return True

    line_items = invoice_data.get("line_items") or []

    return any(
        isinstance(item, dict)
        and (
            bool(str(item.get("description") or "").strip())
            or item.get("amount") is not None
        )
        for item in line_items
    )


def process_document(document_id: int) -> None:
    """Process an uploaded document without resurrecting deleted records."""

    db = SessionLocal()

    try:
        document = db.scalar(
            select(Document)
            .where(Document.id == document_id)
            .with_for_update()
        )

        if document is None:
            logger.info("Document %s no longer exists.", document_id)
            return

        if document.status != DocumentStatus.PENDING:
            return

        document.status = DocumentStatus.PROCESSING
        document.error_message = None
        db.commit()

        storage_key = document.storage_key
        content_type = document.content_type

        content = document_storage.read(storage_key)
        extracted_text = extract_document_text(content, content_type)

        if not extracted_text or not extracted_text.strip():
            raise ValueError(
                "No readable text could be extracted from this document."
            )

        document = db.scalar(
            select(Document)
            .where(Document.id == document_id)
            .with_for_update()
        )

        if (
            document is None
            or document.status != DocumentStatus.PROCESSING
        ):
            return

        document.raw_text = extracted_text
        document.extracted_data = None
        db.commit()

        extraction_error = None
        invoice_data = None

        try:
            invoice_result = extract_invoice_data(extracted_text)
            invoice_data = invoice_result.model_dump(mode="json")

            if not has_useful_invoice_data(invoice_data):
                extraction_error = MANUAL_REVIEW_MESSAGE

        except Exception:
            logger.exception(
                "Invoice extraction failed for document %s.",
                document_id,
            )
            extraction_error = EXTRACTION_FAILURE_MESSAGE

        document = db.scalar(
            select(Document)
            .where(Document.id == document_id)
            .with_for_update()
        )

        if (
            document is None
            or document.status != DocumentStatus.PROCESSING
        ):
            return

        document.extracted_data = invoice_data
        document.error_message = extraction_error
        document.status = DocumentStatus.REVIEW_REQUIRED
        document.processed_at = datetime.now(timezone.utc)

        db.commit()

        logger.info(
            "Document %s processing completed.",
            document_id,
        )

    except Exception as exc:
        db.rollback()

        logger.exception(
            "Document %s processing failed.",
            document_id,
        )

        document = db.scalar(
            select(Document)
            .where(Document.id == document_id)
            .with_for_update()
        )

        if (
            document is not None
            and document.status == DocumentStatus.PROCESSING
        ):
            document.status = DocumentStatus.FAILED
            document.processed_at = datetime.now(timezone.utc)

            if isinstance(exc, ValueError):
                document.error_message = str(exc)
            else:
                document.error_message = (
                    "Document processing failed. Please try again."
                )

            db.commit()

    finally:
        db.close()

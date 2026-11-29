
import pytest

from app.models.document import Document, DocumentStatus
from app.models.property import Property
from app.models.user import User, UserRole
from app.schemas.document import InvoiceExtractionResult
from app.services import document_worker


def create_document(db, status=DocumentStatus.PENDING):
    owner = User(
        email="document.worker@test.com",
        password_hash="test-hash",
        role=UserRole.OWNER,
    )
    db.add(owner)
    db.flush()

    property_record = Property(
        owner_id=owner.id,
        name="Document Test Property",
        address="10 Test Street",
        city="Sidon",
        country="Lebanon",
    )
    db.add(property_record)
    db.flush()

    document = Document(
        owner_id=owner.id,
        property_id=property_record.id,
        original_filename="invoice.png",
        storage_key="test-invoice.png",
        content_type="image/png",
        file_size=100,
        sha256="a" * 64,
        status=status,
    )

    db.add(document)
    db.commit()
    db.refresh(document)

    return document


def configure_worker(monkeypatch, db):
    monkeypatch.setattr(
        document_worker,
        "SessionLocal",
        lambda: db,
    )

    monkeypatch.setattr(
        document_worker.document_storage,
        "read",
        lambda storage_key: b"fake-image-content",
    )


def test_document_worker_saves_ocr_and_invoice_data(
    db,
    monkeypatch,
):
    document = create_document(db)
    document_id = document.id

    configure_worker(monkeypatch, db)

    fake_text = (
        "INVOICE INV-12345\n"
        "Vendor: ABC Maintenance\n"
        "Total: 250.00 USD"
    )

    fake_result = InvoiceExtractionResult(
        vendor="ABC Maintenance",
        invoice_number="INV-12345",
        total_amount="250.00",
        currency="USD",
    )

    monkeypatch.setattr(
        document_worker,
        "extract_document_text",
        lambda content, content_type: fake_text,
    )

    monkeypatch.setattr(
        document_worker,
        "extract_invoice_data",
        lambda text: fake_result,
    )

    document_worker.process_document(document_id)

    updated = db.get(Document, document_id)

    assert updated.status == DocumentStatus.REVIEW_REQUIRED
    assert updated.raw_text == fake_text
    assert updated.extracted_data["vendor"] == "ABC Maintenance"
    assert updated.extracted_data["invoice_number"] == "INV-12345"
    assert updated.extracted_data["total_amount"] == "250.00"
    assert updated.extracted_data["currency"] == "USD"
    assert updated.processed_at is not None
    assert updated.error_message is None


def test_document_worker_preserves_ocr_when_gemini_fails(
    db,
    monkeypatch,
):
    document = create_document(db)
    document_id = document.id

    configure_worker(monkeypatch, db)

    fake_text = "INVOICE INV-12345 TOTAL 250.00 USD"

    monkeypatch.setattr(
        document_worker,
        "extract_document_text",
        lambda content, content_type: fake_text,
    )

    def fail_extraction(text):
        raise RuntimeError("Gemini unavailable")

    monkeypatch.setattr(
        document_worker,
        "extract_invoice_data",
        fail_extraction,
    )

    document_worker.process_document(document_id)

    updated = db.get(Document, document_id)

    assert updated.status == DocumentStatus.REVIEW_REQUIRED
    assert updated.raw_text == fake_text
    assert updated.extracted_data is None
    assert updated.error_message is not None
    assert "manually" in updated.error_message.lower()
    assert updated.processed_at is not None


def test_document_worker_marks_ocr_failure_as_failed(
    db,
    monkeypatch,
):
    document = create_document(db)
    document_id = document.id

    configure_worker(monkeypatch, db)

    def fail_ocr(content, content_type):
        raise ValueError("No readable text found.")

    monkeypatch.setattr(
        document_worker,
        "extract_document_text",
        fail_ocr,
    )

    document_worker.process_document(document_id)

    updated = db.get(Document, document_id)

    assert updated.status == DocumentStatus.FAILED
    assert updated.error_message == "No readable text found."
    assert updated.processed_at is not None
    assert updated.raw_text is None


def test_document_worker_handles_missing_document(
    db,
    monkeypatch,
):
    configure_worker(monkeypatch, db)

    document_worker.process_document(999999)

    assert db.get(Document, 999999) is None


def test_document_worker_skips_non_pending_document(
    db,
    monkeypatch,
):
    document = create_document(
        db,
        status=DocumentStatus.REVIEW_REQUIRED,
    )
    document_id = document.id

    configure_worker(monkeypatch, db)

    def unexpected_call(*args, **kwargs):
        pytest.fail("A non-pending document must not be processed.")

    monkeypatch.setattr(
        document_worker,
        "extract_document_text",
        unexpected_call,
    )

    monkeypatch.setattr(
        document_worker,
        "extract_invoice_data",
        unexpected_call,
    )

    document_worker.process_document(document_id)

    updated = db.get(Document, document_id)
    assert updated.status == DocumentStatus.REVIEW_REQUIRED


def test_document_worker_handles_empty_valid_extraction(
    db,
    monkeypatch,
):
    document = create_document(db)
    document_id = document.id

    configure_worker(monkeypatch, db)

    fake_text = "Some text was detected, but no invoice details are readable."

    monkeypatch.setattr(
        document_worker,
        "extract_document_text",
        lambda content, content_type: fake_text,
    )

    monkeypatch.setattr(
        document_worker,
        "extract_invoice_data",
        lambda text: InvoiceExtractionResult(),
    )

    document_worker.process_document(document_id)

    updated = db.get(Document, document_id)

    assert updated.status == DocumentStatus.REVIEW_REQUIRED
    assert updated.raw_text == fake_text
    assert updated.extracted_data is not None
    assert updated.error_message is not None
    assert "manually" in updated.error_message.lower()
    assert updated.processed_at is not None


def test_document_worker_accepts_partial_extraction_without_error(
    db,
    monkeypatch,
):
    document = create_document(db)
    document_id = document.id

    configure_worker(monkeypatch, db)

    fake_text = "Vendor: ABC Maintenance"

    monkeypatch.setattr(
        document_worker,
        "extract_document_text",
        lambda content, content_type: fake_text,
    )

    monkeypatch.setattr(
        document_worker,
        "extract_invoice_data",
        lambda text: InvoiceExtractionResult(
            vendor="ABC Maintenance",
        ),
    )

    document_worker.process_document(document_id)

    updated = db.get(Document, document_id)

    assert updated.status == DocumentStatus.REVIEW_REQUIRED
    assert updated.extracted_data["vendor"] == "ABC Maintenance"
    assert updated.error_message is None

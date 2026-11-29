import hashlib
import logging
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import require_owner
from app.core.config import settings
from app.db.session import get_db
from app.models.document import Document, DocumentStatus
from app.models.expense import Expense
from app.models.user import User
from app.schemas.document import (
    DocumentDetail,
    DocumentRead,
    DocumentRejectRequest,
    DocumentReviewUpdate,
)
from app.services.document_storage import document_storage
from app.services.document_worker import process_document
from app.services.ownership import (
    get_owned_property,
    get_owned_unit,
)

logger = logging.getLogger(__name__)

router = APIRouter()

MAX_FILE_SIZE = settings.max_document_size_mb * 1024 * 1024
MAX_EXPENSE_AMOUNT = Decimal("10000000000")
CENT = Decimal("0.01")

FILE_SIGNATURES = [
    (b"%PDF-", {".pdf"}, "application/pdf"),
    (b"\xff\xd8\xff", {".jpg", ".jpeg"}, "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", {".png"}, "image/png"),
]

def detect_file_type(content: bytes) -> tuple[set[str], str]:
    for signature, suffixes, content_type in FILE_SIGNATURES:
        if content.startswith(signature):
            return suffixes, content_type

    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail="Only valid PDF, JPEG, and PNG documents are supported.",
    )

def get_owned_document(
    db: Session,
    owner_id: int,
    document_id: int,
    *,
    lock: bool = False,
) -> Document:
    statement = select(Document).where(
        Document.id == document_id,
        Document.owner_id == owner_id,
    )

    if lock:
        statement = statement.with_for_update()

    document = db.scalar(statement)

    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    return document

def parse_invoice_date(value) -> date:
    if isinstance(value, date):
        return value

    if isinstance(value, str):
        try:
            return date.fromisoformat(value)
        except ValueError:
            pass

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="A valid invoice date is required before approval.",
    )

def parse_expense_amount(value, index: int) -> Decimal:
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Expense row {index} has an invalid amount.",
        )

    if not amount.is_finite() or amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Expense row {index} must have an amount greater than zero.",
        )

    if amount >= MAX_EXPENSE_AMOUNT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Expense row {index} exceeds the supported amount limit.",
        )

    try:
        if amount.quantize(CENT) != amount:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Expense row {index} cannot have more than two decimal places.",
            )
    except InvalidOperation:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Expense row {index} has invalid monetary precision.",
        )

    return amount

@router.post(
    "/documents/upload",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
)
def upload_document(
    property_id: Annotated[int, Form()],
    file: Annotated[UploadFile, File()],
    background_tasks: BackgroundTasks,
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
    unit_id: Annotated[int | None, Form()] = None,
) -> Document:
    get_owned_property(db, current_owner.id, property_id)

    if unit_id is not None:
        unit = get_owned_unit(db, current_owner.id, unit_id)

        if unit.building.property_id != property_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unit does not belong to this property.",
            )

    content = file.file.read(MAX_FILE_SIZE + 1)

    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded file is empty.",
        )

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {settings.max_document_size_mb} MB limit.",
        )

    allowed_suffixes, detected_content_type = detect_file_type(content)

    original_filename = (
        (file.filename or "")
        .replace("\\", "/")
        .split("/")[-1]
    )

    if not original_filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A filename is required.",
        )

    detected_suffix = Path(original_filename).suffix.lower()

    if detected_suffix not in allowed_suffixes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File extension does not match its actual content.",
        )

    original_filename = original_filename[:255]
    file_hash = hashlib.sha256(content).hexdigest()

    existing_document = db.scalar(
        select(Document).where(
            Document.owner_id == current_owner.id,
            Document.property_id == property_id,
            Document.sha256 == file_hash,
        )
    )

    if existing_document is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This document has already been uploaded for this property.",
        )

    storage_key = document_storage.save(
        content,
        detected_suffix,
    )

    document = Document(
        owner_id=current_owner.id,
        property_id=property_id,
        unit_id=unit_id,
        original_filename=original_filename,
        storage_key=storage_key,
        content_type=detected_content_type,
        file_size=len(content),
        sha256=file_hash,
        status=DocumentStatus.PENDING,
    )

    try:
        db.add(document)
        db.commit()
        db.refresh(document)
    except Exception:
        db.rollback()
        document_storage.delete(storage_key)
        raise

    background_tasks.add_task(
        process_document,
        document.id,
    )

    return document

@router.get(
    "/documents",
    response_model=list[DocumentRead],
)
def list_documents(
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
    property_id: int | None = None,
    document_status: DocumentStatus | None = Query(
        default=None,
        alias="status",
    ),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[Document]:
    statement = select(Document).where(
        Document.owner_id == current_owner.id,
    )

    if property_id is not None:
        statement = statement.where(
            Document.property_id == property_id,
        )

    if document_status is not None:
        statement = statement.where(
            Document.status == document_status,
        )

    statement = (
        statement
        .order_by(Document.created_at.desc())
        .limit(limit)
        .offset(offset)
    )

    return list(db.scalars(statement).all())

@router.get(
    "/documents/{document_id}",
    response_model=DocumentDetail,
)
def get_document(
    document_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
) -> Document:
    return get_owned_document(
        db,
        current_owner.id,
        document_id,
    )

@router.get("/documents/{document_id}/file")
def get_document_file(
    document_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
) -> Response:
    document = get_owned_document(
        db,
        current_owner.id,
        document_id,
    )

    try:
        content = document_storage.read(document.storage_key)
    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The original document file could not be found.",
        )

    filename = quote(document.original_filename)

    return Response(
        content=content,
        media_type=document.content_type,
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{filename}",
            "X-Content-Type-Options": "nosniff",
        },
    )

@router.patch(
    "/documents/{document_id}/review",
    response_model=DocumentDetail,
)
def update_document_review(
    document_id: int,
    payload: DocumentReviewUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
) -> Document:
    document = get_owned_document(
        db,
        current_owner.id,
        document_id,
        lock=True,
    )

    if document.status != DocumentStatus.REVIEW_REQUIRED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only documents awaiting review can be edited.",
        )

    reviewed_data = dict(
        document.reviewed_data or document.extracted_data or {}
    )

    updates = payload.model_dump(
        mode="json",
        exclude_unset=True,
    )

    reviewed_data.update(updates)

    document.reviewed_data = reviewed_data
    document.reviewed_by_user_id = current_owner.id

    try:
        db.commit()
        db.refresh(document)
    except Exception:
        db.rollback()
        raise

    return document

@router.post(
    "/documents/{document_id}/approve",
    response_model=DocumentDetail,
)
def approve_document(
    document_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
) -> Document:
    document = get_owned_document(
        db,
        current_owner.id,
        document_id,
        lock=True,
    )

    # Repeated approval returns the same linked expenses.
    if document.status == DocumentStatus.APPROVED:
        return document

    if document.status != DocumentStatus.REVIEW_REQUIRED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This document is not ready for approval.",
        )

    data = document.reviewed_data or document.extracted_data or {}

    currency = str(data.get("currency") or "").strip().upper()

    if currency != "USD":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "The invoice currency must be explicitly confirmed as USD. "
                "Review the document and set its currency to USD before approval."
            ),
        )

    raw_total = data.get("total_amount")

    if raw_total is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A total invoice amount is required.",
        )

    try:
        invoice_total = Decimal(str(raw_total))
    except (InvalidOperation, ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The invoice total is invalid.",
        )

    if (
        not invoice_total.is_finite()
        or invoice_total <= 0
        or invoice_total >= MAX_EXPENSE_AMOUNT
        or invoice_total.quantize(CENT) != invoice_total
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The invoice total must be a valid positive amount with at most two decimal places.",
        )

    expense_date = parse_invoice_date(
        data.get("invoice_date"),
    )

    line_items = data.get("line_items")

    if not isinstance(line_items, list) or not line_items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add at least one expense row before approval.",
        )

    if len(line_items) > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A document cannot create more than 100 expense rows.",
        )

    expenses_to_create = []
    calculated_total = Decimal("0.00")

    for index, item in enumerate(line_items, start=1):
        if not isinstance(item, dict):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Expense row {index} is invalid.",
            )

        description = str(item.get("description") or "").strip()

        if not description:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Expense row {index} needs a description.",
            )

        category = str(
            item.get("category")
            or item.get("suggested_category")
            or ""
        ).strip()

        if not category:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Choose a category for expense row {index}.",
            )

        if len(category) > 100:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Expense row {index} category cannot exceed 100 characters.",
            )

        amount = parse_expense_amount(
            item.get("amount"),
            index,
        )

        calculated_total += amount

        expenses_to_create.append(
            Expense(
                owner_id=current_owner.id,
                property_id=document.property_id,
                unit_id=document.unit_id,
                document_id=document.id,
                amount=amount,
                category=category,
                expense_date=expense_date,
                description=description,
            )
        )

    if calculated_total != invoice_total:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Expense rows total USD {calculated_total:.2f}, "
                f"but the invoice total is USD {invoice_total:.2f}. "
                "Adjust the rows so their amounts match the invoice total."
            ),
        )

    try:
        db.add_all(expenses_to_create)

        document.status = DocumentStatus.APPROVED
        document.reviewed_by_user_id = current_owner.id
        document.reviewed_at = datetime.now(timezone.utc)

        db.commit()
        db.refresh(document)

    except Exception:
        db.rollback()
        raise

    return document

@router.post(
    "/documents/{document_id}/reject",
    response_model=DocumentDetail,
)
def reject_document(
    document_id: int,
    payload: DocumentRejectRequest,
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
) -> Document:
    document = get_owned_document(
        db,
        current_owner.id,
        document_id,
        lock=True,
    )

    if document.status != DocumentStatus.REVIEW_REQUIRED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only documents awaiting review can be rejected.",
        )

    reviewed_data = dict(
        document.reviewed_data or document.extracted_data or {}
    )

    reviewed_data["rejection_reason"] = payload.reason

    document.reviewed_data = reviewed_data
    document.status = DocumentStatus.REJECTED
    document.reviewed_by_user_id = current_owner.id
    document.reviewed_at = datetime.now(timezone.utc)

    try:
        db.commit()
        db.refresh(document)
    except Exception:
        db.rollback()
        raise

    return document

@router.delete(
    "/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_document(
    document_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_owner: Annotated[User, Depends(require_owner)],
) -> Response:
    document = get_owned_document(
        db,
        current_owner.id,
        document_id,
        lock=True,
    )

    if document.status == DocumentStatus.APPROVED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Approved documents cannot be deleted.",
        )

    storage_key = document.storage_key

    try:
        db.delete(document)
        db.commit()
    except Exception:
        db.rollback()
        raise

    # Delete the physical file only after the database transaction succeeds.
    try:
        document_storage.delete(storage_key)
    except Exception:
        logger.exception(
            "Document %s was deleted from the database, "
            "but its stored file could not be removed.",
            document_id,
        )

    return Response(status_code=status.HTTP_204_NO_CONTENT)
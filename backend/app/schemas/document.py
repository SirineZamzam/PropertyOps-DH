from datetime import date, datetime
from decimal import Decimal, InvalidOperation
import re

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)

from app.models.document import DocumentStatus




def validate_money(value):
    if value is None:
        return None

    try:
        amount = Decimal(str(value).strip().replace(",", ""))
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Invalid monetary amount.")

    if not amount.is_finite():
        raise ValueError("Amount must be a finite number.")

    if amount < 0:
        raise ValueError("Amount must be a non-negative number.")

    if amount >= Decimal("10000000000"):
        raise ValueError("Amount exceeds the supported limit.")

    try:
        if amount.quantize(Decimal("0.01")) != amount:
            raise ValueError(
                "Amount cannot have more than two decimal places."
            )
    except InvalidOperation:
        raise ValueError("Invalid monetary precision.")

    return format(amount, "f")



def validate_optional_text(value):
    if value is None:
        return None

    value = str(value).strip()
    return value or None


def validate_currency(value):
    if value is None:
        return None

    value = str(value).strip().upper()

    if not value:
        return None

    if not re.fullmatch(r"[A-Z]{3}", value):
        raise ValueError("Currency must be a three-letter code.")

    return value


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    unit_id: int | None
    original_filename: str
    content_type: str
    file_size: int
    sha256: str
    status: DocumentStatus
    created_at: datetime


class InvoiceLineItem(BaseModel):
    """One independently billed item extracted from an invoice."""

    description: str = Field(
        min_length=1,
        max_length=1000,
    )
    quantity: str | None = None
    unit_price: str | None = None
    amount: str | None = None
    suggested_category: str | None = Field(
        default=None,
        max_length=100,
    )

    @field_validator(
        "description",
        "suggested_category",
        mode="before",
    )
    @classmethod
    def clean_text(cls, value):
        return validate_optional_text(value)

    @field_validator(
        "quantity",
        "unit_price",
        "amount",
        mode="before",
    )
    @classmethod
    def clean_amounts(cls, value):
        return validate_money(value)


class InvoiceExtractionResult(BaseModel):
    """Invoice-level information plus individually extracted line items."""

    vendor: str | None = Field(default=None, max_length=200)
    invoice_number: str | None = Field(default=None, max_length=100)
    invoice_date: date | None = None
    due_date: date | None = None
    description: str | None = Field(default=None, max_length=1000)

    subtotal: str | None = None
    tax_amount: str | None = None
    total_amount: str | None = None
    currency: str | None = None

    line_items: list[InvoiceLineItem] = Field(
        default_factory=list,
        max_length=100,
    )

    @field_validator(
        "vendor",
        "invoice_number",
        "description",
        mode="before",
    )
    @classmethod
    def clean_text_fields(cls, value):
        return validate_optional_text(value)

    @field_validator(
        "subtotal",
        "tax_amount",
        "total_amount",
        mode="before",
    )
    @classmethod
    def clean_money_fields(cls, value):
        return validate_money(value)

    @field_validator("currency", mode="before")
    @classmethod
    def clean_currency(cls, value):
        return validate_currency(value)


class DocumentDetail(DocumentRead):
    raw_text: str | None
    extracted_data: dict | None
    reviewed_data: dict | None
    error_message: str | None
    expense_ids: list[int] = Field(default_factory=list)
    processed_at: datetime | None
    reviewed_at: datetime | None


class DocumentReviewLineItem(BaseModel):
    description: str = Field(
        min_length=1,
        max_length=1000,
    )
    quantity: str | None = None
    unit_price: str | None = None
    amount: str | None = None
    category: str | None = Field(
        default=None,
        max_length=100,
    )

    @field_validator(
        "description",
        "category",
        mode="before",
    )
    @classmethod
    def clean_text(cls, value):
        return validate_optional_text(value)

    @field_validator(
        "quantity",
        "unit_price",
        "amount",
        mode="before",
    )
    @classmethod
    def clean_amounts(cls, value):
        return validate_money(value)


class DocumentReviewUpdate(BaseModel):
    vendor: str | None = Field(default=None, max_length=200)
    invoice_number: str | None = Field(default=None, max_length=100)
    invoice_date: date | None = None
    due_date: date | None = None
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    subtotal: str | None = None
    tax_amount: str | None = None
    total_amount: str | None = None
    description: str | None = Field(default=None, max_length=1000)

    line_items: list[DocumentReviewLineItem] | None = Field(
        default=None,
        max_length=100,
    )

    @field_validator(
        "vendor",
        "invoice_number",
        "description",
        mode="before",
    )
    @classmethod
    def clean_text(cls, value):
        return validate_optional_text(value)

    @field_validator(
        "subtotal",
        "tax_amount",
        "total_amount",
        mode="before",
    )
    @classmethod
    def clean_money_fields(cls, value):
        return validate_money(value)

    @field_validator("currency", mode="before")
    @classmethod
    def clean_currency(cls, value):
        return validate_currency(value)


class DocumentRejectRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=1000)
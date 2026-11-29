from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.document import Document, DocumentStatus
from app.models.expense import Expense
from app.models.user import User
from app.services.document_storage import document_storage

def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}

def create_owner_and_token(
    client: TestClient,
    email: str,
    password: str = "StrongPass123!",
) -> str:
    registration = client.post(
        "/api/auth/register",
        json={"email": email, "password": password},
    )
    assert registration.status_code in (200, 201)

    login = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200

    return login.json()["access_token"]

def create_property(
    client: TestClient,
    token: str,
    name: str = "Cedar House",
) -> int:
    response = client.post(
        "/api/properties/",
        headers=auth_headers(token),
        json={
            "name": name,
            "address": f"{name} Street",
            "city": "Sidon",
            "country": "Lebanon",
        },
    )
    assert response.status_code == 201
    return response.json()["id"]

def create_document(
    db: Session,
    owner_id: int,
    property_id: int,
    *,
    status: DocumentStatus = DocumentStatus.REVIEW_REQUIRED,
    extracted_data: dict | None = None,
) -> Document:
    document = Document(
        owner_id=owner_id,
        property_id=property_id,
        original_filename="invoice.png",
        storage_key=f"{uuid4().hex}.png",
        content_type="image/png",
        file_size=8,
        sha256=uuid4().hex,
        status=status,
        raw_text="ABC Maintenance invoice. Total USD 195.00.",
        extracted_data=extracted_data or {
            "vendor": "ABC Maintenance",
            "invoice_number": "INV-2026-0050",
            "invoice_date": "2026-11-24",
            "total_amount": "195.00",
            "currency": "USD",
            "description": "Plumbing repair",
            "line_items": [
                {
                    "description": "Pipe replacement",
                    "quantity": "1",
                    "unit_price": "150.00",
                    "amount": "150.00",
                    "suggested_category": "Repairs",
                },
                {
                    "description": "Labor",
                    "quantity": "1",
                    "unit_price": "45.00",
                    "amount": "45.00",
                    "suggested_category": "Maintenance",
                },
            ],
        },
    )

    db.add(document)
    db.commit()
    db.refresh(document)

    return document

def get_owner_id(db: Session, email: str) -> int:
    owner = db.scalar(
        select(User).where(User.email == email)
    )
    assert owner is not None
    return owner.id

def expense_count(db: Session, owner_id: int) -> int:
    return db.scalar(
        select(func.count())
        .select_from(Expense)
        .where(Expense.owner_id == owner_id)
    )

def test_owner_can_list_and_view_own_documents(
    client: TestClient,
    db: Session,
):
    email = "documents.owner@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    headers = auth_headers(token)

    listing = client.get("/api/documents", headers=headers)
    detail = client.get(
        f"/api/documents/{document.id}",
        headers=headers,
    )

    assert listing.status_code == 200
    assert any(item["id"] == document.id for item in listing.json())

    assert detail.status_code == 200
    assert detail.json()["id"] == document.id
    assert detail.json()["raw_text"] == document.raw_text
    assert detail.json()["extracted_data"]["vendor"] == "ABC Maintenance"
    assert detail.json()["expense_ids"] == []

def test_owner_cannot_access_another_owners_document(
    client: TestClient,
    db: Session,
):
    email_a = "documents.owner.a@test.com"
    email_b = "documents.owner.b@test.com"

    token_a = create_owner_and_token(client, email_a)
    token_b = create_owner_and_token(client, email_b)

    property_id = create_property(client, token_a)

    document = create_document(
        db,
        get_owner_id(db, email_a),
        property_id,
    )

    headers_b = auth_headers(token_b)

    detail = client.get(
        f"/api/documents/{document.id}",
        headers=headers_b,
    )
    approval = client.post(
        f"/api/documents/{document.id}/approve",
        headers=headers_b,
    )
    deletion = client.delete(
        f"/api/documents/{document.id}",
        headers=headers_b,
    )

    assert detail.status_code == 404
    assert approval.status_code == 404
    assert deletion.status_code == 404

def test_owner_can_update_document_review(
    client: TestClient,
    db: Session,
):
    email = "documents.review@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    response = client.patch(
        f"/api/documents/{document.id}/review",
        headers=auth_headers(token),
        json={
            "total_amount": "225.50",
            "line_items": [
                {
                    "description": "Pipe replacement",
                    "quantity": "1",
                    "unit_price": "180.00",
                    "amount": "180.00",
                    "category": "Repairs",
                },
                {
                    "description": "Labor",
                    "quantity": "1",
                    "unit_price": "45.50",
                    "amount": "45.50",
                    "category": "Maintenance",
                },
            ],
        },
    )

    assert response.status_code == 200

    reviewed = response.json()["reviewed_data"]

    assert reviewed["total_amount"] == "225.50"
    assert reviewed["vendor"] == "ABC Maintenance"
    assert reviewed["currency"] == "USD"
    assert len(reviewed["line_items"]) == 2
    assert reviewed["line_items"][0]["category"] == "Repairs"

def test_document_cannot_be_approved_without_usd_currency(
    client: TestClient,
    db: Session,
):
    email = "documents.currency@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    review = client.patch(
        f"/api/documents/{document.id}/review",
        headers=auth_headers(token),
        json={"currency": "EUR"},
    )
    assert review.status_code == 200

    approval = client.post(
        f"/api/documents/{document.id}/approve",
        headers=auth_headers(token),
    )

    assert approval.status_code == 400
    assert "USD" in approval.json()["detail"]

    db.refresh(document)
    assert document.status == DocumentStatus.REVIEW_REQUIRED
    assert document.expense_ids == []

def test_document_cannot_be_approved_without_required_fields(
    client: TestClient,
    db: Session,
):
    email = "documents.incomplete@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
        extracted_data={
            "vendor": "ABC Maintenance",
            "currency": "USD",
        },
    )

    response = client.post(
        f"/api/documents/{document.id}/approve",
        headers=auth_headers(token),
    )

    assert response.status_code == 400
    assert "total invoice amount" in response.json()["detail"]

    db.refresh(document)
    assert document.status == DocumentStatus.REVIEW_REQUIRED
    assert document.expense_ids == []

def test_approval_requires_expense_rows_to_match_invoice_total(
    client: TestClient,
    db: Session,
):
    email = "documents.mismatch@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    response = client.patch(
        f"/api/documents/{document.id}/review",
        headers=auth_headers(token),
        json={
            "line_items": [
                {
                    "description": "Pipe replacement",
                    "amount": "150.00",
                    "category": "Repairs",
                },
                {
                    "description": "Labor",
                    "amount": "40.00",
                    "category": "Maintenance",
                },
            ],
        },
    )
    assert response.status_code == 200

    approval = client.post(
        f"/api/documents/{document.id}/approve",
        headers=auth_headers(token),
    )

    assert approval.status_code == 400
    assert "total USD 190.00" in approval.json()["detail"]
    assert expense_count(db, get_owner_id(db, email)) == 0

    db.refresh(document)
    assert document.status == DocumentStatus.REVIEW_REQUIRED

def test_approval_creates_multiple_expenses_and_is_idempotent(
    client: TestClient,
    db: Session,
):
    email = "documents.approval@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)
    owner_id = get_owner_id(db, email)

    document = create_document(
        db,
        owner_id,
        property_id,
    )

    headers = auth_headers(token)

    review = client.patch(
        f"/api/documents/{document.id}/review",
        headers=headers,
        json={
            "currency": "USD",
            "total_amount": "195.00",
            "invoice_date": "2026-11-24",
            "line_items": [
                {
                    "description": "Pipe replacement",
                    "quantity": "1",
                    "unit_price": "150.00",
                    "amount": "150.00",
                    "category": "Repairs",
                },
                {
                    "description": "Labor",
                    "quantity": "1",
                    "unit_price": "45.00",
                    "amount": "45.00",
                    "category": "Maintenance",
                },
            ],
        },
    )
    assert review.status_code == 200

    first_approval = client.post(
        f"/api/documents/{document.id}/approve",
        headers=headers,
    )

    assert first_approval.status_code == 200
    assert first_approval.json()["status"] == "APPROVED"

    expense_ids = first_approval.json()["expense_ids"]
    assert len(expense_ids) == 2

    expenses = list(
        db.scalars(
            select(Expense)
            .where(Expense.document_id == document.id)
            .order_by(Expense.id)
        ).all()
    )

    assert len(expenses) == 2
    assert expenses[0].amount == 150
    assert expenses[0].category == "Repairs"
    assert expenses[0].description == "Pipe replacement"
    assert expenses[1].amount == 45
    assert expenses[1].category == "Maintenance"
    assert expenses[1].description == "Labor"

    assert all(expense.owner_id == owner_id for expense in expenses)
    assert all(expense.property_id == property_id for expense in expenses)

    second_approval = client.post(
        f"/api/documents/{document.id}/approve",
        headers=headers,
    )

    assert second_approval.status_code == 200
    assert second_approval.json()["expense_ids"] == expense_ids
    assert expense_count(db, owner_id) == 2

def test_rejecting_document_does_not_create_expense(
    client: TestClient,
    db: Session,
):
    email = "documents.reject@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)
    owner_id = get_owner_id(db, email)

    document = create_document(
        db,
        owner_id,
        property_id,
    )

    response = client.post(
        f"/api/documents/{document.id}/reject",
        headers=auth_headers(token),
        json={"reason": "Duplicate invoice."},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "REJECTED"
    assert response.json()["reviewed_data"]["rejection_reason"] == (
        "Duplicate invoice."
    )

    db.refresh(document)
    assert document.expense_ids == []
    assert expense_count(db, owner_id) == 0

def test_owner_can_view_original_document_file(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
):
    email = "documents.file@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    original_content = b"test-png-content"

    monkeypatch.setattr(
        document_storage,
        "read",
        lambda storage_key: original_content,
    )

    response = client.get(
        f"/api/documents/{document.id}/file",
        headers=auth_headers(token),
    )

    assert response.status_code == 200
    assert response.content == original_content
    assert response.headers["content-type"] == "image/png"
    assert response.headers["x-content-type-options"] == "nosniff"

def test_owner_can_delete_non_approved_document_and_file(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
):
    email = "documents.delete@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    deleted_keys = []

    monkeypatch.setattr(
        document_storage,
        "delete",
        lambda storage_key: deleted_keys.append(storage_key),
    )

    response = client.delete(
        f"/api/documents/{document.id}",
        headers=auth_headers(token),
    )

    assert response.status_code == 204
    assert db.get(Document, document.id) is None
    assert deleted_keys == [document.storage_key]

def test_owner_cannot_delete_approved_document(
    client: TestClient,
    db: Session,
    monkeypatch: pytest.MonkeyPatch,
):
    email = "documents.delete.approved@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
        status=DocumentStatus.APPROVED,
    )

    deleted_keys = []

    monkeypatch.setattr(
        document_storage,
        "delete",
        lambda storage_key: deleted_keys.append(storage_key),
    )

    response = client.delete(
        f"/api/documents/{document.id}",
        headers=auth_headers(token),
    )

    assert response.status_code == 409
    assert db.get(Document, document.id) is not None
    assert deleted_keys == []


def test_document_cannot_be_approved_without_expense_rows(
    client: TestClient,
    db: Session,
):
    email = "documents.empty.rows@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    review = client.patch(
        f"/api/documents/{document.id}/review",
        headers=auth_headers(token),
        json={"line_items": []},
    )
    assert review.status_code == 200

    approval = client.post(
        f"/api/documents/{document.id}/approve",
        headers=auth_headers(token),
    )

    assert approval.status_code == 400
    assert "at least one expense row" in approval.json()["detail"]

    db.refresh(document)
    assert document.status == DocumentStatus.REVIEW_REQUIRED
    assert document.expense_ids == []

def test_document_cannot_be_approved_with_zero_amount(
    client: TestClient,
    db: Session,
):
    email = "documents.zero.amount@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    review = client.patch(
        f"/api/documents/{document.id}/review",
        headers=auth_headers(token),
        json={
            "line_items": [
                {
                    "description": "Maintenance",
                    "amount": "0.00",
                    "category": "Maintenance",
                },
            ],
        },
    )
    assert review.status_code == 200

    approval = client.post(
        f"/api/documents/{document.id}/approve",
        headers=auth_headers(token),
    )

    assert approval.status_code == 400
    assert "greater than zero" in approval.json()["detail"]

    db.refresh(document)
    assert document.status == DocumentStatus.REVIEW_REQUIRED
    assert document.expense_ids == []

def test_document_review_rejects_more_than_100_expense_rows(
    client: TestClient,
    db: Session,
):
    email = "documents.too.many.rows@test.com"
    token = create_owner_and_token(client, email)
    property_id = create_property(client, token)

    document = create_document(
        db,
        get_owner_id(db, email),
        property_id,
    )

    line_items = [
        {
            "description": f"Expense {index}",
            "amount": "1.00",
            "category": "Maintenance",
        }
        for index in range(101)
    ]

    response = client.patch(
        f"/api/documents/{document.id}/review",
        headers=auth_headers(token),
        json={"line_items": line_items},
    )

    assert response.status_code == 422
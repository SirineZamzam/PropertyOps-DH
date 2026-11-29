
from io import BytesIO

import pymupdf
import pytest
from PIL import Image, ImageDraw, ImageFont

from app.services.document_ocr import (
    extract_document_text,
    extract_text_from_image,
    extract_text_from_pdf,
)


def create_test_image() -> bytes:
    """Create a readable image containing sample invoice text."""
    image = Image.new("RGB", (1800, 600), "white")
    draw = ImageDraw.Draw(image)

    try:
        font = ImageFont.truetype("arial.ttf", 48)
    except OSError:
        font = ImageFont.load_default(size=48)

    draw.text(
        (60, 100),
        "INVOICE 12345 TOTAL AMOUNT 250.00 USD",
        fill="black",
        font=font,
    )

    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def create_text_pdf() -> bytes:
    """Create a PDF with selectable embedded text."""
    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text(
        (72, 100),
        "INVOICE 12345 TOTAL AMOUNT 250.00 USD",
        fontsize=20,
    )

    content = pdf.tobytes()
    pdf.close()
    return content


def create_scanned_pdf() -> bytes:
    """Create a PDF containing an image instead of selectable text."""
    image_content = create_test_image()

    pdf = pymupdf.open()
    page = pdf.new_page(width=900, height=300)
    page.insert_image(page.rect, stream=image_content)

    content = pdf.tobytes()
    pdf.close()
    return content


def test_extract_text_from_image():
    text = extract_text_from_image(create_test_image())

    assert "INVOICE" in text.upper()
    assert "12345" in text
    assert "250.00" in text


def test_extract_text_from_text_pdf():
    text = extract_text_from_pdf(create_text_pdf())

    assert "INVOICE 12345" in text
    assert "250.00 USD" in text


def test_extract_text_from_scanned_pdf():
    text = extract_text_from_pdf(create_scanned_pdf())

    assert "INVOICE" in text.upper()
    assert "12345" in text
    assert "250.00" in text


def test_reject_invalid_image():
    with pytest.raises(ValueError):
        extract_text_from_image(b"not an image")


def test_reject_invalid_pdf():
    with pytest.raises(ValueError):
        extract_text_from_pdf(b"not a PDF")


def test_reject_unsupported_content_type():
    with pytest.raises(ValueError, match="Unsupported"):
        extract_document_text(b"anything", "text/plain")


def test_reject_empty_image_text():
    blank = Image.new("RGB", (500, 300), "white")
    buffer = BytesIO()
    blank.save(buffer, format="PNG")

    with pytest.raises(ValueError, match="No readable text"):
        extract_document_text(buffer.getvalue(), "image/png")

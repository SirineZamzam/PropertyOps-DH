
from io import BytesIO
import shutil
import warnings

import pymupdf
import pytesseract
from pytesseract import TesseractNotFoundError
from PIL import Image, UnidentifiedImageError

from app.core.config import settings


# Prefer the executable explicitly configured in backend/.env.
# Otherwise, discover Tesseract through the system PATH.
pytesseract.pytesseract.tesseract_cmd = (
    settings.tesseract_cmd.strip()
    or shutil.which("tesseract")
    or "tesseract"
)

OCR_LANGUAGES = "eng"
OCR_TIMEOUT_SECONDS = 30

MAX_PDF_PAGES = 20
MAX_IMAGE_PIXELS = 25_000_000
MAX_RENDER_DIMENSION = 3000
MAX_EXTRACTED_TEXT_LENGTH = 100_000
MIN_EMBEDDED_TEXT_LENGTH = 30


def _validate_image_size(image: Image.Image) -> None:
    if image.width * image.height > MAX_IMAGE_PIXELS:
        raise ValueError("Image dimensions are too large to process.")


def _recognize_image(image: Image.Image) -> str:
    _validate_image_size(image)

    image = image.convert("RGB")

    try:
        text = pytesseract.image_to_string(
            image,
            lang=OCR_LANGUAGES,
            config="--psm 6",
            timeout=OCR_TIMEOUT_SECONDS,
        )
    except TesseractNotFoundError as exc:
        raise ValueError(
            "Tesseract OCR is not installed or configured. "
            "Set TESSERACT_CMD to its executable path."
        ) from exc

    return text.strip()


def extract_text_from_image(content: bytes) -> str:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)

            with Image.open(BytesIO(content)) as image:
                image.load()
                return _recognize_image(image)

    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValueError("The uploaded image is too large to process.") from exc
    except UnidentifiedImageError as exc:
        raise ValueError("The uploaded image could not be read.") from exc
    except OSError as exc:
        raise ValueError("The uploaded image could not be processed.") from exc


def _render_page_for_ocr(page: pymupdf.Page) -> Image.Image:
    page_rect = page.rect

    if page_rect.width <= 0 or page_rect.height <= 0:
        raise ValueError("The PDF contains an invalid page size.")

    scale = min(
        2.0,
        MAX_RENDER_DIMENSION / max(page_rect.width, page_rect.height),
    )

    pixmap = page.get_pixmap(
        matrix=pymupdf.Matrix(scale, scale),
        alpha=False,
    )

    if pixmap.width * pixmap.height > MAX_IMAGE_PIXELS:
        raise ValueError("A PDF page is too large to process.")

    return Image.open(BytesIO(pixmap.tobytes("png")))


def extract_text_from_pdf(content: bytes) -> str:
    try:
        pdf = pymupdf.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise ValueError("The uploaded PDF could not be opened.") from exc

    page_texts = []

    with pdf:
        if pdf.needs_pass:
            raise ValueError("Password-protected PDFs are not supported.")

        if pdf.page_count == 0:
            raise ValueError("The PDF contains no pages.")

        if pdf.page_count > MAX_PDF_PAGES:
            raise ValueError(
                f"PDF exceeds the {MAX_PDF_PAGES}-page processing limit."
            )

        for page in pdf:
            text = page.get_text("text").strip()

            if len(text) < MIN_EMBEDDED_TEXT_LENGTH:
                with _render_page_for_ocr(page) as image:
                    text = _recognize_image(image)

            page_texts.append(text)

            if sum(len(item) for item in page_texts) > MAX_EXTRACTED_TEXT_LENGTH:
                raise ValueError("The extracted document text is too long.")

    return "\n\n".join(page_texts).strip()


def extract_document_text(content: bytes, content_type: str) -> str:
    if content_type == "application/pdf":
        text = extract_text_from_pdf(content)

    elif content_type in {"image/jpeg", "image/png"}:
        text = extract_text_from_image(content)

    else:
        raise ValueError("Unsupported document content type.")

    if not text.strip():
        raise ValueError("No readable text could be extracted from this document.")

    if len(text) > MAX_EXTRACTED_TEXT_LENGTH:
        raise ValueError("The extracted document text is too long.")

    return text

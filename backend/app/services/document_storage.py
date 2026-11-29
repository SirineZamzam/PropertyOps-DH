
from pathlib import Path
from uuid import uuid4

import boto3
from botocore.config import Config

from app.core.config import settings


class BaseDocumentStorage:
    """Common interface and validation for document storage."""

    ALLOWED_SUFFIXES = {
        ".pdf",
        ".jpg",
        ".jpeg",
        ".png",
    }

    def _validate_suffix(self, suffix: str) -> str:
        suffix = suffix.lower()

        if suffix not in self.ALLOWED_SUFFIXES:
            raise ValueError("Unsupported document extension.")

        return suffix

    def _validate_storage_key(self, storage_key: str) -> str:
        if (
            not storage_key
            or Path(storage_key).name != storage_key
            or "/" in storage_key
            or "\\" in storage_key
        ):
            raise ValueError("Invalid storage key.")

        suffix = Path(storage_key).suffix.lower()

        if suffix not in self.ALLOWED_SUFFIXES:
            raise ValueError("Unsupported document extension.")

        return storage_key


class LocalDocumentStorage(BaseDocumentStorage):
    """Stores documents on the local filesystem."""

    def __init__(self, storage_dir: Path | None = None) -> None:
        self.storage_dir = (
            storage_dir or settings.document_storage_dir
        ).resolve()

    def save(self, content: bytes, suffix: str) -> str:
        suffix = self._validate_suffix(suffix)

        self.storage_dir.mkdir(parents=True, exist_ok=True)

        storage_key = f"{uuid4().hex}{suffix}"
        file_path = self.storage_dir / storage_key

        try:
            with file_path.open("xb") as file:
                file.write(content)
        except Exception:
            file_path.unlink(missing_ok=True)
            raise

        return storage_key

    def read(self, storage_key: str) -> bytes:
        file_path = self._get_path(storage_key)
        return file_path.read_bytes()

    def delete(self, storage_key: str) -> None:
        file_path = self._get_path(storage_key)
        file_path.unlink(missing_ok=True)

    def _get_path(self, storage_key: str) -> Path:
        self._validate_storage_key(storage_key)

        file_path = (self.storage_dir / storage_key).resolve()

        if file_path.parent != self.storage_dir:
            raise ValueError("Invalid storage path.")

        return file_path


class B2DocumentStorage(BaseDocumentStorage):
    """Stores documents in a private Backblaze B2 bucket using S3."""

    def __init__(
        self,
        bucket_name: str,
        endpoint_url: str,
        key_id: str,
        application_key: str,
        client=None,
    ) -> None:
        if not all(
            [bucket_name, endpoint_url, key_id, application_key]
        ):
            raise ValueError(
                "Backblaze storage configuration is incomplete."
            )

        self.bucket_name = bucket_name

        # Optional client injection makes storage tests independent
        # of real Backblaze credentials and network access.
        self.client = client or boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            aws_access_key_id=key_id,
            aws_secret_access_key=application_key,
            region_name="eu-central-003",
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                retries={"max_attempts": 3, "mode": "standard"},
            ),
        )

    def save(self, content: bytes, suffix: str) -> str:
        suffix = self._validate_suffix(suffix)
        storage_key = f"{uuid4().hex}{suffix}"

        self.client.put_object(
            Bucket=self.bucket_name,
            Key=storage_key,
            Body=content,
        )

        return storage_key

    def read(self, storage_key: str) -> bytes:
        self._validate_storage_key(storage_key)

        response = self.client.get_object(
            Bucket=self.bucket_name,
            Key=storage_key,
        )

        return response["Body"].read()

    def delete(self, storage_key: str) -> None:
        self._validate_storage_key(storage_key)

        self.client.delete_object(
            Bucket=self.bucket_name,
            Key=storage_key,
        )


def create_document_storage():
    backend = settings.document_storage_backend.strip().lower()

    if backend == "local":
        return LocalDocumentStorage()

    if backend == "s3":
        return B2DocumentStorage(
            bucket_name=settings.b2_bucket_name,
            endpoint_url=settings.b2_endpoint_url,
            key_id=settings.b2_key_id,
            application_key=settings.b2_application_key,
        )

    raise ValueError(
        "DOCUMENT_STORAGE_BACKEND must be 'local' or 's3'."
    )


document_storage = create_document_storage()

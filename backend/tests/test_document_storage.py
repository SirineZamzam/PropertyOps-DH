
from io import BytesIO

import pytest

from app.services.document_storage import (
    B2DocumentStorage,
    LocalDocumentStorage,
)


class FakeS3Client:
    def __init__(self):
        self.saved = {}
        self.deleted = []
        self.calls = []

    def put_object(self, **kwargs):
        self.calls.append(("put_object", kwargs))
        self.saved[kwargs["Key"]] = kwargs["Body"]

    def get_object(self, **kwargs):
        self.calls.append(("get_object", kwargs))
        return {
            "Body": BytesIO(self.saved[kwargs["Key"]])
        }

    def delete_object(self, **kwargs):
        self.calls.append(("delete_object", kwargs))
        self.deleted.append(kwargs["Key"])
        self.saved.pop(kwargs["Key"], None)


def make_b2_storage(client):
    return B2DocumentStorage(
        bucket_name="propertyops-documents",
        endpoint_url="https://s3.eu-central-003.backblazeb2.com",
        key_id="test-key-id",
        application_key="test-application-key",
        client=client,
    )


def test_local_storage_saves_reads_and_deletes(tmp_path):
    storage = LocalDocumentStorage(tmp_path)
    content = b"sample invoice content"

    key = storage.save(content, ".pdf")

    assert key.endswith(".pdf")
    assert storage.read(key) == content

    storage.delete(key)

    assert not (tmp_path / key).exists()


def test_local_storage_rejects_unsupported_extension(tmp_path):
    storage = LocalDocumentStorage(tmp_path)

    with pytest.raises(ValueError, match="Unsupported"):
        storage.save(b"content", ".exe")


def test_local_storage_rejects_path_traversal(tmp_path):
    storage = LocalDocumentStorage(tmp_path)

    with pytest.raises(ValueError, match="Invalid storage key"):
        storage.read("../invoice.pdf")


def test_b2_storage_saves_reads_and_deletes():
    client = FakeS3Client()
    storage = make_b2_storage(client)
    content = b"sample invoice content"

    key = storage.save(content, ".pdf")

    assert key.endswith(".pdf")
    assert client.saved[key] == content
    assert client.calls[0][0] == "put_object"
    assert client.calls[0][1]["Bucket"] == "propertyops-documents"

    assert storage.read(key) == content
    assert client.calls[1][0] == "get_object"

    storage.delete(key)

    assert key in client.deleted
    assert key not in client.saved
    assert client.calls[2][0] == "delete_object"


def test_b2_storage_rejects_unsupported_extension():
    storage = make_b2_storage(FakeS3Client())

    with pytest.raises(ValueError, match="Unsupported"):
        storage.save(b"content", ".exe")


def test_b2_storage_rejects_path_traversal():
    storage = make_b2_storage(FakeS3Client())

    with pytest.raises(ValueError, match="Invalid storage key"):
        storage.read("../invoice.pdf")


def test_b2_storage_rejects_incomplete_configuration():
    with pytest.raises(ValueError, match="configuration is incomplete"):
        B2DocumentStorage(
            bucket_name="",
            endpoint_url="",
            key_id="",
            application_key="",
        )

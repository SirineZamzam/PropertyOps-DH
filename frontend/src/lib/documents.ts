
import { apiBlob, apiRequest } from "./api";

import type {
  Document,
  DocumentDetail,
  DocumentRejectPayload,
  DocumentReviewPayload,
} from "../types/document";

const DOCUMENTS_URL = "/documents";

export interface DocumentFilters {
  property_id?: number;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface UploadDocumentPayload {
  propertyId: number;
  unitId?: number | null;
  file: File;
}

export async function getDocuments(
  filters: DocumentFilters = {},
): Promise<Document[]> {
  const params = new URLSearchParams();

  if (filters.property_id !== undefined) {
    params.set("property_id", String(filters.property_id));
  }

  if (filters.status) {
    params.set("status", filters.status);
  }

  if (filters.limit !== undefined) {
    params.set("limit", String(filters.limit));
  }

  if (filters.offset !== undefined) {
    params.set("offset", String(filters.offset));
  }

  const query = params.toString();

  return apiRequest<Document[]>(
    `${DOCUMENTS_URL}${query ? `?${query}` : ""}`,
  );
}

export async function getDocument(
  documentId: number,
): Promise<DocumentDetail> {
  return apiRequest<DocumentDetail>(
    `${DOCUMENTS_URL}/${documentId}`,
  );
}

export async function uploadDocument(
  payload: UploadDocumentPayload,
): Promise<Document> {
  const formData = new FormData();

  formData.append("property_id", String(payload.propertyId));

  if (payload.unitId !== undefined && payload.unitId !== null) {
    formData.append("unit_id", String(payload.unitId));
  }

  formData.append("file", payload.file);

  return apiRequest<Document>(
    `${DOCUMENTS_URL}/upload`,
    {
      method: "POST",
      body: formData,
    },
  );
}

export async function getDocumentFile(
  documentId: number,
): Promise<Blob> {
  return apiBlob(`${DOCUMENTS_URL}/${documentId}/file`);
}

export async function updateDocumentReview(
  documentId: number,
  payload: DocumentReviewPayload,
): Promise<DocumentDetail> {
  return apiRequest<DocumentDetail>(
    `${DOCUMENTS_URL}/${documentId}/review`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export async function approveDocument(
  documentId: number,
): Promise<DocumentDetail> {
  return apiRequest<DocumentDetail>(
    `${DOCUMENTS_URL}/${documentId}/approve`,
    {
      method: "POST",
    },
  );
}

export async function rejectDocument(
  documentId: number,
  payload: DocumentRejectPayload = {},
): Promise<DocumentDetail> {
  return apiRequest<DocumentDetail>(
    `${DOCUMENTS_URL}/${documentId}/reject`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteDocument(
  documentId: number,
): Promise<void> {
  await apiRequest<void>(
    `${DOCUMENTS_URL}/${documentId}`,
    {
      method: "DELETE",
    },
  );
}

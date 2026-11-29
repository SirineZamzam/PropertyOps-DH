
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import Swal from "sweetalert2";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  FileText,
  LoaderCircle,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";

import DocumentPreview from "../components/documents/DocumentPreview";
import InvoiceReviewForm from "../components/documents/InvoiceReviewForm";
import { DocumentStatusBadge } from "../components/documents/DocumentStatusBadge";

import {
  approveDocument,
  deleteDocument,
  getDocument,
  rejectDocument,
  updateDocumentReview,
} from "../lib/documents";

import type {
  DocumentDetail,
  DocumentReviewLineItem,
  DocumentReviewPayload,
  InvoiceData,
} from "../types/document";

export default function DocumentReviewPage() {
  const { documentId } = useParams<{ documentId: string }>();
  const navigate = useNavigate();

  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const id = Number(documentId);
  const validId = Number.isInteger(id) && id > 0;

  const loadDocument = useCallback(async (showLoading = true) => {
    if (!validId) {
      setError("Invalid document ID.");
      setLoading(false);
      return;
    }

    if (showLoading) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    setError(null);

    try {
      const result = await getDocument(id);
      setDocument(result);
      setHasUnsavedChanges(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load this document.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id, validId]);

  useEffect(() => {
    void loadDocument();
  }, [loadDocument]);

  const handleDirtyChange = useCallback((dirty: boolean) => {
    setHasUnsavedChanges(dirty);
  }, []);

  const extractedData: InvoiceData | null = useMemo(() => {
    if (!document) return null;

    const extracted = document.extracted_data;
    const reviewed = document.reviewed_data;

    if (!extracted && !reviewed) return null;

    return {
      vendor: reviewed?.vendor !== undefined
        ? reviewed.vendor ?? null
        : extracted?.vendor ?? null,
      invoice_number: reviewed?.invoice_number !== undefined
        ? reviewed.invoice_number ?? null
        : extracted?.invoice_number ?? null,
      invoice_date: reviewed?.invoice_date !== undefined
        ? reviewed.invoice_date ?? null
        : extracted?.invoice_date ?? null,
      due_date: reviewed?.due_date !== undefined
        ? reviewed.due_date ?? null
        : extracted?.due_date ?? null,
      description: reviewed?.description !== undefined
        ? reviewed.description ?? null
        : extracted?.description ?? null,
      subtotal: reviewed?.subtotal !== undefined
        ? reviewed.subtotal ?? null
        : extracted?.subtotal ?? null,
      tax_amount: reviewed?.tax_amount !== undefined
        ? reviewed.tax_amount ?? null
        : extracted?.tax_amount ?? null,
      total_amount: reviewed?.total_amount !== undefined
        ? reviewed.total_amount ?? null
        : extracted?.total_amount ?? null,
      currency: reviewed?.currency !== undefined
        ? reviewed.currency ?? null
        : extracted?.currency ?? null,
      line_items: extracted?.line_items ?? [],
    };
  }, [document]);

  const reviewedLineItems = useMemo<
    DocumentReviewLineItem[] | null
  >(() => {
    const items = document?.reviewed_data?.line_items;

    if (!items) return null;

    return items.map((item) => ({
      description: item.description ?? "",
      quantity: item.quantity ?? null,
      unit_price: item.unit_price ?? null,
      amount: item.amount ?? "",
      category: item.category ?? "",
    }));
  }, [document]);

  async function handleSave(payload: DocumentReviewPayload) {
    if (!document) return;

    setSaving(true);

    try {
      const updated = await updateDocumentReview(document.id, payload);
      setDocument(updated);
      setHasUnsavedChanges(false);

      await Swal.fire({
        icon: "success",
        title: "Corrections saved",
        text: "The invoice details and expense rows have been updated.",
        confirmButtonColor: "#35603f",
      });
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Couldn't save corrections",
        text: err instanceof Error ? err.message : "Please try again.",
      });

      throw err;
    } finally {
      setSaving(false);
    }
  }

  async function handleApprove() {
    if (!document) return;

    if (hasUnsavedChanges) {
      await Swal.fire({
        icon: "warning",
        title: "Save your changes first",
        text: "There are unsaved edits. Save the invoice review before approving it.",
        confirmButtonColor: "#35603f",
      });
      return;
    }

    const result = await Swal.fire({
      icon: "question",
      title: "Approve this invoice?",
      text: "This will create a separate expense for each saved line item.",
      showCancelButton: true,
      confirmButtonText: "Approve invoice",
      cancelButtonText: "Go back",
      confirmButtonColor: "#35603f",
    });

    if (!result.isConfirmed) return;

    setActionLoading(true);

    try {
      const updated = await approveDocument(document.id);
      setDocument(updated);

      await Swal.fire({
        icon: "success",
        title: "Invoice approved",
        text: `${updated.expense_ids.length} expense(s) created successfully.`,
        confirmButtonColor: "#35603f",
      });
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Approval failed",
        text: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReject() {
    if (!document) return;

    if (hasUnsavedChanges) {
      await Swal.fire({
        icon: "warning",
        title: "Save or discard your changes",
        text: "There are unsaved edits. Save them or refresh the document before rejecting it.",
        confirmButtonColor: "#35603f",
      });
      return;
    }

    const result = await Swal.fire({
      title: "Reject this invoice?",
      text: "You can optionally provide a reason.",
      input: "textarea",
      inputPlaceholder: "Enter a rejection reason...",
      showCancelButton: true,
      confirmButtonText: "Reject invoice",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
    });

    if (!result.isConfirmed) return;

    setActionLoading(true);

    try {
      const updated = await rejectDocument(document.id, {
        reason: result.value?.trim() || undefined,
      });

      setDocument(updated);
      setHasUnsavedChanges(false);

      await Swal.fire({
        icon: "success",
        title: "Invoice rejected",
        text: "The document has been marked as rejected.",
      });
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Rejection failed",
        text: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleDelete() {
    if (!document || document.status === "APPROVED") return;

    const result = await Swal.fire({
      icon: "warning",
      title: "Delete this document?",
      text: "The document and its stored file will be permanently deleted. This action cannot be undone.",
      showCancelButton: true,
      confirmButtonText: "Delete document",
      cancelButtonText: "Keep document",
      confirmButtonColor: "#dc2626",
    });

    if (!result.isConfirmed) return;

    setDeleting(true);

    try {
      await deleteDocument(document.id);

      await Swal.fire({
        icon: "success",
        title: "Document deleted",
        text: "The document and its file have been deleted.",
        confirmButtonColor: "#35603f",
      });

      navigate("/app/documents");
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Couldn't delete document",
        text: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
        <LoaderCircle className="h-8 w-8 animate-spin text-[#519dc4]" />
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Loading document...
        </p>
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className="mx-auto max-w-xl py-20 text-center">
        <FileText className="mx-auto mb-4 h-12 w-12 text-slate-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Unable to open document
        </h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          {error ?? "This document could not be found."}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            onClick={() => navigate("/app/documents")}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium dark:border-slate-600 dark:text-white"
          >
            Back to documents
          </button>
          <button
            onClick={() => void loadDocument()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1a361f] px-4 py-2 text-sm font-medium text-white"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const isReviewable = document.status === "REVIEW_REQUIRED";
  const isProcessing =
    document.status === "PENDING" || document.status === "PROCESSING";
  const isApproved = document.status === "APPROVED";
  const expenseIds = document.expense_ids ?? [];

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/app/documents")}
            className="rounded-xl border border-slate-200 p-2.5 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Back to documents"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
              Document review
            </h1>
            <p className="mt-1 max-w-xl truncate text-sm text-slate-500 dark:text-slate-400">
              {document.original_filename}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <DocumentStatusBadge status={document.status} />

          <button
            onClick={() => void loadDocument(false)}
            disabled={refreshing || saving || actionLoading || deleting}
            className="rounded-xl border border-slate-200 p-2.5 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Refresh document"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>

          {!isApproved && (
            <button
              onClick={() => void handleDelete()}
              disabled={deleting || saving || actionLoading}
              className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              {deleting ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              Delete
            </button>
          )}
        </div>
      </div>

      {hasUnsavedChanges && isReviewable && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          You have unsaved changes. Save your corrections before approving or rejecting this document.
        </div>
      )}

      {isProcessing && (
        <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
          <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
          <div>
            <p className="text-sm font-semibold text-blue-900 dark:text-blue-200">
              Document is being processed
            </p>
            <p className="mt-1 text-sm text-blue-800 dark:text-blue-300">
              OCR and invoice extraction are running. Refresh this page in a
              moment to check for the results.
            </p>
          </div>
        </div>
      )}

      {document.status === "FAILED" && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/30">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
          <div>
            <p className="text-sm font-semibold text-red-900 dark:text-red-200">
              Document processing failed
            </p>
            <p className="mt-1 text-sm text-red-800 dark:text-red-300">
              {document.error_message || "The document could not be processed."}
              {" "}You can still access the original file.
            </p>
          </div>
        </div>
      )}

      {document.status === "REVIEW_REQUIRED" && document.error_message && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          Some extraction steps need manual attention. Please verify the
          information before approving.
        </div>
      )}

      {isApproved && (
        <div className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/30">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600 dark:text-green-400" />
          <div>
            <p className="text-sm font-semibold text-green-900 dark:text-green-200">
              Invoice approved
            </p>
            <p className="mt-1 text-sm text-green-800 dark:text-green-300">
              This document has been converted into {expenseIds.length} expense
              {expenseIds.length === 1 ? "" : "s"}.
            </p>
            {expenseIds.length > 0 && (
              <p className="mt-2 text-xs text-green-800 dark:text-green-300">
                {expenseIds.map((expenseId) => `Expense #${expenseId}`).join(" · ")}
              </p>
            )}
          </div>
        </div>
      )}

      {document.status === "REJECTED" && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
          This invoice has been rejected.
          {document.reviewed_data?.rejection_reason
            ? ` Reason: ${document.reviewed_data.rejection_reason}`
            : ""}
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(420px,0.9fr)]">
        <DocumentPreview
          documentId={document.id}
          filename={document.original_filename}
          contentType={document.content_type}
        />

        <div className="space-y-4">
          <InvoiceReviewForm
            initialData={extractedData}
            initialLineItems={reviewedLineItems}
            disabled={!isReviewable || actionLoading || deleting}
            saving={saving}
            onDirty={handleDirtyChange}
            onSave={handleSave}
          />

          {isReviewable && (
            <div className="flex flex-wrap justify-end gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-[#173322]">
              <button
                type="button"
                onClick={() => void handleReject()}
                disabled={saving || actionLoading || deleting}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <XCircle className="h-4 w-4" />
                Reject
              </button>

              <button
                type="button"
                onClick={() => void handleApprove()}
                disabled={
                  saving ||
                  actionLoading ||
                  deleting ||
                  hasUnsavedChanges
                }
                className="inline-flex items-center gap-2 rounded-xl bg-[#1a361f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#35603f] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#35603f] dark:hover:bg-[#467a52]"
              >
                {actionLoading ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Approve invoice
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

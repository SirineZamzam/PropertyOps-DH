
import { useEffect, useState } from "react";
import { Download, FileText, LoaderCircle, RefreshCw } from "lucide-react";
import { getDocumentFile } from "../../lib/documents";

interface DocumentPreviewProps {
  documentId: number;
  filename: string;
  contentType: string;
}

export default function DocumentPreview({
  documentId,
  filename,
  contentType,
}: DocumentPreviewProps) {
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    async function loadFile() {
      setLoading(true);
      setError(null);
      setFileUrl(null);

      try {
        const blob = await getDocumentFile(documentId);

        if (!active) return;

        objectUrl = URL.createObjectURL(blob);
        setFileUrl(objectUrl);
      } catch {
        if (active) {
          setError("We couldn't load this document. Please try again.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadFile();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [documentId, retryCount]);

  const isPdf = contentType === "application/pdf";
  const isImage =
    contentType === "image/jpeg" || contentType === "image/png";

  function handleDownload() {
    if (!fileUrl) return;

    const link = window.document.createElement("a");
    link.href = fileUrl;
    link.download = filename;
    link.click();
  }

  return (
    <section className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#173322]">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-5 w-5 shrink-0 text-[#519dc4]" />
          <span className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
            {filename}
          </span>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={!fileUrl}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Download className="h-4 w-4" />
          <span className="hidden sm:inline">Download</span>
        </button>
      </header>

      <div className="flex flex-1 items-center justify-center bg-slate-50 p-3 dark:bg-[#0f2115]">
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-16 text-slate-500 dark:text-slate-400">
            <LoaderCircle className="h-8 w-8 animate-spin text-[#519dc4]" />
            <p className="text-sm">Loading document...</p>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <FileText className="h-10 w-10 text-slate-400" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {error}
            </p>
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="inline-flex items-center gap-2 text-sm font-medium text-[#519dc4]"
            >
              <RefreshCw className="h-4 w-4" />
              Retry
            </button>
          </div>
        ) : fileUrl && isPdf ? (
          <iframe
            src={fileUrl}
            title={`Preview of ${filename}`}
            className="h-[700px] w-full rounded-lg border-0 bg-white"
          />
        ) : fileUrl && isImage ? (
          <img
            src={fileUrl}
            alt={`Preview of ${filename}`}
            className="max-h-[750px] max-w-full rounded-lg object-contain"
          />
        ) : (
          <div className="py-16 text-center">
            <FileText className="mx-auto mb-3 h-10 w-10 text-slate-400" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Preview is not available for this file type.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

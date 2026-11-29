import {
  ArrowUpRight,
  FileImage,
  FileText,
  MapPin,
} from "lucide-react";

import { DocumentStatusBadge } from "./DocumentStatusBadge";

import type { Document } from "../../types/document";

interface Props {
  document: Document;
  propertyName: string;
  locationName: string;
  onOpen: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function DocumentCard({
  document,
  propertyName,
  locationName,
  onOpen,
}: Props) {
  const isPdf = document.content_type === "application/pdf";

  const FileIcon = isPdf ? FileText : FileImage;

  const canReview =
    document.status === "REVIEW_REQUIRED";

  return (
    <button
      type="button"
      onClick={onOpen}
      className={[
        "group w-full rounded-2xl border border-celestial/12 bg-white p-4 text-left",
        "transition duration-200 hover:-translate-y-0.5 hover:border-celestial/35 hover:shadow-lg hover:shadow-deep-blue/5",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-celestial",
        "dark:border-ash/10 dark:bg-dark-card dark:hover:border-ash/30",
      ].join(" ")}
    >
      <div className="flex items-start gap-3">
        <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-cyan/35 text-deep-blue dark:bg-moss/50 dark:text-lime-soft">
          <FileIcon size={21} strokeWidth={1.8} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3
                title={document.original_filename}
                className="truncate text-sm font-semibold text-deep-blue dark:text-white"
              >
                {document.original_filename}
              </h3>

              <p className="mt-1 text-xs text-deep-blue/45 dark:text-white/40">
                {formatFileSize(document.file_size)}
                <span className="mx-1.5">·</span>
                {formatDate(document.created_at)}
              </p>
            </div>

            <ArrowUpRight
              size={17}
              className="shrink-0 text-deep-blue/25 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-celestial dark:text-white/25"
            />
          </div>

          <div className="mt-4">
            <DocumentStatusBadge status={document.status} />
          </div>
        </div>
      </div>

      <div className="mt-4 flex min-w-0 items-center gap-2 border-t border-celestial/10 pt-3 text-xs text-deep-blue/50 dark:border-ash/10 dark:text-white/45">
        <MapPin size={13} className="shrink-0" />

        <span className="truncate font-medium">
          {propertyName}
        </span>

        <span className="shrink-0">·</span>

        <span className="truncate">
          {locationName}
        </span>
      </div>

      {canReview && (
        <p className="mt-3 text-xs font-semibold text-amber-700 dark:text-amber-300">
          Open to verify the extracted invoice details
        </p>
      )}
    </button>
  );
}
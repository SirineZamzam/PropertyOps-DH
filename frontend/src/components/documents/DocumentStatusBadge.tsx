import type { DocumentStatus } from "../../types/document";

const STATUS_CONFIG: Record<
  DocumentStatus,
  {
    label: string;
    className: string;
    dotClassName: string;
  }
> = {
  PENDING: {
    label: "Queued",
    className:
      "bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-white/65",
    dotClassName: "bg-slate-400",
  },
  PROCESSING: {
    label: "Processing",
    className:
      "bg-blue-50 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300",
    dotClassName: "bg-blue-500",
  },
  REVIEW_REQUIRED: {
    label: "Needs review",
    className:
      "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
    dotClassName: "bg-amber-500",
  },
  APPROVED: {
    label: "Approved",
    className:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
    dotClassName: "bg-emerald-500",
  },
  REJECTED: {
    label: "Rejected",
    className:
      "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300",
    dotClassName: "bg-rose-500",
  },
  FAILED: {
    label: "Processing failed",
    className:
      "bg-red-50 text-red-700 dark:bg-red-400/10 dark:text-red-300",
    dotClassName: "bg-red-500",
  },
};

export function DocumentStatusBadge({
  status,
}: {
  status: DocumentStatus;
}) {
  const config = STATUS_CONFIG[status];

  return (
    <span
      className={[
        "inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5",
        "text-[11px] font-semibold",
        config.className,
      ].join(" ")}
    >
      <span
        className={[
          "size-1.5 rounded-full",
          config.dotClassName,
          status === "PROCESSING" ? "animate-pulse" : "",
        ].join(" ")}
      />
      {config.label}
    </span>
  );
}
import {
  FileUp,
  FileText,
  Image as ImageIcon,
  X,
} from "lucide-react";

import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { LocationFields } from "../LocationFields";

import { uploadDocument } from "../../lib/documents";

import {
  errorAlert,
  successAlert,
} from "../../lib/alerts";

import type { PropertyNode } from "../../types/domain";

const ACCEPTED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
];

interface Props {
  structure: PropertyNode[];
  onUploaded: () => Promise<void>;
  onClose: () => void;
}

export function DocumentUploadForm({
  structure,
  onUploaded,
  onClose,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [propertyId, setPropertyId] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [unitId, setUnitId] = useState("");

  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function selectFile(nextFile?: File) {
    if (!nextFile) return;

    if (!ACCEPTED_TYPES.includes(nextFile.type)) {
      void errorAlert(
        "Unsupported file",
        "Choose a PDF, JPG, JPEG, or PNG file.",
      );
      return;
    }

    setFile(nextFile);
  }

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>,
  ) {
    selectFile(event.target.files?.[0]);

    // Allows selecting the same file again after removing it.
    event.target.value = "";
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (!propertyId) {
      await errorAlert(
        "Property required",
        "Choose the property this document belongs to.",
      );
      return;
    }

    if (!file) {
      await errorAlert(
        "File required",
        "Choose an invoice or supporting document to upload.",
      );
      return;
    }

    setSubmitting(true);

    try {
      await uploadDocument({
        propertyId: Number(propertyId),
        unitId: unitId ? Number(unitId) : null,
        file,
      });

      await successAlert(
        "Document uploaded",
        "Your document has been queued for processing.",
      );

      await onUploaded();
      onClose();
    } catch (error) {
      await errorAlert(
        "Upload failed",
        error instanceof Error
          ? error.message
          : "We couldn't upload this document.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="overflow-hidden rounded-[1.8rem] border border-celestial/15 bg-white shadow-xl shadow-deep-blue/5 dark:border-ash/15 dark:bg-dark-card"
    >
      <div className="flex items-start justify-between gap-4 border-b border-celestial/10 px-5 py-5 dark:border-ash/10 md:px-6">
        <div className="flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-cyan/40 text-deep-blue dark:bg-moss dark:text-lime-soft">
            <FileUp size={20} />
          </div>

          <div>
            <h2 className="text-base font-semibold text-deep-blue dark:text-white">
              Upload a document
            </h2>

            <p className="mt-1 text-xs leading-5 text-deep-blue/45 dark:text-white/40">
              Add an invoice to extract its details and prepare an expense.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          aria-label="Close upload form"
          className="grid size-9 shrink-0 place-items-center rounded-xl text-deep-blue/45 transition hover:bg-cyan/30 hover:text-deep-blue disabled:opacity-40 dark:text-white/45 dark:hover:bg-moss/50 dark:hover:text-white"
        >
          <X size={18} />
        </button>
      </div>

      <div className="space-y-6 p-5 md:p-6">
        <section>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-deep-blue/45 dark:text-white/40">
            Document location
          </p>

          <div className="grid gap-4 md:grid-cols-3">
            <LocationFields
              structure={structure}
              propertyId={propertyId}
              buildingId={buildingId}
              unitId={unitId}
              onPropertyChange={setPropertyId}
              onBuildingChange={setBuildingId}
              onUnitChange={setUnitId}
              unitOptional
            />
          </div>

          <p className="mt-3 text-xs leading-5 text-deep-blue/40 dark:text-white/35">
            Leave the unit empty for a property-level invoice. Select a building before selecting a unit.
          </p>
        </section>

        <section>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-deep-blue/45 dark:text-white/40">
            Invoice file
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={handleFileChange}
            className="hidden"
          />

          {!file ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={[
                "flex min-h-44 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed",
                "border-celestial/25 bg-light-canvas/70 px-5 py-7 text-center transition",
                "hover:border-celestial/60 hover:bg-cyan/15",
                "dark:border-ash/20 dark:bg-phthalo/35 dark:hover:border-ash/45 dark:hover:bg-moss/20",
              ].join(" ")}
            >
              <div className="grid size-12 place-items-center rounded-2xl bg-cyan/45 text-deep-blue dark:bg-moss dark:text-lime-soft">
                <FileUp size={22} />
              </div>

              <p className="mt-4 text-sm font-semibold text-deep-blue dark:text-white">
                Choose a file to upload
              </p>

              <p className="mt-1 text-xs text-deep-blue/45 dark:text-white/40">
                PDF, JPG, JPEG, or PNG
              </p>
            </button>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-celestial/15 bg-light-canvas/70 p-4 dark:border-ash/15 dark:bg-phthalo/35">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-cyan/40 text-deep-blue dark:bg-moss dark:text-lime-soft">
                {file.type === "application/pdf" ? (
                  <FileText size={20} />
                ) : (
                  <ImageIcon size={20} />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p
                  title={file.name}
                  className="truncate text-sm font-semibold text-deep-blue dark:text-white"
                >
                  {file.name}
                </p>

                <p className="mt-1 text-xs text-deep-blue/45 dark:text-white/40">
                  {(file.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              </div>

              <button
                type="button"
                onClick={() => setFile(null)}
                aria-label="Remove selected file"
                className="grid size-9 shrink-0 place-items-center rounded-xl text-deep-blue/45 transition hover:bg-rose-50 hover:text-rose-600 dark:text-white/45 dark:hover:bg-rose-400/10 dark:hover:text-rose-300"
              >
                <X size={17} />
              </button>
            </div>
          )}
        </section>

        <div className="flex flex-col-reverse gap-3 border-t border-celestial/10 pt-5 dark:border-ash/10 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-xl px-5 py-3 text-sm font-semibold text-deep-blue/60 transition hover:bg-cyan/20 disabled:opacity-40 dark:text-white/60 dark:hover:bg-moss/30"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={submitting || !file || !propertyId}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-celestial px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-deep-blue disabled:cursor-not-allowed disabled:opacity-50 dark:bg-moss dark:text-lime-soft dark:hover:bg-slate-green"
          >
            <FileUp size={16} />
            {submitting ? "Uploading..." : "Upload document"}
          </button>
        </div>
      </div>
    </form>
  );
}
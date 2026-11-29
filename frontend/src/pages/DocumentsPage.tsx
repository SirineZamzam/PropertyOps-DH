import {
  FilterX,
  Search,
  RefreshCw,
  Files,
  Clock3,
  ScanSearch,
  CircleCheck,
  Plus,
  UploadCloud,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useNavigate } from "react-router";

import { DocumentCard } from "../components/documents/DocumentCard";

import { DocumentUploadForm } from "../components/documents/DocumentUploadForm";

import {
  getDocuments,
} from "../lib/documents";

import {
  loadPortfolioStructure,
} from "../lib/portfolio";

import {
  errorAlert,
} from "../lib/alerts";

import type {
  PropertyNode,
} from "../types/domain";

import type {
  Document,
} from "../types/document";

const STATUS_FILTERS: {
  value: string;
  label: string;
}[] = [
  { value: "", label: "All statuses" },
  { value: "PENDING", label: "Queued" },
  { value: "PROCESSING", label: "Processing" },
  { value: "REVIEW_REQUIRED", label: "Needs review" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "FAILED", label: "Failed" },
];

function getLocationLabel(
  document: Document,
  structure: PropertyNode[],
): {
  propertyName: string;
  locationName: string;
} {
  const property = structure.find(
    (item) => item.id === document.property_id,
  );

  if (!property) {
    return {
      propertyName: "Property",
      locationName: document.unit_id
        ? "Unit"
        : "Property level",
    };
  }

  if (!document.unit_id) {
    return {
      propertyName: property.name,
      locationName: "Property level",
    };
  }

  for (const building of property.buildings) {
    const unit = building.units.find(
      (item) => item.id === document.unit_id,
    );

    if (unit) {
      return {
        propertyName: property.name,
        locationName: `${building.name} · Unit ${unit.unit_number}`,
      };
    }
  }

  return {
    propertyName: property.name,
    locationName: "Unit",
  };
}

function SummaryCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  tone: "blue" | "amber" | "green";
}) {
  const tones = {
    blue: "bg-cyan/35 text-deep-blue dark:bg-moss/45 dark:text-lime-soft",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
    green: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
  };

  return (
    <div className="rounded-2xl border border-celestial/10 bg-white p-4 dark:border-ash/10 dark:bg-dark-card">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-deep-blue/50 dark:text-white/45">
          {label}
        </p>

        <div className={`grid size-9 place-items-center rounded-xl ${tones[tone]}`}>
          <Icon size={17} />
        </div>
      </div>

      <p className="mt-3 text-2xl font-semibold tracking-tight text-deep-blue dark:text-white">
        {value}
      </p>
    </div>
  );
}

export default function DocumentsPage() {
  const navigate = useNavigate();

  const [documents, setDocuments] = useState<Document[]>([]);
  const [structure, setStructure] = useState<PropertyNode[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [propertyFilter, setPropertyFilter] = useState("");

  const [uploadOpen, setUploadOpen] = useState(false);

  const loadData = useCallback(async (showLoader = true) => {
    if (showLoader) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const [documentRows, portfolio] = await Promise.all([
        getDocuments({ limit: 100, offset: 0 }),
        loadPortfolioStructure(),
      ]);

      setDocuments(documentRows);
      setStructure(portfolio);
    } catch (error) {
      await errorAlert(
        "Couldn't load documents",
        error instanceof Error
          ? error.message
          : "Please try again.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const counts = useMemo(() => ({
    total: documents.length,
    review: documents.filter(
      (item) => item.status === "REVIEW_REQUIRED",
    ).length,
    approved: documents.filter(
      (item) => item.status === "APPROVED",
    ).length,
  }), [documents]);

  const filteredDocuments = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return documents.filter((document) => {
      const matchesSearch =
        !normalizedSearch ||
        document.original_filename.toLowerCase().includes(normalizedSearch);

      const matchesStatus =
        !statusFilter ||
        document.status === statusFilter;

      const matchesProperty =
        !propertyFilter ||
        String(document.property_id) === propertyFilter;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesProperty
      );
    });
  }, [
    documents,
    search,
    statusFilter,
    propertyFilter,
  ]);

  function clearFilters() {
    setSearch("");
    setStatusFilter("");
    setPropertyFilter("");
  }

  const hasFilters =
    Boolean(search || statusFilter || propertyFilter);

  return (
    <div className="mx-auto max-w-7xl page-enter">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-celestial dark:text-ash">
            Document intelligence
          </p>

          <h1 className="mt-2 text-4xl font-semibold tracking-[-0.05em] text-deep-blue dark:text-white">
            Documents
          </h1>

          <p className="mt-2 max-w-xl text-sm leading-6 text-deep-blue/50 dark:text-white/45">
            Upload invoices, review extracted information, and turn verified documents into expenses.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadData(false)}
            disabled={refreshing || loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-celestial/15 bg-white px-4 py-3 text-sm font-semibold text-deep-blue transition hover:bg-cyan/20 disabled:opacity-50 dark:border-ash/15 dark:bg-dark-card dark:text-white dark:hover:bg-moss/30"
          >
            <RefreshCw
              size={16}
              className={refreshing ? "animate-spin" : ""}
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => setUploadOpen((open) => !open)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-celestial px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-deep-blue dark:bg-moss dark:text-lime-soft dark:hover:bg-slate-green"
          >
            <Plus size={17} />
            Upload document
          </button>
        </div>
      </div>

      {uploadOpen && (
        <section className="mt-7">
          <DocumentUploadForm
            structure={structure}
            onUploaded={() => loadData(false)}
            onClose={() => setUploadOpen(false)}
          />
        </section>
      )}

      <section className="mt-7 grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Documents"
          value={counts.total}
          icon={Files}
          tone="blue"
        />

        <SummaryCard
          label="Awaiting review"
          value={counts.review}
          icon={Clock3}
          tone="amber"
        />

        <SummaryCard
          label="Approved"
          value={counts.approved}
          icon={CircleCheck}
          tone="green"
        />
      </section>

      <section className="mt-7 rounded-2xl border border-celestial/10 bg-white p-4 dark:border-ash/10 dark:bg-dark-card md:p-5">
        <div className="flex flex-col gap-3 lg:flex-row">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search documents</span>

            <Search
              size={17}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-deep-blue/35 dark:text-white/35"
            />

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by filename..."
              className="w-full rounded-xl border border-celestial/15 bg-light-canvas/70 py-3 pl-11 pr-4 text-sm text-deep-blue outline-none transition placeholder:text-deep-blue/35 focus:border-celestial focus:ring-2 focus:ring-celestial/10 dark:border-ash/15 dark:bg-phthalo/35 dark:text-white dark:placeholder:text-white/30"
            />
          </label>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by document status"
            className="rounded-xl border border-celestial/15 bg-light-canvas/70 px-4 py-3 text-sm text-deep-blue outline-none focus:border-celestial dark:border-ash/15 dark:bg-phthalo/35 dark:text-white"
          >
            {STATUS_FILTERS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={propertyFilter}
            onChange={(event) => setPropertyFilter(event.target.value)}
            aria-label="Filter by property"
            className="rounded-xl border border-celestial/15 bg-light-canvas/70 px-4 py-3 text-sm text-deep-blue outline-none focus:border-celestial dark:border-ash/15 dark:bg-phthalo/35 dark:text-white"
          >
            <option value="">All properties</option>

            {structure.map((property) => (
              <option key={property.id} value={property.id}>
                {property.name}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-semibold text-celestial transition hover:bg-cyan/20 dark:text-ash dark:hover:bg-moss/30"
            >
              <FilterX size={15} />
              Clear
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-celestial/10 pt-4 dark:border-ash/10">
          <p className="text-xs text-deep-blue/45 dark:text-white/40">
            Showing{" "}
            <span className="font-semibold text-deep-blue dark:text-white">
              {filteredDocuments.length}
            </span>{" "}
            of {documents.length} documents
          </p>

          <p className="text-[11px] text-deep-blue/35 dark:text-white/35">
            Latest uploads first
          </p>
        </div>
      </section>

      <section className="mt-6">
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="h-40 animate-pulse rounded-2xl border border-celestial/10 bg-white dark:border-ash/10 dark:bg-dark-card"
              />
            ))}
          </div>
        ) : filteredDocuments.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredDocuments.map((document) => {
              const location = getLocationLabel(
                document,
                structure,
              );

              return (
                <DocumentCard
                  key={document.id}
                  document={document}
                  propertyName={location.propertyName}
                  locationName={location.locationName}
                  onOpen={() =>
                    navigate(`/app/documents/${document.id}`)
                  }
                />
              );
            })}
          </div>
        ) : (
          <div className="rounded-[1.8rem] border border-dashed border-celestial/20 bg-white px-6 py-16 text-center dark:border-ash/15 dark:bg-dark-card">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-cyan/35 text-deep-blue dark:bg-moss/45 dark:text-lime-soft">
              {hasFilters ? (
                <ScanSearch size={24} />
              ) : (
                <UploadCloud size={24} />
              )}
            </div>

            <h2 className="mt-4 text-base font-semibold text-deep-blue dark:text-white">
              {hasFilters
                ? "No matching documents"
                : "Your document inbox is empty"}
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-deep-blue/45 dark:text-white/40">
              {hasFilters
                ? "Try changing your search or filters to find what you're looking for."
                : "Upload an invoice to start extracting its information and preparing an expense for review."}
            </p>

            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-5 rounded-xl px-5 py-3 text-sm font-semibold text-celestial hover:bg-cyan/20 dark:text-ash dark:hover:bg-moss/30"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-celestial px-5 py-3 text-sm font-semibold text-white dark:bg-moss dark:text-lime-soft"
              >
                <Plus size={16} />
                Upload your first document
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
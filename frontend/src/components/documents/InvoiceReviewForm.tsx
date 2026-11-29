import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";

import type {
  DocumentReviewLineItem,
  DocumentReviewPayload,
  InvoiceData,
  InvoiceLineItem,
} from "../../types/document";

interface InvoiceReviewFormProps {
  initialData: InvoiceData | null;
  initialLineItems?: DocumentReviewLineItem[] | null;
  disabled?: boolean;
  saving?: boolean;
  onDirty?: (dirty: boolean) => void;
  onSave: (payload: DocumentReviewPayload) => Promise<void> | void;
}

interface FormLineItem extends DocumentReviewLineItem {
  rowKey: string;
}

interface FormState {
  vendor: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  description: string;
  subtotal: string;
  tax_amount: string;
  total_amount: string;
  currency: string;
  line_items: FormLineItem[];
}

const inputClass =
  "w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#519dc4] focus:ring-2 focus:ring-[#519dc4]/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-70 dark:border-slate-600 dark:bg-[#0f2115] dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800";

function toDateInput(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : "";
}

function createLineItem(
  item?: InvoiceLineItem | DocumentReviewLineItem,
  index = 0,
): FormLineItem {
  return {
    rowKey: `${Date.now()}-${index}-${Math.random()}`,
    description: item?.description ?? "",
    quantity: item?.quantity ?? null,
    unit_price: item?.unit_price ?? null,
    amount: item?.amount ?? "",
    category: item
      ? ("category" in item
          ? item.category ?? ""
          : item.suggested_category ?? "")
      : "",
  };
}

function createFormState(
  data: InvoiceData | null,
  reviewedItems?: DocumentReviewLineItem[] | null,
): FormState {
  const sourceItems = reviewedItems?.length
    ? reviewedItems
    : data?.line_items ?? [];

  return {
    vendor: data?.vendor ?? "",
    invoice_number: data?.invoice_number ?? "",
    invoice_date: toDateInput(data?.invoice_date),
    due_date: toDateInput(data?.due_date),
    description: data?.description ?? "",
    subtotal: data?.subtotal ?? "",
    tax_amount: data?.tax_amount ?? "",
    total_amount: data?.total_amount ?? "",
    currency: data?.currency ?? "USD",
    line_items: sourceItems.map((item, index) =>
      createLineItem(item, index),
    ),
  };
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  disabled,
  step,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
  step?: string;
}) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        step={step ?? (type === "number" ? "0.01" : undefined)}
        className={inputClass}
      />
    </label>
  );
}

function moneyToCents(value: string): number | null {
  if (!value.trim()) return null;

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) return null;

  return Math.round(parsed * 100);
}

export default function InvoiceReviewForm({
  initialData,
  initialLineItems,
  disabled = false,
  saving = false,
  onDirty,
  onSave,
}: InvoiceReviewFormProps) {
  const [form, setForm] = useState<FormState>(() =>
    createFormState(initialData, initialLineItems),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setForm(createFormState(initialData, initialLineItems));
    setValidationError(null);
    onDirty?.(false);
  }, [initialData, initialLineItems]);

  function updateField(
    name: Exclude<keyof FormState, "line_items">,
    value: string,
  ) {
    setForm((current) => ({ ...current, [name]: value }));
    setValidationError(null);
    onDirty?.(true);
  }

  function updateLineItem(
    index: number,
    field: keyof DocumentReviewLineItem,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      line_items: current.line_items.map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, [field]: value }
          : item,
      ),
    }));

    setValidationError(null);
    onDirty?.(true);
  }

  function addLineItem() {
    setForm((current) => ({
      ...current,
      line_items: [
        ...current.line_items,
        createLineItem(undefined, current.line_items.length),
      ],
    }));

    setValidationError(null);
    onDirty?.(true);
  }

  function removeLineItem(index: number) {
    setForm((current) => ({
      ...current,
      line_items: current.line_items.filter(
        (_, itemIndex) => itemIndex !== index,
      ),
    }));

    setValidationError(null);
    onDirty?.(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);

    if (!form.invoice_date) {
      setValidationError("Enter the invoice date before saving.");
      return;
    }

    if (form.currency.trim().toUpperCase() !== "USD") {
      setValidationError("Only USD invoices can be approved.");
      return;
    }

    if (!form.total_amount.trim()) {
      setValidationError("Enter the invoice total amount.");
      return;
    }

    const invoiceTotalCents = moneyToCents(form.total_amount);

    if (invoiceTotalCents === null || invoiceTotalCents <= 0) {
      setValidationError("Enter a valid invoice total greater than zero.");
      return;
    }

    if (form.line_items.length === 0) {
      setValidationError("Add at least one expense line item.");
      return;
    }

    for (let index = 0; index < form.line_items.length; index += 1) {
      const item = form.line_items[index];

      if (!item.description.trim()) {
        setValidationError(`Enter a description for line item ${index + 1}.`);
        return;
      }

      if (!item.category.trim()) {
        setValidationError(`Choose a category for line item ${index + 1}.`);
        return;
      }

      const amountCents = moneyToCents(item.amount);

      if (amountCents === null || amountCents <= 0) {
        setValidationError(
          `Enter a valid amount greater than zero for line item ${index + 1}.`,
        );
        return;
      }
    }

    const lineItemsTotalCents = form.line_items.reduce(
      (sum, item) => sum + (moneyToCents(item.amount) ?? 0),
      0,
    );

    if (lineItemsTotalCents !== invoiceTotalCents) {
      const difference = (invoiceTotalCents - lineItemsTotalCents) / 100;

      setValidationError(
        `The line items total $${(lineItemsTotalCents / 100).toFixed(2)}, but the invoice total is $${(invoiceTotalCents / 100).toFixed(2)}. Difference: $${difference.toFixed(2)}. Adjust the rows so they match the invoice total.`,
      );
      return;
    }

    const payload: DocumentReviewPayload = {
      vendor: form.vendor.trim() || null,
      invoice_number: form.invoice_number.trim() || null,
      invoice_date: form.invoice_date,
      due_date: form.due_date || null,
      description: form.description.trim() || null,
      subtotal: form.subtotal.trim() || null,
      tax_amount: form.tax_amount.trim() || null,
      total_amount: form.total_amount.trim(),
      currency: form.currency.trim().toUpperCase(),
      line_items: form.line_items.map((item) => ({
        description: item.description.trim(),
        quantity: item.quantity?.trim() || null,
        unit_price: item.unit_price?.trim() || null,
        amount: item.amount.trim(),
        category: item.category.trim(),
      })),
    };

    try {
      await onSave(payload);
      onDirty?.(false);
    } catch {
      // The parent displays the save error. Keep the form marked as dirty.
    }
  }

  const isDisabled = disabled || saving;

  const lineItemsTotal = form.line_items.reduce(
    (sum, item) => sum + (moneyToCents(item.amount) ?? 0),
    0,
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#173322]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Invoice review
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Check the extracted invoice details and each expense row.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#519dc4]/10 px-3 py-1.5 text-xs font-medium text-[#367fa7] dark:text-[#87d2f8]">
          <Sparkles className="h-3.5 w-3.5" />
          AI extracted
        </span>
      </div>

      <div className="space-y-6 p-5">
        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Invoice details
          </h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Vendor"
              value={form.vendor}
              onChange={(value) => updateField("vendor", value)}
              placeholder="Vendor or company name"
              disabled={isDisabled}
            />
            <Field
              label="Invoice number"
              value={form.invoice_number}
              onChange={(value) => updateField("invoice_number", value)}
              placeholder="Invoice reference"
              disabled={isDisabled}
            />
            <Field
              label="Invoice date"
              type="date"
              value={form.invoice_date}
              onChange={(value) => updateField("invoice_date", value)}
              disabled={isDisabled}
            />
            <Field
              label="Due date"
              type="date"
              value={form.due_date}
              onChange={(value) => updateField("due_date", value)}
              disabled={isDisabled}
            />
          </div>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Invoice description
            </span>
            <textarea
              value={form.description}
              onChange={(event) =>
                updateField("description", event.target.value)
              }
              rows={2}
              placeholder="Optional overall invoice description"
              disabled={isDisabled}
              className={`${inputClass} resize-y`}
            />
          </label>
        </section>

        <div className="border-t border-slate-100 dark:border-slate-700" />

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Expense line items
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Each row becomes a separate expense when approved.
              </p>
            </div>

            <button
              type="button"
              onClick={addLineItem}
              disabled={isDisabled}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#519dc4]/30 px-3 py-2 text-xs font-semibold text-[#367fa7] transition hover:bg-[#519dc4]/10 disabled:opacity-50 dark:text-[#87d2f8]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add row
            </button>
          </div>

          {form.line_items.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500 dark:border-slate-600 dark:text-slate-400">
              No expense rows were extracted. Add a row to continue.
            </div>
          )}

          <div className="space-y-4">
            {form.line_items.map((item, index) => (
              <div
                key={item.rowKey}
                className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-600"
              >
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Expense {index + 1}
                  </h4>

                  <button
                    type="button"
                    onClick={() => removeLineItem(index)}
                    disabled={isDisabled}
                    aria-label={`Remove expense ${index + 1}`}
                    className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Description
                  </span>
                  <input
                    value={item.description}
                    onChange={(event) =>
                      updateLineItem(index, "description", event.target.value)
                    }
                    placeholder="What was purchased or paid for?"
                    disabled={isDisabled}
                    className={inputClass}
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field
                    label="Quantity"
                    type="number"
                    value={item.quantity ?? ""}
                    onChange={(value) =>
                      updateLineItem(index, "quantity", value)
                    }
                    placeholder="Optional"
                    disabled={isDisabled}
                    step="any"
                  />
                  <Field
                    label="Unit price (USD)"
                    type="number"
                    value={item.unit_price ?? ""}
                    onChange={(value) =>
                      updateLineItem(index, "unit_price", value)
                    }
                    placeholder="Optional"
                    disabled={isDisabled}
                  />
                  <Field
                    label="Line amount (USD)"
                    type="number"
                    value={item.amount}
                    onChange={(value) =>
                      updateLineItem(index, "amount", value)
                    }
                    placeholder="0.00"
                    disabled={isDisabled}
                  />
                </div>

                <Field
                  label="Expense category"
                  value={item.category}
                  onChange={(value) =>
                    updateLineItem(index, "category", value)
                  }
                  placeholder="e.g. Maintenance, Utilities, Plumbing"
                  disabled={isDisabled}
                />
                {!item.category.trim() && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    The AI did not suggest a category. Enter one before saving.
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        <div className="border-t border-slate-100 dark:border-slate-700" />

        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Invoice totals
          </h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Subtotal (USD)"
              type="number"
              value={form.subtotal}
              onChange={(value) => updateField("subtotal", value)}
              placeholder="0.00"
              disabled={isDisabled}
            />
            <Field
              label="Tax amount (USD)"
              type="number"
              value={form.tax_amount}
              onChange={(value) => updateField("tax_amount", value)}
              placeholder="0.00"
              disabled={isDisabled}
            />
            <Field
              label="Invoice total (USD)"
              type="number"
              value={form.total_amount}
              onChange={(value) => updateField("total_amount", value)}
              placeholder="0.00"
              disabled={isDisabled}
            />
            <Field
              label="Currency"
              value={form.currency}
              onChange={(value) => updateField("currency", value)}
              placeholder="USD"
              disabled={isDisabled}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/60">
            <span className="text-slate-600 dark:text-slate-300">
              Sum of expense rows
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
              ${(lineItemsTotal / 100).toFixed(2)}
            </span>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            The expense rows must add up exactly to the invoice total before
            the review can be saved. Make sure tax or other charges are
            represented in the rows if they are included in the total.
          </p>
        </section>

        {validationError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
          >
            {validationError}
          </div>
        )}

        <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-700">
          <button
            type="submit"
            disabled={isDisabled}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1a361f] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#35603f] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#35603f] dark:hover:bg-[#467a52]"
          >
            {saving ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save corrections
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
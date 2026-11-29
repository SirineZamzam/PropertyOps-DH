
export type DocumentStatus =
  | "PENDING"
  | "PROCESSING"
  | "REVIEW_REQUIRED"
  | "APPROVED"
  | "REJECTED"
  | "FAILED";

export interface Document {
  id: number;
  property_id: number;
  unit_id: number | null;
  original_filename: string;
  content_type: string;
  file_size: number;
  sha256: string;
  status: DocumentStatus;
  created_at: string;
}

export interface InvoiceLineItem {
  description: string | null;
  quantity: string | null;
  unit_price: string | null;
  amount: string | null;
  suggested_category: string | null;
}

export interface DocumentReviewLineItem {
  description: string;
  quantity: string | null;
  unit_price: string | null;
  amount: string;
  category: string;
}

export interface InvoiceData {
  vendor: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  description: string | null;
  subtotal: string | null;
  tax_amount: string | null;
  total_amount: string | null;
  currency: string | null;
  line_items: InvoiceLineItem[];
}

export type DocumentReviewData = Omit<
  Partial<InvoiceData>,
  "line_items"
> & {
  line_items?: DocumentReviewLineItem[];
  rejection_reason?: string | null;
};

export interface DocumentDetail extends Document {
  raw_text: string | null;
  extracted_data: InvoiceData | null;
  reviewed_data: DocumentReviewData | null;
  error_message: string | null;
  expense_ids: number[];
  processed_at: string | null;
  reviewed_at: string | null;
}

export interface DocumentReviewPayload {
  vendor?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  due_date?: string | null;
  description?: string | null;
  subtotal?: string | null;
  tax_amount?: string | null;
  total_amount?: string | null;
  currency?: string | null;
  line_items: DocumentReviewLineItem[];
}

export interface DocumentRejectPayload {
  reason?: string;
}

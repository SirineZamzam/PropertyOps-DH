const API_URL =
  import.meta.env.VITE_API_URL ??
  "http://127.0.0.1:8000/api";

export type FieldErrors = Record<string, string>;

export class ApiError extends Error {
  status: number;
  fieldErrors: FieldErrors;

  constructor(
    message: string,
    status: number,
    fieldErrors: FieldErrors = {},
  ) {
    super(message);

    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

function getFastApiErrors(
  data: unknown,
): {
  message: string;
  fieldErrors: FieldErrors;
} {
  if (typeof data !== "object" || data === null) {
    return {
      message: "Something went wrong.",
      fieldErrors: {},
    };
  }

  const result = data as {
    detail?: unknown;
  };

  if (typeof result.detail === "string") {
    return {
      message: result.detail,
      fieldErrors: {},
    };
  }

  if (Array.isArray(result.detail)) {
    const fieldErrors: FieldErrors = {};

    for (const item of result.detail) {
      if (typeof item !== "object" || item === null) {
        continue;
      }

      const validation = item as {
        loc?: unknown[];
        msg?: string;
      };

      const field = validation.loc
        ?.filter((part) => part !== "body")
        .at(-1);

      if (typeof field === "string" && validation.msg) {
        fieldErrors[field] = validation.msg;
      }
    }

    return {
      message: "Please check the highlighted fields.",
      fieldErrors,
    };
  }

  return {
    message: "Something went wrong.",
    fieldErrors: {},
  };
}

/**
 * Builds headers for authenticated API requests.
 *
 * JSON requests receive an application/json Content-Type.
 * FormData requests do not: the browser sets multipart/form-data
 * and its boundary automatically.
 */
function authHeaders(options: RequestInit = {}): Headers {
  const token = localStorage.getItem(
    "propertyops_access_token",
  );

  const headers = new Headers(options.headers);

  const isFormData =
    typeof FormData !== "undefined" &&
    options.body instanceof FormData;

  if (
    options.body &&
    !headers.has("Content-Type") &&
    !isFormData
  ) {
    headers.set("Content-Type", "application/json");
  }

  if (token) {
    headers.set(
      "Authorization",
      `Bearer ${token}`,
    );
  }

  return headers;
}

async function throwApiError(
  response: Response,
): Promise<never> {
  let data: unknown;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  const { message, fieldErrors } =
    getFastApiErrors(data);

  throw new ApiError(
    message,
    response.status,
    fieldErrors,
  );
}

/**
 * Send a request and parse its JSON response.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(
    `${API_URL}${path}`,
    {
      ...options,
      headers: authHeaders(options),
    },
  );

  if (!response.ok) {
    return throwApiError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const responseText = await response.text();

  if (!responseText) {
    return undefined as T;
  }

  return JSON.parse(responseText) as T;
}

/**
 * Fetch a binary response using the user's authentication token.
 *
 * Used for PDFs and images that need authenticated access.
 */
export async function apiBlob(
  path: string,
): Promise<Blob> {
  const response = await fetch(
    `${API_URL}${path}`,
    {
      method: "GET",
      headers: authHeaders(),
    },
  );

  if (!response.ok) {
    return throwApiError(response);
  }

  return response.blob();
}

/**
 * Download an authenticated file to the user's device.
 */
export async function apiDownload(
  path: string,
  fallbackFilename: string,
): Promise<void> {
  const response = await fetch(
    `${API_URL}${path}`,
    {
      method: "GET",
      headers: authHeaders(),
    },
  );

  if (!response.ok) {
    return throwApiError(response);
  }

  const blob = await response.blob();

  const disposition = response.headers.get(
    "Content-Disposition",
  );

  const filenameMatch = disposition?.match(
    /filename="?([^"]+)"?/i,
  );

  const filename =
    filenameMatch?.[1] ?? fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = objectUrl;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(objectUrl);
}
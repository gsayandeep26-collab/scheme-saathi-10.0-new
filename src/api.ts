// In-memory session/CSRF tokens (never persisted in localStorage)
let csrfToken: string | null = null;
let bearerToken: string | null = null;

export function setAuthTokens(csrf: string | null, sessionToken?: string | null) {
  csrfToken = csrf;
  if (sessionToken !== undefined) {
    bearerToken = sessionToken;
  }
}

export function clearAuthTokens() {
  csrfToken = null;
  bearerToken = null;
}

export function getAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  if (bearerToken) headers["Authorization"] = `Bearer ${bearerToken}`;
  return headers;
}

function defaultTimeoutForUrl(url: string): number {
  if (url.startsWith("/api/chat")) return 25_000;
  if (url.startsWith("/api/rejection/diagnose")) return 20_000;
  if (url.startsWith("/api/schemes/translate-batch")) return 25_000;
  if (url.startsWith("/api/comparator/")) return 35_000;
  if (
    url.startsWith("/api/speech/") ||
    url.startsWith("/api/documents") ||
    url.startsWith("/api/rejection/extract") ||
    url.startsWith("/api/admin/media/") ||
    url.startsWith("/api/admin/ai/")
  ) {
    return 90_000;
  }
  return 25_000;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (bearerToken) {
    headers["Authorization"] = `Bearer ${bearerToken}`;
  }
  if (csrfToken && method !== "GET" && method !== "HEAD") {
    headers["X-CSRF-Token"] = csrfToken;
  }

  const controller = options.signal ? null : new AbortController();
  const timeoutId = controller
    ? window.setTimeout(() => controller.abort(), defaultTimeoutForUrl(url))
    : null;

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      credentials: "include",
      headers,
      signal: options.signal ?? controller?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("The request timed out. Please check your connection and try again.");
    }
    throw new Error("Unable to reach the server. Please check your internet connection and try again.");
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

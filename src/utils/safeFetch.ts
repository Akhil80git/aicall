export interface SafeFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  errorText: string | null;
}

export async function safeJsonFetch<T>(
  url: string,
  init?: RequestInit
): Promise<SafeFetchResult<T>> {
  try {
    const res = await fetch(url, init);
    const raw = await res.text();
    let parsed: T | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as T) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errField =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String((parsed as { error?: unknown }).error ?? '')
          : '';
      return {
        ok: false,
        status: res.status,
        data: parsed,
        errorText: errField || `Request failed (${res.status})`,
      };
    }

    if (!parsed) {
      return {
        ok: false,
        status: res.status,
        data: null,
        errorText: 'Server did not return JSON.',
      };
    }

    return {
      ok: true,
      status: res.status,
      data: parsed,
      errorText: null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      errorText: err instanceof Error ? err.message : 'Network error',
    };
  }
}

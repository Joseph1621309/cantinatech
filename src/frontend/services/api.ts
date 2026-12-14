let authTokenMemory: string | null = null;

export function setAuthToken(token: string | null): void {
  authTokenMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenMemory;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status = 400, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (authTokenMemory) {
    headers.set('Authorization', `Bearer ${authTokenMemory}`);
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    if (!res.ok) {
      throw new ApiClientError('Falha ao exportar relatório.', res.status);
    }
    return (await res.text()) as unknown as T;
  }

  const payload = (await res.json().catch(() => null)) as
    | { success: boolean; data?: T; error?: { code?: string; message?: string } }
    | null;

  if (!res.ok || !payload?.success) {
    throw new ApiClientError(
      payload?.error?.message || `Erro na requisição (${res.status})`,
      res.status,
      payload?.error?.code || 'API_ERROR'
    );
  }

  return payload.data as T;
}

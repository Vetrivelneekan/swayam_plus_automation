import type { APIRequestContext, APIResponse } from '@playwright/test';

export class BaseApi {
  constructor(
    protected readonly request: APIRequestContext,
    protected readonly baseUrl: string
  ) {}

  protected resolveUrl(endpoint: string): string {
    if (/^https?:\/\//i.test(endpoint)) return endpoint;
    const cleanBase = this.baseUrl.replace(/\/+$/, '');
    const cleanPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${cleanBase}${cleanPath}`;
  }

  async get(endpoint: string, headers: Record<string, string> = {}): Promise<APIResponse> {
    return this.request.get(this.resolveUrl(endpoint), { headers });
  }

  async post(
    endpoint: string,
    data?: unknown,
    headers: Record<string, string> = {}
  ): Promise<APIResponse> {
    return this.request.post(this.resolveUrl(endpoint), { data, headers });
  }

  async put(
    endpoint: string,
    data?: unknown,
    headers: Record<string, string> = {}
  ): Promise<APIResponse> {
    return this.request.put(this.resolveUrl(endpoint), { data, headers });
  }

  async patch(
    endpoint: string,
    data?: unknown,
    headers: Record<string, string> = {}
  ): Promise<APIResponse> {
    return this.request.patch(this.resolveUrl(endpoint), { data, headers });
  }

  async delete(endpoint: string, headers: Record<string, string> = {}): Promise<APIResponse> {
    return this.request.delete(this.resolveUrl(endpoint), { headers });
  }

  /**
   * Validates internal SPA API responses against expected shape (Balaji Comment #3).
   * Throws an explicit contract error naming the endpoint, shape mismatch, and UI-only fallback guidance.
   */
  async assertJsonContract<T>(
    response: APIResponse,
    contractName: string,
    validateShape: (payload: unknown) => payload is T,
    expectedDescription: string
  ): Promise<T> {
    const endpoint = response.url();
    const status = response.status();
    if (!response.ok()) {
      const preview = (await response.text().catch(() => '')).slice(0, 200);
      throw new Error(
        `API Contract Failure [${contractName}] on ${endpoint}: expected HTTP 2xx, received HTTP ${status} (${preview}). ` +
          'Dependency note: SWAYAM Plus internal SPA APIs can change without notice — fall back to UI-only validation if endpoint moved.'
      );
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new Error(
        `API Contract Failure [${contractName}] on ${endpoint}: HTTP ${status} returned non-JSON payload. ` +
          'Fall back to UI-only suite or verify API route/auth dependency.'
      );
    }

    if (!validateShape(parsed)) {
      const actualKeys =
        Array.isArray(parsed)
          ? `Array(${parsed.length}) itemKeys=[${parsed[0] && typeof parsed[0] === 'object' ? Object.keys(parsed[0] as Record<string, unknown>).join(', ') : typeof parsed[0]}]`
          : parsed && typeof parsed === 'object'
            ? `Object keys=[${Object.keys(parsed as Record<string, unknown>).join(', ')}]`
            : typeof parsed;
      throw new Error(
        `API Contract Failure [${contractName}] on ${endpoint}: response shape changed! Expected ${expectedDescription}; received ${actualKeys}. ` +
          'Update the API client model or run UI-only specs as fallback.'
      );
    }
    return parsed;
  }
}

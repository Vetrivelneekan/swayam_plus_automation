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
}

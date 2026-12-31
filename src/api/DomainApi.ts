import type { APIRequestContext, APIResponse } from '@playwright/test';
import { STATIC_DATA } from '@data/staticData';
import { Env } from '@utils/EnvUtil';
import { BaseApi } from './BaseApi';

/**
 * Public catalog, discovery & health-level API/page checks.
 */
export class DomainApi extends BaseApi {
  constructor(request: APIRequestContext) {
    super(request, Env.baseUrl);
  }

  async checkHome(): Promise<APIResponse> {
    return this.get('/');
  }

  async checkCatalog(query?: string): Promise<APIResponse> {
    const q = query ? `?q=${encodeURIComponent(query)}` : '';
    return this.get(`/catalog${q}`);
  }

  async checkInternships(): Promise<APIResponse> {
    return this.get('/internships');
  }

  async checkLogin(): Promise<APIResponse> {
    return this.get('/login');
  }

  async getDomains(): Promise<APIResponse> {
    return this.get(STATIC_DATA.apiPatterns.publicDomains);
  }

  async getNcrfLevels(): Promise<APIResponse> {
    return this.get(STATIC_DATA.apiPatterns.publicNcrfLevels);
  }

  async getFeatureFlags(): Promise<APIResponse> {
    return this.get(STATIC_DATA.apiPatterns.publicFeatures);
  }

  async getSkillOptions(): Promise<APIResponse> {
    return this.get(STATIC_DATA.apiPatterns.publicSkillOptions);
  }
}

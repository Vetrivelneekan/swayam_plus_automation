import type { APIRequestContext, APIResponse } from '@playwright/test';
import { Env } from '@utils/EnvUtil';
import { BaseApi } from './BaseApi';

/**
 * Verified SWAYAM Plus Course Catalog & Admin Publishing API endpoints.
 * Paths captured live during closed-loop Preprod walkthrough.
 */
export class CourseApi extends BaseApi {
  constructor(request: APIRequestContext) {
    super(request, Env.baseUrl);
  }

  async getPublicCoursePage(slug: string): Promise<APIResponse> {
    return this.get(`/courses/${encodeURIComponent(slug)}`);
  }

  async getAdminCourses(limit = 1): Promise<APIResponse> {
    return this.get(`/api/v1/catalog/admin/courses?limit=${limit}`);
  }

  async createAdminCourse(payload: Record<string, unknown>): Promise<APIResponse> {
    return this.post('/api/v1/catalog/admin/courses', payload);
  }

  async updateCourseSchedule(slug: string, payload: Record<string, unknown>): Promise<APIResponse> {
    return this.put(`/api/v1/catalog/admin/courses/${encodeURIComponent(slug)}`, payload);
  }

  async setCourseStatus(slug: string, status: 'PUBLISHED' | 'DRAFT' | 'ARCHIVED'): Promise<APIResponse> {
    return this.post(`/api/v1/catalog/admin/courses/${encodeURIComponent(slug)}/status`, { status });
  }

  async submitChangeRequest(slug: string, payload: Record<string, unknown>): Promise<APIResponse> {
    return this.post(`/api/v1/partner/portal/courses/${encodeURIComponent(slug)}/changes`, payload);
  }

  async mapNodalAgency(slug: string, agencySlug: string): Promise<APIResponse> {
    return this.put(`/api/v1/partner/courses/${encodeURIComponent(slug)}/agency`, { agencySlug });
  }
}

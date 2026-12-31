import type { APIRequestContext, APIResponse } from '@playwright/test';
import { Env } from '@utils/EnvUtil';
import { BaseApi } from './BaseApi';

/**
 * Verified SWAYAM Plus Internship & Employer Hiring Pipeline API endpoints.
 */
export class InternshipApi extends BaseApi {
  constructor(request: APIRequestContext) {
    super(request, Env.baseUrl);
  }

  async getLearnerApplications(): Promise<APIResponse> {
    return this.get('/api/v1/internships/me/applications');
  }

  async approveListing(listingId: string): Promise<APIResponse> {
    return this.post(`/api/admin/internships/listings/${encodeURIComponent(listingId)}/approve`);
  }

  async setEmployerTalentSearch(
    employerSlug: string,
    talentSearch: 'DEFAULT' | 'ON' | 'OFF'
  ): Promise<APIResponse> {
    return this.patch(`/api/admin/internships/employers/${encodeURIComponent(employerSlug)}`, {
      talentSearch,
    });
  }

  async applyAsLearner(payload: Record<string, unknown>): Promise<APIResponse> {
    return this.post('/api/v1/internships/me/applications', payload);
  }

  async shortlistApplication(applicationId: string): Promise<APIResponse> {
    return this.post(`/api/v1/employer/applications/${encodeURIComponent(applicationId)}/shortlist`);
  }

  async revealContactPii(applicationId: string): Promise<APIResponse> {
    return this.get(`/api/v1/employer/applications/${encodeURIComponent(applicationId)}/contact`);
  }

  async setApplicationOutcome(
    applicationId: string,
    outcome: 'OFFERED' | 'ACCEPTED' | 'JOINED' | 'NOT_SELECTED'
  ): Promise<APIResponse> {
    return this.post(`/api/v1/employer/applications/${encodeURIComponent(applicationId)}/outcome`, {
      outcome,
    });
  }
}

import type { APIRequestContext, APIResponse } from '@playwright/test';
import { Env } from '@utils/EnvUtil';
import { BaseApi } from './BaseApi';

/**
 * Verified SWAYAM Plus Partner Proposal & Admin Governance API endpoints.
 */
export class PartnerApi extends BaseApi {
  constructor(request: APIRequestContext) {
    super(request, Env.baseUrl);
  }

  async getAdminPartners(page = 1, limit = 1, status = 'ACTIVE'): Promise<APIResponse> {
    return this.get(`/api/v1/partner/admin/partners?page=${page}&limit=${limit}&status=${encodeURIComponent(status)}`);
  }

  async getPartnerAgencies(): Promise<APIResponse> {
    return this.get('/api/v1/partner/agencies');
  }

  async forwardOverviewVerdict(proposalId: string, payload: Record<string, unknown>): Promise<APIResponse> {
    return this.post(
      `/api/v1/onboarding/admin/proposals/${encodeURIComponent(proposalId)}/overview-verdict`,
      payload
    );
  }

  async submitProposalDetails(proposalId: string, payload: Record<string, unknown>): Promise<APIResponse> {
    return this.post(
      `/api/v1/partner/portal/proposals/${encodeURIComponent(proposalId)}/details`,
      payload
    );
  }

  async recordProposalDecision(proposalId: string, payload: Record<string, unknown>): Promise<APIResponse> {
    return this.post(
      `/api/v1/onboarding/admin/proposals/${encodeURIComponent(proposalId)}/decision`,
      payload
    );
  }

  async updateCourseEditPolicy(
    partnerSlug: string,
    payload: { deliveryCreditFees?: boolean; assessmentCertification?: boolean; curriculum?: boolean }
  ): Promise<APIResponse> {
    return this.patch(
      `/api/v1/partner/admin/partners/${encodeURIComponent(partnerSlug)}/course-edit-policy`,
      payload
    );
  }
}

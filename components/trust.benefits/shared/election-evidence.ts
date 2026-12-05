/** Evidence consumed by Benefits; Elections remains the record/write authority. */
export interface BenefitElectionEvidence {
  id: string;
  workerId: string;
  employerId: string;
  benefitIds: string[] | null;
  policyId: string | null;
  startYmd: string;
  endYmd: string | null;
  relationshipIds: string[] | null;
  enrollmentType: string | null;
  data: unknown;
}

export interface BenefitElectionView extends BenefitElectionEvidence {
  workerName: string | null;
  policyName: string | null;
  effectivePolicyId: string | null;
  employerName: string | null;
  benefits: { id: string; name: string }[];
  relationships: { id: string; label: string; coveredWorkerId: string | null }[];
}

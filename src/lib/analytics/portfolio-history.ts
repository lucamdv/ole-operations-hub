export interface PortfolioPosition {
  as_of: string;
  active_policies: number;
  suspended_policies: number;
  cancelled_policies: number;
  assessed_policies: number;
  delinquent_policies: number;
  threshold_days: number;
}

export function positionDelinquencyRate(position: PortfolioPosition) {
  const { active_policies, assessed_policies, delinquent_policies } = position;
  return active_policies && active_policies === assessed_policies
    ? delinquent_policies / active_policies
    : null;
}

/** UI labels and tones for exchange states — docs/PRODUCT_SPEC.md §7, DESIGN_SYSTEM.md §5. */
export const EXCHANGE_STATUS_UI = {
  REQUESTED: { label: "Requested", tone: "clay" },
  PROPOSED: { label: "Swap proposed", tone: "clay" },
  ACCEPTED: { label: "Coordinating", tone: "sage" },
  READY: { label: "Ready to exchange", tone: "sage-solid" },
  AWAITING_CONFIRMATION: { label: "Confirm handover", tone: "ochre" },
  COMPLETED: { label: "Completed", tone: "ink" },
  DECLINED: { label: "Declined", tone: "muted" },
  CANCELLED: { label: "Cancelled", tone: "muted" },
  EXPIRED: { label: "Expired", tone: "muted" },
  DISPUTED: { label: "Under review", tone: "brick" },
} as const;

export type ExchangeStatus = keyof typeof EXCHANGE_STATUS_UI;
export type StatusTone = (typeof EXCHANGE_STATUS_UI)[ExchangeStatus]["tone"];

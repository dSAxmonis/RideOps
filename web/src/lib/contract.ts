/**
 * Every backend response and request shape lives here so the frontend can be
 * reconciled against the API in one place.
 */
import { z } from "zod";

const nullableString = z.string().nullish().transform((value) => value ?? null);
const nullableNumber = z.number().nullish().transform((value) => value ?? null);

/** `try_l1_fix` is no longer emitted but stays parseable for older records. */
export const VERDICTS = [
  "likely_known_issue",
  "try_l1_fix",
  "needs_info",
  "ready_to_escalate",
] as const;
export const verdictSchema = z.enum(VERDICTS);
export type Verdict = z.infer<typeof verdictSchema>;

export const confidenceBandSchema = z.enum(["high", "medium", "low"]);
export type ConfidenceBand = z.infer<typeof confidenceBandSchema>;

export const DECISION_ACTIONS = ["escalated", "resolved_at_l1", "requested_info"] as const;
export const decisionActionSchema = z.enum(DECISION_ACTIONS);
export type DecisionAction = z.infer<typeof decisionActionSchema>;

export const healthSchema = z.looseObject({});

export const ticketSummarySchema = z.looseObject({
  ticket_id: z.string(),
  created_at: z.string(),
  channel: nullableString,
  client_name: nullableString,
  client_tier: nullableString,
  category: nullableString,
  priority: z.string().transform((value) => value.trim().toUpperCase()),
  description: z.string().nullish().transform((value) => value ?? ""),
  assigned_agent: nullableString,
  status: z.string(),
  escalated_to_eng: z.boolean(),
});
export type TicketSummary = z.infer<typeof ticketSummarySchema>;

export const ticketListSchema = z.object({
  items: z.array(ticketSummarySchema),
  total: z.number().int().nonnegative(),
});
export type TicketList = z.infer<typeof ticketListSchema>;

/** Post-triage fields are null while a ticket is open. */
export const ticketSchema = ticketSummarySchema.extend({
  client_id: nullableString,
  first_response_at: nullableString,
  eng_ticket_id: nullableString,
  eng_handoffs: nullableNumber,
  eng_outcome: nullableString,
  first_closed_at: nullableString,
  final_closed_at: nullableString,
  reopen_count: nullableNumber,
  csat_score: nullableNumber,
});
export type Ticket = z.infer<typeof ticketSchema>;

export const checklistItemSchema = z.object({
  key: z.string(),
  label: z.string(),
  required: z.boolean(),
  done: z.boolean(),
  proof: z.string().nullish().transform((value) => value ?? ""),
  proof_hint: z.string().nullish().transform((value) => value ?? ""),
});
export type ChecklistItem = z.infer<typeof checklistItemSchema>;

export const similarTicketSchema = z.object({
  ticket_id: z.string(),
  description: z.string().nullish().transform((value) => value ?? ""),
  category: nullableString,
  eng_outcome: nullableString,
  similarity: z.number(),
  closed_at: nullableString,
});
export type SimilarTicket = z.infer<typeof similarTicketSchema>;

export const knownIssueMatchSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  title: z.string(),
  duplicate_count: z.number(),
  last_seen: nullableString,
});
export type KnownIssueMatch = z.infer<typeof knownIssueMatchSchema>;

export const playbookSchema = z.object({
  title: z.string(),
  steps: z.array(z.string()),
  draft: z.boolean(),
});
export type Playbook = z.infer<typeof playbookSchema>;

export const precheckResponseSchema = z.object({
  ticket_id: z.string(),
  verdict: verdictSchema,
  confidence_band: confidenceBandSchema,
  reasons: z.array(z.string()),
  checklist: z.array(checklistItemSchema),
  similar: z.array(similarTicketSchema),
  suggested_action: z.string().nullish().transform((value) => value ?? ""),
  override_allowed: z.literal(true),
  mode: z.enum(["monitor", "enforce"]).optional(),
  escalation_gated: z.boolean().optional(),
  known_issue: knownIssueMatchSchema.nullish().transform((value) => value ?? null),
  playbook: playbookSchema.nullish().transform((value) => value ?? null),
});
export type PrecheckResponse = z.infer<typeof precheckResponseSchema>;

/** Proof text per checklist key. */
export type Evidence = Record<string, string>;

export interface PrecheckRequest {
  evidence: Evidence;
  note?: string;
}

export interface DecisionRequest {
  action: DecisionAction;
  /** Null only when the check could not be loaded, so no verdict was shown. */
  verdict_shown: Verdict | null;
  /** The server recomputes the verdict from this map. */
  evidence: Evidence;
  override_reason?: string;
  agent: string;
}

export const decisionResponseSchema = z.looseObject({});

export const ASSIST_TASKS = ["proof_check", "handoff_note", "client_reply"] as const;
export type AssistTask = (typeof ASSIST_TASKS)[number];
export const REPLY_KINDS = ["missing_info", "known_issue", "how_to", "config", "escalated"] as const;
export type ReplyKind = (typeof REPLY_KINDS)[number];

export interface AssistRequest {
  task: AssistTask;
  evidence: Evidence;
  note?: string;
  reply_kind?: ReplyKind;
}

export const assistResponseSchema = z.object({
  ticket_id: z.string(),
  task: z.enum(ASSIST_TASKS),
  text: z.string(),
  flags: z.array(
    z.object({ key: z.string(), label: z.string(), looks_ok: z.boolean(), comment: z.string() }),
  ),
  reply_kind: z.enum(REPLY_KINDS).nullable(),
  verdict: verdictSchema,
  notice: z.string(),
});
export type AssistResponse = z.infer<typeof assistResponseSchema>;

export const weekSchema = z.object({
  week_start: z.string(),
  partial: z.boolean(),
  arrivals: nullableNumber,
  closures: nullableNumber,
  net_flow: nullableNumber,
  avg_open_7d: nullableNumber,
  avoidable_escalation_share: nullableNumber,
  reopen_rate: nullableNumber,
  p1p2_median_close_h: nullableNumber,
  csat_avg: nullableNumber,
  csat_response_rate: nullableNumber,
});
export type WeekMetrics = z.infer<typeof weekSchema>;

export const weeklyMetricsSchema = z.object({ weeks: z.array(weekSchema) });
export type WeeklyMetrics = z.infer<typeof weeklyMetricsSchema>;

const backtestVerdictSchema = z.looseObject({
  flagged: z.number(),
  correct: z.number(),
  precision: nullableNumber,
  base_rate: nullableNumber,
  lift: nullableNumber,
  target_outcomes: z.array(z.string()).default([]),
});

const backtestRunSchema = z.looseObject({
  window: z.looseObject({ start: z.string(), end: z.string() }).nullish(),
  policy_version: nullableString,
  escalations: nullableNumber,
  flagged_by_verdict: z.record(z.string(), z.number()).default({}),
  precision_by_verdict: z.record(z.string(), backtestVerdictSchema).default({}),
  held_for_review: z
    .looseObject({
      count: z.number(),
      avoidable: z.number(),
      precision_avoidable: nullableNumber,
      base_rate_avoidable: nullableNumber,
      recall_avoidable: nullableNumber,
    })
    .nullish(),
  advisory_flags: z
    .looseObject({ count: z.number(), avoidable: z.number(), true_bugs_flagged: z.number() })
    .nullish(),
  fixed_bugs_delayed: z
    .looseObject({
      count: z.number(),
      fixed_total: nullableNumber,
      rate: nullableNumber,
      by_verdict: z.record(z.string(), z.number()).default({}),
    })
    .nullish(),
  p1: z.looseObject({ total: nullableNumber, misses: z.number() }).nullish(),
  assumptions: z.array(z.string()).default([]),
  // Required: a result without its label must not render as a plain result.
  result_label: z.string().min(1),
  clean_holdout: z.boolean(),
});
export type BacktestRun = z.infer<typeof backtestRunSchema>;

export const backtestSchema = backtestRunSchema.extend({
  methodology_note: z.string().min(1),
  history_hold_v2: backtestRunSchema.nullish(),
  original_pre_change: backtestRunSchema.nullish(),
});
export type Backtest = z.infer<typeof backtestSchema>;

export const BACKLOG_ACTIONS = ["cleared", "waiting_client", "reopened"] as const;
export const backlogActionSchema = z.enum(BACKLOG_ACTIONS);
export type BacklogAction = z.infer<typeof backlogActionSchema>;

export interface BacklogActionRequest {
  action: BacklogAction;
  agent: string;
  note?: string;
}

export const backlogActionResponseSchema = z.looseObject({});

export const burndownLaneSchema = z.object({
  lane: z.string(),
  label: z.string(),
  count: z.number(),
  owner: nullableString,
  next_action: nullableString,
});
export type BurndownLane = z.infer<typeof burndownLaneSchema>;

export const burndownItemSchema = z.object({
  ticket_id: z.string(),
  priority: z.string().transform((value) => value.trim().toUpperCase()),
  client_name: nullableString,
  category: nullableString,
  description: z.string().nullish().transform((value) => value ?? ""),
  assigned_agent: nullableString,
  status: z.string(),
  eng_outcome: nullableString,
  age_hours: z.number(),
  handoffs: nullableNumber,
  reopen_count: nullableNumber,
  lane: z.string(),
  owner: nullableString,
  next_action: nullableString,
  status_mismatch: z.boolean(),
  state: z.string().nullish().transform((value) => value ?? "open"),
  last_action_at: nullableString,
});
export type BurndownItem = z.infer<typeof burndownItemSchema>;

export const burndownSchema = z.object({
  snapshot_at: nullableString,
  open_at_snapshot: z.number(),
  open_now: z.number(),
  cleared: z.number(),
  lanes: z.array(burndownLaneSchema),
  items: z.array(burndownItemSchema),
});
export type Burndown = z.infer<typeof burndownSchema>;

export const liveMetricsSchema = z.object({
  open_at_snapshot: z.number(),
  open_now: z.number(),
  cleared: z.number(),
  decisions_total: z.number(),
  by_action: z.looseObject({
    escalated: z.number().default(0),
    resolved_at_l1: z.number().default(0),
    requested_info: z.number().default(0),
  }),
  overrides: z.number(),
  override_rate: nullableNumber,
  escalations_avoided: z.number(),
  by_lane_cleared: z.record(z.string(), z.number()).default({}),
  by_day: z
    .array(z.object({ day: z.string(), decisions: z.number(), cleared: z.number() }))
    .default([]),
  storage: nullableString,
  durable: z.boolean(),
});
export type LiveMetrics = z.infer<typeof liveMetricsSchema>;

export const knownIssuesSchema = z.object({
  items: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      title: z.string(),
      category: nullableString,
      duplicate_count: z.number(),
      last_seen: nullableString,
    }),
  ),
});
export type KnownIssues = z.infer<typeof knownIssuesSchema>;

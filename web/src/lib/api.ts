import type { z } from "zod";
import {
  assistResponseSchema,
  backlogActionResponseSchema,
  backtestSchema,
  burndownSchema,
  decisionResponseSchema,
  knownIssuesSchema,
  liveMetricsSchema,
  precheckResponseSchema,
  ticketListSchema,
  ticketSchema,
  weeklyMetricsSchema,
  type AssistRequest,
  type BacklogActionRequest,
  type DecisionRequest,
  type PrecheckRequest,
  type TicketSummary,
} from "@/lib/contract";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail?: string,
  ) {
    super(detail ?? code);
    this.name = "ApiError";
  }
}

export const isOverrideRequiredError = (error: unknown) =>
  error instanceof ApiError && error.status === 422 && /override_reason/.test(error.detail ?? "");

export const isWakingError = (error: unknown) =>
  error instanceof ApiError && error.status === 503 && error.code === "upstream_unavailable";

const MAX_WAKE_RETRIES = 4;
export const WAKE_RETRY_DELAY_MS = 2_000;

export const shouldRetry = (failureCount: number, error: unknown) =>
  isWakingError(error) && failureCount < MAX_WAKE_RETRIES;

function detailFrom(body: unknown) {
  if (typeof body !== "object" || body === null) return undefined;
  const { detail } = body as { detail?: unknown };
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail)) return undefined;
  const messages = detail
    .map((item: unknown) =>
      typeof item === "object" && item !== null && "msg" in item ? String(item.msg) : "",
    )
    .filter(Boolean);
  return messages.length > 0 ? messages.join("; ") : undefined;
}

async function request<S extends z.ZodType>(
  path: string,
  schema: S,
  init?: { method: "POST"; body: unknown; signal?: AbortSignal } | { signal?: AbortSignal },
): Promise<z.output<S>> {
  const hasBody = init !== undefined && "body" in init;
  let response: Response;
  try {
    response = await fetch(`/api/proxy/${path}`, {
      method: hasBody ? "POST" : "GET",
      headers: hasBody ? { "Content-Type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(init.body) : undefined,
      signal: init?.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "network");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code =
      typeof body === "object" && body !== null && "error" in body
        ? String((body as { error: unknown }).error)
        : "request_failed";
    throw new ApiError(response.status, code, detailFrom(body));
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(response.status, "contract_mismatch");
  return parsed.data;
}

export interface TicketFilters {
  status: "open" | "all";
  agent?: string;
  category?: string;
  priority?: string;
  q?: string;
}

const PAGE_SIZE = 200;
export const MAX_QUEUE_TICKETS = 2_000;

export interface TicketQueue {
  items: TicketSummary[];
  total: number;
  truncated: boolean;
}

/** The queue is sorted across all pages, so every page must be loaded first. */
export async function fetchQueue(filters: TicketFilters, signal?: AbortSignal): Promise<TicketQueue> {
  const loadPage = (offset: number) => {
    const params = new URLSearchParams({
      status: filters.status,
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    for (const key of ["agent", "category", "priority", "q"] as const) {
      const value = filters[key];
      if (value) params.set(key, value);
    }
    return request(`tickets?${params}`, ticketListSchema, { signal });
  };

  const first = await loadPage(0);
  const offsets: number[] = [];
  for (let offset = PAGE_SIZE; offset < Math.min(first.total, MAX_QUEUE_TICKETS); offset += PAGE_SIZE) {
    offsets.push(offset);
  }
  const rest = await Promise.all(offsets.map(loadPage));
  const byId = new Map<string, TicketSummary>();
  for (const page of [first, ...rest]) {
    for (const ticket of page.items) byId.set(ticket.ticket_id, ticket);
  }
  return { items: [...byId.values()], total: first.total, truncated: first.total > byId.size };
}

const ticketPath = (id: string) => `tickets/${encodeURIComponent(id)}`;

export const fetchTicket = (id: string, signal?: AbortSignal) =>
  request(ticketPath(id), ticketSchema, { signal });

export const runPrecheck = (id: string, body: PrecheckRequest, signal?: AbortSignal) =>
  request(`${ticketPath(id)}/precheck`, precheckResponseSchema, { method: "POST", body, signal });

export const submitDecision = (id: string, body: DecisionRequest) =>
  request(`${ticketPath(id)}/decisions`, decisionResponseSchema, { method: "POST", body });

export const isAssistOffError = (error: unknown) => error instanceof ApiError && error.status === 501;

export const runAssist = (id: string, body: AssistRequest) =>
  request(`${ticketPath(id)}/assist`, assistResponseSchema, { method: "POST", body });

export const fetchWeekly = (signal?: AbortSignal) =>
  request("metrics/weekly", weeklyMetricsSchema, { signal });

export const fetchBacktest = (signal?: AbortSignal) =>
  request("metrics/backtest", backtestSchema, { signal });

export const fetchBurndown = (signal?: AbortSignal) =>
  request("backlog/burndown", burndownSchema, { signal });

export const submitBacklogAction = (id: string, body: BacklogActionRequest) =>
  request(`backlog/${encodeURIComponent(id)}/actions`, backlogActionResponseSchema, {
    method: "POST",
    body,
  });

export const fetchLiveMetrics = (signal?: AbortSignal) =>
  request("metrics/live", liveMetricsSchema, { signal });

export const fetchKnownIssues = (signal?: AbortSignal) =>
  request("known-issues", knownIssuesSchema, { signal });

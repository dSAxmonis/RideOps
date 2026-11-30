"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, isAssistOffError, runAssist } from "@/lib/api";
import type { AssistRequest, AssistResponse, AssistTask, Evidence, ReplyKind } from "@/lib/contract";
import { buttonClass } from "@/components/QueryStates";

const TASK_BUTTON: Record<AssistTask, string> = {
  proof_check: "Check my proof",
  handoff_note: "Write engineering note",
  client_reply: "Draft client reply",
};

const REPLY_LABEL: Record<ReplyKind, string> = {
  missing_info: "Ask for missing info",
  known_issue: "Known issue update",
  how_to: "How-to steps",
  config: "Config suggestion",
  escalated: "Sent to engineering",
};

function failureMessage(error: unknown) {
  if (isAssistOffError(error)) return "AI assistant is not set up on this server.";
  if (error instanceof ApiError && error.detail) return error.detail;
  return "AI assistant did not answer. Try again.";
}

function Result({ data }: { data: AssistResponse }) {
  const [copied, setCopied] = useState(false);
  const isDraft = data.task !== "proof_check";
  return (
    <div className="mt-3 space-y-3" aria-live="polite">
      {data.flags.length > 0 ? (
        <ul className="space-y-1.5">
          {data.flags.map((flag) => (
            <li key={flag.key} className="flex gap-2">
              <span className={flag.looks_ok ? "text-good" : "text-critical-text"} aria-hidden>
                {flag.looks_ok ? "✓" : "!"}
              </span>
              <span>
                <span className="font-medium">{flag.label}:</span> {flag.comment}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {isDraft ? (
        <>
          <label htmlFor="ai-draft" className="sr-only">
            AI draft
          </label>
          <textarea
            id="ai-draft"
            readOnly
            rows={8}
            value={data.text}
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm"
          />
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              void navigator.clipboard?.writeText(data.text).then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : "Copy draft"}
          </button>
        </>
      ) : (
        <p>{data.text}</p>
      )}
      <p className="text-[13px] text-ink-2">{data.notice}</p>
    </div>
  );
}

export function AiAssistPanel({
  ticketId,
  evidence,
  note,
}: {
  ticketId: string;
  evidence: Evidence;
  note: string;
}) {
  const [replyKind, setReplyKind] = useState<ReplyKind | "">("");
  const assist = useMutation({ mutationFn: (body: AssistRequest) => runAssist(ticketId, body) });

  const ask = (task: AssistTask) =>
    assist.mutate({
      task,
      evidence,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(task === "client_reply" && replyKind ? { reply_kind: replyKind } : {}),
    });

  return (
    <section className="card" aria-labelledby="ai-assist-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="ai-assist-title" className="card-title">
          AI Assistant
        </h3>
        <p className="text-[13px] text-ink-2">Drafts and flags only. You decide and you send.</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(Object.keys(TASK_BUTTON) as AssistTask[]).map((task) => (
          <button
            key={task}
            type="button"
            className={buttonClass}
            disabled={assist.isPending}
            onClick={() => ask(task)}
          >
            {TASK_BUTTON[task]}
          </button>
        ))}
        <label className="sr-only" htmlFor="ai-reply-kind">
          Client reply type
        </label>
        <select
          id="ai-reply-kind"
          value={replyKind}
          onChange={(event) => setReplyKind(event.target.value as ReplyKind | "")}
          className="min-h-10 rounded-xl border border-line bg-surface px-3 text-sm"
        >
          <option value="">Reply type: match the check</option>
          {(Object.keys(REPLY_LABEL) as ReplyKind[]).map((kind) => (
            <option key={kind} value={kind}>
              {REPLY_LABEL[kind]}
            </option>
          ))}
        </select>
      </div>
      {assist.isPending ? (
        <p role="status" className="mt-3 text-ink-2">
          AI is writing…
        </p>
      ) : null}
      {assist.isError ? (
        <p role="alert" className="mt-3 text-critical-text">
          {failureMessage(assist.error)}
        </p>
      ) : null}
      {assist.data && !assist.isPending ? <Result data={assist.data} /> : null}
    </section>
  );
}

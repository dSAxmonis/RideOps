import { describe, expect, it } from "vitest";
import { resolveProxyTarget } from "@/lib/server/allowlist";

const none = new URLSearchParams();

describe("resolveProxyTarget", () => {
  it("allows contract paths", () => {
    expect(resolveProxyTarget("GET", ["health"], none)?.path).toBe("/health");
    expect(resolveProxyTarget("GET", ["metrics", "weekly"], none)?.path).toBe("/metrics/weekly");
    expect(resolveProxyTarget("GET", ["tickets", "T-1"], none)?.path).toBe("/tickets/T-1");
    expect(resolveProxyTarget("POST", ["tickets", "T-1", "precheck"], none)?.path).toBe(
      "/tickets/T-1/precheck",
    );
    expect(resolveProxyTarget("POST", ["tickets", "T-1", "assist"], none)?.path).toBe(
      "/tickets/T-1/assist",
    );
  });

  it("allows the burn-down endpoints", () => {
    expect(resolveProxyTarget("GET", ["backlog", "burndown"], none)?.path).toBe("/backlog/burndown");
    expect(resolveProxyTarget("GET", ["metrics", "live"], none)?.path).toBe("/metrics/live");
    expect(resolveProxyTarget("GET", ["known-issues"], none)?.path).toBe("/known-issues");
    expect(resolveProxyTarget("POST", ["backlog", "T-1", "actions"], none)?.path).toBe(
      "/backlog/T-1/actions",
    );
  });

  it("keeps only known query parameters", () => {
    const search = new URLSearchParams("q=late&limit=5&admin=1");
    expect(resolveProxyTarget("GET", ["tickets"], search)?.query).toBe("?q=late&limit=5");
  });

  it.each([
    ["GET", ["admin"]],
    ["GET", ["tickets", ".."]],
    ["GET", ["tickets", "a%2Fb"]],
    ["GET", ["tickets", "T-1", "precheck"]],
    ["GET", ["tickets", "T-1", "assist"]],
    ["POST", ["tickets"]],
    ["POST", ["tickets", "T-1", "delete"]],
    ["DELETE", ["tickets", "T-1"]],
    ["GET", ["metrics", "secret"]],
    ["POST", ["backlog", "burndown"]],
    ["GET", ["backlog", "T-1", "actions"]],
    ["POST", ["backlog", "..", "actions"]],
    ["POST", ["known-issues"]],
  ])("rejects %s %j", (method, segments) => {
    expect(resolveProxyTarget(method, segments, none)).toBeNull();
  });
});

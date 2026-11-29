import { describe, expect, it } from "vitest";
import { normalizeActivity } from "../../src/pages/app/Activity";

describe("activity RPC response", () => {
  it("reads the lookup and capture buckets returned by the activity migration", () => {
    expect(normalizeActivity({
      days: 30, since: "2026-11-01", timezone: "UTC",
      daily_counts: [{ date: "2026-11-29", lookups: 7, captures: 2 }],
      by_agent: [{ connection_id: "a", name: "Codex", lookups: 7, captures: 2 }],
      recent_lookups: [{ at: "2026-11-29T01:00:00Z", name: "Codex", operation: "get_conversation", success: false }],
      totals: { lookups: 7, captures: 2, failures: 1 },
    })).toEqual({
      daily: [{ date: "2026-11-29", count: 9 }],
      by_agent: [{ connection_id: "a", name: "Codex", count: 9 }],
      recent_lookups: [{ at: "2026-11-29T01:00:00Z", connection_name: "Codex", query: "get conversation · failed" }],
      total: 9,
    });
    expect(normalizeActivity({ daily_counts: [{ date: "2026-11-29", lookups: 7, captures: "bad" }], by_agent: [], recent_lookups: [] })).toBeNull();
  });
  it("reads the deployed daily_counts and totals fields", () => {
    expect(normalizeActivity({
      daily_counts: [{ date: "2026-11-28", count: 3 }],
      by_agent: [{ connection_id: "a", name: "Editor", count: 3 }],
      recent_lookups: [{ at: "2026-11-28T12:00:00Z", query: "context", connection_name: "Editor" }],
      totals: { requests: 3 },
    })).toEqual({ daily: [{ date: "2026-11-28", count: 3 }], by_agent: [{ connection_id: "a", name: "Editor", count: 3 }], recent_lookups: [{ at: "2026-11-28T12:00:00Z", query: "context", connection_name: "Editor" }], total: 3 });
  });
  it("handles null SQL aggregates as an empty activity result", () => {
    expect(normalizeActivity({ daily_counts: null, by_agent: null, recent_lookups: null, totals: null })).toEqual({ daily: [], by_agent: [], recent_lookups: [], total: 0 });
  });
  it("rejects malformed data rather than crashing or presenting false counts", () => {
    expect(normalizeActivity({ daily_counts: [null], by_agent: [], recent_lookups: [] })).toBeNull();
    expect(normalizeActivity({ daily_counts: [{ date: "bad", count: 1 }], by_agent: [], recent_lookups: [] })).toBeNull();
    expect(normalizeActivity({ error: "denied" })).toBeNull();
  });
});

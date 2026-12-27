import { describe, expect, it } from "vitest";
import { limitView, usageView } from "./usage";

describe("limitView", () => {
  it("reports neutral below limit, warning when unenforced at limit, danger when enforced", () => {
    expect(limitView(2, 5, true)).toEqual({
      used: 2,
      limit: 5,
      text: "2 of 5",
      tone: "neutral",
      floor: false,
    });
    expect(limitView(5, 5, false)).toMatchObject({ tone: "warning", text: "5 of 5" });
    expect(limitView(6, 5, true, true)).toMatchObject({
      tone: "danger",
      text: "6 of 5",
      floor: true,
    });
    expect(limitView(4, null, true)).toMatchObject({
      tone: "neutral",
      text: "4 (no limit)",
    });
  });
});

describe("usageView", () => {
  it("combines entitlements and counts and reports missing pieces", () => {
    const full = usageView(
      {
        planKey: "example_plan",
        status: "active",
        limits: { seats: 3, registrations: null },
        enforced: true,
      },
      { seats: 2, registrations: 4, registrationsCut: false },
    );
    expect(full.planKey).toBe("example_plan");
    expect(full.planLabel).toBe("Example plan");
    expect(full.status).toBe("Active");
    expect(full.enforced).toBe(true);
    expect(full.seats?.text).toBe("2 of 3");
    expect(full.registrations?.text).toBe("4 (no limit)");
    expect(full.unavailable).toEqual([]);

    const missing = usageView(null, null);
    expect(missing.planKey).toBeNull();
    expect(missing.planLabel).toBe("Unavailable");
    expect(missing.seats).toBeNull();
    expect(missing.registrations).toBeNull();
    expect(missing.unavailable).toHaveLength(2);
  });
});

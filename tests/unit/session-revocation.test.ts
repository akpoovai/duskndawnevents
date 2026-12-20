import { describe, expect, it } from "vitest";
import { revocationWaitMs } from "../../app/lib/session-revocation";

describe("session revocation clock", () => {
  it("does not wait once the sign-in second has passed", () => {
    expect(revocationWaitMs(1_000, 10_000_000)).toBe(0);
    expect(revocationWaitMs(Number.NaN, 1_000)).toBe(0);
  });

  it("waits until the next whole second after sign-in", () => {
    expect(revocationWaitMs(10, 10_500)).toBe(500);
    expect(revocationWaitMs(10.9, 10_200)).toBe(800);
  });

  it("caps a future sign-in clock so logout cannot hang", () => {
    expect(revocationWaitMs(100, 0)).toBe(2000);
  });
});

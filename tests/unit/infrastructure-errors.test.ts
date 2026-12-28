import { describe, expect, it } from "vitest";
import { mapInfrastructureError } from "../../app/lib/infrastructure-errors";

describe("mapInfrastructureError", () => {
  it("maps Firestore quota errors", () => {
    const mapped = mapInfrastructureError({ code: 8, message: "Quota exceeded." });
    expect(mapped?.status).toBe(503);
    expect(mapped?.message).toMatch(/usage limits/i);
  });

  it("maps permission denied", () => {
    const mapped = mapInfrastructureError({ code: 7, message: "7 PERMISSION_DENIED: missing access" });
    expect(mapped?.message).toMatch(/Datastore User/i);
  });

  it("returns null for unrelated errors", () => {
    expect(mapInfrastructureError(new Error("Validation failed."))).toBeNull();
  });
});
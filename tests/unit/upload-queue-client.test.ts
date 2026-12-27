import { describe, expect, it } from "vitest";
import { idempotencyKeyFromFingerprint } from "../../app/lib/upload-file-fingerprint";
import { isTransientUploadError, retryDelayMs } from "../../app/lib/upload-queue-client";
import { UPLOAD_QUEUE_CONFIG } from "../../app/lib/upload-queue-config";

describe("upload queue helpers", () => {
  it("classifies transient vs permanent errors", () => {
    expect(isTransientUploadError("Network error.")).toBe(true);
    expect(isTransientUploadError("Upload failed (503).", 503)).toBe(true);
    expect(isTransientUploadError("A valid idempotency key is required.", 400)).toBe(false);
    expect(isTransientUploadError("Idempotency key was already used for a different file.", 409)).toBe(false);
  });

  it("uses exponential backoff", () => {
    expect(retryDelayMs(1)).toBe(UPLOAD_QUEUE_CONFIG.retryBaseDelayMs);
    expect(retryDelayMs(2)).toBe(UPLOAD_QUEUE_CONFIG.retryBaseDelayMs * 2);
    expect(retryDelayMs(3)).toBe(UPLOAD_QUEUE_CONFIG.retryBaseDelayMs * 4);
  });

  it("builds stable idempotency keys", () => {
    const a = idempotencyKeyFromFingerprint("event-1", "fp-abc");
    const b = idempotencyKeyFromFingerprint("event-1", "fp-abc");
    const c = idempotencyKeyFromFingerprint("event-1", "fp-xyz");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.length).toBeLessThanOrEqual(128);
  });
});
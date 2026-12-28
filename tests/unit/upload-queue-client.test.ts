import { describe, expect, it } from "vitest";
import { newQueueIdempotencyKey } from "../../app/lib/upload-queue-keys";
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

  it("assigns a fresh idempotency key per queue item (no content-based dedupe)", () => {
    const eventId = "event-1";
    const keys = new Set(Array.from({ length: 50 }, () => newQueueIdempotencyKey(eventId)));
    expect(keys.size).toBe(50);
    for (const key of keys) {
      expect(key.length).toBeLessThanOrEqual(128);
      expect(/^[A-Za-z0-9_-]+$/.test(key)).toBe(true);
    }
  });
});
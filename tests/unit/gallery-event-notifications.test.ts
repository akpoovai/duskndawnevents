import { describe, expect, it } from "vitest";
import { escapeHtml } from "../../app/lib/studio/notification-templates";

describe("gallery event notification templates", () => {
  it("escapes HTML in dynamic copy", () => {
    expect(escapeHtml(`Tom & "Jerry" <test>`)).toBe("Tom &amp; &quot;Jerry&quot; &lt;test&gt;");
  });
});
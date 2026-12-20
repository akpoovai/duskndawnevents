import { describe, expect, it } from "vitest";
import { ClientRecordClearError, clientRecordClearPhrase, commitDeletes } from "../../app/lib/studio/client-record-clear";

describe("client record clear", () => {
  it("builds the confirmation from the current count", () => {
    expect(clientRecordClearPhrase(0)).toBe("CLEAR 0");
    expect(clientRecordClearPhrase(12)).toBe("CLEAR 12");
    expect(clientRecordClearPhrase(-1)).toBe("");
    expect(clientRecordClearPhrase(1.5)).toBe("");
  });

  it("does not report complete success when a batch fails", async () => {
    const commits: number[] = [];
    await expect(
      commitDeletes(["a", "b", "c"], async (chunk) => {
        if (commits.length === 1) throw new Error("batch failed");
        commits.push(chunk.length);
      }, 1),
    ).rejects.toMatchObject({ name: "ClientRecordClearError", deleted: 1 });
    expect(commits).toEqual([1]);
    try {
      await commitDeletes(["a", "b"], async () => {
        throw new Error("batch failed");
      }, 1);
    } catch (error) {
      expect(error).toBeInstanceOf(ClientRecordClearError);
      expect((error as ClientRecordClearError).message).toBe(
        "Cleared 0 client records before the operation stopped. The remaining records were kept.",
      );
    }
  });

  it("returns the removed count only after every batch commits", async () => {
    const seen: string[][] = [];
    const cleared = await commitDeletes(["a", "b", "c"], async (chunk) => {
      seen.push([...chunk]);
    }, 2);
    expect(cleared).toBe(3);
    expect(seen).toEqual([["a", "b"], ["c"]]);
  });
});

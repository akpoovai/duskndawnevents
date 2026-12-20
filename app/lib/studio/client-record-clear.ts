export class ClientRecordClearError extends Error {
  readonly deleted: number;

  constructor(deleted: number) {
    super(`Cleared ${deleted} client records before the operation stopped. The remaining records were kept.`);
    this.name = "ClientRecordClearError";
    this.deleted = deleted;
  }
}

export function clientRecordClearPhrase(count: number) {
  if (!Number.isInteger(count) || count < 0) return "";
  return `CLEAR ${count}`;
}

export async function commitDeletes<T>(items: readonly T[], commit: (chunk: readonly T[]) => Promise<void>, size = 400) {
  if (!Number.isInteger(size) || size < 1) throw new Error("Batch size is invalid.");
  let deleted = 0;
  for (let index = 0; index < items.length; index += size) {
    const chunk = items.slice(index, index + size);
    try {
      await commit(chunk);
    } catch {
      throw new ClientRecordClearError(deleted);
    }
    deleted += chunk.length;
  }
  return deleted;
}

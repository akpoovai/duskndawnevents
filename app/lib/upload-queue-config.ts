/** Central upload queue settings (client + documentation). */
export const UPLOAD_QUEUE_CONFIG = {
  maxConcurrent: 10,
  maxAutoRetries: 3,
  retryBaseDelayMs: 1500,
  listPageSize: 50,
  sessionStorageKeyPrefix: "dusk-upload-queue:",
} as const;
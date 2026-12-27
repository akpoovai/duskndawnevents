import "server-only";

import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { FAKE_R2_BUCKET, TEST_PORT } from "./firebase-safety";
import { assertProductionIsolation, assertServerEmulator, firebaseRuntimeMode } from "./firebase-server-guard";
import { lazyService } from "./lazy-service";

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
};

type R2Services = {
  client: S3Client;
  bucketName: string;
  disabled: boolean;
};

let services: R2Services | undefined;

type DisabledObject = {
  size: number;
  contentType: string;
  mode: "ok" | "fail";
};

const disabledObjects = new Map<string, DisabledObject>();

export function noteDisabledObject(key: string, object: DisabledObject) {
  disabledObjects.set(key, object);
}

export function disabledUploadUrl(key: string) {
  return `http://127.0.0.1:${TEST_PORT}/api/test-r2-upload/${key}`;
}

export function readDisabledObject(key: string) {
  return disabledObjects.get(key);
}

export function hasDisabledObject(key: string) {
  return disabledObjects.has(key);
}

function readR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() ?? "";
  const endpoint = process.env.R2_ENDPOINT?.trim() ?? "";

  const missing = [
    ["R2_ACCOUNT_ID", accountId],
    ["R2_ACCESS_KEY_ID", accessKeyId],
    ["R2_SECRET_ACCESS_KEY", secretAccessKey],
    ["R2_BUCKET_NAME", bucketName],
    ["R2_ENDPOINT", endpoint],
  ]
    .filter(([, value]) => value.length === 0)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Missing Cloudflare R2 environment variables: ${missing.join(", ")}. Add them to .env.local.`,
    );
  }

  let endpointUrl: URL;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    throw new Error("R2_ENDPOINT must be a valid https URL.");
  }

  if (endpointUrl.protocol !== "https:") {
    throw new Error("R2_ENDPOINT must use https.");
  }

  if (endpointUrl.hostname.split(".")[0] !== accountId) {
    throw new Error("R2_ENDPOINT does not match R2_ACCOUNT_ID.");
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName, endpoint };
}

function disabledStorageError(message: string, name: string, status?: number) {
  const error = new Error(message);
  error.name = name;
  if (status) Object.assign(error, { $metadata: { httpStatusCode: status } });
  return error;
}

function disabledApplicationObject(command: HeadObjectCommand | DeleteObjectCommand | GetObjectCommand, key: string) {
  if (command instanceof DeleteObjectCommand) {
    disabledObjects.delete(key);
    return Promise.resolve({});
  }
  const recorded = disabledObjects.get(key);
  if (!recorded) {
    return Promise.reject(disabledStorageError("The specified key does not exist.", "NotFound", 404));
  }
  if (recorded.mode === "fail") {
    return Promise.reject(disabledStorageError("R2 mock storage failure.", "InternalError", 500));
  }
  if (command instanceof HeadObjectCommand) {
    return Promise.resolve({ ContentLength: recorded.size, ContentType: recorded.contentType });
  }
  if (command instanceof GetObjectCommand) {
    const payload = Buffer.alloc(Math.max(1, recorded.size), 0xff);
    return Promise.resolve({
      Body: Readable.from(payload),
      ContentLength: recorded.size,
      ContentType: recorded.contentType,
    });
  }
  return Promise.resolve({});
}

function disabledR2Client(): S3Client {
  return {
    send(command: HeadObjectCommand | DeleteObjectCommand | GetObjectCommand) {
      const key = String(command.input?.Key ?? "");
      const mock = /^dusk-r2-mock\/(ok|missing|fail|timeout)\//.exec(key);
      if (mock) {
        const mode = mock[1];
        if (mode === "fail") {
          return Promise.reject(disabledStorageError("R2 mock storage failure.", "InternalError", 500));
        }
        if (mode === "timeout" && (command instanceof DeleteObjectCommand || command instanceof HeadObjectCommand)) {
          return Promise.reject(disabledStorageError("R2 mock timed out.", "TimeoutError"));
        }
        if (mode === "missing" && command instanceof HeadObjectCommand) {
          return Promise.reject(disabledStorageError("The specified key does not exist.", "NotFound", 404));
        }
        return Promise.resolve({});
      }
      if (
        /^(events|clients|album-projects|site-covers|site-portfolio)\//.test(key) &&
        (command instanceof HeadObjectCommand || command instanceof DeleteObjectCommand || command instanceof GetObjectCommand)
      ) {
        return disabledApplicationObject(command, key);
      }
      return Promise.reject(disabledStorageError("R2 is disabled in the test environment.", "ServiceUnavailable", 503));
    },
  } as unknown as S3Client;
}

function loadR2(): R2Services {
  if (services) return services;
  const mode = firebaseRuntimeMode();
  if (mode === "emulator") {
    assertServerEmulator();
    services = { client: disabledR2Client(), bucketName: FAKE_R2_BUCKET, disabled: true };
    return services;
  }

  assertProductionIsolation();
  const config = readR2Config();
  services = {
    disabled: false,
    bucketName: config.bucketName,
    client: new S3Client({
      region: "auto",
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    }),
  };
  return services;
}

export function getR2Client(): S3Client {
  return loadR2().client;
}

export function getR2BucketName(): string {
  return loadR2().bucketName;
}

export function r2IsDisabled(): boolean {
  return loadR2().disabled;
}

export const r2Client = lazyService(() => getR2Client());

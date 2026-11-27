import "server-only";

import { S3Client } from "@aws-sdk/client-s3";

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
};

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

const r2Config = readR2Config();

export const r2Client = new S3Client({
  region: "auto",
  endpoint: r2Config.endpoint,
  credentials: {
    accessKeyId: r2Config.accessKeyId,
    secretAccessKey: r2Config.secretAccessKey,
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});

export const r2BucketName = r2Config.bucketName;

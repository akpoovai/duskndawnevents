import "server-only";

export class ServiceUnavailableError extends Error {
  readonly status = 503;

  constructor(message: string) {
    super(message);
    this.name = "ServiceUnavailableError";
  }
}

function grpcCode(error: unknown): number | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  const raw = (error as { code: unknown }).code;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && /^\d+$/.test(raw)) return Number(raw);
  return null;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** Map Firebase Admin / Google Cloud failures to a safe client-facing 503 message. */
export function mapInfrastructureError(error: unknown): ServiceUnavailableError | null {
  const code = grpcCode(error);
  const message = messageOf(error);

  if (code === 7 || /permission denied/i.test(message)) {
    return new ServiceUnavailableError(
      "Staff sign-in could not reach Firestore. Grant this Firebase Admin service account Cloud Datastore User (or Firebase Admin) access in Google Cloud IAM, then try again.",
    );
  }

  if (code === 5 || /does not exist for project/i.test(message) || /NOT_FOUND.*database/i.test(message)) {
    return new ServiceUnavailableError(
      "Firestore is not set up for this Firebase project. Create a Firestore database in the Firebase console, then try again.",
    );
  }

  if (code === 8 || /quota exceeded/i.test(message)) {
    return new ServiceUnavailableError(
      "Firebase usage limits are exceeded. Check quotas or billing in the Firebase console, then try again.",
    );
  }

  if (/Could not load the default credentials/i.test(message) || /invalid_grant/i.test(message)) {
    return new ServiceUnavailableError(
      "Firebase Admin credentials are not valid. Check FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in .env.local, then restart the dev server.",
    );
  }

  if (/error:0900006c:PEM routines/i.test(message) || /DECODER routines/i.test(message)) {
    return new ServiceUnavailableError(
      "Firebase Admin private key format is invalid. Paste the service account key into FIREBASE_PRIVATE_KEY as a single line with \\n escapes, then restart the dev server.",
    );
  }

  return null;
}
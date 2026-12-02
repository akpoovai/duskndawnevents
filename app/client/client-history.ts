export const CLIENT_SIGNED_OUT_KEY = "dusk-client-signed-out";

export function markClientSignedOut() {
  sessionStorage.setItem(CLIENT_SIGNED_OUT_KEY, "1");
}

export function clearClientSignedOut() {
  sessionStorage.removeItem(CLIENT_SIGNED_OUT_KEY);
}

export function clientSignedOut() {
  try {
    return sessionStorage.getItem(CLIENT_SIGNED_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

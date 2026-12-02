export const STAFF_SIGNED_OUT_KEY = "dusk-staff-signed-out";

export function markStaffSignedOut() {
  sessionStorage.setItem(STAFF_SIGNED_OUT_KEY, "1");
}

export function clearStaffSignedOut() {
  sessionStorage.removeItem(STAFF_SIGNED_OUT_KEY);
}

export function staffSignedOut() {
  try {
    return sessionStorage.getItem(STAFF_SIGNED_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

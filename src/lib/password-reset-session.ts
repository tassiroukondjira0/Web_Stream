export const PASSWORD_RESET_EMAIL_KEY = "cinemax-password-reset-email";
export const PASSWORD_RESET_CODE_KEY = "cinemax-password-reset-code";

export function subscribeToPasswordResetSession(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function getPasswordResetEmailSnapshot() {
  return typeof window === "undefined" ? null : window.sessionStorage.getItem(PASSWORD_RESET_EMAIL_KEY);
}

export function getPasswordResetCodeSnapshot() {
  return typeof window === "undefined" ? null : window.sessionStorage.getItem(PASSWORD_RESET_CODE_KEY);
}

export function getPasswordResetSessionServerSnapshot() {
  return null;
}

export function getPasswordResetClientSnapshot() {
  return typeof window !== "undefined";
}

export function getPasswordResetServerClientSnapshot() {
  return false;
}
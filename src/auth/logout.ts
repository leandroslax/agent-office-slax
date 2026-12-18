/** Clear the Office session and reload into the public login screen. */
export async function logoutOffice(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } catch {
    /* the reload still clears the in-memory view */
  }
  window.location.reload();
}

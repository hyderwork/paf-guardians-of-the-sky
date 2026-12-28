/**
 * The public settings of the Firebase project that keeps player accounts (Project settings, Your apps, Web app).
 * They are not secret: what an account may read and write is decided by firestore.rules.
 * While this is null the game shows no sign-in button and everybody plays as a guest.
 */
export const FIREBASE: Record<string, string> | null = null;
/** sign-in buttons to show; each one must also be switched on in the Firebase console */
export const PROVIDERS: ('google' | 'facebook')[] = ['google'];

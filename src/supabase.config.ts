/**
 * The public address and publishable key of the Supabase project that keeps player accounts.
 * They are not secret: what an account may read and write is decided in supabase/migrations.
 * If this is null the game shows no sign-in button and everybody plays as a guest.
 */
export const SUPABASE: { url: string; key: string } | null = { url: 'https://vckylikbumgbkyxskkey.supabase.co', key: 'sb_publishable_hhBhOH0IWqnXYi3bORGppQ_UJoWtEi-' };
/** sign-in buttons to show; each one must also be switched on in the Supabase dashboard */
export const PROVIDERS: ('google' | 'facebook' | 'discord' | 'github')[] = ['google'];

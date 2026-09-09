export async function serverSupabaseClient() {
  throw new Error('Supabase server client is unavailable in offline tests');
}

export async function serverSupabaseUser() {
  return null;
}

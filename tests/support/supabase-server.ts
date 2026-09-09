let testUser: { id?: string; sub?: string } | null = null;
let testClient: any = null;

export function setSupabaseServerAuthForTesting(input: {
  user?: { id?: string; sub?: string } | null;
  client?: any;
} | null) {
  testUser = input?.user ?? null;
  testClient = input?.client ?? null;
}

export async function serverSupabaseClient() {
  if (testClient) return testClient;
  throw new Error('Supabase server client is unavailable in offline tests');
}

export async function serverSupabaseUser() {
  return testUser;
}

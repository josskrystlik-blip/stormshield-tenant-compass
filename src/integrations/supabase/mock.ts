import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";

function createQueryBuilder(isSingle = false) {
  const result = { data: isSingle ? null : [], error: null };
  const builder: Record<string, unknown> = {
    select: () => builder,
    insert: () => builder,
    update: () => builder,
    upsert: () => builder,
    delete: () => builder,
    eq: () => builder,
    neq: () => builder,
    in: () => builder,
    is: () => builder,
    not: () => builder,
    gte: () => builder,
    lt: () => builder,
    order: () => builder,
    limit: () => builder,
    range: () => builder,
    single: () => createQueryBuilder(true),
    maybeSingle: () => createQueryBuilder(true),
    then: (
      onFulfilled?: (value: typeof result) => unknown,
      onRejected?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return builder;
}

export function createMockSupabaseClient(scope: string): SupabaseClient<Database> {
  console.warn(`[AI Studio] Supabase not configured (${scope}) — using in-memory mock`);
  const notConfiguredError = {
    message:
      "Supabase is not configured. Add Supabase credentials in .env to enable persistence and auth.",
    status: 503,
  };

  return {
    from: () => createQueryBuilder(false),
    rpc: async () => ({ data: null, error: null }),
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
      getSession: async () => ({ data: { session: null }, error: null }),
      getClaims: async () => ({ data: null, error: notConfiguredError }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      signInWithPassword: async () => ({
        data: { user: null, session: null },
        error: notConfiguredError,
      }),
      signInWithOAuth: async () => ({
        data: { provider: "custom", url: "" },
        error: notConfiguredError,
      }),
      signUp: async () => ({
        data: { user: null, session: null },
        error: notConfiguredError,
      }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      updateUser: async () => ({ data: { user: null }, error: notConfiguredError }),
      setSession: async () => ({ data: { user: null, session: null }, error: null }),
      signOut: async () => ({ error: null }),
      mfa: {
        listFactors: async () => ({ data: { all: [], totp: [], phone: [] }, error: null }),
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: null, nextLevel: null, currentAuthenticationMethods: [] },
          error: null,
        }),
        enroll: async () => ({ data: null, error: notConfiguredError }),
        unenroll: async () => ({ data: null, error: null }),
        challengeAndVerify: async () => ({ data: null, error: notConfiguredError }),
      },
      admin: {
        listUsers: async () => ({ data: { users: [], aud: "" }, error: null }),
        getUserById: async () => ({ data: { user: null }, error: notConfiguredError }),
        inviteUserByEmail: async () => ({ data: { user: null }, error: notConfiguredError }),
      },
    },
  } as unknown as SupabaseClient<Database>;
}

import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

export const partnerSignupSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(6),
  partnerName: z.string().trim().min(1).max(120),
  username: z.string().trim().min(1).max(80),
});

export async function signUpPartner(input: z.input<typeof partnerSignupSchema>, origin: string) {
  const data = partnerSignupSchema.parse(input);
  return supabase.auth.signUp({
    email: data.email,
    password: data.password,
    options: {
      emailRedirectTo: `${origin}/auth`,
      data: { partner_name: data.partnerName, username: data.username },
    },
  });
}

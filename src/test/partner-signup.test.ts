import { describe, expect, it, vi } from "vitest";
const { signUp } = vi.hoisted(() => ({ signUp: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signUp } } }));
import { signUpPartner } from "@/lib/partner-signup";

describe("Partner registration", () => {
  it("registers with email and password and stores both requested names without accepting a role", async () => {
    signUp.mockResolvedValueOnce({ data: { session: null }, error: null });
    const result = await signUpPartner(
      {
        email: "partner@example.com",
        password: "test-password",
        partnerName: " Partner ",
        username: " Alice ",
        ...{ role: "platform-admin" },
      },
      "https://example.com",
    );
    expect(signUp).toHaveBeenCalledWith({
      email: "partner@example.com",
      password: "test-password",
      options: {
        emailRedirectTo: "https://example.com/auth",
        data: { partner_name: "Partner", username: "Alice" },
      },
    });
    expect(result.data.session).toBeNull();
  });
  it("rejects an empty partner name before registering", async () => {
    const calls = signUp.mock.calls.length;
    await expect(
      signUpPartner(
        {
          email: "partner@example.com",
          password: "test-password",
          partnerName: " ",
          username: "Alice",
        },
        "https://example.com",
      ),
    ).rejects.toThrow();
    expect(signUp.mock.calls.length).toBe(calls);
  });
});

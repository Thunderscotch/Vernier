import { describe, it, expect } from "vitest";
import { mapCreateUserError } from "./auth-errors";

// Real bug this closes: every admin.createUser() failure used to become a
// flat 409 "email may already be in use," regardless of the real cause —
// undiagnosable from a deployed environment where the actual Supabase
// AuthError code (signup disabled, weak password, rate limit, an unknown
// config issue) never reached anywhere visible. Real codes from
// @supabase/auth-js's error-codes.d.ts, not guessed strings.
describe("mapCreateUserError", () => {
  it("maps a real conflict to 409 with a conflict-specific message", () => {
    expect(mapCreateUserError({ code: "email_exists" })).toEqual({ status: 409, message: "an account with this email already exists — sign in instead" });
    expect(mapCreateUserError({ code: "user_already_exists" })).toEqual({ status: 409, message: "an account with this email already exists — sign in instead" });
  });

  it("does NOT report a weak-password rejection as a conflict", () => {
    const r = mapCreateUserError({ code: "weak_password", message: "Password should be at least 12 characters" });
    expect(r.status).toBe(400);
    expect(r.message).toBe("Password should be at least 12 characters");
  });

  it("falls back to a generic weak-password message when Supabase sends none", () => {
    expect(mapCreateUserError({ code: "weak_password" }).message).toBe("choose a stronger password");
  });

  it("maps validation-shaped codes to 400, not 409", () => {
    expect(mapCreateUserError({ code: "validation_failed" }).status).toBe(400);
    expect(mapCreateUserError({ code: "bad_json" }).status).toBe(400);
    expect(mapCreateUserError({ code: "email_address_invalid" }).status).toBe(400);
  });

  it("maps Supabase's own rate limit to 429, not 409", () => {
    expect(mapCreateUserError({ code: "over_request_rate_limit" }).status).toBe(429);
    expect(mapCreateUserError({ code: "over_email_send_rate_limit" }).status).toBe(429);
  });

  it("maps a project-config issue (not the user's fault) to 503, not 409 — the real 'after deployment' case", () => {
    // A deployed environment pointed at a Supabase project with signup
    // disabled (or the email provider off) is exactly the kind of thing
    // that works in local dev and breaks after deployment, and the old flat
    // 409 actively misdirected debugging toward a nonexistent duplicate.
    for (const code of ["signup_disabled", "email_provider_disabled", "provider_disabled"]) {
      const r = mapCreateUserError({ code });
      expect(r.status).toBe(503);
      expect(r.message).not.toMatch(/already/i);
    }
  });

  it("never guesses 'email in use' for an unrecognized error — generic 500 instead", () => {
    const r = mapCreateUserError({ code: "some_future_supabase_code" });
    expect(r.status).toBe(500);
    expect(r.message).not.toMatch(/already/i);
  });

  it("handles a null/malformed error the same as unrecognized, without throwing", () => {
    expect(() => mapCreateUserError(null)).not.toThrow();
    expect(mapCreateUserError(null).status).toBe(500);
  });
});

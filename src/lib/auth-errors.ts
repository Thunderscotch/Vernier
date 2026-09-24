// Maps a real Supabase Auth error CODE (not just its message) to the status/
// message /api/auth/self-serve actually returns. Real gap this closes: every
// admin.createUser() failure used to become a flat 409 "email may already be
// in use" — including causes that have nothing to do with a conflict at all
// (signup disabled on this Supabase project, a weak-password policy
// rejection, Supabase's own rate limit). A 409 that isn't really a conflict
// sends whoever's debugging it looking for a duplicate account that doesn't
// exist. See node_modules/@supabase/auth-js/dist/*/lib/error-codes.d.ts for
// the full real code list this switches on.
export function mapCreateUserError(err: unknown): { status: number; message: string } {
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case "email_exists":
    case "user_already_exists":
      return { status: 409, message: "an account with this email already exists — sign in instead" };
    case "weak_password":
      return { status: 400, message: (err as { message?: string }).message || "choose a stronger password" };
    case "validation_failed":
    case "bad_json":
    case "email_address_invalid":
      return { status: 400, message: "enter a valid name, email, and password" };
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return { status: 429, message: "too many attempts — wait a minute and try again" };
    case "signup_disabled":
    case "email_provider_disabled":
    case "provider_disabled":
      // A real deploy-environment config issue (a Supabase project setting),
      // not anything the user did — 503, not 409/400, so it doesn't read as
      // "you did something wrong."
      return { status: 503, message: "sign-up is temporarily unavailable — try again shortly" };
    default:
      // Unknown/unexpected — never guess "email in use" for something we
      // can't identify. The real error is in the server log (the route's logAuthError),
      // this is deliberately generic to the client.
      return { status: 500, message: "could not create account — try again" };
  }
}

import { signInWithClientCredentials } from "@/lib/api/authenticate";

/*
  POST /api/v1/auth/token. Sign-in for the provider certificate API. A route file
  may export only handlers and config, so the logic is in lib/api/authenticate.ts.
*/

export const runtime = "nodejs";

export const POST = signInWithClientCredentials;

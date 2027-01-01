import { Client } from "pg";

/*
  Runs before every integration test file (vitest.integration.config.ts), so
  none of them can reach a database that is not on this machine.
*/

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("Set TEST_DATABASE_URL to a throwaway local database.");
// The host the driver will really use: a ?host= in the URL overrides the one
// before the path, so reading the URL alone is not enough.
const { host } = new Client({ connectionString: databaseUrl });
if (host !== "localhost" && host !== "127.0.0.1") {
  throw new Error(`TEST_DATABASE_URL must be on localhost or 127.0.0.1, not ${host}.`);
}
process.env.DATABASE_URL = databaseUrl;
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";

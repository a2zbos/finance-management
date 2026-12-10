import { config } from "dotenv";

config({ path: ".env.local" });
config();

// DB tests wipe every table, so they only ever use an explicit test database
// (the Neon dev branch), never the DATABASE_URL a developer may point at prod.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;

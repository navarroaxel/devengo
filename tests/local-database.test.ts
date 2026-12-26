import { describe, expect, it } from "vitest";
import { assertLocalDatabase } from "../e2e/local-database";

describe("assertLocalDatabase", () => {
  it.each([
    "postgres://ci:ci@localhost:5432/devengo_e2e",
    "postgresql://u:p@127.0.0.1/db",
    "postgres://u:p@host.docker.internal:5432/db?sslmode=disable",
    "postgres://u@[::1]:5432/db",
  ])("accepts %s", (url) => {
    expect(assertLocalDatabase(url)).toBe(url);
  });

  it.each([
    "",
    "not a url",
    "postgres://u:p@ep-x.neon.tech/db?sslmode=require",
    "postgres://u:p@remote.example/db?application_name=@localhost:5432",
    "postgres://u:p@remote.example/db#@localhost/",
    "postgres://u:p@localhost.evil.com/db",
    "postgres://u:p@localhost/db?host=remote.example",
    "postgres://u:p@localhost/db?hostaddr=10.0.0.1",
  ])("refuses %s", (url) => {
    expect(() => assertLocalDatabase(url)).toThrow(/refuses to run/);
  });
});

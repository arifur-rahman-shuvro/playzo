import { env } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import worker from "../src/index";

const visit = (language?: string) =>
  worker.fetch(
    new Request("https://playzo.test/", {
      headers: language ? { "accept-language": language } : {},
    }) as Parameters<typeof worker.fetch>[0],
    env,
    createExecutionContext(),
  );

describe("language redirect", () => {
  it.each([
    ["bn-BD,bn;q=0.9", "/bn/"],
    ["en-GB", "/en/"],
    [undefined, "/en/"],
  ])("sends %s to %s", async (language, path) => {
    const response = await visit(language);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`https://playzo.test${path}`);
  });
});

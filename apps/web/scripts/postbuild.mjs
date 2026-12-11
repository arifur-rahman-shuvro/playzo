// A static export cannot use per-request nonces, so each page gets a CSP that
// allows exactly its own inline scripts, by hash.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = new URL("../out/", import.meta.url).pathname;

writeFileSync(
  join(out, "404.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found | PLAYZO</title></head><body><h1>Page not found</h1><p><a href="/en/">Go to the home page</a></p><p lang="bn">পাতাটি পাওয়া যায়নি। <a href="/bn/">হোমে যান</a></p></body></html>`,
);

for (const name of readdirSync(out, { recursive: true })) {
  if (!name.endsWith(".html")) continue;
  const file = join(out, name);
  const html = readFileSync(file, "utf8");
  const hashes = new Set();
  for (const [, attributes, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/\ssrc=/.test(attributes) && body) {
      hashes.add(`'sha256-${createHash("sha256").update(body).digest("base64")}'`);
    }
  }
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${[...hashes].join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
  ].join("; ");
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  const next = html.replace(/<head>(<meta charSet="utf-8"\/>)?/i, (head) => head + meta);
  if (next === html) throw new Error(`Could not add CSP to ${name}`);
  writeFileSync(file, next);
}

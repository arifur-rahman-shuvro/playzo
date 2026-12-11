import { app } from "./app";
import type { Env } from "./env";

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return app.fetch(request, env, ctx);
    if (url.pathname === "/") {
      const preferred = request.headers.get("accept-language")?.trim().toLowerCase();
      url.pathname = preferred?.startsWith("bn") ? "/bn/" : "/en/";
      return new Response(null, {
        status: 302,
        headers: { location: url.toString(), vary: "Accept-Language" },
      });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

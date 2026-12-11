"use client";

import { Button, ConfirmDialog } from "@playzo/ui";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

type State =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "signedOut"; providers: string[] }
  | { kind: "signedIn"; name: string };

const providerNames: Record<string, string> = { github: "GitHub", google: "Google" };

const post = (path: string, body: object) =>
  fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

async function loadState(): Promise<State> {
  const [health, me] = await Promise.all([fetch("/api/health"), fetch("/api/me")]);
  if (!health.ok || !me.ok) return { kind: "unavailable" };
  const { configured, database, providers } = await health.json();
  if (!configured || !database) return { kind: "unavailable" };
  const { user } = await me.json();
  if (user) return { kind: "signedIn", name: user.name };
  return providers.length ? { kind: "signedOut", providers } : { kind: "unavailable" };
}

export function AccountPanel() {
  const t = useTranslations("account");
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [error, setError] = useState<"error" | "stale" | "notLinked" | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(location.search).get("error");
    loadState()
      .catch((): State => ({ kind: "unavailable" }))
      .then((next) => {
        setState(next);
        if (code) setError(code === "account_not_linked" ? "notLinked" : "error");
      });
  }, []);

  async function signIn(provider: string) {
    setError(null);
    const callbackURL = `/${locale}/account/`;
    try {
      const response = await post("/api/auth/sign-in/social", {
        provider,
        callbackURL,
        errorCallbackURL: callbackURL,
      });
      if (!response.ok) return setError("error");
      location.assign((await response.json()).url);
    } catch {
      setError("error");
    }
  }

  async function end(path: "sign-out" | "delete-user") {
    setError(null);
    try {
      const response = await post(`/api/auth/${path}`, {});
      if (!response.ok) {
        const { code } = await response.json().catch(() => ({ code: "" }));
        return setError(code === "SESSION_EXPIRED" ? "stale" : "error");
      }
      setState(await loadState());
    } catch {
      setError("error");
    }
  }

  return (
    <div className="flex flex-col items-start gap-4">
      <div role="status">
        {state.kind === "loading" && <p>{t("loading")}</p>}
        {state.kind === "unavailable" && <p>{t("unavailable")}</p>}
        {state.kind === "signedOut" && <p>{t("intro")}</p>}
        {state.kind === "signedIn" && <p>{t("signedInAs", { name: state.name })}</p>}
      </div>
      {error && (
        <p role="alert" className="font-bold">
          {t(error)}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {state.kind === "signedOut" &&
          state.providers.map((provider) => (
            <Button key={provider} variant="onBlock" onClick={() => signIn(provider)}>
              {t("signInWith", { provider: providerNames[provider] ?? provider })}
            </Button>
          ))}
        {state.kind === "signedIn" && (
          <>
            <Button variant="onBlock" onClick={() => end("sign-out")}>
              {t("signOut")}
            </Button>
            <ConfirmDialog
              trigger={t("delete")}
              title={t("deleteTitle")}
              confirm={t("deleteConfirm")}
              cancel={t("cancel")}
              onConfirm={() => end("delete-user")}
            >
              {t("deleteBody")}
            </ConfirmDialog>
          </>
        )}
      </div>
    </div>
  );
}

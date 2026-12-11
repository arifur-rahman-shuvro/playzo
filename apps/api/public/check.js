const status = document.getElementById("status");
const actions = document.getElementById("actions");

function button(label, onClick) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.addEventListener("click", onClick);
  actions.append(element, " ");
}

async function post(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

async function run() {
  const health = await (await fetch("/api/health")).json();
  if (!health.configured || !health.database) {
    status.textContent = "The server is not fully configured yet.";
    return;
  }
  const { user } = await (await fetch("/api/me")).json();
  if (user) {
    status.textContent = `Signed in as ${user.name} (${user.role}).`;
    button("Sign out", async () => {
      await post("/api/auth/sign-out", {});
      location.reload();
    });
    return;
  }
  status.textContent = health.providers.length
    ? "Not signed in."
    : "No sign-in provider is set up.";
  for (const provider of health.providers) {
    button(`Sign in with ${provider === "github" ? "GitHub" : "Google"}`, async () => {
      const { url } = await post("/api/auth/sign-in/social", { provider, callbackURL: "/" });
      location.assign(url);
    });
  }
}

run().catch(() => {
  status.textContent = "Something went wrong. Please reload.";
});

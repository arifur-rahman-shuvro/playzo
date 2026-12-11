import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const pages = ["", "discover/", "categories/", "favorites/", "developers/", "account/"];

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

for (const locale of ["en", "bn"]) {
  for (const theme of ["light", "dark"] as const) {
    test(`${locale} ${theme}: no accessibility violations or console errors`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      for (const path of pages) {
        await page.goto(`/${locale}/${path}`);
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations.map((v) => `${path}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }
}

for (const width of [360, 768, 1280, 2560]) {
  test(`no sideways scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const locale of ["en", "bn"]) {
      for (const path of pages) {
        await page.goto(`/${locale}/${path}`);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow, `${locale}/${path}`).toBeLessThanOrEqual(0);
      }
    }
  });
}

test("every internal link leads to a page", async ({ page, request }) => {
  const links = new Set<string>();
  for (const path of pages) {
    await page.goto(`/en/${path}`);
    for (const link of await page.locator("a[href^='/']").all()) {
      links.add((await link.getAttribute("href"))!);
    }
  }
  for (const link of links) expect((await request.get(link)).status(), link).toBe(200);
});

test("every section is reachable on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of pages.filter(Boolean)) {
    await page.goto("/en/");
    await page.locator(`a[href="/en/${path}"]:visible`).first().click();
    await expect(page).toHaveURL(new RegExp(`/en/${path}$`));
  }
});

test("keyboard focus stays visible on the dark panel", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { configured: true, database: true, providers: ["github"] } }),
  );
  await page.route("**/api/me", (route) => route.fulfill({ json: { user: null } }));
  await page.goto("/en/account/");
  const button = page.getByRole("button", { name: "Continue with GitHub" });
  await button.waitFor();
  // Tab until the button has focus, so that :focus-visible applies.
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (await button.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-color", "rgb(255, 250, 240)");
});

test("search shows an honest empty result", async ({ page }) => {
  await page.goto("/en/");
  await page.getByRole("searchbox").fill("chess");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("Nothing matches “chess”")).toBeVisible();
});

test("theme choice survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/en/");
  await page.getByRole("button", { name: "Switch light or dark" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("unknown addresses get the not-found page", async ({ page }) => {
  const response = await page.goto("/nope/");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("signed-in account can be deleted only after confirming", async ({ page }) => {
  // The server flow is covered by the API tests; this covers the interface.
  let signedIn = true;
  let deletions = 0;
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { configured: true, database: true, providers: ["github"] } }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { user: signedIn ? { id: "1", name: "Rina", role: "player" } : null } }),
  );
  await page.route("**/api/auth/delete-user", (route) => {
    deletions += 1;
    signedIn = false;
    return route.fulfill({ json: { success: true } });
  });

  await page.goto("/en/account/");
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.keyboard.press("Escape");
  expect(deletions).toBe(0);

  await page.getByRole("button", { name: "Delete account" }).click();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
  expect(deletions).toBe(1);
});

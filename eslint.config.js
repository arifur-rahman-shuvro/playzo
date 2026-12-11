import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.wrangler/**", "**/dist/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["apps/api/public/**/*.js"],
    languageOptions: { globals: { document: "readonly", fetch: "readonly", location: "readonly" } },
  },
);

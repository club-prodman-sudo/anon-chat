import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",

    // Vendored from the coss ui registry (`shadcn add @coss/chat`), not
    // written here. They trip the React Compiler rules this project runs
    // with — ref access during render, setState in an effect — 14 errors
    // across five files. Upstream code we do not own and will overwrite on
    // the next registry sync, so linting it reports problems nobody here
    // can act on and buries our own. Everything under components/ that we
    // DO write is still linted.
    "components/ui/**",
    "components/chat/**",
    "hooks/use-composer-editor.ts",
    "lib/composer-*.ts",
  ]),
]);

export default eslintConfig;

const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const pluginQuery = require("@tanstack/eslint-plugin-query");
const eslintConfigPrettier = require("eslint-config-prettier/flat");

module.exports = defineConfig([
  {
    ignores: [
      ".expo/**",
      ".git_backup/**",
      "android/**",
      "dist/**",
      "expo-env.d.ts",
      "ios/**",
      "modules/**/android/build/**",
      "modules/**/ios/build/**",
      "node_modules/**",
      "web-build/**",
    ],
  },

  ...expoConfig,
  ...pluginQuery.configs["flat/recommended"],

  // CommonJS Node config files at workspace root
  {
    files: ["*.config.js", "*.config.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        __dirname: "readonly",
        __filename: "readonly",
        process: "readonly",
      },
    },
  },

  // JavaScript & TypeScript general correctness and async error handling
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    rules: {
      "no-async-promise-executor": "error",
      "no-duplicate-imports": ["warn", { allowSeparateTypeImports: true }],
    },
  },

  // Type-aware TypeScript quality and safety checks
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      // Warning-level rules during initial adoption (plan: escalate to error once existing backlog is cleared)
      "@typescript-eslint/ban-ts-comment": [
        "warn",
        {
          "ts-expect-error": "allow-with-description",
          "ts-ignore": true,
          "ts-nocheck": true,
        },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-floating-promises": "warn",
      "@typescript-eslint/no-misused-promises": [
        "warn",
        {
          checksVoidReturn: {
            attributes: false,
          },
        },
      ],
      "@typescript-eslint/no-shadow": "warn",
      "@typescript-eslint/no-unnecessary-type-assertion": "warn",
      "@typescript-eslint/no-unsafe-type-assertion": "warn",
      "@typescript-eslint/only-throw-error": "warn",
      "no-shadow": "off",
    },
  },

  // Test files and test setup helpers (type-checked via tsconfig.test.json without altering app tsconfig)
  {
    files: ["**/__tests__/**/*.ts", "**/__tests__/**/*.tsx", "**/*.test.ts", "**/*.test.tsx"],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: ["./tsconfig.test.json"],
        tsconfigRootDir: __dirname,
      },
      globals: {
        process: "readonly",
      },
    },
  },

  {
    files: ["**/__tests__/**/*.mjs"],
    languageOptions: {
      sourceType: "module",
      globals: {
        process: "readonly",
      },
    },
  },

  // Disable ESLint rules that conflict with Prettier formatting (must be last)
  eslintConfigPrettier,
]);

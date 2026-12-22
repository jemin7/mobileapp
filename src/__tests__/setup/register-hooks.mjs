import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Ensure tests never fall back to production or local .env endpoints.
process.env.EXPO_PUBLIC_API_BACKEND_URL = "https://backend.test.entimehr.invalid";
process.env.EXPO_PUBLIC_API_MOBILE_URL = "https://mobile.test.entimehr.invalid";

const setupDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(setupDir, "..", "..", "..");
const srcRoot = path.join(repoRoot, "src");

const MOCK_SPECIFIERS = new Map([
  ["react-native", pathToFileURL(path.join(setupDir, "mocks", "react-native.mjs")).href],
  [
    "expo-file-system/legacy",
    pathToFileURL(path.join(setupDir, "mocks", "expo-file-system-legacy.mjs")).href,
  ],
  ["expo-crypto", pathToFileURL(path.join(setupDir, "mocks", "expo-crypto.mjs")).href],
]);

function tryResolveTsFile(basePath, search) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mjs`,
    `${basePath}.js`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
    path.join(basePath, "index.js"),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return `${pathToFileURL(candidate).href}${search}`;
      }
    } catch {
      // Ignore invalid probe paths
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const mockedUrl = MOCK_SPECIFIERS.get(specifier);
    if (mockedUrl) {
      return {
        shortCircuit: true,
        url: mockedUrl,
      };
    }

    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      const parentUrl = context.parentURL;
      if (parentUrl && parentUrl.startsWith("file:")) {
        const parentPath = fileURLToPath(parentUrl);
        if (parentPath.startsWith(repoRoot)) {
          const [rawPath, rawQuery] = specifier.split("?");
          const search = rawQuery ? `?${rawQuery}` : "";
          const resolvedFsPath = path.resolve(path.dirname(parentPath), rawPath);
          const resolvedUrl = tryResolveTsFile(resolvedFsPath, search);
          if (resolvedUrl) {
            return {
              shortCircuit: true,
              url: resolvedUrl,
            };
          }
        }
      }
    }

    if (specifier.startsWith("@/")) {
      const [rawPath, rawQuery] = specifier.slice(2).split("?");
      const search = rawQuery ? `?${rawQuery}` : "";
      const resolvedUrl = tryResolveTsFile(path.join(srcRoot, rawPath), search);
      if (resolvedUrl) {
        return {
          shortCircuit: true,
          url: resolvedUrl,
        };
      }
    }

    return nextResolve(specifier, context);
  },
});

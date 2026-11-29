import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  {
    plugins: {
      boundaries,
    },

    settings: {
      "boundaries/legacy-templates": false,

      "boundaries/elements": [
        {
          type: "feature",
          pattern: "src/features/*",
          capture: ["featureName"],
        },
        {
          type: "app",
          pattern: "src/app",
        },
        {
          type: "shared-ui",
          pattern: "src/components/ui",
        },
        {
          type: "shared-layout",
          pattern: "src/components/layout",
        },
        {
          type: "shared-lib",
          pattern: "src/lib/*",
          capture: ["moduleName"],
        },
        {
          type: "server-use-cases",
          pattern: "src/server/use-cases",
        },
        {
          type: "server-services",
          pattern: "src/server/services",
        },
        {
          type: "shared-types",
          pattern: "src/types",
        },
      ],
    },

    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "allow",

          policies: [
            // A feature may access another feature only
            // through its public.ts entry point.
            {
              from: {
                element: {
                  type: "feature",
                },
              },
              disallow: {
                to: {
                  element: {
                    type: "feature",
                    captured: {
                      featureName: "!{{ from.element.captured.featureName }}",
                    },
                    fileInternalPath: "!public.ts",
                  },
                },
              },
            },

            // Application routes and cross-feature use cases
            // may access features only through public.ts.
            {
              from: {
                element: {
                  type: ["app", "server-use-cases"],
                },
              },
              disallow: {
                to: {
                  element: {
                    type: "feature",
                    fileInternalPath: "!public.ts",
                  },
                },
              },
            },

            // Shared UI and layout must remain business-agnostic
            // and must not depend on server-side modules.
            {
              from: {
                element: {
                  type: ["shared-ui", "shared-layout"],
                },
              },
              disallow: {
                to: {
                  element: {
                    type: ["feature", "server-use-cases", "server-services"],
                  },
                },
              },
            },
          ],
        },
      ],
    },
  },

  // Override default ignores of eslint-config-next.
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;

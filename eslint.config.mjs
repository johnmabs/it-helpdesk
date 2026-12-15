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
          type: "db-infrastructure",
          pattern: "src/lib/db",
        },
        {
          type: "shared-lib",
          pattern: "src/lib/*",
          capture: ["moduleName"],
        },
        {
          type: "server-repositories",
          pattern: "src/server/repositories",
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
          type: "server-workers",
          pattern: "src/server/workers",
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
          default: "disallow",

          policies: [
            // Application entry points orchestrate the presentation
            // and delegate business operations to use cases.
            {
              from: {
                element: { type: "app" },
              },
              allow: {
                to: {
                  element: {
                    type: [
                      "server-use-cases",
                      "shared-ui",
                      "shared-layout",
                      "shared-lib",
                      "shared-types",
                    ],
                  },
                },
              },
            },

            // Application entry points may import features only through public.ts.
            {
              from: {
                element: { type: "app" },
              },
              allow: {
                to: {
                  element: {
                    type: "feature",
                    fileInternalPath: "public.ts",
                  },
                },
              },
            },

            // Features may use shared presentation and utility modules.
            {
              from: {
                element: { type: "feature" },
              },
              allow: {
                to: {
                  element: {
                    type: [
                      "shared-ui",
                      "shared-layout",
                      "shared-lib",
                      "shared-types",
                    ],
                  },
                },
              },
            },

            // Cross-feature imports must use the public entry point.
            {
              from: {
                element: { type: "feature" },
              },
              allow: {
                to: {
                  element: {
                    type: "feature",
                    captured: {
                      featureName: "!{{ from.element.captured.featureName }}",
                    },
                    fileInternalPath: "public.ts",
                  },
                },
              },
            },

            // Repositories own database access.
            {
              from: {
                element: { type: "server-repositories" },
              },
              allow: {
                to: {
                  element: {
                    type: ["db-infrastructure", "shared-lib", "shared-types"],
                  },
                },
              },
            },

            // Use cases orchestrate repositories and business services.
            {
              from: {
                element: { type: "server-use-cases" },
              },
              allow: {
                to: {
                  element: {
                    type: [
                      "server-repositories",
                      "server-services",
                      "shared-lib",
                      "shared-types",
                    ],
                  },
                },
              },
            },

            // Server-side services encapsulate business logic and
            // technical capabilities independently of repositories.
            {
              from: {
                element: { type: "server-services" },
              },
              allow: {
                to: {
                  element: {
                    type: ["shared-lib", "shared-types"],
                  },
                },
              },
            },

            // Workers orchestrate background operations using
            // repositories and server-side services.
            {
              from: {
                element: { type: "server-workers" },
              },
              allow: {
                to: {
                  element: {
                    type: [
                      "server-repositories",
                      "server-services",
                      "shared-lib",
                      "shared-types",
                    ],
                  },
                },
              },
            },

            // Shared layout may compose shared UI components.
            {
              from: {
                element: { type: "shared-layout" },
              },
              allow: {
                to: {
                  element: {
                    type: ["shared-ui", "shared-lib", "shared-types"],
                  },
                },
              },
            },

            // Shared UI stays independent of business features.
            {
              from: {
                element: { type: "shared-ui" },
              },
              allow: {
                to: {
                  element: {
                    type: ["shared-lib", "shared-types"],
                  },
                },
              },
            },

            // Database infrastructure may use shared low-level utilities.
            {
              from: {
                element: { type: "db-infrastructure" },
              },
              allow: {
                to: {
                  element: {
                    type: ["shared-lib", "shared-types"],
                  },
                },
              },
            },

            // Shared libraries may depend on shared types.
            {
              from: {
                element: { type: "shared-lib" },
              },
              allow: {
                to: {
                  element: { type: "shared-types" },
                },
              },
            },
          ],
        },
      ],
    },
  },

  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;

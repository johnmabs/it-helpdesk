# Application Structure

## 1. Purpose

This document defines the reference application structure for IT Helpdesk.

Its purpose is to maintain clear responsibilities, limit coupling, and provide
a structure that can evolve with the application without introducing
unnecessary complexity.

## 2. Reference Structure

```text
src/
├── app/
│   ├── (auth)/
│   ├── (dashboard)/
│   ├── api/
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
│
├── features/
│   └── <feature-name>/
│
├── components/
│   ├── ui/
│   └── layout/
│
├── server/
│   ├── use-cases/
│   └── services/
│
├── lib/
│   ├── utils/
│   └── constants/
│
└── types/
```

The e2e/, prisma/, configuration files, and project documentation
remain at the repository root.

Feature-specific directories are created only when their implementation begins.
No fixed internal structure is imposed on every feature.

## 3. Directory Responsibilities

### `app/`

Responsible for Next.js routing, route layouts, pages, API endpoints,
and composition of application screens.

It must not contain business logic. When a route needs a feature capability,
it should use that feature's public interface.

### `features/`

Contains business capabilities organized by feature.

Each feature owns its business rules, internal implementation, validation,
data access, and feature-specific tests.

A feature may contain the following directories when justified:

- `components/`: feature-specific UI components.
- `hooks/`: feature-specific React hooks.
- `schemas/`: validation schemas.
- `server/`: server-side business services, queries, and mutations.
- `types/`: feature-specific types.
- `utils/`: utilities used only by that feature.
- `public.ts`: explicit public interface, created only when another
  application area needs to consume the feature.

No fixed internal directory structure is imposed on every feature.

### `components/ui/`

Contains generic and reusable UI primitives.

Components in this directory must not depend on IT Helpdesk business features
or server-side application services.

### `components/layout/`

Contains reusable application layout components such as navigation,
sidebar, header, and structural elements.

These components must remain independent of feature implementation details
and server-side application services.

### `server/use-cases/`

Contains application use cases that orchestrate operations across
multiple features or implement cross-feature workflows.

Use cases coordinate feature public interfaces. They do not own
feature-specific business rules or database access.

### `server/services/`

Contains shared server-side technical services and infrastructure
capabilities used across the application.

Feature-specific business services and data access remain inside
the owning feature's `server/` directory.

### `lib/`

Contains shared technical modules that are not owned by a business feature.

- `utils/`: generic utilities independent of business domains.
- `constants/`: constants genuinely shared across the application.
- `auth/`: shared authentication configuration and authorization policies,
  when implemented.
- `db/`: shared database infrastructure, including the Prisma client,
  when implemented.

### `types/`

Contains globally shared types.

Feature-specific types remain inside their respective feature.

## 4. Architectural Dependency Rules

1. Features must not directly import implementation details from other features.
2. Cross-feature access must use an explicit public interface exposed by the
   owning feature through `public.ts`.
3. A feature must not import another feature's internal components, services,
   schemas, utilities, or data-access modules.
4. Multi-feature workflows must be coordinated through
   `src/server/use-cases/`.
5. Business rules remain inside their owning feature.
6. Generic UI components must not depend on business features.
7. Shared layout components must not depend on feature implementation details.
8. Server-side modules must not be imported into client-side modules.
9. Shared code must be extracted only when its shared responsibility is clear.
10. Directory creation must be driven by actual implementation needs.

These boundaries are enforced where applicable by ESLint using
`eslint-plugin-boundaries`.

## 5. Server and Client Boundaries

- Server Components are the default.
- Client Components are used only when browser-side interactivity requires them.
- Database access, server-side business services, and application use cases
  must remain on the server.
- Modules that must never be imported into client-side code should import
  `server-only`.
- Prisma must never be imported into client-side code.
- Server Actions and Route Handlers are application entry points, not
  substitutes for business services or use cases.
- Inputs received from clients or external systems must be validated
  on the server.

## 6. Testing Organization

- Unit and component tests remain adjacent to the code under test.
- Test files use `*.test.ts` or `*.test.tsx`.
- End-to-end tests remain in the root `e2e/` directory.
- Tests must follow the ownership of the feature or module they validate.

## 7. TypeScript Imports

The `@/*` alias maps to `src/*`.

Imports should use this alias when it improves clarity and avoids
unnecessary relative traversal.

## 8. Evolution

This structure is the architectural reference for the project.

Changes to the structure or dependency rules must be intentional
and validated before implementation.

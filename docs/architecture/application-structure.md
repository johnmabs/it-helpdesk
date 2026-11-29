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

## 3. Directory Responsibilities

`app/`

Responsible for Next.js routing, route layouts, pages, API endpoints,
and composition of application screens.

It must not contain business logic.

`features/`

Contains business capabilities organized by feature.

A feature may contain its own components, hooks, schemas, services,
types, tests, and utilities when needed.

No fixed internal directory structure is imposed on every feature.

`components/ui/`

Contains generic and reusable UI primitives.

Components in this directory must not depend on IT Helpdesk business domains.

`components/layout/`

Contains reusable application layout components such as navigation,
sidebar, header, and structural elements.

`server/use-cases/`

Contains application use cases that orchestrate operations across
multiple features or implement cross-feature workflows.

`server/services/`

Contains shared server-side technical services and infrastructure
capabilities.

Server-only code must never be imported by client-side modules.

`lib/utils/`

Contains generic utilities that are independent of business domains
and application workflows.

`lib/constants/`

Contains shared constants that are genuinely used across the application.

`types/`

Contains globally shared types.

Feature-specific types remain inside their respective feature.

## 4. Architectural Dependency Rules

1. Features must not directly import implementation details from other features.
2. Cross-feature operations must be orchestrated through application use cases.
3. Business logic must not be implemented in route files.
4. Generic UI components must not depend on business features.
5. Server-only modules must not be imported into client-side code.
6. Feature-specific types, schemas, utilities, and components remain within
   their owning feature.
7. Shared code must be extracted only when its shared responsibility is clear.
8. Directory creation must be driven by actual implementation needs.

## 5. Feature Structure

A feature may adopt the following structure when justified:

```
features/<feature-name>/
├── components/
├── hooks/
├── schemas/
├── services/
├── types/
├── utils/
└── ...
```

This is a flexible convention, not a mandatory template.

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

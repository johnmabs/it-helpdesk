<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# IT Helpdesk — Project Engineering Guidelines

## 1. Project overview

IT Helpdesk is a full-stack IT support ticket management application.

The application allows users to report incidents and support requests, while technicians manage and resolve tickets. Administrators manage users, categories, assignments and platform operations.

### Main objectives

- Provide a clear ticket lifecycle.
- Facilitate collaboration between technicians.
- Maintain a complete history of important ticket operations.
- Enforce role-based authorization on the server.
- Maintain a testable, maintainable and deployable codebase.

## 2. Language and naming conventions

### Language

- User interface: French.
- User-facing validation and error messages: French.
- Source code, identifiers and technical documentation: English.
- Git commit messages: English.

### Naming

- Variables and functions: `camelCase`.
- React components and classes: `PascalCase`.
- Types and interfaces: `PascalCase`.
- Files and directories: `kebab-case`, unless a framework convention requires otherwise.
- Constants: `UPPER_SNAKE_CASE` only for genuine global constants.

Use descriptive names. Avoid unnecessary abbreviations.

## 3. Architecture

The application follows a feature-based architecture combined with
a layered server-side architecture.

The reference architecture is documented in
`docs/architecture/application-structure.md`.

### Main responsibilities

- `src/app/`: Next.js routes, layouts, application entry points,
  and page composition.
- `src/components/`: shared UI and layout components.
- `src/features/`: feature-specific presentation and supporting logic.
- `src/server/repositories/`: data access and persistence.
- `src/server/services/`: server-side business logic and technical services.
- `src/server/use-cases/`: application workflows and authorization.
- `src/server/workers/`: background processing.
- `src/lib/`: shared technical infrastructure and utilities.
- `src/types/`: globally shared types.
- `e2e/`: end-to-end tests.

### Feature ownership

The main features are:

- `auth`: authentication user experience and validation schemas.
- `tickets`: ticket management user experience.
- `users`: user profiles and account management user experience.
- `categories`: ticket category management user experience.
- `dashboard`: dashboard presentation.

Features own their presentation logic, components, hooks,
validation schemas, and feature-specific utilities.

Server-side business operations belong to the appropriate
server-side layers.

Do not create directories, abstractions or files before there
is a concrete need.

### Architectural boundaries

- Repositories encapsulate persistence operations.
- Services remain independent of repositories.
- Use cases coordinate repositories and services.
- Workers coordinate background operations using repositories
  and services.
- Application entry points delegate business operations to use cases.
- Presentation modules must not access repositories or database
  infrastructure directly.

Architectural dependencies are enforced where applicable through
`eslint-plugin-boundaries`.

### Cross-feature communication

Features must not depend directly on another feature's internal
implementation.

When cross-feature communication is necessary:

1. Expose an explicit public interface from the owning feature.
2. Coordinate server-side business workflows through application
   use cases.
3. Preserve the responsibilities of each architectural layer.

Use `public.ts` only when a feature actually needs a public boundary.

Avoid systematic barrel exports.

## 4. Next.js and server/client boundaries

- Use Server Components by default.
- Use Client Components only when browser-side interactivity requires them.
- Keep database access, business services and application use cases on the server.
- Never import Prisma into client-side code.
- Never expose secrets or internal server data to the browser.
- Use `server-only` where appropriate to protect server modules.
- Server Actions and Route Handlers are entry points, not substitutes for business services.
- Validate all data received from external or client-controlled inputs on the server.

Keep route files in `src/app/` focused on routing and page composition.

## 5. Data access and persistence

Prisma is the application's ORM.

### Ownership

Database queries and mutations belong to
`src/server/repositories/`.

Shared database infrastructure, including the Prisma client,
belongs to `src/lib/db/`.

Repositories:

- Encapsulate database queries and mutations.
- Expose explicit persistence contracts.
- Translate identifiable persistence errors.
- Support transaction-scoped database clients when required.
- Return only the data required by their consumers.

Repositories must not orchestrate business workflows or depend
on services, use cases, or workers.

Do not access Prisma directly from React components,
application entry points, services, or workers.

### Database operations

- Use transactions when a business operation requires multiple
  writes to succeed or fail together.
- Coordinate transactional business operations at the use-case level.
- Keep database queries and mutations inside repositories.
- Record important ticket changes in the ticket history.
- Avoid transactions for ordinary reads unless there is a
  demonstrated consistency requirement.
- Do not expose unnecessary persistence details to consumers.

Generated Prisma types may be used by server-side modules
where required.

## 6. Authentication and authorization

Authentication and authorization are distinct responsibilities.

- Authentication identifies the current user and establishes their session.
- Authorization determines which operations the user may perform.

Authentication responsibilities follow the application's
server-side architecture.

- Authentication persistence belongs to `src/server/repositories/`.
- Password hashing, session token handling, and independent
  authentication logic belong to `src/server/services/`.
- Authentication workflows and server-side authorization belong
  to `src/server/use-cases/`.
- Authentication user interfaces and feature-specific validation
  belong to `src/features/auth/`.
- Framework-specific authentication integration belongs to
  the appropriate application entry points or shared server-side
  technical modules.

Authorization must be enforced during protected server-side
operations.

### Roles

The application defines three roles:

- `USER`
- `TECHNICIAN`
- `ADMIN`

### Authorization rules

#### USER

- Create tickets for themselves.
- View their own tickets only.
- Comment on their own tickets, subject to ticket state and business rules.
- Confirm or refuse ticket resolution.
- Reopen their own closed tickets with a public justification.
- Cannot assign tickets.
- Cannot manage users or categories.

#### TECHNICIAN

- View tickets currently assigned to them.
- Process tickets assigned to them, subject to ticket state and business rules.
- Change ticket status and priority where permitted.
- Comment on tickets assigned to them, subject to ticket state.
- Retain read-only access to tickets they last handled when they are closed or cancelled, subject to assignment history.
- Cannot create tickets.
- Cannot assign or reassign tickets.
- Cannot view tickets assigned to other technicians.
- Cannot manage users or categories.

#### ADMIN

- View all tickets.
- Create tickets on behalf of existing active users.
- Assign and reassign tickets to active technicians.
- Manage ticket categories.
- Manage user accounts and roles.
- Access the global dashboard.
- Perform exceptional ticket operations where explicitly permitted by business rules.

### Security requirements

- Enforce authorization on every protected server operation.
- Never rely on hidden buttons or client-side checks as security controls.
- Check resource ownership and current assignment for ticket-specific operations.
- Check the current ticket state before executing state-changing operations.
- Revoke a technician's operational access immediately after reassignment.
- Preserve read-only access to terminal tickets only under the defined historical assignment rules.
- Test both unauthorized and forbidden access.

## 7. Business rules and error handling

Business rules belong to the server-side modules responsible
for their execution.

Independent and reusable business logic belongs to services,
while operation-specific rules and authorization belong to
application use cases.

Feature-specific presentation logic and validation remain
within their owning feature.

Use typed business exceptions for identifiable business failures.

Examples:

- `TicketNotFoundError`
- `TicketAlreadyClosedError`
- `TicketAssignmentError`
- `UserNotFoundError`

Translate these errors at application entry points, such as Server Actions and Route Handlers.

Distinguish the following categories:

- Validation errors.
- Business errors.
- Authorization errors.
- Infrastructure errors.

Never expose raw database errors, stack traces, secrets or internal technical messages to users.

User-facing messages must be understandable and written in French.

Technical logs and error identifiers remain in English.

## 8. Application use cases

`src/server/use-cases/` contains application workflows
that implement business operations.

Use cases may:

- Coordinate repositories and server-side services.
- Enforce operation-specific business rules.
- Enforce server-side authorization.
- Define the application-level execution sequence.
- Coordinate transactional operations when required.
- Coordinate operations involving multiple business capabilities.

Use cases must not:

- Implement database queries or mutations directly.
- Duplicate reusable business logic already provided by services.
- Depend on presentation modules.
- Expose unnecessary persistence details.
- Become a general-purpose service collection without clear
  responsibilities.

## 9. Validation

Use Zod for validation at system boundaries.

Validate:

- Form submissions.
- Server Action inputs.
- Route Handler inputs.
- External data entering the application.

Keep validation schemas close to the feature that owns the relevant data or operation.

Do not trust client-side validation alone.

## 10. Testing strategy

### Unit tests

Use Vitest for isolated business logic, utilities and validation schemas.

Place unit tests close to the tested source files.

Naming convention:

- `*.test.ts`
- `*.test.tsx`

### Integration tests

Use an isolated PostgreSQL test database for tests involving persistence and database behavior.

Test important feature operations and their authorization rules.

### Component tests

Use React Testing Library for components whose behavior or interaction requires testing.

### End-to-end tests

Use Playwright.

Store E2E tests in the root `e2e/` directory.

Prioritize critical user journeys:

- Authentication.
- Ticket creation.
- Ticket consultation.
- Ticket comments.
- Ticket assignment.
- Status changes.
- User and category administration.
- Forbidden access attempts.

Tests must verify actual behavior rather than implementation details.

## 11. Code quality

- Keep TypeScript strict.
- Avoid `any`; use explicit types or safe alternatives.
- Prefer inferred types when they remain clear.
- Avoid unnecessary abstractions and premature generalization.
- Keep functions and components focused.
- Handle errors explicitly.
- Remove dead code and unused dependencies.
- Do not suppress lint or TypeScript errors without a documented reason.

Use the `@/*` alias for imports from `src/`.

## 12. Git conventions

Use Conventional Commits.

Examples:

- `chore(config): configure project conventions`
- `feat(tickets): add ticket creation`
- `fix(auth): prevent unauthorized access`
- `test(tickets): cover ticket assignment rules`
- `docs(architecture): document feature boundaries`

Keep commits small and focused.

Create a commit after each validated implementation milestone.

Do not combine unrelated dependency groups or implementation changes into one commit.

## 13. Dependency management

- Use pnpm as the package manager.
- Keep the lockfile synchronized with dependency changes.
- Install dependencies in logical groups.
- Validate the application after each dependency group.
- Avoid adding packages when native platform capabilities are sufficient.
- Do not upgrade unrelated dependencies as part of an implementation task.

## 14. Validation before completion

Before considering an implementation milestone complete, run the relevant checks.

At minimum, when applicable:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For E2E milestones:

```bash
pnpm test:e2e
```

Review the Git diff and ensure that no unintended files or changes are included.

Never report a check as successful unless it has actually been executed successfully.

## 15. Development workflow

For each implementation milestone:

1. Inspect the existing code and relevant project documentation.
2. Identify the scope and expected behavior.
3. Define the files that need to change.
4. Implement only the approved scope.
5. Add or update tests.
6. Run the relevant validation commands.
7. Review the changes.
8. Create a focused Conventional Commit.
9. Confirm the resulting Git state.

Do not skip validation or commit steps.

## 16. Framework documentation

This project uses a recent Next.js version.

Before implementing Next.js-specific features, consult the documentation installed with the actual project version.

Do not assume that conventions from older Next.js versions still apply.

Preserve framework-generated instructions and files unless there is a documented reason to change them.

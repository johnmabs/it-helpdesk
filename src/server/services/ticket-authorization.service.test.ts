import { describe, expect, it, vi } from "vitest";

import {
  createTicketAuthorizationService,
  type TicketAccessContext,
} from "./ticket-authorization.service";

vi.mock("server-only", () => ({}));

const service = createTicketAuthorizationService();

const requester = {
  id: "user-1",
  role: "USER",
} as const;

const technician = {
  id: "technician-1",
  role: "TECHNICIAN",
} as const;

const admin = {
  id: "admin-1",
  role: "ADMIN",
} as const;

function createTicket(
  overrides: Partial<TicketAccessContext> = {},
): TicketAccessContext {
  return {
    requesterId: requester.id,
    currentAssigneeId: technician.id,
    lastAssigneeId: technician.id,
    status: "OPEN",
    ...overrides,
  };
}

describe("TicketAuthorizationService", () => {
  describe("canView", () => {
    it("allows a requester to view their own ticket", () => {
      expect(service.canView(requester, createTicket())).toBe(true);
    });

    it("denies a requester access to another user's ticket", () => {
      const ticket = createTicket({
        requesterId: "user-2",
      });

      expect(service.canView(requester, ticket)).toBe(false);
    });

    it("allows an administrator to view any ticket", () => {
      expect(service.canView(admin, createTicket())).toBe(true);
    });

    it("allows the currently assigned technician to view a ticket", () => {
      expect(service.canView(technician, createTicket())).toBe(true);
    });

    it("denies access after reassignment to another technician", () => {
      const ticket = createTicket({
        currentAssigneeId: "technician-2",
      });

      expect(service.canView(technician, ticket)).toBe(false);
    });

    it("denies technician access to an unassigned active ticket", () => {
      const ticket = createTicket({
        currentAssigneeId: null,
      });

      expect(service.canView(technician, ticket)).toBe(false);
    });

    it.each(["CLOSED", "CANCELLED"] as const)(
      "allows the last assigned technician to view a %s ticket",
      (status) => {
        const ticket = createTicket({
          status,
          currentAssigneeId: null,
        });

        expect(service.canView(technician, ticket)).toBe(true);
      },
    );

    it("denies access to a terminal ticket last handled by another technician", () => {
      const ticket = createTicket({
        status: "CLOSED",
        currentAssigneeId: null,
        lastAssigneeId: "technician-2",
      });

      expect(service.canView(technician, ticket)).toBe(false);
    });

    it("denies technician access to a terminal ticket without assignment history", () => {
      const ticket = createTicket({
        status: "CANCELLED",
        currentAssigneeId: null,
        lastAssigneeId: null,
      });

      expect(service.canView(technician, ticket)).toBe(false);
    });
  });

  describe("canParticipate", () => {
    it("allows a requester to participate in their own ticket", () => {
      expect(service.canParticipate(requester, createTicket())).toBe(true);
    });

    it("denies a requester participation in another user's ticket", () => {
      const ticket = createTicket({
        requesterId: "user-2",
      });

      expect(service.canParticipate(requester, ticket)).toBe(false);
    });

    it("allows an administrator to participate in an active ticket", () => {
      expect(service.canParticipate(admin, createTicket())).toBe(true);
    });

    it("allows the currently assigned technician to participate", () => {
      expect(service.canParticipate(technician, createTicket())).toBe(true);
    });

    it("denies technician participation after reassignment", () => {
      const ticket = createTicket({
        currentAssigneeId: "technician-2",
      });

      expect(service.canParticipate(technician, ticket)).toBe(false);
    });

    it("denies technician participation in an unassigned ticket", () => {
      const ticket = createTicket({
        currentAssigneeId: null,
      });

      expect(service.canParticipate(technician, ticket)).toBe(false);
    });

    it.each([requester, technician, admin])(
      "allows $role participation in a resolved ticket",
      (actor) => {
        const ticket = createTicket({
          status: "RESOLVED",
        });

        expect(service.canParticipate(actor, ticket)).toBe(true);
      },
    );

    it.each(["CLOSED", "CANCELLED"] as const)(
      "denies participation for every role in a %s ticket",
      (status) => {
        const ticket = createTicket({
          status,
          currentAssigneeId: null,
        });

        expect(service.canParticipate(requester, ticket)).toBe(false);
        expect(service.canParticipate(technician, ticket)).toBe(false);
        expect(service.canParticipate(admin, ticket)).toBe(false);
      },
    );
  });
});

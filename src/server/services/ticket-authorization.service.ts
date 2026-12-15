import "server-only";

import type { TicketStatus, UserRole } from "../../../generated/prisma/client";

export type TicketActor = {
  id: string;
  role: UserRole;
};

export type TicketAccessContext = {
  requesterId: string;
  currentAssigneeId: string | null;
  lastAssigneeId: string | null;
  status: TicketStatus;
};

export interface TicketAuthorizationService {
  canView(actor: TicketActor, ticket: TicketAccessContext): boolean;

  canParticipate(actor: TicketActor, ticket: TicketAccessContext): boolean;
}

function isTerminalStatus(status: TicketStatus): boolean {
  return status === "CLOSED" || status === "CANCELLED";
}

export function createTicketAuthorizationService(): TicketAuthorizationService {
  return {
    canView(actor, ticket) {
      switch (actor.role) {
        case "ADMIN":
          return true;

        case "USER":
          return ticket.requesterId === actor.id;

        case "TECHNICIAN":
          if (isTerminalStatus(ticket.status)) {
            return ticket.lastAssigneeId === actor.id;
          }

          return ticket.currentAssigneeId === actor.id;

        default:
          return false;
      }
    },

    canParticipate(actor, ticket) {
      if (isTerminalStatus(ticket.status)) {
        return false;
      }

      switch (actor.role) {
        case "ADMIN":
          return true;

        case "USER":
          return ticket.requesterId === actor.id;

        case "TECHNICIAN":
          return ticket.currentAssigneeId === actor.id;

        default:
          return false;
      }
    },
  };
}

export const ticketAuthorizationService = createTicketAuthorizationService();

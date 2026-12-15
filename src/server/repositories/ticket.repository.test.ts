import { beforeEach, describe, expect, it, vi } from "vitest";

import { Prisma } from "../../../generated/prisma/client";

import {
  TicketReferenceAlreadyExistsError,
  TicketRepositoryError,
} from "./ticket.repository.errors";

const prismaMocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    ticket: prismaMocks,
  },
}));

import type { TicketDetailRecord, TicketListRecord } from "./ticket.repository";
import { ticketRepository } from "./ticket.repository";

const ticketDetail: TicketDetailRecord = {
  id: "ticket-123",
  reference: "HD-2026-000001",
  title: "Connexion impossible",
  description: "Impossible de se connecter au réseau.",
  status: "OPEN",
  priority: "MEDIUM",
  requesterId: "user-123",
  createdById: "user-123",
  categoryId: "category-123",
  currentAssigneeId: null,
  requester: {
    id: "user-123",
    fullName: "John Doe",
    email: "john@example.com",
    phone: null,
  },
  creator: {
    id: "user-123",
    fullName: "John Doe",
  },
  assignee: null,
  category: {
    id: "category-123",
    name: "Réseau",
  },
  createdAt: new Date("2026-12-01T08:00:00.000Z"),
  updatedAt: new Date("2026-12-01T08:00:00.000Z"),
};

const ticketListItem: TicketListRecord = {
  id: ticketDetail.id,
  reference: ticketDetail.reference,
  title: ticketDetail.title,
  status: ticketDetail.status,
  priority: ticketDetail.priority,
  requester: {
    id: "user-123",
    fullName: "John Doe",
  },
  category: {
    id: "category-123",
    name: "Réseau",
  },
  assignee: null,
  createdAt: ticketDetail.createdAt,
};

function prismaError(
  code: "P2002" | "P2025",
  target: string | string[] = ["reference"],
): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Prisma test error", {
    code,
    clientVersion: "7.10.1",
    meta: { target },
  });
}

describe("ticketRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("findById", () => {
    it("returns a detailed ticket", async () => {
      prismaMocks.findUnique.mockResolvedValue(ticketDetail);

      const result = await ticketRepository.findById("ticket-123");

      expect(result).toEqual(ticketDetail);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: "ticket-123" },
        select: expect.objectContaining({
          id: true,
          reference: true,
          requester: expect.any(Object),
          creator: expect.any(Object),
          assignee: expect.any(Object),
          category: expect.any(Object),
        }),
      });
    });

    it("returns null when the ticket does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(ticketRepository.findById("unknown")).resolves.toBeNull();
    });

    it("wraps unexpected Prisma errors", async () => {
      const databaseError = new Error("Database connection failed");

      prismaMocks.findUnique.mockRejectedValue(databaseError);

      await expect(ticketRepository.findById("ticket-123")).rejects.toThrow(
        TicketRepositoryError,
      );
    });
  });

  describe("findAccessContextById", () => {
    it("returns the ticket access context with the last assignee", async () => {
      prismaMocks.findUnique.mockResolvedValue({
        id: "ticket-123",
        requesterId: "user-123",
        currentAssigneeId: null,
        status: "CLOSED",
        assignments: [
          {
            technicianId: "technician-123",
          },
        ],
      });

      const result = await ticketRepository.findAccessContextById("ticket-123");

      expect(result).toEqual({
        id: "ticket-123",
        requesterId: "user-123",
        currentAssigneeId: null,
        lastAssigneeId: "technician-123",
        status: "CLOSED",
      });

      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: {
          id: "ticket-123",
        },
        select: {
          id: true,
          requesterId: true,
          currentAssigneeId: true,
          status: true,
          assignments: {
            select: {
              technicianId: true,
            },
            orderBy: {
              assignedAt: "desc",
            },
            take: 1,
          },
        },
      });
    });

    it("returns a null last assignee when no assignment history exists", async () => {
      prismaMocks.findUnique.mockResolvedValue({
        id: "ticket-123",
        requesterId: "user-123",
        currentAssigneeId: null,
        status: "OPEN",
        assignments: [],
      });

      const result = await ticketRepository.findAccessContextById("ticket-123");

      expect(result).toEqual({
        id: "ticket-123",
        requesterId: "user-123",
        currentAssigneeId: null,
        lastAssigneeId: null,
        status: "OPEN",
      });
    });

    it("returns null when the ticket does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        ticketRepository.findAccessContextById("unknown"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected Prisma errors", async () => {
      const databaseError = new Error("Database connection failed");

      prismaMocks.findUnique.mockRejectedValue(databaseError);

      await expect(
        ticketRepository.findAccessContextById("ticket-123"),
      ).rejects.toBeInstanceOf(TicketRepositoryError);
    });
  });

  describe("findByReference", () => {
    it("returns a detailed ticket", async () => {
      prismaMocks.findUnique.mockResolvedValue(ticketDetail);

      const result = await ticketRepository.findByReference("HD-2026-000001");

      expect(result).toEqual(ticketDetail);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { reference: "HD-2026-000001" },
        select: expect.objectContaining({
          id: true,
          reference: true,
          requester: expect.any(Object),
          creator: expect.any(Object),
          assignee: expect.any(Object),
          category: expect.any(Object),
        }),
      });
    });

    it("returns null when the reference does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        ticketRepository.findByReference("HD-2026-999999"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected Prisma errors", async () => {
      const databaseError = new Error("Database connection failed");

      prismaMocks.findUnique.mockRejectedValue(databaseError);

      await expect(
        ticketRepository.findByReference("HD-2026-000001"),
      ).rejects.toThrow(TicketRepositoryError);
    });
  });

  describe("findMany", () => {
    it("returns tickets with default pagination", async () => {
      prismaMocks.findMany.mockResolvedValue([ticketListItem]);
      prismaMocks.count.mockResolvedValue(1);

      const result = await ticketRepository.findMany();

      expect(result).toEqual({
        items: [ticketListItem],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith({
        where: {},
        select: expect.any(Object),
        orderBy: { createdAt: "desc" },
        skip: 0,
        take: 20,
      });

      expect(prismaMocks.count).toHaveBeenCalledWith({
        where: {},
      });
    });

    it("applies custom pagination", async () => {
      prismaMocks.findMany.mockResolvedValue([ticketListItem]);
      prismaMocks.count.mockResolvedValue(45);

      const result = await ticketRepository.findMany({
        page: 3,
        pageSize: 10,
      });

      expect(result).toMatchObject({
        total: 45,
        page: 3,
        pageSize: 10,
        totalPages: 5,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 10,
        }),
      );
    });

    it("returns zero total pages when no tickets exist", async () => {
      prismaMocks.findMany.mockResolvedValue([]);
      prismaMocks.count.mockResolvedValue(0);

      const result = await ticketRepository.findMany();

      expect(result.total).toBe(0);
      expect(result.totalPages).toBe(0);
    });

    it("applies combined filters", async () => {
      prismaMocks.findMany.mockResolvedValue([ticketListItem]);
      prismaMocks.count.mockResolvedValue(1);

      await ticketRepository.findMany({
        status: ["OPEN", "IN_PROGRESS"],
        priority: ["HIGH", "CRITICAL"],
        categoryId: "category-123",
        requesterId: "user-123",
        createdById: "user-456",
        currentAssigneeId: "user-789",
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: { in: ["OPEN", "IN_PROGRESS"] },
            priority: { in: ["HIGH", "CRITICAL"] },
            categoryId: "category-123",
            requesterId: "user-123",
            createdById: "user-456",
            currentAssigneeId: "user-789",
          },
        }),
      );

      expect(prismaMocks.count).toHaveBeenCalledWith({
        where: {
          status: { in: ["OPEN", "IN_PROGRESS"] },
          priority: { in: ["HIGH", "CRITICAL"] },
          categoryId: "category-123",
          requesterId: "user-123",
          createdById: "user-456",
          currentAssigneeId: "user-789",
        },
      });
    });

    it("filters tickets without an assignee", async () => {
      prismaMocks.findMany.mockResolvedValue([ticketListItem]);
      prismaMocks.count.mockResolvedValue(1);

      await ticketRepository.findMany({
        currentAssigneeId: null,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            currentAssigneeId: null,
          },
        }),
      );
    });

    it("ignores empty status and priority filters", async () => {
      prismaMocks.findMany.mockResolvedValue([]);
      prismaMocks.count.mockResolvedValue(0);

      await ticketRepository.findMany({
        status: [],
        priority: [],
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
        }),
      );
    });

    it("searches by reference and title without case sensitivity", async () => {
      prismaMocks.findMany.mockResolvedValue([ticketListItem]);
      prismaMocks.count.mockResolvedValue(1);

      await ticketRepository.findMany({
        search: "  CONNEXION  ",
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              {
                reference: {
                  contains: "CONNEXION",
                  mode: "insensitive",
                },
              },
              {
                title: {
                  contains: "CONNEXION",
                  mode: "insensitive",
                },
              },
            ],
          },
        }),
      );
    });

    it("ignores an empty search after trimming whitespace", async () => {
      prismaMocks.findMany.mockResolvedValue([]);
      prismaMocks.count.mockResolvedValue(0);

      await ticketRepository.findMany({
        search: "   ",
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
        }),
      );
    });

    it("filters tickets using an inclusive date range", async () => {
      const createdFrom = new Date("2026-12-01T00:00:00.000Z");
      const createdTo = new Date("2026-12-01T23:59:59.999Z");

      prismaMocks.findMany.mockResolvedValue([ticketListItem]);
      prismaMocks.count.mockResolvedValue(1);

      await ticketRepository.findMany({
        createdFrom,
        createdTo,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            createdAt: {
              gte: createdFrom,
              lte: createdTo,
            },
          },
        }),
      );
    });

    it("supports filtering with only a start date", async () => {
      const createdFrom = new Date("2026-12-01T00:00:00.000Z");

      prismaMocks.findMany.mockResolvedValue([]);
      prismaMocks.count.mockResolvedValue(0);

      await ticketRepository.findMany({ createdFrom });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            createdAt: { gte: createdFrom },
          },
        }),
      );
    });

    it("supports filtering with only an end date", async () => {
      const createdTo = new Date("2026-12-01T23:59:59.999Z");

      prismaMocks.findMany.mockResolvedValue([]);
      prismaMocks.count.mockResolvedValue(0);

      await ticketRepository.findMany({ createdTo });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            createdAt: { lte: createdTo },
          },
        }),
      );
    });

    it.each([0, -1, 1.5, NaN])(
      "rejects invalid page number: %s",
      async (page) => {
        await expect(ticketRepository.findMany({ page })).rejects.toThrow(
          "Page must be a positive integer.",
        );

        expect(prismaMocks.findMany).not.toHaveBeenCalled();
        expect(prismaMocks.count).not.toHaveBeenCalled();
      },
    );

    it.each([0, -1, 1.5, 101, NaN])(
      "rejects invalid page size: %s",
      async (pageSize) => {
        await expect(ticketRepository.findMany({ pageSize })).rejects.toThrow(
          "Page size must be an integer between 1 and 100.",
        );

        expect(prismaMocks.findMany).not.toHaveBeenCalled();
        expect(prismaMocks.count).not.toHaveBeenCalled();
      },
    );

    it("rejects invalid date filters", async () => {
      await expect(
        ticketRepository.findMany({
          createdFrom: new Date("invalid"),
        }),
      ).rejects.toThrow("Ticket date filters must contain valid dates.");

      expect(prismaMocks.findMany).not.toHaveBeenCalled();
      expect(prismaMocks.count).not.toHaveBeenCalled();
    });

    it("rejects a start date later than the end date", async () => {
      await expect(
        ticketRepository.findMany({
          createdFrom: new Date("2026-12-02T00:00:00.000Z"),
          createdTo: new Date("2026-12-01T00:00:00.000Z"),
        }),
      ).rejects.toThrow("The start date must not be later than the end date.");

      expect(prismaMocks.findMany).not.toHaveBeenCalled();
      expect(prismaMocks.count).not.toHaveBeenCalled();
    });

    it("wraps unexpected Prisma errors", async () => {
      prismaMocks.findMany.mockRejectedValue(
        new Error("Database connection failed"),
      );

      await expect(ticketRepository.findMany()).rejects.toThrow(
        TicketRepositoryError,
      );
    });
  });

  describe("create", () => {
    it("creates a ticket with the provided data", async () => {
      prismaMocks.create.mockResolvedValue(ticketDetail);

      const result = await ticketRepository.create({
        reference: "HD-2026-000001",
        title: "Connexion impossible",
        description: "Impossible de se connecter au réseau.",
        priority: "MEDIUM",
        requesterId: "user-123",
        createdById: "user-123",
        categoryId: "category-123",
      });

      expect(result).toEqual(ticketDetail);

      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: {
          reference: "HD-2026-000001",
          title: "Connexion impossible",
          description: "Impossible de se connecter au réseau.",
          priority: "MEDIUM",
          requesterId: "user-123",
          createdById: "user-123",
          categoryId: "category-123",
        },
        select: expect.any(Object),
      });
    });

    it("translates duplicate reference errors", async () => {
      prismaMocks.create.mockRejectedValue(prismaError("P2002", ["reference"]));

      await expect(
        ticketRepository.create({
          reference: "HD-2026-000001",
          title: "Connexion impossible",
          description: "Description",
          priority: "MEDIUM",
          requesterId: "user-123",
          createdById: "user-123",
          categoryId: "category-123",
        }),
      ).rejects.toBeInstanceOf(TicketReferenceAlreadyExistsError);
    });

    it("wraps unrelated unique constraint errors", async () => {
      prismaMocks.create.mockRejectedValue(
        prismaError("P2002", ["someOtherField"]),
      );

      await expect(
        ticketRepository.create({
          reference: "HD-2026-000001",
          title: "Connexion impossible",
          description: "Description",
          priority: "MEDIUM",
          requesterId: "user-123",
          createdById: "user-123",
          categoryId: "category-123",
        }),
      ).rejects.toBeInstanceOf(TicketRepositoryError);
    });
  });

  describe("update", () => {
    it("updates a ticket and returns its detailed record", async () => {
      prismaMocks.update.mockResolvedValue(ticketDetail);

      const result = await ticketRepository.update("ticket-123", {
        title: "Updated title",
        description: "Updated description",
        priority: "HIGH",
        categoryId: "category-456",
      });

      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "ticket-123" },
        data: {
          title: "Updated title",
          description: "Updated description",
          priority: "HIGH",
          categoryId: "category-456",
        },
        select: expect.any(Object),
      });

      expect(result).toEqual(ticketDetail);
    });

    it("throws TicketNotFoundError when the ticket does not exist", async () => {
      prismaMocks.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Record not found", {
          code: "P2025",
          clientVersion: "test",
        }),
      );

      await expect(
        ticketRepository.update("ticket-123", {
          title: "Updated title",
        }),
      ).rejects.toThrow('Ticket with id "ticket-123" was not found.');
    });

    it("rejects an empty update payload", async () => {
      await expect(ticketRepository.update("ticket-123", {})).rejects.toThrow(
        "At least one ticket field must be provided for update.",
      );

      expect(prismaMocks.update).not.toHaveBeenCalled();
    });

    it("wraps unexpected Prisma errors", async () => {
      prismaMocks.update.mockRejectedValue(
        new Error("Database connection failed"),
      );

      await expect(
        ticketRepository.update("ticket-123", {
          title: "Updated title",
        }),
      ).rejects.toThrow("Failed to update ticket.");
    });
  });

  describe("updateStatus", () => {
    it("updates the ticket status and returns its detailed record", async () => {
      prismaMocks.update.mockResolvedValue({
        ...ticketDetail,
        status: "IN_PROGRESS",
      });

      const result = await ticketRepository.updateStatus(
        "ticket-123",
        "IN_PROGRESS",
      );

      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "ticket-123" },
        data: { status: "IN_PROGRESS" },
        select: expect.any(Object),
      });

      expect(result).toEqual({
        ...ticketDetail,
        status: "IN_PROGRESS",
      });
    });

    it("throws TicketNotFoundError when the ticket does not exist", async () => {
      prismaMocks.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Record not found", {
          code: "P2025",
          clientVersion: "test",
        }),
      );

      await expect(
        ticketRepository.updateStatus("ticket-123", "IN_PROGRESS"),
      ).rejects.toThrow('Ticket with id "ticket-123" was not found.');
    });

    it("wraps unexpected Prisma errors", async () => {
      prismaMocks.update.mockRejectedValue(
        new Error("Database connection failed"),
      );

      await expect(
        ticketRepository.updateStatus("ticket-123", "IN_PROGRESS"),
      ).rejects.toThrow("Failed to update ticket status.");
    });
  });

  describe("updateAssignee", () => {
    it("assigns a ticket and returns its detailed record", async () => {
      const assignedTicket = {
        ...ticketDetail,
        currentAssigneeId: "user-789",
        assignee: {
          id: "user-789",
          fullName: "Jane Doe",
        },
      };

      prismaMocks.update.mockResolvedValue(assignedTicket);

      const result = await ticketRepository.updateAssignee(
        "ticket-123",
        "user-789",
      );

      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "ticket-123" },
        data: { currentAssigneeId: "user-789" },
        select: expect.any(Object),
      });

      expect(result).toEqual(assignedTicket);
    });

    it("removes the current assignee when null is provided", async () => {
      const unassignedTicket = {
        ...ticketDetail,
        currentAssigneeId: null,
        assignee: null,
      };

      prismaMocks.update.mockResolvedValue(unassignedTicket);

      const result = await ticketRepository.updateAssignee("ticket-123", null);

      expect(prismaMocks.update).toHaveBeenCalledWith({
        where: { id: "ticket-123" },
        data: { currentAssigneeId: null },
        select: expect.any(Object),
      });

      expect(result).toEqual(unassignedTicket);
    });

    it("throws TicketNotFoundError when the ticket does not exist", async () => {
      prismaMocks.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Record not found", {
          code: "P2025",
          clientVersion: "test",
        }),
      );

      await expect(
        ticketRepository.updateAssignee("ticket-123", "user-789"),
      ).rejects.toThrow('Ticket with id "ticket-123" was not found.');
    });

    it("wraps unexpected Prisma errors", async () => {
      prismaMocks.update.mockRejectedValue(
        new Error("Database connection failed"),
      );

      await expect(
        ticketRepository.updateAssignee("ticket-123", "user-789"),
      ).rejects.toThrow("Failed to update ticket assignee.");
    });
  });
});

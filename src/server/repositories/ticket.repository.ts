import "server-only";

import type { PrismaClientOrTransaction } from "./repository.types";

import {
  Prisma,
  type Priority,
  type TicketStatus,
} from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";
import {
  TicketRepositoryError,
  TicketReferenceAlreadyExistsError,
  TicketNotFoundError,
} from "./ticket.repository.errors";

export type TicketPersonSummary = {
  id: string;
  fullName: string;
};

export type TicketDetail = {
  id: string;
  reference: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: Priority;
  requesterId: string;
  createdById: string;
  categoryId: string;
  currentAssigneeId: string | null;
  requester: TicketPersonSummary & {
    email: string;
    phone: string | null;
  };
  creator: TicketPersonSummary;
  assignee: TicketPersonSummary | null;
  category: {
    id: string;
    name: string;
  };
  createdAt: Date;
  updatedAt: Date;
};

export type TicketListItem = {
  id: string;
  reference: string;
  title: string;
  status: TicketStatus;
  priority: Priority;
  requester: TicketPersonSummary;
  category: {
    id: string;
    name: string;
  };
  assignee: TicketPersonSummary | null;
  createdAt: Date;
};

export type TicketAccessContextRecord = {
  id: string;
  requesterId: string;
  currentAssigneeId: string | null;
  lastAssigneeId: string | null;
  status: TicketStatus;
};

const ticketDetailSelect = {
  id: true,
  reference: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  requesterId: true,
  createdById: true,
  categoryId: true,
  currentAssigneeId: true,
  requester: {
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
    },
  },
  creator: {
    select: {
      id: true,
      fullName: true,
    },
  },
  assignee: {
    select: {
      id: true,
      fullName: true,
    },
  },
  category: {
    select: {
      id: true,
      name: true,
    },
  },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TicketSelect;

const ticketListItemSelect = {
  id: true,
  reference: true,
  title: true,
  status: true,
  priority: true,
  requester: {
    select: {
      id: true,
      fullName: true,
    },
  },
  category: {
    select: {
      id: true,
      name: true,
    },
  },
  assignee: {
    select: {
      id: true,
      fullName: true,
    },
  },
  createdAt: true,
} satisfies Prisma.TicketSelect;

const ticketAccessContextSelect = {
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
} satisfies Prisma.TicketSelect;

export type TicketDetailRecord = Prisma.TicketGetPayload<{
  select: typeof ticketDetailSelect;
}>;

export type TicketListRecord = Prisma.TicketGetPayload<{
  select: typeof ticketListItemSelect;
}>;

export type TicketFilters = {
  status?: TicketStatus[];
  priority?: Priority[];
  categoryId?: string;
  requesterId?: string;
  createdById?: string;
  currentAssigneeId?: string | null;
  createdFrom?: Date;
  createdTo?: Date;
  search?: string;
  page?: number;
  pageSize?: number;
};

export type TicketListResult = {
  items: TicketListRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type CreateTicketData = {
  reference: string;
  title: string;
  description: string;
  priority: Priority;
  requesterId: string;
  createdById: string;
  categoryId: string;
};

export type UpdateTicketData = {
  title?: string;
  description?: string;
  priority?: Priority;
  categoryId?: string;
};

type PaginationParams = {
  page: number;
  pageSize: number;
};

function resolvePagination(page?: number, pageSize?: number): PaginationParams {
  const resolvedPage = page ?? 1;
  const resolvedPageSize = pageSize ?? 20;

  if (!Number.isInteger(resolvedPage) || resolvedPage < 1) {
    throw new TicketRepositoryError("Page must be a positive integer.");
  }

  if (
    !Number.isInteger(resolvedPageSize) ||
    resolvedPageSize < 1 ||
    resolvedPageSize > 100
  ) {
    throw new TicketRepositoryError(
      "Page size must be an integer between 1 and 100.",
    );
  }

  return {
    page: resolvedPage,
    pageSize: resolvedPageSize,
  };
}

function validateTicketDateFilters(filters: TicketFilters): void {
  const { createdFrom, createdTo } = filters;

  if (
    (createdFrom && Number.isNaN(createdFrom.getTime())) ||
    (createdTo && Number.isNaN(createdTo.getTime()))
  ) {
    throw new TicketRepositoryError(
      "Ticket date filters must contain valid dates.",
    );
  }

  if (createdFrom && createdTo && createdFrom > createdTo) {
    throw new TicketRepositoryError(
      "The start date must not be later than the end date.",
    );
  }
}

function validateUpdateTicketData(data: UpdateTicketData): void {
  if (Object.keys(data).length === 0) {
    throw new TicketRepositoryError(
      "At least one ticket field must be provided for update.",
    );
  }
}

function buildTicketWhere(filters: TicketFilters): Prisma.TicketWhereInput {
  const where: Prisma.TicketWhereInput = {};

  if (filters.status?.length) {
    where.status = { in: filters.status };
  }

  if (filters.priority?.length) {
    where.priority = { in: filters.priority };
  }

  if (filters.categoryId) {
    where.categoryId = filters.categoryId;
  }

  if (filters.requesterId) {
    where.requesterId = filters.requesterId;
  }

  if (filters.createdById) {
    where.createdById = filters.createdById;
  }

  if (filters.currentAssigneeId !== undefined) {
    where.currentAssigneeId = filters.currentAssigneeId;
  }

  if (filters.createdFrom || filters.createdTo) {
    where.createdAt = {
      ...(filters.createdFrom && { gte: filters.createdFrom }),
      ...(filters.createdTo && { lte: filters.createdTo }),
    };
  }

  const search = filters.search?.trim();

  if (search) {
    where.OR = [
      { reference: { contains: search, mode: "insensitive" } },
      { title: { contains: search, mode: "insensitive" } },
    ];
  }

  return where;
}

function isReferenceUniqueViolation(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== "P2002"
  ) {
    return false;
  }

  const target = error.meta?.target;

  if (Array.isArray(target)) {
    return target.includes("reference");
  }

  return typeof target === "string" && target.includes("reference");
}

export function createTicketRepository(
  client: PrismaClientOrTransaction = prisma,
) {
  return {
    async findById(id: string): Promise<TicketDetailRecord | null> {
      try {
        return await client.ticket.findUnique({
          where: { id },
          select: ticketDetailSelect,
        });
      } catch (error) {
        throw new TicketRepositoryError("Failed to retrieve ticket by id.", {
          cause: error,
        });
      }
    },

    async findAccessContextById(
      id: string,
    ): Promise<TicketAccessContextRecord | null> {
      try {
        const ticket = await client.ticket.findUnique({
          where: { id },
          select: ticketAccessContextSelect,
        });

        if (!ticket) {
          return null;
        }

        return {
          id: ticket.id,
          requesterId: ticket.requesterId,
          currentAssigneeId: ticket.currentAssigneeId,
          lastAssigneeId: ticket.assignments[0]?.technicianId ?? null,
          status: ticket.status,
        };
      } catch (error) {
        throw new TicketRepositoryError(
          "Failed to retrieve ticket access context.",
          { cause: error },
        );
      }
    },

    async findByReference(
      reference: string,
    ): Promise<TicketDetailRecord | null> {
      try {
        return await client.ticket.findUnique({
          where: { reference },
          select: ticketDetailSelect,
        });
      } catch (error) {
        throw new TicketRepositoryError(
          "Failed to retrieve ticket by reference.",
          { cause: error },
        );
      }
    },

    async findMany(filters: TicketFilters = {}): Promise<TicketListResult> {
      const { page, pageSize } = resolvePagination(
        filters.page,
        filters.pageSize,
      );

      validateTicketDateFilters(filters);

      const where = buildTicketWhere(filters);
      const skip = (page - 1) * pageSize;

      try {
        const [items, total] = await Promise.all([
          client.ticket.findMany({
            where,
            select: ticketListItemSelect,
            orderBy: {
              createdAt: "desc",
            },
            skip,
            take: pageSize,
          }),
          client.ticket.count({ where }),
        ]);

        return {
          items,
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        };
      } catch (error) {
        throw new TicketRepositoryError("Failed to retrieve tickets.", {
          cause: error,
        });
      }
    },

    async create(data: CreateTicketData): Promise<TicketDetailRecord> {
      try {
        return await client.ticket.create({
          data: {
            reference: data.reference,
            title: data.title,
            description: data.description,
            priority: data.priority,
            requesterId: data.requesterId,
            createdById: data.createdById,
            categoryId: data.categoryId,
          },
          select: ticketDetailSelect,
        });
      } catch (error) {
        if (isReferenceUniqueViolation(error)) {
          throw new TicketReferenceAlreadyExistsError();
        }

        throw new TicketRepositoryError("Failed to create ticket.", {
          cause: error,
        });
      }
    },

    async update(
      id: string,
      data: UpdateTicketData,
    ): Promise<TicketDetailRecord> {
      validateUpdateTicketData(data);

      try {
        return await client.ticket.update({
          where: { id },
          data,
          select: ticketDetailSelect,
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2025"
        ) {
          throw new TicketNotFoundError(id);
        }

        throw new TicketRepositoryError("Failed to update ticket.", {
          cause: error,
        });
      }
    },

    async updateStatus(
      id: string,
      status: TicketStatus,
    ): Promise<TicketDetailRecord> {
      try {
        return await client.ticket.update({
          where: { id },
          data: { status },
          select: ticketDetailSelect,
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2025"
        ) {
          throw new TicketNotFoundError(id);
        }

        throw new TicketRepositoryError("Failed to update ticket status.", {
          cause: error,
        });
      }
    },

    async updateAssignee(
      id: string,
      assigneeId: string | null,
    ): Promise<TicketDetailRecord> {
      try {
        return await client.ticket.update({
          where: { id },
          data: {
            currentAssigneeId: assigneeId,
          },
          select: ticketDetailSelect,
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2025"
        ) {
          throw new TicketNotFoundError(id);
        }

        throw new TicketRepositoryError("Failed to update ticket assignee.", {
          cause: error,
        });
      }
    },
  };
}

export const ticketRepository = createTicketRepository();

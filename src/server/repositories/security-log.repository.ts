import "server-only";

import type {
  Prisma,
  SecurityEventType,
} from "../../../generated/prisma/client";

import { prisma } from "@/lib/db/prisma";

import type { PrismaClientOrTransaction } from "./repository.types";

import { SecurityLogRepositoryError } from "./security-log.repository.errors";

export type SecurityLogRecord = {
  id: string;
  userId: string | null;
  eventType: SecurityEventType;
  sourceIp: string | null;
  description: string | null;
  createdAt: Date;
};

export type CreateSecurityLogData = {
  userId?: string | null;
  eventType: SecurityEventType;
  sourceIp?: string | null;
  description?: string | null;
};

export type SecurityLogFilters = {
  userId?: string | null;
  eventType?: SecurityEventType[];
  createdFrom?: Date;
  createdTo?: Date;
};

export type SecurityLogPagination = {
  page?: number;
  pageSize?: number;
};

export type FindManySecurityLogsResult = {
  items: SecurityLogRecord[];
  total: number;
  page: number;
  pageSize: number;
};

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const securityLogSelect = {
  id: true,
  userId: true,
  eventType: true,
  sourceIp: true,
  description: true,
  createdAt: true,
} satisfies Prisma.SecurityLogSelect;

function mapPersistenceError(error: unknown): never {
  if (error instanceof SecurityLogRepositoryError) {
    throw error;
  }

  throw new SecurityLogRepositoryError(
    "A security log persistence operation failed.",
    { cause: error },
  );
}

function normalizePagination(pagination: SecurityLogPagination): {
  page: number;
  pageSize: number;
} {
  const page = pagination.page ?? DEFAULT_PAGE;
  const pageSize = pagination.pageSize ?? DEFAULT_PAGE_SIZE;

  if (!Number.isSafeInteger(page) || page < 1) {
    throw new SecurityLogRepositoryError("Page must be a positive integer.");
  }

  if (
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > MAX_PAGE_SIZE
  ) {
    throw new SecurityLogRepositoryError(
      `Page size must be an integer between 1 and ${MAX_PAGE_SIZE}.`,
    );
  }

  return { page, pageSize };
}

function buildWhere(filters: SecurityLogFilters): Prisma.SecurityLogWhereInput {
  const where: Prisma.SecurityLogWhereInput = {};

  if (filters.userId !== undefined) {
    where.userId = filters.userId;
  }

  if (filters.eventType !== undefined) {
    where.eventType = {
      in: filters.eventType,
    };
  }

  const { createdFrom, createdTo } = filters;

  if (createdFrom !== undefined && !Number.isFinite(createdFrom.getTime())) {
    throw new SecurityLogRepositoryError("The createdFrom date is invalid.");
  }

  if (createdTo !== undefined && !Number.isFinite(createdTo.getTime())) {
    throw new SecurityLogRepositoryError("The createdTo date is invalid.");
  }

  if (
    createdFrom !== undefined &&
    createdTo !== undefined &&
    createdFrom.getTime() > createdTo.getTime()
  ) {
    throw new SecurityLogRepositoryError(
      "The createdFrom date must not be later than createdTo.",
    );
  }

  if (createdFrom !== undefined || createdTo !== undefined) {
    where.createdAt = {
      ...(createdFrom !== undefined ? { gte: createdFrom } : {}),
      ...(createdTo !== undefined ? { lte: createdTo } : {}),
    };
  }

  return where;
}

export function createSecurityLogRepository(
  db: PrismaClientOrTransaction = prisma,
) {
  return {
    async create(data: CreateSecurityLogData): Promise<SecurityLogRecord> {
      try {
        return await db.securityLog.create({
          data: {
            userId: data.userId ?? null,
            eventType: data.eventType,
            sourceIp: data.sourceIp ?? null,
            description: data.description ?? null,
          },
          select: securityLogSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async findById(id: string): Promise<SecurityLogRecord | null> {
      try {
        return await db.securityLog.findUnique({
          where: { id },
          select: securityLogSelect,
        });
      } catch (error) {
        mapPersistenceError(error);
      }
    },

    async findMany(
      filters: SecurityLogFilters = {},
      pagination: SecurityLogPagination = {},
    ): Promise<FindManySecurityLogsResult> {
      const { page, pageSize } = normalizePagination(pagination);

      const where = buildWhere(filters);

      try {
        const [items, total] = await Promise.all([
          db.securityLog.findMany({
            where,
            select: securityLogSelect,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            skip: (page - 1) * pageSize,
            take: pageSize,
          }),

          db.securityLog.count({ where }),
        ]);

        return {
          items,
          total,
          page,
          pageSize,
        };
      } catch (error) {
        mapPersistenceError(error);
      }
    },
  };
}

export type SecurityLogRepository = ReturnType<
  typeof createSecurityLogRepository
>;

export const securityLogRepository = createSecurityLogRepository();

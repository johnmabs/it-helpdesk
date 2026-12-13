import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  create: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    securityLog: prismaMocks,
  },
}));

import {
  createSecurityLogRepository,
  securityLogRepository,
  type SecurityLogRecord,
  type CreateSecurityLogData,
} from "./security-log.repository";

import type { PrismaClientOrTransaction } from "./repository.types";

import { SecurityLogRepositoryError } from "./security-log.repository.errors";

const securityLog: SecurityLogRecord = {
  id: "security-log-123",
  userId: "user-123",
  eventType: "LOGIN_SUCCESS",
  sourceIp: "192.168.1.25",
  description: "Authentication succeeded.",
  createdAt: new Date("2026-12-13T08:00:00.000Z"),
};

const securityLogSelect = {
  id: true,
  userId: true,
  eventType: true,
  sourceIp: true,
  description: true,
  createdAt: true,
};

const createData: CreateSecurityLogData = {
  userId: securityLog.userId,
  eventType: securityLog.eventType,
  sourceIp: securityLog.sourceIp,
  description: securityLog.description,
};

describe("securityLogRepository", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("create", () => {
    it("creates a security log associated with a user", async () => {
      prismaMocks.create.mockResolvedValue(securityLog);

      const result = await securityLogRepository.create(createData);

      expect(result).toEqual(securityLog);
      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: createData,
        select: securityLogSelect,
      });
    });

    it("creates a security log without an associated user", async () => {
      const anonymousLog: SecurityLogRecord = {
        ...securityLog,
        userId: null,
        eventType: "LOGIN_FAILED",
        sourceIp: null,
        description: null,
      };

      prismaMocks.create.mockResolvedValue(anonymousLog);

      const result = await securityLogRepository.create({
        eventType: "LOGIN_FAILED",
      });

      expect(result).toEqual(anonymousLog);
      expect(prismaMocks.create).toHaveBeenCalledWith({
        data: {
          userId: null,
          eventType: "LOGIN_FAILED",
          sourceIp: null,
          description: null,
        },
        select: securityLogSelect,
      });
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.create.mockRejectedValue(new Error("Database error"));

      await expect(
        securityLogRepository.create(createData),
      ).rejects.toBeInstanceOf(SecurityLogRepositoryError);
    });
  });

  describe("findById", () => {
    it("returns a security log by its identifier", async () => {
      prismaMocks.findUnique.mockResolvedValue(securityLog);

      const result = await securityLogRepository.findById(securityLog.id);

      expect(result).toEqual(securityLog);
      expect(prismaMocks.findUnique).toHaveBeenCalledWith({
        where: { id: securityLog.id },
        select: securityLogSelect,
      });
    });

    it("returns null when the security log does not exist", async () => {
      prismaMocks.findUnique.mockResolvedValue(null);

      await expect(
        securityLogRepository.findById("unknown"),
      ).resolves.toBeNull();
    });

    it("wraps unexpected persistence errors", async () => {
      prismaMocks.findUnique.mockRejectedValue(new Error("Database error"));

      await expect(
        securityLogRepository.findById(securityLog.id),
      ).rejects.toBeInstanceOf(SecurityLogRepositoryError);
    });
  });

  describe("findMany", () => {
    beforeEach(() => {
      prismaMocks.findMany.mockResolvedValue([securityLog]);
      prismaMocks.count.mockResolvedValue(1);
    });

    it("returns security logs with default pagination and deterministic ordering", async () => {
      const result = await securityLogRepository.findMany();

      expect(result).toEqual({
        items: [securityLog],
        total: 1,
        page: 1,
        pageSize: 20,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith({
        where: {},
        select: securityLogSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: 0,
        take: 20,
      });

      expect(prismaMocks.count).toHaveBeenCalledWith({
        where: {},
      });
    });

    it("applies custom pagination", async () => {
      prismaMocks.count.mockResolvedValue(125);

      const result = await securityLogRepository.findMany(
        {},
        {
          page: 3,
          pageSize: 10,
        },
      );

      expect(result).toEqual({
        items: [securityLog],
        total: 125,
        page: 3,
        pageSize: 10,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 10,
        }),
      );
    });

    it("filters security logs by user identifier", async () => {
      await securityLogRepository.findMany({
        userId: "user-123",
      });

      const where = {
        userId: "user-123",
      };

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );

      expect(prismaMocks.count).toHaveBeenCalledWith({
        where,
      });
    });

    it("filters security logs without an associated user", async () => {
      await securityLogRepository.findMany({
        userId: null,
      });

      const where = {
        userId: null,
      };

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );

      expect(prismaMocks.count).toHaveBeenCalledWith({
        where,
      });
    });

    it("filters security logs by event types", async () => {
      await securityLogRepository.findMany({
        eventType: ["LOGIN_SUCCESS", "LOGIN_FAILED"],
      });

      const where = {
        eventType: {
          in: ["LOGIN_SUCCESS", "LOGIN_FAILED"],
        },
      };

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );

      expect(prismaMocks.count).toHaveBeenCalledWith({
        where,
      });
    });

    it("filters security logs using an inclusive lower date bound", async () => {
      const createdFrom = new Date("2026-12-01T00:00:00.000Z");

      await securityLogRepository.findMany({
        createdFrom,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            createdAt: {
              gte: createdFrom,
            },
          },
        }),
      );
    });

    it("filters security logs using an inclusive upper date bound", async () => {
      const createdTo = new Date("2026-12-13T23:59:59.999Z");

      await securityLogRepository.findMany({
        createdTo,
      });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            createdAt: {
              lte: createdTo,
            },
          },
        }),
      );
    });

    it("combines user, event type and date filters", async () => {
      const createdFrom = new Date("2026-12-01T00:00:00.000Z");

      const createdTo = new Date("2026-12-13T23:59:59.999Z");

      await securityLogRepository.findMany({
        userId: "user-123",
        eventType: ["LOGIN_SUCCESS"],
        createdFrom,
        createdTo,
      });

      const where = {
        userId: "user-123",
        eventType: {
          in: ["LOGIN_SUCCESS"],
        },
        createdAt: {
          gte: createdFrom,
          lte: createdTo,
        },
      };

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );

      expect(prismaMocks.count).toHaveBeenCalledWith({
        where,
      });
    });

    it("returns an empty result when no security logs match", async () => {
      prismaMocks.findMany.mockResolvedValue([]);
      prismaMocks.count.mockResolvedValue(0);

      await expect(securityLogRepository.findMany()).resolves.toEqual({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      });
    });

    it.each([0, -1, 1.5, NaN, Infinity])(
      "rejects an invalid page number: %s",
      async (page) => {
        await expect(
          securityLogRepository.findMany({}, { page }),
        ).rejects.toBeInstanceOf(SecurityLogRepositoryError);

        expect(prismaMocks.findMany).not.toHaveBeenCalled();
        expect(prismaMocks.count).not.toHaveBeenCalled();
      },
    );

    it.each([0, -1, 1.5, 101, NaN, Infinity])(
      "rejects an invalid page size: %s",
      async (pageSize) => {
        await expect(
          securityLogRepository.findMany({}, { pageSize }),
        ).rejects.toBeInstanceOf(SecurityLogRepositoryError);

        expect(prismaMocks.findMany).not.toHaveBeenCalled();
        expect(prismaMocks.count).not.toHaveBeenCalled();
      },
    );

    it("accepts the maximum page size", async () => {
      await securityLogRepository.findMany({}, { pageSize: 100 });

      expect(prismaMocks.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 100,
        }),
      );
    });

    it("rejects an invalid createdFrom date", async () => {
      await expect(
        securityLogRepository.findMany({
          createdFrom: new Date(NaN),
        }),
      ).rejects.toBeInstanceOf(SecurityLogRepositoryError);

      expect(prismaMocks.findMany).not.toHaveBeenCalled();
      expect(prismaMocks.count).not.toHaveBeenCalled();
    });

    it("rejects an invalid createdTo date", async () => {
      await expect(
        securityLogRepository.findMany({
          createdTo: new Date(NaN),
        }),
      ).rejects.toBeInstanceOf(SecurityLogRepositoryError);

      expect(prismaMocks.findMany).not.toHaveBeenCalled();
      expect(prismaMocks.count).not.toHaveBeenCalled();
    });

    it("rejects an inverted date range", async () => {
      await expect(
        securityLogRepository.findMany({
          createdFrom: new Date("2026-12-13T00:00:00.000Z"),
          createdTo: new Date("2026-12-01T00:00:00.000Z"),
        }),
      ).rejects.toBeInstanceOf(SecurityLogRepositoryError);

      expect(prismaMocks.findMany).not.toHaveBeenCalled();
      expect(prismaMocks.count).not.toHaveBeenCalled();
    });

    it("wraps unexpected errors when retrieving security logs", async () => {
      prismaMocks.findMany.mockRejectedValue(new Error("Database error"));

      await expect(securityLogRepository.findMany()).rejects.toBeInstanceOf(
        SecurityLogRepositoryError,
      );
    });

    it("wraps unexpected errors when counting security logs", async () => {
      prismaMocks.count.mockRejectedValue(new Error("Database error"));

      await expect(securityLogRepository.findMany()).rejects.toBeInstanceOf(
        SecurityLogRepositoryError,
      );
    });
  });

  describe("createSecurityLogRepository", () => {
    it("uses the injected transaction client", async () => {
      const transactionMocks = {
        create: vi.fn().mockResolvedValue(securityLog),
        findUnique: vi.fn(),
        findMany: vi.fn(),
        count: vi.fn(),
      };

      const transactionClient = {
        securityLog: transactionMocks,
      } as unknown as PrismaClientOrTransaction;

      const repository = createSecurityLogRepository(transactionClient);

      const result = await repository.create(createData);

      expect(result).toEqual(securityLog);

      expect(transactionMocks.create).toHaveBeenCalledWith({
        data: createData,
        select: securityLogSelect,
      });

      expect(prismaMocks.create).not.toHaveBeenCalled();
    });
  });
});

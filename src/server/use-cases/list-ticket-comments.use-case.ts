import "server-only";

import type { UserRole } from "../../../generated/prisma/client";

import { createAttachmentRepository } from "@/server/repositories/attachment.repository";
import { createCommentRepository } from "@/server/repositories/comment.repository";
import { createTicketRepository } from "@/server/repositories/ticket.repository";
import type { PrismaClientOrTransaction } from "@/server/repositories/repository.types";

import {
  CommentListingForbiddenError,
  ListTicketCommentsTicketNotFoundError,
} from "./list-ticket-comments.errors";

export type ListTicketCommentsInput = {
  ticketId: string;
  actor: {
    id: string;
    role: UserRole;
  };
};

export type TicketCommentAttachment = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  uploadedById: string;
  createdAt: Date;
};

export type TicketCommentWithAttachments = {
  id: string;
  ticketId: string;
  authorId: string;
  content: string;
  author: {
    id: string;
    fullName: string;
  };
  createdAt: Date;
  updatedAt: Date;
  attachments: TicketCommentAttachment[];
};

export type ListTicketCommentsTransaction = <T>(
  callback: (tx: PrismaClientOrTransaction) => Promise<T>,
) => Promise<T>;

type ListTicketCommentsUseCaseOptions = {
  transaction: ListTicketCommentsTransaction;
};

export function createListTicketCommentsUseCase({
  transaction,
}: ListTicketCommentsUseCaseOptions) {
  return async function listTicketComments(
    input: ListTicketCommentsInput,
  ): Promise<TicketCommentWithAttachments[]> {
    return transaction(async (tx) => {
      const tickets = createTicketRepository(tx);
      const comments = createCommentRepository(tx);
      const attachments = createAttachmentRepository(tx);

      const ticket = await tickets.findById(input.ticketId);

      if (!ticket) {
        throw new ListTicketCommentsTicketNotFoundError(input.ticketId);
      }

      const isRequester =
        input.actor.role === "USER" && ticket.requesterId === input.actor.id;

      const canView =
        input.actor.role === "TECHNICIAN" ||
        input.actor.role === "ADMIN" ||
        isRequester;

      if (!canView) {
        throw new CommentListingForbiddenError();
      }

      const commentRecords = await comments.findManyByTicketId(ticket.id);

      if (commentRecords.length === 0) {
        return [];
      }

      const attachmentRecords = await attachments.findManyByTicketId(ticket.id);

      const attachmentsByCommentId = new Map<
        string,
        TicketCommentAttachment[]
      >();

      for (const attachment of attachmentRecords) {
        if (!attachment.commentId) {
          continue;
        }

        const commentAttachments =
          attachmentsByCommentId.get(attachment.commentId) ?? [];

        commentAttachments.push({
          id: attachment.id,
          originalName: attachment.originalName,
          mimeType: attachment.mimeType,
          size: attachment.size,
          uploadedById: attachment.uploadedById,
          createdAt: attachment.createdAt,
        });

        attachmentsByCommentId.set(attachment.commentId, commentAttachments);
      }

      return commentRecords.map((comment) => ({
        ...comment,
        attachments: attachmentsByCommentId.get(comment.id) ?? [],
      }));
    });
  };
}

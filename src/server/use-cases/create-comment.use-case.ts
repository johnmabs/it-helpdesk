import "server-only";

import { createAttachmentRepository } from "@/server/repositories/attachment.repository";
import { createCommentRepository } from "@/server/repositories/comment.repository";
import { createTicketRepository } from "@/server/repositories/ticket.repository";
import { ticketAuthorizationService } from "@/server/services/ticket-authorization.service";
import type { PrismaClientOrTransaction } from "@/server/repositories/repository.types";

import {
  CommentAttachmentsUnavailableError,
  CommentContentInvalidError,
  CommentCreationForbiddenError,
  CreateCommentTicketNotFoundError,
  TicketCommentsClosedError,
} from "./create-comment.errors";

import type { UserRole } from "../../../generated/prisma/client";

export type CreateCommentInput = {
  ticketId: string;
  actor: {
    id: string;
    role: UserRole;
  };
  content: string;
  attachmentIds?: string[];
};

export type CreateCommentTransaction = <T>(
  callback: (tx: PrismaClientOrTransaction) => Promise<T>,
) => Promise<T>;

type CreateCommentUseCaseOptions = {
  transaction: CreateCommentTransaction;
};

export function createCreateCommentUseCase({
  transaction,
}: CreateCommentUseCaseOptions) {
  return async function createComment(input: CreateCommentInput) {
    if (input.content.trim().length === 0) {
      throw new CommentContentInvalidError();
    }

    return transaction(async (tx) => {
      const tickets = createTicketRepository(tx);
      const comments = createCommentRepository(tx);
      const attachments = createAttachmentRepository(tx);

      const ticket = await tickets.findAccessContextById(input.ticketId);

      if (!ticket) {
        throw new CreateCommentTicketNotFoundError(input.ticketId);
      }

      if (!ticketAuthorizationService.canParticipate(input.actor, ticket)) {
        if (
          ticketAuthorizationService.canView(input.actor, ticket) &&
          (ticket.status === "CLOSED" || ticket.status === "CANCELLED")
        ) {
          throw new TicketCommentsClosedError();
        }

        throw new CommentCreationForbiddenError();
      }

      const comment = await comments.create({
        ticketId: ticket.id,
        authorId: input.actor.id,
        content: input.content,
      });

      const attachmentIds = [...new Set(input.attachmentIds ?? [])];

      if (attachmentIds.length > 0) {
        const attachedCount = await attachments.attachManyToComment({
          ids: attachmentIds,
          ticketId: ticket.id,
          commentId: comment.id,
          uploadedById: input.actor.id,
        });

        if (attachedCount !== attachmentIds.length) {
          throw new CommentAttachmentsUnavailableError(
            attachmentIds.length,
            attachedCount,
          );
        }
      }

      return comment;
    });
  };
}

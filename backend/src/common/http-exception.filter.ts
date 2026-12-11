import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

const DEFAULT_ERROR_NAMES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.UNAUTHORIZED]: 'Unauthorized',
  [HttpStatus.FORBIDDEN]: 'Forbidden',
  [HttpStatus.NOT_FOUND]: 'Not Found',
  [HttpStatus.CONFLICT]: 'Conflict',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'Unprocessable Entity',
  [HttpStatus.TOO_MANY_REQUESTS]: 'Too Many Requests',
  [HttpStatus.BAD_GATEWAY]: 'Bad Gateway',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'Internal Server Error',
};

const DEFAULT_ERROR_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_ERROR',
  [HttpStatus.UNAUTHORIZED]: 'SESSION_INVALID',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'RESOURCE_NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMIT_EXCEEDED',
  [HttpStatus.BAD_GATEWAY]: 'UPSTREAM_GATEWAY_ERROR',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
};

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();

      let message: string | string[] = exception.message;
      let error = DEFAULT_ERROR_NAMES[statusCode] ?? 'Error';
      let code = DEFAULT_ERROR_CODES[statusCode] ?? 'HTTP_ERROR';
      let details: unknown;

      if (typeof rawResponse === 'string') {
        message = rawResponse;
      } else if (rawResponse && typeof rawResponse === 'object') {
        const body = rawResponse as Record<string, unknown>;
        if (typeof body.error === 'string') {
          error = body.error;
        }
        if (typeof body.code === 'string') {
          code = body.code;
        }
        if (body.message !== undefined) {
          message = body.message as string | string[];
        }
        if (body.details !== undefined) {
          details = body.details;
        }
      }

      const payload: Record<string, unknown> = {
        statusCode,
        error,
        code,
        message,
      };
      if (details !== undefined) {
        payload.details = details;
      }

      response.status(statusCode).json(payload);
      return;
    }

    const errMessage =
      exception instanceof Error ? exception.message : String(exception);
    this.logger.error(
      `Unhandled exception on ${request.method} ${request.url}: ${errMessage}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred',
    });
  }
}

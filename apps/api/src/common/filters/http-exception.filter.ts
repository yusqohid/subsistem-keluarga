import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

export interface ErrorDetail {
  field: string;
  issue: string;
}

export interface StandardErrorResponse {
  status: 'error';
  statusCode: number;
  error: string;
  message: string;
  details: ErrorDetail[];
  timestamp: string;
}

const STATUS_ERROR_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'VALIDATION_ERROR',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

function formatWibTimestamp(date: Date = new Date()): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (value: number): string => String(value).padStart(2, '0');

  return (
    `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}` +
    `T${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}:${pad(wib.getUTCSeconds())}+07:00`
  );
}

function normalizeFieldPath(rawField: string): string {
  return rawField.replace(/\.(\d+)(?=\.|$)/g, '[$1]');
}

function parseValidationMessage(rawMessage: string): ErrorDetail {
  const trimmed = rawMessage.trim();
  const nonWhitelistedMatch = /^property\s+([^\s]+)\s+(.+)$/i.exec(trimmed);
  if (nonWhitelistedMatch) {
    return {
      field: normalizeFieldPath(nonWhitelistedMatch[1]),
      issue: trimmed,
    };
  }

  const firstSpace = trimmed.indexOf(' ');
  if (firstSpace > 0) {
    const candidateField = trimmed.slice(0, firstSpace);
    const issue = trimmed.slice(firstSpace + 1).trim();
    if (/^[a-zA-Z0-9_.\[\]-]+$/.test(candidateField) && issue.length > 0) {
      return {
        field: normalizeFieldPath(candidateField),
        issue,
      };
    }
  }

  return {
    field: 'payload',
    issue: trimmed,
  };
}

function isErrorDetail(value: unknown): value is ErrorDetail {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.field === 'string' && typeof record.issue === 'string';
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let error = STATUS_ERROR_CODES[statusCode] ?? 'INTERNAL_SERVER_ERROR';
    let message = 'Terjadi kesalahan internal pada server';
    let details: ErrorDetail[] = [];

    if (exception instanceof HttpException) {
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const body = exceptionResponse as Record<string, unknown>;

        if (Array.isArray(body.details)) {
          details = body.details.filter(isErrorDetail);
        }

        if (Array.isArray(body.message)) {
          const messages = body.message.filter((item): item is string => typeof item === 'string');
          if (details.length === 0) {
            details = messages.map(parseValidationMessage);
          }
          error = 'VALIDATION_ERROR';
          message = 'Data permintaan gagal divalidasi';
        } else if (typeof body.message === 'string') {
          message = body.message;
        } else {
          message = exception.message;
        }

        if (
          error !== 'VALIDATION_ERROR' &&
          typeof body.error === 'string' &&
          body.error.trim().length > 0 &&
          !STATUS_ERROR_CODES[statusCode]
        ) {
          error = body.error.trim().toUpperCase().replace(/\s+/g, '_');
        }
      } else {
        message = exception.message;
      }
    } else if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    } else {
      this.logger.error('Unhandled non-Error exception', String(exception));
    }

    const payload: StandardErrorResponse = {
      status: 'error',
      statusCode,
      error,
      message,
      details,
      timestamp: formatWibTimestamp(),
    };

    response.status(statusCode).json(payload);
  }
}

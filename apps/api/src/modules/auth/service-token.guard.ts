import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@pt-abc/shared';
import { timingSafeEqual } from 'crypto';
import { Request } from 'express';
import { JwtPayload } from './jwt.strategy';
import { ROLES_KEY } from './roles.decorator';

interface IntegrationRequest extends Request {
  user?: JwtPayload & { subsystemClient?: string };
}

const READ_ONLY_INTEGRATION_PATHS = ['/payroll-recap', '/family-master', '/health'];

function safeTokenEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

function normalizeIntegrationSubpath(rawUrl: string): string {
  const pathOnly = rawUrl.split('?')[0] ?? '/';
  const integrationIdx = pathOnly.indexOf('/integration');
  if (integrationIdx >= 0) {
    const sub = pathOnly.slice(integrationIdx + '/integration'.length);
    return sub.length > 0 ? sub : '/';
  }
  return pathOnly;
}

function getConfiguredServiceTokens(): Map<string, string> {
  const tokens = new Map<string, string>();
  const kepegawaian = process.env.SERVICE_TOKEN_KEPEGAWAIAN?.trim();
  if (kepegawaian) {
    tokens.set('kepegawaian', kepegawaian);
  }
  const penggajian = process.env.SERVICE_TOKEN_PENGGAJIAN?.trim();
  if (penggajian) {
    tokens.set('penggajian', penggajian);
  }

  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('SERVICE_TOKEN_') || !value?.trim()) {
      continue;
    }
    const clientName = key.slice('SERVICE_TOKEN_'.length).toLowerCase().replace(/_/g, '-');
    if (!tokens.has(clientName)) {
      tokens.set(clientName, value.trim());
    }
  }

  return tokens;
}

@Injectable()
export class ServiceTokenGuard implements CanActivate {
  private readonly fallbackJwtService: JwtService;

  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly jwtService?: JwtService,
  ) {
    this.fallbackJwtService = new JwtService({
      secret: process.env.JWT_SECRET || 'dev_secret_change_in_production',
    });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IntegrationRequest>();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token autentikasi tidak ditemukan atau format tidak valid.');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new UnauthorizedException('Token autentikasi kosong.');
    }

    const rawSubsystemHeader = request.headers['x-subsystem-client'];
    const subsystemClient = (
      Array.isArray(rawSubsystemHeader) ? rawSubsystemHeader[0] : rawSubsystemHeader
    )
      ?.trim()
      .toLowerCase();

    const configuredTokens = getConfiguredServiceTokens();
    let matchedClient: string | null = null;
    for (const [client, expectedToken] of configuredTokens.entries()) {
      if (safeTokenEquals(token, expectedToken)) {
        matchedClient = client;
        break;
      }
    }

    if (matchedClient !== null) {
      if (!subsystemClient) {
        throw new ForbiddenException(
          'Header X-Subsystem-Client wajib disertakan untuk autentikasi layanan.',
        );
      }

      if (subsystemClient !== matchedClient) {
        throw new ForbiddenException(
          `Subsistem '${subsystemClient}' tidak berwenang menggunakan token ini.`,
        );
      }

      const subpath = normalizeIntegrationSubpath(request.originalUrl || request.url);
      if (!this.isClientAuthorizedForPath(subsystemClient, subpath)) {
        throw new ForbiddenException(
          `Subsistem '${subsystemClient}' tidak memiliki izin mengakses endpoint '${subpath}'.`,
        );
      }

      request.user = {
        sub: 0,
        username: `service:${subsystemClient}`,
        role: UserRole.INTEGRATION,
        idPegawai: null,
        subsystemClient,
      };
      return true;
    }

    const jwtClient = this.jwtService ?? this.fallbackJwtService;
    let payload: JwtPayload;
    try {
      payload = await jwtClient.verifyAsync<JwtPayload>(token, {
        secret: process.env.JWT_SECRET || 'dev_secret_change_in_production',
      });
    } catch {
      throw new UnauthorizedException('Token tidak valid atau sudah kedaluwarsa.');
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const allowedRoles =
      requiredRoles && requiredRoles.length > 0
        ? requiredRoles
        : [UserRole.INTEGRATION, UserRole.ADMIN];

    if (!payload.role || !allowedRoles.includes(payload.role)) {
      throw new ForbiddenException('Akses ditolak: peran tidak memiliki izin.');
    }

    request.user = payload;
    return true;
  }

  private isClientAuthorizedForPath(client: string, subpath: string): boolean {
    if (client === 'kepegawaian') {
      return subpath === '/employees' || subpath.startsWith('/employees/');
    }

    return READ_ONLY_INTEGRATION_PATHS.some(
      (allowedPath) => subpath === allowedPath || subpath.startsWith(`${allowedPath}/`),
    );
  }
}

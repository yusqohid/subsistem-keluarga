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
import { getJwtSecret, getRequiredServiceTokens } from '../../config/security-env';
import { PrismaService } from '../../prisma/prisma.service';
import { extractSessionJwtFromRequest } from './cookie.util';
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

@Injectable()
export class ServiceTokenGuard implements CanActivate {
  private readonly fallbackJwtService: JwtService;

  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly jwtService?: JwtService,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    this.fallbackJwtService = new JwtService({
      secret: getJwtSecret(),
    });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IntegrationRequest>();
    const authHeader = request.headers.authorization;
    const cookieToken = extractSessionJwtFromRequest(request);

    let token: string | null = null;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (cookieToken) {
      token = cookieToken;
    }

    if (!token) {
      throw new UnauthorizedException('Token autentikasi tidak ditemukan atau format tidak valid.');
    }

    const rawSubsystemHeader = request.headers['x-subsystem-client'];
    const subsystemClient = (
      Array.isArray(rawSubsystemHeader) ? rawSubsystemHeader[0] : rawSubsystemHeader
    )
      ?.trim()
      .toLowerCase();

    const configuredTokens = getRequiredServiceTokens();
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
        secret: getJwtSecret(),
      });
    } catch {
      throw new UnauthorizedException('Token tidak valid atau sudah kedaluwarsa.');
    }

    const userRepo = (this.prisma as unknown as {
      userAuth?: {
        findUnique?: (args: unknown) => Promise<{
          idUser: number;
          isActive: boolean;
          tokenVersion?: number;
        } | null>;
      };
    } | undefined)?.userAuth;

    if (userRepo?.findUnique) {
      const dbUser = await userRepo.findUnique({
        where: { idUser: payload.sub },
        select: { idUser: true, isActive: true, tokenVersion: true },
      });
      if (
        !dbUser ||
        !dbUser.isActive ||
        (dbUser.tokenVersion ?? 0) !== (payload.tokenVersion ?? 0)
      ) {
        throw new UnauthorizedException('Sesi pengguna tidak aktif atau telah dicabut.');
      }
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

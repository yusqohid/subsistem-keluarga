import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserRole } from '@pt-abc/shared';
import { getJwtSecret } from '../../config/security-env';
import { PrismaService } from '../../prisma/prisma.service';
import { extractSessionJwtFromRequest } from './cookie.util';

export interface JwtPayload {
  sub: number;
  username: string;
  role: UserRole;
  idPegawai: number | null;
  tokenVersion?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        extractSessionJwtFromRequest,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    const userRepo = (this.prisma as unknown as {
      userAuth?: {
        findUnique?: (args: unknown) => Promise<{
          idUser: number;
          username: string;
          role: string;
          idPegawai: number | null;
          isActive: boolean;
          tokenVersion?: number;
        } | null>;
      };
    }).userAuth;

    if (userRepo?.findUnique) {
      const user = await userRepo.findUnique({
        where: { idUser: payload.sub },
        select: {
          idUser: true,
          username: true,
          role: true,
          idPegawai: true,
          isActive: true,
          tokenVersion: true,
        },
      });

      if (!user || !user.isActive) {
        throw new UnauthorizedException('Akun tidak aktif atau tidak ditemukan.');
      }

      const currentVersion = user.tokenVersion ?? 0;
      const tokenVersion = payload.tokenVersion ?? 0;
      if (currentVersion !== tokenVersion) {
        throw new UnauthorizedException('Sesi telah dicabut. Silakan login kembali.');
      }

      return {
        sub: user.idUser,
        username: user.username,
        role: user.role as UserRole,
        idPegawai: user.idPegawai,
        tokenVersion: currentVersion,
      };
    }

    return payload;
  }
}

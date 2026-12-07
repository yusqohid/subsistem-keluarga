import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { UserRole } from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from './jwt.strategy';

interface RateLimitBucket {
  timestamps: number[];
}

const LOGIN_WINDOW_MS = 60_000; // 1 menit
const MAX_REQUESTS_PER_IP_WINDOW = 20;
const MAX_FAILED_ATTEMPTS_PER_KEY = 5;

@Injectable()
export class AuthService {
  private readonly ipAttempts = new Map<string, RateLimitBucket>();
  private readonly failedAttempts = new Map<string, RateLimitBucket>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private pruneAndCount(
    store: Map<string, RateLimitBucket>,
    key: string,
    now: number,
  ): number {
    const existing = store.get(key);
    if (!existing) {
      return 0;
    }
    const fresh = existing.timestamps.filter((ts) => now - ts < LOGIN_WINDOW_MS);
    if (fresh.length === 0) {
      store.delete(key);
      return 0;
    }
    existing.timestamps = fresh;
    return fresh.length;
  }

  private recordAttempt(
    store: Map<string, RateLimitBucket>,
    key: string,
    now: number,
  ): void {
    const existing = store.get(key);
    if (existing) {
      existing.timestamps.push(now);
    } else {
      store.set(key, { timestamps: [now] });
    }
  }

  async login(username: string, password: string, clientIp = 'unknown') {
    const now = Date.now();
    const failKey = `${clientIp}:${username.toLowerCase()}`;

    const ipCount = this.pruneAndCount(this.ipAttempts, clientIp, now);
    const failedCount = this.pruneAndCount(this.failedAttempts, failKey, now);
    if (ipCount >= MAX_REQUESTS_PER_IP_WINDOW || failedCount >= MAX_FAILED_ATTEMPTS_PER_KEY) {
      throw new HttpException(
        'Terlalu banyak percobaan login. Silakan tunggu 1 menit sebelum mencoba kembali.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.recordAttempt(this.ipAttempts, clientIp, now);

    const user = await this.prisma.userAuth.findUnique({
      where: { username },
    });

    if (!user || !user.isActive) {
      this.recordAttempt(this.failedAttempts, failKey, now);
      throw new UnauthorizedException('Username atau kata sandi tidak valid.');
    }

    const isValid = await argon2.verify(user.passwordHash, password);
    if (!isValid) {
      this.recordAttempt(this.failedAttempts, failKey, now);
      throw new UnauthorizedException('Username atau kata sandi tidak valid.');
    }

    this.failedAttempts.delete(failKey);

    const payload: JwtPayload = {
      sub: user.idUser,
      username: user.username,
      role: user.role as UserRole,
      idPegawai: user.idPegawai,
      tokenVersion: user.tokenVersion ?? 0,
    };

    return {
      access_token: await this.jwtService.signAsync(payload),
      user: {
        id_user: user.idUser,
        username: user.username,
        role: user.role,
        id_pegawai: user.idPegawai,
      },
    };
  }
}

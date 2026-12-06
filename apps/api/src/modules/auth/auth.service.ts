import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { UserRole } from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from './jwt.strategy';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(username: string, password: string) {
    const user = await this.prisma.userAuth.findUnique({
      where: { username },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Username atau kata sandi tidak valid.');
    }

    const isValid = await argon2.verify(user.passwordHash, password);
    if (!isValid) {
      throw new UnauthorizedException('Username atau kata sandi tidak valid.');
    }

    const payload: JwtPayload = {
      sub: user.idUser,
      username: user.username,
      role: user.role as UserRole,
      idPegawai: user.idPegawai,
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

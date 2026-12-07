import {
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { UserRole } from '@pt-abc/shared';
import * as argon2 from 'argon2';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtPayload } from './jwt.strategy';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';

const USER_PUBLIC_SELECT = {
  idUser: true,
  idPegawai: true,
  username: true,
  role: true,
  isActive: true,
  createdAt: true,
  pegawai: {
    select: {
      nip: true,
      namaPegawai: true,
      divisi: true,
      jabatan: true,
    },
  },
} as const;

export class CreateAdminUserDto {
  @ApiProperty({ example: 'hrd.staff02', description: 'Username unik pengguna' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  username!: string;

  @ApiProperty({ example: 'Ptabc@2026!', minLength: 8 })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.HRD })
  @IsEnum(UserRole)
  role!: UserRole;

  @ApiPropertyOptional({ example: 12, description: 'ID pegawai opsional untuk akun PEGAWAI' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idPegawai?: number;
}

export class UpdateUserStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isActive!: boolean;
}

export class ResetUserPasswordDto {
  @ApiProperty({ example: 'NewPtabc@2026!', minLength: 8 })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

@ApiTags('Admin - Manajemen Pengguna')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminUsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('users')
  @ApiOperation({ summary: 'Daftar seluruh akun pengguna (tanpa passwordHash)' })
  @ApiResponse({ status: 200, description: 'Daftar akun pengguna berhasil diambil' })
  async listUsers() {
    return this.prisma.userAuth.findMany({
      select: USER_PUBLIC_SELECT,
      orderBy: { idUser: 'asc' },
    });
  }

  @Post('users')
  @ApiOperation({ summary: 'Buat akun pengguna baru dengan hash Argon2id' })
  @ApiResponse({ status: 201, description: 'Akun pengguna berhasil dibuat' })
  @ApiResponse({ status: 409, description: 'Username atau idPegawai sudah terdaftar' })
  async createUser(@Body() dto: CreateAdminUserDto, @Req() req: { user: JwtPayload }) {
    const existingUsername = await this.prisma.userAuth.findUnique({
      where: { username: dto.username },
      select: { idUser: true },
    });
    if (existingUsername) {
      throw new ConflictException('Username sudah digunakan.');
    }

    if (dto.idPegawai !== undefined) {
      const pegawai = await this.prisma.pegawaiRef.findUnique({
        where: { idPegawai: dto.idPegawai },
        select: { idPegawai: true },
      });
      if (!pegawai) {
        throw new NotFoundException('Data pegawai tidak ditemukan.');
      }

      const existingPegawaiUser = await this.prisma.userAuth.findUnique({
        where: { idPegawai: dto.idPegawai },
        select: { idUser: true },
      });
      if (existingPegawaiUser) {
        throw new ConflictException('Pegawai sudah memiliki akun pengguna.');
      }
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.userAuth.create({
        data: {
          username: dto.username,
          passwordHash,
          role: dto.role as unknown as Role,
          idPegawai: dto.idPegawai ?? null,
        },
        select: USER_PUBLIC_SELECT,
      });

      await tx.auditAktivitasAdmin.create({
        data: {
          actorUsername: req.user.username,
          aksi: 'CREATE_USER',
          targetUsername: created.username,
          detail: `Membuat akun peran ${created.role}${created.idPegawai ? ` (idPegawai=${created.idPegawai})` : ''}`,
        },
      });

      return created;
    });
  }

  @Patch('users/:id/status')
  @ApiOperation({ summary: 'Aktifkan atau nonaktifkan akun pengguna dan cabut sesi saat nonaktif' })
  @ApiResponse({ status: 200, description: 'Status aktif akun berhasil diperbarui' })
  @ApiResponse({ status: 404, description: 'Pengguna tidak ditemukan' })
  async updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: { user: JwtPayload },
  ) {
    const existing = await this.prisma.userAuth.findUnique({
      where: { idUser: id },
      select: { idUser: true, username: true },
    });
    if (!existing) {
      throw new NotFoundException('Pengguna tidak ditemukan.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.userAuth.update({
        where: { idUser: id },
        data: {
          isActive: dto.isActive,
          ...(!dto.isActive ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: USER_PUBLIC_SELECT,
      });

      await tx.auditAktivitasAdmin.create({
        data: {
          actorUsername: req.user.username,
          aksi: dto.isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
          targetUsername: existing.username,
          detail: `Mengubah status aktif akun menjadi ${dto.isActive}`,
        },
      });

      return updated;
    });
  }

  @Patch('users/:id/reset-password')
  @ApiOperation({ summary: 'Reset kata sandi akun pengguna dengan Argon2id dan cabut token lama' })
  @ApiResponse({ status: 200, description: 'Kata sandi akun berhasil direset' })
  @ApiResponse({ status: 404, description: 'Pengguna tidak ditemukan' })
  async resetPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResetUserPasswordDto,
    @Req() req: { user: JwtPayload },
  ) {
    const existing = await this.prisma.userAuth.findUnique({
      where: { idUser: id },
      select: { idUser: true, username: true },
    });
    if (!existing) {
      throw new NotFoundException('Pengguna tidak ditemukan.');
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.userAuth.update({
        where: { idUser: id },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
        select: {
          idUser: true,
          username: true,
        },
      });

      await tx.auditAktivitasAdmin.create({
        data: {
          actorUsername: req.user.username,
          aksi: 'RESET_PASSWORD',
          targetUsername: user.username,
          detail: 'Reset kata sandi pengguna dan pencabutan sesi aktif',
        },
      });

      return user;
    });

    return {
      idUser: updated.idUser,
      username: updated.username,
      message: 'Kata sandi berhasil direset.',
    };
  }

  @Get('audit')
  @ApiOperation({ summary: 'Daftar log aktivitas administratif (P2-15)' })
  @ApiResponse({ status: 200, description: 'Log aktivitas admin berhasil diambil' })
  async listAdminAudit(@Query('limit') limit?: string) {
    const take = Math.min(Math.max(1, Number(limit) || 50), 200);
    const data = await this.prisma.auditAktivitasAdmin.findMany({
      orderBy: { waktuCatat: 'desc' },
      take,
    });
    return { status: 'success', data };
  }
}

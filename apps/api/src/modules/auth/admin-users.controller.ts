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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiResponse, ApiTags } from '@nestjs/swagger';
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

  @ApiProperty({ enum: Role, example: Role.HRD })
  @IsEnum(Role)
  role!: Role;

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
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Daftar seluruh akun pengguna (tanpa passwordHash)' })
  @ApiResponse({ status: 200, description: 'Daftar akun pengguna berhasil diambil' })
  async listUsers() {
    return this.prisma.userAuth.findMany({
      select: USER_PUBLIC_SELECT,
      orderBy: { idUser: 'asc' },
    });
  }

  @Post()
  @ApiOperation({ summary: 'Buat akun pengguna baru dengan hash Argon2id' })
  @ApiResponse({ status: 201, description: 'Akun pengguna berhasil dibuat' })
  @ApiResponse({ status: 409, description: 'Username atau idPegawai sudah terdaftar' })
  async createUser(@Body() dto: CreateAdminUserDto) {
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

    return this.prisma.userAuth.create({
      data: {
        username: dto.username,
        passwordHash,
        role: dto.role,
        idPegawai: dto.idPegawai ?? null,
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Aktifkan atau nonaktifkan akun pengguna' })
  @ApiResponse({ status: 200, description: 'Status aktif akun berhasil diperbarui' })
  @ApiResponse({ status: 404, description: 'Pengguna tidak ditemukan' })
  async updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserStatusDto,
  ) {
    const existing = await this.prisma.userAuth.findUnique({
      where: { idUser: id },
      select: { idUser: true },
    });
    if (!existing) {
      throw new NotFoundException('Pengguna tidak ditemukan.');
    }

    return this.prisma.userAuth.update({
      where: { idUser: id },
      data: { isActive: dto.isActive },
      select: USER_PUBLIC_SELECT,
    });
  }

  @Patch(':id/reset-password')
  @ApiOperation({ summary: 'Reset kata sandi akun pengguna dengan hash Argon2id' })
  @ApiResponse({ status: 200, description: 'Kata sandi akun berhasil direset' })
  @ApiResponse({ status: 404, description: 'Pengguna tidak ditemukan' })
  async resetPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResetUserPasswordDto,
  ) {
    const existing = await this.prisma.userAuth.findUnique({
      where: { idUser: id },
      select: { idUser: true },
    });
    if (!existing) {
      throw new NotFoundException('Pengguna tidak ditemukan.');
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    const updated = await this.prisma.userAuth.update({
      where: { idUser: id },
      data: { passwordHash },
      select: {
        idUser: true,
        username: true,
      },
    });

    return {
      idUser: updated.idUser,
      username: updated.username,
      message: 'Kata sandi berhasil direset.',
    };
  }
}

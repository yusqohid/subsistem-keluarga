import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt.strategy';

@ApiTags('Notifikasi')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Daftar notifikasi pengguna yang sedang login' })
  @ApiResponse({ status: 200, description: 'Daftar notifikasi berhasil diambil' })
  async listMyNotifications(@Req() req: { user: JwtPayload }) {
    const data = await this.prisma.notifikasi.findMany({
      where: { idUser: req.user.sub },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const unreadCount = data.filter((item) => !item.isRead).length;
    return {
      status: 'success',
      unread_count: unreadCount,
      data,
    };
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Tandai seluruh notifikasi pengguna sebagai sudah dibaca' })
  @ApiResponse({ status: 200, description: 'Seluruh notifikasi ditandai terbaca' })
  async markAllRead(@Req() req: { user: JwtPayload }) {
    const res = await this.prisma.notifikasi.updateMany({
      where: { idUser: req.user.sub, isRead: false },
      data: { isRead: true },
    });
    return { status: 'ok', updated: res.count };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Tandai satu notifikasi sebagai sudah dibaca' })
  @ApiResponse({ status: 200, description: 'Notifikasi ditandai terbaca' })
  async markRead(@Param('id', ParseIntPipe) id: number, @Req() req: { user: JwtPayload }) {
    const notif = await this.prisma.notifikasi.findFirst({
      where: { idNotifikasi: id, idUser: req.user.sub },
    });
    if (!notif) {
      throw new NotFoundException('Notifikasi tidak ditemukan.');
    }
    return this.prisma.notifikasi.update({
      where: { idNotifikasi: id },
      data: { isRead: true },
    });
  }
}

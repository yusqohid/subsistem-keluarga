import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CorrectEmployeeInitialDataDto, RejectVerificationDto } from './family.dto';
import { FamilyService } from './family.service';

@ApiTags('HRD & Verifikasi')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('hrd')
export class HrdController {
  constructor(private readonly familyService: FamilyService) {}

  @Get('dashboard')
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiOperation({ summary: 'Ringkasan KPI Dashboard HRD & Pegawai Baru Pending' })
  @ApiResponse({ status: 200, description: 'Data dashboard operasional HRD' })
  getDashboard() {
    return this.familyService.getHrdDashboard();
  }

  @Get('verifications')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Antrean verifikasi pengajuan data & peristiwa keluarga pegawai' })
  @ApiResponse({ status: 200, description: 'Daftar antrean verifikasi' })
  getVerifications() {
    return this.familyService.getVerificationQueue();
  }

  @Post('verifications/:id/approve')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Setujui & Verifikasi pengajuan data keluarga secara atomik' })
  @ApiResponse({ status: 200, description: 'Pengajuan disetujui dan data keluarga diperbarui' })
  approve(@Param('id', ParseIntPipe) id: number, @Req() req: { user: JwtPayload }) {
    return this.familyService.approveVerification(id, req.user.username);
  }

  @Post('verifications/:id/reject')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Kembalikan pengajuan untuk revisi dengan catatan wajib' })
  @ApiResponse({ status: 200, description: 'Pengajuan dikembalikan ke pegawai untuk revisi' })
  reject(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: JwtPayload },
    @Body() dto: RejectVerificationDto,
  ) {
    return this.familyService.rejectVerification(id, req.user.username, dto.catatan_revisi);
  }

  @Patch('employees/:id/initial-data')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Koreksi atau lengkapi data awal pegawai baru oleh HRD dengan audit trail' })
  @ApiResponse({ status: 200, description: 'Data awal pegawai berhasil diperbarui' })
  correctInitialData(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: JwtPayload },
    @Body() dto: CorrectEmployeeInitialDataDto,
  ) {
    return this.familyService.correctEmployeeInitialData(id, dto, req.user.username);
  }

}

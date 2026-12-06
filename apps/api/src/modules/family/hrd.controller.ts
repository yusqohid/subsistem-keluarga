import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EligibilityService } from '../eligibility/eligibility.service';
import { RejectVerificationDto } from './family.dto';
import { FamilyService } from './family.service';

@ApiTags('HRD & Verifikasi')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('hrd')
export class HrdController {
  constructor(
    private readonly familyService: FamilyService,
    private readonly eligibilityService: EligibilityService,
  ) {}

  @Get('dashboard')
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiOperation({ summary: 'Ringkasan KPI Dashboard HRD, Early Warning H-90 & Pegawai Baru Pending' })
  @ApiResponse({ status: 200, description: 'Data dashboard operasional HRD' })
  getDashboard() {
    return this.familyService.getHrdDashboard();
  }

  @Get('verifications')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Antrean verifikasi dokumen & data keluarga pegawai' })
  @ApiResponse({ status: 200, description: 'Daftar antrean verifikasi' })
  getVerifications() {
    return this.familyService.getVerificationQueue();
  }

  @Post('verifications/:id/approve')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Setujui & Verifikasi dokumen lalu picu Eligibility Engine' })
  @ApiResponse({ status: 200, description: 'Dokumen disetujui dan kelayakan dievaluasi' })
  approve(@Param('id', ParseIntPipe) id: number, @Req() req: { user: JwtPayload }) {
    return this.familyService.approveVerification(id, req.user.username);
  }

  @Post('verifications/:id/reject')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Kembalikan dokumen untuk revisi dengan catatan wajib' })
  @ApiResponse({ status: 200, description: 'Dokumen dikembalikan ke pegawai untuk revisi' })
  reject(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: JwtPayload },
    @Body() dto: RejectVerificationDto,
  ) {
    return this.familyService.rejectVerification(id, req.user.username, dto.catatan_revisi);
  }

  @Post('evaluate-all')
  @Roles(UserRole.HRD, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Jalankan evaluasi kelayakan tunjangan seluruh pegawai secara manual (pre-payroll cut-off)',
  })
  @ApiResponse({ status: 200, description: 'Evaluasi kelayakan massal berhasil dijalankan' })
  async evaluateAll() {
    await this.eligibilityService.runMonthlyEvaluation();
    return {
      status: 'ok',
      message: 'Evaluasi kelayakan tunjangan seluruh pegawai berhasil dijalankan.',
      evaluatedAt: new Date().toISOString(),
    };
  }
}

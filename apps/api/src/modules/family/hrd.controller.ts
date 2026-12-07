import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EligibilityService } from '../eligibility/eligibility.service';
import { CorrectEmployeeInitialDataDto, RejectVerificationDto } from './family.dto';
import { FamilyService } from './family.service';

@ApiTags('HRD & Verifikasi')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('hrd')
export class HrdController {
  constructor(
    private readonly familyService: FamilyService,
    private readonly eligibilityService: EligibilityService,
    private readonly prisma: PrismaService,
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
  @ApiOperation({ summary: 'Antrean verifikasi pengajuan data & peristiwa keluarga pegawai' })
  @ApiResponse({ status: 200, description: 'Daftar antrean verifikasi' })
  getVerifications() {
    return this.familyService.getVerificationQueue();
  }

  @Post('verifications/:id/approve')
  @Roles(UserRole.HRD)
  @ApiOperation({ summary: 'Setujui & Verifikasi pengajuan lalu picu Eligibility Engine secara atomik' })
  @ApiResponse({ status: 200, description: 'Pengajuan disetujui dan kelayakan dievaluasi' })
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

  @Post('evaluate-all')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles(UserRole.HRD, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Mulai job asinkron evaluasi kelayakan tunjangan seluruh pegawai (pre-payroll cut-off)',
  })
  @ApiResponse({ status: 202, description: 'Job evaluasi massal dimulai di latar belakang' })
  async evaluateAll(@Req() req: { user: JwtPayload }) {
    const job = this.eligibilityService.startAsyncEvaluationJob(req.user.username);
    if (req.user.role === UserRole.ADMIN) {
      await this.prisma.auditAktivitasAdmin.create({
        data: {
          actorUsername: req.user.username,
          aksi: 'TRIGGER_EVALUATE_ALL',
          detail: `Memulai job evaluasi massal ${job.jobId}`,
        },
      });
    }
    return {
      status: 'accepted',
      job_id: job.jobId,
      message: 'Job evaluasi kelayakan tunjangan seluruh pegawai telah dimulai.',
      job,
    };
  }

  @Get('evaluate-all/:jobId')
  @Roles(UserRole.HRD, UserRole.ADMIN)
  @ApiOperation({ summary: 'Cek status progres job evaluasi kelayakan massal' })
  @ApiResponse({ status: 200, description: 'Status job evaluasi massal' })
  getEvaluateJobStatus(@Param('jobId') jobId: string) {
    return this.eligibilityService.getEvaluationJobStatus(jobId);
  }
}

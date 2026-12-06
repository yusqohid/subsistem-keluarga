import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReportingService } from './reporting.service';

@ApiTags('Reporting & Integration')
@Controller()
export class ReportingController {
  constructor(
    private readonly reportingService: ReportingService,
    private readonly auditService: AuditService,
  ) {}

  @Get('reports/recap')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Rekap kelayakan tunjangan keluarga untuk HRD & Pimpinan' })
  @ApiResponse({ status: 200, description: 'Rekap kelayakan tunjangan' })
  getReportRecap(
    @Query('periode') periode?: string,
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportingService.getPayrollRecap({
      periode,
      divisi,
      nip,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('reports/audit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Riwayat perubahan keluarga (append-only audit trail)' })
  @ApiResponse({ status: 200, description: 'Log audit perubahan keluarga' })
  getAuditLogs(
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
    @Query('jenis_peristiwa') jenisPeristiwa?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.auditService.findAuditLogs({
      divisi,
      nip,
      jenisPeristiwa,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('integration/payroll-recap')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Endpoint read-only rekap kelayakan untuk Sub-Sistem Penggajian' })
  @ApiResponse({ status: 200, description: 'Rekap kelayakan tunjangan per pegawai' })
  getIntegrationPayrollRecap(
    @Query('periode') periode?: string,
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportingService.getPayrollRecap({
      periode,
      divisi,
      nip,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('integration/family-master')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Endpoint read-only master detail keluarga terverifikasi' })
  @ApiResponse({ status: 200, description: 'Master detail anggota keluarga' })
  getIntegrationFamilyMaster(
    @Query('nip') nip?: string,
    @Query('divisi') divisi?: string,
    @Query('include_inactive') includeInactive?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportingService.getFamilyMaster({
      nip,
      divisi,
      include_inactive: includeInactive === 'true',
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('health')
  @ApiOperation({ summary: 'Health check aplikasi API' })
  @ApiResponse({ status: 200, description: 'Status kesehatan API' })
  health() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('integration/health')
  @ApiOperation({ summary: 'Health check integrasi lintas subsistem' })
  @ApiResponse({ status: 200, description: 'Status kesehatan integrasi' })
  integrationHealth() {
    return {
      status: 'ok',
      db: 'configured',
      storage: 'configured',
      timestamp: new Date().toISOString(),
    };
  }
}

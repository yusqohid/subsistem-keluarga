import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ServiceTokenGuard } from '../auth/service-token.guard';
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

  @Get('reports/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ekspor rekap kelayakan tunjangan keluarga (xlsx, pdf, csv, json)' })
  @ApiQuery({ name: 'format', enum: ['xlsx', 'pdf', 'csv', 'json'], required: false })
  @ApiResponse({ status: 200, description: 'File ekspor rekap kelayakan tunjangan' })
  async exportReports(
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('periode') periode?: string,
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
  ) {
    const exported = await this.reportingService.exportReport({
      format,
      periode,
      divisi,
      nip,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  }

  @Get('reports/h90')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Daftar peringatan dini H-90 anak yang akan mencapai usia 20 tahun dalam 1-90 hari',
  })
  @ApiResponse({ status: 200, description: 'Daftar anak dalam jendela peringatan H-90' })
  getH90Warnings(@Query('divisi') divisi?: string, @Query('nip') nip?: string) {
    return this.reportingService.getH90Warnings({ divisi, nip });
  }

  @Get('reports/h90/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ekspor daftar peringatan dini H-90 (xlsx, pdf, csv, json)' })
  @ApiQuery({ name: 'format', enum: ['xlsx', 'pdf', 'csv', 'json'], required: false })
  @ApiResponse({ status: 200, description: 'File ekspor peringatan dini H-90' })
  async exportH90Warnings(
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
  ) {
    const exported = await this.reportingService.exportH90Warnings({
      format,
      divisi,
      nip,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  }

  @Get('reports/audit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Riwayat perubahan keluarga (append-only audit trail)' })
  @ApiResponse({ status: 200, description: 'Log audit perubahan keluarga' })
  getAuditLogs(
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
    @Query('jenis_peristiwa') jenisPeristiwa?: string,
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.auditService.findAuditLogs({
      divisi,
      nip,
      jenisPeristiwa,
      startDate,
      endDate,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('reports/audit/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ekspor riwayat perubahan keluarga (xlsx, pdf, csv, json)' })
  @ApiQuery({ name: 'format', enum: ['xlsx', 'pdf', 'csv', 'json'], required: false })
  @ApiResponse({ status: 200, description: 'File ekspor audit trail perubahan keluarga' })
  async exportAuditLogs(
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
    @Query('jenis_peristiwa') jenisPeristiwa?: string,
    @Query('start_date') startDate?: string,
    @Query('end_date') endDate?: string,
  ) {
    const exported = await this.auditService.exportAuditLogs({
      format,
      divisi,
      nip,
      jenisPeristiwa,
      startDate,
      endDate,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  }

  @Get('integration/payroll-recap')
  @UseGuards(ServiceTokenGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Subsystem-Client',
    required: false,
    description: 'Identitas subsistem pemanggil (misal: penggajian) untuk autentikasi service-to-service',
  })
  @ApiOperation({ summary: 'Endpoint read-only rekap kelayakan untuk Sub-Sistem Penggajian' })
  @ApiQuery({ name: 'periode', required: true, example: '2026-11' })
  @ApiResponse({ status: 200, description: 'Rekap kelayakan tunjangan per pegawai' })
  @ApiResponse({ status: 400, description: 'Parameter periode wajib diisi (YYYY-MM)' })
  getIntegrationPayrollRecap(
    @Query('periode') periode?: string,
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportingService.getPayrollRecap({
      periode,
      requirePeriode: true,
      divisi,
      nip,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('integration/family-master')
  @UseGuards(ServiceTokenGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Subsystem-Client',
    required: false,
    description: 'Identitas subsistem pemanggil untuk autentikasi service-to-service',
  })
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
  @UseGuards(ServiceTokenGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Subsystem-Client',
    required: false,
    description: 'Identitas subsistem pemanggil untuk autentikasi service-to-service',
  })
  @ApiOperation({ summary: 'Health check integrasi lintas subsistem' })
  @ApiResponse({ status: 200, description: 'Status kesehatan integrasi' })
  integrationHealth() {
    return this.reportingService.getIntegrationHealth();
  }
}

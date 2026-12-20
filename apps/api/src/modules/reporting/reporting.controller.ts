import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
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

  @Get('reports/family')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Daftar pegawai beserta ringkasan data keluarga (satu baris per pegawai)' })
  @ApiResponse({ status: 200, description: 'Daftar data keluarga pegawai' })
  getFamilyList(
    @Query('nip') nip?: string,
    @Query('divisi') divisi?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportingService.getFamilyList({
      nip,
      divisi,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('reports/family/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Ekspor dokumen data lengkap seluruh pegawai (1 baris per pegawai; pdf utama)',
  })
  @ApiQuery({ name: 'format', enum: ['pdf', 'xlsx', 'csv', 'json'], required: false })
  @ApiQuery({ name: 'divisi', required: false })
  @ApiQuery({ name: 'nip', required: false })
  @ApiResponse({ status: 200, description: 'File data lengkap keluarga seluruh pegawai' })
  async exportFamilyMaster(
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('divisi') divisi?: string,
    @Query('nip') nip?: string,
  ) {
    const exported = await this.reportingService.exportFamilyMaster({
      format,
      divisi,
      nip,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  }

  @Get('reports/family/:nip/export')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ekspor dokumen detail keluarga per pegawai (pdf utama)' })
  @ApiQuery({ name: 'format', enum: ['pdf', 'xlsx', 'csv', 'json'], required: false })
  @ApiResponse({ status: 200, description: 'File detail keluarga pegawai' })
  async exportFamilyDetail(
    @Res() res: Response,
    @Param('nip') nip: string,
    @Query('format') format?: string,
  ) {
    const exported = await this.reportingService.exportFamilyDetail({ nip, format });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
  }

  @Get('reports/audit')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HRD, UserRole.PIMPINAN, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Riwayat perubahan data keluarga (append-only audit trail)' })
  @ApiResponse({ status: 200, description: 'Log audit perubahan data keluarga' })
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
  @ApiOperation({ summary: 'Ekspor riwayat perubahan data keluarga (xlsx, pdf, csv, json)' })
  @ApiQuery({ name: 'format', enum: ['xlsx', 'pdf', 'csv', 'json'], required: false })
  @ApiResponse({ status: 200, description: 'File ekspor audit trail perubahan data keluarga' })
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

  @Get('integration/family-detail')
  @UseGuards(ServiceTokenGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Subsystem-Client',
    required: false,
    description: 'Identitas subsistem pemanggil untuk autentikasi service-to-service',
  })
  @ApiOperation({ summary: 'Endpoint read-only detail keluarga per pegawai (output 1)' })
  @ApiQuery({ name: 'nip', required: true })
  @ApiResponse({ status: 200, description: 'Detail keluarga pegawai' })
  getIntegrationFamilyDetail(@Query('nip') nip?: string) {
    if (!nip || nip.trim().length === 0) {
      throw new BadRequestException({
        message: "Parameter query 'nip' wajib diisi.",
        details: [{ field: 'nip', issue: 'Wajib diisi untuk mengambil detail keluarga per pegawai' }],
      });
    }
    return this.reportingService.getFamilyDetail(nip.trim());
  }

  @Get('integration/family-detail/export')
  @UseGuards(ServiceTokenGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Subsystem-Client',
    required: false,
    description: 'Identitas subsistem pemanggil untuk autentikasi service-to-service',
  })
  @ApiOperation({ summary: 'Ekspor dokumen detail keluarga per pegawai (output 1)' })
  @ApiQuery({ name: 'nip', required: true })
  @ApiQuery({ name: 'format', enum: ['pdf', 'xlsx', 'csv', 'json'], required: false })
  async exportIntegrationFamilyDetail(
    @Res() res: Response,
    @Query('nip') nip?: string,
    @Query('format') format?: string,
  ) {
    if (!nip || nip.trim().length === 0) {
      throw new BadRequestException({
        message: "Parameter query 'nip' wajib diisi.",
        details: [{ field: 'nip', issue: 'Wajib diisi untuk mengambil detail keluarga per pegawai' }],
      });
    }
    const exported = await this.reportingService.exportFamilyDetail({
      nip: nip.trim(),
      format,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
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
  @ApiOperation({ summary: 'Endpoint read-only data lengkap keluarga seluruh pegawai (output 2)' })
  @ApiQuery({ name: 'nip', required: false })
  @ApiQuery({ name: 'divisi', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Data keluarga seluruh pegawai (1 baris per pegawai)' })
  getIntegrationFamilyMaster(
    @Query('nip') nip?: string,
    @Query('divisi') divisi?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportingService.getFamilyList({
      nip,
      divisi,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('integration/family-master/export')
  @UseGuards(ServiceTokenGuard)
  @Roles(UserRole.INTEGRATION, UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiHeader({
    name: 'X-Subsystem-Client',
    required: false,
    description: 'Identitas subsistem pemanggil untuk autentikasi service-to-service',
  })
  @ApiOperation({ summary: 'Ekspor dokumen data lengkap keluarga seluruh pegawai (output 2)' })
  @ApiQuery({ name: 'format', enum: ['pdf', 'xlsx', 'csv', 'json'], required: false })
  @ApiQuery({ name: 'nip', required: false })
  @ApiQuery({ name: 'divisi', required: false })
  async exportIntegrationFamilyMaster(
    @Res() res: Response,
    @Query('format') format?: string,
    @Query('nip') nip?: string,
    @Query('divisi') divisi?: string,
  ) {
    const exported = await this.reportingService.exportFamilyMaster({
      format,
      nip,
      divisi,
    });
    res.setHeader('Content-Type', exported.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send(exported.buffer);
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

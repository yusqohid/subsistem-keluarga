import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import {
  CreateChildDto,
  CreateSpouseDto,
  ReportEventDto,
  UpdateChildDto,
  UpdateSpouseDto,
  UpsertKkDto,
} from './family.dto';
import { FamilyService } from './family.service';

@ApiTags('ESS Pegawai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.PEGAWAI)
@Controller('ess')
export class EssController {
  constructor(private readonly familyService: FamilyService) {}

  private requirePegawaiId(user: JwtPayload): number {
    if (!user.idPegawai) {
      throw new ForbiddenException('Akun tidak terhubung dengan data pegawai.');
    }
    return user.idPegawai;
  }

  @Get('profile')
  @ApiOperation({ summary: 'Profil induk read-only beserta KK, Pasangan, Anak & dokumen' })
  @ApiResponse({ status: 200, description: 'Profil keluarga pegawai' })
  getProfile(@Req() req: { user: JwtPayload }) {
    return this.familyService.getEssProfile(this.requirePegawaiId(req.user));
  }

  @Put('kk')
  @ApiOperation({ summary: 'Simpan/perbarui Kartu Keluarga aktif pegawai' })
  @ApiResponse({ status: 200, description: 'KK berhasil disimpan' })
  upsertKk(@Req() req: { user: JwtPayload }, @Body() dto: UpsertKkDto) {
    return this.familyService.upsertKk(this.requirePegawaiId(req.user), dto);
  }

  @Post('spouse')
  @ApiOperation({ summary: 'Tambah pengajuan data pasangan (Draft)' })
  @ApiResponse({ status: 201, description: 'Data pasangan tersimpan sebagai Draft' })
  addSpouse(@Req() req: { user: JwtPayload }, @Body() dto: CreateSpouseDto) {
    return this.familyService.addSpouse(this.requirePegawaiId(req.user), dto);
  }

  @Put('spouse/:id')
  @ApiOperation({ summary: 'Perbarui data pasangan berstatus Draft atau Perlu Revisi' })
  @ApiResponse({ status: 200, description: 'Data pasangan berhasil diperbarui' })
  updateSpouse(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: JwtPayload },
    @Body() dto: UpdateSpouseDto,
  ) {
    return this.familyService.updateSpouse(this.requirePegawaiId(req.user), id, dto);
  }

  @Post('children')
  @ApiOperation({ summary: 'Tambah pengajuan data anak (Draft)' })
  @ApiResponse({ status: 201, description: 'Data anak tersimpan sebagai Draft' })
  addChild(@Req() req: { user: JwtPayload }, @Body() dto: CreateChildDto) {
    return this.familyService.addChild(this.requirePegawaiId(req.user), dto);
  }

  @Put('children/:id')
  @ApiOperation({ summary: 'Perbarui data anak berstatus Draft atau Perlu Revisi' })
  @ApiResponse({ status: 200, description: 'Data anak berhasil diperbarui' })
  updateChild(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: JwtPayload },
    @Body() dto: UpdateChildDto,
  ) {
    return this.familyService.updateChild(this.requirePegawaiId(req.user), id, dto);
  }

  @Post('submit')
  @ApiOperation({ summary: 'Kirim pengajuan data keluarga (Draft/Perlu Revisi) ke antrean HRD' })
  @ApiResponse({ status: 200, description: 'Pengajuan berhasil dikirim ke antrean verifikasi HRD' })
  submit(@Req() req: { user: JwtPayload }) {
    return this.familyService.submitEss(this.requirePegawaiId(req.user));
  }

  @Post('events')
  @ApiOperation({ summary: 'Laporkan peristiwa perubahan status keluarga (Menikah/Lahir/Cerai/Wafat)' })
  @ApiResponse({ status: 201, description: 'Pelaporan peristiwa tercatat ke antrean HRD' })
  reportEvent(@Req() req: { user: JwtPayload }, @Body() dto: ReportEventDto) {
    return this.familyService.reportEvent(this.requirePegawaiId(req.user), dto);
  }
}

import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@pt-abc/shared';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { DocumentsService } from './documents.service';

@ApiTags('Documents Vault')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('upload')
  @Roles(UserRole.PEGAWAI, UserRole.HRD)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Unggah scan dokumen legal terenkripsi ke MinIO (PDF/JPG/PNG maks 5MB)' })
  @ApiResponse({ status: 201, description: 'Dokumen berhasil diunggah' })
  async upload(
    @Req() req: { user: JwtPayload },
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @Body('jenis_dokumen') jenisDokumen: string,
    @Body('nomor_dokumen') nomorDokumen: string,
    @Body('id_pegawai') targetPegawaiId?: string,
  ) {
    if (!file) {
      throw new BadRequestException('File dokumen wajib dilampirkan.');
    }
    const idPegawai =
      req.user.role === UserRole.HRD && targetPegawaiId
        ? Number(targetPegawaiId)
        : req.user.idPegawai;

    if (!idPegawai) {
      throw new BadRequestException('id_pegawai wajib diisi.');
    }

    return this.documentsService.uploadDocument(
      idPegawai,
      jenisDokumen,
      nomorDokumen,
      file.buffer,
      file.size,
    );
  }

  @Get('my')
  @Roles(UserRole.PEGAWAI)
  @ApiOperation({ summary: 'Daftar dokumen yang diunggah oleh pegawai yang sedang login' })
  @ApiResponse({ status: 200, description: 'Daftar dokumen pendukung milik pegawai' })
  async listMy(@Req() req: { user: JwtPayload }) {
    if (!req.user.idPegawai) {
      throw new ForbiddenException('Akun tidak terhubung dengan data pegawai.');
    }
    return this.documentsService.listMyDocuments(req.user.idPegawai);
  }

  @Get(':id/preview')
  @Roles(UserRole.PEGAWAI, UserRole.HRD)
  @ApiOperation({ summary: 'Stream pratinjau dokumen terautentikasi untuk tampilan side-by-side' })
  @ApiResponse({ status: 200, description: 'Stream biner dokumen' })
  async preview(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: JwtPayload },
    @Res() res: Response,
  ) {
    const { doc, stream } = await this.documentsService.getDocumentStream(id, req.user);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', 'inline');
    stream.pipe(res);
  }
}

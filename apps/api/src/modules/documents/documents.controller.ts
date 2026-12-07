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
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  JenisDokumen,
  MAX_DOCUMENT_SIZE_BYTES,
  TipeEntitasVerifikasi,
  UserRole,
} from '@pt-abc/shared';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtPayload } from '../auth/jwt.strategy';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { DocumentsService } from './documents.service';

export class UploadDocumentDto {
  @ApiProperty({ enum: JenisDokumen })
  @IsEnum(JenisDokumen)
  jenis_dokumen!: JenisDokumen;

  @ApiProperty({ example: '1371051203190004' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  nomor_dokumen!: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id_pegawai?: number;

  @ApiPropertyOptional({ enum: TipeEntitasVerifikasi })
  @IsOptional()
  @IsEnum(TipeEntitasVerifikasi)
  tipe_entitas?: TipeEntitasVerifikasi;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id_entitas_terkait?: number;

  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @IsDateString()
  tanggal_dokumen?: string;
}

@ApiTags('Documents Vault')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('upload')
  @Roles(UserRole.PEGAWAI, UserRole.HRD)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Unggah scan dokumen legal terenkripsi ke MinIO (PDF/JPG/PNG maks 5MB)' })
  @ApiResponse({ status: 201, description: 'Dokumen berhasil diunggah' })
  @ApiResponse({ status: 413, description: 'Ukuran file melebihi batas maksimal 5 MB' })
  async upload(
    @Req() req: { user: JwtPayload },
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
    @Body() dto: UploadDocumentDto,
  ) {
    if (!file) {
      throw new BadRequestException('File dokumen wajib dilampirkan.');
    }

    let idPegawai: number | null = req.user.idPegawai;
    if (req.user.role === UserRole.HRD) {
      if (!dto.id_pegawai) {
        throw new BadRequestException('id_pegawai wajib diisi oleh HRD saat mengunggah dokumen.');
      }
      idPegawai = dto.id_pegawai;
    } else if (dto.id_pegawai !== undefined && dto.id_pegawai !== req.user.idPegawai) {
      throw new ForbiddenException('Anda tidak berhak mengunggah dokumen untuk pegawai lain.');
    }

    if (!idPegawai) {
      throw new BadRequestException('id_pegawai wajib diisi.');
    }

    return this.documentsService.uploadDocument({
      idPegawai,
      jenisDokumen: dto.jenis_dokumen,
      nomorDokumen: dto.nomor_dokumen.trim(),
      tanggalDokumen: dto.tanggal_dokumen,
      tipeEntitas: dto.tipe_entitas,
      idEntitasTerkait: dto.id_entitas_terkait,
      fileBuffer: file.buffer,
      size: file.size,
    });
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

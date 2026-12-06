import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { DIVISI_LIST, Gender, StatusNikahAwal } from '@pt-abc/shared';

export class SyncEmployeeItemDto {
  @ApiProperty({ example: '202104015' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  nip!: string;

  @ApiProperty({ example: 'Budi Santoso' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nama_pegawai!: string;

  @ApiProperty({ enum: Gender, example: 'L' })
  @IsEnum(Gender)
  jenis_kelamin!: Gender;

  @ApiProperty({ enum: DIVISI_LIST, example: 'Produksi' })
  @IsIn([...DIVISI_LIST])
  divisi!: string;

  @ApiProperty({ example: 'Operator Senior' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  jabatan!: string;

  @ApiProperty({ enum: ['Tetap', 'Kontrak', 'Nonaktif'], example: 'Tetap' })
  @IsIn(['Tetap', 'Kontrak', 'Nonaktif'])
  status_kepegawaian!: string;

  @ApiProperty({ example: '2021-04-01' })
  @IsDateString()
  tanggal_masuk!: string;

  @ApiProperty({ enum: StatusNikahAwal, example: 'Menikah' })
  @IsEnum(StatusNikahAwal)
  status_nikah_awal!: StatusNikahAwal;
}

export class SyncEmployeesBatchDto {
  @ApiProperty({ example: 'SYNC-20261123-0600' })
  @IsString()
  @IsNotEmpty()
  sync_batch_id!: string;

  @ApiProperty({ example: '2026-11-23T06:00:00+07:00' })
  @IsDateString()
  synced_at!: string;

  @ApiProperty({ type: [SyncEmployeeItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncEmployeeItemDto)
  employees!: SyncEmployeeItemDto[];
}

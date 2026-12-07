import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DIVISI_LIST,
  Gender,
  GolonganDarah,
  HubunganPasangan,
  JenisPeristiwa,
  NIK_KK_REGEX,
  StatusAnak,
  StatusNikahAwal,
} from '@pt-abc/shared';

export class UpsertKkDto {
  @ApiProperty({ example: '1371051203190004' })
  @Matches(NIK_KK_REGEX, { message: 'no_kk harus tepat 16 digit numerik' })
  no_kk!: string;

  @ApiProperty({ example: 'Budi Santoso' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nama_kepala_keluarga!: string;

  @ApiProperty({ example: 'Jl. Khatib Sulaiman No. 12' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  alamat_kk!: string;

  @ApiProperty({ example: 'Padang Utara' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  kelurahan_kecamatan!: string;

  @ApiProperty({ example: 'Padang, Sumatera Barat' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  kota_provinsi!: string;

  @ApiProperty({ example: '2019-07-20' })
  @IsDateString()
  tanggal_terbit_kk!: string;
}

export class CreateSpouseDto {
  @ApiProperty({ example: '1371055408950002' })
  @Matches(NIK_KK_REGEX, { message: 'nik_pasangan harus tepat 16 digit numerik' })
  nik_pasangan!: string;

  @ApiProperty({ example: 'Siti Rahmawati' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nama_lengkap!: string;

  @ApiProperty({ enum: Gender })
  @IsEnum(Gender)
  jenis_kelamin!: Gender;

  @ApiProperty({ example: 'Padang, 1995-08-14' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  tempat_tanggal_lahir!: string;

  @ApiProperty({ enum: GolonganDarah })
  @IsEnum(GolonganDarah)
  golongan_darah!: GolonganDarah;

  @ApiPropertyOptional({ example: 'Ibu Rumah Tangga' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  pekerjaan?: string;

  @ApiProperty({ enum: HubunganPasangan })
  @IsEnum(HubunganPasangan)
  status_hubungan!: HubunganPasangan;

  @ApiProperty({ example: '0241/032/VII/2019' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  no_buku_nikah!: string;

  @ApiProperty({ example: '2019-07-10' })
  @IsDateString()
  tanggal_menikah!: string;
}

export class UpdateSpouseDto extends PartialType(CreateSpouseDto) {}

export class CreateChildDto {
  @ApiProperty({ example: '1371051003200001' })
  @Matches(NIK_KK_REGEX, { message: 'nik_anak harus tepat 16 digit numerik' })
  nik_anak!: string;

  @ApiProperty({ example: 'Fajar Pratama' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nama_lengkap!: string;

  @ApiProperty({ enum: Gender })
  @IsEnum(Gender)
  jenis_kelamin!: Gender;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  anak_ke!: number;

  @ApiProperty({ example: 'Padang' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  tempat_lahir!: string;

  @ApiProperty({ example: '2020-03-10' })
  @IsDateString()
  tanggal_lahir!: string;

  @ApiProperty({ enum: GolonganDarah })
  @IsEnum(GolonganDarah)
  golongan_darah!: GolonganDarah;

  @ApiProperty({ enum: StatusAnak })
  @IsEnum(StatusAnak)
  status_anak!: StatusAnak;

  @ApiProperty({ example: '1371-LU-01032020-0012' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  no_akta_lahir!: string;

  @ApiPropertyOptional({ example: 'SD' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  status_pendidikan?: string;
}

export class UpdateChildDto extends PartialType(CreateChildDto) {}

export class ReportEventDto {
  @ApiProperty({ example: 'ANAK', enum: ['PASANGAN', 'ANAK'] })
  @IsIn(['PASANGAN', 'ANAK'])
  tipe_entitas!: 'PASANGAN' | 'ANAK';

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  id_entitas!: number;

  @ApiProperty({
    example: 'CERAI',
    enum: [JenisPeristiwa.MENIKAH, JenisPeristiwa.LAHIR, JenisPeristiwa.CERAI, JenisPeristiwa.WAFAT],
  })
  @IsIn([JenisPeristiwa.MENIKAH, JenisPeristiwa.LAHIR, JenisPeristiwa.CERAI, JenisPeristiwa.WAFAT])
  jenis_peristiwa!:
    | JenisPeristiwa.MENIKAH
    | JenisPeristiwa.LAHIR
    | JenisPeristiwa.CERAI
    | JenisPeristiwa.WAFAT;

  @ApiProperty({ example: '2026-11-15' })
  @IsDateString()
  tanggal_efektif!: string;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  id_dokumen?: number;

  @ApiPropertyOptional({ example: 'Nomor akta cerai 123/AC/2026' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  keterangan?: string;
}

export class RejectVerificationDto {
  @ApiProperty({ example: 'Scan Kartu Keluarga buram, mohon unggah ulang resolusi jelas.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  catatan_revisi!: string;
}

export class CorrectEmployeeInitialDataDto {
  @ApiPropertyOptional({ enum: StatusNikahAwal })
  @IsOptional()
  @IsEnum(StatusNikahAwal)
  status_nikah_awal?: StatusNikahAwal;

  @ApiPropertyOptional({ enum: DIVISI_LIST })
  @IsOptional()
  @IsIn([...DIVISI_LIST])
  divisi?: string;

  @ApiPropertyOptional({ example: 'Operator Senior' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  jabatan?: string;

  @ApiProperty({ example: 'Melengkapi status nikah awal pegawai baru sesuai arsip HRD' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  catatan!: string;
}

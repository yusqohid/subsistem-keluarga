import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: '202104015', description: 'NIP pegawai atau username akun' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  username!: string;

  @ApiProperty({ example: 'Ptabc@2026!' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

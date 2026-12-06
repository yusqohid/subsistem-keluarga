import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Gender, StatusAnak, StatusHidup } from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { evaluateEmployeeEligibility, isWithinH90Window } from './eligibility.pure';

@Injectable()
export class EligibilityService {
  private readonly logger = new Logger(EligibilityService.name);

  constructor(private readonly prisma: PrismaService) {}

  async evaluateEmployee(idPegawai: number, evaluationDate = new Date()) {
    return this.prisma.$transaction(async (tx) => {
      const pegawai = await tx.pegawaiRef.findUniqueOrThrow({
        where: { idPegawai },
        include: {
          kartuKeluarga: { where: { statusAktif: true } },
          dataPasangan: true,
          dataAnak: true,
        },
      });

      const result = evaluateEmployeeEligibility(
        {
          idPegawai: pegawai.idPegawai,
          nip: pegawai.nip,
          jenisKelamin: pegawai.jenisKelamin as Gender,
          statusNikahAwal: pegawai.statusNikahAwal,
          hasVerifiedKk: pegawai.kartuKeluarga.length > 0,
        },
        pegawai.dataPasangan.map((p) => ({
          idPasangan: p.idPasangan,
          statusHubungan: p.statusHubungan,
          statusPerkawinan: p.statusPerkawinan,
          statusHidup: p.statusHidup as StatusHidup,
          statusVerifikasi: p.statusVerifikasi,
          berhakTunjIstri: p.berhakTunjIstri,
        })),
        pegawai.dataAnak.map((a) => ({
          idAnak: a.idAnak,
          anakKe: a.anakKe,
          statusAnak: a.statusAnak as StatusAnak,
          tanggalLahir: a.tanggalLahir,
          statusPernikahan: a.statusPernikahan,
          statusHidup: a.statusHidup as StatusHidup,
          statusVerifikasi: a.statusVerifikasi,
          berhakTunjAnak: a.berhakTunjAnak,
          urutanPrioritas: a.urutanPrioritas,
        })),
        evaluationDate,
      );

      for (const spouse of result.spouses) {
        await tx.dataPasangan.update({
          where: { idPasangan: spouse.idPasangan },
          data: { berhakTunjIstri: spouse.berhakTunjIstri },
        });
      }

      for (const child of result.children) {
        await tx.dataAnak.update({
          where: { idAnak: child.idAnak },
          data: {
            berhakTunjAnak: child.berhakTunjAnak,
            urutanPrioritas: child.urutanPrioritas,
          },
        });
      }

      if (result.auditDiffs.length > 0) {
        await tx.riwayatPerubahanKeluarga.createMany({
          data: result.auditDiffs.map((diff) => ({
            idPegawai: pegawai.idPegawai,
            tipeEntitas: diff.tipeEntitas,
            idEntitasTerkait: diff.idEntitasTerkait,
            jenisPeristiwa: diff.jenisPeristiwa,
            tanggalEfektif: evaluationDate,
            tunjanganSebelum: diff.tunjanganSebelum,
            tunjanganSesudah: diff.tunjanganSesudah,
            keterangan: diff.keterangan,
          })),
        });
      }

      return result;
    });
  }

  /**
   * Evaluasi kelayakan bulanan otomatis: setiap tanggal 1 pukul 00:30 WIB.
   */
  @Cron('30 0 1 * *', { timeZone: 'Asia/Jakarta' })
  async runMonthlyEvaluation(): Promise<void> {
    this.logger.log('Menjalankan Cron Job evaluasi kelayakan tunjangan bulanan...');
    const employees = await this.prisma.pegawaiRef.findMany({
      select: { idPegawai: true },
    });

    const today = new Date();
    for (const emp of employees) {
      await this.evaluateEmployee(emp.idPegawai, today);
    }
  }

  /**
   * Peringatan dini H-90: setiap hari pukul 07:00 WIB.
   */
  @Cron('0 7 * * *', { timeZone: 'Asia/Jakarta' })
  async scanH90Warnings(): Promise<number> {
    const activeChildren = await this.prisma.dataAnak.findMany({
      where: {
        statusVerifikasi: 'Terverifikasi',
        statusHidup: 'Hidup',
        statusPernikahan: 'Belum Menikah',
      },
    });
    const today = new Date();
    const warnings = activeChildren.filter((child) => isWithinH90Window(child.tanggalLahir, today));
    this.logger.log(`Scan H-90 selesai: ${warnings.length} anak mendekati batas usia 20 tahun.`);
    return warnings.length;
  }
}

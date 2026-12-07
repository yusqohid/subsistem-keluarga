import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import {
  Gender,
  JenisPeristiwa,
  StatusAnak,
  StatusHidup,
  StatusPerkawinanPasangan,
  StatusPernikahanAnak,
  StatusVerifikasi,
  getWibPeriodeString,
  toWibCalendarDate,
} from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  EmployeeEvaluationResult,
  evaluateEmployeeEligibility,
  isWithinH90Window,
} from './eligibility.pure';

const MONTHLY_EVAL_LOCK_KEY = 884201;

export interface EvaluationJobStatus {
  jobId: string;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  startedAt: string;
  finishedAt?: string;
  totalEmployees: number;
  processedEmployees: number;
  error?: string;
}

@Injectable()
export class EligibilityService {
  private readonly logger = new Logger(EligibilityService.name);
  private readonly jobs = new Map<string, EvaluationJobStatus>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Menerapkan peristiwa yang sudah disetujui HRD namun tanggal_efektif baru tercapai hari ini (P1-4).
   */
  async applyDueApprovedEventsTx(
    tx: Prisma.TransactionClient,
    idPegawai: number,
    evalDateWib: Date,
  ): Promise<void> {
    const pengajuanRepo = (tx as unknown as {
      pengajuanVerifikasi?: {
        findMany?: (args: unknown) => Promise<
          Array<{
            idPengajuan: number;
            idPegawai: number;
            tipeEntitas: string;
            idEntitasTerkait: number;
            jenisPeristiwa: string | null;
            tanggalEfektif: Date | null;
            diverifikasiOleh: string | null;
          }>
        >;
        update?: (args: unknown) => Promise<unknown>;
      };
    }).pengajuanVerifikasi;

    if (!pengajuanRepo?.findMany || !pengajuanRepo.update) {
      return;
    }

    const dueEvents = await pengajuanRepo.findMany({
      where: {
        idPegawai,
        jenisPengajuan: 'PERISTIWA',
        statusPengajuan: 'DISETUJUI',
        appliedAt: null,
        tanggalEfektif: { lte: evalDateWib },
      },
      orderBy: [{ tanggalEfektif: 'asc' }, { idPengajuan: 'asc' }],
    });

    for (const event of dueEvents) {
      if (!event.jenisPeristiwa || !event.tanggalEfektif) {
        continue;
      }

      if (event.tipeEntitas === 'PASANGAN') {
        const spouse = await tx.dataPasangan.findFirst({
          where: { idPasangan: event.idEntitasTerkait, idPegawai: event.idPegawai },
        });
        if (spouse) {
          if (event.jenisPeristiwa === JenisPeristiwa.CERAI) {
            await tx.dataPasangan.update({
              where: { idPasangan: spouse.idPasangan },
              data: {
                statusPerkawinan: StatusPerkawinanPasangan.CeraiHidup,
                tanggalBerakhir: event.tanggalEfektif,
              },
            });
          } else if (event.jenisPeristiwa === JenisPeristiwa.WAFAT) {
            await tx.dataPasangan.update({
              where: { idPasangan: spouse.idPasangan },
              data: {
                statusHidup: StatusHidup.Wafat,
                statusPerkawinan: StatusPerkawinanPasangan.CeraiMati,
                tanggalBerakhir: event.tanggalEfektif,
              },
            });
          } else if (event.jenisPeristiwa === JenisPeristiwa.MENIKAH) {
            await tx.dataPasangan.update({
              where: { idPasangan: spouse.idPasangan },
              data: {
                statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
                statusHidup: StatusHidup.Hidup,
                statusVerifikasi: StatusVerifikasi.Terverifikasi,
                tanggalBerakhir: null,
              },
            });
          }
        }
      } else if (event.tipeEntitas === 'ANAK') {
        const child = await tx.dataAnak.findFirst({
          where: { idAnak: event.idEntitasTerkait, idPegawai: event.idPegawai },
        });
        if (child) {
          if (event.jenisPeristiwa === JenisPeristiwa.MENIKAH) {
            await tx.dataAnak.update({
              where: { idAnak: child.idAnak },
              data: { statusPernikahan: StatusPernikahanAnak.Menikah },
            });
          } else if (event.jenisPeristiwa === JenisPeristiwa.WAFAT) {
            await tx.dataAnak.update({
              where: { idAnak: child.idAnak },
              data: { statusHidup: StatusHidup.Wafat },
            });
          } else if (event.jenisPeristiwa === JenisPeristiwa.LAHIR) {
            await tx.dataAnak.update({
              where: { idAnak: child.idAnak },
              data: {
                statusHidup: StatusHidup.Hidup,
                statusPernikahan: StatusPernikahanAnak.BelumMenikah,
                statusVerifikasi: StatusVerifikasi.Terverifikasi,
              },
            });
          }
        }
      }

      await pengajuanRepo.update({
        where: { idPengajuan: event.idPengajuan },
        data: { appliedAt: new Date() },
      });

      await tx.riwayatPerubahanKeluarga.create({
        data: {
          idPegawai: event.idPegawai,
          tipeEntitas: event.tipeEntitas,
          idEntitasTerkait: event.idEntitasTerkait,
          jenisPeristiwa: event.jenisPeristiwa,
          tanggalEfektif: event.tanggalEfektif,
          tunjanganSebelum: 'TERVERIFIKASI',
          tunjanganSesudah: 'DITERAPKAN',
          keterangan: `Peristiwa ${event.jenisPeristiwa} (efektif ${event.tanggalEfektif.toISOString().slice(0, 10)}) diterapkan setelah persetujuan ${event.diverifikasiOleh ?? 'HRD'}`,
        },
      });
    }
  }

  /**
   * Evaluasi kelayakan tunjangan pegawai di dalam transaksi Prisma yang sudah ada (P0-2).
   */
  async evaluateEmployeeTx(
    tx: Prisma.TransactionClient,
    idPegawai: number,
    evaluationDate: Date = new Date(),
  ): Promise<EmployeeEvaluationResult> {
    const evalDateWib = toWibCalendarDate(evaluationDate);

    await this.applyDueApprovedEventsTx(tx, idPegawai, evalDateWib);

    const pegawai = await tx.pegawaiRef.findUniqueOrThrow({
      where: { idPegawai },
      include: {
        kartuKeluarga: {
          where: { statusAktif: true, statusVerifikasi: StatusVerifikasi.Terverifikasi },
        },
        dataPasangan: true,
        dataAnak: true,
        userAuth: { select: { idUser: true } },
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
        tanggalMenikah: p.tanggalMenikah,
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
      evalDateWib,
    );

    // P1-2 & P2-9: Two-phase update untuk mencegah pelanggaran partial unique index idx_one_eligible_wife_per_pegawai
    const winningSpouseId =
      result.spouses.find((s) => s.berhakTunjIstri)?.idPasangan ?? null;
    const hasSpouseToClear = pegawai.dataPasangan.some(
      (p) => p.berhakTunjIstri && p.idPasangan !== winningSpouseId,
    );
    if (hasSpouseToClear) {
      if (typeof tx.dataPasangan.updateMany === 'function') {
        await tx.dataPasangan.updateMany({
          where: {
            idPegawai: pegawai.idPegawai,
            berhakTunjIstri: true,
            ...(winningSpouseId !== null ? { idPasangan: { not: winningSpouseId } } : {}),
          },
          data: { berhakTunjIstri: false },
        });
      } else {
        for (const spouse of pegawai.dataPasangan) {
          if (spouse.berhakTunjIstri && spouse.idPasangan !== winningSpouseId) {
            await tx.dataPasangan.update({
              where: { idPasangan: spouse.idPasangan },
              data: { berhakTunjIstri: false },
            });
          }
        }
      }
    }

    if (winningSpouseId !== null) {
      const currentWinner = pegawai.dataPasangan.find(
        (p) => p.idPasangan === winningSpouseId,
      );
      if (currentWinner && !currentWinner.berhakTunjIstri) {
        await tx.dataPasangan.update({
          where: { idPasangan: winningSpouseId },
          data: { berhakTunjIstri: true },
        });
      }
    }

    // P2-9: Hanya perbarui baris anak yang status atau prioritasnya berubah
    const childById = new Map(pegawai.dataAnak.map((a) => [a.idAnak, a]));
    for (const child of result.children) {
      const existing = childById.get(child.idAnak);
      if (
        !existing ||
        existing.berhakTunjAnak !== child.berhakTunjAnak ||
        existing.urutanPrioritas !== child.urutanPrioritas
      ) {
        await tx.dataAnak.update({
          where: { idAnak: child.idAnak },
          data: {
            berhakTunjAnak: child.berhakTunjAnak,
            urutanPrioritas: child.urutanPrioritas,
          },
        });
      }
    }

    if (result.auditDiffs.length > 0) {
      await tx.riwayatPerubahanKeluarga.createMany({
        data: result.auditDiffs.map((diff) => ({
          idPegawai: pegawai.idPegawai,
          tipeEntitas: diff.tipeEntitas,
          idEntitasTerkait: diff.idEntitasTerkait,
          jenisPeristiwa: diff.jenisPeristiwa,
          tanggalEfektif: evalDateWib,
          tunjanganSebelum: diff.tunjanganSebelum,
          tunjanganSesudah: diff.tunjanganSesudah,
          keterangan: diff.keterangan,
        })),
      });

      const notifRepo = (tx as unknown as {
        notifikasi?: { createMany?: (args: unknown) => Promise<unknown> };
      }).notifikasi;
      const userId = pegawai.userAuth?.idUser;
      if (userId && notifRepo?.createMany) {
        await notifRepo.createMany({
          data: result.auditDiffs.map((diff) => ({
            idUser: userId,
            judul: `Perubahan Status Tunjangan (${diff.jenisPeristiwa})`,
            pesan: `${diff.keterangan}: ${diff.tunjanganSebelum} -> ${diff.tunjanganSesudah}`,
            kategori: 'ELIGIBILITY',
          })),
        });
      }
    }

    return result;
  }

  async evaluateEmployee(idPegawai: number, evaluationDate = new Date()) {
    return this.prisma.$transaction((tx) =>
      this.evaluateEmployeeTx(tx, idPegawai, evaluationDate),
    );
  }

  private async upsertPeriodSnapshot(
    periode: string,
    evaluationDate: Date,
  ): Promise<void> {
    const snapshotRepo = (this.prisma as unknown as {
      rekapKelayakanSnapshot?: {
        upsert?: (args: unknown) => Promise<unknown>;
      };
    }).rekapKelayakanSnapshot;

    if (!snapshotRepo?.upsert) {
      return;
    }

    const employees = await this.prisma.pegawaiRef.findMany({
      include: {
        kartuKeluarga: {
          where: { statusAktif: true, statusVerifikasi: StatusVerifikasi.Terverifikasi },
        },
        dataPasangan: true,
        dataAnak: { orderBy: { anakKe: 'asc' } },
      },
      orderBy: { nip: 'asc' },
    });

    if (!Array.isArray(employees)) {
      return;
    }

    const evalDateWib = toWibCalendarDate(evaluationDate);
    for (const emp of employees) {
      const evaluation = evaluateEmployeeEligibility(
        {
          idPegawai: emp.idPegawai,
          nip: emp.nip,
          jenisKelamin: emp.jenisKelamin as Gender,
          statusNikahAwal: emp.statusNikahAwal,
          hasVerifiedKk: emp.kartuKeluarga.length > 0,
        },
        emp.dataPasangan.map((p) => ({
          idPasangan: p.idPasangan,
          statusHubungan: p.statusHubungan,
          statusPerkawinan: p.statusPerkawinan,
          statusHidup: p.statusHidup as StatusHidup,
          statusVerifikasi: p.statusVerifikasi,
          berhakTunjIstri: p.berhakTunjIstri,
          tanggalMenikah: p.tanggalMenikah,
        })),
        emp.dataAnak.map((a) => ({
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
        evalDateWib,
      );

      const childEvalById = new Map(evaluation.children.map((c) => [c.idAnak, c]));
      const eligibleChildren = emp.dataAnak
        .filter((a) => childEvalById.get(a.idAnak)?.berhakTunjAnak)
        .map((a) => ({
          anak_ke: a.anakKe,
          urutan_prioritas: childEvalById.get(a.idAnak)?.urutanPrioritas ?? null,
          nik_anak: a.nikAnak,
          nama: a.namaLengkap,
        }));
      const verifiedChildren = emp.dataAnak.filter(
        (a) => a.statusVerifikasi === StatusVerifikasi.Terverifikasi,
      );
      const bloodTypes = Array.from(
        new Set([
          ...emp.dataPasangan
            .filter((p) => p.statusVerifikasi === StatusVerifikasi.Terverifikasi)
            .map((p) => p.golonganDarah),
          ...verifiedChildren.map((a) => a.golonganDarah),
        ]),
      );

      const anakCadanganCount = evaluation.children.filter(
        (c) => !c.berhakTunjAnak && c.urutanPrioritas !== null,
      ).length;

      const catatan =
        evaluation.statusTunjIstri === 'Pending'
          ? 'Pegawai baru; hubungi Personalia'
          : 'Terevaluasi';

      await snapshotRepo.upsert({
        where: {
          periode_idPegawai: {
            periode,
            idPegawai: emp.idPegawai,
          },
        },
        update: {
          nip: emp.nip,
          namaPegawai: emp.namaPegawai,
          jenisKelamin: emp.jenisKelamin,
          divisi: emp.divisi,
          statusTunjIstri: evaluation.statusTunjIstri,
          berhakTunjIstri: evaluation.berhakTunjIstri,
          anakTotal: verifiedChildren.length,
          anakBerhak: eligibleChildren.length,
          daftarAnakBerhak: eligibleChildren,
          anakCadanganCount,
          golonganDarahKeluarga: bloodTypes,
          catatanKelayakan: catatan,
          generatedAt: new Date(),
        },
        create: {
          periode,
          idPegawai: emp.idPegawai,
          nip: emp.nip,
          namaPegawai: emp.namaPegawai,
          jenisKelamin: emp.jenisKelamin,
          divisi: emp.divisi,
          statusTunjIstri: evaluation.statusTunjIstri,
          berhakTunjIstri: evaluation.berhakTunjIstri,
          anakTotal: verifiedChildren.length,
          anakBerhak: eligibleChildren.length,
          daftarAnakBerhak: eligibleChildren,
          anakCadanganCount,
          golonganDarahKeluarga: bloodTypes,
          catatanKelayakan: catatan,
        },
      });
    }
  }

  private async acquireAdvisoryLock(): Promise<boolean> {
    if (typeof this.prisma.$queryRaw !== 'function') {
      return true;
    }
    try {
      const rows = await this.prisma.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_lock(${MONTHLY_EVAL_LOCK_KEY}) AS acquired
      `;
      return rows[0]?.acquired ?? true;
    } catch {
      return true;
    }
  }

  private async releaseAdvisoryLock(): Promise<void> {
    if (typeof this.prisma.$queryRaw !== 'function') {
      return;
    }
    try {
      await this.prisma.$queryRaw`
        SELECT pg_advisory_unlock(${MONTHLY_EVAL_LOCK_KEY})
      `;
    } catch {
      // Ignore unlock error when DB is mocked
    }
  }

  /**
   * Evaluasi kelayakan bulanan otomatis: setiap tanggal 1 pukul 00:30 WIB.
   */
  @Cron('30 0 1 * *', { timeZone: 'Asia/Jakarta' })
  async runMonthlyEvaluation(
    onProgress?: (processed: number, total: number) => void,
  ): Promise<{ processed: number; skippedDueToLock: boolean }> {
    const acquired = await this.acquireAdvisoryLock();
    if (!acquired) {
      this.logger.warn('Evaluasi kelayakan bulanan dilewati karena proses lain sedang berjalan.');
      return { processed: 0, skippedDueToLock: true };
    }

    try {
      this.logger.log('Menjalankan Cron Job evaluasi kelayakan tunjangan bulanan...');
      const employees = await this.prisma.pegawaiRef.findMany({
        select: { idPegawai: true },
      });

      const todayWib = toWibCalendarDate(new Date());
      let processed = 0;
      for (const emp of employees) {
        await this.evaluateEmployee(emp.idPegawai, todayWib);
        processed += 1;
        onProgress?.(processed, employees.length);
      }

      await this.upsertPeriodSnapshot(getWibPeriodeString(new Date()), todayWib);
      return { processed, skippedDueToLock: false };
    } finally {
      await this.releaseAdvisoryLock();
    }
  }

  /**
   * Penerapan harian peristiwa yang tanggal_efektif-nya jatuh pada hari ini WIB (P1-4).
   */
  @Cron('5 0 * * *', { timeZone: 'Asia/Jakarta' })
  async applyScheduledEventsCron(): Promise<number> {
    const pengajuanRepo = (this.prisma as unknown as {
      pengajuanVerifikasi?: {
        findMany?: (args: unknown) => Promise<Array<{ idPegawai: number }>>;
      };
    }).pengajuanVerifikasi;
    if (!pengajuanRepo?.findMany) {
      return 0;
    }

    const todayWib = toWibCalendarDate(new Date());
    const due = await pengajuanRepo.findMany({
      where: {
        jenisPengajuan: 'PERISTIWA',
        statusPengajuan: 'DISETUJUI',
        appliedAt: null,
        tanggalEfektif: { lte: todayWib },
      },
      select: { idPegawai: true },
      distinct: ['idPegawai'],
    });

    for (const item of due) {
      await this.evaluateEmployee(item.idPegawai, todayWib);
    }
    return due.length;
  }

  startAsyncEvaluationJob(actorUsername?: string): EvaluationJobStatus {
    const jobId = randomUUID();
    const status: EvaluationJobStatus = {
      jobId,
      status: 'RUNNING',
      startedAt: new Date().toISOString(),
      totalEmployees: 0,
      processedEmployees: 0,
    };
    this.jobs.set(jobId, status);

    void (async () => {
      try {
        const result = await this.runMonthlyEvaluation((processed, total) => {
          const current = this.jobs.get(jobId);
          if (current) {
            current.processedEmployees = processed;
            current.totalEmployees = total;
          }
        });
        const current = this.jobs.get(jobId);
        if (current) {
          current.status = 'COMPLETED';
          current.finishedAt = new Date().toISOString();
          current.processedEmployees = result.processed;
          if (current.totalEmployees < result.processed) {
            current.totalEmployees = result.processed;
          }
        }
        this.logger.log(
          `Job evaluasi massal ${jobId} selesai (${result.processed} pegawai) oleh ${actorUsername ?? 'system'}.`,
        );
      } catch (error) {
        const current = this.jobs.get(jobId);
        if (current) {
          current.status = 'FAILED';
          current.finishedAt = new Date().toISOString();
          current.error = error instanceof Error ? error.message : String(error);
        }
      }
    })();

    return status;
  }

  getEvaluationJobStatus(jobId: string): EvaluationJobStatus {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new NotFoundException('Job evaluasi tidak ditemukan.');
    }
    return job;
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
    const todayWib = toWibCalendarDate(new Date());
    const warnings = activeChildren.filter((child) =>
      isWithinH90Window(child.tanggalLahir, todayWib),
    );
    this.logger.log(`Scan H-90 selesai: ${warnings.length} anak mendekati batas usia 20 tahun.`);
    return warnings.length;
  }
}

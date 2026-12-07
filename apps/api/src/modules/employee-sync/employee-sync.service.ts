import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { StatusNikahAwal, StatusVerifikasi } from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { SyncEmployeesBatchDto } from './employee-sync.dto';

@Injectable()
export class EmployeeSyncService {
  private readonly logger = new Logger(EmployeeSyncService.name);

  constructor(private readonly prisma: PrismaService) {}

  async syncBatch(dto: SyncEmployeesBatchDto) {
    let inserted = 0;
    let updated = 0;
    const pendingNips: string[] = [];

    await this.prisma.$transaction(async (tx) => {
      for (const emp of dto.employees) {
        const existing = await tx.pegawaiRef.findUnique({ where: { nip: emp.nip } });

        await tx.pegawaiRef.upsert({
          where: { nip: emp.nip },
          update: {
            namaPegawai: emp.nama_pegawai,
            jenisKelamin: emp.jenis_kelamin,
            divisi: emp.divisi,
            jabatan: emp.jabatan,
            statusKepegawaian: emp.status_kepegawaian,
            tanggalMasuk: new Date(emp.tanggal_masuk),
            statusNikahAwal: emp.status_nikah_awal,
            syncedAt: new Date(dto.synced_at),
          },
          create: {
            nip: emp.nip,
            namaPegawai: emp.nama_pegawai,
            jenisKelamin: emp.jenis_kelamin,
            divisi: emp.divisi,
            jabatan: emp.jabatan,
            statusKepegawaian: emp.status_kepegawaian,
            tanggalMasuk: new Date(emp.tanggal_masuk),
            statusNikahAwal: emp.status_nikah_awal,
            syncedAt: new Date(dto.synced_at),
          },
        });

        if (existing) {
          updated += 1;
        } else {
          inserted += 1;
        }

        if (emp.status_nikah_awal === StatusNikahAwal.BelumTerdata) {
          pendingNips.push(emp.nip);
        }
      }
    });

    return {
      status: 'success',
      sync_batch_id: dto.sync_batch_id,
      summary: {
        total_received: dto.employees.length,
        inserted,
        updated,
        pending_new_employees: pendingNips.length,
        failed: 0,
      },
      pending_nips: pendingNips,
      errors: [],
    };
  }

  async getPendingEmployees() {
    const rows = await this.prisma.pegawaiRef.findMany({
      where: {
        statusNikahAwal: StatusNikahAwal.BelumTerdata,
        kartuKeluarga: {
          none: {
            statusAktif: true,
            statusVerifikasi: StatusVerifikasi.Terverifikasi,
          },
        },
      },
      orderBy: { tanggalMasuk: 'desc' },
    });

    return {
      status: 'success',
      total: rows.length,
      data: rows.map((r) => ({
        nip: r.nip,
        nama_pegawai: r.namaPegawai,
        divisi: r.divisi,
        tanggal_masuk: r.tanggalMasuk.toISOString().slice(0, 10),
        status_nikah_awal: r.statusNikahAwal,
        action_required:
          'Pegawai baru; wajib menghubungi Personalia untuk melengkapi data pernikahan/KK',
      })),
    };
  }

  @Cron('0 6 * * *', { timeZone: 'Asia/Jakarta' })
  scheduledSyncNotice(): void {
    this.logger.log('Jadwal sinkronisasi induk pegawai harian (06:00 WIB) siap menerima batch.');
  }
}

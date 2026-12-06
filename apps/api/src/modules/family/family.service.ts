import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { StatusVerifikasi } from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EligibilityService } from '../eligibility/eligibility.service';
import { isWithinH90Window } from '../eligibility/eligibility.pure';
import { CreateChildDto, CreateSpouseDto, ReportEventDto, UpsertKkDto } from './family.dto';

@Injectable()
export class FamilyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
  ) {}

  async getEssProfile(idPegawai: number) {
    const pegawai = await this.prisma.pegawaiRef.findUnique({
      where: { idPegawai },
      include: {
        kartuKeluarga: { where: { statusAktif: true } },
        dataPasangan: true,
        dataAnak: { orderBy: { anakKe: 'asc' } },
        dokumenPendukung: { orderBy: { tanggalUnggah: 'desc' } },
      },
    });
    if (!pegawai) {
      throw new NotFoundException('Data pegawai tidak ditemukan.');
    }
    return pegawai;
  }

  async upsertKk(idPegawai: number, dto: UpsertKkDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.kartuKeluarga.updateMany({
        where: { idPegawai, statusAktif: true },
        data: { statusAktif: false },
      });

      return tx.kartuKeluarga.create({
        data: {
          idPegawai,
          noKk: dto.no_kk,
          namaKepalaKeluarga: dto.nama_kepala_keluarga,
          alamatKk: dto.alamat_kk,
          kelurahanKecamatan: dto.kelurahan_kecamatan,
          kotaProvinsi: dto.kota_provinsi,
          tanggalTerbitKk: new Date(dto.tanggal_terbit_kk),
          statusAktif: true,
        },
      });
    });
  }

  async addSpouse(idPegawai: number, dto: CreateSpouseDto) {
    const activeKk = await this.prisma.kartuKeluarga.findFirst({
      where: { idPegawai, statusAktif: true },
    });
    if (!activeKk) {
      throw new BadRequestException('Kartu Keluarga aktif wajib diisi sebelum menambah pasangan.');
    }

    return this.prisma.dataPasangan.create({
      data: {
        idPegawai,
        idKk: activeKk.idKk,
        nikPasangan: dto.nik_pasangan,
        namaLengkap: dto.nama_lengkap,
        jenisKelamin: dto.jenis_kelamin,
        tempatTanggalLahir: dto.tempat_tanggal_lahir,
        golonganDarah: dto.golongan_darah,
        pekerjaan: dto.pekerjaan,
        statusHubungan: dto.status_hubungan,
        noBukuNikah: dto.no_buku_nikah,
        tanggalMenikah: new Date(dto.tanggal_menikah),
        statusPerkawinan: 'Menikah Aktif',
        statusVerifikasi: StatusVerifikasi.Draft,
      },
    });
  }

  async addChild(idPegawai: number, dto: CreateChildDto) {
    const activeKk = await this.prisma.kartuKeluarga.findFirst({
      where: { idPegawai, statusAktif: true },
    });
    if (!activeKk) {
      throw new BadRequestException('Kartu Keluarga aktif wajib diisi sebelum menambah anak.');
    }

    return this.prisma.dataAnak.create({
      data: {
        idPegawai,
        idKk: activeKk.idKk,
        nikAnak: dto.nik_anak,
        namaLengkap: dto.nama_lengkap,
        jenisKelamin: dto.jenis_kelamin,
        anakKe: dto.anak_ke,
        tempatLahir: dto.tempat_lahir,
        tanggalLahir: new Date(dto.tanggal_lahir),
        golonganDarah: dto.golongan_darah,
        statusAnak: dto.status_anak,
        noAktaLahir: dto.no_akta_lahir,
        statusPendidikan: dto.status_pendidikan,
        statusVerifikasi: StatusVerifikasi.Draft,
      },
    });
  }

  async reportEvent(idPegawai: number, dto: ReportEventDto) {
    return this.prisma.riwayatPerubahanKeluarga.create({
      data: {
        idPegawai,
        tipeEntitas: dto.tipe_entitas,
        idEntitasTerkait: dto.id_entitas,
        jenisPeristiwa: dto.jenis_peristiwa,
        tanggalEfektif: new Date(dto.tanggal_efektif),
        tunjanganSebelum: 'MENUNGGU_VERIFIKASI',
        tunjanganSesudah: 'MENUNGGU_VERIFIKASI',
        keterangan: dto.keterangan ?? 'Pelaporan peristiwa oleh pegawai melalui ESS',
      },
    });
  }

  async getHrdDashboard() {
    const [
      totalPegawai,
      berhakTunjIstri,
      anakBerhak,
      antreanDokumen,
      pendingNewEmployees,
      activeChildren,
      recentAudit,
    ] = await Promise.all([
      this.prisma.pegawaiRef.count(),
      this.prisma.dataPasangan.count({ where: { berhakTunjIstri: true } }),
      this.prisma.dataAnak.count({ where: { berhakTunjAnak: true } }),
      this.prisma.dokumenPendukung.count({ where: { statusValidasi: 'Menunggu' } }),
      this.prisma.pegawaiRef.findMany({
        where: { statusNikahAwal: 'Belum Terdata', kartuKeluarga: { none: {} } },
        take: 10,
      }),
      this.prisma.dataAnak.findMany({
        where: {
          statusVerifikasi: 'Terverifikasi',
          statusHidup: 'Hidup',
          statusPernikahan: 'Belum Menikah',
        },
        include: { pegawai: { select: { nip: true, namaPegawai: true, divisi: true } } },
      }),
      this.prisma.riwayatPerubahanKeluarga.findMany({
        orderBy: { waktuCatat: 'desc' },
        take: 10,
        include: { pegawai: { select: { nip: true, namaPegawai: true } } },
      }),
    ]);

    const today = new Date();
    const h90Warnings = activeChildren.filter((c) => isWithinH90Window(c.tanggalLahir, today));

    return {
      kpi: {
        total_pegawai: totalPegawai,
        berhak_tunj_istri: berhakTunjIstri,
        anak_berhak: anakBerhak,
        antrean_verifikasi: antreanDokumen,
      },
      early_warning_h90: h90Warnings,
      pending_new_employees: pendingNewEmployees,
      recent_activities: recentAudit,
    };
  }

  async getVerificationQueue() {
    return this.prisma.dokumenPendukung.findMany({
      where: { statusValidasi: 'Menunggu' },
      include: {
        pegawai: {
          include: {
            kartuKeluarga: { where: { statusAktif: true } },
            dataPasangan: true,
            dataAnak: true,
          },
        },
      },
      orderBy: { tanggalUnggah: 'asc' },
    });
  }

  async approveVerification(idDokumen: number, verifierUsername: string) {
    const doc = await this.prisma.dokumenPendukung.findUnique({ where: { idDokumen } });
    if (!doc) {
      throw new NotFoundException('Dokumen verifikasi tidak ditemukan.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.dokumenPendukung.update({
        where: { idDokumen },
        data: {
          statusValidasi: 'Valid',
          diverifikasiOleh: verifierUsername,
          tanggalVerifikasi: new Date(),
        },
      });

      await tx.dataPasangan.updateMany({
        where: { idPegawai: doc.idPegawai, statusVerifikasi: 'Draft' },
        data: { statusVerifikasi: 'Terverifikasi' },
      });

      await tx.dataAnak.updateMany({
        where: { idPegawai: doc.idPegawai, statusVerifikasi: 'Draft' },
        data: { statusVerifikasi: 'Terverifikasi' },
      });
    });

    const evaluation = await this.eligibilityService.evaluateEmployee(doc.idPegawai);
    return {
      status: 'approved',
      id_dokumen: idDokumen,
      evaluation,
    };
  }

  async rejectVerification(idDokumen: number, verifierUsername: string, catatanRevisi: string) {
    const doc = await this.prisma.dokumenPendukung.findUnique({ where: { idDokumen } });
    if (!doc) {
      throw new NotFoundException('Dokumen verifikasi tidak ditemukan.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.dokumenPendukung.update({
        where: { idDokumen },
        data: {
          statusValidasi: 'Revisi',
          catatanRevisi,
          diverifikasiOleh: verifierUsername,
          tanggalVerifikasi: new Date(),
        },
      });

      await tx.dataPasangan.updateMany({
        where: { idPegawai: doc.idPegawai, statusVerifikasi: 'Draft' },
        data: { statusVerifikasi: 'Perlu Revisi' },
      });

      await tx.dataAnak.updateMany({
        where: { idPegawai: doc.idPegawai, statusVerifikasi: 'Draft' },
        data: { statusVerifikasi: 'Perlu Revisi' },
      });

      return updated;
    });
  }
}

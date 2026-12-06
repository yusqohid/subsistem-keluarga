import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  JenisPeristiwa,
  StatusHidup,
  StatusPerkawinanPasangan,
  StatusPernikahanAnak,
  StatusVerifikasi,
} from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EligibilityService } from '../eligibility/eligibility.service';
import { isWithinH90Window } from '../eligibility/eligibility.pure';
import {
  CreateChildDto,
  CreateSpouseDto,
  ReportEventDto,
  UpdateChildDto,
  UpdateSpouseDto,
  UpsertKkDto,
} from './family.dto';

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

  async updateSpouse(idPegawai: number, idPasangan: number, dto: UpdateSpouseDto) {
    const spouse = await this.prisma.dataPasangan.findUnique({ where: { idPasangan } });
    if (!spouse) {
      throw new NotFoundException('Data pasangan tidak ditemukan.');
    }
    if (spouse.idPegawai !== idPegawai) {
      throw new ForbiddenException('Anda tidak berhak mengubah data pasangan pegawai lain.');
    }
    if (
      spouse.statusVerifikasi !== StatusVerifikasi.Draft &&
      spouse.statusVerifikasi !== StatusVerifikasi.PerluRevisi
    ) {
      throw new BadRequestException(
        'Hanya data pasangan berstatus Draft atau Perlu Revisi yang dapat diubah.',
      );
    }

    return this.prisma.dataPasangan.update({
      where: { idPasangan },
      data: {
        ...(dto.nik_pasangan !== undefined && { nikPasangan: dto.nik_pasangan }),
        ...(dto.nama_lengkap !== undefined && { namaLengkap: dto.nama_lengkap }),
        ...(dto.jenis_kelamin !== undefined && { jenisKelamin: dto.jenis_kelamin }),
        ...(dto.tempat_tanggal_lahir !== undefined && {
          tempatTanggalLahir: dto.tempat_tanggal_lahir,
        }),
        ...(dto.golongan_darah !== undefined && { golonganDarah: dto.golongan_darah }),
        ...(dto.pekerjaan !== undefined && { pekerjaan: dto.pekerjaan }),
        ...(dto.status_hubungan !== undefined && { statusHubungan: dto.status_hubungan }),
        ...(dto.no_buku_nikah !== undefined && { noBukuNikah: dto.no_buku_nikah }),
        ...(dto.tanggal_menikah !== undefined && {
          tanggalMenikah: new Date(dto.tanggal_menikah),
        }),
        statusVerifikasi: StatusVerifikasi.Draft,
      },
    });
  }

  async updateChild(idPegawai: number, idAnak: number, dto: UpdateChildDto) {
    const child = await this.prisma.dataAnak.findUnique({ where: { idAnak } });
    if (!child) {
      throw new NotFoundException('Data anak tidak ditemukan.');
    }
    if (child.idPegawai !== idPegawai) {
      throw new ForbiddenException('Anda tidak berhak mengubah data anak pegawai lain.');
    }
    if (
      child.statusVerifikasi !== StatusVerifikasi.Draft &&
      child.statusVerifikasi !== StatusVerifikasi.PerluRevisi
    ) {
      throw new BadRequestException(
        'Hanya data anak berstatus Draft atau Perlu Revisi yang dapat diubah.',
      );
    }

    return this.prisma.dataAnak.update({
      where: { idAnak },
      data: {
        ...(dto.nik_anak !== undefined && { nikAnak: dto.nik_anak }),
        ...(dto.nama_lengkap !== undefined && { namaLengkap: dto.nama_lengkap }),
        ...(dto.jenis_kelamin !== undefined && { jenisKelamin: dto.jenis_kelamin }),
        ...(dto.anak_ke !== undefined && { anakKe: dto.anak_ke }),
        ...(dto.tempat_lahir !== undefined && { tempatLahir: dto.tempat_lahir }),
        ...(dto.tanggal_lahir !== undefined && { tanggalLahir: new Date(dto.tanggal_lahir) }),
        ...(dto.golongan_darah !== undefined && { golonganDarah: dto.golongan_darah }),
        ...(dto.status_anak !== undefined && { statusAnak: dto.status_anak }),
        ...(dto.no_akta_lahir !== undefined && { noAktaLahir: dto.no_akta_lahir }),
        ...(dto.status_pendidikan !== undefined && { statusPendidikan: dto.status_pendidikan }),
        statusVerifikasi: StatusVerifikasi.Draft,
      },
    });
  }

  async submitEss(idPegawai: number) {
    const activeKk = await this.prisma.kartuKeluarga.findFirst({
      where: { idPegawai, statusAktif: true },
    });
    if (!activeKk) {
      throw new BadRequestException(
        'Kartu Keluarga aktif wajib diisi sebelum mengajukan verifikasi.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.dataPasangan.updateMany({
        where: { idPegawai, statusVerifikasi: StatusVerifikasi.PerluRevisi },
        data: { statusVerifikasi: StatusVerifikasi.Draft },
      });

      await tx.dataAnak.updateMany({
        where: { idPegawai, statusVerifikasi: StatusVerifikasi.PerluRevisi },
        data: { statusVerifikasi: StatusVerifikasi.Draft },
      });

      await tx.dokumenPendukung.updateMany({
        where: { idPegawai, statusValidasi: 'Revisi' },
        data: { statusValidasi: 'Menunggu' },
      });

      const [pendingSpouses, pendingChildren, pendingDocuments] = await Promise.all([
        tx.dataPasangan.count({
          where: { idPegawai, statusVerifikasi: StatusVerifikasi.Draft },
        }),
        tx.dataAnak.count({
          where: { idPegawai, statusVerifikasi: StatusVerifikasi.Draft },
        }),
        tx.dokumenPendukung.count({
          where: { idPegawai, statusValidasi: 'Menunggu' },
        }),
      ]);

      if (pendingSpouses === 0 && pendingChildren === 0 && pendingDocuments === 0) {
        throw new BadRequestException(
          'Tidak ada data pengajuan atau dokumen yang siap diajukan untuk verifikasi.',
        );
      }

      return {
        status: 'submitted',
        message: 'Pengajuan data keluarga berhasil dikirim ke antrean verifikasi HRD.',
        pending_spouses: pendingSpouses,
        pending_children: pendingChildren,
        pending_documents: pendingDocuments,
      };
    });
  }

  async reportEvent(idPegawai: number, dto: ReportEventDto) {
    if (dto.tipe_entitas === 'PASANGAN') {
      if (dto.jenis_peristiwa === JenisPeristiwa.LAHIR) {
        throw new BadRequestException('Peristiwa LAHIR hanya berlaku untuk entitas ANAK.');
      }
      const spouse = await this.prisma.dataPasangan.findUnique({
        where: { idPasangan: dto.id_entitas },
      });
      if (!spouse) {
        throw new NotFoundException('Data pasangan tidak ditemukan.');
      }
      if (spouse.idPegawai !== idPegawai) {
        throw new ForbiddenException(
          'Anda tidak berhak melaporkan peristiwa untuk data pegawai lain.',
        );
      }
    } else {
      if (dto.jenis_peristiwa === JenisPeristiwa.CERAI) {
        throw new BadRequestException('Peristiwa CERAI hanya berlaku untuk entitas PASANGAN.');
      }
      const child = await this.prisma.dataAnak.findUnique({
        where: { idAnak: dto.id_entitas },
      });
      if (!child) {
        throw new NotFoundException('Data anak tidak ditemukan.');
      }
      if (child.idPegawai !== idPegawai) {
        throw new ForbiddenException(
          'Anda tidak berhak melaporkan peristiwa untuk data pegawai lain.',
        );
      }
    }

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

  private async applyApprovedFamilyEvent(
    tx: Prisma.TransactionClient,
    event: {
      idPegawai: number;
      tipeEntitas: string;
      idEntitasTerkait: number;
      jenisPeristiwa: string;
      tanggalEfektif: Date;
    },
    verifierUsername: string,
  ) {
    if (event.tipeEntitas === 'PASANGAN') {
      const spouse = await tx.dataPasangan.findFirst({
        where: { idPasangan: event.idEntitasTerkait, idPegawai: event.idPegawai },
      });
      if (!spouse) return;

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
    } else if (event.tipeEntitas === 'ANAK') {
      const child = await tx.dataAnak.findFirst({
        where: { idAnak: event.idEntitasTerkait, idPegawai: event.idPegawai },
      });
      if (!child) return;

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

    await tx.riwayatPerubahanKeluarga.create({
      data: {
        idPegawai: event.idPegawai,
        tipeEntitas: event.tipeEntitas,
        idEntitasTerkait: event.idEntitasTerkait,
        jenisPeristiwa: JenisPeristiwa.VERIFIKASI,
        tanggalEfektif: event.tanggalEfektif,
        tunjanganSebelum: 'MENUNGGU_VERIFIKASI',
        tunjanganSesudah: 'DISETUJUI_HRD',
        keterangan: `Peristiwa ${event.jenisPeristiwa} disetujui oleh ${verifierUsername}`,
      },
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
        where: {
          idPegawai: doc.idPegawai,
          statusVerifikasi: { in: [StatusVerifikasi.Draft, StatusVerifikasi.PerluRevisi] },
        },
        data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
      });

      await tx.dataAnak.updateMany({
        where: {
          idPegawai: doc.idPegawai,
          statusVerifikasi: { in: [StatusVerifikasi.Draft, StatusVerifikasi.PerluRevisi] },
        },
        data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
      });

      const [pendingEvents, approvedMarkers] = await Promise.all([
        tx.riwayatPerubahanKeluarga.findMany({
          where: {
            idPegawai: doc.idPegawai,
            tunjanganSebelum: 'MENUNGGU_VERIFIKASI',
            tunjanganSesudah: 'MENUNGGU_VERIFIKASI',
            jenisPeristiwa: {
              in: [
                JenisPeristiwa.MENIKAH,
                JenisPeristiwa.LAHIR,
                JenisPeristiwa.CERAI,
                JenisPeristiwa.WAFAT,
              ],
            },
          },
          orderBy: { waktuCatat: 'asc' },
        }),
        tx.riwayatPerubahanKeluarga.findMany({
          where: {
            idPegawai: doc.idPegawai,
            jenisPeristiwa: JenisPeristiwa.VERIFIKASI,
            tunjanganSebelum: 'MENUNGGU_VERIFIKASI',
            tunjanganSesudah: 'DISETUJUI_HRD',
          },
          orderBy: { waktuCatat: 'desc' },
        }),
      ]);

      const latestApprovalByEntity = new Map<string, Date>();
      for (const marker of approvedMarkers) {
        const key = `${marker.tipeEntitas}:${marker.idEntitasTerkait}`;
        if (!latestApprovalByEntity.has(key)) {
          latestApprovalByEntity.set(key, marker.waktuCatat);
        }
      }

      for (const event of pendingEvents) {
        const key = `${event.tipeEntitas}:${event.idEntitasTerkait}`;
        const lastApprovedAt = latestApprovalByEntity.get(key);
        if (!lastApprovedAt || event.waktuCatat > lastApprovedAt) {
          await this.applyApprovedFamilyEvent(tx, event, verifierUsername);
        }
      }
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

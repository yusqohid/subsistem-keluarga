import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import {
  Gender,
  HubunganPasangan,
  JenisDokumen,
  JenisPengajuanVerifikasi,
  JenisPeristiwa,
  StatusAnak,
  StatusHidup,
  StatusPengajuanVerifikasi,
  StatusPerkawinanPasangan,
  StatusPernikahanAnak,
  StatusValidasiDokumen,
  StatusVerifikasi,
  TipeEntitasVerifikasi,
  parseIsoDateOnlyUtc,
  toWibCalendarDate,
} from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CorrectEmployeeInitialDataDto,
  CreateChildDto,
  CreateSpouseDto,
  ReportEventDto,
  UpdateChildDto,
  UpdateSpouseDto,
  UpsertKkDto,
} from './family.dto';

@Injectable()
export class FamilyService {
  private readonly logger = new Logger(FamilyService.name);

  constructor(private readonly prisma: PrismaService) {}

  private getVerificationDisplay(status: string): { label: string; tone: 'success' | 'warning' | 'neutral' } {
    if (status === StatusVerifikasi.Terverifikasi) {
      return { label: 'Terverifikasi', tone: 'success' };
    }
    if (status === StatusVerifikasi.PerluRevisi) {
      return { label: 'Perlu Revisi', tone: 'warning' };
    }
    if (status === StatusVerifikasi.Diarsipkan) {
      return { label: 'Diarsipkan', tone: 'neutral' };
    }
    return { label: 'Draft', tone: 'neutral' };
  }

  private decorateKartuKeluarga<T extends { statusVerifikasi: string }>(
    kk: T,
    namaPegawai: string,
  ): T & { namaKepalaKeluarga: string } {
    return { ...kk, namaKepalaKeluarga: namaPegawai };
  }

  private assertNotFutureDate(dateStr: string, field: string, label: string): Date {
    const parsed = parseIsoDateOnlyUtc(dateStr);
    const todayWib = toWibCalendarDate(new Date());
    if (parsed.getTime() > todayWib.getTime()) {
      throw new BadRequestException({
        message: `${label} tidak boleh melebihi tanggal hari ini.`,
        details: [{ field, issue: `${label} tidak boleh di masa depan` }],
      });
    }
    return parsed;
  }

  private assertSpouseEligibleForEmployee(
    employeeGender: string,
    statusHubungan?: string,
    spouseGender?: string,
  ): void {
    if (employeeGender !== Gender.L) {
      throw new BadRequestException({
        message: 'Pegawai perempuan tidak memerlukan data pasangan/suami.',
        details: [{ field: 'status_hubungan', issue: 'Data pasangan hanya untuk pegawai laki-laki' }],
      });
    }
    if (statusHubungan !== undefined && statusHubungan !== HubunganPasangan.Istri) {
      throw new BadRequestException({
        message: 'Data pasangan pegawai laki-laki hanya dapat berstatus hubungan Istri.',
        details: [{ field: 'status_hubungan', issue: 'Harus Istri' }],
      });
    }
    if (spouseGender !== undefined && spouseGender !== Gender.P) {
      throw new BadRequestException({
        message: 'Pasangan dengan hubungan Istri wajib berjenis kelamin Perempuan (P).',
        details: [{ field: 'jenis_kelamin', issue: 'Harus P untuk hubungan Istri' }],
      });
    }
  }

  private async assertNikUniqueAcrossTables(
    nik: string,
    field: 'nik_pasangan' | 'nik_anak',
    exclude?: { spouseId?: number; childId?: number },
  ): Promise<void> {
    const [existingSpouse, existingChild] = await Promise.all([
      this.prisma.dataPasangan.findUnique({
        where: { nikPasangan: nik },
        select: { idPasangan: true },
      }),
      this.prisma.dataAnak.findUnique({
        where: { nikAnak: nik },
        select: { idAnak: true },
      }),
    ]);

    if (existingSpouse && existingSpouse.idPasangan !== exclude?.spouseId) {
      throw new ConflictException({
        message: 'NIK sudah terdaftar pada data pasangan.',
        details: [{ field, issue: 'NIK sudah digunakan pada data pasangan' }],
      });
    }

    if (existingChild && existingChild.idAnak !== exclude?.childId) {
      throw new ConflictException({
        message: 'NIK sudah terdaftar pada data anak.',
        details: [{ field, issue: 'NIK sudah digunakan pada data anak' }],
      });
    }
  }

  async getEssProfile(idPegawai: number) {
    const pegawai = await this.prisma.pegawaiRef.findUnique({
      where: { idPegawai },
      include: {
        kartuKeluarga: { where: { statusAktif: true } },
        dataPasangan: true,
        dataAnak: { orderBy: { anakKe: 'asc' } },
        dokumenPendukung: { orderBy: { tanggalUnggah: 'desc' } },
        pengajuanVerifikasi: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!pegawai) {
      throw new NotFoundException('Data pegawai tidak ditemukan.');
    }

    const visibleSpouses =
      pegawai.jenisKelamin === Gender.L ? pegawai.dataPasangan : [];

    return {
      ...pegawai,
      kartuKeluarga: pegawai.kartuKeluarga.map((kk) =>
        this.decorateKartuKeluarga(kk, pegawai.namaPegawai),
      ),
      dataPasangan: visibleSpouses.map((p) => ({
        ...p,
        display_status: this.getVerificationDisplay(p.statusVerifikasi),
      })),
      dataAnak: pegawai.dataAnak.map((a) => ({
        ...a,
        display_status: this.getVerificationDisplay(a.statusVerifikasi),
      })),
    };
  }

  async upsertKk(idPegawai: number, dto: UpsertKkDto) {
    const tanggalTerbitKk = this.assertNotFutureDate(
      dto.tanggal_terbit_kk,
      'tanggal_terbit_kk',
      'Tanggal terbit KK',
    );

    const pegawai = await this.prisma.pegawaiRef.findUnique({
      where: { idPegawai },
      select: { idPegawai: true, namaPegawai: true },
    });
    if (!pegawai) {
      throw new NotFoundException('Data pegawai tidak ditemukan.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.kartuKeluarga.updateMany({
        where: { idPegawai, statusAktif: true },
        data: { statusAktif: false },
      });

      return tx.kartuKeluarga.create({
        data: {
          idPegawai,
          noKk: dto.no_kk,
          alamatKk: dto.alamat_kk,
          kelurahanKecamatan: dto.kelurahan_kecamatan,
          kotaProvinsi: dto.kota_provinsi,
          tanggalTerbitKk,
          statusAktif: true,
          statusVerifikasi: StatusVerifikasi.Draft,
        },
      });
    });

    return this.decorateKartuKeluarga(created, pegawai.namaPegawai);
  }

  async addSpouse(idPegawai: number, dto: CreateSpouseDto) {
    const tanggalMenikah = this.assertNotFutureDate(
      dto.tanggal_menikah,
      'tanggal_menikah',
      'Tanggal menikah',
    );

    const [pegawai, activeKk] = await Promise.all([
      this.prisma.pegawaiRef.findUnique({ where: { idPegawai } }),
      this.prisma.kartuKeluarga.findFirst({ where: { idPegawai, statusAktif: true } }),
    ]);
    if (!pegawai) {
      throw new NotFoundException('Data pegawai tidak ditemukan.');
    }
    if (!activeKk) {
      throw new BadRequestException('Kartu Keluarga aktif wajib diisi sebelum menambah pasangan.');
    }

    this.assertSpouseEligibleForEmployee(
      pegawai.jenisKelamin,
      dto.status_hubungan,
      dto.jenis_kelamin,
    );
    await this.assertNikUniqueAcrossTables(dto.nik_pasangan, 'nik_pasangan');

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
        tanggalMenikah,
        statusPerkawinan: StatusPerkawinanPasangan.MenikahAktif,
        statusVerifikasi: StatusVerifikasi.Draft,
      },
    });
  }

  async addChild(idPegawai: number, dto: CreateChildDto) {
    const tanggalLahir = this.assertNotFutureDate(
      dto.tanggal_lahir,
      'tanggal_lahir',
      'Tanggal lahir anak',
    );

    const activeKk = await this.prisma.kartuKeluarga.findFirst({
      where: { idPegawai, statusAktif: true },
    });
    if (!activeKk) {
      throw new BadRequestException('Kartu Keluarga aktif wajib diisi sebelum menambah anak.');
    }

    await this.assertNikUniqueAcrossTables(dto.nik_anak, 'nik_anak');

    return this.prisma.dataAnak.create({
      data: {
        idPegawai,
        idKk: activeKk.idKk,
        nikAnak: dto.nik_anak,
        namaLengkap: dto.nama_lengkap,
        jenisKelamin: dto.jenis_kelamin,
        anakKe: dto.anak_ke,
        tempatLahir: dto.tempat_lahir,
        tanggalLahir,
        golonganDarah: dto.golongan_darah,
        statusAnak: dto.status_anak,
        noAktaLahir: dto.no_akta_lahir,
        statusPendidikan: dto.status_pendidikan,
        statusVerifikasi: StatusVerifikasi.Draft,
      },
    });
  }

  async updateSpouse(idPegawai: number, idPasangan: number, dto: UpdateSpouseDto) {
    const [spouse, pegawai] = await Promise.all([
      this.prisma.dataPasangan.findUnique({ where: { idPasangan } }),
      this.prisma.pegawaiRef.findUnique({ where: { idPegawai } }),
    ]);
    if (!spouse) {
      throw new NotFoundException('Data pasangan tidak ditemukan.');
    }
    if (!pegawai) {
      throw new NotFoundException('Data pegawai tidak ditemukan.');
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

    const nextTanggalMenikah =
      dto.tanggal_menikah !== undefined
        ? this.assertNotFutureDate(dto.tanggal_menikah, 'tanggal_menikah', 'Tanggal menikah')
        : undefined;

    this.assertSpouseEligibleForEmployee(
      pegawai.jenisKelamin,
      dto.status_hubungan ?? spouse.statusHubungan,
      dto.jenis_kelamin ?? spouse.jenisKelamin,
    );

    if (dto.nik_pasangan !== undefined) {
      await this.assertNikUniqueAcrossTables(dto.nik_pasangan, 'nik_pasangan', {
        spouseId: idPasangan,
      });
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
        ...(nextTanggalMenikah !== undefined && { tanggalMenikah: nextTanggalMenikah }),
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

    const nextTanggalLahir =
      dto.tanggal_lahir !== undefined
        ? this.assertNotFutureDate(dto.tanggal_lahir, 'tanggal_lahir', 'Tanggal lahir anak')
        : undefined;

    if (dto.nik_anak !== undefined) {
      await this.assertNikUniqueAcrossTables(dto.nik_anak, 'nik_anak', { childId: idAnak });
    }

    return this.prisma.dataAnak.update({
      where: { idAnak },
      data: {
        ...(dto.nik_anak !== undefined && { nikAnak: dto.nik_anak }),
        ...(dto.nama_lengkap !== undefined && { namaLengkap: dto.nama_lengkap }),
        ...(dto.jenis_kelamin !== undefined && { jenisKelamin: dto.jenis_kelamin }),
        ...(dto.anak_ke !== undefined && { anakKe: dto.anak_ke }),
        ...(dto.tempat_lahir !== undefined && { tempatLahir: dto.tempat_lahir }),
        ...(nextTanggalLahir !== undefined && { tanggalLahir: nextTanggalLahir }),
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
      await tx.dokumenPendukung.updateMany({
        where: { idPegawai, statusValidasi: StatusValidasiDokumen.Revisi },
        data: { statusValidasi: StatusValidasiDokumen.Menunggu, catatanRevisi: null },
      });

      const [draftSpouses, draftChildren, availableDocs, existingPending] = await Promise.all([
        tx.dataPasangan.findMany({
          where: {
            idPegawai,
            statusVerifikasi: { in: [StatusVerifikasi.Draft, StatusVerifikasi.PerluRevisi] },
          },
        }),
        tx.dataAnak.findMany({
          where: {
            idPegawai,
            statusVerifikasi: { in: [StatusVerifikasi.Draft, StatusVerifikasi.PerluRevisi] },
          },
        }),
        tx.dokumenPendukung.findMany({
          where: {
            idPegawai,
            statusValidasi: { in: [StatusValidasiDokumen.Menunggu, StatusValidasiDokumen.Valid] },
          },
          orderBy: { tanggalUnggah: 'desc' },
        }),
        tx.pengajuanVerifikasi.findMany({
          where: {
            idPegawai,
            statusPengajuan: StatusPengajuanVerifikasi.MENUNGGU,
          },
        }),
      ]);

      const pendingKeys = new Set(
        existingPending.map((p) => `${p.tipeEntitas}:${p.idEntitasTerkait}:${p.idDokumen ?? 'none'}`),
      );

      const submissionsToCreate: Array<{
        tipeEntitas: TipeEntitasVerifikasi;
        idEntitasTerkait: number;
        idDokumen: number;
      }> = [];

      const findDocForEntity = (
        tipe: TipeEntitasVerifikasi,
        entityId: number,
        allowedTypes: JenisDokumen[],
        nomorHint: string,
        singleCandidate: boolean,
      ) => {
        const directMatch = availableDocs.find(
          (d) =>
            d.tipeEntitas === tipe &&
            d.idEntitasTerkait === entityId &&
            d.statusValidasi === StatusValidasiDokumen.Menunggu,
        );
        if (directMatch) return directMatch;

        const nomorMatch = availableDocs.find(
          (d) =>
            allowedTypes.includes(d.jenisDokumen as JenisDokumen) &&
            d.nomorDokumen === nomorHint &&
            d.statusValidasi === StatusValidasiDokumen.Menunggu,
        );
        if (nomorMatch) return nomorMatch;

        if (singleCandidate) {
          const singleTypeMatch = availableDocs.find(
            (d) =>
              allowedTypes.includes(d.jenisDokumen as JenisDokumen) &&
              d.statusValidasi === StatusValidasiDokumen.Menunggu &&
              (!d.idEntitasTerkait || d.idEntitasTerkait === entityId),
          );
          if (singleTypeMatch) return singleTypeMatch;
        }

        // Fallback ke dokumen Valid jika revisi hanya mengubah data teks (atau dokumen KK sudah Valid)
        return availableDocs.find(
          (d) =>
            (d.tipeEntitas === tipe && d.idEntitasTerkait === entityId) ||
            (allowedTypes.includes(d.jenisDokumen as JenisDokumen) && d.nomorDokumen === nomorHint),
        );
      };

      const kkNeedsVerification =
        activeKk.statusVerifikasi === StatusVerifikasi.Draft ||
        activeKk.statusVerifikasi === StatusVerifikasi.PerluRevisi;

      if (kkNeedsVerification) {
        const kkDoc = findDocForEntity(
          TipeEntitasVerifikasi.KK,
          activeKk.idKk,
          [JenisDokumen.KK],
          activeKk.noKk,
          true,
        );
        if (!kkDoc) {
          throw new BadRequestException(
            'Unggah pindaian Kartu Keluarga (KK) terlebih dahulu sebelum mengirim pengajuan KK ke HRD.',
          );
        }
        const key = `${TipeEntitasVerifikasi.KK}:${activeKk.idKk}:${kkDoc.idDokumen}`;
        if (!pendingKeys.has(key)) {
          submissionsToCreate.push({
            tipeEntitas: TipeEntitasVerifikasi.KK,
            idEntitasTerkait: activeKk.idKk,
            idDokumen: kkDoc.idDokumen,
          });
          pendingKeys.add(key);
        }
      }

      for (const spouse of draftSpouses) {
        const doc = findDocForEntity(
          TipeEntitasVerifikasi.PASANGAN,
          spouse.idPasangan,
          [JenisDokumen.BUKU_NIKAH, JenisDokumen.KK],
          spouse.noBukuNikah,
          draftSpouses.length === 1,
        );
        if (!doc) {
          throw new BadRequestException(
            `Data pasangan "${spouse.namaLengkap}" belum memiliki dokumen pendukung (Buku Nikah/KK). Unggah dokumen terlebih dahulu.`,
          );
        }
        const key = `${TipeEntitasVerifikasi.PASANGAN}:${spouse.idPasangan}:${doc.idDokumen}`;
        if (!pendingKeys.has(key)) {
          submissionsToCreate.push({
            tipeEntitas: TipeEntitasVerifikasi.PASANGAN,
            idEntitasTerkait: spouse.idPasangan,
            idDokumen: doc.idDokumen,
          });
          pendingKeys.add(key);
        }
      }

      for (const child of draftChildren) {
        const allowed =
          child.statusAnak === StatusAnak.Angkat
            ? [JenisDokumen.AKTA_ANGKAT, JenisDokumen.AKTA_LAHIR, JenisDokumen.KK]
            : [JenisDokumen.AKTA_LAHIR, JenisDokumen.AKTA_ANGKAT, JenisDokumen.KK];
        const doc = findDocForEntity(
          TipeEntitasVerifikasi.ANAK,
          child.idAnak,
          allowed,
          child.noAktaLahir,
          draftChildren.length === 1,
        );
        if (!doc) {
          throw new BadRequestException(
            `Data anak "${child.namaLengkap}" belum memiliki dokumen pendukung (Akta Lahir/Akta Angkat/KK). Unggah dokumen terlebih dahulu.`,
          );
        }
        const key = `${TipeEntitasVerifikasi.ANAK}:${child.idAnak}:${doc.idDokumen}`;
        if (!pendingKeys.has(key)) {
          submissionsToCreate.push({
            tipeEntitas: TipeEntitasVerifikasi.ANAK,
            idEntitasTerkait: child.idAnak,
            idDokumen: doc.idDokumen,
          });
          pendingKeys.add(key);
        }
      }

      // Dokumen baru berstatus Menunggu yang belum tertaut ke pengajuan manapun (mis. unggahan terpisah untuk KK/entitas)
      const referencedDocIds = new Set([
        ...existingPending.map((p) => p.idDokumen).filter((id): id is number => id !== null),
        ...submissionsToCreate.map((s) => s.idDokumen),
      ]);

      for (const doc of availableDocs) {
        if (
          doc.statusValidasi === StatusValidasiDokumen.Menunggu &&
          !referencedDocIds.has(doc.idDokumen)
        ) {
          const tipe =
            (doc.tipeEntitas as TipeEntitasVerifikasi | null) ?? TipeEntitasVerifikasi.KK;
          const entityId = doc.idEntitasTerkait ?? activeKk.idKk;
          const key = `${tipe}:${entityId}:${doc.idDokumen}`;
          if (!pendingKeys.has(key)) {
            submissionsToCreate.push({
              tipeEntitas: tipe,
              idEntitasTerkait: entityId,
              idDokumen: doc.idDokumen,
            });
            pendingKeys.add(key);
          }
        }
      }

      if (submissionsToCreate.length === 0) {
        throw new BadRequestException(
          'Tidak ada data pengajuan atau dokumen baru yang siap diajukan untuk verifikasi.',
        );
      }

      await tx.kartuKeluarga.updateMany({
        where: { idPegawai, statusAktif: true, statusVerifikasi: StatusVerifikasi.PerluRevisi },
        data: { statusVerifikasi: StatusVerifikasi.Draft },
      });

      await tx.dataPasangan.updateMany({
        where: { idPegawai, statusVerifikasi: StatusVerifikasi.PerluRevisi },
        data: { statusVerifikasi: StatusVerifikasi.Draft },
      });

      await tx.dataAnak.updateMany({
        where: { idPegawai, statusVerifikasi: StatusVerifikasi.PerluRevisi },
        data: { statusVerifikasi: StatusVerifikasi.Draft },
      });

      await tx.pengajuanVerifikasi.createMany({
        data: submissionsToCreate.map((item) => ({
          idPegawai,
          jenisPengajuan: JenisPengajuanVerifikasi.DATA_KELUARGA,
          tipeEntitas: item.tipeEntitas,
          idEntitasTerkait: item.idEntitasTerkait,
          idDokumen: item.idDokumen,
          statusPengajuan: StatusPengajuanVerifikasi.MENUNGGU,
        })),
      });

      return {
        status: 'submitted',
        message: 'Pengajuan data keluarga berhasil dikirim ke antrean verifikasi HRD.',
        submitted_count: submissionsToCreate.length,
        pending_spouses: draftSpouses.length,
        pending_children: draftChildren.length,
        pending_documents: availableDocs.filter(
          (d) => d.statusValidasi === StatusValidasiDokumen.Menunggu,
        ).length,
      };
    });
  }

  async reportEvent(idPegawai: number, dto: ReportEventDto) {
    if (dto.tipe_entitas === 'PASANGAN') {
      if (dto.jenis_peristiwa === JenisPeristiwa.LAHIR) {
        throw new BadRequestException('Peristiwa LAHIR hanya berlaku untuk entitas ANAK.');
      }
      const pegawai = await this.prisma.pegawaiRef.findUnique({
        where: { idPegawai },
        select: { jenisKelamin: true },
      });
      if (!pegawai) {
        throw new NotFoundException('Data pegawai tidak ditemukan.');
      }
      if (pegawai.jenisKelamin !== Gender.L) {
        throw new BadRequestException(
          'Pegawai perempuan tidak memiliki data pasangan/suami yang dapat dilaporkan.',
        );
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

    if (dto.id_dokumen !== undefined) {
      const doc = await this.prisma.dokumenPendukung.findUnique({
        where: { idDokumen: dto.id_dokumen },
      });
      if (!doc) {
        throw new NotFoundException('Dokumen pendukung peristiwa tidak ditemukan.');
      }
      if (doc.idPegawai !== idPegawai) {
        throw new ForbiddenException('Anda tidak berhak menautkan dokumen pegawai lain.');
      }
    }

    return this.prisma.pengajuanVerifikasi.create({
      data: {
        idPegawai,
        jenisPengajuan: JenisPengajuanVerifikasi.PERISTIWA,
        tipeEntitas: dto.tipe_entitas,
        idEntitasTerkait: dto.id_entitas,
        idDokumen: dto.id_dokumen ?? null,
        jenisPeristiwa: dto.jenis_peristiwa,
        tanggalEfektif: parseIsoDateOnlyUtc(dto.tanggal_efektif),
        keterangan: dto.keterangan ?? 'Pelaporan peristiwa oleh pegawai melalui ESS',
        statusPengajuan: StatusPengajuanVerifikasi.MENUNGGU,
      },
    });
  }

  async getHrdDashboard() {
    const pendingWhere = {
      statusNikahAwal: 'Belum Terdata',
      kartuKeluarga: {
        none: { statusAktif: true, statusVerifikasi: StatusVerifikasi.Terverifikasi },
      },
    };

    const [
      totalPegawai,
      kkTerverifikasi,
      pasanganTerverifikasi,
      anakTerverifikasi,
      antreanVerifikasi,
      pendingNewEmployeesTotal,
      pendingNewEmployees,
      recentAudit,
    ] = await Promise.all([
      this.prisma.pegawaiRef.count(),
      this.prisma.kartuKeluarga.count({
        where: { statusAktif: true, statusVerifikasi: StatusVerifikasi.Terverifikasi },
      }),
      this.prisma.dataPasangan.count({
        where: {
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          pegawai: { jenisKelamin: Gender.L },
        },
      }),
      this.prisma.dataAnak.count({
        where: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
      }),
      this.prisma.pengajuanVerifikasi.count({
        where: { statusPengajuan: StatusPengajuanVerifikasi.MENUNGGU },
      }),
      this.prisma.pegawaiRef.count({ where: pendingWhere }),
      this.prisma.pegawaiRef.findMany({
        where: pendingWhere,
        orderBy: { tanggalMasuk: 'desc' },
        take: 10,
      }),
      this.prisma.riwayatPerubahanKeluarga.findMany({
        orderBy: { waktuCatat: 'desc' },
        take: 10,
        include: { pegawai: { select: { nip: true, namaPegawai: true } } },
      }),
    ]);

    return {
      kpi: {
        total_pegawai: totalPegawai,
        kk_terverifikasi: kkTerverifikasi,
        pasangan_terverifikasi: pasanganTerverifikasi,
        anak_terverifikasi: anakTerverifikasi,
        antrean_verifikasi: antreanVerifikasi,
      },
      pending_new_employees_total: pendingNewEmployeesTotal,
      pending_new_employees: pendingNewEmployees,
      recent_activities: recentAudit,
    };
  }

  async getVerificationQueue() {
    const queue = await this.prisma.pengajuanVerifikasi.findMany({
      where: { statusPengajuan: StatusPengajuanVerifikasi.MENUNGGU },
      include: {
        dokumen: true,
        pegawai: {
          include: {
            kartuKeluarga: { where: { statusAktif: true } },
            dataPasangan: true,
            dataAnak: { orderBy: { anakKe: 'asc' } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return queue.map((item) => ({
      idPengajuan: item.idPengajuan,
      idDokumen: item.dokumen?.idDokumen ?? null,
      idPegawai: item.idPegawai,
      jenisPengajuan: item.jenisPengajuan,
      tipeEntitas: item.tipeEntitas,
      idEntitasTerkait: item.idEntitasTerkait,
      jenisPeristiwa: item.jenisPeristiwa,
      tanggalEfektif: item.tanggalEfektif,
      keterangan: item.keterangan,
      statusPengajuan: item.statusPengajuan,
      jenisDokumen: item.dokumen?.jenisDokumen ?? `PERISTIWA_${item.jenisPeristiwa ?? 'KELUARGA'}`,
      nomorDokumen: item.dokumen?.nomorDokumen ?? `#${item.idPengajuan}`,
      mimeType: item.dokumen?.mimeType ?? null,
      statusValidasi: item.dokumen?.statusValidasi ?? item.statusPengajuan,
      tanggalUnggah: item.dokumen?.tanggalUnggah ?? item.createdAt,
      createdAt: item.createdAt,
      pegawai: {
        ...item.pegawai,
        kartuKeluarga: item.pegawai.kartuKeluarga.map((kk) =>
          this.decorateKartuKeluarga(kk, item.pegawai.namaPegawai),
        ),
        dataPasangan:
          item.pegawai.jenisKelamin === Gender.L ? item.pegawai.dataPasangan : [],
      },
    }));
  }

  private async recordAuditTx(
    tx: Prisma.TransactionClient,
    data: {
      idPegawai: number;
      tipeEntitas: string;
      idEntitasTerkait: number;
      jenisPeristiwa: string;
      tanggalEfektif: Date;
      statusSebelum: string;
      statusSesudah: string;
      keterangan?: string;
    },
  ): Promise<void> {
    await tx.riwayatPerubahanKeluarga.create({
      data: {
        idPegawai: data.idPegawai,
        tipeEntitas: data.tipeEntitas,
        idEntitasTerkait: data.idEntitasTerkait,
        jenisPeristiwa: data.jenisPeristiwa,
        tanggalEfektif: data.tanggalEfektif,
        statusSebelum: data.statusSebelum,
        statusSesudah: data.statusSesudah,
        keterangan: data.keterangan,
      },
    });
  }

  /**
   * Menerapkan peristiwa yang sudah disetujui HRD dan tanggal_efektif-nya sudah tercapai.
   * Dipisahkan dari kalkulasi tunjangan: hanya memperbarui status data keluarga dan audit trail.
   */
  private async applyDueApprovedEventsTx(
    tx: Prisma.TransactionClient,
    idPegawai: number,
    evalDateWib: Date,
  ): Promise<void> {
    const dueEvents = await tx.pengajuanVerifikasi.findMany({
      where: {
        idPegawai,
        jenisPengajuan: JenisPengajuanVerifikasi.PERISTIWA,
        statusPengajuan: StatusPengajuanVerifikasi.DISETUJUI,
        appliedAt: null,
        tanggalEfektif: { lte: evalDateWib },
      },
      orderBy: [{ tanggalEfektif: 'asc' }, { idPengajuan: 'asc' }],
    });

    for (const event of dueEvents) {
      if (!event.jenisPeristiwa || !event.tanggalEfektif) {
        continue;
      }

      let statusSebelum = 'TERVERIFIKASI';
      let statusSesudah = 'DITERAPKAN';

      if (event.tipeEntitas === 'PASANGAN') {
        const spouse = await tx.dataPasangan.findFirst({
          where: { idPasangan: event.idEntitasTerkait, idPegawai: event.idPegawai },
        });
        if (spouse) {
          statusSebelum = `${spouse.statusPerkawinan}/${spouse.statusHidup}`;
          if (event.jenisPeristiwa === JenisPeristiwa.CERAI) {
            await tx.dataPasangan.update({
              where: { idPasangan: spouse.idPasangan },
              data: {
                statusPerkawinan: StatusPerkawinanPasangan.CeraiHidup,
                tanggalBerakhir: event.tanggalEfektif,
              },
            });
            statusSesudah = `${StatusPerkawinanPasangan.CeraiHidup}/${spouse.statusHidup}`;
          } else if (event.jenisPeristiwa === JenisPeristiwa.WAFAT) {
            await tx.dataPasangan.update({
              where: { idPasangan: spouse.idPasangan },
              data: {
                statusHidup: StatusHidup.Wafat,
                statusPerkawinan: StatusPerkawinanPasangan.CeraiMati,
                tanggalBerakhir: event.tanggalEfektif,
              },
            });
            statusSesudah = `${StatusPerkawinanPasangan.CeraiMati}/${StatusHidup.Wafat}`;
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
            statusSesudah = `${StatusPerkawinanPasangan.MenikahAktif}/${StatusHidup.Hidup}`;
          }
        }
      } else if (event.tipeEntitas === 'ANAK') {
        const child = await tx.dataAnak.findFirst({
          where: { idAnak: event.idEntitasTerkait, idPegawai: event.idPegawai },
        });
        if (child) {
          statusSebelum = `${child.statusPernikahan}/${child.statusHidup}`;
          if (event.jenisPeristiwa === JenisPeristiwa.MENIKAH) {
            await tx.dataAnak.update({
              where: { idAnak: child.idAnak },
              data: { statusPernikahan: StatusPernikahanAnak.Menikah },
            });
            statusSesudah = `${StatusPernikahanAnak.Menikah}/${child.statusHidup}`;
          } else if (event.jenisPeristiwa === JenisPeristiwa.WAFAT) {
            await tx.dataAnak.update({
              where: { idAnak: child.idAnak },
              data: { statusHidup: StatusHidup.Wafat },
            });
            statusSesudah = `${child.statusPernikahan}/${StatusHidup.Wafat}`;
          } else if (event.jenisPeristiwa === JenisPeristiwa.LAHIR) {
            await tx.dataAnak.update({
              where: { idAnak: child.idAnak },
              data: {
                statusHidup: StatusHidup.Hidup,
                statusPernikahan: StatusPernikahanAnak.BelumMenikah,
                statusVerifikasi: StatusVerifikasi.Terverifikasi,
              },
            });
            statusSesudah = `${StatusPernikahanAnak.BelumMenikah}/${StatusHidup.Hidup}`;
          }
        }
      }

      await tx.pengajuanVerifikasi.update({
        where: { idPengajuan: event.idPengajuan },
        data: { appliedAt: new Date() },
      });

      await this.recordAuditTx(tx, {
        idPegawai: event.idPegawai,
        tipeEntitas: event.tipeEntitas,
        idEntitasTerkait: event.idEntitasTerkait,
        jenisPeristiwa: event.jenisPeristiwa,
        tanggalEfektif: event.tanggalEfektif,
        statusSebelum,
        statusSesudah,
        keterangan: `Peristiwa ${event.jenisPeristiwa} (efektif ${event.tanggalEfektif.toISOString().slice(0, 10)}) diterapkan setelah persetujuan ${event.diverifikasiOleh ?? 'HRD'}`,
      });
    }
  }

  @Cron('5 0 * * *', { timeZone: 'Asia/Jakarta' })
  async applyScheduledEventsCron(): Promise<number> {
    const todayWib = toWibCalendarDate(new Date());
    const due = await this.prisma.pengajuanVerifikasi.findMany({
      where: {
        jenisPengajuan: JenisPengajuanVerifikasi.PERISTIWA,
        statusPengajuan: StatusPengajuanVerifikasi.DISETUJUI,
        appliedAt: null,
        tanggalEfektif: { lte: todayWib },
      },
      select: { idPegawai: true },
      distinct: ['idPegawai'],
    });

    for (const item of due) {
      await this.prisma.$transaction((tx) =>
        this.applyDueApprovedEventsTx(tx, item.idPegawai, todayWib),
      );
    }

    if (due.length > 0) {
      this.logger.log(`Menerapkan peristiwa keluarga terjadwal untuk ${due.length} pegawai.`);
    }
    return due.length;
  }

  async approveVerification(idPengajuan: number, verifierUsername: string) {
    const todayWib = toWibCalendarDate(new Date());

    return this.prisma.$transaction(async (tx) => {
      const pengajuan = await tx.pengajuanVerifikasi.findUnique({
        where: { idPengajuan },
        include: {
          pegawai: {
            include: { userAuth: { select: { idUser: true } } },
          },
        },
      });

      if (!pengajuan) {
        throw new NotFoundException('Pengajuan verifikasi tidak ditemukan.');
      }

      if (pengajuan.statusPengajuan !== StatusPengajuanVerifikasi.MENUNGGU) {
        throw new BadRequestException(
          `Pengajuan verifikasi #${idPengajuan} sudah berstatus ${pengajuan.statusPengajuan} dan tidak dapat diproses ulang.`,
        );
      }

      const now = new Date();
      await tx.pengajuanVerifikasi.update({
        where: { idPengajuan },
        data: {
          statusPengajuan: StatusPengajuanVerifikasi.DISETUJUI,
          diverifikasiOleh: verifierUsername,
          tanggalVerifikasi: now,
        },
      });

      if (pengajuan.idDokumen !== null) {
        await tx.dokumenPendukung.update({
          where: { idDokumen: pengajuan.idDokumen },
          data: {
            statusValidasi: StatusValidasiDokumen.Valid,
            catatanRevisi: null,
            diverifikasiOleh: verifierUsername,
            tanggalVerifikasi: now,
          },
        });
      }

      if (pengajuan.jenisPengajuan === JenisPengajuanVerifikasi.DATA_KELUARGA) {
        if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.KK) {
          const before = await tx.kartuKeluarga.findFirst({
            where: { idKk: pengajuan.idEntitasTerkait, idPegawai: pengajuan.idPegawai },
            select: { statusVerifikasi: true },
          });
          const updated = await tx.kartuKeluarga.updateMany({
            where: { idKk: pengajuan.idEntitasTerkait, idPegawai: pengajuan.idPegawai },
            data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
          });
          if (updated.count > 0) {
            await this.recordAuditTx(tx, {
              idPegawai: pengajuan.idPegawai,
              tipeEntitas: TipeEntitasVerifikasi.KK,
              idEntitasTerkait: pengajuan.idEntitasTerkait,
              jenisPeristiwa: JenisPeristiwa.VERIFIKASI,
              tanggalEfektif: todayWib,
              statusSebelum: before?.statusVerifikasi ?? StatusVerifikasi.Draft,
              statusSesudah: StatusVerifikasi.Terverifikasi,
              keterangan: `Verifikasi Kartu Keluarga oleh ${verifierUsername}`,
            });
          }
        } else if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.PASANGAN) {
          const before = await tx.dataPasangan.findFirst({
            where: { idPasangan: pengajuan.idEntitasTerkait, idPegawai: pengajuan.idPegawai },
            select: { statusVerifikasi: true },
          });
          const updated = await tx.dataPasangan.updateMany({
            where: { idPasangan: pengajuan.idEntitasTerkait, idPegawai: pengajuan.idPegawai },
            data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
          });
          if (updated.count > 0) {
            await this.recordAuditTx(tx, {
              idPegawai: pengajuan.idPegawai,
              tipeEntitas: TipeEntitasVerifikasi.PASANGAN,
              idEntitasTerkait: pengajuan.idEntitasTerkait,
              jenisPeristiwa: JenisPeristiwa.VERIFIKASI,
              tanggalEfektif: todayWib,
              statusSebelum: before?.statusVerifikasi ?? StatusVerifikasi.Draft,
              statusSesudah: StatusVerifikasi.Terverifikasi,
              keterangan: `Verifikasi data istri oleh ${verifierUsername}`,
            });
          }
        } else if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.ANAK) {
          const before = await tx.dataAnak.findFirst({
            where: { idAnak: pengajuan.idEntitasTerkait, idPegawai: pengajuan.idPegawai },
            select: { statusVerifikasi: true },
          });
          const updated = await tx.dataAnak.updateMany({
            where: { idAnak: pengajuan.idEntitasTerkait, idPegawai: pengajuan.idPegawai },
            data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
          });
          if (updated.count > 0) {
            await this.recordAuditTx(tx, {
              idPegawai: pengajuan.idPegawai,
              tipeEntitas: TipeEntitasVerifikasi.ANAK,
              idEntitasTerkait: pengajuan.idEntitasTerkait,
              jenisPeristiwa: JenisPeristiwa.VERIFIKASI,
              tanggalEfektif: todayWib,
              statusSebelum: before?.statusVerifikasi ?? StatusVerifikasi.Draft,
              statusSesudah: StatusVerifikasi.Terverifikasi,
              keterangan: `Verifikasi data anak oleh ${verifierUsername}`,
            });
          }
        }
      }

      // Terapkan peristiwa yang sudah jatuh tempo (termasuk yang baru disetujui hari ini).
      await this.applyDueApprovedEventsTx(tx, pengajuan.idPegawai, todayWib);

      const isScheduledFutureEvent =
        pengajuan.jenisPengajuan === JenisPengajuanVerifikasi.PERISTIWA &&
        pengajuan.tanggalEfektif !== null &&
        pengajuan.tanggalEfektif.getTime() > todayWib.getTime();

      if (pengajuan.pegawai.userAuth?.idUser) {
        await tx.notifikasi.create({
          data: {
            idUser: pengajuan.pegawai.userAuth.idUser,
            judul: isScheduledFutureEvent
              ? 'Peristiwa Disetujui (Terjadwal)'
              : 'Pengajuan Keluarga Disetujui HRD',
            pesan: isScheduledFutureEvent
              ? `Pengajuan peristiwa ${pengajuan.jenisPeristiwa} disetujui oleh ${verifierUsername} dan akan berlaku efektif pada ${pengajuan.tanggalEfektif?.toISOString().slice(0, 10)}.`
              : `Pengajuan ${pengajuan.tipeEntitas} #${pengajuan.idEntitasTerkait} telah diverifikasi oleh ${verifierUsername}.`,
            kategori: 'VERIFIKASI',
          },
        });
      }

      return {
        status: 'approved',
        id_pengajuan: idPengajuan,
        id_dokumen: pengajuan.idDokumen,
        scheduled_effective_date: isScheduledFutureEvent
          ? pengajuan.tanggalEfektif?.toISOString().slice(0, 10)
          : null,
      };
    });
  }

  async rejectVerification(
    idPengajuan: number,
    verifierUsername: string,
    catatanRevisi: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const pengajuan = await tx.pengajuanVerifikasi.findUnique({
        where: { idPengajuan },
        include: {
          pegawai: {
            include: { userAuth: { select: { idUser: true } } },
          },
        },
      });
      if (!pengajuan) {
        throw new NotFoundException('Pengajuan verifikasi tidak ditemukan.');
      }

      if (pengajuan.statusPengajuan !== StatusPengajuanVerifikasi.MENUNGGU) {
        throw new BadRequestException(
          `Pengajuan verifikasi #${idPengajuan} sudah berstatus ${pengajuan.statusPengajuan} dan tidak dapat ditolak.`,
        );
      }

      const now = new Date();
      const updated = await tx.pengajuanVerifikasi.update({
        where: { idPengajuan },
        data: {
          statusPengajuan: StatusPengajuanVerifikasi.DITOLAK,
          catatanRevisi,
          diverifikasiOleh: verifierUsername,
          tanggalVerifikasi: now,
        },
      });

      if (pengajuan.idDokumen !== null) {
        await tx.dokumenPendukung.update({
          where: { idDokumen: pengajuan.idDokumen },
          data: {
            statusValidasi: StatusValidasiDokumen.Revisi,
            catatanRevisi,
            diverifikasiOleh: verifierUsername,
            tanggalVerifikasi: now,
          },
        });
      }

      if (pengajuan.jenisPengajuan === JenisPengajuanVerifikasi.DATA_KELUARGA) {
        if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.KK) {
          await tx.kartuKeluarga.updateMany({
            where: {
              idKk: pengajuan.idEntitasTerkait,
              idPegawai: pengajuan.idPegawai,
              statusVerifikasi: StatusVerifikasi.Draft,
            },
            data: { statusVerifikasi: StatusVerifikasi.PerluRevisi },
          });
        } else if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.PASANGAN) {
          await tx.dataPasangan.updateMany({
            where: {
              idPasangan: pengajuan.idEntitasTerkait,
              idPegawai: pengajuan.idPegawai,
              statusVerifikasi: StatusVerifikasi.Draft,
            },
            data: { statusVerifikasi: StatusVerifikasi.PerluRevisi },
          });
        } else if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.ANAK) {
          await tx.dataAnak.updateMany({
            where: {
              idAnak: pengajuan.idEntitasTerkait,
              idPegawai: pengajuan.idPegawai,
              statusVerifikasi: StatusVerifikasi.Draft,
            },
            data: { statusVerifikasi: StatusVerifikasi.PerluRevisi },
          });
        }
      }

      if (pengajuan.pegawai.userAuth?.idUser) {
        await tx.notifikasi.create({
          data: {
            idUser: pengajuan.pegawai.userAuth.idUser,
            judul: 'Pengajuan Memerlukan Revisi',
            pesan: `Pengajuan ${pengajuan.tipeEntitas} dikembalikan oleh ${verifierUsername}: ${catatanRevisi}`,
            kategori: 'REVISI',
          },
        });
      }

      return updated;
    });
  }

  async correctEmployeeInitialData(
    idPegawai: number,
    dto: CorrectEmployeeInitialDataDto,
    hrdUsername: string,
  ) {
    if (!dto.status_nikah_awal && !dto.divisi && !dto.jabatan) {
      throw new BadRequestException(
        'Minimal satu field koreksi (status_nikah_awal, divisi, atau jabatan) wajib diisi.',
      );
    }

    const todayWib = toWibCalendarDate(new Date());

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.pegawaiRef.findUnique({ where: { idPegawai } });
      if (!existing) {
        throw new NotFoundException('Data pegawai tidak ditemukan.');
      }

      const updated = await tx.pegawaiRef.update({
        where: { idPegawai },
        data: {
          ...(dto.status_nikah_awal !== undefined && {
            statusNikahAwal: dto.status_nikah_awal,
          }),
          ...(dto.divisi !== undefined && { divisi: dto.divisi }),
          ...(dto.jabatan !== undefined && { jabatan: dto.jabatan }),
        },
      });

      await this.recordAuditTx(tx, {
        idPegawai,
        tipeEntitas: 'PEGAWAI',
        idEntitasTerkait: idPegawai,
        jenisPeristiwa: JenisPeristiwa.KOREKSI_HRD,
        tanggalEfektif: todayWib,
        statusSebelum: existing.statusNikahAwal,
        statusSesudah: updated.statusNikahAwal,
        keterangan: `Koreksi data awal oleh ${hrdUsername}: ${dto.catatan}`,
      });

      return { pegawai: updated };
    });
  }
}

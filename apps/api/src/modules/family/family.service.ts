import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Gender,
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
  buildEssEligibilitySummary,
  isWithinH90Window,
} from '../eligibility/eligibility.pure';
import { EligibilityService } from '../eligibility/eligibility.service';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
  ) {}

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

  private assertSpouseGenderConsistency(
    employeeGender: string,
    statusHubungan: string,
    spouseGender: string,
  ): void {
    if (statusHubungan === 'Istri') {
      if (employeeGender !== Gender.L) {
        throw new BadRequestException({
          message: 'Pegawai wanita tidak dapat mendaftarkan hubungan Istri.',
          details: [{ field: 'status_hubungan', issue: 'Harus Suami untuk pegawai wanita' }],
        });
      }
      if (spouseGender !== Gender.P) {
        throw new BadRequestException({
          message: 'Pasangan dengan hubungan Istri wajib berjenis kelamin Perempuan (P).',
          details: [{ field: 'jenis_kelamin', issue: 'Harus P untuk hubungan Istri' }],
        });
      }
    } else if (statusHubungan === 'Suami') {
      if (employeeGender !== Gender.P) {
        throw new BadRequestException({
          message: 'Pegawai pria tidak dapat mendaftarkan hubungan Suami.',
          details: [{ field: 'status_hubungan', issue: 'Harus Istri untuk pegawai pria' }],
        });
      }
      if (spouseGender !== Gender.L) {
        throw new BadRequestException({
          message: 'Pasangan dengan hubungan Suami wajib berjenis kelamin Laki-laki (L).',
          details: [{ field: 'jenis_kelamin', issue: 'Harus L untuk hubungan Suami' }],
        });
      }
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

    const hasVerifiedKk = pegawai.kartuKeluarga.some(
      (kk) => kk.statusAktif && kk.statusVerifikasi === StatusVerifikasi.Terverifikasi,
    );

    const { summary, spouseStatuses, childStatuses } = buildEssEligibilitySummary(
      {
        idPegawai: pegawai.idPegawai,
        nip: pegawai.nip,
        jenisKelamin: pegawai.jenisKelamin as Gender,
        statusNikahAwal: pegawai.statusNikahAwal,
        hasVerifiedKk,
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
    );

    return {
      ...pegawai,
      status_kelayakan: summary.status_kelayakan,
      eligibility_summary: summary,
      dataPasangan: pegawai.dataPasangan.map((p) => ({
        ...p,
        display_status: spouseStatuses.get(p.idPasangan) ?? {
          label: p.statusVerifikasi,
          tone: 'neutral' as const,
        },
      })),
      dataAnak: pegawai.dataAnak.map((a) => ({
        ...a,
        display_status: childStatuses.get(a.idAnak) ?? {
          label: a.statusVerifikasi,
          tone: 'neutral' as const,
        },
      })),
    };
  }

  async upsertKk(idPegawai: number, dto: UpsertKkDto) {
    const tanggalTerbitKk = this.assertNotFutureDate(
      dto.tanggal_terbit_kk,
      'tanggal_terbit_kk',
      'Tanggal terbit KK',
    );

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
          tanggalTerbitKk,
          statusAktif: true,
          statusVerifikasi: StatusVerifikasi.Draft,
        },
      });
    });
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

    this.assertSpouseGenderConsistency(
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

    this.assertSpouseGenderConsistency(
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
      berhakTunjIstri,
      anakBerhak,
      antreanVerifikasi,
      pendingNewEmployeesTotal,
      pendingNewEmployees,
      activeChildren,
      recentAudit,
    ] = await Promise.all([
      this.prisma.pegawaiRef.count(),
      this.prisma.dataPasangan.count({ where: { berhakTunjIstri: true } }),
      this.prisma.dataAnak.count({ where: { berhakTunjAnak: true } }),
      this.prisma.pengajuanVerifikasi.count({
        where: { statusPengajuan: StatusPengajuanVerifikasi.MENUNGGU },
      }),
      this.prisma.pegawaiRef.count({ where: pendingWhere }),
      this.prisma.pegawaiRef.findMany({
        where: pendingWhere,
        orderBy: { tanggalMasuk: 'desc' },
        take: 10,
      }),
      this.prisma.dataAnak.findMany({
        where: {
          statusVerifikasi: StatusVerifikasi.Terverifikasi,
          statusHidup: StatusHidup.Hidup,
          statusPernikahan: StatusPernikahanAnak.BelumMenikah,
        },
        include: { pegawai: { select: { nip: true, namaPegawai: true, divisi: true } } },
      }),
      this.prisma.riwayatPerubahanKeluarga.findMany({
        orderBy: { waktuCatat: 'desc' },
        take: 10,
        include: { pegawai: { select: { nip: true, namaPegawai: true } } },
      }),
    ]);

    const todayWib = toWibCalendarDate(new Date());
    const h90Warnings = activeChildren.filter((c) => isWithinH90Window(c.tanggalLahir, todayWib));

    return {
      kpi: {
        total_pegawai: totalPegawai,
        berhak_tunj_istri: berhakTunjIstri,
        anak_berhak: anakBerhak,
        antrean_verifikasi: antreanVerifikasi,
      },
      early_warning_h90: h90Warnings,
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
      pegawai: item.pegawai,
    }));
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
          await tx.kartuKeluarga.updateMany({
            where: {
              idKk: pengajuan.idEntitasTerkait,
              idPegawai: pengajuan.idPegawai,
            },
            data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
          });
        } else if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.PASANGAN) {
          await tx.dataPasangan.updateMany({
            where: {
              idPasangan: pengajuan.idEntitasTerkait,
              idPegawai: pengajuan.idPegawai,
            },
            data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
          });
        } else if (pengajuan.tipeEntitas === TipeEntitasVerifikasi.ANAK) {
          await tx.dataAnak.updateMany({
            where: {
              idAnak: pengajuan.idEntitasTerkait,
              idPegawai: pengajuan.idPegawai,
            },
            data: { statusVerifikasi: StatusVerifikasi.Terverifikasi },
          });
        }
      }

      // Evaluasi kelayakan dijalankan di DALAM transaksi yang sama (P0-2)
      // termasuk penerapan peristiwa bila tanggal_efektif <= todayWib (P1-4).
      const evaluation = await this.eligibilityService.evaluateEmployeeTx(
        tx,
        pengajuan.idPegawai,
        todayWib,
      );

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
        evaluation,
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

      await tx.riwayatPerubahanKeluarga.create({
        data: {
          idPegawai,
          tipeEntitas: 'PEGAWAI',
          idEntitasTerkait: idPegawai,
          jenisPeristiwa: JenisPeristiwa.KOREKSI_HRD,
          tanggalEfektif: todayWib,
          tunjanganSebelum: existing.statusNikahAwal,
          tunjanganSesudah: updated.statusNikahAwal,
          keterangan: `Koreksi data awal oleh ${hrdUsername}: ${dto.catatan}`,
        },
      });

      const evaluation = await this.eligibilityService.evaluateEmployeeTx(tx, idPegawai, todayWib);
      return {
        pegawai: updated,
        evaluation,
      };
    });
  }
}

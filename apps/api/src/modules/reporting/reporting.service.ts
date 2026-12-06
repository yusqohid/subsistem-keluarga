import { Injectable } from '@nestjs/common';
import { Gender, StatusHidup } from '@pt-abc/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { evaluateEmployeeEligibility } from '../eligibility/eligibility.pure';

@Injectable()
export class ReportingService {
  constructor(private readonly prisma: PrismaService) {}

  async getPayrollRecap(params: {
    periode?: string;
    divisi?: string;
    nip?: string;
    page?: number;
    limit?: number;
  }) {
    const page = params.page ?? 1;
    const limit = Math.min(params.limit ?? 100, 500);
    const where = {
      ...(params.divisi ? { divisi: params.divisi } : {}),
      ...(params.nip ? { nip: params.nip } : {}),
    };

    const [total, employees] = await Promise.all([
      this.prisma.pegawaiRef.count({ where }),
      this.prisma.pegawaiRef.findMany({
        where,
        include: {
          kartuKeluarga: { where: { statusAktif: true } },
          dataPasangan: true,
          dataAnak: { orderBy: { anakKe: 'asc' } },
        },
        orderBy: { nip: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const evalDate = new Date();
    const data = employees.map((emp) => {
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
        })),
        emp.dataAnak.map((a) => ({
          idAnak: a.idAnak,
          anakKe: a.anakKe,
          tanggalLahir: a.tanggalLahir,
          statusPernikahan: a.statusPernikahan,
          statusHidup: a.statusHidup as StatusHidup,
          statusVerifikasi: a.statusVerifikasi,
          berhakTunjAnak: a.berhakTunjAnak,
          urutanPrioritas: a.urutanPrioritas,
        })),
        evalDate,
      );

      const eligibleChildren = emp.dataAnak.filter((a) => a.berhakTunjAnak);
      const verifiedChildren = emp.dataAnak.filter((a) => a.statusVerifikasi === 'Terverifikasi');
      const bloodTypes = Array.from(
        new Set([
          ...emp.dataPasangan
            .filter((p) => p.statusVerifikasi === 'Terverifikasi')
            .map((p) => p.golonganDarah),
          ...verifiedChildren.map((a) => a.golonganDarah),
        ]),
      );

      return {
        nip: emp.nip,
        nama_pegawai: emp.namaPegawai,
        jenis_kelamin: emp.jenisKelamin,
        divisi: emp.divisi,
        status_tunj_istri: evaluation.statusTunjIstri,
        berhak_tunj_istri: evaluation.berhakTunjIstri,
        anak_total: verifiedChildren.length,
        anak_berhak: eligibleChildren.length,
        daftar_anak_berhak: eligibleChildren.map((a) => ({
          anak_ke: a.anakKe,
          urutan_prioritas: a.urutanPrioritas,
          nik_anak: a.nikAnak,
          nama: a.namaLengkap,
        })),
        anak_cadangan_count: evaluation.children.filter(
          (c) => !c.berhakTunjAnak && c.urutanPrioritas !== null,
        ).length,
        golongan_darah_keluarga: bloodTypes,
        catatan_kelayakan:
          evaluation.statusTunjIstri === 'Pending'
            ? 'Pegawai baru; hubungi Personalia'
            : 'Terevaluasi',
      };
    });

    return {
      status: 'success',
      periode: params.periode ?? new Date().toISOString().slice(0, 7),
      generated_at: new Date().toISOString(),
      pagination: {
        page,
        limit,
        total_records: total,
        total_pages: Math.ceil(total / limit),
      },
      data,
    };
  }

  async getFamilyMaster(params: {
    nip?: string;
    divisi?: string;
    include_inactive?: boolean;
    page?: number;
    limit?: number;
  }) {
    const page = params.page ?? 1;
    const limit = Math.min(params.limit ?? 100, 500);
    const where = {
      ...(params.divisi ? { divisi: params.divisi } : {}),
      ...(params.nip ? { nip: params.nip } : {}),
    };

    const employees = await this.prisma.pegawaiRef.findMany({
      where,
      include: {
        kartuKeluarga: { where: { statusAktif: true } },
        dataPasangan: params.include_inactive
          ? true
          : { where: { statusVerifikasi: 'Terverifikasi' } },
        dataAnak: params.include_inactive
          ? { orderBy: { anakKe: 'asc' } }
          : { where: { statusVerifikasi: 'Terverifikasi' }, orderBy: { anakKe: 'asc' } },
      },
      orderBy: { nip: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      status: 'success',
      data: employees.map((emp) => {
        const kk = emp.kartuKeluarga[0] ?? null;
        return {
          nip: emp.nip,
          nama_pegawai: emp.namaPegawai,
          kartu_keluarga: kk
            ? {
                no_kk: kk.noKk,
                nama_kepala_keluarga: kk.namaKepalaKeluarga,
                alamat_kk: kk.alamatKk,
                kota_provinsi: kk.kotaProvinsi,
                tanggal_terbit_kk: kk.tanggalTerbitKk.toISOString().slice(0, 10),
              }
            : null,
          pasangan: emp.dataPasangan.map((p) => ({
            nik_pasangan: p.nikPasangan,
            nama_lengkap: p.namaLengkap,
            status_hubungan: p.statusHubungan,
            golongan_darah: p.golonganDarah,
            no_buku_nikah: p.noBukuNikah,
            status_perkawinan: p.statusPerkawinan,
            status_hidup: p.statusHidup,
            berhak_tunj_istri: p.berhakTunjIstri,
          })),
          anak: emp.dataAnak.map((a) => ({
            nik_anak: a.nikAnak,
            nama_lengkap: a.namaLengkap,
            anak_ke: a.anakKe,
            tanggal_lahir: a.tanggalLahir.toISOString().slice(0, 10),
            golongan_darah: a.golonganDarah,
            status_anak: a.statusAnak,
            no_akta_lahir: a.noAktaLahir,
            status_pernikahan: a.statusPernikahan,
            status_hidup: a.statusHidup,
            berhak_tunj_anak: a.berhakTunjAnak,
            urutan_prioritas: a.urutanPrioritas,
          })),
        };
      }),
    };
  }
}

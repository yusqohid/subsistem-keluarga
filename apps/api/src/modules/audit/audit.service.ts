import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async findAuditLogs(filters: {
    divisi?: string;
    nip?: string;
    jenisPeristiwa?: string;
    page?: number;
    limit?: number;
  }) {
    const page = filters.page ?? 1;
    const limit = Math.min(filters.limit ?? 50, 200);

    const where = {
      ...(filters.jenisPeristiwa ? { jenisPeristiwa: filters.jenisPeristiwa } : {}),
      pegawai: {
        ...(filters.divisi ? { divisi: filters.divisi } : {}),
        ...(filters.nip ? { nip: filters.nip } : {}),
      },
    };

    const [total, data] = await Promise.all([
      this.prisma.riwayatPerubahanKeluarga.count({ where }),
      this.prisma.riwayatPerubahanKeluarga.findMany({
        where,
        include: {
          pegawai: { select: { nip: true, namaPegawai: true, divisi: true } },
        },
        orderBy: { waktuCatat: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      status: 'success',
      pagination: {
        page,
        limit,
        total_records: total,
        total_pages: Math.ceil(total / limit),
      },
      data,
    };
  }
}

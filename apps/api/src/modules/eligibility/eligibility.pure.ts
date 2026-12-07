import {
  DisplayStatusBadge,
  Gender,
  StatusAnak,
  StatusHidup,
  StatusNikahAwal,
  StatusPerkawinanPasangan,
  StatusPernikahanAnak,
  StatusTunjanganIstriLabel,
  StatusVerifikasi,
  toWibCalendarDate,
} from '@pt-abc/shared';

export type ChildStatusType = StatusAnak | 'Kandung' | 'Tiri' | 'Angkat';

export interface EmployeeInput {
  idPegawai: number;
  nip: string;
  jenisKelamin: Gender;
  statusNikahAwal: string;
  hasVerifiedKk: boolean;
}

export interface SpouseInput {
  idPasangan: number;
  statusHubungan: 'Istri' | 'Suami';
  statusPerkawinan: string;
  statusHidup: StatusHidup;
  statusVerifikasi: string;
  berhakTunjIstri: boolean;
  tanggalMenikah?: Date;
}

export interface ChildInput {
  idAnak: number;
  anakKe: number;
  statusAnak?: ChildStatusType;
  tanggalLahir: Date;
  statusPernikahan: string;
  statusHidup: StatusHidup;
  statusVerifikasi: string;
  berhakTunjAnak: boolean;
  urutanPrioritas: number | null;
}

export interface SpouseEvaluationResult {
  idPasangan: number;
  berhakTunjIstri: boolean;
}

export interface ChildEvaluationResult {
  idAnak: number;
  statusAnak: ChildStatusType;
  berhakTunjAnak: boolean;
  urutanPrioritas: number | null;
  cutoffReason: 'AUTO_CUTOFF_20' | 'MENIKAH' | 'WAFAT' | null;
}

export interface AuditDiffEntry {
  tipeEntitas: 'PASANGAN' | 'ANAK';
  idEntitasTerkait: number;
  jenisPeristiwa: string;
  tunjanganSebelum: string;
  tunjanganSesudah: string;
  keterangan: string;
}

export interface EmployeeEvaluationResult {
  statusTunjIstri: StatusTunjanganIstriLabel;
  berhakTunjIstri: boolean | null;
  spouses: SpouseEvaluationResult[];
  children: ChildEvaluationResult[];
  auditDiffs: AuditDiffEntry[];
}

export interface EssEligibilitySummary {
  status_kelayakan: 'Pending' | 'Berhak' | 'Tidak Berhak';
  status_tunj_istri: DisplayStatusBadge;
  anak_berhak_count: number;
  anak_cadangan_count: number;
  anak_total_count: number;
  reason: string;
}

function toUtcDateOnlyMs(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Menghitung tanggal batas ulang tahun ke-20 dalam kalender UTC.
 * Pada hari ulang tahun ke-20, anak masih memenuhi syarat (evaluationDate <= cutoffDate).
 * Sehari setelah ulang tahun ke-20 (evaluationDate > cutoffDate), anak gugur syarat.
 */
export function getTwentiethBirthdayUtc(birthDate: Date): Date {
  return new Date(
    Date.UTC(
      birthDate.getUTCFullYear() + 20,
      birthDate.getUTCMonth(),
      birthDate.getUTCDate(),
    ),
  );
}

export function isChildOver20(birthDate: Date, evaluationDate: Date): boolean {
  const cutoff = getTwentiethBirthdayUtc(birthDate);
  return toUtcDateOnlyMs(evaluationDate) > toUtcDateOnlyMs(cutoff);
}

export function isWithinH90Window(birthDate: Date, evaluationDate: Date): boolean {
  const cutoffMs = toUtcDateOnlyMs(getTwentiethBirthdayUtc(birthDate));
  const evalMs = toUtcDateOnlyMs(evaluationDate);
  const diffDays = (cutoffMs - evalMs) / (1000 * 60 * 60 * 24);
  return diffDays >= 1 && diffDays <= 90;
}

/**
 * Pure domain function untuk mengevaluasi kelayakan tunjangan istri (RB-01, EC-01, EC-02, EC-04, RB-04)
 * dan kuota maksimal 2 anak + auto-promotion (RB-02, RB-03, EC-03).
 */
export function evaluateEmployeeEligibility(
  employee: EmployeeInput,
  spouses: SpouseInput[],
  children: ChildInput[],
  evaluationDate: Date,
): EmployeeEvaluationResult {
  const auditDiffs: AuditDiffEntry[] = [];

  // RB-04 & EC-05: Pegawai baru tanpa KK terverifikasi & pasangan terverifikasi -> Pending
  const hasVerifiedSpouse = spouses.some(
    (s) => s.statusVerifikasi === StatusVerifikasi.Terverifikasi,
  );
  const isPendingNewEmployee =
    employee.statusNikahAwal === StatusNikahAwal.BelumTerdata &&
    !employee.hasVerifiedKk &&
    !hasVerifiedSpouse;

  // 1. Evaluasi Tunjangan Istri (RB-01, EC-01, EC-02, EC-04)
  // Tentukan pemenang secara deterministik (pernikahan aktif terbaru jika ada lebih dari satu kandidat).
  const eligibleCandidates = spouses
    .filter(
      (spouse) =>
        employee.jenisKelamin === Gender.L &&
        spouse.statusVerifikasi === StatusVerifikasi.Terverifikasi &&
        spouse.statusHubungan === 'Istri' &&
        spouse.statusPerkawinan === StatusPerkawinanPasangan.MenikahAktif &&
        spouse.statusHidup === StatusHidup.Hidup,
    )
    .sort((a, b) => {
      const timeA = a.tanggalMenikah ? a.tanggalMenikah.getTime() : 0;
      const timeB = b.tanggalMenikah ? b.tanggalMenikah.getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.idPasangan - a.idPasangan;
    });

  const winningSpouseId = eligibleCandidates[0]?.idPasangan ?? null;

  const evaluatedSpouses: SpouseEvaluationResult[] = spouses.map((spouse) => {
    const nextEligible = winningSpouseId !== null && spouse.idPasangan === winningSpouseId;

    if (spouse.berhakTunjIstri !== nextEligible) {
      let jenisPeristiwa = 'VERIFIKASI';
      if (!nextEligible && spouse.statusHidup === StatusHidup.Wafat) {
        jenisPeristiwa = 'WAFAT';
      } else if (
        !nextEligible &&
        spouse.statusPerkawinan !== StatusPerkawinanPasangan.MenikahAktif
      ) {
        jenisPeristiwa = 'CERAI';
      }
      auditDiffs.push({
        tipeEntitas: 'PASANGAN',
        idEntitasTerkait: spouse.idPasangan,
        jenisPeristiwa,
        tunjanganSebelum: spouse.berhakTunjIstri ? 'BERHAK' : 'TIDAK_BERHAK',
        tunjanganSesudah: nextEligible ? 'BERHAK' : 'TIDAK_BERHAK',
        keterangan: `Evaluasi tunjangan istri untuk NIP ${employee.nip}`,
      });
    }

    return {
      idPasangan: spouse.idPasangan,
      berhakTunjIstri: nextEligible,
    };
  });

  // 2. Evaluasi Anak & Kuota Maksimal 2 Anak + Auto-Promotion (RB-02, RB-03, EC-03)
  const verifiedEligibleChildren = children
    .filter((child) => {
      if (child.statusVerifikasi !== StatusVerifikasi.Terverifikasi) return false;
      if (child.statusHidup !== StatusHidup.Hidup) return false;
      if (child.statusPernikahan !== StatusPernikahanAnak.BelumMenikah) return false;
      if (isChildOver20(child.tanggalLahir, evaluationDate)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.anakKe !== b.anakKe) return a.anakKe - b.anakKe;
      return a.tanggalLahir.getTime() - b.tanggalLahir.getTime();
    });

  const priorityMap = new Map<number, number>();
  verifiedEligibleChildren.forEach((child, idx) => {
    priorityMap.set(child.idAnak, idx + 1);
  });

  const evaluatedChildren: ChildEvaluationResult[] = children.map((child) => {
    const statusAnak: ChildStatusType = child.statusAnak ?? StatusAnak.Kandung;
    const nextPriority = priorityMap.get(child.idAnak) ?? null;
    const nextEligible = nextPriority !== null && nextPriority <= 2;

    let cutoffReason: ChildEvaluationResult['cutoffReason'] = null;
    if (child.statusVerifikasi === StatusVerifikasi.Terverifikasi && nextPriority === null) {
      if (child.statusHidup === StatusHidup.Wafat) {
        cutoffReason = 'WAFAT';
      } else if (child.statusPernikahan === StatusPernikahanAnak.Menikah) {
        cutoffReason = 'MENIKAH';
      } else if (isChildOver20(child.tanggalLahir, evaluationDate)) {
        cutoffReason = 'AUTO_CUTOFF_20';
      }
    }

    if (child.berhakTunjAnak !== nextEligible) {
      let jenisPeristiwa = 'VERIFIKASI';
      if (nextEligible && !child.berhakTunjAnak && (child.urutanPrioritas ?? 99) >= 3) {
        jenisPeristiwa = 'AUTO_PROMOSI';
      } else if (!nextEligible && cutoffReason) {
        jenisPeristiwa = cutoffReason;
      }

      auditDiffs.push({
        tipeEntitas: 'ANAK',
        idEntitasTerkait: child.idAnak,
        jenisPeristiwa,
        tunjanganSebelum: child.berhakTunjAnak
          ? `BERHAK_P${child.urutanPrioritas ?? '-'}`
          : child.urutanPrioritas && child.urutanPrioritas >= 3
            ? 'CADANGAN'
            : 'TIDAK_BERHAK',
        tunjanganSesudah: nextEligible
          ? `BERHAK_P${nextPriority}`
          : nextPriority !== null
            ? 'CADANGAN'
            : 'GUGUR',
        keterangan: `Evaluasi tunjangan anak ke-${child.anakKe} (${statusAnak}) untuk NIP ${employee.nip}`,
      });
    }

    return {
      idAnak: child.idAnak,
      statusAnak,
      berhakTunjAnak: nextEligible,
      urutanPrioritas: nextPriority,
      cutoffReason,
    };
  });

  const hasEligibleWife = evaluatedSpouses.some((s) => s.berhakTunjIstri);
  const statusTunjIstri: StatusTunjanganIstriLabel = isPendingNewEmployee
    ? 'Pending'
    : hasEligibleWife
      ? 'Ya'
      : 'Tidak';

  return {
    statusTunjIstri,
    berhakTunjIstri: isPendingNewEmployee ? null : hasEligibleWife,
    spouses: evaluatedSpouses,
    children: evaluatedChildren,
    auditDiffs,
  };
}

export function buildChildDisplayStatus(
  child: ChildInput,
  evalResult: ChildEvaluationResult | undefined,
): DisplayStatusBadge {
  if (child.statusVerifikasi === StatusVerifikasi.Draft) {
    return { label: 'Pending (Draft)', tone: 'warning', reason: 'Menunggu verifikasi HRD' };
  }
  if (child.statusVerifikasi === StatusVerifikasi.PerluRevisi) {
    return { label: 'Perlu Revisi', tone: 'danger', reason: 'Perlu perbaikan data atau dokumen' };
  }
  if (child.statusVerifikasi === StatusVerifikasi.Diarsipkan) {
    return { label: 'Gugur (Diarsipkan)', tone: 'neutral', reason: 'Data diarsipkan' };
  }
  if (evalResult?.berhakTunjAnak && evalResult.urutanPrioritas === 1) {
    return { label: 'Prioritas 1 (Berhak)', tone: 'success', reason: 'Memenuhi syarat kuota 1' };
  }
  if (evalResult?.berhakTunjAnak && evalResult.urutanPrioritas === 2) {
    return { label: 'Prioritas 2 (Berhak)', tone: 'success', reason: 'Memenuhi syarat kuota 2' };
  }
  if (
    evalResult &&
    !evalResult.berhakTunjAnak &&
    evalResult.urutanPrioritas !== null &&
    evalResult.urutanPrioritas >= 3
  ) {
    return {
      label: `Cadangan (Urutan ${evalResult.urutanPrioritas})`,
      tone: 'info',
      reason: 'Kuota 2 anak penuh; siap auto-promosi',
    };
  }

  const reason =
    evalResult?.cutoffReason === 'WAFAT'
      ? 'Anak berstatus Wafat'
      : evalResult?.cutoffReason === 'MENIKAH'
        ? 'Anak sudah Menikah'
        : evalResult?.cutoffReason === 'AUTO_CUTOFF_20'
          ? 'Usia melewati 20 tahun'
          : 'Tidak memenuhi syarat tunjangan anak';
  return { label: 'Gugur', tone: 'danger', reason };
}

export function buildSpouseDisplayStatus(
  employeeGender: Gender,
  spouse: SpouseInput,
  evalResult: SpouseEvaluationResult | undefined,
): DisplayStatusBadge {
  if (spouse.statusVerifikasi === StatusVerifikasi.Draft) {
    return { label: 'Pending (Draft)', tone: 'warning', reason: 'Menunggu verifikasi HRD' };
  }
  if (spouse.statusVerifikasi === StatusVerifikasi.PerluRevisi) {
    return { label: 'Perlu Revisi', tone: 'danger', reason: 'Perlu perbaikan data atau dokumen' };
  }
  if (evalResult?.berhakTunjIstri) {
    return { label: 'Berhak', tone: 'success', reason: 'Istri sah aktif terverifikasi (RB-01)' };
  }
  if (employeeGender === Gender.P) {
    return { label: 'Tidak Berhak', tone: 'neutral', reason: 'Pegawai wanita tidak menerima tunjangan suami (RB-01)' };
  }
  if (spouse.statusHidup === StatusHidup.Wafat || spouse.statusPerkawinan !== StatusPerkawinanPasangan.MenikahAktif) {
    return { label: 'Gugur', tone: 'danger', reason: `Status perkawinan: ${spouse.statusPerkawinan}` };
  }
  return { label: 'Tidak Berhak', tone: 'neutral', reason: 'Hanya maksimal 1 istri aktif yang berhak (EC-04)' };
}

export function buildEssEligibilitySummary(
  employee: EmployeeInput,
  spouses: SpouseInput[],
  children: ChildInput[],
  now: Date = new Date(),
): {
  summary: EssEligibilitySummary;
  spouseStatuses: Map<number, DisplayStatusBadge>;
  childStatuses: Map<number, DisplayStatusBadge>;
} {
  const evalDate = toWibCalendarDate(now);
  const evaluation = evaluateEmployeeEligibility(employee, spouses, children, evalDate);

  const spouseStatuses = new Map<number, DisplayStatusBadge>();
  for (const spouse of spouses) {
    const evalItem = evaluation.spouses.find((s) => s.idPasangan === spouse.idPasangan);
    spouseStatuses.set(
      spouse.idPasangan,
      buildSpouseDisplayStatus(employee.jenisKelamin, spouse, evalItem),
    );
  }

  const childStatuses = new Map<number, DisplayStatusBadge>();
  for (const child of children) {
    const evalItem = evaluation.children.find((c) => c.idAnak === child.idAnak);
    childStatuses.set(child.idAnak, buildChildDisplayStatus(child, evalItem));
  }

  const anakBerhakCount = evaluation.children.filter((c) => c.berhakTunjAnak).length;
  const anakCadanganCount = evaluation.children.filter(
    (c) => !c.berhakTunjAnak && c.urutanPrioritas !== null,
  ).length;
  const hasPendingSpouse = spouses.some(
    (s) =>
      s.statusVerifikasi === StatusVerifikasi.Draft ||
      s.statusVerifikasi === StatusVerifikasi.PerluRevisi,
  );
  const hasPendingChild = children.some(
    (c) =>
      c.statusVerifikasi === StatusVerifikasi.Draft ||
      c.statusVerifikasi === StatusVerifikasi.PerluRevisi,
  );

  let statusTunjIstriBadge: DisplayStatusBadge;
  if (evaluation.statusTunjIstri === 'Pending') {
    statusTunjIstriBadge = {
      label: 'Pending',
      tone: 'warning',
      reason: 'Pegawai baru belum memiliki KK/data keluarga terverifikasi HRD (EC-05)',
    };
  } else if (evaluation.statusTunjIstri === 'Ya') {
    statusTunjIstriBadge = {
      label: 'Berhak (Ya)',
      tone: 'success',
      reason: 'Istri sah aktif terverifikasi',
    };
  } else if (hasPendingSpouse) {
    statusTunjIstriBadge = {
      label: 'Menunggu HRD',
      tone: 'warning',
      reason: 'Pengajuan pasangan menunggu verifikasi HRD',
    };
  } else {
    statusTunjIstriBadge = {
      label: 'Tidak Berhak',
      tone: 'neutral',
      reason:
        employee.jenisKelamin === Gender.P
          ? 'Pegawai wanita tidak menerima tunjangan pasangan (RB-01)'
          : 'Tidak ada istri sah aktif terverifikasi',
    };
  }

  const overallStatus: EssEligibilitySummary['status_kelayakan'] =
    evaluation.statusTunjIstri === 'Pending' || (!employee.hasVerifiedKk && (hasPendingSpouse || hasPendingChild))
      ? 'Pending'
      : evaluation.berhakTunjIstri || anakBerhakCount > 0
        ? 'Berhak'
        : 'Tidak Berhak';

  const reason =
    overallStatus === 'Pending'
      ? 'Lengkapi KK & dokumen pendukung hingga diverifikasi HRD'
      : overallStatus === 'Berhak'
        ? `Tunjangan aktif (${evaluation.berhakTunjIstri ? 'Istri' : 'Tanpa Tunj. Istri'}, ${anakBerhakCount} anak berhak)`
        : 'Belum ada tanggungan terverifikasi yang memenuhi syarat tunjangan';

  return {
    summary: {
      status_kelayakan: overallStatus,
      status_tunj_istri: statusTunjIstriBadge,
      anak_berhak_count: anakBerhakCount,
      anak_cadangan_count: anakCadanganCount,
      anak_total_count: children.length,
      reason,
    },
    spouseStatuses,
    childStatuses,
  };
}

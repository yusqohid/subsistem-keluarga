import {
  Gender,
  StatusAnak,
  StatusHidup,
  StatusNikahAwal,
  StatusPerkawinanPasangan,
  StatusPernikahanAnak,
  StatusTunjanganIstriLabel,
  StatusVerifikasi,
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

function toUtcDateOnlyMs(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Menghitung tanggal batas ulang tahun ke-N dalam UTC.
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

  // RB-04 & EC-05: Pegawai baru tanpa data keluarga terverifikasi -> Pending
  const isPendingNewEmployee =
    employee.statusNikahAwal === StatusNikahAwal.BelumTerdata &&
    !employee.hasVerifiedKk &&
    spouses.length === 0;

  // 1. Evaluasi Tunjangan Istri (RB-01, EC-01, EC-02, EC-04)
  let eligibleWifeAssigned = false;
  const evaluatedSpouses: SpouseEvaluationResult[] = spouses.map((spouse) => {
    const canBeEligible =
      employee.jenisKelamin === Gender.L &&
      spouse.statusVerifikasi === StatusVerifikasi.Terverifikasi &&
      spouse.statusHubungan === 'Istri' &&
      spouse.statusPerkawinan === StatusPerkawinanPasangan.MenikahAktif &&
      spouse.statusHidup === StatusHidup.Hidup;

    let nextEligible = false;
    if (canBeEligible && !eligibleWifeAssigned) {
      nextEligible = true;
      eligibleWifeAssigned = true;
    }

    if (spouse.berhakTunjIstri !== nextEligible) {
      let jenisPeristiwa = 'VERIFIKASI';
      if (!nextEligible && spouse.statusHidup === StatusHidup.Wafat) {
        jenisPeristiwa = 'WAFAT';
      } else if (!nextEligible && spouse.statusPerkawinan !== StatusPerkawinanPasangan.MenikahAktif) {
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

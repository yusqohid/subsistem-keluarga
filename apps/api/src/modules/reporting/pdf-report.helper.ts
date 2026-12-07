import PDFDocument from 'pdfkit';

export interface PdfTableColumn<T> {
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  render: (row: T, index: number) => PdfCellContent;
}

export interface PdfCellBadge {
  text: string;
  bgColor: string;
  textColor: string;
}

export interface PdfCellContent {
  primary?: string;
  secondary?: string;
  badge?: PdfCellBadge;
  bold?: boolean;
  color?: string;
}

export interface PdfLetterMeta {
  nomorSurat: string;
  lampiran?: string;
  perihal: string;
  kepada: string[];
  pembuka: string;
  penutup?: string;
  penandatanganJabatan?: string;
  penandatanganNama?: string;
  kota?: string;
  tanggalSurat?: Date | string;
}

const PAGE_MARGIN = 36;
const FOOTER_HEIGHT = 28;
const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function buildOfficialLetterNumber(code: string, date: Date = new Date()): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const romanMonth = ROMAN_MONTHS[wib.getUTCMonth()] ?? 'XII';
  const year = wib.getUTCFullYear();
  return `001/HC-${code}/${romanMonth}/${year}`;
}

export function formatIndonesianLongDate(isoOrDate: string | Date): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return String(isoOrDate);
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function formatIndonesianDate(isoOrDate: string | Date): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return String(isoOrDate);
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function formatIndonesianDateTimeWib(isoOrDate: string | Date): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return String(isoOrDate);
  }
  const formatted = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  })
    .format(date)
    .replace(/(\d{2})\.(\d{2})$/, '$1:$2');
  return `${formatted} WIB`;
}

export async function renderStructuredTablePdf<T>(options: {
  title: string;
  subtitle: string;
  letter?: PdfLetterMeta;
  columns: PdfTableColumn<T>[];
  rows: T[];
  emptyMessage: string;
}): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: PAGE_MARGIN,
      bufferPages: true,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const contentWidth = doc.page.width - PAGE_MARGIN * 2;
    const maxY = doc.page.height - PAGE_MARGIN - FOOTER_HEIGHT;
    const letter = options.letter;
    const tanggalSurat = formatIndonesianLongDate(letter?.tanggalSurat ?? new Date());
    const kota = letter?.kota ?? 'Jakarta';

    let y = drawLetterhead(doc, contentWidth);

    if (letter) {
      y = drawLetterHeadBlock(doc, {
        letter,
        kota,
        tanggalSurat,
        subtitle: options.subtitle,
        startY: y,
        contentWidth,
      });
    } else {
      y = drawSimpleReportHeader(doc, {
        title: options.title,
        subtitle: options.subtitle,
        startY: y,
        contentWidth,
      });
    }

    if (options.rows.length === 0) {
      doc
        .roundedRect(PAGE_MARGIN, y, contentWidth, 40, 4)
        .fillAndStroke('#F9FAFB', '#E5E7EB');
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#4B5563')
        .text(options.emptyMessage, PAGE_MARGIN + 14, y + 14, {
          width: contentWidth - 28,
        });
      y += 48;
    } else {
      y = drawTableHeader(doc, options.columns, y);

      for (const [index, row] of options.rows.entries()) {
        const cells = options.columns.map((col) => col.render(row, index));
        const rowHeight = measureRowHeight(doc, options.columns, cells);

        if (y + rowHeight > maxY) {
          doc.addPage();
          y = drawContinuationHeader(doc, {
            nomorSurat: letter?.nomorSurat,
            title: options.title,
            contentWidth,
          });
          y = drawTableHeader(doc, options.columns, y);
        }

        drawTableRow(doc, options.columns, cells, y, rowHeight, index % 2 === 1);
        y += rowHeight;
      }
      y += 12;
    }

    if (letter) {
      const signatureHeight = 112;
      if (y + signatureHeight > maxY) {
        doc.addPage();
        y = drawContinuationHeader(doc, {
          nomorSurat: letter.nomorSurat,
          title: options.title,
          contentWidth,
        });
      }
      drawSignatureBlock(doc, {
        letter,
        kota,
        tanggalSurat,
        startY: y,
        contentWidth,
      });
    }

    drawFooters(doc, contentWidth);
    doc.end();
  });
}

function drawLetterhead(doc: PDFKit.PDFDocument, contentWidth: number): number {
  const topY = PAGE_MARGIN;

  // Emblem perusahaan (logo vektor sederhana)
  doc.roundedRect(PAGE_MARGIN, topY, 44, 44, 5).fill('#1E293B');
  doc.rect(PAGE_MARGIN, topY + 37, 44, 4).fill('#D97706');
  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor('#FFFFFF')
    .text('ABC', PAGE_MARGIN, topY + 14, { width: 44, align: 'center', lineBreak: false });

  const textX = PAGE_MARGIN + 56;
  const textWidth = contentWidth - 56;

  doc
    .font('Helvetica-Bold')
    .fontSize(15)
    .fillColor('#111827')
    .text('PT. ABC', textX, topY + 1, { width: textWidth, lineBreak: false });

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#1E293B')
    .text(
      'DIVISI HUMAN CAPITAL & GENERAL AFFAIRS  ·  SUB-SISTEM INFORMASI KELUARGA',
      textX,
      topY + 18,
      { width: textWidth, lineBreak: false },
    );

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#4B5563')
    .text(
      'Jl. Jend. Sudirman Kav. 52–53, Jakarta Selatan 12190  ·  Telp. (021) 555-0123  ·  Email: hc@ptabc.co.id  ·  www.ptabc.co.id',
      textX,
      topY + 31,
      { width: textWidth, lineBreak: false },
    );

  // Garis kop surat ganda resmi
  const ruleY = topY + 50;
  doc
    .moveTo(PAGE_MARGIN, ruleY)
    .lineTo(PAGE_MARGIN + contentWidth, ruleY)
    .lineWidth(2)
    .strokeColor('#111827')
    .stroke();

  doc
    .moveTo(PAGE_MARGIN, ruleY + 3)
    .lineTo(PAGE_MARGIN + contentWidth, ruleY + 3)
    .lineWidth(0.75)
    .strokeColor('#6B7280')
    .stroke();

  return ruleY + 11;
}

function drawLetterHeadBlock(
  doc: PDFKit.PDFDocument,
  params: {
    letter: PdfLetterMeta;
    kota: string;
    tanggalSurat: string;
    subtitle: string;
    startY: number;
    contentWidth: number;
  },
): number {
  let y = params.startY;
  const leftWidth = params.contentWidth * 0.58;
  const rightX = PAGE_MARGIN + params.contentWidth * 0.62;
  const rightWidth = params.contentWidth * 0.38;

  // Tanggal surat kanan atas
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#111827')
    .text(`${params.kota}, ${params.tanggalSurat}`, rightX, y, {
      width: rightWidth,
      align: 'right',
    });

  // Kolom kiri: Nomor, Lampiran, Perihal
  const labelWidth = 58;
  const colonWidth = 10;
  const valueX = PAGE_MARGIN + labelWidth + colonWidth;
  const valueWidth = leftWidth - labelWidth - colonWidth;

  const metaRows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: 'Nomor', value: params.letter.nomorSurat },
    { label: 'Lampiran', value: params.letter.lampiran ?? '1 (satu) berkas daftar terlampir' },
    { label: 'Perihal', value: params.letter.perihal, bold: true },
  ];

  let leftY = y;
  for (const row of metaRows) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#4B5563').text(row.label, PAGE_MARGIN, leftY, {
      width: labelWidth,
    });
    doc.text(':', PAGE_MARGIN + labelWidth, leftY, { width: colonWidth });
    doc
      .font(row.bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(8.5)
      .fillColor('#111827')
      .text(row.value, valueX, leftY, { width: valueWidth });
    leftY += Math.max(13, doc.heightOfString(row.value, { width: valueWidth }) + 2);
  }

  // Kolom kanan: Kepada Yth.
  let rightY = y + 15;
  doc.font('Helvetica').fontSize(8).fillColor('#4B5563').text('Kepada Yth.', rightX, rightY, {
    width: rightWidth,
    align: 'right',
  });
  rightY += 11;
  for (const [idx, line] of params.letter.kepada.entries()) {
    doc
      .font(idx === 0 ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(8.5)
      .fillColor('#111827')
      .text(line, rightX, rightY, { width: rightWidth, align: 'right' });
    rightY += 11;
  }

  y = Math.max(leftY, rightY) + 6;

  // Paragraf pembuka surat resmi + metadata ringkas
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#374151')
    .text(params.letter.pembuka, PAGE_MARGIN, y, {
      width: params.contentWidth,
      align: 'left',
    });
  y += doc.heightOfString(params.letter.pembuka, { width: params.contentWidth }) + 4;

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor('#6B7280')
    .text(params.subtitle, PAGE_MARGIN, y, {
      width: params.contentWidth,
    });

  return y + 14;
}

function drawSimpleReportHeader(
  doc: PDFKit.PDFDocument,
  params: { title: string; subtitle: string; startY: number; contentWidth: number },
): number {
  let y = params.startY;
  doc
    .font('Helvetica-Bold')
    .fontSize(13.5)
    .fillColor('#111827')
    .text(params.title, PAGE_MARGIN, y, { width: params.contentWidth });
  y += 18;

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#4B5563')
    .text(params.subtitle, PAGE_MARGIN, y, { width: params.contentWidth });

  return y + 14;
}

function drawContinuationHeader(
  doc: PDFKit.PDFDocument,
  params: { nomorSurat?: string; title: string; contentWidth: number },
): number {
  const y = PAGE_MARGIN;
  const label = params.nomorSurat
    ? `PT. ABC  ·  Lampiran Surat Nomor ${params.nomorSurat}  ·  ${params.title}`
    : `PT. ABC  ·  ${params.title} (Lanjutan)`;

  doc
    .font('Helvetica-Bold')
    .fontSize(8)
    .fillColor('#4B5563')
    .text(label, PAGE_MARGIN, y, { width: params.contentWidth });

  doc
    .moveTo(PAGE_MARGIN, y + 12)
    .lineTo(PAGE_MARGIN + params.contentWidth, y + 12)
    .lineWidth(0.75)
    .strokeColor('#E5E7EB')
    .stroke();

  return y + 18;
}

function drawTableHeader<T>(
  doc: PDFKit.PDFDocument,
  columns: PdfTableColumn<T>[],
  y: number,
): number {
  const headerHeight = 25;
  const totalWidth = columns.reduce((sum, col) => sum + col.width, 0);

  doc.rect(PAGE_MARGIN, y, totalWidth, headerHeight).fill('#1E293B');

  let x = PAGE_MARGIN;
  for (const col of columns) {
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#FFFFFF')
      .text(col.header.toUpperCase(), x + 6, y + 8.5, {
        width: col.width - 12,
        align: col.align ?? 'left',
        lineBreak: false,
      });
    x += col.width;
  }

  return y + headerHeight;
}

function measureRowHeight<T>(
  doc: PDFKit.PDFDocument,
  columns: PdfTableColumn<T>[],
  cells: PdfCellContent[],
): number {
  let maxContentHeight = 16;

  columns.forEach((col, idx) => {
    const cell = cells[idx];
    const innerWidth = Math.max(12, col.width - 12);
    let cellHeight = 0;

    if (cell.badge) {
      cellHeight += 15;
    }

    if (cell.primary) {
      doc.font(cell.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      cellHeight += doc.heightOfString(cell.primary, { width: innerWidth });
    }

    if (cell.secondary) {
      doc.font('Helvetica').fontSize(7);
      cellHeight +=
        (cellHeight > 0 ? 2 : 0) + doc.heightOfString(cell.secondary, { width: innerWidth });
    }

    if (cellHeight > maxContentHeight) {
      maxContentHeight = cellHeight;
    }
  });

  return Math.max(24, Math.ceil(maxContentHeight) + 12);
}

function drawTableRow<T>(
  doc: PDFKit.PDFDocument,
  columns: PdfTableColumn<T>[],
  cells: PdfCellContent[],
  y: number,
  rowHeight: number,
  striped: boolean,
): void {
  const totalWidth = columns.reduce((sum, col) => sum + col.width, 0);

  doc.rect(PAGE_MARGIN, y, totalWidth, rowHeight).fill(striped ? '#F9FAFB' : '#FFFFFF');

  doc
    .moveTo(PAGE_MARGIN, y + rowHeight)
    .lineTo(PAGE_MARGIN + totalWidth, y + rowHeight)
    .lineWidth(0.5)
    .strokeColor('#E5E7EB')
    .stroke();

  let x = PAGE_MARGIN;
  columns.forEach((col, idx) => {
    const cell = cells[idx];
    const innerWidth = Math.max(12, col.width - 12);
    let cursorY = y + 6;

    if (cell.badge) {
      doc.font('Helvetica-Bold').fontSize(7);
      const badgeTextWidth = doc.widthOfString(cell.badge.text);
      const pillWidth = Math.min(innerWidth, badgeTextWidth + 12);
      const pillHeight = 14;
      const pillX =
        col.align === 'center'
          ? x + (col.width - pillWidth) / 2
          : col.align === 'right'
            ? x + col.width - 6 - pillWidth
            : x + 6;

      doc.roundedRect(pillX, cursorY, pillWidth, pillHeight, 3).fill(cell.badge.bgColor);
      doc
        .fillColor(cell.badge.textColor)
        .text(cell.badge.text, pillX, cursorY + 3.5, {
          width: pillWidth,
          align: 'center',
          lineBreak: false,
        });
      cursorY += pillHeight + 3;
    }

    if (cell.primary) {
      doc
        .font(cell.bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8)
        .fillColor(cell.color ?? '#111827')
        .text(cell.primary, x + 6, cursorY, {
          width: innerWidth,
          align: col.align ?? 'left',
        });
      cursorY += doc.heightOfString(cell.primary, { width: innerWidth }) + 2;
    }

    if (cell.secondary) {
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#6B7280')
        .text(cell.secondary, x + 6, cursorY, {
          width: innerWidth,
          align: col.align ?? 'left',
        });
    }

    x += col.width;
  });
}

function drawSignatureBlock(
  doc: PDFKit.PDFDocument,
  params: {
    letter: PdfLetterMeta;
    kota: string;
    tanggalSurat: string;
    startY: number;
    contentWidth: number;
  },
): void {
  let y = params.startY;
  const penutup =
    params.letter.penutup ??
    'Demikian laporan resmi ini kami sampaikan untuk dapat dipergunakan sebagaimana mestinya. Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.';

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#374151')
    .text(penutup, PAGE_MARGIN, y, { width: params.contentWidth });
  y += doc.heightOfString(penutup, { width: params.contentWidth }) + 14;

  const sigWidth = 220;
  const sigX = PAGE_MARGIN + params.contentWidth - sigWidth;

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#111827')
    .text(`${params.kota}, ${params.tanggalSurat}`, sigX, y, {
      width: sigWidth,
      align: 'center',
    });
  y += 12;

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#374151')
    .text(params.letter.penandatanganJabatan ?? 'Kepala Divisi Human Capital PT. ABC,', sigX, y, {
      width: sigWidth,
      align: 'center',
    });
  y += 32;

  doc
    .font('Helvetica-Oblique')
    .fontSize(7)
    .fillColor('#9CA3AF')
    .text('[Dokumen diterbitkan secara elektronik]', sigX, y, {
      width: sigWidth,
      align: 'center',
    });
  y += 14;

  doc
    .font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#111827')
    .text(params.letter.penandatanganNama ?? 'Divisi Human Capital & General Affairs', sigX, y, {
      width: sigWidth,
      align: 'center',
    });
}

function drawFooters(doc: PDFKit.PDFDocument, contentWidth: number): void {
  const range = doc.bufferedPageRange();
  const totalPages = range.count;

  for (let i = 0; i < totalPages; i++) {
    doc.switchToPage(range.start + i);
    const footerY = doc.page.height - PAGE_MARGIN - 16;

    doc
      .moveTo(PAGE_MARGIN, footerY - 5)
      .lineTo(PAGE_MARGIN + contentWidth, footerY - 5)
      .lineWidth(0.5)
      .strokeColor('#E5E7EB')
      .stroke();

    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#6B7280')
      .text(
        'Dokumen Resmi Internal PT. ABC  ·  Sub-Sistem Informasi Keluarga',
        PAGE_MARGIN,
        footerY,
        { width: contentWidth * 0.7, align: 'left', lineBreak: false },
      );

    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#4B5563')
      .text(`Halaman ${i + 1} dari ${totalPages}`, PAGE_MARGIN + contentWidth * 0.7, footerY, {
        width: contentWidth * 0.3,
        align: 'right',
        lineBreak: false,
      });
  }
}

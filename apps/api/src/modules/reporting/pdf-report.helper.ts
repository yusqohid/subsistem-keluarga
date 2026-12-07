import PDFDocument from 'pdfkit';

export interface PdfSummaryCard {
  label: string;
  value: string;
  accentColor?: string;
}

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

const PAGE_MARGIN = 36;
const FOOTER_HEIGHT = 28;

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
  cards: PdfSummaryCard[];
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

    let y = drawHeader(doc, {
      title: options.title,
      subtitle: options.subtitle,
      contentWidth,
    });

    y = drawSummaryCards(doc, options.cards, y, contentWidth);

    if (options.rows.length === 0) {
      doc
        .roundedRect(PAGE_MARGIN, y, contentWidth, 42, 4)
        .fillAndStroke('#F9FAFB', '#E5E7EB');
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#4B5563')
        .text(options.emptyMessage, PAGE_MARGIN + 14, y + 15, {
          width: contentWidth - 28,
        });
    } else {
      y = drawTableHeader(doc, options.columns, y);

      for (const [index, row] of options.rows.entries()) {
        const cells = options.columns.map((col) => col.render(row, index));
        const rowHeight = measureRowHeight(doc, options.columns, cells);

        if (y + rowHeight > maxY) {
          doc.addPage();
          y = PAGE_MARGIN;
          y = drawTableHeader(doc, options.columns, y);
        }

        drawTableRow(doc, options.columns, cells, y, rowHeight, index % 2 === 1);
        y += rowHeight;
      }
    }

    drawFooters(doc, contentWidth);
    doc.end();
  });
}

function drawHeader(
  doc: PDFKit.PDFDocument,
  params: { title: string; subtitle: string; contentWidth: number },
): number {
  let y = PAGE_MARGIN;

  doc.rect(PAGE_MARGIN, y, params.contentWidth, 3.5).fill('#111827');
  y += 10;

  doc
    .font('Helvetica-Bold')
    .fontSize(7.5)
    .fillColor('#6B7280')
    .text('PT. ABC  ·  SUB-SISTEM INFORMASI KELUARGA', PAGE_MARGIN, y, {
      width: params.contentWidth,
    });
  y += 12;

  doc
    .font('Helvetica-Bold')
    .fontSize(14.5)
    .fillColor('#111827')
    .text(params.title, PAGE_MARGIN, y, {
      width: params.contentWidth,
    });
  y += 19;

  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#4B5563')
    .text(params.subtitle, PAGE_MARGIN, y, {
      width: params.contentWidth,
    });
  y += 15;

  doc
    .moveTo(PAGE_MARGIN, y)
    .lineTo(PAGE_MARGIN + params.contentWidth, y)
    .lineWidth(0.75)
    .strokeColor('#E5E7EB')
    .stroke();

  return y + 10;
}

function drawSummaryCards(
  doc: PDFKit.PDFDocument,
  cards: PdfSummaryCard[],
  startY: number,
  contentWidth: number,
): number {
  if (cards.length === 0) return startY;

  const gap = 10;
  const cardWidth = (contentWidth - gap * (cards.length - 1)) / cards.length;
  const cardHeight = 40;

  cards.forEach((card, idx) => {
    const x = PAGE_MARGIN + idx * (cardWidth + gap);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 4).fillAndStroke('#F9FAFB', '#E5E7EB');

    if (card.accentColor) {
      doc.rect(x, startY, 3, cardHeight).fill(card.accentColor);
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(7)
      .fillColor('#6B7280')
      .text(card.label.toUpperCase(), x + 10, startY + 7, {
        width: cardWidth - 18,
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .fillColor('#111827')
      .text(card.value, x + 10, startY + 18, {
        width: cardWidth - 18,
      });
  });

  return startY + cardHeight + 12;
}

function drawTableHeader<T>(
  doc: PDFKit.PDFDocument,
  columns: PdfTableColumn<T>[],
  y: number,
): number {
  const headerHeight = 26;
  const totalWidth = columns.reduce((sum, col) => sum + col.width, 0);

  doc.rect(PAGE_MARGIN, y, totalWidth, headerHeight).fill('#1E293B');

  let x = PAGE_MARGIN;
  for (const col of columns) {
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor('#FFFFFF')
      .text(col.header.toUpperCase(), x + 6, y + 9, {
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
      cellHeight += (cellHeight > 0 ? 2 : 0) + doc.heightOfString(cell.secondary, { width: innerWidth });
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
        'Dokumen Internal PT. ABC  ·  Dihasilkan otomatis oleh Sub-Sistem Informasi Keluarga',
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

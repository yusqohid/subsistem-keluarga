import type ExcelJS from 'exceljs';

export async function toUtf8CsvBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const csvRaw = await workbook.csv.writeBuffer();
  return Buffer.concat([Buffer.from('\uFEFF', 'utf8'), Buffer.from(csvRaw)]);
}

export function applyXlsxPresentation(
  sheet: ExcelJS.Worksheet,
  options: {
    title: string;
    subtitle: string;
    textKeys?: string[];
    centerKeys?: string[];
  },
): void {
  const colCount = Math.max(1, sheet.columnCount);
  const lastColLetter = sheet.getColumn(colCount).letter;

  // Sisipkan 3 baris di atas tabel (Judul, Subjudul, Spasi) sehingga header tabel berada di baris 4
  sheet.spliceRows(1, 0, [options.title], [options.subtitle], []);

  sheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF111827' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 24;

  sheet.mergeCells(`A2:${lastColLetter}2`);
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.font = { name: 'Calibri', size: 9.5, italic: false, color: { argb: 'FF4B5563' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 18;
  sheet.getRow(3).height = 8;

  const headerRow = sheet.getRow(4);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E293B' } },
      bottom: { style: 'thin', color: { argb: 'FF1E293B' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  sheet.views = [{ state: 'frozen', ySplit: 4 }];
  sheet.autoFilter = `A4:${lastColLetter}4`;

  const textColIndexes = new Set<number>();
  const centerColIndexes = new Set<number>();
  const textKeys = new Set(options.textKeys ?? []);
  const centerKeys = new Set(options.centerKeys ?? []);

  sheet.columns.forEach((col, idx) => {
    if (col.key && textKeys.has(col.key)) {
      textColIndexes.add(idx + 1);
    }
    if (col.key && centerKeys.has(col.key)) {
      centerColIndexes.add(idx + 1);
    }
  });

  for (let r = 5; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const isStriped = r % 2 === 0;
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
      cell.alignment = {
        vertical: 'top',
        horizontal: centerColIndexes.has(colNumber) ? 'center' : 'left',
        wrapText: true,
      };
      if (isStriped) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF9FAFB' },
        };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
      };
      if (textColIndexes.has(colNumber)) {
        cell.numFmt = '@';
      }
    });
  }
}

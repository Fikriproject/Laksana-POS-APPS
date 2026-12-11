import * as XLSX from 'xlsx';
import { downloadBlob } from './barcode128';

export const INDONESIAN_MONTHS = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
];

export interface MonthlySettlementDay {
    day: number;
    date: string;
    total_cogs: number;
    total_sales: number;
    total_expenses: number;
    net_profit: number;
}

export interface MonthlySubLedger {
    days: MonthlySettlementDay[];
    totals: {
        total_cogs: number;
        total_sales: number;
        total_expenses: number;
        net_profit: number;
    };
}

export interface MonthlySettlementData {
    year: number;
    month: number;
    days_in_month: number;
    days: MonthlySettlementDay[];
    totals: {
        total_cogs: number;
        total_sales: number;
        total_expenses: number;
        net_profit: number;
    };
    sub_ledgers?: {
        hvs?: MonthlySubLedger;
        peci?: MonthlySubLedger;
    };
}

export function getMonthlyMonthName(month: number): string {
    return INDONESIAN_MONTHS[month - 1] || String(month);
}

export function getMonthlyReportFilename(
    month: number,
    year: number,
    ext: 'xlsx' | 'pdf',
    ledgerLabel?: string
): string {
    const monthName = getMonthlyMonthName(month);
    const suffix = ledgerLabel ? `-${ledgerLabel}` : '';
    return `Rekap-Bulanan${suffix}-${monthName}-${year}.${ext}`;
}

/**
 * Format Rupiah ASCII murni tanpa non-breaking space agar rapi di UI & PDF Type1 Helvetica
 * Contoh: Rp0, Rp150.000, -Rp25.000
 */
export function formatMonthlyRupiah(value: number): string {
    const rounded = Math.round(Number(value) || 0);
    const absFormatted = Math.abs(rounded).toLocaleString('id-ID');
    return rounded < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}

const buildMonthlySheet = (
    titleLabel: string,
    days: MonthlySettlementDay[],
    totals: MonthlySettlementData['totals']
): XLSX.WorkSheet => {
    const rows: (string | number)[][] = [
        [titleLabel],
        [],
        ['Tanggal', 'Total Modal Barang Laku', 'Total Barang Laku', 'Pengeluaran', 'Laba Bersih'],
        ...days.map((d) => [
            `Tanggal ${d.day}`,
            Number(d.total_cogs) || 0,
            Number(d.total_sales) || 0,
            Number(d.total_expenses) || 0,
            Number(d.net_profit) || 0,
        ]),
        [
            'Total Keseluruhan',
            Number(totals.total_cogs) || 0,
            Number(totals.total_sales) || 0,
            Number(totals.total_expenses) || 0,
            Number(totals.net_profit) || 0,
        ],
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = [
        { wch: 18 },
        { wch: 25 },
        { wch: 22 },
        { wch: 20 },
        { wch: 22 },
    ];
    worksheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];

    const firstDataRow = 3;
    const lastDataRow = firstDataRow + days.length;
    for (let r = firstDataRow; r <= lastDataRow; r++) {
        for (let c = 1; c <= 4; c++) {
            const addr = XLSX.utils.encode_cell({ r, c });
            if (worksheet[addr]) {
                worksheet[addr].t = 'n';
                worksheet[addr].z = '"Rp"#,##0;-"Rp"#,##0';
            }
        }
    }

    return worksheet;
};

/**
 * Membangun Workbook Excel (.xlsx) untuk Rekap Bulanan
 */
export function buildMonthlyWorkbook(
    data: MonthlySettlementData,
    ledgerLabel?: string
): { workbook: XLSX.WorkBook; filename: string } {
    const monthName = getMonthlyMonthName(data.month);
    const filename = getMonthlyReportFilename(data.month, data.year, 'xlsx', ledgerLabel);
    const headingSuffix = ledgerLabel ? ` (${ledgerLabel.toUpperCase()})` : '';
    const sheetTitle = `REKAP BULANAN${headingSuffix} - ${monthName.toUpperCase()} ${data.year}`;

    const workbook = XLSX.utils.book_new();
    const mainSheet = buildMonthlySheet(sheetTitle, data.days, data.totals);
    XLSX.utils.book_append_sheet(workbook, mainSheet, `${monthName} ${data.year}`.slice(0, 31));

    if (data.sub_ledgers?.hvs) {
        const wsHvs = buildMonthlySheet(
            `REKAP BULANAN HVS - ${monthName.toUpperCase()} ${data.year}`,
            data.sub_ledgers.hvs.days,
            data.sub_ledgers.hvs.totals
        );
        XLSX.utils.book_append_sheet(workbook, wsHvs, `HVS ${monthName}`.slice(0, 31));
    }

    if (data.sub_ledgers?.peci) {
        const wsPeci = buildMonthlySheet(
            `REKAP BULANAN PECI - ${monthName.toUpperCase()} ${data.year}`,
            data.sub_ledgers.peci.days,
            data.sub_ledgers.peci.totals
        );
        XLSX.utils.book_append_sheet(workbook, wsPeci, `Peci ${monthName}`.slice(0, 31));
    }

    return { workbook, filename };
}

/**
 * Ekspor Rekap Bulanan ke file Excel (.xlsx)
 */
export function exportMonthlyExcel(data: MonthlySettlementData, ledgerLabel?: string): string {
    const { workbook, filename } = buildMonthlyWorkbook(data, ledgerLabel);
    const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([arrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    downloadBlob(blob, filename);
    return filename;
}

function escapePdfText(str: string): string {
    return str
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
}

function estimateHelveticaWidth(text: string, fontSize: number, bold = false): number {
    let units = 0;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '.' || ch === ',' || ch === ' ') {
            units += 0.28;
        } else if (ch >= '0' && ch <= '9') {
            units += bold ? 0.57 : 0.556;
        } else if (ch === '-' || ch === '/') {
            units += 0.34;
        } else if (ch >= 'A' && ch <= 'Z') {
            units += bold ? 0.72 : 0.67;
        } else {
            units += bold ? 0.56 : 0.52;
        }
    }
    return units * fontSize;
}

/**
 * Menghasilkan Blob PDF vector A4 untuk Rekap Bulanan
 */
export function generateMonthlyPdfBlob(data: MonthlySettlementData, ledgerLabel?: string): Blob {
    const PAGE_W = 595.28;
    const PAGE_H = 841.89;
    const MARGIN_X = 34;
    const TABLE_W = PAGE_W - MARGIN_X * 2; // 527.28 pt

    const colWidths = [85, 120, 110, 100, TABLE_W - (85 + 120 + 110 + 100)];
    const colXs: number[] = [];
    let accX = MARGIN_X;
    for (const w of colWidths) {
        colXs.push(accX);
        accX += w;
    }

    const monthName = getMonthlyMonthName(data.month);
    const titleSuffix = ledgerLabel ? ` (${ledgerLabel.toUpperCase()})` : '';
    const title = `REKAP BULANAN${titleSuffix} - ${monthName.toUpperCase()} ${data.year}`;
    const printedAt = new Date().toLocaleString('id-ID').replace(/\u00A0/g, ' ');
    const subtitle = `Ringkasan Penjualan & Laba Bersih Per Tanggal (${data.days.length} Hari) | Dicetak: ${printedAt}`;

    let stream = '';

    // Judul & Subtitle
    stream += `0.10 0.12 0.25 rg\n`;
    stream += `BT /F2 14 Tf ${MARGIN_X} 804 Td (${escapePdfText(title)}) Tj ET\n`;
    stream += `0.38 0.42 0.50 rg\n`;
    stream += `BT /F1 8.5 Tf ${MARGIN_X} 788 Td (${escapePdfText(subtitle)}) Tj ET\n`;

    // Garis pemisah atas
    stream += `0.80 0.84 0.90 RG 0.8 w ${MARGIN_X} 778 m ${MARGIN_X + TABLE_W} 778 l S\n`;

    // Header Tabel
    const headerTop = 768;
    const headerH = 23;
    const headerBottom = headerTop - headerH;

    stream += `0.92 0.94 0.98 rg ${MARGIN_X} ${headerBottom.toFixed(2)} ${TABLE_W.toFixed(2)} ${headerH} re f\n`;
    stream += `0.72 0.76 0.84 RG 0.6 w ${MARGIN_X} ${headerBottom.toFixed(2)} ${TABLE_W.toFixed(2)} ${headerH} re S\n`;

    const headers = [
        'Tanggal',
        'Total Modal Barang Laku',
        'Total Barang Laku',
        'Pengeluaran',
        'Laba Bersih',
    ];

    stream += `0.10 0.12 0.25 rg\n`;
    headers.forEach((h, idx) => {
        const textY = headerBottom + 7.5;
        if (idx === 0) {
            stream += `BT /F2 8.2 Tf ${(colXs[idx] + 6).toFixed(2)} ${textY.toFixed(2)} Td (${escapePdfText(h)}) Tj ET\n`;
        } else {
            const w = estimateHelveticaWidth(h, 8.2, true);
            const rightX = colXs[idx] + colWidths[idx] - 6 - w;
            stream += `BT /F2 8.2 Tf ${rightX.toFixed(2)} ${textY.toFixed(2)} Td (${escapePdfText(h)}) Tj ET\n`;
        }
    });

    // Baris Data (Tanggal 1 .. tanggal akhir bulan)
    const rowH = 19.5;
    let currentTop = headerBottom;

    data.days.forEach((day, idx) => {
        const rowBottom = currentTop - rowH;

        // Warna selang-seling
        if (idx % 2 === 1) {
            stream += `0.97 0.98 0.99 rg ${MARGIN_X} ${rowBottom.toFixed(2)} ${TABLE_W.toFixed(2)} ${rowH} re f\n`;
        }
        stream += `0.86 0.89 0.93 RG 0.4 w ${MARGIN_X} ${rowBottom.toFixed(2)} m ${MARGIN_X + TABLE_W} ${rowBottom.toFixed(2)} l S\n`;

        const vals = [
            `Tanggal ${day.day}`,
            formatMonthlyRupiah(day.total_cogs),
            formatMonthlyRupiah(day.total_sales),
            formatMonthlyRupiah(day.total_expenses),
            formatMonthlyRupiah(day.net_profit),
        ];

        const textY = rowBottom + 6;
        vals.forEach((val, colIdx) => {
            const isNetProfit = colIdx === 4;
            const isNeg = isNetProfit && day.net_profit < 0;
            if (isNeg) {
                stream += `0.78 0.12 0.16 rg\n`;
            } else {
                stream += `0.12 0.15 0.22 rg\n`;
            }

            if (colIdx === 0) {
                stream += `BT /F2 8.2 Tf ${(colXs[colIdx] + 6).toFixed(2)} ${textY.toFixed(2)} Td (${escapePdfText(val)}) Tj ET\n`;
            } else {
                const fontTag = isNetProfit ? '/F2' : '/F1';
                const w = estimateHelveticaWidth(val, 8.2, isNetProfit);
                const rightX = colXs[colIdx] + colWidths[colIdx] - 6 - w;
                stream += `BT ${fontTag} 8.2 Tf ${rightX.toFixed(2)} ${textY.toFixed(2)} Td (${escapePdfText(val)}) Tj ET\n`;
            }
        });

        currentTop = rowBottom;
    });

    // Baris Total Keseluruhan (1 Bulan)
    const totalH = 24;
    const totalBottom = currentTop - totalH;
    stream += `0.90 0.96 0.93 rg ${MARGIN_X} ${totalBottom.toFixed(2)} ${TABLE_W.toFixed(2)} ${totalH} re f\n`;
    stream += `0.55 0.65 0.60 RG 0.8 w ${MARGIN_X} ${totalBottom.toFixed(2)} ${TABLE_W.toFixed(2)} ${totalH} re S\n`;

    const totalVals = [
        'Total Keseluruhan',
        formatMonthlyRupiah(data.totals.total_cogs),
        formatMonthlyRupiah(data.totals.total_sales),
        formatMonthlyRupiah(data.totals.total_expenses),
        formatMonthlyRupiah(data.totals.net_profit),
    ];

    const totalTextY = totalBottom + 8;
    totalVals.forEach((val, colIdx) => {
        const isNeg = colIdx === 4 && data.totals.net_profit < 0;
        stream += isNeg ? `0.75 0.10 0.14 rg\n` : `0.05 0.25 0.16 rg\n`;

        if (colIdx === 0) {
            stream += `BT /F2 8.5 Tf ${(colXs[colIdx] + 6).toFixed(2)} ${totalTextY.toFixed(2)} Td (${escapePdfText(val)}) Tj ET\n`;
        } else {
            const w = estimateHelveticaWidth(val, 8.5, true);
            const rightX = colXs[colIdx] + colWidths[colIdx] - 6 - w;
            stream += `BT /F2 8.5 Tf ${rightX.toFixed(2)} ${totalTextY.toFixed(2)} Td (${escapePdfText(val)}) Tj ET\n`;
        }
    });

    // Garis vertikal pembatas kolom
    stream += `0.82 0.85 0.90 RG 0.4 w\n`;
    for (let i = 0; i <= colWidths.length; i++) {
        const vx = i < colWidths.length ? colXs[i] : MARGIN_X + TABLE_W;
        stream += `${vx.toFixed(2)} ${totalBottom.toFixed(2)} m ${vx.toFixed(2)} ${headerTop.toFixed(2)} l S\n`;
    }

    // Footer halaman
    stream += `0.45 0.50 0.58 rg\n`;
    stream += `BT /F1 7.5 Tf ${MARGIN_X} 26 Td (${escapePdfText('Rumus: Laba Bersih = Total Barang Laku - Total Modal Barang Laku - Pengeluaran')}) Tj ET\n`;

    // Konstruksi Dokumen PDF 1.4 Standar
    const objects: string[] = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>`,
        `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`,
    ];

    let pdfText = '%PDF-1.4\n';
    const offsets: number[] = [];

    for (let i = 0; i < objects.length; i++) {
        offsets.push(pdfText.length);
        pdfText += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }

    const xrefOffset = pdfText.length;
    pdfText += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;

    for (const off of offsets) {
        pdfText += `${String(off).padStart(10, '0')} 00000 n \n`;
    }

    pdfText += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    return new Blob([pdfText], { type: 'application/pdf' });
}

/**
 * Ekspor & langsung unduh Rekap Bulanan sebagai file PDF
 */
export function exportMonthlyPdf(data: MonthlySettlementData, ledgerLabel?: string): string {
    const filename = getMonthlyReportFilename(data.month, data.year, 'pdf', ledgerLabel);
    const blob = generateMonthlyPdfBlob(data, ledgerLabel);
    downloadBlob(blob, filename);
    return filename;
}

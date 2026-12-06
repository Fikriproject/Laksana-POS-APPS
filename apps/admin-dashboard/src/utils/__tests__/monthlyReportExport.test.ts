import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import {
    MonthlySettlementData,
    formatMonthlyRupiah,
    getMonthlyReportFilename,
    generateMonthlyPdfBlob,
    buildMonthlyWorkbook,
    exportMonthlyExcel,
} from '../monthlyReportExport';

describe('monthlyReportExport (Rekap Bulanan Excel & PDF)', () => {
    const sampleData: MonthlySettlementData = {
        year: 2026,
        month: 11,
        days_in_month: 30,
        days: Array.from({ length: 30 }, (_, idx) => {
            const day = idx + 1;
            const date = `2026-11-${String(day).padStart(2, '0')}`;
            if (day === 1) {
                return { day, date, total_cogs: 100000, total_sales: 150000, total_expenses: 20000, net_profit: 30000 };
            }
            if (day === 2) {
                return { day, date, total_cogs: 50000, total_sales: 60000, total_expenses: 15000, net_profit: -5000 };
            }
            return { day, date, total_cogs: 0, total_sales: 0, total_expenses: 0, net_profit: 0 };
        }),
        totals: {
            total_cogs: 150000,
            total_sales: 210000,
            total_expenses: 35000,
            net_profit: 25000,
        },
    };

    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('formats automatic filenames matching Rekap-Bulanan-November-2026.xlsx/.pdf', () => {
        expect(getMonthlyReportFilename(11, 2026, 'xlsx')).toBe('Rekap-Bulanan-November-2026.xlsx');
        expect(getMonthlyReportFilename(11, 2026, 'pdf')).toBe('Rekap-Bulanan-November-2026.pdf');
        expect(getMonthlyReportFilename(12, 2026, 'xlsx')).toBe('Rekap-Bulanan-Desember-2026.xlsx');
    });

    it('formats Rupiah cleanly including Rp0 and negative values', () => {
        expect(formatMonthlyRupiah(0)).toBe('Rp0');
        expect(formatMonthlyRupiah(150000)).toBe('Rp150.000');
        expect(formatMonthlyRupiah(-5000)).toBe('-Rp5.000');
    });

    it('generates valid A4 PDF blob containing all dates, columns, and totals', async () => {
        const blob = generateMonthlyPdfBlob(sampleData);
        expect(blob.type).toBe('application/pdf');
        const text = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = reject;
            reader.readAsText(blob);
        });
        expect(text.startsWith('%PDF-1.4')).toBe(true);
        expect(text).toContain('REKAP BULANAN - NOVEMBER 2026');
        expect(text).toContain('Tanggal 1');
        expect(text).toContain('Tanggal 30');
        expect(text).toContain('Total Modal Barang Laku');
        expect(text).toContain('Total Barang Laku');
        expect(text).toContain('Pengeluaran');
        expect(text).toContain('Laba Bersih');
        expect(text).toContain('Total Keseluruhan');
        expect(text).toContain('Rp150.000');
        expect(text).toContain('Rp210.000');
        expect(text).toContain('Rp35.000');
        expect(text).toContain('Rp25.000');
        expect(text).toContain('%%EOF');
    });

    it('builds Excel workbook and exports with exact 5 columns, 30 days, and monthly totals', () => {
        const { workbook, filename } = buildMonthlyWorkbook(sampleData);

        expect(filename).toBe('Rekap-Bulanan-November-2026.xlsx');

        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const sheetRows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 });

        expect(sheetRows[2]).toEqual([
            'Tanggal',
            'Total Modal Barang Laku',
            'Total Barang Laku',
            'Pengeluaran',
            'Laba Bersih',
        ]);
        expect(sheetRows[3]).toEqual(['Tanggal 1', 100000, 150000, 20000, 30000]);
        expect(sheetRows[4]).toEqual(['Tanggal 2', 50000, 60000, 15000, -5000]);
        expect(sheetRows[32]).toEqual(['Tanggal 30', 0, 0, 0, 0]);
        expect(sheetRows[33]).toEqual(['Total Keseluruhan', 150000, 210000, 35000, 25000]);

        vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() });
        expect(exportMonthlyExcel(sampleData)).toBe('Rekap-Bulanan-November-2026.xlsx');
    });
});

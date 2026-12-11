import React, { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import api from '../services/api';
import { formatRupiah, formatDateTime, formatTime } from '../utils/format';
import {
    INDONESIAN_MONTHS,
    MonthlySettlementData,
    formatMonthlyRupiah,
    exportMonthlyExcel,
    exportMonthlyPdf,
    getMonthlyMonthName,
} from '../utils/monthlyReportExport';
import PrintableZReport, { ZReportData } from '../components/PrintableZReport';
import PrintableReceipt from '../components/PrintableReceipt';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';
import {
    isWebUsbSupported,
    getPairedUsbDevice,
    printReceiptUsb,
    printZReportUsb
} from '../utils/webUsbPrinter';

interface DashboardContextType {
    toggleSidebar: () => void;
}

export const DailySettlementPage = () => {
    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const { user, hasPermission } = useAuth();

    const isAdmin = user?.role === 'admin';
    const canConfirmQris = isAdmin || user?.role === 'manager';
    const canViewProfit = hasPermission('settlement.view_profit');
    const canViewCash = hasPermission('settlement.view_cash');
    const canCloseShift = hasPermission('settlement.close_shift');

    // Mode section halaman: Rekap Harian (default) atau Rekap Bulanan (khusus Admin)
    const [pageSection, setPageSection] = useState<'daily' | 'monthly'>('daily');
    
    // Default: Hari ini (YYYY-MM-DD waktu lokal, bukan UTC)
    const getLocalTodayDate = () => {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const [selectedDate, setSelectedDate] = useState<string>(getLocalTodayDate);

    const [loading, setLoading] = useState<boolean>(true);
    const [settlementData, setSettlementData] = useState<any>(null);
    const [activeTab, setActiveTab] = useState<'orders' | 'hvs' | 'peci' | 'qris' | 'expenses' | 'shifts'>('orders');
    const [selectedReceipt, setSelectedReceipt] = useState<any>(null);
    const [qrisActionId, setQrisActionId] = useState<string | null>(null);
    const [pendingCancelQris, setPendingCancelQris] = useState<any | null>(null);

    // State khusus Rekap Bulanan (Admin)
    const currentYear = new Date().getFullYear();
    const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
    const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
    const [monthlyLedger, setMonthlyLedger] = useState<'utama' | 'hvs' | 'peci'>('utama');
    const [monthlyLoading, setMonthlyLoading] = useState<boolean>(false);
    const [monthlyData, setMonthlyData] = useState<MonthlySettlementData | null>(null);
    const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState<boolean>(false);
    const downloadMenuRef = useRef<HTMLDivElement | null>(null);

    const yearOptions: number[] = [];
    for (let y = Math.min(2024, currentYear - 1); y <= currentYear + 1; y++) {
        yearOptions.push(y);
    }

    // Fetch data Rekap Harian setiap kali tanggal berubah
    const fetchSettlement = async (date: string) => {
        setLoading(true);
        try {
            const res = await api.get(`/reports/daily-settlement?date=${date}`);
            setSettlementData(res.data.data);
        } catch (error: any) {
            console.error('Failed to fetch daily settlement:', error);
            toast.error(error.response?.data?.message || 'Gagal memuat rekap harian');
        } finally {
            setLoading(false);
        }
    };

    const handleConfirmQrisPayment = async (ord: any) => {
        if (!ord?.id || qrisActionId) return;
        setQrisActionId(ord.id);
        try {
            await api.post(`/orders/${ord.id}/confirm-payment`);
            toast.success(`QRIS #${ord.order_number} dikonfirmasi Masuk & Lunas!`);
            await fetchSettlement(selectedDate);
        } catch (error: any) {
            console.error('Failed to confirm QRIS payment:', error);
            toast.error(error.response?.data?.message || 'Gagal mengkonfirmasi pembayaran QRIS');
        } finally {
            setQrisActionId(null);
        }
    };

    const handleCancelPendingQris = async () => {
        if (!pendingCancelQris?.id || qrisActionId) return;
        const target = pendingCancelQris;
        setQrisActionId(target.id);
        try {
            await api.post(`/orders/${target.id}/cancel`);
            toast.success(`Transaksi pending #${target.order_number} dibatalkan & stok dikembalikan.`);
            setPendingCancelQris(null);
            await fetchSettlement(selectedDate);
        } catch (error: any) {
            console.error('Failed to cancel pending QRIS order:', error);
            toast.error(error.response?.data?.message || 'Gagal membatalkan transaksi pending');
        } finally {
            setQrisActionId(null);
        }
    };

    // Fetch data Rekap Bulanan (khusus Admin)
    const fetchMonthlySettlement = async (year: number, month: number) => {
        if (!isAdmin) return;
        setMonthlyLoading(true);
        try {
            const res = await api.get(`/reports/monthly-settlement?year=${year}&month=${month}`);
            setMonthlyData(res.data.data);
        } catch (error: any) {
            console.error('Failed to fetch monthly settlement:', error);
            toast.error(error.response?.data?.message || 'Gagal memuat rekap bulanan');
            setMonthlyData(null);
        } finally {
            setMonthlyLoading(false);
        }
    };

    useEffect(() => {
        fetchSettlement(selectedDate);
    }, [selectedDate]);

    useEffect(() => {
        if (isAdmin && pageSection === 'monthly') {
            fetchMonthlySettlement(selectedYear, selectedMonth);
        }
    }, [isAdmin, pageSection, selectedYear, selectedMonth]);

    useEffect(() => {
        if (!isAdmin && pageSection === 'monthly') {
            setPageSection('daily');
        }
    }, [isAdmin, pageSection]);

    // Tutup dropdown Download saat klik di luar
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (downloadMenuRef.current && !downloadMenuRef.current.contains(event.target as Node)) {
                setIsDownloadMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleDownloadMonthly = (format: 'xlsx' | 'pdf') => {
        if (!monthlyData) {
            toast.error('Data rekap bulanan belum tersedia untuk diunduh.');
            return;
        }
        setIsDownloadMenuOpen(false);
        try {
            const activeSub =
                monthlyLedger === 'hvs'
                    ? monthlyData.sub_ledgers?.hvs
                    : monthlyLedger === 'peci'
                    ? monthlyData.sub_ledgers?.peci
                    : null;
            const exportPayload: MonthlySettlementData = activeSub
                ? {
                      year: monthlyData.year,
                      month: monthlyData.month,
                      days_in_month: monthlyData.days_in_month,
                      days: activeSub.days,
                      totals: activeSub.totals,
                  }
                : monthlyData;
            const ledgerLabel =
                monthlyLedger === 'hvs' ? 'HVS' : monthlyLedger === 'peci' ? 'Peci' : undefined;
            const filename =
                format === 'xlsx'
                    ? exportMonthlyExcel(exportPayload, ledgerLabel)
                    : exportMonthlyPdf(exportPayload, ledgerLabel);
            toast.success(`Berhasil mengunduh ${filename}`);
        } catch (err) {
            console.error('Gagal mengunduh rekap bulanan:', err);
            toast.error('Gagal membuat file unduhan rekap bulanan.');
        }
    };

    const handleOpenReceiptModal = (ord: any) => {
        const fullItems = ord.all_items && ord.all_items.length > 0 ? ord.all_items : ord.items;
        setSelectedReceipt({
            ...ord,
            items: fullItems,
            total_amount: ord.full_total_amount ?? ord.total_amount,
        });
    };

    // Format tanggal ramah bahasa Indonesia
    const formatDisplayDate = (dateStr: string) => {
        try {
            const d = new Date(dateStr + 'T00:00:00');
            return d.toLocaleDateString('id-ID', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            });
        } catch {
            return dateStr;
        }
    };

    const handleSetToday = () => {
        const now = new Date();
        const dStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        setSelectedDate(dStr);
    };

    const handleSetYesterday = () => {
        const now = new Date();
        now.setDate(now.getDate() - 1);
        const dStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        setSelectedDate(dStr);
    };

    // Data Z-Report untuk cetak thermal / print
    const zReportPrintData: ZReportData | null = settlementData ? {
        title: `REKAP HARIAN - ${formatDisplayDate(selectedDate)}`,
        shift: settlementData.shifts && settlementData.shifts.length > 0 ? {
            id: settlementData.shifts[0].id,
            user_name: settlementData.shifts.map((s: any) => s.user_name).filter(Boolean).join(', ') || 'Semua Kasir',
            started_at: settlementData.shifts[0].started_at,
            ended_at: settlementData.shifts[settlementData.shifts.length - 1].ended_at,
            opening_cash: settlementData.cash_drawer.total_opening_cash,
            closing_cash: settlementData.cash_drawer.actual_cash
        } : undefined,
        cash_drawer: {
            opening_cash: settlementData.cash_drawer.total_opening_cash,
            cash_sales: settlementData.cash_drawer.cash_sales,
            non_cash_sales: settlementData.summary.non_cash_sales,
            total_expenses: settlementData.cash_drawer.total_expenses,
            expected_cash: settlementData.cash_drawer.expected_cash,
            actual_cash: settlementData.cash_drawer.actual_cash,
            cash_difference: settlementData.cash_drawer.cash_difference
        },
        sales_summary: settlementData.summary,
        expenses: settlementData.expenses
    } : null;

    const [printMode, setPrintMode] = useState<'zreport' | 'receipt'>('zreport');

    const handlePrintZReport = async () => {
        if (!settlementData) return;

        let printerConfig: any = {
            paperWidth: '80mm',
            autoCut: true,
            openCashDrawer: true,
            storeName: 'Kasir Laksana',
            storeAddress: 'Kramat Dukupuntang',
            storePhone: '+62 851-8316-7100'
        };
        try {
            const saved = localStorage.getItem('pos_printer_settings');
            if (saved) printerConfig = { ...printerConfig, ...JSON.parse(saved) };
        } catch (e) {}

        const pairedUsb = isWebUsbSupported() ? await getPairedUsbDevice() : null;
        const shouldUseUsb = isWebUsbSupported() && (printerConfig.connectionType === 'usb' || !!pairedUsb);

        if (shouldUseUsb && zReportPrintData) {
            try {
                toast.loading('Mencetak Z-Report via USB OTG...', { id: 'settlement-zreport-job' });
                await printZReportUsb(zReportPrintData, printerConfig);
                toast.success('Laporan Z-Report berhasil dicetak via USB OTG!', { id: 'settlement-zreport-job' });
                return;
            } catch (usbErr: any) {
                console.error('Gagal cetak Z-Report via USB OTG:', usbErr);
                toast.dismiss('settlement-zreport-job');
                toast.error(usbErr.message || 'Gagal cetak Z-Report via USB');
                return;
            }
        }

        setPrintMode('zreport');
        setTimeout(() => {
            window.print();
        }, 250);
    };

    const handlePrintReceipt = async () => {
        if (!selectedReceipt) return;

        let printerConfig: any = {
            paperWidth: '80mm',
            receiptCopies: 1,
            autoCut: true,
            openCashDrawer: true,
            storeName: 'Kasir Laksana',
            storeAddress: 'Kramat Dukupuntang',
            storePhone: '+62 851-8316-7100',
            receiptFooter: 'Barang yang sudah dibeli tidak dapat ditukar/dikembalikan'
        };
        try {
            const saved = localStorage.getItem('pos_printer_settings');
            if (saved) printerConfig = { ...printerConfig, ...JSON.parse(saved) };
        } catch (e) {}

        const pairedUsb = isWebUsbSupported() ? await getPairedUsbDevice() : null;
        const shouldUseUsb = isWebUsbSupported() && (printerConfig.connectionType === 'usb' || !!pairedUsb);

        if (shouldUseUsb) {
            try {
                toast.loading('Mencetak nota via USB OTG...', { id: 'settlement-receipt-job' });
                await printReceiptUsb(selectedReceipt, printerConfig);
                toast.success('Nota berhasil dicetak via USB OTG!', { id: 'settlement-receipt-job' });
                return;
            } catch (usbErr: any) {
                console.error('Gagal cetak via USB OTG:', usbErr);
                toast.dismiss('settlement-receipt-job');
                toast.error(usbErr.message || 'Gagal cetak via USB');
                return;
            }
        }

        setPrintMode('receipt');
        setTimeout(() => {
            window.print();
        }, 250);
    };

    return (
        <>
            {/* Thermal Print Template (Z-Report or Receipt) */}
            {printMode === 'zreport' ? (
                <PrintableZReport data={zReportPrintData} />
            ) : (
                <PrintableReceipt order={selectedReceipt} />
            )}

            {/* Modal Detail Nota untuk Cetak Ulang */}
            {selectedReceipt && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-shade/70 print:hidden">
                    <div className="dusk-surface rounded-2xl w-full max-w-md p-5">
                        <div className="flex items-center justify-between pb-3 border-b border-rule">
                            <div>
                                <h3 className="font-display font-medium text-ink text-base">Detail Nota {selectedReceipt.order_number}</h3>
                                <p className="text-xs text-muted tabular-nums">{formatDateTime(selectedReceipt.created_at)}</p>
                            </div>
                            <button
                                onClick={() => setSelectedReceipt(null)}
                                className="text-muted hover:text-ink p-1 rounded-lg"
                            >
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        <div className="py-4 space-y-2 max-h-[60vh] overflow-y-auto">
                            <div className="flex justify-between text-xs text-muted pb-1 border-b border-rule">
                                <span>Kasir: <strong className="text-ink">{selectedReceipt.cashier_name || 'Admin'}</strong></span>
                                <span>Metode: <strong className="text-ink capitalize">{selectedReceipt.payment_method}</strong></span>
                            </div>

                            <div className="space-y-2 pt-2">
                                {selectedReceipt.items && selectedReceipt.items.map((item: any, i: number) => (
                                    <div key={i} className="flex justify-between text-xs">
                                        <div>
                                            <p className="font-semibold text-ink">{item.product_name}</p>
                                            <p className="text-[11px] text-muted tabular-nums">{item.quantity} x {formatRupiah(item.unit_price)}</p>
                                        </div>
                                        <p className="font-bold text-ink tabular-nums">{formatRupiah(item.subtotal)}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="border-t border-rule pt-3 space-y-1 text-xs">
                                {selectedReceipt.discount_amount > 0 && (
                                    <div className="flex justify-between text-danger-ink">
                                        <span>Diskon:</span>
                                        <span className="tabular-nums">-{formatRupiah(selectedReceipt.discount_amount)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between font-bold text-sm text-ink pt-1">
                                    <span>Total Tagihan:</span>
                                    <span className="text-primary tabular-nums">{formatRupiah(selectedReceipt.total_amount)}</span>
                                </div>
                                <div className="flex justify-between text-muted">
                                    <span>Uang Diterima:</span>
                                    <span className="tabular-nums">{formatRupiah(selectedReceipt.amount_paid || selectedReceipt.total_amount)}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-2 pt-3 border-t border-rule">
                            <button
                                onClick={() => setSelectedReceipt(null)}
                                className="flex-1 py-2 text-xs font-semibold rounded-xl border border-rule text-ink hover:bg-paper-3 transition-colors"
                            >
                                Tutup
                            </button>
                            <button
                                onClick={handlePrintReceipt}
                                className="dusk-btn-primary flex-1 py-2 text-xs min-h-0"
                            >
                                <span className="material-symbols-outlined text-[16px]">print</span>
                                Cetak Nota
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Konten Halaman Layar */}
            <div className="flex-1 flex flex-col h-full overflow-hidden bg-paper text-ink font-sans print:hidden">
                {/* Header Atas */}
                <header className="border-b border-rule px-4 sm:px-6 py-3.5 bg-paper-2 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={toggleSidebar}
                            className="inline-flex items-center justify-center size-10 -ml-1 text-muted hover:text-ink rounded-lg hover:bg-paper-3 transition-colors"
                            title="Buka Menu"
                        >
                            <span className="material-symbols-outlined text-[22px]">menu</span>
                        </button>
                        <div>
                            <h1 className="font-display text-lg sm:text-xl font-medium text-ink flex items-center gap-2">
                                <span className="material-symbols-outlined text-primary text-[22px]">
                                    {pageSection === 'monthly' && isAdmin ? 'calendar_month' : 'receipt_long'}
                                </span>
                                <span>Rekap Harian &amp; Tutup Buku</span>
                            </h1>
                            <p className="text-xs text-muted">
                                {pageSection === 'monthly' && isAdmin
                                    ? `Rekap Bulanan: ${getMonthlyMonthName(selectedMonth)} ${selectedYear}`
                                    : formatDisplayDate(selectedDate)}
                            </p>
                        </div>
                    </div>

                    {/* Filter Tanggal & Tombol Cetak & Theme & User */}
                    <div className="flex items-center flex-wrap gap-2 sm:gap-2.5">
                        {isAdmin && (
                            <div className="flex items-center bg-paper-3 border border-rule rounded-lg p-1 gap-1">
                                <button
                                    type="button"
                                    onClick={() => setPageSection('daily')}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                                        pageSection === 'daily'
                                            ? 'bg-primary text-primary-ink'
                                            : 'text-ink-2 hover:text-ink'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[15px]">today</span>
                                    <span>Rekap Harian</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPageSection('monthly')}
                                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
                                        pageSection === 'monthly'
                                            ? 'bg-primary text-primary-ink'
                                            : 'text-ink-2 hover:text-ink'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[15px]">calendar_month</span>
                                    <span>Rekap Bulanan</span>
                                </button>
                            </div>
                        )}

                        {pageSection === 'daily' && (
                            <>
                                <div className="flex items-center bg-paper-3 border border-rule rounded-lg p-1 gap-1">
                                    <button
                                        type="button"
                                        onClick={handleSetToday}
                                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                                            selectedDate === getLocalTodayDate()
                                                ? 'bg-primary text-primary-ink'
                                                : 'text-ink-2 hover:text-ink'
                                        }`}
                                    >
                                        Hari Ini
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSetYesterday}
                                        className="px-3 py-1.5 text-xs font-medium rounded-md text-ink-2 hover:text-ink transition-colors"
                                    >
                                        Kemarin
                                    </button>
                                    <div className="w-px h-4 bg-rule mx-0.5" />
                                    <input
                                        type="date"
                                        value={selectedDate}
                                        onChange={(e) => setSelectedDate(e.target.value)}
                                        className="px-2 py-1 text-xs font-medium bg-transparent text-ink num focus:outline-none"
                                    />
                                </div>

                                {canCloseShift && (
                                    <button
                                        type="button"
                                        onClick={handlePrintZReport}
                                        disabled={loading || !settlementData}
                                        className="dusk-btn-primary h-9 px-3.5 text-xs"
                                    >
                                        <span className="material-symbols-outlined text-[16px]">print</span>
                                        <span className="hidden sm:inline">Cetak Rekap</span> (Z-Report)
                                    </button>
                                )}
                            </>
                        )}

                        <div className="flex items-center gap-2 ml-auto sm:ml-0">
                            <ThemeToggle />
                            <UserMenu />
                        </div>
                    </div>
                </header>

                {/* Body Konten */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
                    {isAdmin && pageSection === 'monthly' ? (
                        <div className="space-y-5 max-w-[1400px] mx-auto">
                            <div className="bg-paper-2 border border-rule rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div>
                                    <h2 className="font-display text-base sm:text-lg font-medium text-ink">
                                        Rekap Bulanan: {getMonthlyMonthName(selectedMonth)} {selectedYear}
                                    </h2>
                                    <p className="text-xs text-muted mt-0.5">
                                        Rangkuman penjualan, modal barang laku, pengeluaran, dan laba bersih per tanggal.
                                    </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5">
                                    <div className="relative">
                                        <select
                                            aria-label="Pilih Bulan"
                                            value={selectedMonth}
                                            onChange={(e) => setSelectedMonth(Number(e.target.value))}
                                            className="dusk-input appearance-none h-10 pl-3.5 pr-9 text-xs sm:text-sm font-medium cursor-pointer"
                                        >
                                            {INDONESIAN_MONTHS.map((mName, idx) => (
                                                <option key={mName} value={idx + 1}>
                                                    {mName}
                                                </option>
                                            ))}
                                        </select>
                                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-muted">
                                            <span className="material-symbols-outlined text-[18px]">expand_more</span>
                                        </div>
                                    </div>

                                    <div className="relative">
                                        <select
                                            aria-label="Pilih Tahun"
                                            value={selectedYear}
                                            onChange={(e) => setSelectedYear(Number(e.target.value))}
                                            className="dusk-input appearance-none h-10 pl-3.5 pr-9 text-xs sm:text-sm font-medium num cursor-pointer"
                                        >
                                            {yearOptions.map((y) => (
                                                <option key={y} value={y}>
                                                    {y}
                                                </option>
                                            ))}
                                        </select>
                                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-muted">
                                            <span className="material-symbols-outlined text-[18px]">expand_more</span>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => fetchMonthlySettlement(selectedYear, selectedMonth)}
                                        disabled={monthlyLoading}
                                        className="h-10 px-3 rounded-lg border border-rule bg-paper text-ink-2 hover:text-ink transition-colors flex items-center justify-center disabled:opacity-55"
                                        title="Muat ulang data bulan ini"
                                    >
                                        <span className={`material-symbols-outlined text-[18px] ${monthlyLoading ? 'animate-spin' : ''}`}>
                                            refresh
                                        </span>
                                    </button>

                                    <div className="relative" ref={downloadMenuRef}>
                                        <button
                                            type="button"
                                            onClick={() => setIsDownloadMenuOpen((prev) => !prev)}
                                            disabled={monthlyLoading || !monthlyData}
                                            className="dusk-btn-primary h-10 px-4 text-xs sm:text-sm"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">download</span>
                                            <span>Download Rekap Bulanan</span>
                                            <span className="material-symbols-outlined text-[16px]">expand_more</span>
                                        </button>

                                        {isDownloadMenuOpen && (
                                            <div className="absolute right-0 mt-2 w-60 rounded-xl bg-paper-2 border border-rule z-30 py-1 overflow-hidden motion-safe:animate-fade-in motion-reduce:animate-none">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDownloadMonthly('xlsx')}
                                                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-ink hover:bg-paper-3 flex items-center gap-2.5 transition-colors"
                                                >
                                                    <span className="material-symbols-outlined text-[18px] text-success">table_view</span>
                                                    <div>
                                                        <div>Download Excel (.xlsx)</div>
                                                        <div className="text-[11px] font-normal text-muted">
                                                            Rekap-Bulanan-{getMonthlyMonthName(selectedMonth)}-{selectedYear}.xlsx
                                                        </div>
                                                    </div>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDownloadMonthly('pdf')}
                                                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-ink hover:bg-paper-3 flex items-center gap-2.5 transition-colors border-t border-rule"
                                                >
                                                    <span className="material-symbols-outlined text-[18px] text-danger">picture_as_pdf</span>
                                                    <div>
                                                        <div>Download PDF (.pdf)</div>
                                                        <div className="text-[11px] font-normal text-muted">
                                                            Rekap-Bulanan-{getMonthlyMonthName(selectedMonth)}-{selectedYear}.pdf
                                                        </div>
                                                    </div>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div className="bg-paper-2 border border-rule rounded-xl overflow-hidden">
                                {monthlyLoading ? (
                                    <div className="p-16 flex flex-col items-center justify-center text-muted gap-3">
                                        <span className="material-symbols-outlined animate-spin text-3xl text-primary">progress_activity</span>
                                        <p className="text-sm font-medium">
                                            Memuat rekap bulan {getMonthlyMonthName(selectedMonth)} {selectedYear}…
                                        </p>
                                    </div>
                                ) : !monthlyData ? (
                                    <div className="p-12 text-center text-xs text-muted">
                                        Tidak ada data rekap bulanan untuk periode ini.
                                    </div>
                                ) : (() => {
                                    const activeMonthlyView =
                                        monthlyLedger === 'hvs' && monthlyData.sub_ledgers?.hvs
                                            ? monthlyData.sub_ledgers.hvs
                                            : monthlyLedger === 'peci' && monthlyData.sub_ledgers?.peci
                                            ? monthlyData.sub_ledgers.peci
                                            : { days: monthlyData.days, totals: monthlyData.totals };

                                    return (
                                    <div>
                                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-rule bg-paper-3/60">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {[
                                                    { key: 'utama' as const, label: 'Penjualan Utama', total: monthlyData.totals.total_sales },
                                                    { key: 'hvs' as const, label: 'Kas HVS', total: monthlyData.sub_ledgers?.hvs?.totals.total_sales ?? 0 },
                                                    { key: 'peci' as const, label: 'Kas Peci', total: monthlyData.sub_ledgers?.peci?.totals.total_sales ?? 0 },
                                                ].map((tab) => (
                                                    <button
                                                        key={tab.key}
                                                        type="button"
                                                        onClick={() => setMonthlyLedger(tab.key)}
                                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-2 border ${
                                                            monthlyLedger === tab.key
                                                                ? 'bg-primary text-primary-ink border-primary'
                                                                : 'bg-paper-2 text-ink-2 border-rule hover:border-primary/50'
                                                        }`}
                                                    >
                                                        <span>{tab.label}</span>
                                                        <span className={`text-xs num ${monthlyLedger === tab.key ? 'text-primary-ink/90' : 'text-muted'}`}>
                                                            {formatMonthlyRupiah(tab.total)}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                            <span className="text-xs text-muted">
                                                Rincian bulanan kelompok <strong>{monthlyLedger === 'hvs' ? 'HVS' : monthlyLedger === 'peci' ? 'Peci' : 'Utama'}</strong>
                                            </span>
                                        </div>

                                        <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs sm:text-sm">
                                            <thead className="bg-paper-3 text-muted border-b border-rule">
                                                <tr>
                                                    <th className="py-3 px-4 font-medium whitespace-nowrap">Tanggal</th>
                                                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Total Modal Barang Laku</th>
                                                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Total Barang Laku</th>
                                                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Pengeluaran</th>
                                                    <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Laba Bersih</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-rule">
                                                {activeMonthlyView.days.map((row) => (
                                                    <tr
                                                        key={row.date}
                                                        className="hover:bg-paper-3/60 transition-colors"
                                                    >
                                                        <td className="py-3 px-4 font-medium text-ink whitespace-nowrap num">
                                                            Tanggal {row.day}
                                                        </td>
                                                        <td className="py-3 px-4 text-right font-medium text-apricot-ink whitespace-nowrap num">
                                                            {formatMonthlyRupiah(row.total_cogs)}
                                                        </td>
                                                        <td className="py-3 px-4 text-right font-medium text-ink whitespace-nowrap num">
                                                            {formatMonthlyRupiah(row.total_sales)}
                                                        </td>
                                                        <td className="py-3 px-4 text-right font-medium text-danger-ink whitespace-nowrap num">
                                                            {formatMonthlyRupiah(row.total_expenses)}
                                                        </td>
                                                        <td
                                                            className={`py-3 px-4 text-right font-medium whitespace-nowrap num ${
                                                                row.net_profit < 0
                                                                    ? 'text-danger-ink'
                                                                    : row.net_profit > 0
                                                                    ? 'text-success-ink'
                                                                    : 'text-muted'
                                                            }`}
                                                        >
                                                            {formatMonthlyRupiah(row.net_profit)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                            <tfoot className="bg-success-bg/60 border-t border-rule">
                                                <tr>
                                                    <td className="py-3.5 px-4 font-medium text-ink whitespace-nowrap">
                                                        Total Keseluruhan (1 Bulan)
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-medium text-apricot-ink whitespace-nowrap num">
                                                        {formatMonthlyRupiah(activeMonthlyView.totals.total_cogs)}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-medium text-ink whitespace-nowrap num">
                                                        {formatMonthlyRupiah(activeMonthlyView.totals.total_sales)}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-medium text-danger-ink whitespace-nowrap num">
                                                        {formatMonthlyRupiah(activeMonthlyView.totals.total_expenses)}
                                                    </td>
                                                    <td
                                                        className={`py-3.5 px-4 text-right font-medium whitespace-nowrap num ${
                                                            activeMonthlyView.totals.net_profit < 0
                                                                ? 'text-danger-ink'
                                                                : 'text-success-ink'
                                                        }`}
                                                    >
                                                        {formatMonthlyRupiah(activeMonthlyView.totals.net_profit)}
                                                    </td>
                                                </tr>
                                            </tfoot>
                                        </table>
                                        </div>
                                    </div>
                                    );
                                })()}
                            </div>
                        </div>
                    ) : loading ? (
                        <div className="p-16 flex flex-col items-center justify-center text-muted gap-3">
                            <span className="material-symbols-outlined animate-spin text-3xl text-primary">progress_activity</span>
                            <p className="text-sm font-medium num">Memuat rekap data tanggal {selectedDate}…</p>
                        </div>
                    ) : !settlementData ? (
                        <div className="p-12 text-center text-muted">
                            Tidak ada data untuk tanggal ini.
                        </div>
                    ) : (
                        <>
                            {(settlementData.qris?.pending_count || 0) > 0 && (
                                <div className="bg-apricot-bg border border-apricot/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="flex items-start sm:items-center gap-3">
                                        <span className="material-symbols-outlined text-[22px] text-apricot-ink shrink-0">hourglass_top</span>
                                        <div>
                                            <h4 className="text-sm font-medium text-apricot-ink num">
                                                {settlementData.qris.pending_count} Transaksi QRIS Menunggu Konfirmasi ({formatRupiah(settlementData.qris.pending_amount || 0)})
                                            </h4>
                                            <p className="text-xs text-apricot-ink/90 mt-0.5">
                                                Belum dihitung ke penjualan lunas. Periksa mutasi QRIS lalu klik <strong>Uang Masuk &amp; Lunas</strong> di tab Transaksi QRIS.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('qris')}
                                        className="px-3.5 py-2 rounded-lg bg-apricot text-shade text-xs font-medium shrink-0 self-start sm:self-center inline-flex items-center gap-1.5"
                                    >
                                        <span>Buka Pending QRIS</span>
                                        <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                                    </button>
                                </div>
                            )}

                            {/* Ruled KPI Summary Bar */}
                            <div className="bg-paper-2 border border-rule rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-rule overflow-hidden">
                                <div className="p-4 sm:p-5 flex flex-col justify-between gap-2">
                                    <div className="flex items-center gap-2 text-muted text-xs font-medium">
                                        <span className="material-symbols-outlined text-[18px] text-primary">payments</span>
                                        <span>Penjualan Utama (Non-HVS/Peci)</span>
                                    </div>
                                    <p className="font-display text-xl sm:text-2xl font-medium text-ink num">
                                        {formatRupiah(settlementData.summary.net_sales)}
                                    </p>
                                    <p className="text-xs text-muted num">
                                        {settlementData.summary.total_orders} Transaksi Utama
                                    </p>
                                </div>

                                {canViewProfit ? (
                                    <div className="p-4 sm:p-5 flex flex-col justify-between gap-2">
                                        <div className="flex items-center gap-2 text-muted text-xs font-medium">
                                            <span className="material-symbols-outlined text-[18px] text-apricot">inventory</span>
                                            <span>Modal Barang (HPP)</span>
                                        </div>
                                        <p className="font-display text-xl sm:text-2xl font-medium text-ink num">
                                            {formatRupiah(settlementData.summary.total_cogs)}
                                        </p>
                                        <p className="text-xs text-muted">
                                            Modal kulakan produk
                                        </p>
                                    </div>
                                ) : (
                                    <div className="p-4 sm:p-5 flex flex-col justify-between gap-2">
                                        <div className="flex items-center gap-2 text-muted text-xs font-medium">
                                            <span className="material-symbols-outlined text-[18px] text-success">attach_money</span>
                                            <span>Penjualan Tunai</span>
                                        </div>
                                        <p className="font-display text-xl sm:text-2xl font-medium text-success-ink num">
                                            {formatRupiah(settlementData.summary.cash_sales)}
                                        </p>
                                        <p className="text-xs text-muted">
                                            Uang tunai diterima kasir
                                        </p>
                                    </div>
                                )}

                                <div className="p-4 sm:p-5 flex flex-col justify-between gap-2">
                                    <div className="flex items-center gap-2 text-muted text-xs font-medium">
                                        <span className="material-symbols-outlined text-[18px] text-danger">shopping_cart_checkout</span>
                                        <span>Kas Keluar Toko</span>
                                    </div>
                                    <p className="font-display text-xl sm:text-2xl font-medium text-danger-ink num">
                                        {formatRupiah(settlementData.summary.total_expenses)}
                                    </p>
                                    <p className="text-xs text-muted num">
                                        {settlementData.expenses.length} Catatan Biaya Toko
                                    </p>
                                </div>

                                {canViewProfit ? (
                                    <div className="p-4 sm:p-5 flex flex-col justify-between gap-2 bg-success-bg/50">
                                        <div className="flex items-center gap-2 text-success-ink text-xs font-medium">
                                            <span className="material-symbols-outlined text-[18px]">trending_up</span>
                                            <span>Laba Bersih Hari Ini</span>
                                        </div>
                                        <p className="font-display text-xl sm:text-2xl font-medium text-success-ink num">
                                            {formatRupiah(settlementData.summary.net_profit)}
                                        </p>
                                        <p className="text-xs text-success-ink/80">
                                            Keuntungan bersih masuk kas
                                        </p>
                                    </div>
                                ) : (
                                    <div className="p-4 sm:p-5 flex flex-col justify-between gap-2">
                                        <div className="flex items-center gap-2 text-muted text-xs font-medium">
                                            <span className="material-symbols-outlined text-[18px] text-primary">qr_code_2</span>
                                            <span>Non-Tunai (QRIS / Transfer)</span>
                                        </div>
                                        <p className="font-display text-xl sm:text-2xl font-medium text-primary num">
                                            {formatRupiah(settlementData.summary.non_cash_sales)}
                                        </p>
                                        <p className="text-xs text-muted">
                                            Pembayaran via QRIS &amp; Transfer
                                        </p>
                                    </div>
                                )}
                            </div>

                            {settlementData.sub_ledgers && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                    {([
                                        {
                                            key: 'hvs' as const,
                                            title: 'Kas Terpisah: Kertas HVS',
                                            icon: 'description',
                                            toneClass: 'border-primary/35 bg-primary-soft/50',
                                            iconClass: 'text-primary',
                                            data: settlementData.sub_ledgers.hvs,
                                        },
                                        {
                                            key: 'peci' as const,
                                            title: 'Kas Terpisah: Peci',
                                            icon: 'checkroom',
                                            toneClass: 'border-apricot/40 bg-apricot-bg/60',
                                            iconClass: 'text-apricot-ink',
                                            data: settlementData.sub_ledgers.peci,
                                        },
                                    ]).map((card) => (
                                        <button
                                            key={card.key}
                                            type="button"
                                            onClick={() => setActiveTab(card.key)}
                                            className={`text-left border rounded-xl p-4 transition-colors hover:border-primary flex items-center justify-between gap-4 ${card.toneClass}`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <span className={`material-symbols-outlined text-[22px] shrink-0 ${card.iconClass}`}>{card.icon}</span>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <h4 className="text-xs sm:text-sm font-medium text-ink truncate">{card.title}</h4>
                                                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-paper-2 border border-rule text-ink-2 num">
                                                            {card.data?.orders?.length || 0} nota
                                                        </span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-2 mt-1 num">
                                                        <span>Tunai: <strong>{formatRupiah(card.data?.summary?.cash_sales || 0)}</strong></span>
                                                        <span>Non-Tunai: <strong>{formatRupiah(card.data?.summary?.non_cash_sales || 0)}</strong></span>
                                                        {canViewProfit && (
                                                            <span>Laba: <strong>{formatRupiah(card.data?.summary?.net_profit || 0)}</strong></span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <div className="font-display text-sm sm:text-lg font-medium text-ink num">
                                                    {formatRupiah(card.data?.summary?.net_sales || 0)}
                                                </div>
                                                <div className="text-xs font-medium text-primary inline-flex items-center gap-1">
                                                    <span>Lihat rincian</span>
                                                    <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                                                </div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={() => setActiveTab('qris')}
                                className="w-full text-left border border-rule bg-paper-2 hover:border-primary rounded-xl p-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <span className="material-symbols-outlined text-[22px] text-primary shrink-0">qr_code_2</span>
                                    <div className="min-w-0">
                                        <div className="flex items-center flex-wrap gap-2">
                                            <h4 className="text-xs sm:text-sm font-medium text-ink">
                                                Rekap Pembayaran QRIS (Terpisah dari Uang Tunai Laci)
                                            </h4>
                                            {(settlementData.qris?.pending_count || 0) > 0 && (
                                                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-apricot-bg text-apricot-ink num">
                                                    {settlementData.qris.pending_count} pending ({formatRupiah(settlementData.qris.pending_amount || 0)})
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted mt-1 num">
                                            <span>QRIS Lunas:</span>
                                            <span>Utama <strong className="text-ink">{formatRupiah(settlementData.qris?.by_group?.utama?.completed || 0)}</strong></span>
                                            <span>HVS <strong className="text-ink">{formatRupiah(settlementData.qris?.by_group?.hvs?.completed || 0)}</strong></span>
                                            <span>Peci <strong className="text-ink">{formatRupiah(settlementData.qris?.by_group?.peci?.completed || 0)}</strong></span>
                                        </div>
                                    </div>
                                </div>
                                <div className="text-left sm:text-right shrink-0">
                                    <div className="font-display text-sm sm:text-lg font-medium text-primary num">
                                        {formatRupiah(settlementData.qris?.completed_amount || 0)}
                                    </div>
                                    <div className="text-xs font-medium text-primary inline-flex items-center gap-1 num">
                                        <span>{settlementData.qris?.completed_count || 0} QRIS Lunas</span>
                                        <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                                    </div>
                                </div>
                            </button>

                            {canViewCash && (
                            <div className="bg-paper-2 border border-rule rounded-xl p-5 sm:p-6">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-rule">
                                    <div className="flex items-center gap-3">
                                        <span className="material-symbols-outlined text-[22px] text-primary">point_of_sale</span>
                                        <div>
                                            <h3 className="font-display font-medium text-ink text-base">Rekonsiliasi Kas Laci Kasir</h3>
                                            <p className="text-xs text-muted">Pencocokan uang fisik di laci dengan catatan otomatis aplikasi</p>
                                        </div>
                                    </div>

                                    {settlementData.cash_drawer.actual_cash !== null ? (
                                        <div className={`px-3 py-1.5 rounded-lg border flex items-center gap-2 text-xs font-medium num ${
                                            settlementData.cash_drawer.cash_difference === 0
                                                ? 'bg-success-bg border-success/35 text-success-ink'
                                                : settlementData.cash_drawer.cash_difference < 0
                                                ? 'bg-danger-bg border-danger/35 text-danger-ink'
                                                : 'bg-primary-soft border-primary/35 text-primary'
                                        }`}>
                                            <span className="material-symbols-outlined text-[18px]">
                                                {settlementData.cash_drawer.cash_difference === 0 ? 'verified' : 'error'}
                                            </span>
                                            <span>
                                                {settlementData.cash_drawer.cash_difference === 0
                                                    ? 'Uang laci pas (selisih Rp 0)'
                                                    : `Selisih ${settlementData.cash_drawer.cash_difference > 0 ? '+' : ''}${formatRupiah(settlementData.cash_drawer.cash_difference)}`}
                                            </span>
                                        </div>
                                    ) : (
                                        <span className="text-xs font-medium px-3 py-1 rounded-lg bg-apricot-bg text-apricot-ink border border-apricot/35">
                                            Kasir Masih Terbuka (Belum Tutup Shift)
                                        </span>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-4 text-xs">
                                    <div className="p-3 bg-paper-3 rounded-lg border border-rule">
                                        <p className="text-muted mb-1">Modal Kas Awal</p>
                                        <p className="text-sm font-medium text-ink num">
                                            {formatRupiah(settlementData.cash_drawer.total_opening_cash)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-paper-3 rounded-lg border border-rule">
                                        <p className="text-muted mb-1">Penjualan Tunai (+)</p>
                                        <p className="text-sm font-medium text-success-ink num">
                                            {formatRupiah(settlementData.cash_drawer.cash_sales)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-paper-3 rounded-lg border border-rule">
                                        <p className="text-muted mb-1">Kas Keluar Toko (-)</p>
                                        <p className="text-sm font-medium text-danger-ink num">
                                            -{formatRupiah(settlementData.cash_drawer.total_expenses)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-primary-soft rounded-lg border border-primary/35">
                                        <p className="text-primary font-medium mb-1">Uang Sistem di Laci</p>
                                        <p className="text-sm font-medium text-primary num">
                                            {formatRupiah(settlementData.cash_drawer.expected_cash)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-paper-3 rounded-lg border border-rule">
                                        <p className="text-muted mb-1">Uang Fisik Dihitung</p>
                                        <p className="text-sm font-medium text-ink num">
                                            {settlementData.cash_drawer.actual_cash !== null
                                                ? formatRupiah(settlementData.cash_drawer.actual_cash)
                                                : '-'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                            )}

                            {/* Tabs Rincian Transaksi, Sub-Kategori HVS & Peci, QRIS, Pengeluaran, dan Shift */}
                            <div className="bg-paper-2 border border-rule rounded-xl overflow-hidden">
                                <div className="flex border-b border-rule px-4 pt-2 gap-2 overflow-x-auto">
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('orders')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                                            activeTab === 'orders'
                                                ? 'border-primary text-primary'
                                                : 'border-transparent text-muted hover:text-ink'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">receipt</span>
                                        <span>Daftar Transaksi ({settlementData.orders.length})</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('hvs')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                                            activeTab === 'hvs'
                                                ? 'border-primary text-primary'
                                                : 'border-transparent text-muted hover:text-ink'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">description</span>
                                        <span>Transaksi HVS ({settlementData.sub_ledgers?.hvs?.orders?.length || 0})</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('peci')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                                            activeTab === 'peci'
                                                ? 'border-apricot text-apricot-ink'
                                                : 'border-transparent text-muted hover:text-ink'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">checkroom</span>
                                        <span>Transaksi Peci ({settlementData.sub_ledgers?.peci?.orders?.length || 0})</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('qris')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                                            activeTab === 'qris'
                                                ? 'border-primary text-primary'
                                                : 'border-transparent text-muted hover:text-ink'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                                        <span>Transaksi QRIS ({(settlementData.qris?.pending_count || 0) + (settlementData.qris?.completed_count || 0)})</span>
                                        {(settlementData.qris?.pending_count || 0) > 0 && (
                                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-apricot-bg text-apricot-ink num">
                                                {settlementData.qris.pending_count} pending
                                            </span>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('expenses')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                                            activeTab === 'expenses'
                                                ? 'border-primary text-primary'
                                                : 'border-transparent text-muted hover:text-ink'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">payments</span>
                                        <span>Uang Kas Keluar ({settlementData.expenses.length})</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('shifts')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                                            activeTab === 'shifts'
                                                ? 'border-primary text-primary'
                                                : 'border-transparent text-muted hover:text-ink'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">lock_clock</span>
                                        <span>Riwayat Shift ({settlementData.shifts.length})</span>
                                    </button>
                                </div>

                                {(activeTab === 'orders' || activeTab === 'hvs' || activeTab === 'peci') && (() => {
                                    const activeSub =
                                        activeTab === 'hvs'
                                            ? settlementData.sub_ledgers?.hvs
                                            : activeTab === 'peci'
                                            ? settlementData.sub_ledgers?.peci
                                            : null;
                                    const displayedOrders = activeSub ? (activeSub.orders || []) : (settlementData.orders || []);
                                    const emptyMsg =
                                        activeTab === 'hvs'
                                            ? 'Belum ada penjualan item HVS pada tanggal ini.'
                                            : activeTab === 'peci'
                                            ? 'Belum ada penjualan item Peci pada tanggal ini.'
                                            : 'Tidak ada transaksi penjualan utama pada tanggal ini.';

                                    return (
                                        <div>
                                            {activeSub?.summary && (
                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 border-b border-rule bg-paper-3/60 text-xs">
                                                    <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                        <span className="text-muted block">Total Penjualan {activeTab === 'hvs' ? 'HVS' : 'Peci'}</span>
                                                        <span className="text-sm font-medium text-ink mt-0.5 block num">
                                                            {formatRupiah(activeSub.summary.net_sales)}
                                                        </span>
                                                    </div>
                                                    <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                        <span className="text-muted block">Uang Tunai (Kotak {activeTab === 'hvs' ? 'HVS' : 'Peci'})</span>
                                                        <span className="text-sm font-medium text-success-ink mt-0.5 block num">
                                                            {formatRupiah(activeSub.summary.cash_sales)}
                                                        </span>
                                                    </div>
                                                    <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                        <span className="text-muted block">Non-Tunai (QRIS/TF)</span>
                                                        <span className="text-sm font-medium text-primary mt-0.5 block num">
                                                            {formatRupiah(activeSub.summary.non_cash_sales)}
                                                        </span>
                                                    </div>
                                                    <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                        <span className="text-muted block">
                                                            {canViewProfit ? 'Laba Bersih' : 'Total Item Terjual'}
                                                        </span>
                                                        <span className="text-sm font-medium text-ink mt-0.5 block num">
                                                            {canViewProfit
                                                                ? formatRupiah(activeSub.summary.net_profit)
                                                                : `${activeSub.summary.total_qty || 0} item`}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="overflow-x-auto">
                                                {displayedOrders.length === 0 ? (
                                                    <p className="p-8 text-center text-xs text-muted">{emptyMsg}</p>
                                                ) : (
                                                    <table className="w-full text-left text-xs">
                                                        <thead className="bg-paper-3 text-muted border-b border-rule">
                                                            <tr>
                                                                <th className="py-3 px-4 font-medium">No. Nota</th>
                                                                <th className="py-3 px-4 font-medium">Jam</th>
                                                                <th className="py-3 px-4 font-medium">Kasir</th>
                                                                <th className="py-3 px-4 font-medium">Produk Dibeli</th>
                                                                <th className="py-3 px-4 font-medium">Metode</th>
                                                                <th className="py-3 px-4 font-medium text-right">
                                                                    {activeTab === 'hvs' ? 'Total HVS' : activeTab === 'peci' ? 'Total Peci' : 'Total Utama'}
                                                                </th>
                                                                <th className="py-3 px-4 font-medium text-center">Aksi</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-rule">
                                                            {displayedOrders.map((ord: any) => (
                                                                <tr key={`${activeTab}-${ord.id}`} className="hover:bg-paper-3/60 transition-colors">
                                                                    <td className="py-3 px-4 font-medium text-ink">
                                                                        <div className="font-mono">{ord.order_number}</div>
                                                                        {ord.is_mixed_order && (
                                                                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-primary-soft text-primary text-xs font-medium num">
                                                                                Nota Campur, Utuh {formatRupiah(ord.full_total_amount ?? ord.total_amount)}
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-muted num">
                                                                        {formatTime(ord.created_at)}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-ink-2 font-medium">
                                                                        {ord.cashier_name || 'Admin'}
                                                                    </td>
                                                                    <td className="py-3 px-4 max-w-xs truncate text-ink-2">
                                                                        {ord.items && ord.items.length > 0
                                                                            ? ord.items.map((it: any) => `${it.product_name} (${it.quantity})`).join(', ')
                                                                            : '-'}
                                                                    </td>
                                                                    <td className="py-3 px-4">
                                                                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                                                            ord.payment_method === 'cash'
                                                                                ? 'bg-success-bg text-success-ink'
                                                                                : 'bg-primary-soft text-primary'
                                                                        }`}>
                                                                            {ord.payment_method === 'qris' ? 'QRIS' : ord.payment_method === 'cash' ? 'Tunai' : ord.payment_method}
                                                                        </span>
                                                                    </td>
                                                                    <td className="py-3 px-4 font-medium text-right text-ink num">
                                                                        {formatRupiah(ord.group_total ?? ord.total_amount)}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-center">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleOpenReceiptModal(ord)}
                                                                            className="px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary-soft rounded-lg transition-colors"
                                                                        >
                                                                            Lihat Nota
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}

                                {activeTab === 'qris' && (() => {
                                    const qris = settlementData.qris || {
                                        pending_count: 0,
                                        pending_amount: 0,
                                        pending_orders: [],
                                        completed_count: 0,
                                        completed_amount: 0,
                                        completed_orders: [],
                                        by_group: {
                                            utama: { pending: 0, completed: 0 },
                                            hvs: { pending: 0, completed: 0 },
                                            peci: { pending: 0, completed: 0 },
                                        },
                                    };
                                    const pendingOrders = qris.pending_orders || [];
                                    const completedOrders = qris.completed_orders || [];

                                    const renderBreakdownBadges = (ord: any) => {
                                        const breakdown = ord.group_breakdown || {};
                                        const entries = Object.entries(breakdown).filter(([, val]) => Number(val) > 0);
                                        if (entries.length === 0) return <span className="text-muted">Utama</span>;
                                        return (
                                            <div className="flex flex-wrap gap-1">
                                                {entries.map(([grp, amt]) => (
                                                    <span
                                                        key={grp}
                                                        className={`px-2 py-0.5 rounded text-xs font-medium num ${
                                                            grp === 'hvs'
                                                                ? 'bg-primary-soft text-primary'
                                                                : grp === 'peci'
                                                                ? 'bg-apricot-bg text-apricot-ink'
                                                                : 'bg-paper-3 text-ink-2'
                                                        }`}
                                                    >
                                                        {grp === 'hvs' ? 'HVS' : grp === 'peci' ? 'Peci' : 'Utama'}: {formatRupiah(Number(amt))}
                                                    </span>
                                                ))}
                                            </div>
                                        );
                                    };

                                    return (
                                        <div className="divide-y divide-rule">
                                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-paper-3/60 text-xs">
                                                <div className="p-3 rounded-lg bg-apricot-bg border border-apricot/40">
                                                    <span className="text-apricot-ink font-medium block">QRIS Pending ({qris.pending_count})</span>
                                                    <span className="text-sm font-medium text-apricot-ink mt-0.5 block num">
                                                        {formatRupiah(qris.pending_amount || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                    <span className="text-muted block">Total QRIS Lunas ({qris.completed_count})</span>
                                                    <span className="text-sm font-medium text-primary mt-0.5 block num">
                                                        {formatRupiah(qris.completed_amount || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                    <span className="text-muted block">QRIS Lunas Utama</span>
                                                    <span className="text-sm font-medium text-ink mt-0.5 block num">
                                                        {formatRupiah(qris.by_group?.utama?.completed || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                    <span className="text-muted block">QRIS Lunas HVS</span>
                                                    <span className="text-sm font-medium text-primary mt-0.5 block num">
                                                        {formatRupiah(qris.by_group?.hvs?.completed || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-lg bg-paper-2 border border-rule">
                                                    <span className="text-muted block">QRIS Lunas Peci</span>
                                                    <span className="text-sm font-medium text-apricot-ink mt-0.5 block num">
                                                        {formatRupiah(qris.by_group?.peci?.completed || 0)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div>
                                                <div className="px-4 py-3 bg-apricot-bg/50 flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <span className="material-symbols-outlined text-[18px] text-apricot-ink">hourglass_top</span>
                                                        <h4 className="text-xs font-medium text-ink">
                                                            Antrean Pending QRIS ({pendingOrders.length})
                                                        </h4>
                                                    </div>
                                                    <span className="text-xs text-apricot-ink">
                                                        Klik Uang Masuk &amp; Lunas setelah dana masuk ke rekening QRIS
                                                    </span>
                                                </div>
                                                <div className="overflow-x-auto">
                                                    {pendingOrders.length === 0 ? (
                                                        <p className="p-6 text-center text-xs text-muted">
                                                            Tidak ada transaksi QRIS yang masih pending pada tanggal ini.
                                                        </p>
                                                    ) : (
                                                        <table className="w-full text-left text-xs">
                                                            <thead className="bg-paper-3 text-muted border-b border-rule">
                                                                <tr>
                                                                    <th className="py-3 px-4 font-medium">No. Nota</th>
                                                                    <th className="py-3 px-4 font-medium">Jam</th>
                                                                    <th className="py-3 px-4 font-medium">Kasir</th>
                                                                    <th className="py-3 px-4 font-medium">Produk Dibeli</th>
                                                                    <th className="py-3 px-4 font-medium">Kelompok Kas</th>
                                                                    <th className="py-3 px-4 font-medium text-right">Total QRIS</th>
                                                                    <th className="py-3 px-4 font-medium text-center">Aksi</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-rule">
                                                                {pendingOrders.map((ord: any) => (
                                                                    <tr key={`qris-pending-${ord.id}`} className="bg-apricot-bg/25 hover:bg-apricot-bg/45 transition-colors">
                                                                        <td className="py-3 px-4 font-medium text-ink">
                                                                            <div className="font-mono">{ord.order_number}</div>
                                                                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-apricot-bg text-apricot-ink text-xs font-medium">
                                                                                Pending
                                                                            </span>
                                                                        </td>
                                                                        <td className="py-3 px-4 text-muted num">{formatTime(ord.created_at)}</td>
                                                                        <td className="py-3 px-4 text-ink-2 font-medium">{ord.cashier_name || 'Kasir'}</td>
                                                                        <td className="py-3 px-4 max-w-xs truncate text-ink-2">
                                                                            {ord.items && ord.items.length > 0
                                                                                ? ord.items.map((it: any) => `${it.product_name} (${it.quantity})`).join(', ')
                                                                                : '-'}
                                                                        </td>
                                                                        <td className="py-3 px-4">{renderBreakdownBadges(ord)}</td>
                                                                        <td className="py-3 px-4 font-medium text-right text-apricot-ink num">
                                                                            {formatRupiah(ord.total_amount)}
                                                                        </td>
                                                                        <td className="py-3 px-4">
                                                                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                                                                {canConfirmQris && (
                                                                                    <>
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={qrisActionId === ord.id}
                                                                                            onClick={() => handleConfirmQrisPayment(ord)}
                                                                                            className="px-2.5 py-1.5 rounded-lg bg-success text-paper text-xs font-medium disabled:opacity-55"
                                                                                        >
                                                                                            {qrisActionId === ord.id ? 'Memproses…' : 'Uang Masuk & Lunas'}
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={qrisActionId === ord.id}
                                                                                            onClick={() => setPendingCancelQris(ord)}
                                                                                            className="px-2.5 py-1.5 rounded-lg bg-danger-bg text-danger-ink border border-danger/30 text-xs font-medium disabled:opacity-55"
                                                                                        >
                                                                                            Batalkan
                                                                                        </button>
                                                                                    </>
                                                                                )}
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleOpenReceiptModal(ord)}
                                                                                    className="px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary-soft rounded-lg transition-colors"
                                                                                >
                                                                                    Lihat Nota
                                                                                </button>
                                                                            </div>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    )}
                                                </div>
                                            </div>

                                            <div>
                                                <div className="px-4 py-3 bg-primary-soft/45 flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        <span className="material-symbols-outlined text-[18px] text-primary">verified</span>
                                                        <h4 className="text-xs font-medium text-ink">
                                                            Riwayat Pembayaran QRIS Lunas ({completedOrders.length})
                                                        </h4>
                                                    </div>
                                                </div>
                                                <div className="overflow-x-auto">
                                                    {completedOrders.length === 0 ? (
                                                        <p className="p-6 text-center text-xs text-muted">
                                                            Belum ada transaksi QRIS yang dilunasi pada tanggal ini.
                                                        </p>
                                                    ) : (
                                                        <table className="w-full text-left text-xs">
                                                            <thead className="bg-paper-3 text-muted border-b border-rule">
                                                                <tr>
                                                                    <th className="py-3 px-4 font-medium">No. Nota</th>
                                                                    <th className="py-3 px-4 font-medium">Jam</th>
                                                                    <th className="py-3 px-4 font-medium">Kasir</th>
                                                                    <th className="py-3 px-4 font-medium">Produk Dibeli</th>
                                                                    <th className="py-3 px-4 font-medium">Kelompok Kas</th>
                                                                    <th className="py-3 px-4 font-medium text-right">Total QRIS</th>
                                                                    <th className="py-3 px-4 font-medium text-center">Aksi</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-rule">
                                                                {completedOrders.map((ord: any) => (
                                                                    <tr key={`qris-done-${ord.id}`} className="hover:bg-paper-3/60 transition-colors">
                                                                        <td className="py-3 px-4 font-medium text-ink">
                                                                            <div className="font-mono">{ord.order_number}</div>
                                                                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-success-bg text-success-ink text-xs font-medium">
                                                                                Lunas
                                                                            </span>
                                                                        </td>
                                                                        <td className="py-3 px-4 text-muted num">{formatTime(ord.created_at)}</td>
                                                                        <td className="py-3 px-4 text-ink-2 font-medium">{ord.cashier_name || 'Kasir'}</td>
                                                                        <td className="py-3 px-4 max-w-xs truncate text-ink-2">
                                                                            {ord.items && ord.items.length > 0
                                                                                ? ord.items.map((it: any) => `${it.product_name} (${it.quantity})`).join(', ')
                                                                                : '-'}
                                                                        </td>
                                                                        <td className="py-3 px-4">{renderBreakdownBadges(ord)}</td>
                                                                        <td className="py-3 px-4 font-medium text-right text-primary num">
                                                                            {formatRupiah(ord.total_amount)}
                                                                        </td>
                                                                        <td className="py-3 px-4 text-center">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleOpenReceiptModal(ord)}
                                                                                className="px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary-soft rounded-lg transition-colors"
                                                                            >
                                                                                Lihat Nota
                                                                            </button>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })()}

                                {activeTab === 'expenses' && (
                                    <div className="overflow-x-auto">
                                        {settlementData.expenses.length === 0 ? (
                                            <p className="p-8 text-center text-xs text-muted">Tidak ada pengeluaran kas tercatat pada tanggal ini.</p>
                                        ) : (
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-paper-3 text-muted border-b border-rule">
                                                    <tr>
                                                        <th className="py-3 px-4 font-medium">Jam</th>
                                                        <th className="py-3 px-4 font-medium">Kasir</th>
                                                        <th className="py-3 px-4 font-medium">Kategori</th>
                                                        <th className="py-3 px-4 font-medium">Keterangan / Keperluan</th>
                                                        <th className="py-3 px-4 font-medium text-right">Nominal</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {settlementData.expenses.map((exp: any) => (
                                                        <tr key={exp.id} className="hover:bg-paper-3/60 transition-colors">
                                                            <td className="py-3 px-4 text-muted num">
                                                                {exp.created_at ? formatTime(exp.created_at) : '-'}
                                                            </td>
                                                            <td className="py-3 px-4 font-medium text-ink-2">
                                                                {exp.user_name || 'Kasir'}
                                                            </td>
                                                            <td className="py-3 px-4">
                                                                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-paper-3 border border-rule text-ink">
                                                                    {exp.category}
                                                                </span>
                                                                {exp.cash_source && exp.cash_source !== 'utama' && (
                                                                    <span className={`ml-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${
                                                                        exp.cash_source === 'hvs'
                                                                            ? 'bg-primary-soft text-primary'
                                                                            : 'bg-apricot-bg text-apricot-ink'
                                                                    }`}>
                                                                        Kas {exp.cash_source === 'hvs' ? 'HVS' : 'Peci'}
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className="py-3 px-4 text-ink">
                                                                {exp.description || '-'}
                                                            </td>
                                                            <td className="py-3 px-4 font-medium text-right text-danger-ink num">
                                                                {formatRupiah(exp.amount)}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        )}
                                    </div>
                                )}

                                {activeTab === 'shifts' && (
                                    <div className="overflow-x-auto">
                                        {settlementData.shifts.length === 0 ? (
                                            <p className="p-8 text-center text-xs text-muted">Tidak ada data shift kasir pada tanggal ini.</p>
                                        ) : (
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-paper-3 text-muted border-b border-rule">
                                                    <tr>
                                                        <th className="py-3 px-4 font-medium">Kasir</th>
                                                        <th className="py-3 px-4 font-medium">Waktu Buka</th>
                                                        <th className="py-3 px-4 font-medium">Waktu Tutup</th>
                                                        <th className="py-3 px-4 font-medium">Modal Awal</th>
                                                        <th className="py-3 px-4 font-medium">Kas Akhir</th>
                                                        <th className="py-3 px-4 font-medium">Status</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {settlementData.shifts.map((s: any) => (
                                                        <tr key={s.id} className="hover:bg-paper-3/60 transition-colors">
                                                            <td className="py-3 px-4 font-medium text-ink">
                                                                {s.user_name || 'Kasir'}
                                                            </td>
                                                            <td className="py-3 px-4 text-muted num">
                                                                {new Date(s.started_at).toLocaleTimeString('id-ID')}
                                                            </td>
                                                            <td className="py-3 px-4 text-muted num">
                                                                {s.ended_at ? new Date(s.ended_at).toLocaleTimeString('id-ID') : '-'}
                                                            </td>
                                                            <td className="py-3 px-4 font-medium text-ink num">
                                                                {formatRupiah(s.opening_cash)}
                                                            </td>
                                                            <td className="py-3 px-4 font-medium text-ink num">
                                                                {s.closing_cash !== null ? formatRupiah(s.closing_cash) : '-'}
                                                            </td>
                                                            <td className="py-3 px-4">
                                                                <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                                                    s.status === 'open'
                                                                        ? 'bg-apricot-bg text-apricot-ink'
                                                                        : 'bg-success-bg text-success-ink'
                                                                }`}>
                                                                    {s.status === 'open' ? 'Sedang Aktif' : 'Sudah Ditutup'}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        )}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>

            {pendingCancelQris && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-shade/70 p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Konfirmasi Batalkan QRIS Pending"
                >
                    <div className="bg-paper-2 w-full max-w-md rounded-xl border border-rule p-5 space-y-4">
                        <div className="flex items-start gap-3">
                            <span className="material-symbols-outlined text-[22px] text-danger shrink-0 mt-0.5">warning</span>
                            <div>
                                <h3 className="font-display text-sm font-medium text-ink">
                                    Batalkan Transaksi QRIS Pending #{pendingCancelQris.order_number}?
                                </h3>
                                <p className="text-xs text-muted mt-1 leading-relaxed">
                                    Pesanan sebesar <strong className="num">{formatRupiah(pendingCancelQris.total_amount)}</strong> akan ditandai batal dan seluruh stok produk otomatis dikembalikan.
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-2">
                            <button
                                type="button"
                                disabled={Boolean(qrisActionId)}
                                onClick={() => setPendingCancelQris(null)}
                                className="px-4 h-9 rounded-lg border border-rule text-xs font-medium text-ink-2 hover:bg-paper-3 transition-colors"
                            >
                                Tutup
                            </button>
                            <button
                                type="button"
                                disabled={Boolean(qrisActionId)}
                                onClick={handleCancelPendingQris}
                                className="px-4 h-9 rounded-lg bg-danger text-paper text-xs font-medium disabled:opacity-55"
                            >
                                {qrisActionId === pendingCancelQris.id ? 'Membatalkan…' : 'Ya, Batalkan & Kembalikan Stok'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default DailySettlementPage;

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
                toast.success('Laporan Z-Report berhasil dicetak via USB OTG!', { id: 'settlement-zreport-job', icon: '🖨️' });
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
                toast.success('Nota berhasil dicetak via USB OTG!', { id: 'settlement-receipt-job', icon: '🖨️' });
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
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in print:hidden">
                    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl w-full max-w-md p-5 shadow-2xl">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/5">
                            <div>
                                <h3 className="font-bold text-gray-900 dark:text-white text-base">Detail Nota {selectedReceipt.order_number}</h3>
                                <p className="text-xs text-gray-500">{formatDateTime(selectedReceipt.created_at)}</p>
                            </div>
                            <button
                                onClick={() => setSelectedReceipt(null)}
                                className="text-gray-400 hover:text-gray-600 dark:hover:text-white p-1"
                            >
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        <div className="py-4 space-y-2 max-h-[60vh] overflow-y-auto">
                            <div className="flex justify-between text-xs text-gray-500 pb-1 border-b border-slate-100 dark:border-white/5">
                                <span>Kasir: <strong>{selectedReceipt.cashier_name || 'Admin'}</strong></span>
                                <span>Metode: <strong className="uppercase">{selectedReceipt.payment_method}</strong></span>
                            </div>

                            <div className="space-y-2 pt-2">
                                {selectedReceipt.items && selectedReceipt.items.map((item: any, i: number) => (
                                    <div key={i} className="flex justify-between text-xs">
                                        <div>
                                            <p className="font-semibold text-gray-800 dark:text-gray-200">{item.product_name}</p>
                                            <p className="text-[11px] text-gray-400">{item.quantity} x {formatRupiah(item.unit_price)}</p>
                                        </div>
                                        <p className="font-bold text-gray-900 dark:text-white">{formatRupiah(item.subtotal)}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="border-t border-slate-200 dark:border-[#282839] pt-3 space-y-1 text-xs">
                                {selectedReceipt.discount_amount > 0 && (
                                    <div className="flex justify-between text-red-500">
                                        <span>Diskon:</span>
                                        <span>-{formatRupiah(selectedReceipt.discount_amount)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between font-bold text-sm text-gray-900 dark:text-white pt-1">
                                    <span>Total Tagihan:</span>
                                    <span className="text-primary">{formatRupiah(selectedReceipt.total_amount)}</span>
                                </div>
                                <div className="flex justify-between text-gray-500">
                                    <span>Uang Diterima:</span>
                                    <span>{formatRupiah(selectedReceipt.amount_paid || selectedReceipt.total_amount)}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-2 pt-3 border-t border-slate-100 dark:border-white/5">
                            <button
                                onClick={() => setSelectedReceipt(null)}
                                className="flex-1 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-[#282839] text-gray-600 dark:text-gray-300"
                            >
                                Tutup
                            </button>
                            <button
                                onClick={handlePrintReceipt}
                                className="flex-1 py-2 text-xs font-bold rounded-xl bg-primary text-white flex items-center justify-center gap-1.5 shadow-md shadow-primary/25"
                            >
                                <span className="material-symbols-outlined text-[16px]">print</span>
                                Cetak Nota
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Konten Halaman Layar */}
            <div className="flex-1 flex flex-col h-full overflow-hidden bg-background-light dark:bg-background-dark font-sans print:hidden">
                {/* Header Atas */}
                <header className="border-b border-slate-200 dark:border-[#282839] px-4 sm:px-6 py-3.5 bg-white dark:bg-surface-dark flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={toggleSidebar}
                            className="p-1.5 -ml-1 text-gray-500 hover:text-primary rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
                        >
                            <span className="material-symbols-outlined text-[24px]">menu</span>
                        </button>
                        <div>
                            <h1 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                <span className="material-symbols-outlined text-primary text-[22px]">
                                    {pageSection === 'monthly' && isAdmin ? 'calendar_month' : 'receipt_long'}
                                </span>
                                Rekap Harian &amp; Tutup Buku
                            </h1>
                            <p className="text-xs text-gray-500 dark:text-text-secondary">
                                {pageSection === 'monthly' && isAdmin
                                    ? `Rekap Bulanan — ${getMonthlyMonthName(selectedMonth)} ${selectedYear}`
                                    : formatDisplayDate(selectedDate)}
                            </p>
                        </div>
                    </div>

                    {/* Filter Tanggal & Tombol Cetak & Theme & User */}
                    <div className="flex items-center flex-wrap gap-2 sm:gap-2.5">
                        {/* Tab Switcher Khusus Admin: Rekap Harian vs Rekap Bulanan */}
                        {isAdmin && (
                            <div className="flex items-center bg-gray-100/80 dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-xl p-1 gap-1">
                                <button
                                    type="button"
                                    onClick={() => setPageSection('daily')}
                                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                                        pageSection === 'daily'
                                            ? 'bg-primary text-white shadow-sm'
                                            : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[15px]">today</span>
                                    <span>Rekap Harian</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPageSection('monthly')}
                                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                                        pageSection === 'monthly'
                                            ? 'bg-primary text-white shadow-sm'
                                            : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[15px]">calendar_month</span>
                                    <span>Rekap Bulanan</span>
                                </button>
                            </div>
                        )}

                        {pageSection === 'daily' && (
                            <>
                                <div className="flex items-center bg-gray-100/80 dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-xl p-1 gap-1">
                                    <button
                                        type="button"
                                        onClick={handleSetToday}
                                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                                            selectedDate === getLocalTodayDate()
                                                ? 'bg-primary text-white shadow-sm'
                                                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                                        }`}
                                    >
                                        Hari Ini
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSetYesterday}
                                        className="px-3 py-1.5 text-xs font-semibold rounded-lg text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-all"
                                    >
                                        Kemarin
                                    </button>
                                    <div className="w-px h-4 bg-slate-300 dark:bg-[#282839] mx-0.5" />
                                    <input
                                        type="date"
                                        value={selectedDate}
                                        onChange={(e) => setSelectedDate(e.target.value)}
                                        className="px-2 py-1 text-xs font-semibold bg-transparent text-gray-900 dark:text-white focus:outline-none"
                                    />
                                </div>

                                {canCloseShift && (
                                    <button
                                        type="button"
                                        onClick={handlePrintZReport}
                                        disabled={loading || !settlementData}
                                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold shadow-md shadow-primary/25 transition-all disabled:opacity-50"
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
                        /* ==================== SECTION REKAP BULANAN (KHUSUS ADMIN) ==================== */
                        <div className="space-y-5 max-w-[1400px] mx-auto">
                            {/* Bar Filter Bulan, Tahun & Tombol Download */}
                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div className="flex flex-wrap items-center gap-3">
                                    <div>
                                        <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                            <span>Rekap Bulanan — {getMonthlyMonthName(selectedMonth)} {selectedYear}</span>
                                        </h2>
                                        <p className="text-xs text-gray-500 dark:text-text-secondary mt-0.5">
                                            Rangkuman penjualan, modal barang laku, pengeluaran, dan laba bersih per tanggal.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5">
                                    {/* Filter Bulan */}
                                    <div className="relative">
                                        <select
                                            aria-label="Pilih Bulan"
                                            value={selectedMonth}
                                            onChange={(e) => setSelectedMonth(Number(e.target.value))}
                                            className="appearance-none h-10 pl-3.5 pr-9 rounded-xl bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#282839] text-xs sm:text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:border-primary cursor-pointer"
                                        >
                                            {INDONESIAN_MONTHS.map((mName, idx) => (
                                                <option key={mName} value={idx + 1}>
                                                    {mName}
                                                </option>
                                            ))}
                                        </select>
                                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-400">
                                            <span className="material-symbols-outlined text-[18px]">expand_more</span>
                                        </div>
                                    </div>

                                    {/* Filter Tahun */}
                                    <div className="relative">
                                        <select
                                            aria-label="Pilih Tahun"
                                            value={selectedYear}
                                            onChange={(e) => setSelectedYear(Number(e.target.value))}
                                            className="appearance-none h-10 pl-3.5 pr-9 rounded-xl bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#282839] text-xs sm:text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:border-primary cursor-pointer"
                                        >
                                            {yearOptions.map((y) => (
                                                <option key={y} value={y}>
                                                    {y}
                                                </option>
                                            ))}
                                        </select>
                                        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-400">
                                            <span className="material-symbols-outlined text-[18px]">expand_more</span>
                                        </div>
                                    </div>

                                    {/* Tombol Refresh */}
                                    <button
                                        type="button"
                                        onClick={() => fetchMonthlySettlement(selectedYear, selectedMonth)}
                                        disabled={monthlyLoading}
                                        className="h-10 px-3 rounded-xl border border-slate-200 dark:border-[#282839] bg-white dark:bg-[#111118] text-gray-600 dark:text-gray-300 hover:text-primary transition-colors flex items-center justify-center disabled:opacity-50"
                                        title="Muat ulang data bulan ini"
                                    >
                                        <span className={`material-symbols-outlined text-[18px] ${monthlyLoading ? 'animate-spin' : ''}`}>
                                            refresh
                                        </span>
                                    </button>

                                    {/* Tombol Download Rekap Bulanan (Excel & PDF) */}
                                    <div className="relative" ref={downloadMenuRef}>
                                        <button
                                            type="button"
                                            onClick={() => setIsDownloadMenuOpen((prev) => !prev)}
                                            disabled={monthlyLoading || !monthlyData}
                                            className="h-10 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs sm:text-sm font-bold shadow-md shadow-primary/25 transition-all flex items-center gap-1.5 disabled:opacity-50"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">download</span>
                                            <span>Download Rekap Bulanan</span>
                                            <span className="material-symbols-outlined text-[16px]">expand_more</span>
                                        </button>

                                        {isDownloadMenuOpen && (
                                            <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#282839] shadow-xl z-30 py-1.5 overflow-hidden animate-fade-in">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDownloadMonthly('xlsx')}
                                                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-gray-800 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-2.5 transition-colors"
                                                >
                                                    <span className="material-symbols-outlined text-[18px] text-emerald-600 dark:text-emerald-400">table_view</span>
                                                    <div>
                                                        <div>Download Excel (.xlsx)</div>
                                                        <div className="text-[10px] font-normal text-gray-400">
                                                            Rekap-Bulanan-{getMonthlyMonthName(selectedMonth)}-{selectedYear}.xlsx
                                                        </div>
                                                    </div>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDownloadMonthly('pdf')}
                                                    className="w-full px-4 py-2.5 text-left text-xs font-bold text-gray-800 dark:text-gray-200 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 transition-colors border-t border-slate-100 dark:border-white/5"
                                                >
                                                    <span className="material-symbols-outlined text-[18px] text-rose-600 dark:text-rose-400">picture_as_pdf</span>
                                                    <div>
                                                        <div>Download PDF (.pdf)</div>
                                                        <div className="text-[10px] font-normal text-gray-400">
                                                            Rekap-Bulanan-{getMonthlyMonthName(selectedMonth)}-{selectedYear}.pdf
                                                        </div>
                                                    </div>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Tabel Rangkuman Per Tanggal */}
                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl overflow-hidden shadow-sm">
                                {monthlyLoading ? (
                                    <div className="p-16 flex flex-col items-center justify-center text-gray-400 gap-3">
                                        <span className="material-symbols-outlined animate-spin text-4xl text-primary">progress_activity</span>
                                        <p className="text-sm font-semibold">
                                            Memuat rekap bulan {getMonthlyMonthName(selectedMonth)} {selectedYear}...
                                        </p>
                                    </div>
                                ) : !monthlyData ? (
                                    <div className="p-12 text-center text-xs text-gray-400">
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
                                        {/* Switch Kelompok Kas Rekap Bulanan: Utama / HVS / Peci */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-[#282839] bg-slate-50/70 dark:bg-background-dark/40">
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
                                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border ${
                                                            monthlyLedger === tab.key
                                                                ? 'bg-primary text-white border-primary shadow-sm'
                                                                : 'bg-white dark:bg-[#1c1c27] text-gray-700 dark:text-gray-300 border-slate-200 dark:border-[#282839] hover:border-primary/50'
                                                        }`}
                                                    >
                                                        <span>{tab.label}</span>
                                                        <span className={`text-[11px] font-semibold ${monthlyLedger === tab.key ? 'text-white/90' : 'text-gray-500'}`}>
                                                            {formatMonthlyRupiah(tab.total)}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                            <span className="text-[11px] text-gray-500 dark:text-gray-400">
                                                Menampilkan rincian bulanan khusus kelompok <strong>{monthlyLedger.toUpperCase()}</strong>
                                            </span>
                                        </div>

                                        <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs sm:text-sm">
                                            <thead className="bg-gray-50 dark:bg-background-dark/60 text-gray-600 dark:text-gray-300 border-b border-slate-200 dark:border-[#282839]">
                                                <tr>
                                                    <th className="py-3.5 px-4 font-bold whitespace-nowrap">Tanggal</th>
                                                    <th className="py-3.5 px-4 font-bold text-right whitespace-nowrap">Total Modal Barang Laku</th>
                                                    <th className="py-3.5 px-4 font-bold text-right whitespace-nowrap">Total Barang Laku</th>
                                                    <th className="py-3.5 px-4 font-bold text-right whitespace-nowrap">Pengeluaran</th>
                                                    <th className="py-3.5 px-4 font-bold text-right whitespace-nowrap">Laba Bersih</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                {activeMonthlyView.days.map((row) => (
                                                    <tr
                                                        key={row.date}
                                                        className="hover:bg-gray-50/80 dark:hover:bg-white/5 transition-colors"
                                                    >
                                                        <td className="py-3 px-4 font-bold text-gray-900 dark:text-white whitespace-nowrap">
                                                            Tanggal {row.day}
                                                        </td>
                                                        <td className="py-3 px-4 text-right font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap tabular-nums">
                                                            {formatMonthlyRupiah(row.total_cogs)}
                                                        </td>
                                                        <td className="py-3 px-4 text-right font-semibold text-gray-900 dark:text-white whitespace-nowrap tabular-nums">
                                                            {formatMonthlyRupiah(row.total_sales)}
                                                        </td>
                                                        <td className="py-3 px-4 text-right font-medium text-red-600 dark:text-red-400 whitespace-nowrap tabular-nums">
                                                            {formatMonthlyRupiah(row.total_expenses)}
                                                        </td>
                                                        <td
                                                            className={`py-3 px-4 text-right font-bold whitespace-nowrap tabular-nums ${
                                                                row.net_profit < 0
                                                                    ? 'text-red-600 dark:text-red-400'
                                                                    : row.net_profit > 0
                                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                                    : 'text-gray-500 dark:text-gray-400'
                                                            }`}
                                                        >
                                                            {formatMonthlyRupiah(row.net_profit)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                            <tfoot className="bg-emerald-50/80 dark:bg-emerald-950/30 border-t-2 border-emerald-200 dark:border-emerald-800/60">
                                                <tr>
                                                    <td className="py-3.5 px-4 font-extrabold text-gray-900 dark:text-white whitespace-nowrap">
                                                        Total Keseluruhan (1 Bulan)
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-extrabold text-amber-700 dark:text-amber-300 whitespace-nowrap tabular-nums">
                                                        {formatMonthlyRupiah(activeMonthlyView.totals.total_cogs)}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-extrabold text-gray-900 dark:text-white whitespace-nowrap tabular-nums">
                                                        {formatMonthlyRupiah(activeMonthlyView.totals.total_sales)}
                                                    </td>
                                                    <td className="py-3.5 px-4 text-right font-extrabold text-red-600 dark:text-red-400 whitespace-nowrap tabular-nums">
                                                        {formatMonthlyRupiah(activeMonthlyView.totals.total_expenses)}
                                                    </td>
                                                    <td
                                                        className={`py-3.5 px-4 text-right font-extrabold whitespace-nowrap tabular-nums ${
                                                            activeMonthlyView.totals.net_profit < 0
                                                                ? 'text-red-600 dark:text-red-400'
                                                                : 'text-emerald-700 dark:text-emerald-300'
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
                        <div className="p-16 flex flex-col items-center justify-center text-gray-400 gap-3">
                            <span className="material-symbols-outlined animate-spin text-4xl text-primary">progress_activity</span>
                            <p className="text-sm font-semibold">Memuat rekap data tanggal {selectedDate}...</p>
                        </div>
                    ) : !settlementData ? (
                        <div className="p-12 text-center text-gray-400">
                            Tidak ada data untuk tanggal ini.
                        </div>
                    ) : (
                        <>
                            {/* Banner Notifikasi QRIS Pending */}
                            {(settlementData.qris?.pending_count || 0) > 0 && (
                                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="flex items-start sm:items-center gap-3">
                                        <div className="size-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                                            <span className="material-symbols-outlined text-[22px]">hourglass_top</span>
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                                                {settlementData.qris.pending_count} Transaksi QRIS Menunggu Konfirmasi ({formatRupiah(settlementData.qris.pending_amount || 0)})
                                            </h4>
                                            <p className="text-xs text-amber-700 dark:text-amber-300/90 mt-0.5">
                                                Belum dihitung ke penjualan lunas. Periksa mutasi QRIS lalu klik <strong>Uang Masuk &amp; Lunas</strong> di tab Transaksi QRIS.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('qris')}
                                        className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 self-start sm:self-center shadow-sm"
                                    >
                                        Buka Pending QRIS →
                                    </button>
                                </div>
                            )}

                            {/* Kartu Ringkasan KPI Utama */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                                {/* Total Omset Bersih (Penjualan Utama) */}
                                <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl p-4 sm:p-5 shadow-sm">
                                    <div className="flex items-center justify-between text-gray-500 mb-2">
                                        <span className="text-xs font-semibold">Penjualan Utama (Non-HVS/Peci)</span>
                                        <div className="size-8 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center">
                                            <span className="material-symbols-outlined text-[18px]">payments</span>
                                        </div>
                                    </div>
                                    <p className="text-lg sm:text-2xl font-black text-gray-900 dark:text-white">
                                        {formatRupiah(settlementData.summary.net_sales)}
                                    </p>
                                    <p className="text-[11px] text-gray-400 mt-1">
                                        {settlementData.summary.total_orders} Transaksi Utama
                                    </p>
                                </div>

                                {/* Modal Barang Terjual (HPP) / Transaksi */}
                                {canViewProfit ? (
                                    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl p-4 sm:p-5 shadow-sm">
                                        <div className="flex items-center justify-between text-gray-500 mb-2">
                                            <span className="text-xs font-semibold">Modal Barang (HPP)</span>
                                            <div className="size-8 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center">
                                                <span className="material-symbols-outlined text-[18px]">inventory</span>
                                            </div>
                                        </div>
                                        <p className="text-lg sm:text-2xl font-black text-gray-900 dark:text-white">
                                            {formatRupiah(settlementData.summary.total_cogs)}
                                        </p>
                                        <p className="text-[11px] text-gray-400 mt-1">
                                            Modal kulakan produk
                                        </p>
                                    </div>
                                ) : (
                                    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl p-4 sm:p-5 shadow-sm">
                                        <div className="flex items-center justify-between text-gray-500 mb-2">
                                            <span className="text-xs font-semibold">Penjualan Tunai</span>
                                            <div className="size-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                                                <span className="material-symbols-outlined text-[18px]">attach_money</span>
                                            </div>
                                        </div>
                                        <p className="text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400">
                                            {formatRupiah(settlementData.summary.cash_sales)}
                                        </p>
                                        <p className="text-[11px] text-gray-400 mt-1">
                                            Uang tunai diterima kasir
                                        </p>
                                    </div>
                                )}

                                {/* Pengeluaran Kasir / Kas Keluar */}
                                <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl p-4 sm:p-5 shadow-sm">
                                    <div className="flex items-center justify-between text-gray-500 mb-2">
                                        <span className="text-xs font-semibold">Kas Keluar Toko</span>
                                        <div className="size-8 rounded-lg bg-red-500/10 text-red-500 flex items-center justify-center">
                                            <span className="material-symbols-outlined text-[18px]">shopping_cart_checkout</span>
                                        </div>
                                    </div>
                                    <p className="text-lg sm:text-2xl font-black text-red-600 dark:text-red-400">
                                        {formatRupiah(settlementData.summary.total_expenses)}
                                    </p>
                                    <p className="text-[11px] text-gray-400 mt-1">
                                        {settlementData.expenses.length} Catatan Biaya Toko
                                    </p>
                                </div>

                                {/* Laba Bersih Hari Ini / Non-Tunai */}
                                {canViewProfit ? (
                                    <div className="bg-gradient-to-br from-emerald-500 to-teal-600 text-white rounded-2xl p-4 sm:p-5 shadow-lg shadow-emerald-500/20">
                                        <div className="flex items-center justify-between text-white/80 mb-2">
                                            <span className="text-xs font-bold uppercase tracking-wider">Laba Bersih Hari Ini</span>
                                            <div className="size-8 rounded-lg bg-white/20 text-white flex items-center justify-center">
                                                <span className="material-symbols-outlined text-[18px]">trending_up</span>
                                            </div>
                                        </div>
                                        <p className="text-lg sm:text-2xl font-black text-white">
                                            {formatRupiah(settlementData.summary.net_profit)}
                                        </p>
                                        <p className="text-[11px] text-white/80 mt-1">
                                            Keuntungan riil masuk kantong
                                        </p>
                                    </div>
                                ) : (
                                    <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl p-4 sm:p-5 shadow-sm">
                                        <div className="flex items-center justify-between text-gray-500 mb-2">
                                            <span className="text-xs font-semibold">Non-Tunai (QRIS / Transfer)</span>
                                            <div className="size-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
                                                <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                                            </div>
                                        </div>
                                        <p className="text-lg sm:text-2xl font-black text-indigo-600 dark:text-indigo-400">
                                            {formatRupiah(settlementData.summary.non_cash_sales)}
                                        </p>
                                        <p className="text-[11px] text-gray-400 mt-1">
                                            Pembayaran via QRIS & Transfer
                                        </p>
                                    </div>
                                )}
                            </div>

                            {/* Strip Ringkas Sub-Kas Terpisah (HVS & Peci) */}
                            {settlementData.sub_ledgers && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                    {([
                                        {
                                            key: 'hvs' as const,
                                            title: 'Kas Terpisah: Kertas HVS',
                                            badge: 'Kotak Uang HVS',
                                            icon: 'description',
                                            accentBg: 'bg-sky-50/70 dark:bg-sky-950/20 border-sky-200 dark:border-sky-800/50',
                                            iconBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
                                            data: settlementData.sub_ledgers.hvs,
                                        },
                                        {
                                            key: 'peci' as const,
                                            title: 'Kas Terpisah: Peci',
                                            badge: 'Kotak Uang Peci',
                                            icon: 'checkroom',
                                            accentBg: 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/50',
                                            iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                                            data: settlementData.sub_ledgers.peci,
                                        },
                                    ]).map((card) => (
                                        <button
                                            key={card.key}
                                            type="button"
                                            onClick={() => setActiveTab(card.key)}
                                            className={`text-left border rounded-2xl p-4 transition-all hover:shadow-md flex items-center justify-between gap-4 ${card.accentBg}`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                                                    <span className="material-symbols-outlined text-[20px]">{card.icon}</span>
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white truncate">{card.title}</h4>
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/80 dark:bg-black/20 text-gray-600 dark:text-gray-300">
                                                            {card.data?.orders?.length || 0} nota
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-0.5">
                                                        Tunai: <strong>{formatRupiah(card.data?.summary?.cash_sales || 0)}</strong>
                                                        {' · '}Non-Tunai: <strong>{formatRupiah(card.data?.summary?.non_cash_sales || 0)}</strong>
                                                        {canViewProfit && (
                                                            <> · Laba: <strong>{formatRupiah(card.data?.summary?.net_profit || 0)}</strong></>
                                                        )}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <div className="text-sm sm:text-lg font-black text-gray-900 dark:text-white">
                                                    {formatRupiah(card.data?.summary?.net_sales || 0)}
                                                </div>
                                                <div className="text-[10px] font-semibold text-primary">Lihat rincian →</div>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {/* Strip Ringkas Terpisah: Pembayaran via QRIS */}
                            <button
                                type="button"
                                onClick={() => setActiveTab('qris')}
                                className="w-full text-left border border-indigo-200 dark:border-indigo-800/50 bg-indigo-50/70 dark:bg-indigo-950/20 rounded-2xl p-4 transition-all hover:shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="size-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                                        <span className="material-symbols-outlined text-[20px]">qr_code_2</span>
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center flex-wrap gap-2">
                                            <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-white">
                                                Rekap Pembayaran QRIS (Terpisah dari Uang Tunai Laci)
                                            </h4>
                                            {(settlementData.qris?.pending_count || 0) > 0 && (
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                                    {settlementData.qris.pending_count} pending ({formatRupiah(settlementData.qris.pending_amount || 0)})
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-0.5">
                                            QRIS Lunas — Utama: <strong>{formatRupiah(settlementData.qris?.by_group?.utama?.completed || 0)}</strong>
                                            {' · '}HVS: <strong>{formatRupiah(settlementData.qris?.by_group?.hvs?.completed || 0)}</strong>
                                            {' · '}Peci: <strong>{formatRupiah(settlementData.qris?.by_group?.peci?.completed || 0)}</strong>
                                        </p>
                                    </div>
                                </div>
                                <div className="text-left sm:text-right shrink-0">
                                    <div className="text-sm sm:text-lg font-black text-indigo-700 dark:text-indigo-300">
                                        {formatRupiah(settlementData.qris?.completed_amount || 0)}
                                    </div>
                                    <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                                        {settlementData.qris?.completed_count || 0} QRIS Lunas · Kelola QRIS →
                                    </div>
                                </div>
                            </button>

                            {/* Kotak Rekonsiliasi Kas Laci (Sinkronisasi Uang Orang Tua) */}
                            {canViewCash && (
                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl p-5 sm:p-6 shadow-sm">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-white/5">
                                    <div className="flex items-center gap-3">
                                        <div className="size-10 rounded-xl bg-primary/10 text-primary dark:text-indigo-400 flex items-center justify-center">
                                            <span className="material-symbols-outlined text-[22px]">point_of_sale</span>
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-gray-900 dark:text-white text-base">Rekonsiliasi Kas Laci Kasir</h3>
                                            <p className="text-xs text-gray-500 dark:text-text-secondary">Pencocokan uang fisik di laci dengan catatan otomatis aplikasi</p>
                                        </div>
                                    </div>

                                    {/* Badge Status Selisih */}
                                    {settlementData.cash_drawer.actual_cash !== null ? (
                                        <div className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 text-xs font-bold ${
                                            settlementData.cash_drawer.cash_difference === 0
                                                ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 text-emerald-700'
                                                : settlementData.cash_drawer.cash_difference < 0
                                                ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 text-rose-700'
                                                : 'bg-blue-50 dark:bg-blue-950/20 border-blue-200 text-blue-700'
                                        }`}>
                                            <span className="material-symbols-outlined text-[18px]">
                                                {settlementData.cash_drawer.cash_difference === 0 ? 'verified' : 'error'}
                                            </span>
                                            <span>
                                                {settlementData.cash_drawer.cash_difference === 0
                                                    ? 'UANG LACI PAS (SELISIH RP 0)'
                                                    : `SELISIH ${settlementData.cash_drawer.cash_difference > 0 ? '+' : ''}${formatRupiah(settlementData.cash_drawer.cash_difference)}`}
                                            </span>
                                        </div>
                                    ) : (
                                        <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/20 text-amber-600 border border-amber-200 dark:border-amber-800">
                                            Kasir Masih Terbuka (Belum Tutup Shift)
                                        </span>
                                    )}
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-4 text-xs">
                                    <div className="p-3 bg-gray-50 dark:bg-background-dark rounded-xl border border-slate-100 dark:border-[#282839]">
                                        <p className="text-gray-500 mb-1">Modal Kas Awal</p>
                                        <p className="text-sm font-bold text-gray-900 dark:text-white">
                                            {formatRupiah(settlementData.cash_drawer.total_opening_cash)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-gray-50 dark:bg-background-dark rounded-xl border border-slate-100 dark:border-[#282839]">
                                        <p className="text-gray-500 mb-1">Penjualan Tunai (+)</p>
                                        <p className="text-sm font-bold text-green-600">
                                            {formatRupiah(settlementData.cash_drawer.cash_sales)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-gray-50 dark:bg-background-dark rounded-xl border border-slate-100 dark:border-[#282839]">
                                        <p className="text-gray-500 mb-1">Kas Keluar Toko (-)</p>
                                        <p className="text-sm font-bold text-red-600">
                                            -{formatRupiah(settlementData.cash_drawer.total_expenses)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-primary/5 dark:bg-primary/10 rounded-xl border border-primary/20">
                                        <p className="text-primary dark:text-indigo-400 font-semibold mb-1">Uang Sistem di Laci</p>
                                        <p className="text-sm font-black text-primary dark:text-indigo-400">
                                            {formatRupiah(settlementData.cash_drawer.expected_cash)}
                                        </p>
                                    </div>
                                    <div className="p-3 bg-gray-50 dark:bg-background-dark rounded-xl border border-slate-100 dark:border-[#282839]">
                                        <p className="text-gray-500 mb-1">Uang Fisik Dihitung</p>
                                        <p className="text-sm font-black text-gray-900 dark:text-white">
                                            {settlementData.cash_drawer.actual_cash !== null
                                                ? formatRupiah(settlementData.cash_drawer.actual_cash)
                                                : '-'}
                                        </p>
                                    </div>
                                </div>
                            </div>
                            )}

                            {/* Tabs Rincian Transaksi, Sub-Kategori HVS & Peci, Pengeluaran, dan Shift */}
                            <div className="bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl overflow-hidden shadow-sm">
                                <div className="flex border-b border-slate-200 dark:border-[#282839] px-4 pt-3 gap-2 overflow-x-auto">
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('orders')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
                                            activeTab === 'orders'
                                                ? 'border-primary text-primary dark:text-indigo-400'
                                                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">receipt</span>
                                        Daftar Transaksi ({settlementData.orders.length})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('hvs')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
                                            activeTab === 'hvs'
                                                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                                                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">description</span>
                                        Transaksi HVS ({settlementData.sub_ledgers?.hvs?.orders?.length || 0})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('peci')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
                                            activeTab === 'peci'
                                                ? 'border-amber-600 text-amber-600 dark:text-amber-400'
                                                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">checkroom</span>
                                        Transaksi Peci ({settlementData.sub_ledgers?.peci?.orders?.length || 0})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('qris')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
                                            activeTab === 'qris'
                                                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                                                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
                                        <span>Transaksi QRIS ({(settlementData.qris?.pending_count || 0) + (settlementData.qris?.completed_count || 0)})</span>
                                        {(settlementData.qris?.pending_count || 0) > 0 && (
                                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                                {settlementData.qris.pending_count} pending
                                            </span>
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('expenses')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
                                            activeTab === 'expenses'
                                                ? 'border-primary text-primary dark:text-indigo-400'
                                                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">payments</span>
                                        Uang Kas Keluar ({settlementData.expenses.length})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('shifts')}
                                        className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
                                            activeTab === 'shifts'
                                                ? 'border-primary text-primary dark:text-indigo-400'
                                                : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">lock_clock</span>
                                        Riwayat Shift ({settlementData.shifts.length})
                                    </button>
                                </div>

                                {/* Tab 1, HVS & Peci: Tabel Transaksi (dibagi bersih per pos kas) */}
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
                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 border-b border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-background-dark/40 text-xs">
                                                    <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                        <span className="text-gray-500 block">Total Penjualan {activeTab === 'hvs' ? 'HVS' : 'Peci'}</span>
                                                        <span className="text-sm font-black text-gray-900 dark:text-white mt-0.5 block">
                                                            {formatRupiah(activeSub.summary.net_sales)}
                                                        </span>
                                                    </div>
                                                    <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                        <span className="text-gray-500 block">Uang Tunai (Kotak {activeTab === 'hvs' ? 'HVS' : 'Peci'})</span>
                                                        <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                                                            {formatRupiah(activeSub.summary.cash_sales)}
                                                        </span>
                                                    </div>
                                                    <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                        <span className="text-gray-500 block">Non-Tunai (QRIS/TF)</span>
                                                        <span className="text-sm font-black text-indigo-600 dark:text-indigo-400 mt-0.5 block">
                                                            {formatRupiah(activeSub.summary.non_cash_sales)}
                                                        </span>
                                                    </div>
                                                    <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                        <span className="text-gray-500 block">
                                                            {canViewProfit ? 'Laba Bersih' : 'Total Item Terjual'}
                                                        </span>
                                                        <span className="text-sm font-black text-gray-900 dark:text-white mt-0.5 block">
                                                            {canViewProfit
                                                                ? formatRupiah(activeSub.summary.net_profit)
                                                                : `${activeSub.summary.total_qty || 0} item`}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="overflow-x-auto">
                                                {displayedOrders.length === 0 ? (
                                                    <p className="p-8 text-center text-xs text-gray-400">{emptyMsg}</p>
                                                ) : (
                                                    <table className="w-full text-left text-xs">
                                                        <thead className="bg-gray-50 dark:bg-background-dark/50 text-gray-500 border-b border-slate-200 dark:border-[#282839]">
                                                            <tr>
                                                                <th className="py-3 px-4 font-semibold">No. Nota</th>
                                                                <th className="py-3 px-4 font-semibold">Jam</th>
                                                                <th className="py-3 px-4 font-semibold">Kasir</th>
                                                                <th className="py-3 px-4 font-semibold">Produk Dibeli</th>
                                                                <th className="py-3 px-4 font-semibold">Metode</th>
                                                                <th className="py-3 px-4 font-semibold text-right">
                                                                    {activeTab === 'hvs' ? 'Total HVS' : activeTab === 'peci' ? 'Total Peci' : 'Total Utama'}
                                                                </th>
                                                                <th className="py-3 px-4 font-semibold text-center">Aksi</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                            {displayedOrders.map((ord: any) => (
                                                                <tr key={`${activeTab}-${ord.id}`} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                                                                    <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">
                                                                        <div>{ord.order_number}</div>
                                                                        {ord.is_mixed_order && (
                                                                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 text-[10px] font-semibold">
                                                                                Nota Campur · Utuh {formatRupiah(ord.full_total_amount ?? ord.total_amount)}
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-gray-500">
                                                                        {formatTime(ord.created_at)}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-gray-700 dark:text-gray-300 font-medium">
                                                                        {ord.cashier_name || 'Admin'}
                                                                    </td>
                                                                    <td className="py-3 px-4 max-w-xs truncate text-gray-600 dark:text-gray-400">
                                                                        {ord.items && ord.items.length > 0
                                                                            ? ord.items.map((it: any) => `${it.product_name} (${it.quantity})`).join(', ')
                                                                            : '-'}
                                                                    </td>
                                                                    <td className="py-3 px-4">
                                                                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                                                                            ord.payment_method === 'cash'
                                                                                ? 'bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-300'
                                                                                : 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                                                        }`}>
                                                                            {ord.payment_method}
                                                                        </span>
                                                                    </td>
                                                                    <td className="py-3 px-4 font-bold text-right text-gray-900 dark:text-white">
                                                                        {formatRupiah(ord.group_total ?? ord.total_amount)}
                                                                    </td>
                                                                    <td className="py-3 px-4 text-center">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleOpenReceiptModal(ord)}
                                                                            className="px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors"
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

                                {/* Tab QRIS: Pending QRIS & QRIS Lunas Terpisah */}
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
                                        if (entries.length === 0) return <span className="text-gray-400">Utama</span>;
                                        return (
                                            <div className="flex flex-wrap gap-1">
                                                {entries.map(([grp, amt]) => (
                                                    <span
                                                        key={grp}
                                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                                            grp === 'hvs'
                                                                ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'
                                                                : grp === 'peci'
                                                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                                                                : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-gray-300'
                                                        }`}
                                                    >
                                                        {grp}: {formatRupiah(Number(amt))}
                                                    </span>
                                                ))}
                                            </div>
                                        );
                                    };

                                    return (
                                        <div className="divide-y divide-slate-100 dark:divide-white/5">
                                            {/* Ringkasan QRIS */}
                                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-slate-50/70 dark:bg-background-dark/40 text-xs">
                                                <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50">
                                                    <span className="text-amber-700 dark:text-amber-300 font-semibold block">QRIS Pending ({qris.pending_count})</span>
                                                    <span className="text-sm font-black text-amber-800 dark:text-amber-200 mt-0.5 block">
                                                        {formatRupiah(qris.pending_amount || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                    <span className="text-gray-500 block">Total QRIS Lunas ({qris.completed_count})</span>
                                                    <span className="text-sm font-black text-indigo-600 dark:text-indigo-400 mt-0.5 block">
                                                        {formatRupiah(qris.completed_amount || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                    <span className="text-gray-500 block">QRIS Lunas Utama</span>
                                                    <span className="text-sm font-black text-gray-900 dark:text-white mt-0.5 block">
                                                        {formatRupiah(qris.by_group?.utama?.completed || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                    <span className="text-gray-500 block">QRIS Lunas HVS</span>
                                                    <span className="text-sm font-black text-sky-600 dark:text-sky-400 mt-0.5 block">
                                                        {formatRupiah(qris.by_group?.hvs?.completed || 0)}
                                                    </span>
                                                </div>
                                                <div className="p-3 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/70 dark:border-[#282839]">
                                                    <span className="text-gray-500 block">QRIS Lunas Peci</span>
                                                    <span className="text-sm font-black text-amber-600 dark:text-amber-400 mt-0.5 block">
                                                        {formatRupiah(qris.by_group?.peci?.completed || 0)}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Bagian 1: Pending QRIS */}
                                            <div>
                                                <div className="px-4 py-3 bg-amber-50/50 dark:bg-amber-950/15 flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        <span className="material-symbols-outlined text-[18px] text-amber-600">hourglass_top</span>
                                                        <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                                                            Antrean Pending QRIS ({pendingOrders.length})
                                                        </h4>
                                                    </div>
                                                    <span className="text-[11px] text-amber-700 dark:text-amber-300">
                                                        Klik Uang Masuk &amp; Lunas setelah dana masuk ke rekening QRIS
                                                    </span>
                                                </div>
                                                <div className="overflow-x-auto">
                                                    {pendingOrders.length === 0 ? (
                                                        <p className="p-6 text-center text-xs text-gray-400">
                                                            Tidak ada transaksi QRIS yang masih pending pada tanggal ini.
                                                        </p>
                                                    ) : (
                                                        <table className="w-full text-left text-xs">
                                                            <thead className="bg-gray-50 dark:bg-background-dark/50 text-gray-500 border-b border-slate-200 dark:border-[#282839]">
                                                                <tr>
                                                                    <th className="py-3 px-4 font-semibold">No. Nota</th>
                                                                    <th className="py-3 px-4 font-semibold">Jam</th>
                                                                    <th className="py-3 px-4 font-semibold">Kasir</th>
                                                                    <th className="py-3 px-4 font-semibold">Produk Dibeli</th>
                                                                    <th className="py-3 px-4 font-semibold">Kelompok Kas</th>
                                                                    <th className="py-3 px-4 font-semibold text-right">Total QRIS</th>
                                                                    <th className="py-3 px-4 font-semibold text-center">Aksi</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                                {pendingOrders.map((ord: any) => (
                                                                    <tr key={`qris-pending-${ord.id}`} className="bg-amber-50/20 dark:bg-amber-950/10 hover:bg-amber-50/50 dark:hover:bg-white/5 transition-colors">
                                                                        <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">
                                                                            <div>{ord.order_number}</div>
                                                                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 text-[10px] font-bold">
                                                                                PENDING
                                                                            </span>
                                                                        </td>
                                                                        <td className="py-3 px-4 text-gray-500">{formatTime(ord.created_at)}</td>
                                                                        <td className="py-3 px-4 text-gray-700 dark:text-gray-300 font-medium">{ord.cashier_name || 'Kasir'}</td>
                                                                        <td className="py-3 px-4 max-w-xs truncate text-gray-600 dark:text-gray-400">
                                                                            {ord.items && ord.items.length > 0
                                                                                ? ord.items.map((it: any) => `${it.product_name} (${it.quantity})`).join(', ')
                                                                                : '-'}
                                                                        </td>
                                                                        <td className="py-3 px-4">{renderBreakdownBadges(ord)}</td>
                                                                        <td className="py-3 px-4 font-black text-right text-amber-700 dark:text-amber-300">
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
                                                                                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-sm disabled:opacity-50"
                                                                                        >
                                                                                            {qrisActionId === ord.id ? 'Memproses...' : 'Uang Masuk & Lunas'}
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            disabled={qrisActionId === ord.id}
                                                                                            onClick={() => setPendingCancelQris(ord)}
                                                                                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300 text-[11px] font-bold disabled:opacity-50"
                                                                                        >
                                                                                            Batalkan
                                                                                        </button>
                                                                                    </>
                                                                                )}
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleOpenReceiptModal(ord)}
                                                                                    className="px-2.5 py-1.5 text-[11px] font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors"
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

                                            {/* Bagian 2: QRIS Sudah Lunas */}
                                            <div>
                                                <div className="px-4 py-3 bg-indigo-50/40 dark:bg-indigo-950/15 flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        <span className="material-symbols-outlined text-[18px] text-indigo-600">verified</span>
                                                        <h4 className="text-xs font-bold text-gray-900 dark:text-white">
                                                            Riwayat Pembayaran QRIS Lunas ({completedOrders.length})
                                                        </h4>
                                                    </div>
                                                </div>
                                                <div className="overflow-x-auto">
                                                    {completedOrders.length === 0 ? (
                                                        <p className="p-6 text-center text-xs text-gray-400">
                                                            Belum ada transaksi QRIS yang dilunasi pada tanggal ini.
                                                        </p>
                                                    ) : (
                                                        <table className="w-full text-left text-xs">
                                                            <thead className="bg-gray-50 dark:bg-background-dark/50 text-gray-500 border-b border-slate-200 dark:border-[#282839]">
                                                                <tr>
                                                                    <th className="py-3 px-4 font-semibold">No. Nota</th>
                                                                    <th className="py-3 px-4 font-semibold">Jam</th>
                                                                    <th className="py-3 px-4 font-semibold">Kasir</th>
                                                                    <th className="py-3 px-4 font-semibold">Produk Dibeli</th>
                                                                    <th className="py-3 px-4 font-semibold">Kelompok Kas</th>
                                                                    <th className="py-3 px-4 font-semibold text-right">Total QRIS</th>
                                                                    <th className="py-3 px-4 font-semibold text-center">Aksi</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                                {completedOrders.map((ord: any) => (
                                                                    <tr key={`qris-done-${ord.id}`} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                                                                        <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">
                                                                            <div>{ord.order_number}</div>
                                                                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 text-[10px] font-bold">
                                                                                LUNAS
                                                                            </span>
                                                                        </td>
                                                                        <td className="py-3 px-4 text-gray-500">{formatTime(ord.created_at)}</td>
                                                                        <td className="py-3 px-4 text-gray-700 dark:text-gray-300 font-medium">{ord.cashier_name || 'Kasir'}</td>
                                                                        <td className="py-3 px-4 max-w-xs truncate text-gray-600 dark:text-gray-400">
                                                                            {ord.items && ord.items.length > 0
                                                                                ? ord.items.map((it: any) => `${it.product_name} (${it.quantity})`).join(', ')
                                                                                : '-'}
                                                                        </td>
                                                                        <td className="py-3 px-4">{renderBreakdownBadges(ord)}</td>
                                                                        <td className="py-3 px-4 font-bold text-right text-indigo-600 dark:text-indigo-400">
                                                                            {formatRupiah(ord.total_amount)}
                                                                        </td>
                                                                        <td className="py-3 px-4 text-center">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleOpenReceiptModal(ord)}
                                                                                className="px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 rounded-lg transition-colors"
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

                                {/* Tab 2: Tabel Pengeluaran Kasir */}
                                {activeTab === 'expenses' && (
                                    <div className="overflow-x-auto">
                                        {settlementData.expenses.length === 0 ? (
                                            <p className="p-8 text-center text-xs text-gray-400">Tidak ada pengeluaran kas tercatat pada tanggal ini.</p>
                                        ) : (
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-gray-50 dark:bg-background-dark/50 text-gray-500 border-b border-slate-200 dark:border-[#282839]">
                                                    <tr>
                                                        <th className="py-3 px-4 font-semibold">Jam</th>
                                                        <th className="py-3 px-4 font-semibold">Kasir</th>
                                                        <th className="py-3 px-4 font-semibold">Kategori</th>
                                                        <th className="py-3 px-4 font-semibold">Keterangan / Keperluan</th>
                                                        <th className="py-3 px-4 font-semibold text-right">Nominal</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                    {settlementData.expenses.map((exp: any) => (
                                                        <tr key={exp.id} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                                                            <td className="py-3 px-4 text-gray-500">
                                                                {exp.created_at ? formatTime(exp.created_at) : '-'}
                                                            </td>
                                                            <td className="py-3 px-4 font-medium text-gray-700 dark:text-gray-300">
                                                                {exp.user_name || 'Kasir'}
                                                            </td>
                                                            <td className="py-3 px-4">
                                                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 dark:bg-background-dark border border-slate-200 dark:border-[#282839]">
                                                                    {exp.category}
                                                                </span>
                                                                {exp.cash_source && exp.cash_source !== 'utama' && (
                                                                    <span className={`ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                                        exp.cash_source === 'hvs'
                                                                            ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300'
                                                                            : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                                                    }`}>
                                                                        Kas {exp.cash_source}
                                                                    </span>
                                                                )}
                                                            </td>
                                                            <td className="py-3 px-4 text-gray-800 dark:text-gray-200">
                                                                {exp.description || '-'}
                                                            </td>
                                                            <td className="py-3 px-4 font-bold text-right text-red-600 dark:text-red-400">
                                                                {formatRupiah(exp.amount)}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        )}
                                    </div>
                                )}

                                {/* Tab 3: Tabel Riwayat Shift */}
                                {activeTab === 'shifts' && (
                                    <div className="overflow-x-auto">
                                        {settlementData.shifts.length === 0 ? (
                                            <p className="p-8 text-center text-xs text-gray-400">Tidak ada data shift kasir pada tanggal ini.</p>
                                        ) : (
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-gray-50 dark:bg-background-dark/50 text-gray-500 border-b border-slate-200 dark:border-[#282839]">
                                                    <tr>
                                                        <th className="py-3 px-4 font-semibold">Kasir</th>
                                                        <th className="py-3 px-4 font-semibold">Waktu Buka</th>
                                                        <th className="py-3 px-4 font-semibold">Waktu Tutup</th>
                                                        <th className="py-3 px-4 font-semibold">Modal Awal</th>
                                                        <th className="py-3 px-4 font-semibold">Kas Akhir</th>
                                                        <th className="py-3 px-4 font-semibold">Status</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                                    {settlementData.shifts.map((s: any) => (
                                                        <tr key={s.id} className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors">
                                                            <td className="py-3 px-4 font-bold text-gray-900 dark:text-white">
                                                                {s.user_name || 'Kasir'}
                                                            </td>
                                                            <td className="py-3 px-4 text-gray-500">
                                                                {new Date(s.started_at).toLocaleTimeString('id-ID')}
                                                            </td>
                                                            <td className="py-3 px-4 text-gray-500">
                                                                {s.ended_at ? new Date(s.ended_at).toLocaleTimeString('id-ID') : '-'}
                                                            </td>
                                                            <td className="py-3 px-4 font-semibold">
                                                                {formatRupiah(s.opening_cash)}
                                                            </td>
                                                            <td className="py-3 px-4 font-semibold">
                                                                {s.closing_cash !== null ? formatRupiah(s.closing_cash) : '-'}
                                                            </td>
                                                            <td className="py-3 px-4">
                                                                <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                                                                    s.status === 'open'
                                                                        ? 'bg-amber-100 text-amber-700'
                                                                        : 'bg-green-100 text-green-700'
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

            {/* Modal Konfirmasi Pembatalan QRIS Pending */}
            {pendingCancelQris && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Konfirmasi Batalkan QRIS Pending"
                >
                    <div className="bg-white dark:bg-surface-dark w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#282839] shadow-2xl p-5 space-y-4">
                        <div className="flex items-start gap-3">
                            <div className="size-10 rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 flex items-center justify-center shrink-0">
                                <span className="material-symbols-outlined text-[22px]">warning</span>
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                                    Batalkan Transaksi QRIS Pending #{pendingCancelQris.order_number}?
                                </h3>
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                                    Pesanan sebesar <strong>{formatRupiah(pendingCancelQris.total_amount)}</strong> akan ditandai batal dan seluruh stok produk otomatis dikembalikan.
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-2">
                            <button
                                type="button"
                                disabled={Boolean(qrisActionId)}
                                onClick={() => setPendingCancelQris(null)}
                                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#282839] text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5"
                            >
                                Tutup
                            </button>
                            <button
                                type="button"
                                disabled={Boolean(qrisActionId)}
                                onClick={handleCancelPendingQris}
                                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
                            >
                                {qrisActionId === pendingCancelQris.id ? 'Membatalkan...' : 'Ya, Batalkan & Kembalikan Stok'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default DailySettlementPage;

import { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { formatRupiah } from '../utils/format';
import { useTheme } from '../context/ThemeContext';
import { DashboardContextType } from '../layouts/DashboardLayout';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
    PieChart, Pie, Cell, LineChart, Line, Legend
} from 'recharts';
import EmployeeTransactionsModal from '../components/EmployeeTransactionsModal';

// --- Interfaces ---

interface SalesSummary {
    total_transactions: number;
    total_revenue: number;
    total_tax: number;
    total_discounts: number;
    avg_order_value: number;
    completed_orders: number;
    refunded_orders: number;
}

interface SalesByDate {
    date: string;
    transactions: number;
    revenue: number;
    [key: string]: any;
}

interface SalesByCategory {
    category: string;
    transactions: number;
    items_sold: number;
    revenue: number;
    [key: string]: any;
}

interface TopProduct {
    id: string;
    name: string;
    sku: string;
    price: number;
    category: string;
    total_sold: number;
    total_revenue: number;
}

interface InventoryStatus {
    total_products: number;
    active_products: number;
    low_stock_products: number;
    out_of_stock_products: number;
    total_inventory_value: number;
}

interface EmployeePerformance {
    id: string;
    full_name: string;
    employee_id: string;
    avatar_url: string;
    transactions: number;
    total_sales: number;
    avg_sale: number;
    [key: string]: any;
}


interface Expense {
    id: string;
    category: string;
    amount: number;
    description: string;
    created_at: string;
    user_name?: string;
}

interface ExpenseSummary {
    category: string;
    total: number;
    [key: string]: any;
}

interface DailyFinancial {
    date: string;
    revenue: number;
    expense: number;
    net_profit: number;
}

const formatLocalDate = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

// --- Component ---

const ReportsPage = () => {
    // State
    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const { theme } = useTheme();
    const isDark = theme === 'dark';
    const { user, hasPermission } = useAuth();

    const canViewProfit = hasPermission('reports.view_profit');
    const canExport = hasPermission('reports.export');
    const canCreateExpense = hasPermission('expenses.create');
    const canManageUsers = user?.role === 'admin' || hasPermission('users.manage');
    const [activeTab, setActiveTab] = useState<'sales' | 'inventory' | 'employees' | 'tax'>('sales');
    const [dateRange, setDateRange] = useState(() => {
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        return {
            start: formatLocalDate(startOfMonth),
            end: formatLocalDate(now)
        };
    });
    const [filterType, setFilterType] = useState<'today' | 'week' | 'month' | 'custom'>('month');
    const [financialGroupBy, setFinancialGroupBy] = useState<'day' | 'week' | 'month' | 'year'>('day');

    // Data State
    const [salesSummary, setSalesSummary] = useState<SalesSummary | null>(null);
    const [salesByDate, setSalesByDate] = useState<SalesByDate[]>([]);
    const [salesByCategory, setSalesByCategory] = useState<SalesByCategory[]>([]);
    const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
    const [inventoryStatus, setInventoryStatus] = useState<InventoryStatus | null>(null);
    const [employeeStats, setEmployeeStats] = useState<EmployeePerformance[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [selectedEmployee, setSelectedEmployee] = useState<{ id: string; name: string } | null>(null);
    const [dailyFinancials, setDailyFinancials] = useState<DailyFinancial[]>([]);

    // Expense State
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [expenseSummary, setExpenseSummary] = useState<ExpenseSummary[]>([]);
    const [isAddingExpense, setIsAddingExpense] = useState(false);
    const [newExpense, setNewExpense] = useState({
        category: 'Belanja',
        amount: '',
        description: ''
    });
    const expenseCategories = ['Operasional', 'Belanja', 'Konsumsi', 'Tamu', 'Infaq', 'Lainnya', 'Tanah sewa', 'Arisan'];

    // Race condition handling
    const requestRef = useRef<number>(0);

    // --- Helpers ---

    const handleFilterChange = (type: 'today' | 'week' | 'month') => {
        setFilterType(type);
        const end = new Date();
        let start = new Date();

        if (type === 'today') {
            // Start is same as end (today)
        } else if (type === 'week') {
            start.setDate(end.getDate() - 7);
        } else if (type === 'month') {
            start = new Date(end.getFullYear(), end.getMonth(), 1);
        }

        setDateRange({
            start: formatLocalDate(start),
            end: formatLocalDate(end)
        });
    };

    const fetchSalesData = async () => {
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(null);
        try {
            const params = { start_date: dateRange.start, end_date: `${dateRange.end} 23:59:59` };

            const [summaryRes, byDateRes, byCatRes, topProdRes, dailyFinRes] = await Promise.all([
                api.get('/reports/sales/summary', { params }),
                api.get('/reports/sales/by-date', { params: { ...params, group_by: filterType === 'today' ? 'hour' : 'day' } }),
                api.get('/reports/sales/by-category', { params }),
                api.get('/reports/products/top-selling', { params: { ...params, limit: 5 } }),
                api.get('/reports/sales/daily-financials', { params: { ...params, group_by: financialGroupBy } })
            ]);

            if (requestId !== requestRef.current) return;

            setSalesSummary({
                ...summaryRes.data.data,
                total_transactions: Number(summaryRes.data.data.total_transactions),
                total_revenue: Number(summaryRes.data.data.total_revenue),
                total_tax: Number(summaryRes.data.data.total_tax),
                total_discounts: Number(summaryRes.data.data.total_discounts),
                avg_order_value: Number(summaryRes.data.data.avg_order_value),
                completed_orders: Number(summaryRes.data.data.completed_orders),
                refunded_orders: Number(summaryRes.data.data.refunded_orders),
            });
            setSalesByDate(byDateRes.data.data.map((item: any) => ({
                ...item,
                transactions: Number(item.transactions),
                revenue: Number(item.revenue)
            })));
            setSalesByCategory(byCatRes.data.data.map((item: any) => ({
                ...item,
                transactions: Number(item.transactions),
                items_sold: Number(item.items_sold),
                revenue: Number(item.revenue)
            })));
            setTopProducts(topProdRes.data.data.map((item: any) => ({
                ...item,
                price: Number(item.price),
                total_sold: Number(item.total_sold),
                total_revenue: Number(item.total_revenue)
            })));
            setDailyFinancials(dailyFinRes.data.data.map((item: any) => ({
                date: item.date,
                revenue: Number(item.revenue),
                expense: Number(item.expense),
                net_profit: Number(item.net_profit)
            })));
        } catch (error) {
            if (requestId === requestRef.current) {
                console.error("Failed to fetch sales reports", error);
                setError("Gagal memuat laporan penjualan. Silakan coba lagi.");
            }
        } finally {
            if (requestId === requestRef.current) {
                setLoading(false);
            }
        }
    };

    const fetchInventoryData = async () => {
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(null);
        try {
            const response = await api.get('/reports/inventory/status');

            if (requestId !== requestRef.current) return;

            const data = response.data.data;
            setInventoryStatus({
                ...data,
                total_products: Number(data.total_products),
                active_products: Number(data.active_products),
                low_stock_products: Number(data.low_stock_products),
                out_of_stock_products: Number(data.out_of_stock_products),
                total_inventory_value: Number(data.total_inventory_value)
            });
        } catch (error) {
            if (requestId === requestRef.current) {
                console.error("Failed to fetch inventory reports", error);
                setError("Gagal memuat status inventaris.");
            }
        } finally {
            if (requestId === requestRef.current) {
                setLoading(false);
            }
        }
    };

    const fetchEmployeeData = async () => {
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(null);
        try {
            const params = { start_date: dateRange.start, end_date: `${dateRange.end} 23:59:59` };
            const response = await api.get('/reports/employees/performance', { params });

            if (requestId !== requestRef.current) return;

            setEmployeeStats(response.data.data.map((item: any) => ({
                ...item,
                transactions: Number(item.transactions),
                total_sales: Number(item.total_sales),
                avg_sale: Number(item.avg_sale)
            })));
        } catch (error) {
            if (requestId === requestRef.current) {
                console.error("Failed to fetch employee reports", error);
                setError("Gagal memuat kinerja karyawan.");
            }
        } finally {
            if (requestId === requestRef.current) {
                setLoading(false);
            }
        }
    };

    const fetchExpensesData = async () => {
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(null);
        try {
            const params = { start_date: dateRange.start, end_date: `${dateRange.end} 23:59:59` };

            const [listRes, summaryRes] = await Promise.all([
                api.get('/expenses', { params }),
                api.get('/expenses', { params: { ...params, summary: 'true' } })
            ]);

            if (requestId !== requestRef.current) return;

            setExpenses(listRes.data.data.map((item: any) => ({
                ...item,
                amount: Number(item.amount)
            })));
            setExpenseSummary(summaryRes.data.data.map((item: any) => ({
                category: item.category,
                total: Number(item.total)
            })));
        } catch (error) {
            if (requestId === requestRef.current) {
                console.error("Failed to fetch expenses", error);
                // Don't block the whole page if expenses fail, just log
            }
        } finally {
            if (requestId === requestRef.current) {
                setLoading(false);
            }
        }
    };

    const handleAddExpense = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            await api.post('/expenses', {
                ...newExpense,
                amount: parseFloat(newExpense.amount),
                date: new Date().toISOString() // Use current time for expense
            });
            setIsAddingExpense(false);
            setNewExpense({ category: 'Belanja', amount: '', description: '' });
            fetchExpensesData(); // Refresh list
            // Also refresh sales data if needed, but expenses are usually separate from sales revenue unless calculated together
        } catch (err) {
            alert('Gagal menyimpan pengeluaran');
            console.error(err);
        }
    };

    // --- Effects ---

    useEffect(() => {
        if (activeTab === 'sales') {
            fetchSalesData();
        } else if (activeTab === 'tax') {
            fetchSalesData();
            fetchExpensesData();
        }
    }, [activeTab, dateRange, filterType, financialGroupBy]);

    useEffect(() => {
        if (activeTab === 'inventory') {
            fetchInventoryData();
        }
    }, [activeTab]);

    useEffect(() => {
        if (activeTab === 'employees') {
            fetchEmployeeData();
        }
    }, [activeTab, dateRange]);

    // --- Export ---
    // --- Export ---
    const handleExport = () => {
        const escapeCSV = (val: any) => {
            if (val === null || val === undefined) return '""';
            return `"${String(val).replace(/"/g, '""')}"`;
        };

        let csvContent = "";
        let fileName = "laporan.csv";
        const title = activeTab === 'sales' ? "Laporan Penjualan & Keuangan"
            : activeTab === 'inventory' ? "Laporan Status Inventaris"
                : activeTab === 'employees' ? "Laporan Kinerja Karyawan"
                    : "Laporan";

        // Add BOM for Excel UTF-8 compatibility
        const BOM = "\uFEFF";
        csvContent += BOM;

        // Metadata Header - Using semicolon delimiter
        csvContent += `${title}\n`;
        csvContent += `Periode;${dateRange.start} s.d ${dateRange.end}\n`;
        csvContent += `Tanggal Cetak;${new Date().toLocaleString('id-ID')}\n\n`;

        if (activeTab === 'sales') {
            // Use dailyFinancials if available for nicer export, or fall back to salesByDate
            if (dailyFinancials.length > 0) {
                csvContent += "Tanggal;Pendapatan;Pengeluaran;Laba Bersih\n";
                dailyFinancials.forEach(row => {
                    csvContent += `${escapeCSV(new Date(row.date).toLocaleDateString('id-ID'))};${row.revenue};${row.expense};${row.net_profit}\n`;
                });
                // Add Total Row
                const totalRev = dailyFinancials.reduce((acc, c) => acc + c.revenue, 0);
                const totalExp = dailyFinancials.reduce((acc, c) => acc + c.expense, 0);
                const totalNet = dailyFinancials.reduce((acc, c) => acc + c.net_profit, 0);
                csvContent += `TOTAL;${totalRev};${totalExp};${totalNet}\n`;
            } else if (salesByDate.length > 0) {
                csvContent += "Tanggal;Transaksi;Pendapatan\n";
                salesByDate.forEach(row => {
                    csvContent += `${escapeCSV(row.date)};${row.transactions};${row.revenue}\n`;
                });
            }
            fileName = "laporan_penjualan_harian.csv";

        } else if (activeTab === 'inventory' && inventoryStatus) {
            csvContent += "Metrik;Nilai\n";
            csvContent += `Total Produk;${inventoryStatus.total_products}\n`;
            csvContent += `Produk Aktif;${inventoryStatus.active_products}\n`;
            csvContent += `Stok Tipis;${inventoryStatus.low_stock_products}\n`;
            csvContent += `Stok Habis;${inventoryStatus.out_of_stock_products}\n`;
            csvContent += `Nilai Inventaris (Rp);${inventoryStatus.total_inventory_value}\n`;
            fileName = "status_inventaris.csv";

        } else if (activeTab === 'employees' && employeeStats.length > 0) {
            csvContent += "Nama Karyawan;ID Karyawan;Total Transaksi;Total Penjualan;Rata-rata Penjualan\n";
            employeeStats.forEach(row => {
                csvContent += `${escapeCSV(row.full_name)};${escapeCSV(row.employee_id)};${row.transactions};${row.total_sales};${row.avg_sale}\n`;
            });
            fileName = "kinerja_karyawan.csv";

        } else if (activeTab === 'tax' && salesSummary) {
            csvContent += "Metrik;Nilai\n";
            csvContent += `Total Pajak Terkumpul;${salesSummary.total_tax}\n`;
            csvContent += `Total Diskon Diberikan;${salesSummary.total_discounts}\n`;
            csvContent += `Total Pengembalian (Refund);${salesSummary.refunded_orders}\n`;

            // Add expense summary if available
            if (expenseSummary.length > 0) {
                csvContent += "\n\nRincian Pengeluaran per Kategori\n";
                csvContent += "Kategori;Total\n";
                expenseSummary.forEach(exp => {
                    csvContent += `${escapeCSV(exp.category)};${exp.total}\n`;
                });
            }
            fileName = "laporan_pajak_pengeluaran.csv";

        } else {
            alert("Tidak ada data untuk diekspor pada tampilan saat ini.");
            return;
        }

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 100);
    };

    // --- Colors for Charts ---
    const COLORS = ['#6467f2', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

    // Calculated Summaries
    const totalExpenses = expenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const totalEmployeeSales = employeeStats.reduce((sum, e) => sum + (Number(e.total_sales) || 0), 0);
    const totalEmployeeTransactions = employeeStats.reduce((sum, e) => sum + (Number(e.transactions) || 0), 0);
    const topEmployee = employeeStats.length > 0
        ? [...employeeStats].sort((a, b) => Number(b.total_sales) - Number(a.total_sales))[0]
        : null;

    return (
        <div className="flex h-screen w-full overflow-hidden bg-paper font-sans text-ink">

            <main className="flex-1 flex flex-col h-full overflow-hidden relative">
                {/* Header */}
                <header className="flex-shrink-0 px-4 md:px-8 py-4 md:py-5 flex flex-col gap-3 border-b border-rule bg-paper-2 transition-colors">
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <button
                                onClick={toggleSidebar}
                                className="p-2 -ml-2 text-muted hover:text-primary transition-colors rounded-lg hover:bg-paper-3 shrink-0" title="Buka Menu"
                            >
                                <span className="material-symbols-outlined">menu</span>
                            </button>
                            <h1 className="font-display text-2xl font-medium text-ink">Laporan & Analisis</h1>
                        </div>

                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                            {/* Date Filter */}
                            <div className="flex flex-wrap items-center bg-paper border border-rule rounded-xl p-1 gap-1 w-full sm:w-auto transition-colors">
                                {[
                                    { id: 'today', label: 'Hari Ini' },
                                    { id: 'week', label: 'Minggu Ini' },
                                    { id: 'month', label: 'Bulan Ini' }
                                ].map((t) => (
                                    <button
                                        key={t.id}
                                        onClick={() => handleFilterChange(t.id as any)}
                                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex-1 sm:flex-none whitespace-nowrap ${filterType === t.id ? 'bg-primary text-primary-ink' : 'text-muted hover:text-ink'}`}
                                    >
                                        {t.label}
                                    </button>
                                ))}
                                <div className="w-px h-4 bg-rule mx-0.5 hidden sm:block" />
                                <div className="flex items-center gap-2 px-2.5 w-full sm:w-auto border-t border-rule sm:border-t-0 pt-2 sm:pt-0 mt-1 sm:mt-0 justify-between sm:justify-start">
                                    <input
                                        type="date"
                                        value={dateRange.start}
                                        onChange={(e) => {
                                            setFilterType('custom');
                                            setDateRange(prev => ({ ...prev, start: e.target.value }));
                                        }}
                                        className="bg-transparent text-xs font-semibold text-ink focus:outline-none w-[110px] tabular-nums"
                                    />
                                    <span className="text-muted font-bold">-</span>
                                    <input
                                        type="date"
                                        value={dateRange.end}
                                        onChange={(e) => {
                                            setFilterType('custom');
                                            setDateRange(prev => ({ ...prev, end: e.target.value }));
                                        }}
                                        className="bg-transparent text-xs font-semibold text-ink focus:outline-none w-[110px] tabular-nums"
                                    />
                                </div>
                            </div>

                            {canExport && (
                                <button
                                    onClick={handleExport}
                                    className="dusk-btn-primary px-3.5 py-2 min-h-0 text-xs w-full sm:w-auto"
                                >
                                    <span className="material-symbols-outlined text-[18px]">download</span>
                                    <span>Ekspor CSV</span>
                                </button>
                            )}

                            <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0">
                                <ThemeToggle />
                                <UserMenu />
                            </div>
                        </div>
                    </div>

                    {/* Tabs */}
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap -mx-4 md:-mx-8 px-4 md:px-8 pb-1">
                        {[
                            { id: 'sales', label: 'Ringkasan Penjualan' },
                            { id: 'inventory', label: 'Status Inventaris' },
                            { id: 'employees', label: 'Kinerja Karyawan' },
                            { id: 'tax', label: 'Pajak & Pengeluaran' }
                        ].map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id as any)}
                                className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex-shrink-0 ${activeTab === tab.id ? 'text-primary border-primary' : 'text-muted hover:text-ink border-transparent hover:border-rule'}`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </header>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-4 md:p-8">
                    {loading ? (
                        <div className="flex items-center justify-center h-64 text-muted text-sm">Memuat laporan…</div>
                    ) : error ? (
                        <div className="flex flex-col items-center justify-center h-64 text-danger">
                            <span className="material-symbols-outlined text-4xl mb-2">error</span>
                            <p>{error}</p>
                            <button
                                onClick={() => {
                                    if (activeTab === 'sales' || activeTab === 'tax') fetchSalesData();
                                    else if (activeTab === 'inventory') fetchInventoryData();
                                    else fetchEmployeeData();
                                }}
                                className="mt-4 px-4 py-2 bg-paper-2 border border-rule text-ink rounded-lg hover:bg-paper-3 transition-colors text-sm font-medium"
                            >
                                Coba Lagi
                            </button>
                        </div>
                    ) : (
                        <>
                            {/* SALES TAB */}
                            {activeTab === 'sales' && salesSummary && (
                                <div className="flex flex-col gap-6">
                                    {/* Ruled Stats Strip */}
                                    <div className="dusk-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-rule overflow-hidden">
                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Pendapatan</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {formatRupiah(salesSummary.total_revenue)}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Total kotor periode ini</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Transaksi</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {salesSummary.total_transactions.toLocaleString('id-ID')}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Transaksi berhasil</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Rata-rata Order</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {formatRupiah(salesSummary.avg_order_value)}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Rata-rata per nota</p>
                                        </div>

                                        <div className="p-4 sm:p-5 bg-success-bg flex flex-col justify-between">
                                            <span className="text-xs font-semibold text-success-ink">Penjualan Bersih</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-success-ink tabular-nums mt-2">
                                                {formatRupiah(Number(salesSummary.total_revenue) - Number(salesSummary.total_tax || 0))}
                                            </p>
                                            <p className="text-[11px] text-success-ink/80 mt-1">
                                                Setelah potongan diskon & pajak
                                            </p>
                                        </div>
                                    </div>

                                    {/* Charts Row */}
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                                        {/* Revenue Trend */}
                                        <div className="lg:col-span-2 dusk-surface p-6 min-h-[400px] transition-colors">
                                            <h3 className="font-display text-lg font-medium text-ink mb-6">Tren Pendapatan</h3>
                                            <div className="h-[300px] w-full">
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <LineChart data={salesByDate}>
                                                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" vertical={false} />
                                                        <XAxis dataKey="date" stroke="var(--color-muted)" fontSize={12} tickLine={false} axisLine={false} />
                                                        <YAxis stroke="var(--color-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `Rp${(value / 1000).toFixed(0)}k`} />
                                                        <Tooltip
                                                            contentStyle={{ backgroundColor: 'var(--color-paper-2)', borderColor: 'var(--color-rule)', color: 'var(--color-ink)', borderRadius: '10px' }}
                                                            itemStyle={{ color: 'var(--color-ink)' }}
                                                            formatter={(value: any) => formatRupiah(value)}
                                                        />
                                                        <Legend />
                                                        <Line type="monotone" dataKey="revenue" stroke="var(--color-accent)" strokeWidth={3} dot={{ r: 4, fill: 'var(--color-accent)' }} activeDot={{ r: 6 }} name="Pendapatan" />
                                                    </LineChart>
                                                </ResponsiveContainer>
                                            </div>
                                        </div>

                                        {/* Sales by Category */}
                                        <div className="dusk-surface p-6 min-h-[400px] transition-colors">
                                            <h3 className="font-display text-lg font-medium text-ink mb-6">Penjualan per Kategori</h3>
                                            <div className="h-[300px] w-full flex items-center justify-center">
                                                {salesByCategory.length > 0 ? (
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <PieChart>
                                                            <Pie
                                                                data={salesByCategory}
                                                                cx="50%"
                                                                cy="50%"
                                                                innerRadius={60}
                                                                outerRadius={80}
                                                                paddingAngle={5}
                                                                dataKey="revenue"
                                                                nameKey="category"
                                                            >
                                                                {salesByCategory.map((_, index) => (
                                                                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                                ))}
                                                            </Pie>
                                                            <Tooltip
                                                                contentStyle={{ backgroundColor: 'var(--color-paper-2)', borderColor: 'var(--color-rule)', color: 'var(--color-ink)', borderRadius: '10px' }}
                                                                itemStyle={{ color: 'var(--color-ink)' }}
                                                                formatter={(value: any) => formatRupiah(value)}
                                                            />
                                                            <Legend />
                                                        </PieChart>
                                                    </ResponsiveContainer>
                                                ) : (
                                                    <p className="text-muted text-sm">Tidak ada data penjualan per kategori</p>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Top Selling Products */}
                                    <div className="dusk-surface overflow-hidden transition-colors">
                                        <div className="p-6 border-b border-rule">
                                            <h3 className="font-display text-lg font-medium text-ink">Produk Terlaris</h3>
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left text-sm text-muted">
                                                <thead className="bg-paper-3 text-xs font-semibold text-ink border-b border-rule">
                                                    <tr>
                                                        <th className="px-6 py-4">Nama Produk</th>
                                                        <th className="px-6 py-4">Kategori</th>
                                                        <th className="px-6 py-4 text-right">Harga Satuan</th>
                                                        <th className="px-6 py-4 text-right">Terjual</th>
                                                        <th className="px-6 py-4 text-right">Total Pendapatan</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {topProducts.map((product) => (
                                                        <tr key={product.id} className="hover:bg-paper transition-colors">
                                                            <td className="px-6 py-4 font-medium text-ink">{product.name}</td>
                                                            <td className="px-6 py-4">{product.category}</td>
                                                            <td className="px-6 py-4 text-right tabular-nums">{formatRupiah(product.price)}</td>
                                                            <td className="px-6 py-4 text-right text-ink tabular-nums">{product.total_sold}</td>
                                                            <td className="px-6 py-4 text-right font-bold text-primary tabular-nums">{formatRupiah(product.total_revenue)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>

                                    {/* Daily Financial Breakdown */}
                                    <div className="dusk-surface overflow-hidden transition-colors">
                                        <div className="p-6 border-b border-rule flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                            <h3 className="font-display text-lg font-medium text-ink">Rincian Keuangan</h3>
                                            <div className="flex bg-paper p-1 rounded-xl border border-rule">
                                                {[
                                                    { id: 'day', label: 'Harian' },
                                                    { id: 'week', label: 'Mingguan' },
                                                    { id: 'month', label: 'Bulanan' },
                                                    { id: 'year', label: 'Tahunan' }
                                                ].map((t) => (
                                                    <button
                                                        key={t.id}
                                                        onClick={() => setFinancialGroupBy(t.id as any)}
                                                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${financialGroupBy === t.id ? 'bg-paper-2 text-primary border border-rule font-semibold' : 'text-muted hover:text-ink'}`}
                                                    >
                                                        {t.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left text-sm text-muted">
                                                <thead className="bg-paper-3 text-xs font-semibold text-ink border-b border-rule">
                                                    <tr>
                                                        <th className="px-6 py-4">Periode</th>
                                                        <th className="px-6 py-4 text-right">Pendapatan</th>
                                                        <th className="px-6 py-4 text-right">Pengeluaran</th>
                                                        <th className="px-6 py-4 text-right">Laba Bersih</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {dailyFinancials.length > 0 ? dailyFinancials.map((item, idx) => (
                                                        <tr key={idx} className="hover:bg-paper transition-colors">
                                                            <td className="px-6 py-4 font-medium text-ink">
                                                                {financialGroupBy === 'day' && new Date(item.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                                                                {financialGroupBy === 'month' && new Date(item.date + '-01').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}
                                                                {financialGroupBy === 'year' && item.date}
                                                                {financialGroupBy === 'week' && `Minggu ke-${item.date.split('-')[1]} (${item.date.split('-')[0]})`}
                                                            </td>
                                                            <td className="px-6 py-4 text-right text-success-ink font-medium tabular-nums">
                                                                {formatRupiah(item.revenue)}
                                                            </td>
                                                            <td className="px-6 py-4 text-right text-danger-ink font-medium tabular-nums">
                                                                {formatRupiah(item.expense)}
                                                            </td>
                                                            <td className={`px-6 py-4 text-right font-bold tabular-nums ${item.net_profit >= 0 ? 'text-primary' : 'text-apricot-ink'}`}>
                                                                {formatRupiah(item.net_profit)}
                                                            </td>
                                                        </tr>
                                                    )) : (
                                                        <tr>
                                                            <td colSpan={4} className="px-6 py-8 text-center text-muted">
                                                                Tidak ada data keuangan untuk periode ini
                                                            </td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                                {dailyFinancials.length > 0 && (
                                                    <tfoot className="bg-paper-3 font-bold text-ink border-t border-rule tabular-nums">
                                                        <tr>
                                                            <td className="px-6 py-4">Total</td>
                                                            <td className="px-6 py-4 text-right text-success-ink">
                                                                {formatRupiah(dailyFinancials.reduce((acc, curr) => acc + curr.revenue, 0))}
                                                            </td>
                                                            <td className="px-6 py-4 text-right text-danger-ink">
                                                                {formatRupiah(dailyFinancials.reduce((acc, curr) => acc + curr.expense, 0))}
                                                            </td>
                                                            <td className="px-6 py-4 text-right text-primary">
                                                                {formatRupiah(dailyFinancials.reduce((acc, curr) => acc + curr.net_profit, 0))}
                                                            </td>
                                                        </tr>
                                                    </tfoot>
                                                )}
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* INVENTORY TAB */}
                            {activeTab === 'inventory' && inventoryStatus && (
                                <div className="flex flex-col gap-6">
                                    <div className="dusk-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-rule overflow-hidden">
                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Produk Terdaftar</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {inventoryStatus.total_products.toLocaleString('id-ID')} Produk
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Data master barang toko</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Stok Menipis</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-apricot-ink tabular-nums mt-2">
                                                {inventoryStatus.low_stock_products} Produk
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Perlu segera restock/kulakan</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Stok Habis (Kosong)</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-danger-ink tabular-nums mt-2">
                                                {inventoryStatus.out_of_stock_products} Produk
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Barang tidak bisa dijual kasir</p>
                                        </div>

                                        <div className="p-4 sm:p-5 bg-success-bg flex flex-col justify-between">
                                            <span className="text-xs font-semibold text-success-ink">Total Aset Inventaris</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-success-ink tabular-nums mt-2">
                                                {formatRupiah(inventoryStatus.total_inventory_value)}
                                            </p>
                                            <p className="text-[11px] text-success-ink/80 mt-1">Estimasi modal barang fisik</p>
                                        </div>
                                    </div>

                                    <div className="dusk-surface p-6 min-h-[400px] transition-colors">
                                        <h3 className="font-display text-base sm:text-lg font-medium text-ink mb-6">Distribusi Status Stok</h3>
                                        <div className="h-[300px] w-full">
                                            <ResponsiveContainer width="100%" height="100%">
                                                <PieChart>
                                                    <Pie
                                                        data={[
                                                            { name: 'Aktif (Aman)', value: Math.max(inventoryStatus.active_products - inventoryStatus.low_stock_products - inventoryStatus.out_of_stock_products, 0) },
                                                            { name: 'Stok Tipis', value: inventoryStatus.low_stock_products },
                                                            { name: 'Stok Habis', value: inventoryStatus.out_of_stock_products },
                                                        ]}
                                                        cx="50%"
                                                        cy="50%"
                                                        innerRadius={0}
                                                        outerRadius={100}
                                                        dataKey="value"
                                                    >
                                                        <Cell key="cell-active" fill="#10b981" />
                                                        <Cell key="cell-low" fill="#f59e0b" />
                                                        <Cell key="cell-out" fill="#ef4444" />
                                                    </Pie>
                                                    <Tooltip contentStyle={{ backgroundColor: 'var(--color-paper-2)', borderColor: 'var(--color-rule)', color: 'var(--color-ink)', borderRadius: '10px' }} itemStyle={{ color: 'var(--color-ink)' }} />
                                                    <Legend />
                                                </PieChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* EMPLOYEES TAB */}
                            {activeTab === 'employees' && (
                                <div className="flex flex-col gap-6">
                                    <div className="dusk-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-rule overflow-hidden">
                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Karyawan Aktif</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {employeeStats.length} Karyawan
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Staf kasir bertugas</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Transaksi Kasir</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {totalEmployeeTransactions.toLocaleString('id-ID')}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Total nota ditangani</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Rata-rata Penjualan</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {formatRupiah(employeeStats.length > 0 ? (totalEmployeeSales / employeeStats.length) : 0)}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Omset rata-rata per staf</p>
                                        </div>

                                        <div className="p-4 sm:p-5 bg-primary-soft flex flex-col justify-between">
                                            <span className="text-xs font-semibold text-primary">Kasir Terbaik</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink truncate mt-2">
                                                {topEmployee ? topEmployee.full_name : '-'}
                                            </p>
                                            <p className="text-[11px] text-primary mt-1 tabular-nums">
                                                {topEmployee ? `${formatRupiah(topEmployee.total_sales)} omset` : 'Belum ada data'}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Table Kinerja Karyawan */}
                                    <div className="dusk-surface overflow-hidden transition-colors">
                                        <div className="p-4 sm:p-6 border-b border-rule">
                                            <h3 className="font-display text-base sm:text-lg font-medium text-ink">Tabel Kinerja Karyawan</h3>
                                            <p className="text-xs text-muted mt-0.5">Rincian performa penjualan setiap staf kasir</p>
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left text-sm text-muted">
                                                <thead className="bg-paper-3 text-xs font-semibold text-ink border-b border-rule">
                                                    <tr>
                                                        <th className="px-6 py-4">Karyawan</th>
                                                        <th className="px-6 py-4">ID</th>
                                                        <th className="px-6 py-4 text-right">Transaksi Ditangani</th>
                                                        <th className="px-6 py-4 text-right">Rata-rata Transaksi</th>
                                                        <th className="px-6 py-4 text-right">Total Penjualan</th>
                                                        <th className="px-6 py-4">Kinerja</th>
                                                        <th className="px-6 py-4 text-center">Detail</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {employeeStats.length > 0 ? employeeStats.map((emp) => (
                                                        <tr key={emp.id} className="hover:bg-paper transition-colors">
                                                            <td className="px-6 py-4 font-medium text-ink flex items-center gap-3">
                                                                <div className="size-8 rounded-full bg-primary-soft flex items-center justify-center text-primary font-semibold">
                                                                    {emp.full_name.charAt(0)}
                                                                </div>
                                                                {emp.full_name}
                                                            </td>
                                                            <td className="px-6 py-4 tabular-nums">{emp.employee_id}</td>
                                                            <td className="px-6 py-4 text-right font-medium text-ink tabular-nums">{emp.transactions}</td>
                                                            <td className="px-6 py-4 text-right tabular-nums">{formatRupiah(emp.avg_sale)}</td>
                                                            <td className="px-6 py-4 text-right font-bold text-ink tabular-nums">{formatRupiah(emp.total_sales)}</td>
                                                            <td className="px-6 py-4">
                                                                <div className="w-full bg-paper-3 rounded-full h-2 max-w-[100px]">
                                                                    <div
                                                                        className="bg-primary h-2 rounded-full"
                                                                        style={{
                                                                            width: `${emp.total_sales ?
                                                                                Math.min((Number(emp.total_sales) / Math.max(...employeeStats.map(e => Number(e.total_sales)))) * 100, 100)
                                                                                : 0}%`
                                                                        }}
                                                                    />
                                                                </div>
                                                            </td>
                                                            <td className="px-6 py-4 text-center">
                                                                <button
                                                                    onClick={() => setSelectedEmployee({ id: emp.id, name: emp.full_name })}
                                                                    className="p-1.5 text-primary hover:bg-primary-soft rounded-lg transition-colors"
                                                                    title="Lihat Detail Transaksi"
                                                                >
                                                                    <span className="material-symbols-outlined text-[20px]">visibility</span>
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    )) : (
                                                        <tr>
                                                            <td colSpan={7} className="px-6 py-8 text-center text-muted">Belum ada data kinerja karyawan pada rentang tanggal ini.</td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>

                                    {/* Chart Penjualan per Karyawan */}
                                    <div className="dusk-surface p-6 min-h-[400px] transition-colors">
                                        <h3 className="font-display text-base sm:text-lg font-medium text-ink mb-6">Grafik Penjualan per Karyawan</h3>
                                        <div className="h-[300px] w-full">
                                            {employeeStats.length > 0 ? (
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <BarChart data={employeeStats} layout="vertical">
                                                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-rule)" horizontal={false} />
                                                        <XAxis type="number" stroke="var(--color-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `Rp${(value / 1000).toFixed(0)}k`} />
                                                        <YAxis dataKey="full_name" type="category" stroke="var(--color-muted)" fontSize={12} tickLine={false} axisLine={false} width={100} />
                                                        <Tooltip
                                                            cursor={{ fill: 'var(--color-paper-3)' }}
                                                            contentStyle={{ backgroundColor: 'var(--color-paper-2)', borderColor: 'var(--color-rule)', color: 'var(--color-ink)', borderRadius: '10px' }}
                                                            formatter={(value: any) => formatRupiah(value)}
                                                        />
                                                        <Bar dataKey="total_sales" fill="var(--color-accent)" radius={[0, 4, 4, 0]} barSize={20} name="Total Penjualan" />
                                                    </BarChart>
                                                </ResponsiveContainer>
                                            ) : (
                                                <div className="h-full flex items-center justify-center text-muted text-sm">Tidak ada data grafik karyawan</div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAX & EXPENSES TAB */}
                            {activeTab === 'tax' && (
                                <div className="flex flex-col gap-6">
                                    <div className="dusk-surface grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-rule overflow-hidden">
                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Pajak Terkumpul</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {formatRupiah(salesSummary?.total_tax || 0)}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Pajak penjualan (PPN)</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Diskon Diberikan</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {formatRupiah(salesSummary?.total_discounts || 0)}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Potongan harga promo</p>
                                        </div>

                                        <div className="p-4 sm:p-5 flex flex-col justify-between">
                                            <span className="text-xs font-medium text-muted">Total Retur (Refund)</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-ink tabular-nums mt-2">
                                                {(salesSummary?.refunded_orders || 0).toLocaleString('id-ID')}
                                            </p>
                                            <p className="text-[11px] text-muted mt-1">Transaksi nota dibatalkan</p>
                                        </div>

                                        <div className="p-4 sm:p-5 bg-danger-bg flex flex-col justify-between">
                                            <span className="text-xs font-semibold text-danger-ink">Total Biaya Pengeluaran</span>
                                            <p className="font-display text-xl sm:text-2xl font-medium text-danger-ink tabular-nums mt-2">
                                                {formatRupiah(totalExpenses)}
                                            </p>
                                            <p className="text-[11px] text-danger-ink/80 mt-1 tabular-nums">
                                                {expenses.length} Catatan pos biaya toko
                                            </p>
                                        </div>
                                    </div>

                                    {/* Charts Row */}
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                        {/* Chart 1 */}
                                        <div className="dusk-surface p-6 min-h-[380px] flex flex-col transition-colors">
                                            <div className="flex items-center justify-between mb-4">
                                                <div>
                                                    <h3 className="font-display text-base font-medium text-ink">Rincian Potongan Keuangan</h3>
                                                    <p className="text-xs text-muted mt-0.5">Perbandingan potongan diskon vs pajak terhimpun</p>
                                                </div>
                                                <span className="material-symbols-outlined text-[18px] text-muted">pie_chart</span>
                                            </div>
                                            <div className="h-[280px] w-full flex-1 flex items-center justify-center">
                                                {((Number(salesSummary?.total_tax) || 0) > 0 || (Number(salesSummary?.total_discounts) || 0) > 0) ? (
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <PieChart>
                                                            <Pie
                                                                data={[
                                                                    { name: 'Pajak', value: Number(salesSummary?.total_tax || 0) },
                                                                    { name: 'Diskon', value: Number(salesSummary?.total_discounts || 0) },
                                                                ]}
                                                                cx="50%"
                                                                cy="50%"
                                                                innerRadius={65}
                                                                outerRadius={95}
                                                                paddingAngle={4}
                                                                dataKey="value"
                                                            >
                                                                <Cell fill="#6467f2" />
                                                                <Cell fill="#f59e0b" />
                                                            </Pie>
                                                            <Tooltip
                                                                contentStyle={{ backgroundColor: 'var(--color-paper-2)', borderColor: 'var(--color-rule)', color: 'var(--color-ink)', borderRadius: '10px' }}
                                                                itemStyle={{ color: 'var(--color-ink)' }}
                                                                formatter={(value: any) => formatRupiah(value)}
                                                            />
                                                            <Legend verticalAlign="bottom" height={36} />
                                                        </PieChart>
                                                    </ResponsiveContainer>
                                                ) : (
                                                    <div className="flex flex-col items-center justify-center text-muted gap-2 py-8">
                                                        <span className="material-symbols-outlined text-4xl opacity-60">donut_large</span>
                                                        <p className="text-xs font-medium">Tidak ada data potongan pajak & diskon pada periode ini</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Chart 2 */}
                                        <div className="dusk-surface p-6 min-h-[380px] flex flex-col transition-colors">
                                            <div className="flex items-center justify-between mb-4">
                                                <div>
                                                    <h3 className="font-display text-base font-medium text-ink">Komposisi Pengeluaran per Kategori</h3>
                                                    <p className="text-xs text-muted mt-0.5">Alokasi pos belanja dan beban operasional toko</p>
                                                </div>
                                                <span className="material-symbols-outlined text-[18px] text-muted">account_balance_wallet</span>
                                            </div>
                                            <div className="h-[280px] w-full flex-1 flex items-center justify-center">
                                                {expenseSummary.length > 0 ? (
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <PieChart>
                                                            <Pie
                                                                data={expenseSummary}
                                                                cx="50%"
                                                                cy="50%"
                                                                innerRadius={65}
                                                                outerRadius={95}
                                                                paddingAngle={4}
                                                                dataKey="total"
                                                                nameKey="category"
                                                            >
                                                                {expenseSummary.map((_, index) => (
                                                                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                                                ))}
                                                            </Pie>
                                                            <Tooltip
                                                                contentStyle={{ backgroundColor: 'var(--color-paper-2)', borderColor: 'var(--color-rule)', color: 'var(--color-ink)', borderRadius: '10px' }}
                                                                itemStyle={{ color: 'var(--color-ink)' }}
                                                                formatter={(value: any) => formatRupiah(value)}
                                                            />
                                                            <Legend verticalAlign="bottom" height={36} />
                                                        </PieChart>
                                                    </ResponsiveContainer>
                                                ) : (
                                                    <div className="flex flex-col items-center justify-center text-muted gap-2 py-8">
                                                        <span className="material-symbols-outlined text-4xl opacity-60">pie_chart</span>
                                                        <p className="text-xs font-medium">Belum ada catatan pengeluaran operasional pada periode ini</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Row 3: Expenses Table Card */}
                                    <div className="dusk-surface overflow-hidden transition-colors">
                                        <div className="p-4 sm:p-6 border-b border-rule flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <h3 className="font-display text-base sm:text-lg font-medium text-ink flex items-center gap-2">
                                                    <span className="material-symbols-outlined text-danger text-[20px]">receipt_long</span>
                                                    Daftar Riwayat Pengeluaran Toko
                                                </h3>
                                                <p className="text-xs text-muted mt-0.5 tabular-nums">
                                                    Total {expenses.length} transaksi pengeluaran tercatat dalam rentang tanggal terpilih
                                                </p>
                                            </div>
                                            {canCreateExpense && (
                                                <button
                                                    onClick={() => setIsAddingExpense(true)}
                                                    className="flex items-center gap-1.5 px-4 py-2 bg-danger hover:opacity-90 text-primary-ink rounded-xl transition-opacity text-xs font-semibold"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">add</span>
                                                    Catat Pengeluaran Baru
                                                </button>
                                            )}
                                        </div>

                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left text-sm text-muted">
                                                <thead className="bg-paper-3 text-xs font-semibold text-ink border-b border-rule">
                                                    <tr>
                                                        <th className="px-6 py-3.5">Tanggal</th>
                                                        <th className="px-6 py-3.5">Kategori</th>
                                                        <th className="px-6 py-3.5">Keterangan</th>
                                                        <th className="px-6 py-3.5">Dicatat Oleh</th>
                                                        <th className="px-6 py-3.5 text-right">Jumlah Biaya</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {expenses.length > 0 ? expenses.map((exp) => (
                                                        <tr key={exp.id} className="hover:bg-paper transition-colors">
                                                            <td className="px-6 py-4 font-medium text-ink whitespace-nowrap tabular-nums">
                                                                {new Date(exp.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                            </td>
                                                            <td className="px-6 py-4">
                                                                <span className="px-2.5 py-1 bg-danger-bg text-danger-ink rounded-lg text-xs font-semibold">
                                                                    {exp.category}
                                                                </span>
                                                            </td>
                                                            <td className="px-6 py-4 text-xs text-ink-2">
                                                                {exp.description || '-'}
                                                            </td>
                                                            <td className="px-6 py-4 text-xs font-medium">
                                                                {exp.user_name || 'Administrator'}
                                                            </td>
                                                            <td className="px-6 py-4 text-right font-bold text-danger-ink whitespace-nowrap tabular-nums">
                                                                {formatRupiah(exp.amount)}
                                                            </td>
                                                        </tr>
                                                    )) : (
                                                        <tr>
                                                            <td colSpan={5} className="px-6 py-12 text-center text-muted">
                                                                <div className="flex flex-col items-center justify-center gap-2">
                                                                    <span className="material-symbols-outlined text-4xl opacity-60">receipt</span>
                                                                    <p className="text-sm font-medium text-ink">Belum ada data pengeluaran pada rentang tanggal ini.</p>
                                                                    <p className="text-xs text-muted">Klik tombol “Catat Pengeluaran Baru” untuk menambahkan pos biaya.</p>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                                {expenses.length > 0 && (
                                                    <tfoot className="bg-paper-3 font-bold text-ink border-t border-rule">
                                                        <tr>
                                                            <td colSpan={4} className="px-6 py-4 text-right text-xs text-muted">
                                                                Total Pengeluaran:
                                                            </td>
                                                            <td className="px-6 py-4 text-right text-base text-danger-ink font-bold tabular-nums">
                                                                {formatRupiah(totalExpenses)}
                                                            </td>
                                                        </tr>
                                                    </tfoot>
                                                )}
                                            </table>
                                        </div>
                                    </div>

                                    {/* Add Expense Modal */}
                                    {isAddingExpense && (
                                        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-shade/70">
                                            <div className="bg-paper-2 border border-rule rounded-2xl w-full max-w-md p-6">
                                                <div className="flex justify-between items-center mb-5 pb-3 border-b border-rule">
                                                    <h3 className="font-display text-base sm:text-lg font-medium text-ink flex items-center gap-2">
                                                        <span className="material-symbols-outlined text-danger text-[20px]">add_circle</span>
                                                        Catat Pengeluaran Baru
                                                    </h3>
                                                    <button onClick={() => setIsAddingExpense(false)} className="text-muted hover:text-ink">
                                                        <span className="material-symbols-outlined text-[20px]">close</span>
                                                    </button>
                                                </div>
                                                <form onSubmit={handleAddExpense} className="space-y-4">
                                                    <div>
                                                        <label className="block text-xs font-semibold text-ink-2 mb-1.5">Kategori Beban</label>
                                                        <select
                                                            value={newExpense.category}
                                                            onChange={e => setNewExpense({ ...newExpense, category: e.target.value })}
                                                            className="dusk-input text-sm"
                                                        >
                                                            {expenseCategories.map(cat => (
                                                                <option key={cat} value={cat}>{cat}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-semibold text-ink-2 mb-1.5">Nominal Biaya (Rp)</label>
                                                        <input
                                                            type="number"
                                                            value={newExpense.amount}
                                                            onChange={e => setNewExpense({ ...newExpense, amount: e.target.value })}
                                                            placeholder="0"
                                                            required
                                                            min="0"
                                                            className="dusk-input text-sm tabular-nums"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-semibold text-ink-2 mb-1.5">Keterangan / Keperluan</label>
                                                        <textarea
                                                            value={newExpense.description}
                                                            onChange={e => setNewExpense({ ...newExpense, description: e.target.value })}
                                                            placeholder="Contoh: Beli pulsa token listrik, beli kantong plastik…"
                                                            rows={3}
                                                            className="dusk-input text-sm resize-none"
                                                        />
                                                    </div>
                                                    <div className="flex justify-end gap-2.5 pt-4 border-t border-rule">
                                                        <button
                                                            type="button"
                                                            onClick={() => setIsAddingExpense(false)}
                                                            className="px-4 py-2.5 text-xs font-semibold text-ink hover:bg-paper-3 rounded-xl border border-rule transition-colors"
                                                        >
                                                            Batal
                                                        </button>
                                                        <button
                                                            type="submit"
                                                            className="px-5 py-2.5 text-xs font-semibold text-primary-ink bg-danger hover:opacity-90 rounded-xl transition-opacity"
                                                        >
                                                            Simpan Pengeluaran
                                                        </button>
                                                    </div>
                                                </form>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </main >

            <EmployeeTransactionsModal
                isOpen={!!selectedEmployee}
                onClose={() => setSelectedEmployee(null)}
                employeeId={selectedEmployee?.id || ''}
                employeeName={selectedEmployee?.name || ''}
                dateRange={dateRange}
            />
        </div >
    );
};


export default ReportsPage;

import { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import Header from '../components/Header';
import { DashboardContextType } from '../layouts/DashboardLayout';
import ChartSection from '../components/ChartSection';
import TopSellingProducts from '../components/TopSellingProducts';
import RecentTransactions from '../components/RecentTransactions';
import LowStockReportModal from '../components/LowStockReportModal';
import { formatRupiah } from '../utils/format';
import { useAuth } from '../context/AuthContext';

const formatLocalDate = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const Dashboard = () => {
    const { user } = useAuth();
    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const canViewFinancials = user?.role === 'admin' || user?.role === 'manager';

    const [stats, setStats] = useState({
        revenue: 0,
        transactions: 0,
        netProfit: 0,
        lowStock: 0
    });
    const [chartData, setChartData] = useState<{ date: string; revenue: number }[]>([]);
    const [topProducts, setTopProducts] = useState<any[]>([]);
    const [recentTransactions, setRecentTransactions] = useState([]);
    const [lowStockProducts, setLowStockProducts] = useState([]);
    const [isStockModalOpen, setIsStockModalOpen] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchStats = async () => {
            try {
                const today = new Date();
                const todayStr = formatLocalDate(today);
                const weekAgo = new Date();
                weekAgo.setDate(weekAgo.getDate() - 6);
                const startWeekStr = formatLocalDate(weekAgo);

                const promises: Promise<any>[] = [
                    api.get('/orders/today'),
                    api.get('/products/low-stock'),
                    api.get(`/products/top-selling?limit=5&start_date=${todayStr}&end_date=${todayStr}`),
                    api.get('/orders?per_page=5')
                ];

                if (canViewFinancials) {
                    promises.push(
                        api.get(`/reports/sales/by-date?group_by=day&start_date=${startWeekStr}&end_date=${todayStr}`)
                    );
                }

                const results = await Promise.all(promises);
                const ordersRes = results[0];
                const lowStockRes = results[1];
                const topProductsRes = results[2];
                const recentRes = results[3];
                const chartRes = canViewFinancials ? results[4] : null;

                const revenue = parseFloat(ordersRes.data?.data?.total_revenue || 0);
                const transactions = parseInt(ordersRes.data?.data?.total_transactions || 0);
                const netProfit = parseFloat(ordersRes.data?.data?.net_profit || 0);

                setStats({
                    revenue,
                    transactions,
                    netProfit,
                    lowStock: lowStockRes.data?.data?.length || 0
                });

                setLowStockProducts(lowStockRes.data?.data || []);

                if (chartRes && chartRes.data?.data) {
                    const salesData = chartRes.data.data;
                    const last7Days: string[] = [];
                    for (let i = 6; i >= 0; i--) {
                        const d = new Date();
                        d.setDate(d.getDate() - i);
                        last7Days.push(formatLocalDate(d));
                    }

                    const processedChartData = last7Days.map(date => {
                        const found = salesData.find((item: any) => item.date === date);
                        return {
                            date,
                            revenue: found ? Number(found.revenue) : 0
                        };
                    });

                    setChartData(processedChartData);
                }

                let topProductsList = topProductsRes.data?.data || [];
                if (topProductsList.length === 0) {
                    try {
                        const fallbackRes = await api.get('/products/top-selling?limit=5');
                        topProductsList = fallbackRes.data?.data || [];
                    } catch {
                        // Abaikan jika fallback gagal
                    }
                }
                setTopProducts(topProductsList);
                setRecentTransactions(recentRes.data?.data?.orders || []);

            } catch (error) {
                console.error('Failed to fetch dashboard stats', error);
            } finally {
                setLoading(false);
            }
        };

        fetchStats();
    }, [user?.role, canViewFinancials]);

    return (
        <div className="flex flex-col gap-6 sm:gap-8 w-full p-4 sm:p-8 max-w-7xl mx-auto">
            <Header onMenuClick={toggleSidebar} />

            {/* Ruled KPI Tally */}
            <section
                aria-label="Ringkasan performa hari ini"
                className={`bg-paper-2 border border-rule rounded-xl grid grid-cols-1 sm:grid-cols-2 ${canViewFinancials ? 'lg:grid-cols-4' : ''} divide-y sm:divide-y-0 sm:divide-x divide-rule overflow-hidden`}
            >
                {canViewFinancials && (
                    <div className="p-5 flex flex-col justify-between gap-2">
                        <div className="flex items-center gap-2 text-muted text-sm font-medium">
                            <span className="material-symbols-outlined text-[18px] text-primary">payments</span>
                            <span>Penjualan Bersih</span>
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-medium text-ink num">
                            {loading ? '…' : formatRupiah(stats.revenue)}
                        </p>
                        <p className="text-xs text-muted num">
                            {stats.transactions} transaksi hari ini
                        </p>
                    </div>
                )}

                <div className="p-5 flex flex-col justify-between gap-2">
                    <div className="flex items-center gap-2 text-muted text-sm font-medium">
                        <span className="material-symbols-outlined text-[18px] text-primary">receipt_long</span>
                        <span>Total Transaksi</span>
                    </div>
                    <p className="font-display text-xl sm:text-2xl font-medium text-ink num">
                        {loading ? '…' : stats.transactions.toLocaleString('id-ID')}
                    </p>
                    <p className="text-xs text-muted">
                        Aktivitas kasir hari ini
                    </p>
                </div>

                <button
                    type="button"
                    onClick={() => setIsStockModalOpen(true)}
                    className="p-5 flex flex-col justify-between gap-2 text-left hover:bg-paper-3 transition-colors"
                >
                    <div className="flex items-center justify-between gap-2 text-muted text-sm font-medium w-full">
                        <span className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-[18px] text-apricot">warning</span>
                            <span>Stok Tipis &amp; Habis</span>
                        </span>
                        <span className="material-symbols-outlined text-[16px] text-muted">arrow_forward</span>
                    </div>
                    <p className="font-display text-xl sm:text-2xl font-medium text-apricot-ink num">
                        {loading ? '…' : `${stats.lowStock} Barang`}
                    </p>
                    <p className="text-xs text-muted">
                        {stats.lowStock > 0 ? 'Perlu restock segera' : 'Semua stok aman'}
                    </p>
                </button>

                {canViewFinancials && (
                    <div className="p-5 flex flex-col justify-between gap-2 bg-success-bg/50">
                        <div className="flex items-center gap-2 text-success-ink text-sm font-medium">
                            <span className="material-symbols-outlined text-[18px]">trending_up</span>
                            <span>Laba Bersih Hari Ini</span>
                        </div>
                        <p className="font-display text-xl sm:text-2xl font-medium text-success-ink num">
                            {loading ? '…' : formatRupiah(stats.netProfit)}
                        </p>
                        <p className="text-xs text-success-ink/80">
                            Keuntungan bersih masuk kas
                        </p>
                    </div>
                )}
            </section>

            <LowStockReportModal
                isOpen={isStockModalOpen}
                onClose={() => setIsStockModalOpen(false)}
                products={lowStockProducts}
                userRole={user?.role}
            />

            {canViewFinancials && (
                <ChartSection data={chartData} />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-8">
                <TopSellingProducts products={topProducts} />
                <RecentTransactions transactions={recentTransactions} />
            </div>
        </div>
    );
};

export default Dashboard;

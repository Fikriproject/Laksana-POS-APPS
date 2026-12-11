import {
    AreaChart,
    Area,
    XAxis,
    Tooltip,
    ResponsiveContainer,
    CartesianGrid
} from 'recharts';

import { formatRupiah } from '../utils/format';

interface ChartSectionProps {
    data: {
        date: string;
        revenue: number;
    }[];
}

const ChartSection = ({ data }: ChartSectionProps) => {
    const formatXAxis = (dateStr: string) => {
        const date = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`);
        return date.toLocaleDateString('id-ID', { weekday: 'short' });
    };

    const formatTooltip = (value: any) => {
        return formatRupiah(Number(value) || 0);
    };

    return (
        <section className="bg-paper-2 rounded-xl border border-rule p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                <div>
                    <h3 className="font-display text-base sm:text-lg font-medium text-ink">Tren Penjualan Mingguan</h3>
                    <p className="text-muted text-xs sm:text-sm">Performa omset penjualan selama 7 hari terakhir</p>
                </div>
                <a
                    href="/reports"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-primary bg-primary-soft hover:bg-primary/20 border border-primary/25 px-3.5 py-2 rounded-lg transition-colors"
                >
                    <span className="material-symbols-outlined text-[16px]">bar_chart</span>
                    <span>Lihat Laporan Lengkap</span>
                </a>
            </div>
            <div className="relative w-full h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data}>
                        <defs>
                            <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="var(--color-accent)" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="var(--color-accent)" stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-rule)" opacity={0.65} />
                        <XAxis
                            dataKey="date"
                            tickFormatter={formatXAxis}
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: 'var(--color-muted)', fontSize: 12 }}
                            dy={10}
                        />
                        <Tooltip
                            formatter={formatTooltip}
                            contentStyle={{
                                backgroundColor: 'var(--color-paper-2)',
                                border: '1px solid var(--color-rule)',
                                borderRadius: '10px',
                                color: 'var(--color-ink)'
                            }}
                            itemStyle={{ color: 'var(--color-accent)' }}
                            labelStyle={{ color: 'var(--color-muted)', marginBottom: '4px' }}
                            labelFormatter={(label: any) => new Date(String(label)).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                        />
                        <Area
                            type="monotone"
                            dataKey="revenue"
                            stroke="var(--color-accent)"
                            strokeWidth={2.5}
                            fillOpacity={1}
                            fill="url(#chartGradient)"
                        />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </section>
    );
};

export default ChartSection;

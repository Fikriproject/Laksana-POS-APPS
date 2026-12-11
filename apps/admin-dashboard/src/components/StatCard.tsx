interface StatCardProps {
    icon: string;
    iconBgColor?: string;
    iconColor?: string;
    label: string;
    value: string;
    change: string;
    changePositive: boolean;
    onClick?: () => void;
    actionable?: boolean;
}

const StatCard = ({ icon, iconColor = 'text-primary', label, value, change, changePositive, onClick, actionable }: StatCardProps) => {
    return (
        <div
            onClick={onClick}
            className={`bg-paper-2 p-5 rounded-xl border border-rule flex flex-col justify-between gap-4 ${actionable ? 'cursor-pointer hover:border-primary transition-colors' : ''}`}
        >
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <span className={`material-symbols-outlined text-[18px] shrink-0 ${iconColor}`}>{icon}</span>
                    <span className="text-muted text-sm font-medium truncate">{label}</span>
                </div>
                <span className={`${changePositive ? 'text-success-ink bg-success-bg' : 'text-danger-ink bg-danger-bg'} text-xs font-medium px-2 py-0.5 rounded-md shrink-0 num`}>
                    {change}
                </span>
            </div>
            <div>
                <h3 className="font-display text-2xl font-medium text-ink num">{value}</h3>
            </div>
        </div>
    );
};

export default StatCard;

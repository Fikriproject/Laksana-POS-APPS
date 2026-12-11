import { useAuth } from '../context/AuthContext';
import ThemeToggle from './ThemeToggle';
import UserMenu from './UserMenu';

interface HeaderProps {
    onMenuClick?: () => void;
}

const Header = ({ onMenuClick }: HeaderProps) => {
    const { user } = useAuth();

    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour < 11) return 'Selamat Pagi';
        if (hour < 15) return 'Selamat Siang';
        if (hour < 18) return 'Selamat Sore';
        return 'Selamat Malam';
    };

    const todayDate = new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });

    return (
        <header className="flex flex-col md:flex-row justify-between md:items-center gap-4 pb-4 border-b border-rule">
            <div className="flex items-center gap-3 sm:gap-4">
                <button
                    type="button"
                    onClick={onMenuClick}
                    className="inline-flex items-center justify-center size-10 -ml-1 text-muted hover:text-ink transition-colors rounded-lg hover:bg-paper-3 shrink-0"
                    title="Buka Menu"
                >
                    <span className="material-symbols-outlined text-[22px]">menu</span>
                </button>

                <div className="min-w-0">
                    <h2 className="font-display text-xl sm:text-2xl font-medium text-ink">
                        {getGreeting()}, {user?.full_name || 'Pengguna'}
                    </h2>
                    <p className="text-muted mt-0.5 text-sm">
                        {user?.role === 'admin' || user?.role === 'manager'
                            ? 'Ringkasan operasional dan performa toko Anda hari ini.'
                            : 'Ringkasan transaksi dan status persediaan stok toko hari ini.'}
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto md:ml-0">
                <div className="flex items-center gap-2 text-ink-2 bg-paper-2 px-3 h-10 rounded-lg border border-rule">
                    <span className="material-symbols-outlined text-[18px] text-primary">calendar_today</span>
                    <span className="text-xs font-medium num">{todayDate}</span>
                </div>
                <ThemeToggle />
                <UserMenu />
            </div>
        </header>
    );
};

export default Header;

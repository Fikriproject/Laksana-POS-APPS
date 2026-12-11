import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppUpdate } from '../context/UpdateContext';
import api from '../services/api';
import toast from 'react-hot-toast';
import { useEffect, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SidebarLinkProps {
    icon: string;
    label: string;
    to: string;
    danger?: boolean;
    badge?: number | string;
    badgeTitle?: string;
    onClick?: () => void;
}

const SidebarLink = ({ icon, label, to, danger, badge, badgeTitle, onClick }: SidebarLinkProps) => {
    const location = useLocation();
    const isActive = location.pathname === to;

    const baseClasses = 'flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-colors';

    let colorClasses = 'text-muted hover:bg-paper-3 hover:text-ink';
    if (isActive) {
        colorClasses = 'bg-primary text-primary-ink font-medium';
    } else if (danger) {
        colorClasses = 'text-muted hover:bg-danger-bg hover:text-danger-ink';
    }

    const showBadge = badge !== undefined && (typeof badge === 'string' ? badge.length > 0 : badge > 0);

    return (
        <Link to={to} onClick={onClick} className={`${baseClasses} ${colorClasses}`}>
            <span className="material-symbols-outlined text-[20px]">{icon}</span>
            <span className="text-sm font-medium flex-1">{label}</span>
            {showBadge && (
                <span
                    className={`px-2 py-0.5 rounded-full text-xs font-medium num ${
                        isActive
                            ? 'bg-paper/20 text-primary-ink'
                            : typeof badge === 'string'
                            ? 'bg-success-bg text-success-ink'
                            : 'bg-apricot-bg text-apricot-ink'
                    }`}
                    title={badgeTitle || `${badge} produk baru menunggu konfirmasi & input harga modal`}
                >
                    {badge}
                </span>
            )}
        </Link>
    );
};

interface SidebarProps {
    className?: string;
    isOpen?: boolean;
    onClose?: () => void;
}

const Sidebar = ({ className = '', isOpen = false, onClose }: SidebarProps) => {
    const { logout, login, user, store, hasPermission } = useAuth();
    const { hasUpdate, currentInfo } = useAppUpdate();
    const location = useLocation();
    const { isInstallable, isInstalled, installApp } = usePWAInstall();
    const [pendingProductsCount, setPendingProductsCount] = useState(0);
    const [myStores, setMyStores] = useState<Array<{ id: string; store_code: string; name: string }>>([]);
    const [switchingStore, setSwitchingStore] = useState(false);

    const canReviewPendingProducts = user?.role === 'admin' || (hasPermission('products.edit') && hasPermission('products.view_cost'));

    useEffect(() => {
        if (!user) return;
        api.get('/stores/my-stores')
            .then((res) => {
                if (Array.isArray(res.data?.data)) {
                    setMyStores(res.data.data);
                }
            })
            .catch(() => { });
    }, [user?.id, store?.id]);

    const handleSwitchStore = async (targetCode: string) => {
        if (!targetCode || targetCode === store?.store_code || switchingStore) return;
        setSwitchingStore(true);
        try {
            const res = await api.post('/stores/switch', { store_code: targetCode });
            const { token: newToken, user: newUser, store: newStore } = res.data.data;
            login(newToken, newUser, newStore);
            toast.success(`Berhasil pindah ke toko ${newStore.name}`);
            onClose?.();
            window.location.href = '/';
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Gagal pindah toko');
        } finally {
            setSwitchingStore(false);
        }
    };

    useEffect(() => {
        if (!user || !canReviewPendingProducts) return;
        const loadPendingCount = async () => {
            try {
                const res = await api.get('/products/filter-counts');
                setPendingProductsCount(Number(res.data?.data?.pending || 0));
            } catch {
                // Abaikan jika gagal memuat badge
            }
        };
        loadPendingCount();
        window.addEventListener('products-pending-updated', loadPendingCount);
        return () => window.removeEventListener('products-pending-updated', loadPendingCount);
    }, [user, canReviewPendingProducts, location.pathname]);

    const handleInstallClick = async () => {
        if (isInstallable) {
            const success = await installApp();
            if (success) {
                toast.success('Aplikasi Kasir Laksana berhasil dipasang.');
                onClose?.();
            }
        } else {
            toast('Untuk menginstal di HP atau Tablet: ketuk Menu browser lalu pilih Tambahkan ke Layar Utama.', {
                duration: 6000
            });
        }
    };

    // Close sidebar on route change
    useEffect(() => {
        onClose?.();
    }, [location.pathname]);

    // Close sidebar on Escape key
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen) {
                onClose?.();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    const allLinks = [
        { icon: 'dashboard', label: 'Dashboard', to: '/', roles: ['admin', 'manager', 'cashier'] },
        { icon: 'point_of_sale', label: 'Kasir', to: '/pos', permission: 'pos.access', roles: ['admin', 'manager', 'cashier'] },
        { icon: 'receipt_long', label: 'Rekap Harian', to: '/daily-settlement', permission: 'settlement.view', roles: ['admin', 'manager', 'cashier'] },
        { icon: 'shopping_bag', label: 'Produk', to: '/products', permission: 'products.view', roles: ['admin', 'manager', 'cashier'] },
        { icon: 'barcode_scanner', label: 'Cetak Barcode', to: '/barcodes', permission: 'barcode.print', roles: ['admin', 'manager'] },
        { icon: 'inventory_2', label: 'Inventaris', to: '/inventory', permission: 'inventory.view', roles: ['admin', 'manager'] },
        { icon: 'bar_chart', label: 'Laporan', to: '/reports', permission: 'reports.view', roles: ['admin', 'manager'] },
        { icon: 'print', label: 'Pengaturan Printer', to: '/settings/printer', permission: 'settings.printer', roles: ['admin', 'manager', 'cashier'] },
        { icon: 'receipt_long', label: 'Cetak Ulang Struk', to: '/pos?action=reprint', action: 'reprint_modal', permission: 'pos.reprint', roles: ['admin', 'manager', 'cashier'] },
        { icon: 'system_update', label: 'Update Sistem', to: '/updates', roles: ['admin', 'manager', 'cashier'] },
        { icon: 'person', label: 'Profil & Akun', to: '/profile', roles: ['admin', 'manager', 'cashier'] },
    ];

    const filteredLinks = allLinks.filter(link => {
        if (!user) return false;
        if (user.role === 'admin') return true;
        if (link.permission) {
            return hasPermission(link.permission);
        }
        return link.roles.includes(user.role);
    });

    return (
        <>
            {isOpen && (
                <div
                    className="fixed inset-0 bg-shade/70 z-50 transition-opacity duration-200"
                    onClick={onClose}
                />
            )}

            <aside className={`
                fixed inset-y-0 left-0 z-50 w-64 sm:w-72 h-full flex flex-col
                bg-paper-2 border-r border-rule
                transition-transform duration-200 ease-out
                ${isOpen ? 'translate-x-0' : '-translate-x-full'}
                ${className}
            `}>
                {/* Logo & Store Header */}
                <div className="p-5 sm:p-6 border-b border-rule space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="size-9 rounded-lg bg-primary text-primary-ink flex items-center justify-center shrink-0">
                                <span className="material-symbols-outlined text-[20px]">point_of_sale</span>
                            </div>
                            <div className="min-w-0">
                                <h1 className="font-display text-base font-medium leading-none text-ink truncate">
                                    {store?.name || 'Kasir Laksana'}
                                </h1>
                                <p className="text-muted text-xs mt-1 truncate num">
                                    {store?.store_code ? `@${store.store_code} ` : ''}v{currentInfo.version}
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-paper-3 transition-colors shrink-0"
                            title="Tutup Menu"
                        >
                            <span className="material-symbols-outlined text-[20px]">close</span>
                        </button>
                    </div>

                    {myStores.length > 1 && (
                        <div className="pt-1">
                            <label className="block text-xs font-medium text-muted mb-1">
                                Pindah toko
                            </label>
                            <select
                                value={store?.store_code || ''}
                                disabled={switchingStore}
                                onChange={(e) => handleSwitchStore(e.target.value)}
                                className="dusk-input h-9 px-2.5 text-xs font-medium text-ink"
                            >
                                {myStores.map((s) => (
                                    <option key={s.id} value={s.store_code}>
                                        {s.name} (@{s.store_code})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>

                {/* Navigation */}
                <nav className="flex-1 px-3 sm:px-4 py-4 flex flex-col gap-1 overflow-y-auto">
                    {filteredLinks.map(link => (
                        <SidebarLink
                            key={link.to}
                            icon={link.icon}
                            label={link.label}
                            to={link.to}
                            badge={
                                link.to === '/products'
                                    ? pendingProductsCount
                                    : link.to === '/updates' && hasUpdate
                                    ? 'Baru'
                                    : undefined
                            }
                            badgeTitle={
                                link.to === '/updates' && hasUpdate
                                    ? 'Pembaruan sistem tersedia untuk perangkat ini'
                                    : undefined
                            }
                            onClick={() => {
                                if ((link as any).action === 'reprint_modal') {
                                    window.dispatchEvent(new Event('open-reprint-modal'));
                                }
                                onClose?.();
                            }}
                        />
                    ))}
                </nav>

                {/* Install PWA Button / Status */}
                <div className="px-3 sm:px-4 py-2.5 border-t border-rule">
                    {!isInstalled ? (
                        <button
                            type="button"
                            onClick={handleInstallClick}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-rule bg-paper-3 hover:bg-paper text-ink font-medium text-xs sm:text-sm transition-colors"
                            title="Pasang aplikasi Kasir Laksana ke layar utama HP / Tablet / Desktop"
                        >
                            <span className="material-symbols-outlined text-[18px] text-primary">install_mobile</span>
                            <span>Install Aplikasi</span>
                        </button>
                    ) : (
                        <div className="flex items-center justify-center gap-1.5 py-1.5 text-xs text-success-ink font-medium">
                            <span className="material-symbols-outlined text-[16px]">verified</span>
                            <span>Aplikasi Terpasang (PWA)</span>
                        </div>
                    )}
                </div>

                {/* Logout */}
                <div className="p-4 border-t border-rule">
                    <button
                        type="button"
                        onClick={logout}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-muted hover:bg-danger-bg hover:text-danger-ink text-left"
                    >
                        <span className="material-symbols-outlined text-[20px]">logout</span>
                        <span className="text-sm font-medium">Keluar Akun</span>
                    </button>
                </div>
            </aside>
        </>
    );
};

export default Sidebar;

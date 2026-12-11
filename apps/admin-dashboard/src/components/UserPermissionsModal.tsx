import React, { useState, useEffect } from 'react';
import {
    PERMISSION_CATEGORIES,
    ALL_PERMISSION_KEYS,
    PRESET_CASHIER_STANDARD,
    PRESET_CASHIER_STOCK_HELPER,
    PRESET_MANAGER,
    PermissionCategory
} from '../utils/permissions';

interface UserPermissionsModalProps {
    isOpen: boolean;
    onClose: () => void;
    user: any;
    onSave: (userId: string, permissions: Record<string, boolean>) => Promise<void>;
}

export const UserPermissionsModal: React.FC<UserPermissionsModalProps> = ({
    isOpen,
    onClose,
    user,
    onSave
}) => {
    const [permissions, setPermissions] = useState<Record<string, boolean>>({});
    const [searchQuery, setSearchQuery] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (user && isOpen) {
            let initialPerms: Record<string, boolean> = {};
            if (user.permissions && typeof user.permissions === 'object') {
                initialPerms = { ...user.permissions };
            } else if (user.role === 'manager') {
                initialPerms = { ...PRESET_MANAGER };
            } else if (user.role === 'cashier') {
                initialPerms = { ...PRESET_CASHIER_STANDARD };
            }
            setPermissions(initialPerms);
            setSearchQuery('');
        }
    }, [user, isOpen]);

    if (!isOpen || !user) return null;

    const isAdmin = user.role === 'admin';

    const handleToggle = (key: string) => {
        if (isAdmin) return;
        setPermissions(prev => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    const handleSelectAll = () => {
        const next: Record<string, boolean> = {};
        ALL_PERMISSION_KEYS.forEach(key => {
            next[key] = true;
        });
        setPermissions(next);
    };

    const handleDeselectAll = () => {
        const next: Record<string, boolean> = {};
        ALL_PERMISSION_KEYS.forEach(key => {
            next[key] = false;
        });
        setPermissions(next);
    };

    const handleCategoryToggle = (cat: PermissionCategory, enableAll: boolean) => {
        setPermissions(prev => {
            const next = { ...prev };
            cat.permissions.forEach(p => {
                next[p.key] = enableAll;
            });
            return next;
        });
    };

    const handleApplyPreset = (preset: Record<string, boolean>) => {
        const next: Record<string, boolean> = {};
        ALL_PERMISSION_KEYS.forEach(key => {
            next[key] = !!preset[key];
        });
        setPermissions(next);
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            await onSave(user.id, permissions);
            onClose();
        } catch (error) {
            console.error('Failed to save permissions:', error);
        } finally {
            setSaving(false);
        }
    };

    const activeCount = ALL_PERMISSION_KEYS.filter(k => !!permissions[k]).length;

    // Filter categories based on search
    const filteredCategories = PERMISSION_CATEGORIES.map(cat => {
        if (!searchQuery.trim()) return cat;
        const q = searchQuery.toLowerCase();
        const matchesCat = cat.title.toLowerCase().includes(q) || cat.description.toLowerCase().includes(q);
        const filteredPermissions = cat.permissions.filter(p =>
            matchesCat ||
            p.label.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.key.toLowerCase().includes(q)
        );
        return {
            ...cat,
            permissions: filteredPermissions
        };
    }).filter(cat => cat.permissions.length > 0);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-shade/70">
            <div className="bg-paper-2 border border-rule rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden transition-colors">

                {/* Modal Header */}
                <div className="p-5 sm:p-6 border-b border-rule flex items-center justify-between gap-4 bg-paper-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className="size-11 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0 border border-rule">
                            <span className="material-symbols-outlined text-[24px]">tune</span>
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h2 className="font-display text-base sm:text-lg font-medium text-ink truncate">
                                    Atur Hak Akses: {user.full_name}
                                </h2>
                                <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-rule ${
                                    user.role === 'admin'
                                        ? 'bg-primary-soft text-primary'
                                        : user.role === 'manager'
                                            ? 'bg-apricot-bg text-apricot-ink'
                                            : 'bg-success-bg text-success-ink'
                                }`}>
                                    @{user.username} ({user.role === 'admin' ? 'Admin' : user.role === 'manager' ? 'Manajer' : 'Kasir'})
                                </span>
                            </div>
                            <p className="text-xs text-muted mt-0.5">
                                Aktifkan atau nonaktifkan fitur spesifik untuk akun ini secara leluasa.
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 text-muted hover:text-ink rounded-xl hover:bg-paper transition-colors"
                        title="Tutup"
                    >
                        <span className="material-symbols-outlined text-[22px]">close</span>
                    </button>
                </div>

                {/* Notice jika Akun adalah Admin */}
                {isAdmin && (
                    <div className="px-6 py-3.5 bg-apricot-bg border-b border-rule text-apricot-ink text-xs flex items-center gap-2">
                        <span className="material-symbols-outlined text-base shrink-0">admin_panel_settings</span>
                        <span>Akun ini bertindak sebagai <strong>Administrator Utama</strong>. Seluruh 30 fitur otomatis aktif dan terbuka penuh tanpa batasan.</span>
                    </div>
                )}

                {/* Sub-header: Preset Buttons & Quick Filters */}
                {!isAdmin && (
                    <div className="px-5 sm:px-6 py-3.5 border-b border-rule flex flex-wrap items-center justify-between gap-3 bg-paper-2">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-muted mr-1">Preset Cepat:</span>

                            <button
                                type="button"
                                onClick={() => handleApplyPreset(PRESET_CASHIER_STOCK_HELPER)}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-success-bg text-success-ink border border-rule hover:bg-paper-3 transition-colors flex items-center gap-1.5"
                                title="Kasir bisa melayani pembeli dan update stok fisik barang, tetapi modal kulakan tertutup rapat"
                            >
                                <span className="material-symbols-outlined text-[15px]">inventory</span>
                                Kasir + Input Stok (Modal Rahasia)
                            </button>

                            <button
                                type="button"
                                onClick={() => handleApplyPreset(PRESET_CASHIER_STANDARD)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-paper-3 border border-rule text-ink-2 hover:bg-paper transition-colors"
                            >
                                Kasir Standar
                            </button>

                            <button
                                type="button"
                                onClick={() => handleApplyPreset(PRESET_MANAGER)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-paper-3 border border-rule text-ink-2 hover:bg-paper transition-colors"
                            >
                                Manajer Toko
                            </button>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleSelectAll}
                                className="text-xs text-primary hover:underline font-semibold"
                            >
                                Centang Semua
                            </button>
                            <span className="text-rule">|</span>
                            <button
                                type="button"
                                onClick={handleDeselectAll}
                                className="text-xs text-danger hover:underline font-semibold"
                            >
                                Matikan Semua
                            </button>
                        </div>
                    </div>
                )}

                {/* Search Bar */}
                <div className="px-5 sm:px-6 py-2.5 border-b border-rule bg-paper">
                    <div className="relative">
                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted text-[18px]">
                            search
                        </span>
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Cari fitur izin (misal: stok, harga beli, diskon, cetak barcode)…"
                            className="dusk-input pl-9 pr-4 py-2 text-xs"
                        />
                        {searchQuery && (
                            <button
                                onClick={() => setSearchQuery('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink text-xs"
                            >
                                Hapus
                            </button>
                        )}
                    </div>
                </div>

                {/* Permissions Categories List */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
                    {filteredCategories.map(cat => {
                        const totalInCat = cat.permissions.length;
                        const activeInCat = cat.permissions.filter(p => !!permissions[p.key]).length;
                        const isAllActiveInCat = totalInCat > 0 && activeInCat === totalInCat;

                        return (
                            <div
                                key={cat.id}
                                className="border border-rule rounded-2xl overflow-hidden bg-paper transition-colors"
                            >
                                {/* Category Header */}
                                <div className="p-3.5 sm:p-4 bg-paper-3 border-b border-rule flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5">
                                        <div className="size-8 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                                            <span className="material-symbols-outlined text-[20px]">{cat.icon}</span>
                                        </div>
                                        <div>
                                            <h3 className="text-xs sm:text-sm font-semibold text-ink flex items-center gap-2">
                                                {cat.title}
                                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-paper-2 border border-rule text-muted tabular-nums">
                                                    {isAdmin ? `${totalInCat}/${totalInCat} Aktif` : `${activeInCat}/${totalInCat} Aktif`}
                                                </span>
                                            </h3>
                                            <p className="text-[11px] text-muted hidden sm:block">
                                                {cat.description}
                                            </p>
                                        </div>
                                    </div>

                                    {!isAdmin && (
                                        <button
                                            type="button"
                                            onClick={() => handleCategoryToggle(cat, !isAllActiveInCat)}
                                            className="text-[11px] font-semibold text-primary hover:underline transition-colors shrink-0"
                                        >
                                            {isAllActiveInCat ? 'Matikan Semua' : 'Nyalakan Semua'}
                                        </button>
                                    )}
                                </div>

                                {/* Permissions Toggles Grid */}
                                <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                                    {cat.permissions.map(perm => {
                                        const isEnabled = isAdmin || !!permissions[perm.key];
                                        return (
                                            <div
                                                key={perm.key}
                                                onClick={() => !isAdmin && handleToggle(perm.key)}
                                                className={`p-3 rounded-xl border transition-colors flex items-start gap-3 select-none ${
                                                    isAdmin
                                                        ? 'border-rule bg-success-bg/50 opacity-85 cursor-default'
                                                        : isEnabled
                                                            ? 'border-primary/40 bg-primary-soft/50 cursor-pointer'
                                                            : 'border-rule bg-paper-2 hover:bg-paper-3 cursor-pointer'
                                                }`}
                                            >
                                                {/* Toggle Switch Visual */}
                                                <div className="pt-0.5 shrink-0">
                                                    <div
                                                        className={`w-10 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                                                            isEnabled ? 'bg-primary' : 'bg-rule'
                                                        }`}
                                                    >
                                                        <div
                                                            className={`bg-paper-2 size-4 rounded-full transform transition-transform motion-reduce:transition-none ${
                                                                isEnabled ? 'translate-x-5' : 'translate-x-0'
                                                            }`}
                                                        />
                                                    </div>
                                                </div>

                                                {/* Permission Detail */}
                                                <div className="flex-1 min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="material-symbols-outlined text-[16px] text-muted">
                                                            {perm.icon}
                                                        </span>
                                                        <h4 className={`text-xs font-semibold ${
                                                            isEnabled ? 'text-ink' : 'text-ink-2'
                                                        }`}>
                                                            {perm.label}
                                                        </h4>
                                                    </div>
                                                    <p className="text-[11px] text-muted mt-1 leading-relaxed">
                                                        {perm.description}
                                                    </p>
                                                    {perm.warning && (
                                                        <div className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-apricot-ink bg-apricot-bg px-2 py-0.5 rounded border border-rule">
                                                            <span className="material-symbols-outlined text-[12px]">security</span>
                                                            <span>{perm.warning}</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}

                    {filteredCategories.length === 0 && (
                        <div className="text-center py-12 text-muted">
                            <span className="material-symbols-outlined text-4xl block mb-2">search_off</span>
                            <p className="text-sm">Tidak ada fitur izin yang sesuai dengan pencarian “{searchQuery}”.</p>
                        </div>
                    )}
                </div>

                {/* Modal Footer */}
                <div className="p-4 sm:p-5 border-t border-rule flex flex-wrap items-center justify-between gap-3 bg-paper-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-muted">
                        <span className="size-2 rounded-full bg-success" aria-hidden="true"></span>
                        <span className="tabular-nums">
                            {isAdmin
                                ? 'Status: Akses Administrator Penuh (30 Fitur)'
                                : `Total: ${activeCount} dari ${ALL_PERMISSION_KEYS.length} Fitur Diizinkan`}
                        </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={saving}
                            className="px-4 py-2 rounded-xl text-xs font-semibold border border-rule text-ink hover:bg-paper transition-colors disabled:opacity-50"
                        >
                            Tutup
                        </button>
                        {!isAdmin && (
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving}
                                className="dusk-btn-primary px-5 py-2 text-xs min-h-0"
                            >
                                {saving ? (
                                    <>
                                        <div className="size-3.5 border-2 border-primary-ink/30 border-t-primary-ink rounded-full animate-spin motion-reduce:animate-none" />
                                        <span>Menyimpan…</span>
                                    </>
                                ) : (
                                    <>
                                        <span className="material-symbols-outlined text-[16px]">save</span>
                                        <span>Simpan Hak Akses</span>
                                    </>
                                )}
                            </button>
                        )}
                    </div>
                </div>

            </div>
        </div>
    );
};
export default UserPermissionsModal;

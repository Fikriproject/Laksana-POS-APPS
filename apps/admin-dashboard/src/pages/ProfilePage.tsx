import { useState, useEffect } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { DashboardContextType } from '../layouts/DashboardLayout';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import UserFormModal from '../components/UserFormModal';
import UserPermissionsModal from '../components/UserPermissionsModal';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';
import toast from 'react-hot-toast';

const ProfilePage = () => {
    const { user, store, logout, updateCurrentUser, updateCurrentStore, hasPermission } = useAuth();
    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const [searchParams] = useSearchParams();
    const [activeTab, setActiveTab] = useState<'profile' | 'management'>(
        searchParams.get('tab') === 'management' ? 'management' : 'profile'
    );

    // Store Identity Form State
    const [storeName, setStoreName] = useState(store?.name || '');
    const [storeAddress, setStoreAddress] = useState(store?.address || '');
    const [storePhone, setStorePhone] = useState(store?.phone || '');
    const [receiptHeader, setReceiptHeader] = useState(store?.receipt_header || '');
    const [receiptFooter, setReceiptFooter] = useState(store?.receipt_footer || '');
    const [savingStore, setSavingStore] = useState(false);

    // Management State
    const [users, setUsers] = useState<any[]>([]);
    const [loadingUsers, setLoadingUsers] = useState(false);

    // Form State
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingUser, setEditingUser] = useState<any>(null);

    // Permissions Modal State
    const [isPermissionsOpen, setIsPermissionsOpen] = useState(false);
    const [selectedUserForPermissions, setSelectedUserForPermissions] = useState<any>(null);

    const canManageUsers = user?.role === 'admin' || hasPermission('users.manage');

    useEffect(() => {
        if (activeTab === 'management' && canManageUsers) {
            fetchUsers();
        }
    }, [activeTab, canManageUsers]);

    useEffect(() => {
        if (activeTab !== 'profile') return;
        api.get('/stores/current')
            .then((res) => {
                const currentStore = res.data?.data;
                if (currentStore) {
                    updateCurrentStore(currentStore);
                    setStoreName(currentStore.name || '');
                    setStoreAddress(currentStore.address || '');
                    setStorePhone(currentStore.phone || '');
                    setReceiptHeader(currentStore.receipt_header || '');
                    setReceiptFooter(currentStore.receipt_footer || '');
                }
            })
            .catch(() => { });
    }, [activeTab]);

    const handleSaveStore = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!storeName.trim()) {
            toast.error('Nama toko tidak boleh kosong');
            return;
        }
        setSavingStore(true);
        try {
            const res = await api.put('/stores/current', {
                name: storeName.trim(),
                address: storeAddress.trim(),
                phone: storePhone.trim(),
                receipt_header: receiptHeader.trim(),
                receipt_footer: receiptFooter.trim(),
            });
            updateCurrentStore(res.data.data);
            toast.success('Identitas toko & struk berhasil disimpan');
        } catch (error: any) {
            toast.error(error.response?.data?.message || 'Gagal menyimpan profil toko');
        } finally {
            setSavingStore(false);
        }
    };

    const fetchUsers = async () => {
        setLoadingUsers(true);
        try {
            const response = await api.get('/users');
            setUsers(response.data.data);
        } catch (error) {
            console.error('Failed to fetch users', error);
        } finally {
            setLoadingUsers(false);
        }
    };

    const handleCreateUser = async (data: any) => {
        try {
            await api.post('/users', data);
            toast.success('Pengguna baru berhasil dibuat!');
            fetchUsers();
        } catch (error: any) {
            toast.error(error.response?.data?.message || 'Gagal membuat pengguna');
            throw error;
        }
    };

    const handleUpdateUser = async (data: any) => {
        if (!editingUser) return;
        try {
            await api.patch(`/users/${editingUser.id}`, data);
            toast.success('Data pengguna berhasil diperbarui!');
            fetchUsers();
            if (user && user.id === editingUser.id) {
                updateCurrentUser(data);
            }
        } catch (error: any) {
            toast.error(error.response?.data?.message || 'Gagal memperbarui pengguna');
            throw error;
        }
    };

    const handleDeleteUser = async (id: string) => {
        if (!confirm('Apakah Anda yakin ingin menonaktifkan pengguna ini?')) return;
        try {
            await api.delete(`/users/${id}`);
            fetchUsers();
            toast.success('Pengguna berhasil dinonaktifkan');
        } catch (error: any) {
            toast.error(error.response?.data?.message || 'Gagal menghapus pengguna');
        }
    };

    const openPermissionsModal = (userToManage: any) => {
        setSelectedUserForPermissions(userToManage);
        setIsPermissionsOpen(true);
    };

    const handleSavePermissions = async (userId: string, permissions: Record<string, boolean>) => {
        try {
            await api.patch(`/users/${userId}`, { permissions });
            toast.success('Hak akses pengguna berhasil disimpan!');
            fetchUsers();
            if (user && user.id === userId) {
                updateCurrentUser({ permissions });
            }
        } catch (error: any) {
            toast.error(error.response?.data?.message || 'Gagal menyimpan hak akses');
            throw error;
        }
    };

    const openEditModal = (userToEdit: any) => {
        setEditingUser(userToEdit);
        setIsFormOpen(true);
    };

    const openCreateModal = () => {
        setEditingUser(null);
        setIsFormOpen(true);
    };

    return (
        <div className="flex h-screen w-full overflow-hidden bg-paper font-sans text-ink">

            <main className="flex-1 flex flex-col h-full overflow-hidden relative">
                {/* Header */}
                <header className="flex-shrink-0 px-4 md:px-8 py-4 md:py-5 flex flex-col gap-3 border-b border-rule bg-paper-2 transition-colors">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2 text-sm">
                            <button
                                onClick={toggleSidebar}
                                className="p-1.5 mr-2 text-muted hover:text-primary transition-colors rounded-lg hover:bg-paper-3 shrink-0" title="Buka Menu"
                            >
                                <span className="material-symbols-outlined">menu</span>
                            </button>
                            <span className="text-muted">Beranda</span>
                            <span className="text-rule">/</span>
                            <span className="text-ink font-medium">Profil</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <ThemeToggle />
                            <UserMenu />
                        </div>
                    </div>
                    <div>
                        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-ink">Profil Pengguna</h1>
                        <p className="text-muted text-xs sm:text-sm mt-0.5">Kelola informasi akun dan pengguna sistem.</p>
                    </div>
                </header>

                <div className="flex-1 overflow-y-auto px-4 md:px-8 pb-8 pt-6">
                    <div className="max-w-6xl mx-auto flex flex-col lg:flex-row gap-6">
                        {/* Left: User Card */}
                        <div className="w-full lg:w-1/3 flex flex-col gap-6">
                            <div className="dusk-surface p-7 flex flex-col items-center text-center relative overflow-hidden transition-colors">
                                <div className="size-20 rounded-full bg-paper-3 border border-rule flex items-center justify-center mb-4">
                                    <span className="material-symbols-outlined text-4xl text-ink">person</span>
                                </div>
                                <h2 className="font-display text-xl font-medium text-ink">{user?.full_name}</h2>
                                <p className="text-muted text-sm mb-4">@{user?.username}</p>

                                <span className={`px-3 py-1 rounded-full text-xs font-semibold mb-6 capitalize border border-rule
                                    ${user?.role === 'admin' ? 'bg-primary-soft text-primary' :
                                        user?.role === 'manager' ? 'bg-apricot-bg text-apricot-ink' : 'bg-success-bg text-success-ink'}`}>
                                    {user?.role}
                                </span>

                                <div className="w-full grid grid-cols-2 gap-4 border-t border-rule pt-5">
                                    <div className="flex flex-col gap-1">
                                        <span className="text-xs text-muted">ID Karyawan</span>
                                        <span className="font-semibold tabular-nums text-ink">{user?.employee_id || '-'}</span>
                                    </div>
                                    <div className="flex flex-col gap-1">
                                        <span className="text-xs text-muted">Bergabung</span>
                                        <span className="font-semibold tabular-nums text-ink">
                                            {user?.created_at ? new Date(user.created_at).toLocaleDateString('id-ID') : '-'}
                                        </span>
                                    </div>
                                </div>

                                <button
                                    onClick={logout}
                                    className="w-full mt-7 py-2.5 rounded-xl border border-rule bg-danger-bg text-danger-ink hover:bg-danger hover:text-primary-ink transition-colors font-semibold text-sm flex items-center justify-center gap-2"
                                >
                                    <span className="material-symbols-outlined">logout</span>
                                    Keluar
                                </button>
                            </div>
                        </div>

                        {/* Right: Tabs & Content */}
                        <div className="w-full lg:w-2/3">
                            <div className="dusk-surface overflow-hidden min-h-[500px] flex flex-col transition-colors">
                                <div className="flex border-b border-rule">
                                    <button
                                        onClick={() => setActiveTab('profile')}
                                        className={`flex-1 py-4 text-sm font-semibold border-b-2 transition-colors flex items-center justify-center gap-2
                                            ${activeTab === 'profile' ? 'border-primary text-primary bg-primary-soft' : 'border-transparent text-muted hover:text-ink hover:bg-paper-3'}`}
                                    >
                                        <span className="material-symbols-outlined text-[18px]">badge</span>
                                        Detail Profil
                                    </button>
                                    {canManageUsers && (
                                        <button
                                            onClick={() => setActiveTab('management')}
                                            className={`flex-1 py-4 text-sm font-semibold border-b-2 transition-colors flex items-center justify-center gap-2
                                                ${activeTab === 'management' ? 'border-primary text-primary bg-primary-soft' : 'border-transparent text-muted hover:text-ink hover:bg-paper-3'}`}
                                        >
                                            <span className="material-symbols-outlined text-[18px]">manage_accounts</span>
                                            Manajemen Karyawan & Hak Akses
                                        </button>
                                    )}
                                </div>

                                <div className="p-6 flex-1">
                                    {activeTab === 'profile' ? (
                                        <div className="flex flex-col gap-6">
                                            <div>
                                                <h3 className="font-display text-lg font-medium text-ink">Informasi Akun</h3>
                                                <p className="text-muted text-sm mt-1">Informasi detail mengenai akun Anda saat ini.</p>
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div className="dusk-well p-4 transition-colors">
                                                    <span className="block text-xs font-semibold text-muted mb-1">Nama Lengkap</span>
                                                    <span className="text-ink font-medium">{user?.full_name}</span>
                                                </div>
                                                <div className="dusk-well p-4 transition-colors">
                                                    <span className="block text-xs font-semibold text-muted mb-1">Email</span>
                                                    <span className="text-ink font-medium">{user?.email || '-'}</span>
                                                </div>
                                                <div className="dusk-well p-4 transition-colors">
                                                    <span className="block text-xs font-semibold text-muted mb-1">Username</span>
                                                    <span className="text-ink font-medium">@{user?.username}</span>
                                                </div>
                                                <div className="dusk-well p-4 transition-colors">
                                                    <span className="block text-xs font-semibold text-muted mb-1">Hak Akses</span>
                                                    <span className="text-ink font-medium capitalize">{user?.role}</span>
                                                </div>
                                            </div>

                                            <div className="pt-6 border-t border-rule">
                                                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                                                    <div>
                                                        <h3 className="font-display text-lg font-medium text-ink">Profil Toko &amp; Identitas Struk</h3>
                                                        <p className="text-xs text-muted">
                                                            Nama, alamat, dan catatan kaki ini otomatis tercetak pada struk kasir toko Anda.
                                                        </p>
                                                    </div>
                                                    {store && (
                                                        <div className="flex items-center gap-2 text-xs">
                                                            <span className="px-2.5 py-1 rounded-full tabular-nums font-semibold bg-primary-soft text-primary border border-rule">
                                                                Kode: {store.store_code}
                                                            </span>
                                                            {store.plan && (
                                                                <span className="px-2.5 py-1 rounded-full capitalize font-semibold bg-success-bg text-success-ink border border-rule">
                                                                    {store.plan}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>

                                                <form onSubmit={handleSaveStore} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    <div>
                                                        <label className="block text-xs font-semibold text-muted mb-1.5">
                                                            Nama Toko
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={storeName}
                                                            onChange={(e) => setStoreName(e.target.value)}
                                                            disabled={user?.role !== 'admin' || savingStore}
                                                            className="dusk-input h-10 disabled:opacity-60"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-semibold text-muted mb-1.5">
                                                            Telepon Toko
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={storePhone}
                                                            onChange={(e) => setStorePhone(e.target.value)}
                                                            disabled={user?.role !== 'admin' || savingStore}
                                                            placeholder="08xx / (021) xxx"
                                                            className="dusk-input h-10 tabular-nums disabled:opacity-60"
                                                        />
                                                    </div>
                                                    <div className="md:col-span-2">
                                                        <label className="block text-xs font-semibold text-muted mb-1.5">
                                                            Alamat Toko
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={storeAddress}
                                                            onChange={(e) => setStoreAddress(e.target.value)}
                                                            disabled={user?.role !== 'admin' || savingStore}
                                                            placeholder="Jl. Contoh No. 123, Kota"
                                                            className="dusk-input h-10 disabled:opacity-60"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-semibold text-muted mb-1.5">
                                                            Header Struk (Opsional)
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={receiptHeader}
                                                            onChange={(e) => setReceiptHeader(e.target.value)}
                                                            disabled={user?.role !== 'admin' || savingStore}
                                                            placeholder="Selamat Datang di Toko Kami"
                                                            className="dusk-input h-10 disabled:opacity-60"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-semibold text-muted mb-1.5">
                                                            Footer Struk
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={receiptFooter}
                                                            onChange={(e) => setReceiptFooter(e.target.value)}
                                                            disabled={user?.role !== 'admin' || savingStore}
                                                            placeholder="Terima kasih telah berbelanja"
                                                            className="dusk-input h-10 disabled:opacity-60"
                                                        />
                                                    </div>
                                                    {user?.role === 'admin' && (
                                                        <div className="md:col-span-2 flex justify-end pt-2">
                                                            <button
                                                                type="submit"
                                                                disabled={savingStore}
                                                                className="dusk-btn-primary px-5 py-2.5 text-sm"
                                                            >
                                                                {savingStore ? 'Menyimpan…' : 'Simpan Profil Toko'}
                                                            </button>
                                                        </div>
                                                    )}
                                                </form>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col h-full">
                                            <div className="flex justify-between items-center mb-6">
                                                <h3 className="font-display text-lg font-medium text-ink">Daftar Pengguna</h3>
                                                <button
                                                    onClick={openCreateModal}
                                                    className="dusk-btn-primary px-4 py-2 text-sm min-h-0"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">person_add</span>
                                                    Tambah User
                                                </button>
                                            </div>

                                            <div className="flex-1 overflow-x-auto rounded-lg border border-rule">
                                                <table className="w-full text-left text-sm text-muted">
                                                    <thead className="bg-paper-3 text-ink text-xs font-semibold border-b border-rule">
                                                        <tr>
                                                            <th className="px-6 py-3">Karyawan</th>
                                                            <th className="px-6 py-3">Peran (Role)</th>
                                                            <th className="px-6 py-3">Hak Akses Fitur (Toggle)</th>
                                                            <th className="px-6 py-3">Bergabung</th>
                                                            <th className="px-6 py-3 text-right">Total Transaksi</th>
                                                            <th className="px-6 py-3 text-right">Aksi</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-rule">
                                                        {loadingUsers ? (
                                                            <tr><td colSpan={6} className="p-6 text-center">Memuat data karyawan…</td></tr>
                                                        ) : users.map(u => {
                                                            const activeCount = u.permissions && typeof u.permissions === 'object'
                                                                ? Object.values(u.permissions).filter(Boolean).length
                                                                : (u.role === 'admin' ? 30 : u.role === 'manager' ? 29 : 4);

                                                            return (
                                                                <tr key={u.id} className={`hover:bg-paper transition-colors ${!u.is_active ? 'opacity-50 grayscale' : ''}`}>
                                                                    <td className="px-6 py-4">
                                                                        <div className="font-semibold text-ink">{u.full_name}</div>
                                                                        <div className="text-xs text-muted">@{u.username}</div>
                                                                    </td>
                                                                    <td className="px-6 py-4 capitalize font-medium text-ink-2">{u.role}</td>
                                                                    <td className="px-6 py-4">
                                                                        {u.role === 'admin' ? (
                                                                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-primary-soft text-primary border border-rule">
                                                                                <span className="material-symbols-outlined text-[15px]">admin_panel_settings</span>
                                                                                Akses Penuh (30/30)
                                                                            </span>
                                                                        ) : (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => openPermissionsModal(u)}
                                                                                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-success-bg text-success-ink border border-rule hover:bg-paper-3 transition-colors group"
                                                                                title="Klik untuk membuka 30 toggle izin akun ini"
                                                                            >
                                                                                <span className="material-symbols-outlined text-[15px]">tune</span>
                                                                                <span className="tabular-nums">{activeCount} Fitur Aktif</span>
                                                                                <span className="text-[11px] text-muted group-hover:text-ink ml-1">Atur Toggle</span>
                                                                            </button>
                                                                        )}
                                                                    </td>
                                                                    <td className="px-6 py-4 tabular-nums">{new Date(u.created_at).toLocaleDateString('id-ID')}</td>
                                                                    <td className="px-6 py-4 text-right tabular-nums text-ink font-medium">
                                                                        {u.total_transactions || 0}
                                                                    </td>
                                                                    <td className="px-6 py-4 text-right">
                                                                        <div className="flex justify-end items-center gap-1">
                                                                            {u.role !== 'admin' && (
                                                                                <button
                                                                                    onClick={() => openPermissionsModal(u)}
                                                                                    className="p-1.5 text-success-ink hover:bg-success-bg rounded-lg transition-colors"
                                                                                    title="Atur Hak Akses Fitur (Toggle)"
                                                                                >
                                                                                    <span className="material-symbols-outlined text-[20px]">tune</span>
                                                                                </button>
                                                                            )}
                                                                            <button
                                                                                onClick={() => openEditModal(u)}
                                                                                className="p-1.5 text-primary hover:bg-primary-soft rounded-lg transition-colors"
                                                                                title="Edit Profil / Password"
                                                                            >
                                                                                <span className="material-symbols-outlined text-[20px]">edit</span>
                                                                            </button>
                                                                            {u.id !== user?.id && u.is_active && (
                                                                                <button
                                                                                    onClick={() => handleDeleteUser(u.id)}
                                                                                    className="p-1.5 text-danger hover:bg-danger-bg rounded-lg transition-colors"
                                                                                    title="Nonaktifkan Karyawan"
                                                                                >
                                                                                    <span className="material-symbols-outlined text-[20px]">delete</span>
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <UserFormModal
                    isOpen={isFormOpen}
                    onClose={() => setIsFormOpen(false)}
                    onSubmit={editingUser ? handleUpdateUser : handleCreateUser}
                    initialData={editingUser}
                    isEditing={!!editingUser}
                />

                <UserPermissionsModal
                    isOpen={isPermissionsOpen}
                    onClose={() => setIsPermissionsOpen(false)}
                    user={selectedUserForPermissions}
                    onSave={handleSavePermissions}
                />
            </main>
        </div>
    );
};

export default ProfilePage;

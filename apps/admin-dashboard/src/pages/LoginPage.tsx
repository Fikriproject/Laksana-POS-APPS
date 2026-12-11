import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { StoreInfo, useAuth } from '../context/AuthContext';
import api from '../services/api';
import toast from 'react-hot-toast';

interface SelectableStore {
    id: string;
    store_code: string;
    name: string;
    plan?: string;
    status?: string;
    role?: string;
}

const LoginPage = () => {
    const { login, savedStoreCode, setSavedStoreCode } = useAuth();
    const [loginMode, setLoginMode] = useState<'admin' | 'cashier'>('admin');
    const [storeCode, setStoreCode] = useState(savedStoreCode || '');
    const [editingStoreCode, setEditingStoreCode] = useState(!savedStoreCode);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [pin, setPin] = useState<string>('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectableStores, setSelectableStores] = useState<SelectableStore[] | null>(null);

    const navigate = useNavigate();
    const location = useLocation();
    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);

    useEffect(() => {
        if (savedStoreCode && !storeCode) {
            setStoreCode(savedStoreCode);
            setEditingStoreCode(false);
        }
    }, [savedStoreCode]);

    // @ts-ignore
    const from = location.state?.from?.pathname || '/';

    const handleShutdown = async () => {
        const isConfirmed = window.confirm('Apakah Anda yakin ingin MENUTUP APLIKASI SEPENUHNYA?\nServer akan dimatikan.');
        if (!isConfirmed) return;

        try {
            toast.loading('Mematikan aplikasi…');
            await api.post('/system/shutdown');
            toast.dismiss();
            toast.success('Aplikasi ditutup.');
            setTimeout(() => {
                window.close();
                document.body.innerHTML = '<div style="display:flex;justify-content:center;align-items:center;height:100vh;background:var(--color-paper);color:var(--color-ink);flex-direction:column;gap:20px;"><h1>Aplikasi Telah Ditutup</h1><p>Silakan tutup browser ini.</p></div>';
            }, 1000);
        } catch (error) {
            console.error(error);
            toast.error('Gagal mematikan server via API.');
        }
    };

    const handlePinInput = (digit: string) => {
        if (pin.length < 4) {
            setPin(pin + digit);
        }
    };

    const handlePinBackspace = () => {
        setPin(pin.slice(0, -1));
    };

    const completeLogin = (token: string, user: any, store?: StoreInfo | null) => {
        login(token, user, store || null);
        if (user.role === 'cashier') {
            navigate('/pos', { replace: true });
        } else {
            navigate(from === '/login' ? '/' : from, { replace: true });
        }
    };

    const submitCredentials = async (chosenStoreCode?: string) => {
        setLoading(true);
        setError(null);

        try {
            const payload: Record<string, string> = { username: username.trim(), password };
            const effectiveCode = (chosenStoreCode !== undefined ? chosenStoreCode : storeCode).trim().toLowerCase();
            if (effectiveCode) {
                payload.store_code = effectiveCode;
            }

            const response = await api.post('/auth/login', payload);
            const data = response.data.data;

            if (data?.requires_store_selection && Array.isArray(data.stores)) {
                setSelectableStores(data.stores);
                setError(null);
                return;
            }

            setSelectableStores(null);
            completeLogin(data.token, data.user, data.store);
        } catch (err: any) {
            setError(err.response?.data?.message || 'Login gagal');
        } finally {
            setLoading(false);
        }
    };

    const handleAdminLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setSelectableStores(null);
        await submitCredentials();
    };

    const handlePinSubmit = async () => {
        if (pin.length !== 4) return;
        const normalizedCode = storeCode.trim().toLowerCase();
        if (!normalizedCode) {
            setError('Masukkan Kode Toko terlebih dahulu sebelum login dengan PIN Kasir.');
            setEditingStoreCode(true);
            setPin('');
            return;
        }

        setLoading(true);
        setError(null);

        try {
            const response = await api.post('/auth/login/pin', {
                store_code: normalizedCode,
                pin,
            });
            const { token, user, store } = response.data.data;
            completeLogin(token, user, store);
        } catch (err: any) {
            setError(err.response?.data?.message || 'PIN atau Kode Toko tidak valid');
            setPin('');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-paper text-ink min-h-dvh flex flex-col overflow-x-clip">
            <main className="flex-grow flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8 gap-6">
                {/* Login Card Container */}
                <div className="w-full max-w-[1000px] bg-paper-2 border border-rule rounded-xl overflow-hidden flex flex-col md:flex-row min-h-[580px] transition-colors">

                    {/* Left Side: Admin Login */}
                    <div className="flex-1 p-7 sm:p-10 md:p-12 flex flex-col justify-center relative border-b md:border-b-0 md:border-r border-rule">
                        <div className="mb-8">
                            <div className="flex items-center gap-3 mb-6 text-ink">
                                <div className="size-10 bg-primary text-primary-ink rounded-lg flex items-center justify-center shrink-0">
                                    <span className="material-symbols-outlined text-[22px]">point_of_sale</span>
                                </div>
                                <h2 className="font-display text-xl font-medium">Kasir Laksana</h2>

                                {isLocalHost && (
                                    <button
                                        type="button"
                                        onClick={handleShutdown}
                                        className="ml-auto p-2 text-muted hover:text-danger-ink hover:bg-danger-bg rounded-lg transition-colors"
                                        title="Matikan Aplikasi"
                                    >
                                        <span className="material-symbols-outlined text-[20px]">power_settings_new</span>
                                    </button>
                                )}
                            </div>
                            <h1 className="font-display text-3xl font-medium text-ink mb-1.5">Selamat Datang</h1>
                            <p className="text-muted text-sm">Silakan masukkan detail toko dan akun Anda untuk masuk.</p>
                        </div>

                        {/* Multi-store selection prompt when email matches > 1 store */}
                        {selectableStores && selectableStores.length > 0 && (
                            <div className="mb-6 p-4 rounded-xl bg-paper-3 border border-primary/40 space-y-3">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h3 className="text-sm font-medium text-ink">Pilih Toko untuk Masuk</h3>
                                        <p className="text-xs text-muted">Akun Anda terdaftar di beberapa toko.</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setSelectableStores(null)}
                                        className="text-xs text-muted hover:text-ink"
                                    >
                                        Tutup
                                    </button>
                                </div>
                                <div className="space-y-2 max-h-44 overflow-y-auto">
                                    {selectableStores.map((item) => (
                                        <button
                                            key={item.id}
                                            type="button"
                                            disabled={loading}
                                            onClick={() => {
                                                setStoreCode(item.store_code);
                                                setSavedStoreCode(item.store_code);
                                                setEditingStoreCode(false);
                                                submitCredentials(item.store_code);
                                            }}
                                            className="w-full p-3 rounded-lg bg-paper-2 border border-rule hover:border-primary text-left flex items-center justify-between transition-colors"
                                        >
                                            <div>
                                                <div className="text-sm font-medium text-ink">{item.name}</div>
                                                <div className="text-xs text-muted">Kode: <span className="font-mono">{item.store_code}</span></div>
                                            </div>
                                            <span className="material-symbols-outlined text-primary text-[18px]">arrow_forward</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {error && (
                            <div className="mb-6 p-3 bg-danger-bg border border-danger/40 rounded-lg text-danger-ink text-sm flex items-center gap-2">
                                <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
                                <span>{error}</span>
                            </div>
                        )}

                        {/* Tab Switcher */}
                        <div className="mb-7">
                            <div className="flex h-11 w-full items-center rounded-lg bg-paper-3 border border-rule p-1">
                                <button
                                    type="button"
                                    onClick={() => { setLoginMode('admin'); setError(null); }}
                                    className={`flex-1 flex items-center justify-center gap-2 h-full rounded-md transition-colors text-sm font-medium ${
                                        loginMode === 'admin'
                                            ? 'bg-paper-2 text-ink border border-rule'
                                            : 'text-muted hover:text-ink'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[18px]">admin_panel_settings</span>
                                    <span>Admin</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setLoginMode('cashier'); setError(null); }}
                                    className={`flex-1 flex items-center justify-center gap-2 h-full rounded-md transition-colors text-sm font-medium ${
                                        loginMode === 'cashier'
                                            ? 'bg-paper-2 text-ink border border-rule'
                                            : 'text-muted hover:text-ink'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[18px]">dialpad</span>
                                    <span>Kasir</span>
                                </button>
                            </div>
                        </div>

                        {/* Form Fields */}
                        {loginMode === 'admin' && (
                            <form className="flex flex-col gap-4" onSubmit={handleAdminLogin}>
                                {(editingStoreCode || !storeCode) && (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <label className="text-ink text-sm font-medium leading-normal">Kode Toko</label>
                                            <span className="text-xs text-muted">Contoh: laksana1</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="relative flex-1">
                                                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none">
                                                    <span className="material-symbols-outlined text-[20px]">storefront</span>
                                                </span>
                                                <input
                                                    type="text"
                                                    value={storeCode}
                                                    onChange={(e) => {
                                                        const nextVal = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
                                                        setStoreCode(nextVal);
                                                        setSavedStoreCode(nextVal);
                                                    }}
                                                    className="dusk-input h-11 pl-11 pr-4 text-sm font-mono placeholder:text-muted"
                                                    placeholder="kode-toko (atau kosongkan jika pakai email)"
                                                    disabled={loading}
                                                />
                                            </div>
                                            {storeCode.trim() !== '' && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const clean = storeCode.trim().toLowerCase();
                                                        setStoreCode(clean);
                                                        setSavedStoreCode(clean);
                                                        setEditingStoreCode(false);
                                                    }}
                                                    className="h-11 px-4 rounded-lg bg-primary-soft hover:bg-primary/20 text-primary border border-primary/25 font-medium text-sm transition-colors shrink-0"
                                                >
                                                    Set
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                <div className="space-y-1.5">
                                    <label className="block text-ink text-sm font-medium leading-normal">Nama Pengguna atau Email</label>
                                    <div className="relative">
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none">
                                            <span className="material-symbols-outlined text-[20px]">person</span>
                                        </span>
                                        <input
                                            type="text"
                                            value={username}
                                            onChange={(e) => setUsername(e.target.value)}
                                            className="dusk-input h-11 pl-11 pr-4 text-sm placeholder:text-muted"
                                            placeholder="admin atau nama@email.com"
                                            disabled={loading}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="block text-ink text-sm font-medium leading-normal">Kata Sandi</label>
                                    <div className="relative">
                                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none">
                                            <span className="material-symbols-outlined text-[20px]">lock</span>
                                        </span>
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="dusk-input h-11 pl-11 pr-11 text-sm placeholder:text-muted"
                                            placeholder="••••••••"
                                            disabled={loading}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
                                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                                        >
                                            <span className="material-symbols-outlined text-[20px]">
                                                {showPassword ? 'visibility' : 'visibility_off'}
                                            </span>
                                        </button>
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="mt-2 dusk-btn-primary w-full h-11 text-sm font-medium"
                                >
                                    {loading ? 'Sedang Masuk…' : 'Masuk'}
                                    {!loading && <span className="material-symbols-outlined text-[18px]">arrow_forward</span>}
                                </button>
                            </form>
                        )}

                        {loginMode === 'cashier' && (
                            <div className="flex flex-col items-center justify-center py-8 text-center space-y-3">
                                <div className="size-14 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[28px]">dialpad</span>
                                </div>
                                <h3 className="font-display text-lg font-medium text-ink">Login Kasir</h3>
                                <p className="text-muted text-sm max-w-[26ch]">
                                    Pastikan Kode Toko sudah sesuai, lalu masukkan PIN 4 digit Anda di panel kanan.
                                </p>
                            </div>
                        )}

                        <div className="mt-6 pt-5 border-t border-rule flex flex-col items-center gap-2.5">
                            <Link
                                to="/register"
                                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                            >
                                <span className="material-symbols-outlined text-[18px]">add_business</span>
                                Belum punya akun? Daftar Toko Baru
                            </Link>
                            <div className="flex items-center justify-center gap-1.5 text-xs text-muted">
                                <span className="material-symbols-outlined text-[15px]">verified_user</span>
                                <span>Isolasi Data Toko Terenkripsi</span>
                            </div>
                        </div>
                    </div>

                    {/* Right Side: Quick Access (PIN Pad) */}
                    <div className="flex-1 bg-paper-3 p-7 sm:p-10 md:p-12 flex flex-col">
                        <div className="h-full flex flex-col">
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <h3 className="font-display text-lg font-medium text-ink">Akses Cepat</h3>
                                    <p className="text-muted text-xs">Masukkan 4 digit PIN Anda</p>
                                </div>
                                <div className="px-2.5 py-1 rounded-md bg-success-bg border border-success/30 text-success-ink text-xs font-medium flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[14px]">wifi</span>
                                    Online
                                </div>
                            </div>

                            {/* Store Binding Indicator for PIN Pad */}
                            <div className="mb-6">
                                {!editingStoreCode && storeCode ? (
                                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-paper-2 border border-rule text-xs">
                                        <div className="flex items-center gap-2 text-ink-2">
                                            <span className="material-symbols-outlined text-[16px] text-primary">storefront</span>
                                            <span>Toko:</span>
                                            <span className="font-mono font-medium text-ink">{storeCode}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setEditingStoreCode(true)}
                                            className="text-primary font-medium hover:underline"
                                        >
                                            Ganti
                                        </button>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            value={storeCode}
                                            onChange={(e) => {
                                                const nextVal = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
                                                setStoreCode(nextVal);
                                                setSavedStoreCode(nextVal);
                                            }}
                                            placeholder="Masukkan Kode Toko (misal: laksana1)"
                                            className="dusk-input flex-1 h-9 px-3 text-xs font-mono"
                                        />
                                        {storeCode && (
                                            <button
                                                type="button"
                                                onClick={() => setEditingStoreCode(false)}
                                                className="h-9 px-3 rounded-lg bg-primary text-primary-ink text-xs font-medium hover:bg-primary-hi transition-colors"
                                            >
                                                Set
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* PIN Display */}
                            <div className="mb-8 flex justify-center gap-4">
                                {[0, 1, 2, 3].map((i) => (
                                    <div
                                        key={i}
                                        className={`size-3.5 rounded-full transition-colors ${
                                            i < pin.length ? 'bg-primary' : 'bg-rule'
                                        }`}
                                    />
                                ))}
                            </div>

                            {/* Virtual NumPad */}
                            <div className="flex-1 grid grid-cols-3 gap-3 max-w-[320px] mx-auto w-full">
                                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
                                    <button
                                        key={num}
                                        type="button"
                                        onClick={() => handlePinInput(num)}
                                        className="h-14 sm:h-16 rounded-xl bg-paper-2 border border-rule hover:bg-paper hover:border-primary/60 text-ink text-xl font-medium num transition-colors active:translate-y-px"
                                    >
                                        {num}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    onClick={handlePinBackspace}
                                    aria-label="Hapus digit PIN"
                                    className="h-14 sm:h-16 rounded-xl bg-paper-2 border border-rule hover:bg-danger-bg hover:border-danger/40 hover:text-danger-ink text-muted transition-colors active:translate-y-px flex items-center justify-center"
                                >
                                    <span className="material-symbols-outlined">backspace</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handlePinInput('0')}
                                    className="h-14 sm:h-16 rounded-xl bg-paper-2 border border-rule hover:bg-paper hover:border-primary/60 text-ink text-xl font-medium num transition-colors active:translate-y-px"
                                >
                                    0
                                </button>
                                <button
                                    type="button"
                                    onClick={handlePinSubmit}
                                    disabled={loading || pin.length !== 4}
                                    aria-label="Kirim PIN"
                                    className="h-14 sm:h-16 rounded-xl bg-primary text-primary-ink hover:bg-primary-hi transition-colors active:translate-y-px flex items-center justify-center disabled:opacity-55 disabled:cursor-not-allowed"
                                >
                                    {loading ? <span className="material-symbols-outlined animate-spin">refresh</span> : <span className="material-symbols-outlined">check</span>}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Calm Colophon Footer */}
                <footer className="text-center">
                    <div className="inline-flex items-center gap-4 text-muted text-xs px-5 py-2 rounded-full border border-rule bg-paper-2 num">
                        <span>v2.4.0</span>
                        <span className="text-rule">/</span>
                        <a href="#login-form" className="hover:text-ink transition-colors">Pusat Bantuan</a>
                        <span className="text-rule">/</span>
                        <a href="#login-form" className="hover:text-ink transition-colors">Status Sistem</a>
                    </div>
                </footer>
            </main>
        </div>
    );
};

export default LoginPage;

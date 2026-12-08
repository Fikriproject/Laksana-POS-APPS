import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import toast from 'react-hot-toast';

const slugifyStoreCode = (value: string): string => {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
};

const RegisterStorePage = () => {
    const { login } = useAuth();
    const navigate = useNavigate();

    const [storeName, setStoreName] = useState('');
    const [storeCode, setStoreCode] = useState('');
    const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
    const [codeStatus, setCodeStatus] = useState<{
        checking: boolean;
        available: boolean | null;
        message: string;
    }>({ checking: false, available: null, message: '' });

    const [fullName, setFullName] = useState('');
    const [username, setUsername] = useState('admin');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [pinCode, setPinCode] = useState('1234');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!codeManuallyEdited) {
            setStoreCode(slugifyStoreCode(storeName));
        }
    }, [storeName, codeManuallyEdited]);

    useEffect(() => {
        const trimmed = storeCode.trim().toLowerCase();
        if (trimmed.length < 3) {
            setCodeStatus({
                checking: false,
                available: trimmed.length === 0 ? null : false,
                message: trimmed.length === 0 ? '' : 'Minimal 3 karakter (huruf kecil, angka, - atau _)',
            });
            return;
        }

        let cancelled = false;
        setCodeStatus((prev) => ({ ...prev, checking: true }));

        const timer = setTimeout(async () => {
            try {
                const res = await api.get('/stores/check-code', { params: { code: trimmed } });
                if (cancelled) return;
                const data = res.data?.data;
                setCodeStatus({
                    checking: false,
                    available: !!data?.available,
                    message: data?.available
                        ? 'Kode toko tersedia'
                        : data?.reason || 'Kode toko sudah dipakai',
                });
            } catch {
                if (cancelled) return;
                setCodeStatus({
                    checking: false,
                    available: null,
                    message: 'Gagal memeriksa ketersediaan kode',
                });
            }
        }, 350);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [storeCode]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        const cleanCode = storeCode.trim().toLowerCase();
        if (!storeName.trim()) {
            setError('Nama toko wajib diisi.');
            return;
        }
        if (cleanCode.length < 3) {
            setError('Kode toko minimal 3 karakter.');
            return;
        }
        if (!fullName.trim() || !username.trim() || !email.trim() || !password) {
            setError('Semua field akun admin wajib diisi.');
            return;
        }
        if (password.length < 6) {
            setError('Kata sandi minimal 6 karakter.');
            return;
        }
        if (pinCode && !/^\d{4}$/.test(pinCode)) {
            setError('PIN Kasir harus 4 digit angka.');
            return;
        }

        setLoading(true);
        try {
            const response = await api.post('/stores/register', {
                store_name: storeName.trim(),
                store_code: cleanCode,
                full_name: fullName.trim(),
                username: username.trim().toLowerCase(),
                email: email.trim().toLowerCase(),
                password,
                pin_code: pinCode || '1234',
            });

            const { token, user, store } = response.data.data;
            login(token, user, store);
            toast.success('Toko baru berhasil dibuat! Masa percobaan 14 hari aktif.');
            navigate('/', { replace: true });
        } catch (err: any) {
            setError(err.response?.data?.message || 'Gagal mendaftarkan toko');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-background-light dark:bg-background-dark text-slate-900 dark:text-white font-display min-h-screen flex flex-col overflow-x-hidden selection:bg-primary selection:text-white">
            <div className="fixed inset-0 z-0 pointer-events-none">
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[500px] bg-primary/10 blur-[120px] rounded-full mix-blend-screen" />
            </div>

            <main className="relative z-10 flex-grow flex items-center justify-center p-4 sm:p-6 lg:p-8">
                <div className="w-full max-w-[920px] bg-white dark:bg-surface-dark border border-slate-200 dark:border-[#282839] rounded-2xl shadow-2xl overflow-hidden flex flex-col md:flex-row transition-colors">
                    {/* Left Info Panel */}
                    <div className="md:w-[340px] bg-gradient-to-br from-primary to-indigo-700 text-white p-8 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center gap-3 mb-8">
                                <div className="size-10 bg-white/15 rounded-lg flex items-center justify-center backdrop-blur-sm">
                                    <span className="material-symbols-outlined text-[24px]">point_of_sale</span>
                                </div>
                                <span className="text-xl font-bold tracking-tight">Kasir Laksana</span>
                            </div>

                            <h1 className="text-2xl font-bold leading-snug mb-3">
                                Mulai Kelola Toko Anda Secara Cloud
                            </h1>
                            <p className="text-white/80 text-sm leading-relaxed mb-6">
                                Daftar sekali, langsung siap pakai untuk transaksi kasir, manajemen stok, laporan laba rugi, dan scan faktur AI.
                            </p>

                            <ul className="space-y-3 text-sm text-white/90">
                                <li className="flex items-center gap-2.5">
                                    <span className="material-symbols-outlined text-[18px]">check_circle</span>
                                    Gratis coba penuh selama 14 hari
                                </li>
                                <li className="flex items-center gap-2.5">
                                    <span className="material-symbols-outlined text-[18px]">check_circle</span>
                                    Data terisolasi aman per Kode Toko
                                </li>
                                <li className="flex items-center gap-2.5">
                                    <span className="material-symbols-outlined text-[18px]">check_circle</span>
                                    Mendukung multi-kasir dengan PIN cepat
                                </li>
                            </ul>
                        </div>

                        <div className="mt-8 pt-6 border-t border-white/15 text-xs text-white/75">
                            Sudah punya toko terdaftar?{' '}
                            <Link to="/login" className="font-bold text-white underline hover:text-white/90">
                                Masuk di sini
                            </Link>
                        </div>
                    </div>

                    {/* Right Registration Form */}
                    <div className="flex-1 p-8 sm:p-10">
                        <div className="mb-6">
                            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Daftar Toko Baru</h2>
                            <p className="text-sm text-gray-500 dark:text-text-secondary mt-1">
                                Isi identitas toko dan akun pemilik (Admin).
                            </p>
                        </div>

                        {error && (
                            <div className="mb-5 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-500 text-sm flex items-center gap-2">
                                <span className="material-symbols-outlined text-[18px]">error</span>
                                {error}
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-gray-900 dark:text-white">Nama Toko</label>
                                    <input
                                        type="text"
                                        value={storeName}
                                        onChange={(e) => setStoreName(e.target.value)}
                                        placeholder="Contoh: Toko Berkah Jaya"
                                        disabled={loading}
                                        className="w-full h-11 px-3.5 bg-gray-50 dark:bg-background-dark border border-slate-200 dark:border-[#282839] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-gray-900 dark:text-white">Kode Toko</label>
                                    <input
                                        type="text"
                                        value={storeCode}
                                        onChange={(e) => {
                                            setCodeManuallyEdited(true);
                                            setStoreCode(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
                                        }}
                                        placeholder="toko-berkah"
                                        disabled={loading}
                                        className="w-full h-11 px-3.5 bg-gray-50 dark:bg-background-dark border border-slate-200 dark:border-[#282839] rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/50"
                                    />
                                    {codeStatus.message && (
                                        <p className={`text-xs ${
                                            codeStatus.checking
                                                ? 'text-gray-400'
                                                : codeStatus.available
                                                ? 'text-emerald-600 dark:text-emerald-400'
                                                : 'text-red-500'
                                        }`}>
                                            {codeStatus.checking ? 'Memeriksa kode...' : codeStatus.message}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-gray-900 dark:text-white">Nama Pemilik</label>
                                    <input
                                        type="text"
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        placeholder="Nama lengkap Anda"
                                        disabled={loading}
                                        className="w-full h-11 px-3.5 bg-gray-50 dark:bg-background-dark border border-slate-200 dark:border-[#282839] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-gray-900 dark:text-white">Username Admin</label>
                                    <input
                                        type="text"
                                        value={username}
                                        onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                                        placeholder="admin"
                                        disabled={loading}
                                        className="w-full h-11 px-3.5 bg-gray-50 dark:bg-background-dark border border-slate-200 dark:border-[#282839] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-sm font-medium text-gray-900 dark:text-white">Email</label>
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="owner@tokoanda.com"
                                    disabled={loading}
                                    className="w-full h-11 px-3.5 bg-gray-50 dark:bg-background-dark border border-slate-200 dark:border-[#282839] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-gray-900 dark:text-white">Kata Sandi</label>
                                    <div className="relative">
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            placeholder="Minimal 6 karakter"
                                            disabled={loading}
                                            className="w-full h-11 pl-3.5 pr-10 bg-gray-50 dark:bg-background-dark border border-slate-200 dark:border-[#282839] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 dark:hover:text-white"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">
                                                {showPassword ? 'visibility' : 'visibility_off'}
                                            </span>
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-gray-900 dark:text-white">PIN Kasir (4 Digit)</label>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={4}
                                        value={pinCode}
                                        onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                        placeholder="1234"
                                        disabled={loading}
                                        className="w-full h-11 px-3.5 bg-gray-50 dark:bg-background-dark border border-slate-200 dark:border-[#282839] rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/50"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={loading || codeStatus.available === false}
                                className="mt-2 w-full h-12 bg-primary hover:bg-primary/90 text-white font-bold rounded-lg shadow-lg shadow-primary/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {loading ? 'Mendaftarkan Toko...' : 'Buat Toko & Mulai Sekarang'}
                                {!loading && <span className="material-symbols-outlined text-[18px]">arrow_forward</span>}
                            </button>
                        </form>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default RegisterStorePage;

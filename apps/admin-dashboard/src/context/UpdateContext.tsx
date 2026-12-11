import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import toast from 'react-hot-toast';

export interface AppVersionInfo {
    version: string;
    tag?: string;
    commit?: string;
    branch?: string;
    buildId: string;
    builtAt: string;
    notes?: string;
}

export interface ReleaseHistoryItem {
    version: string;
    tag?: string;
    date: string;
    title: string;
    desc: string;
}

export type SwStatus = 'active' | 'waiting' | 'installing' | 'unregistered' | 'unsupported';

interface UpdateContextType {
    currentInfo: AppVersionInfo;
    serverInfo: AppVersionInfo | null;
    releaseHistory: ReleaseHistoryItem[];
    hasUpdate: boolean;
    isChecking: boolean;
    isUpdating: boolean;
    lastCheckedAt: Date | null;
    checkError: string | null;
    swStatus: SwStatus;
    checkForUpdates: (manual?: boolean) => Promise<boolean>;
    applyUpdate: () => Promise<void>;
    forceCleanReload: () => Promise<void>;
}

const CURRENT_INFO: AppVersionInfo = {
    version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.15.0',
    tag: typeof __APP_TAG__ !== 'undefined' ? __APP_TAG__ : 'v1.15.0',
    commit: typeof __APP_COMMIT__ !== 'undefined' ? __APP_COMMIT__ : 'local',
    branch: typeof __APP_BRANCH__ !== 'undefined' ? __APP_BRANCH__ : 'main',
    buildId: typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev',
    builtAt: typeof __APP_BUILT_AT__ !== 'undefined' ? __APP_BUILT_AT__ : new Date().toISOString(),
    notes: typeof __APP_NOTES__ !== 'undefined' ? __APP_NOTES__ : 'Mode Pengembangan',
};

const UpdateContext = createContext<UpdateContextType | undefined>(undefined);

const isSwEnvironmentSupported = (): boolean => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
    return (
        window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'
    );
};

export const UpdateProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [serverInfo, setServerInfo] = useState<AppVersionInfo | null>(null);
    const [releaseHistory, setReleaseHistory] = useState<ReleaseHistoryItem[]>([]);
    const [hasUpdate, setHasUpdate] = useState(false);
    const [isChecking, setIsChecking] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);
    const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
    const [checkError, setCheckError] = useState<string | null>(null);
    const [swStatus, setSwStatus] = useState<SwStatus>(() =>
        isSwEnvironmentSupported() ? 'unregistered' : 'unsupported'
    );

    const inspectSwRegistration = useCallback(async () => {
        if (!isSwEnvironmentSupported()) {
            setSwStatus('unsupported');
            return null;
        }
        try {
            const reg = await navigator.serviceWorker.getRegistration('/');
            if (!reg) {
                setSwStatus('unregistered');
                return null;
            }
            if (reg.waiting) {
                setSwStatus('waiting');
                setHasUpdate(true);
            } else if (reg.installing) {
                setSwStatus('installing');
                reg.installing.addEventListener('statechange', () => {
                    if (reg.waiting) {
                        setSwStatus('waiting');
                        setHasUpdate(true);
                    }
                });
            } else if (reg.active) {
                setSwStatus('active');
            } else {
                setSwStatus('unregistered');
            }
            return reg;
        } catch {
            return null;
        }
    }, []);

    const checkForUpdates = useCallback(async (manual = false): Promise<boolean> => {
        setIsChecking(true);
        setCheckError(null);
        let foundUpdate = false;

        try {
            // 1. Cek manifest versi terbaru di server tanpa cache browser
            const res = await fetch(`/version.json?t=${Date.now()}`, {
                cache: 'no-store',
                headers: {
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    Pragma: 'no-cache',
                },
            });

            if (!res.ok) {
                throw new Error(`Gagal memeriksa versi server (HTTP ${res.status})`);
            }

            const remote: AppVersionInfo = await res.json();
            setServerInfo(remote);
            setLastCheckedAt(new Date());

            const isVersionChanged =
                Boolean(remote?.version) &&
                CURRENT_INFO.buildId !== 'dev' &&
                remote.version !== CURRENT_INFO.version;

            const isNewBuild =
                isVersionChanged ||
                (Boolean(remote?.buildId) &&
                    CURRENT_INFO.buildId !== 'dev' &&
                    remote.buildId !== CURRENT_INFO.buildId);

            if (isNewBuild) {
                foundUpdate = true;
            }

            // Muat riwayat rilis terbaru dari server secara ringan (tidak menggagalkan pengecekan update)
            try {
                const relRes = await fetch(`/releases.json?t=${Date.now()}`, {
                    cache: 'no-store',
                    headers: {
                        'Cache-Control': 'no-cache, no-store, must-revalidate',
                        Pragma: 'no-cache',
                    },
                });
                if (relRes.ok) {
                    const relData = await relRes.json();
                    if (Array.isArray(relData)) {
                        setReleaseHistory(relData);
                    }
                }
            } catch {
                // Abaikan jika releases.json belum tersedia (mode dev lama / offline)
            }

            // 2. Picu Service Worker mengunduh versi baru ke background ("waiting") jika tersedia,
            // TANPA langsung me-reload atau mengambil alih tab yang sedang digunakan.
            const reg = await inspectSwRegistration();
            if (reg) {
                try {
                    await reg.update();
                    if (reg.waiting) {
                        foundUpdate = true;
                        setSwStatus('waiting');
                    } else if (reg.installing) {
                        setSwStatus('installing');
                        reg.installing.addEventListener('statechange', () => {
                            if (reg.waiting) {
                                setSwStatus('waiting');
                                setHasUpdate(true);
                            }
                        });
                    }
                } catch (swErr) {
                    console.warn('[Update] SW update check warning:', swErr);
                }
            }

            setHasUpdate(foundUpdate);

            if (manual) {
                if (foundUpdate) {
                    toast.success('Pembaruan aplikasi baru ditemukan di server!', { id: 'check-update' });
                } else {
                    toast.success('Perangkat ini sudah menggunakan versi terbaru.', { id: 'check-update' });
                }
            }
        } catch (err: any) {
            const msg = err?.message || 'Tidak dapat terhubung ke server untuk memeriksa pembaruan.';
            setCheckError(msg);
            if (manual) {
                toast.error(msg, { id: 'check-update' });
            }
        } finally {
            setIsChecking(false);
        }

        return foundUpdate;
    }, [inspectSwRegistration]);

    const applyUpdate = useCallback(async () => {
        if (isUpdating) return;
        setIsUpdating(true);
        toast.loading('Menerapkan pembaruan di perangkat ini...', { id: 'apply-update' });

        const reloadPage = () => {
            window.location.reload();
        };

        try {
            if (isSwEnvironmentSupported()) {
                const reg = await navigator.serviceWorker.getRegistration('/');

                if (reg) {
                    // Pastikan browser mengecek sw.js terbaru jika belum ada yang waiting
                    if (!reg.waiting && !reg.installing) {
                        try {
                            await reg.update();
                        } catch {
                            // Abaikan jika gagal update registration
                        }
                    }

                    // Jika sedang mengunduh/installing, tunggu sebentar hingga status installed/waiting
                    if (reg.installing && !reg.waiting) {
                        await new Promise<void>((resolve) => {
                            const worker = reg.installing;
                            if (!worker) {
                                resolve();
                                return;
                            }
                            const timer = setTimeout(() => resolve(), 5000);
                            worker.addEventListener('statechange', () => {
                                if (worker.state === 'installed' || worker.state === 'redundant') {
                                    clearTimeout(timer);
                                    resolve();
                                }
                            });
                        });
                    }

                    if (reg.waiting) {
                        let reloaded = false;
                        const onControllerChange = () => {
                            if (reloaded) return;
                            reloaded = true;
                            reloadPage();
                        };
                        navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });

                        // Kirim sinyal eksplisit ke SW baru untuk mengambil alih perangkat ini sekarang
                        reg.waiting.postMessage({ type: 'SKIP_WAITING' });

                        // Pengaman jika event controllerchange terlambat
                        setTimeout(() => {
                            if (!reloaded) {
                                reloaded = true;
                                reloadPage();
                            }
                        }, 3000);
                        return;
                    }
                }
            }

            // Fallback (jika mode HTTP LAN atau SW tidak masuk status waiting):
            // Bersihkan cache lama, lepaskan SW lama jika masih menempel, segarkan /index.html HTTP cache, lalu reload
            if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map((k) => caches.delete(k)));
            }
            if (isSwEnvironmentSupported() && 'getRegistrations' in navigator.serviceWorker) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.unregister()));
            }
            try {
                await fetch('/index.html', { cache: 'reload' });
            } catch {
                // Abaikan jika offline saat fallback
            }
            reloadPage();
        } catch (err) {
            console.error('[Update] Gagal menerapkan update:', err);
            toast.error('Terjadi kendala saat update, memuat ulang halaman...', { id: 'apply-update' });
            setTimeout(reloadPage, 600);
        }
    }, [isUpdating]);

    const forceCleanReload = useCallback(async () => {
        if (isUpdating) return;
        setIsUpdating(true);
        toast.loading('Membersihkan cache aplikasi & memuat ulang...', { id: 'force-reload' });

        try {
            if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map((k) => caches.delete(k)));
            }
            if (isSwEnvironmentSupported() && 'getRegistrations' in navigator.serviceWorker) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.unregister()));
            } else if (isSwEnvironmentSupported()) {
                const reg = await navigator.serviceWorker.getRegistration('/');
                if (reg) {
                    await reg.update();
                    if (reg.waiting) {
                        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                    }
                }
            }
            try {
                await fetch('/index.html', { cache: 'reload' });
            } catch {
                // Abaikan jika offline
            }
        } catch (err) {
            console.warn('[Update] Force clean warning:', err);
        } finally {
            setTimeout(() => window.location.reload(), 350);
        }
    }, [isUpdating]);

    useEffect(() => {
        // Cek pembaruan ringan di latar belakang setelah aplikasi terbuka (tidak mengganggu transaksi)
        const initialTimer = setTimeout(() => {
            checkForUpdates(false);
        }, 2500);

        // Cek berkala setiap 3 menit
        const interval = setInterval(() => {
            checkForUpdates(false);
        }, 3 * 60 * 1000);

        // Cek saat jendela/tab kembali aktif
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                checkForUpdates(false);
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            clearTimeout(initialTimer);
            clearInterval(interval);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [checkForUpdates]);

    return (
        <UpdateContext.Provider
            value={{
                currentInfo: CURRENT_INFO,
                serverInfo,
                releaseHistory,
                hasUpdate,
                isChecking,
                isUpdating,
                lastCheckedAt,
                checkError,
                swStatus,
                checkForUpdates,
                applyUpdate,
                forceCleanReload,
            }}
        >
            {children}
        </UpdateContext.Provider>
    );
};

export const useAppUpdate = () => {
    const ctx = useContext(UpdateContext);
    if (!ctx) {
        throw new Error('useAppUpdate must be used within an UpdateProvider');
    }
    return ctx;
};

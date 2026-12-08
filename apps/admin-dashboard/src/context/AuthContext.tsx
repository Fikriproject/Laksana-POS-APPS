import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import api from '../services/api';

export interface StoreInfo {
    id: string;
    store_code: string;
    name: string;
    address?: string;
    phone?: string;
    receipt_header?: string;
    receipt_footer?: string;
    plan?: string;
    status?: string;
    trial_ends_at?: string | null;
}

export interface User {
    id: string;
    username: string;
    full_name: string;
    role: 'admin' | 'cashier' | 'manager';
    email?: string;
    employee_id?: string;
    store_id?: string;
    permissions?: Record<string, boolean>;
    created_at?: string;
}

interface AuthContextType {
    user: User | null;
    store: StoreInfo | null;
    savedStoreCode: string;
    setSavedStoreCode: (code: string) => void;
    token: string | null;
    isAuthenticated: boolean;
    login: (token: string, user: User, store?: StoreInfo | null) => void;
    logout: () => void;
    updateCurrentUser: (updatedData: Partial<User>) => void;
    updateCurrentStore: (updatedData: Partial<StoreInfo>) => void;
    hasPermission: (permissionKey: string) => boolean;
    loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const syncStoreToPrinterConfig = (storeData: StoreInfo | null) => {
    if (!storeData) return;
    try {
        const raw = localStorage.getItem('printer_config');
        const current = raw ? JSON.parse(raw) : {};
        const next = {
            ...current,
            storeName: storeData.name || current.storeName || '',
            storeAddress: storeData.address !== undefined ? storeData.address : (current.storeAddress || ''),
            storePhone: storeData.phone !== undefined ? storeData.phone : (current.storePhone || ''),
            receiptFooter: storeData.receipt_footer !== undefined ? storeData.receipt_footer : (current.receiptFooter || ''),
        };
        localStorage.setItem('printer_config', JSON.stringify(next));
    } catch {
        // Ignore malformed localStorage printer_config
    }
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const [user, setUser] = useState<User | null>(null);
    const [store, setStore] = useState<StoreInfo | null>(null);
    const [savedStoreCode, setSavedStoreCodeState] = useState<string>('');
    const [token, setToken] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const storedToken = localStorage.getItem('token');
        const storedUser = localStorage.getItem('user');
        const storedStore = localStorage.getItem('store');
        const storedCode = localStorage.getItem('saved_store_code') || '';

        if (storedToken && storedUser) {
            try {
                setToken(storedToken);
                setUser(JSON.parse(storedUser));
                if (storedStore) {
                    const parsedStore = JSON.parse(storedStore) as StoreInfo;
                    setStore(parsedStore);
                    if (parsedStore?.store_code) {
                        setSavedStoreCodeState(parsedStore.store_code);
                    } else {
                        setSavedStoreCodeState(storedCode);
                    }
                } else {
                    setSavedStoreCodeState(storedCode);
                }
            } catch {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                localStorage.removeItem('store');
                setSavedStoreCodeState(storedCode);
            }
        } else {
            setSavedStoreCodeState(storedCode);
        }
        setLoading(false);
    }, []);

    const setSavedStoreCode = (code: string) => {
        const normalized = code.trim().toLowerCase();
        if (normalized) {
            localStorage.setItem('saved_store_code', normalized);
        } else {
            localStorage.removeItem('saved_store_code');
        }
        setSavedStoreCodeState(normalized);
    };

    const login = (newToken: string, newUser: User, newStore?: StoreInfo | null) => {
        const previousStoreId = store?.id;
        localStorage.setItem('token', newToken);
        localStorage.setItem('user', JSON.stringify(newUser));
        setToken(newToken);
        setUser(newUser);

        if (newStore) {
            if (previousStoreId && previousStoreId !== newStore.id) {
                localStorage.removeItem('pos_cart');
                localStorage.removeItem('pos_held_orders');
            }
            localStorage.setItem('store', JSON.stringify(newStore));
            setStore(newStore);
            if (newStore.store_code) {
                setSavedStoreCode(newStore.store_code);
            }
            syncStoreToPrinterConfig(newStore);
        }
    };

    const logout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('store');
        setToken(null);
        setUser(null);
        setStore(null);
        api.post('/auth/logout').catch(() => { }); // Attempt API logout but ignore errors
    };

    const updateCurrentUser = (updatedData: Partial<User>) => {
        if (!user) return;
        const merged = { ...user, ...updatedData };
        localStorage.setItem('user', JSON.stringify(merged));
        setUser(merged);
    };

    const updateCurrentStore = (updatedData: Partial<StoreInfo>) => {
        if (!store) return;
        const merged = { ...store, ...updatedData };
        localStorage.setItem('store', JSON.stringify(merged));
        setStore(merged);
        if (merged.store_code) {
            setSavedStoreCode(merged.store_code);
        }
        syncStoreToPrinterConfig(merged);
    };

    const hasPermission = (permissionKey: string): boolean => {
        if (!user) return false;
        // Admin selalu punya hak akses penuh untuk seluruh fitur
        if (user.role === 'admin') return true;

        // Jika user memiliki permissions object, periksa key tersebut
        if (user.permissions && typeof user.permissions === 'object') {
            // Master toggle: jika punya products.edit, otomatis mewarisi sub-izin master produk
            if (user.permissions['products.edit']) {
                if (['products.edit_name', 'products.edit_barcode', 'products.edit_category', 'products.view'].includes(permissionKey)) {
                    return true;
                }
            }

            // Jika user punya salah satu izin terkait produk, otomatis izinkan melihat produk (products.view)
            if (permissionKey === 'products.view') {
                if (
                    user.permissions['products.view'] ||
                    user.permissions['products.edit'] ||
                    user.permissions['products.edit_name'] ||
                    user.permissions['products.edit_barcode'] ||
                    user.permissions['products.edit_category'] ||
                    user.permissions['products.edit_price'] ||
                    user.permissions['products.update_stock'] ||
                    user.permissions['products.create']
                ) {
                    return true;
                }
            }

            if (permissionKey in user.permissions) {
                return !!user.permissions[permissionKey];
            }
        }

        // Fallback default berdasarkan peran jika permission belum pernah diatur
        if (user.role === 'manager') {
            return permissionKey !== 'users.manage';
        }

        if (user.role === 'cashier') {
            // Default kasir jika belum disetel toggle: akses kasir & printer
            return ['pos.access', 'settings.printer'].includes(permissionKey);
        }

        return false;
    };

    return (
        <AuthContext.Provider value={{
            user,
            store,
            savedStoreCode,
            setSavedStoreCode,
            token,
            isAuthenticated: !!token,
            login,
            logout,
            updateCurrentUser,
            updateCurrentStore,
            hasPermission,
            loading
        }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};

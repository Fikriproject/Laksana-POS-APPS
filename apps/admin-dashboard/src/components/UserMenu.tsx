import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';

export const UserMenu: React.FC = () => {
    const { user, logout, hasPermission } = useAuth();
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const roleName = user?.role === 'admin'
        ? 'Administrator'
        : user?.role === 'manager'
            ? 'Manajer Toko'
            : 'Kasir';

    const roleBadgeColor = user?.role === 'admin'
        ? 'bg-primary-soft text-primary border-primary/25'
        : user?.role === 'manager'
            ? 'bg-apricot-bg text-apricot-ink border-apricot/25'
            : 'bg-success-bg text-success-ink border-success/25';

    const initials = (user?.full_name || user?.username || 'U')
        .split(' ')
        .map(n => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    return (
        <div className="relative shrink-0" ref={menuRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={`flex items-center gap-2 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border transition-colors text-left ${
                    isOpen
                        ? 'border-primary bg-primary-soft'
                        : 'border-rule bg-paper-2 hover:bg-paper-3'
                }`}
                title={`Login sebagai: ${user?.full_name || 'Pengguna'}`}
            >
                <div className="size-7 rounded-md bg-primary-soft text-primary flex items-center justify-center font-medium text-xs shrink-0 border border-primary/20">
                    {initials}
                </div>
                <div className="hidden md:flex flex-col text-left pr-1">
                    <span className="text-xs font-medium text-ink truncate max-w-[120px]">
                        {user?.full_name || 'Pengguna'}
                    </span>
                    <span className="text-[11px] text-muted font-normal">
                        {roleName}
                    </span>
                </div>
                <span className="material-symbols-outlined text-muted text-[18px] hidden sm:inline">
                    {isOpen ? 'expand_less' : 'expand_more'}
                </span>
            </button>

            {isOpen && (
                <div className="absolute right-0 mt-2 w-72 sm:w-80 bg-paper-2 border border-rule rounded-xl py-1 z-50 motion-safe:animate-fade-in motion-reduce:animate-none divide-y divide-rule">
                    <div className="p-4 flex items-center gap-3">
                        <div className="size-11 rounded-lg bg-primary text-primary-ink flex items-center justify-center font-display font-medium text-base shrink-0">
                            {initials}
                        </div>
                        <div className="flex-1 min-w-0">
                            <h4 className="text-sm font-medium text-ink truncate">
                                {user?.full_name || 'Pengguna Toko'}
                            </h4>
                            <p className="text-xs text-muted truncate">
                                @{user?.username || 'user'}
                            </p>
                            <div className="mt-1.5 flex items-center gap-2">
                                <span className={`text-xs font-medium px-2 py-0.5 rounded-md border ${roleBadgeColor}`}>
                                    {roleName}
                                </span>
                                <span className="text-xs text-success-ink font-medium">
                                    Aktif
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="p-3 text-xs space-y-1.5 text-ink-2">
                        {user?.employee_id && (
                            <div className="flex items-center justify-between px-1">
                                <span className="text-muted">ID Karyawan</span>
                                <span className="font-medium text-ink num">{user.employee_id}</span>
                            </div>
                        )}
                        {user?.email && (
                            <div className="flex items-center justify-between px-1">
                                <span className="text-muted">Email</span>
                                <span className="font-medium text-ink truncate max-w-[170px]">{user.email}</span>
                            </div>
                        )}
                        <div className="flex items-center justify-between px-1">
                            <span className="text-muted">Sistem</span>
                            <span className="font-medium text-ink">Laksana POS</span>
                        </div>
                    </div>

                    <div className="p-2 space-y-1">
                        {(user?.role === 'admin' || hasPermission('users.manage')) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setIsOpen(false);
                                    navigate('/profile?tab=management');
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-success-ink hover:bg-success-bg transition-colors"
                            >
                                <span className="material-symbols-outlined text-[18px]">admin_panel_settings</span>
                                <span>Kelola Karyawan & Hak Akses</span>
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => {
                                setIsOpen(false);
                                navigate('/profile');
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-ink hover:bg-paper-3 transition-colors"
                        >
                            <span className="material-symbols-outlined text-[18px] text-primary">account_circle</span>
                            <span>Profil Pengguna</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setIsOpen(false);
                                navigate('/settings/printer');
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-ink hover:bg-paper-3 transition-colors"
                        >
                            <span className="material-symbols-outlined text-[18px] text-muted">print</span>
                            <span>Pengaturan Printer</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setIsOpen(false);
                                logout();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-danger-ink hover:bg-danger-bg transition-colors"
                        >
                            <span className="material-symbols-outlined text-[18px]">logout</span>
                            <span>Keluar Akun</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default UserMenu;

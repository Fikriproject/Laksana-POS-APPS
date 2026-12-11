import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
import { UpdateProvider, useAppUpdate } from '../UpdateContext';

const wrapper = ({ children }: { children: React.ReactNode }) => (
    <UpdateProvider>{children}</UpdateProvider>
);

describe('UpdateContext controlled per-device update', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('detects server update via /version.json without auto-reloading the active page', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                version: '1.15.0',
                buildId: '20261128-abc123',
                builtAt: '2026-11-28T12:45:00.000Z',
                notes: 'Update fitur baru'
            })
        });
        vi.stubGlobal('fetch', fetchMock);

        const reloadMock = vi.fn();
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: {
                ...window.location,
                protocol: 'https:',
                hostname: 'poslaksana.my.id',
                reload: reloadMock
            }
        });

        const waitingWorker = { postMessage: vi.fn(), state: 'installed' };
        const mockReg = {
            waiting: waitingWorker,
            installing: null,
            active: { state: 'activated' },
            update: vi.fn().mockResolvedValue(undefined)
        };
        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: {
                getRegistration: vi.fn().mockResolvedValue(mockReg),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn()
            }
        });

        const { result } = renderHook(() => useAppUpdate(), { wrapper });

        let found = false;
        await act(async () => {
            found = await result.current.checkForUpdates(false);
        });

        expect(found).toBe(true);
        expect(result.current.hasUpdate).toBe(true);
        expect(result.current.serverInfo?.buildId).toBe('20261128-abc123');
        expect(reloadMock).not.toHaveBeenCalled();
        expect(waitingWorker.postMessage).not.toHaveBeenCalled();

        // Only when user explicitly calls applyUpdate(), it signals SKIP_WAITING and reloads
        await act(async () => {
            await result.current.applyUpdate();
        });

        expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    it('loads /releases.json history and detects update when remote version differs', async () => {
        const fetchMock = vi.fn().mockImplementation((url: string) => {
            if (url.startsWith('/releases.json')) {
                return Promise.resolve({
                    ok: true,
                    json: async () => [
                        {
                            version: '1.16.0',
                            tag: 'v1.16.0',
                            date: '2026-12-12',
                            title: 'Rilis Otomatis CI/CD',
                            desc: 'Pengetesan riwayat rilis dinamis'
                        }
                    ]
                });
            }
            return Promise.resolve({
                ok: true,
                json: async () => ({
                    version: '1.16.0',
                    tag: 'v1.16.0',
                    buildId: '20261212-ff00aa',
                    builtAt: '2026-12-12T08:00:00.000Z',
                    notes: 'feat: auto release pipeline'
                })
            });
        });
        vi.stubGlobal('fetch', fetchMock);

        const { result } = renderHook(() => useAppUpdate(), { wrapper });

        let found = false;
        await act(async () => {
            found = await result.current.checkForUpdates(false);
        });

        expect(found).toBe(true);
        expect(result.current.serverInfo?.version).toBe('1.16.0');
        expect(result.current.releaseHistory).toHaveLength(1);
        expect(result.current.releaseHistory[0].tag).toBe('v1.16.0');
    });
});

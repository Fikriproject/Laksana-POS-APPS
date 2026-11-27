import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    buildReceiptBytes,
    buildTestReceiptBytes,
    printReceiptUsb,
    printTestReceiptUsb,
    PrinterConfig
} from '../webUsbPrinter';

function containsSequence(haystack: Uint8Array, needle: number[]): number {
    let count = 0;
    for (let i = 0; i <= haystack.length - needle.length; i++) {
        let match = true;
        for (let j = 0; j < needle.length; j++) {
            if (haystack[i + j] !== needle[j]) {
                match = false;
                break;
            }
        }
        if (match) {
            count++;
            i += needle.length - 1;
        }
    }
    return count;
}

const CUT_CMD = [0x1d, 0x56, 0x01];
const DRAWER_CMD = [0x1b, 0x70, 0x00, 0x19, 0xfa];

describe('webUsbPrinter multi-copy & auto-cut', () => {
    const sampleOrder = {
        order_number: '#20261127-0001',
        created_at: '2026-11-27 10:55:00',
        user_name: 'Kasir 1',
        items: [{ product_name: 'Pulpen Gel', quantity: 2, unit_price: 5000, subtotal: 10000 }],
        subtotal: 10000,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 10000,
        amount_paid: 20000,
        payment_method: 'cash'
    };

    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('includes cut command and cash drawer pulse when building 1 receipt', () => {
        const config: PrinterConfig = {
            paperWidth: '80mm',
            receiptCopies: 1,
            autoCut: true,
            openCashDrawer: true
        };
        const bytes = buildReceiptBytes(sampleOrder, config);
        expect(containsSequence(bytes, CUT_CMD)).toBe(1);
        expect(containsSequence(bytes, DRAWER_CMD)).toBe(1);
    });

    it('supports skipCashDrawer and forceCut options per sheet', () => {
        const config: PrinterConfig = {
            paperWidth: '80mm',
            receiptCopies: 2,
            autoCut: false,
            openCashDrawer: true
        };
        const sheet2 = buildReceiptBytes(sampleOrder, config, {
            skipCashDrawer: true,
            copyLabel: 'UNTUK PELANGGAN',
            forceCut: true
        });
        expect(containsSequence(sheet2, DRAWER_CMD)).toBe(0);
        expect(containsSequence(sheet2, CUT_CMD)).toBe(1);
        const text = new TextDecoder().decode(sheet2);
        expect(text).toContain('[ UNTUK PELANGGAN ]');
    });

    it('sends 2 separate USB print jobs each with auto-cut when receiptCopies is 2', async () => {
        const transferOutMock = vi.fn().mockResolvedValue({ bytesWritten: 64, status: 'ok' });
        const mockDevice = {
            vendorId: 0x0416,
            productId: 0x5011,
            productName: 'POS-80',
            opened: true,
            configuration: {
                configurationValue: 1,
                interfaces: [
                    {
                        interfaceNumber: 0,
                        claimed: true,
                        alternates: [
                            {
                                alternateSetting: 0,
                                interfaceClass: 7,
                                interfaceSubclass: 1,
                                interfaceProtocol: 2,
                                endpoints: [
                                    { endpointNumber: 1, direction: 'out', type: 'bulk' }
                                ]
                            }
                        ]
                    }
                ]
            },
            open: vi.fn(),
            close: vi.fn(),
            selectConfiguration: vi.fn(),
            claimInterface: vi.fn(),
            releaseInterface: vi.fn(),
            transferOut: transferOutMock
        };

        (globalThis.navigator as any).usb = {
            getDevices: vi.fn().mockResolvedValue([mockDevice])
        };

        const config: PrinterConfig = {
            connectionType: 'usb',
            paperWidth: '80mm',
            receiptCopies: 2,
            autoCut: true,
            openCashDrawer: true
        };

        await printReceiptUsb(sampleOrder, config);

        // Reconstruct all sent bytes across transferOut chunks
        const allBytes: number[] = [];
        for (const call of transferOutMock.mock.calls) {
            const chunk = call[1] as Uint8Array;
            allBytes.push(...chunk);
        }
        const combined = new Uint8Array(allBytes);
        const combinedText = new TextDecoder().decode(combined);

        expect(containsSequence(combined, CUT_CMD)).toBe(2);
        expect(containsSequence(combined, DRAWER_CMD)).toBe(1);
        expect(combinedText).toContain('[ ARSIP TOKO ]');
        expect(combinedText).toContain('[ UNTUK PELANGGAN ]');

        // Also test printTestReceiptUsb with 2 copies
        transferOutMock.mockClear();
        await printTestReceiptUsb(config);
        const testBytes: number[] = [];
        for (const call of transferOutMock.mock.calls) {
            const chunk = call[1] as Uint8Array;
            testBytes.push(...chunk);
        }
        const testCombined = new Uint8Array(testBytes);
        expect(containsSequence(testCombined, CUT_CMD)).toBe(2);
        expect(containsSequence(testCombined, DRAWER_CMD)).toBe(1);
    });
});

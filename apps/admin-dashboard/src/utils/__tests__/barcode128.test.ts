import { describe, it, expect } from 'vitest';
import { formatBarcodeTitleWithCodePrefix, generateBarcodePdf } from '../barcode128';

const readBlobAsText = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
    });

describe('barcode128 PDF label layout', () => {
    it('formats product name with first 2 code characters in parentheses without truncating the code', () => {
        expect(formatBarcodeTitleWithCodePrefix('Calculator CC 11A', 'IM-OMGA-012')).toBe('Calculator CC 11A (IM)');
        expect(
            formatBarcodeTitleWithCodePrefix('Calculator Citizen CT-512 Besar Original', 'SD-OMGA-014', 26)
        ).toBe('Calculator Citizen.. (SD)');
    });

    it('places "Name (2-char code)" above barcode bars and price below barcode bars on koala109', async () => {
        const blob = await generateBarcodePdf(
            [{ id: '1', name: 'Calculator CC 11A', sku: 'IM-OMGA-012', price: 60000 }],
            { layout: 'koala109', copiesPerProduct: 1 }
        );
        const pdfText = await readBlobAsText(blob);

        const titleLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(Calculator CC 11A \\\(IM\\\)\)/);
        const priceLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(Rp\s*60\.000\)/);
        expect(titleLine).not.toBeNull();
        expect(priceLine).not.toBeNull();

        const titleY = parseFloat(titleLine![2]);
        const priceY = parseFloat(priceLine![2]);
        expect(titleY).toBeGreaterThan(priceY);
        expect(pdfText).not.toContain('(IM-OMGA-012)');
    });

    it('places "Name (2-char code)" above barcode bars and price below barcode bars on grid3x8', async () => {
        const blob = await generateBarcodePdf(
            [{ id: '1', name: 'Calculator CC 40', sku: 'LO-OMGA-005', price: 55000 }],
            { layout: 'grid3x8', copiesPerProduct: 1 }
        );
        const pdfText = await readBlobAsText(blob);

        const titleLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(Calculator CC 40 \\\(LO\\\)\)/);
        const priceLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(Rp\s*55\.000\)/);
        expect(titleLine).not.toBeNull();
        expect(priceLine).not.toBeNull();

        expect(parseFloat(titleLine![2])).toBeGreaterThan(parseFloat(priceLine![2]));
    });
});

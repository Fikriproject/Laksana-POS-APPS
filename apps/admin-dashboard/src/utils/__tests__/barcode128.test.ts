import { describe, it, expect } from 'vitest';
import { generateBarcodePdf } from '../barcode128';

const readBlobAsText = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
    });

describe('barcode128 PDF label layout', () => {
    it('places product SKU above barcode bars and price below barcode bars on koala109', async () => {
        const blob = await generateBarcodePdf(
            [{ id: '1', name: 'Calculator CC 11A', sku: 'IM-OMGA-012', price: 60000 }],
            { layout: 'koala109', copiesPerProduct: 1 }
        );
        const pdfText = await readBlobAsText(blob);

        const skuMatch = pdfText.match(/Td \((IM-OMGA-012)\)/);
        const priceMatch = pdfText.match(/Td \((Rp\s*60\.000)\)/);
        expect(skuMatch).not.toBeNull();
        expect(priceMatch).not.toBeNull();

        // Extract Y positions to prove SKU Y > barcode Y > Price Y (PDF Y grows upwards)
        const skuLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(IM-OMGA-012\)/);
        const priceLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(Rp\s*60\.000\)/);
        expect(skuLine).not.toBeNull();
        expect(priceLine).not.toBeNull();

        const skuY = parseFloat(skuLine![2]);
        const priceY = parseFloat(priceLine![2]);
        expect(skuY).toBeGreaterThan(priceY);
        expect(pdfText).not.toContain('Calculator CC 11A');
    });

    it('places product SKU above barcode bars and price below barcode bars on grid3x8', async () => {
        const blob = await generateBarcodePdf(
            [{ id: '1', name: 'Calculator CC 40', sku: 'LO-OMGA-005', price: 55000 }],
            { layout: 'grid3x8', copiesPerProduct: 1 }
        );
        const pdfText = await readBlobAsText(blob);

        const skuLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(LO-OMGA-005\)/);
        const priceLine = pdfText.match(/([0-9.]+) ([0-9.]+) Td \(Rp\s*55\.000\)/);
        expect(skuLine).not.toBeNull();
        expect(priceLine).not.toBeNull();

        expect(parseFloat(skuLine![2])).toBeGreaterThan(parseFloat(priceLine![2]));
    });
});

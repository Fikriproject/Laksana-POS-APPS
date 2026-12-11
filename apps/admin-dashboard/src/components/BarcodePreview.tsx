import React from 'react';
import { encodeCode128 } from '../utils/barcode128';

interface BarcodePreviewProps {
    sku: string;
    width?: number | string;
    height?: number;
    showText?: boolean;
    className?: string;
}

export const BarcodePreview: React.FC<BarcodePreviewProps> = ({
    sku,
    width = '100%',
    height = 50,
    showText = true,
    className = ''
}) => {
    const barcode = encodeCode128(sku || '0000');

    return (
        <div className={`flex flex-col items-center justify-center p-2 bg-paper-2 text-ink rounded border border-rule select-none ${className}`}>
            <svg
                aria-hidden="true"
                viewBox={`0 0 ${barcode.totalModules} ${height}`}
                style={{ width, height: `${height}px`, maxWidth: '280px' }}
                className="overflow-visible"
                preserveAspectRatio="none"
            >
                {barcode.bars.map((bar, idx) => (
                    <rect
                        key={idx}
                        x={bar.x}
                        y={0}
                        width={bar.width}
                        height={height}
                        fill="currentColor"
                    />
                ))}
            </svg>
            {showText && (
                <span className="font-mono text-xs font-medium text-ink mt-1">
                    {barcode.sku}
                </span>
            )}
        </div>
    );
};

export default BarcodePreview;

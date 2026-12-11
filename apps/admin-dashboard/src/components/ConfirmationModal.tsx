import { useEffect, useRef } from 'react';

interface ConfirmationModalProps {
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'info' | 'success';
}

const ConfirmationModal = ({
    isOpen,
    title,
    message,
    onConfirm,
    onCancel,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    type = 'info'
}: ConfirmationModalProps) => {
    const modalRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleEscape = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen) {
                onCancel();
            }
        };

        if (isOpen) {
            document.addEventListener('keydown', handleEscape);
            document.body.style.overflow = 'hidden';
        }

        return () => {
            document.removeEventListener('keydown', handleEscape);
            document.body.style.overflow = 'unset';
        };
    }, [isOpen, onCancel]);

    if (!isOpen) return null;

    const getIcon = () => {
        switch (type) {
            case 'danger': return 'warning';
            case 'success': return 'check_circle';
            default: return 'info';
        }
    };

    const getColorClass = () => {
        switch (type) {
            case 'danger': return 'bg-danger-bg text-danger-ink';
            case 'success': return 'bg-success-bg text-success-ink';
            default: return 'bg-primary-soft text-primary';
        }
    };

    const getButtonClass = () => {
        switch (type) {
            case 'danger': return 'bg-danger hover:opacity-90 focus:ring-danger/25';
            case 'success': return 'bg-success hover:opacity-90 focus:ring-success/25';
            default: return 'bg-primary hover:bg-primary-hi focus:ring-primary/25';
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6" role="dialog" aria-modal="true">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-shade/70 transition-opacity"
                onClick={onCancel}
            />

            {/* Modal Panel */}
            <div
                ref={modalRef}
                className="relative transform overflow-hidden rounded-2xl bg-paper-2 text-left transition-opacity w-full max-w-md border border-rule"
            >
                <div className="p-6">
                    <div className="flex items-start gap-4">
                        <div className={`p-3 rounded-full shrink-0 border border-rule ${getColorClass()}`}>
                            <span className="material-symbols-outlined text-2xl">{getIcon()}</span>
                        </div>
                        <div className="flex-1 pt-1">
                            <h3 className="font-display text-lg font-medium text-ink leading-6 mb-2">
                                {title}
                            </h3>
                            <p className="text-sm text-muted leading-relaxed">
                                {message}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="bg-paper-3 px-6 py-4 flex flex-col sm:flex-row-reverse gap-3 border-t border-rule">
                    <button
                        type="button"
                        className={`inline-flex w-full sm:w-auto justify-center rounded-xl border border-transparent px-4 py-2.5 text-sm font-semibold text-primary-ink focus:outline-none focus:ring-4 transition-opacity ${getButtonClass()}`}
                        onClick={onConfirm}
                    >
                        {confirmText}
                    </button>
                    <button
                        type="button"
                        className="inline-flex w-full sm:w-auto justify-center rounded-xl border border-rule bg-paper-2 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-paper focus:outline-none focus:ring-4 focus:ring-primary/15 transition-colors"
                        onClick={onCancel}
                    >
                        {cancelText}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmationModal;

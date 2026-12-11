/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    darkMode: "class",
    theme: {
        extend: {
            colors: {
                "paper": "var(--color-paper)",
                "paper-2": "var(--color-paper-2)",
                "paper-3": "var(--color-paper-3)",
                "ink": "var(--color-ink)",
                "ink-2": "var(--color-ink-2)",
                "muted": "var(--color-muted)",
                "rule": "var(--color-rule)",
                "shade": "var(--color-shade)",

                "primary": "var(--color-accent)",
                "primary-dark": "var(--color-accent-deep)",
                "primary-hi": "var(--color-accent-hi)",
                "primary-ink": "var(--color-accent-ink)",
                "primary-soft": "var(--color-accent-soft)",

                "apricot": "var(--color-accent-2)",
                "apricot-bg": "var(--color-apricot-bg)",
                "apricot-ink": "var(--color-apricot-ink)",

                "success": "var(--color-success)",
                "success-bg": "var(--color-success-bg)",
                "success-ink": "var(--color-success-ink)",

                "danger": "var(--color-error)",
                "danger-bg": "var(--color-error-bg)",
                "danger-ink": "var(--color-error-ink)",

                /* Compatibility semantic aliases mapped onto Dusk tokens */
                "background-light": "var(--color-paper)",
                "background-dark": "var(--color-paper)",
                "surface-light": "var(--color-paper-2)",
                "surface-dark": "var(--color-paper-2)",
                "surface-dark-alt": "var(--color-paper-3)",
                "border-dark": "var(--color-rule)",
                "border-light": "var(--color-rule)",
                "text-secondary": "var(--color-muted)",
                "text-primary-light": "var(--color-ink)",
                "text-primary-dark": "var(--color-ink)",
            },
            fontFamily: {
                "display": ["Wix Madefor Display", "ui-sans-serif", "system-ui", "sans-serif"],
                "sans": ["Wix Madefor Text", "ui-sans-serif", "system-ui", "sans-serif"],
            },
            borderRadius: {
                "DEFAULT": "0.5rem",
                "lg": "0.625rem",
                "xl": "0.875rem",
                "full": "9999px",
            },
        },
    },
    plugins: [],
};

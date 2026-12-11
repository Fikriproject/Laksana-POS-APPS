import { useTheme } from '../context/ThemeContext';

const ThemeToggle = () => {
    const { theme, toggleTheme } = useTheme();

    return (
        <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center justify-center size-10 rounded-lg bg-paper-2 border border-rule text-ink hover:bg-paper-3 transition-colors"
            aria-label="Toggle Theme"
        >
            {theme === 'light' ? (
                <span className="material-symbols-outlined text-[20px]">dark_mode</span>
            ) : (
                <span className="material-symbols-outlined text-[20px]">light_mode</span>
            )}
        </button>
    );
};

export default ThemeToggle;

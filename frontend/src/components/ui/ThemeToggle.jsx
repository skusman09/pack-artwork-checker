import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

const SIZE_CLASSES = Object.freeze({
  default: { button: 'h-9 w-9', icon: 'h-4 w-4' },
  compact: { button: 'h-7 w-7', icon: 'h-3.5 w-3.5' },
});

export function ThemeToggle({ size = 'default', className = '' }) {
  const { isDark, toggleTheme } = useTheme();
  const nextLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const { button, icon } = SIZE_CLASSES[size] || SIZE_CLASSES.default;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={nextLabel}
      aria-label={nextLabel}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-muted hover:text-ink ${button} ${className}`}
    >
      {isDark ? (
        <Sun className={`${icon} shrink-0`} aria-hidden="true" />
      ) : (
        <Moon className={`${icon} shrink-0`} aria-hidden="true" />
      )}
    </button>
  );
}

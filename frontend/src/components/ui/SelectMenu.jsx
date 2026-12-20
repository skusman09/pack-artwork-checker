import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export function SelectMenu({
  value,
  onChange,
  options,
  ariaLabel,
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const listboxId = useId();

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const selectedOption = options[selectedIndex] || options[0];

  useEffect(() => {
    if (!open) return undefined;

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  function openMenu(initialIndex = selectedIndex) {
    setActiveIndex(initialIndex);
    setOpen(true);
  }

  function closeMenu({ restoreFocus = false } = {}) {
    setOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function commitSelection(option) {
    onChange(option.value);
    closeMenu({ restoreFocus: true });
  }

  function handleTriggerKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setActiveIndex((prev) => (prev + 1) % options.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else {
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      }
    } else if (event.key === 'Home' && open) {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End' && open) {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) {
        openMenu(selectedIndex);
      } else if (activeIndex >= 0 && options[activeIndex]) {
        commitSelection(options[activeIndex]);
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      closeMenu({ restoreFocus: true });
    } else if (event.key === 'Tab' && open) {
      closeMenu();
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => (open ? closeMenu() : openMenu(selectedIndex))}
        onKeyDown={handleTriggerKeyDown}
        className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border bg-surface px-3 py-1.5 text-left text-xs font-medium text-ink transition-colors hover:border-line-strong focus:outline-none focus:ring-2 focus:ring-ink/10 sm:min-h-0 ${
          open ? 'border-ink' : 'border-line'
        }`}
      >
        <span className="truncate">{selectedOption?.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute inset-x-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-line-strong bg-surface-elevated p-1 shadow-2xl ring-1 ring-black/10 dark:ring-white/15 animate-fade-in sm:right-auto sm:w-full sm:min-w-[190px]"
        >
          {options.map((option, idx) => {
            const isSelected = option.value === value;
            const isHighlighted = idx === activeIndex;
            return (
              <li
                key={option.value || '__all__'}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => commitSelection(option)}
                className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors sm:min-h-0 ${
                  isHighlighted
                    ? 'bg-surface-muted text-ink'
                    : isSelected
                      ? 'text-ink'
                      : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                }`}
              >
                <span className={isSelected ? 'font-semibold' : 'font-medium'}>
                  {option.label}
                </span>
                {isSelected && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-ink" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

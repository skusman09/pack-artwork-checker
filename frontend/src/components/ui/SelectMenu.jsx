import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

const SIZE_STYLES = {
  sm: {
    trigger: 'min-h-[40px] px-3 py-1.5 text-xs border-line sm:min-h-0',
    option: 'min-h-[38px] px-2.5 py-1.5 text-xs sm:min-h-0',
    code: 'text-[10px]',
    meta: 'text-[11px]',
  },
  md: {
    trigger: 'min-h-[40px] px-3 py-2 text-sm border-line-strong sm:min-h-[38px]',
    option: 'min-h-[40px] px-2.5 py-1.5 text-sm sm:min-h-0',
    code: 'text-[11px]',
    meta: 'text-xs',
  },
};

export function SelectMenu({
  id,
  value,
  onChange,
  options = [],
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  placeholder = 'Select an option',
  size = 'sm',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);
  const listboxId = useId();
  const styles = SIZE_STYLES[size] || SIZE_STYLES.sm;

  const matchedIndex = options.findIndex((opt) => opt.value === value);
  const selectedIndex = matchedIndex >= 0 ? matchedIndex : 0;
  const selectedOption = matchedIndex >= 0 ? options[matchedIndex] : null;
  const isDisabled = disabled || options.length === 0;

  useEffect(() => {
    if (isDisabled && open) {
      setOpen(false);
      setActiveIndex(-1);
    }
  }, [isDisabled, open]);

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

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex]);

  function openMenu(initialIndex = selectedIndex) {
    if (isDisabled) return;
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
    if (isDisabled) return;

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
      event.nativeEvent?.stopPropagation?.();
      closeMenu({ restoreFocus: true });
    } else if (event.key === 'Tab' && open) {
      closeMenu();
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        role="combobox"
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        aria-label={ariaLabelledBy ? undefined : ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={() => (open ? closeMenu() : openMenu(selectedIndex))}
        onKeyDown={handleTriggerKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-surface text-left font-medium text-ink transition-colors hover:border-line-strong focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-line-strong ${styles.trigger} ${
          open ? 'border-ink ring-2 ring-ink/10' : ''
        }`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {selectedOption ? (
            <>
              {selectedOption.code && (
                <span
                  className={`shrink-0 rounded bg-ink/[0.06] px-1.5 py-0.5 font-mono font-semibold text-ink-secondary ${styles.code}`}
                >
                  {selectedOption.code}
                </span>
              )}
              <span className="truncate">{selectedOption.label}</span>
              {selectedOption.meta && (
                <span
                  className={`ml-auto hidden shrink-0 whitespace-nowrap font-normal text-ink-muted tabular-nums sm:inline ${styles.meta}`}
                >
                  {selectedOption.meta}
                </span>
              )}
            </>
          ) : (
            <span className="truncate font-normal text-ink-muted">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150 ${
            open ? 'rotate-180 text-ink-secondary' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabelledBy ? undefined : ariaLabel}
          aria-labelledby={ariaLabelledBy}
          className="absolute inset-x-0 z-50 mt-1.5 max-h-72 space-y-0.5 overflow-y-auto rounded-xl border border-line-strong bg-surface-elevated p-1 shadow-2xl ring-1 ring-black/10 dark:ring-white/15 animate-fade-in sm:right-auto sm:w-full sm:min-w-[190px]"
        >
          {options.map((option, idx) => {
            const isSelected = option.value === value;
            const isHighlighted = idx === activeIndex;
            return (
              <li
                key={option.value || '__all__'}
                id={`${listboxId}-opt-${idx}`}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => commitSelection(option)}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg transition-colors ${styles.option} ${
                  isHighlighted
                    ? 'bg-ink/[0.08] text-ink'
                    : isSelected
                      ? 'text-ink'
                      : 'text-ink-secondary hover:bg-ink/[0.08] hover:text-ink'
                }`}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    {option.code && (
                      <span
                        className={`shrink-0 rounded bg-ink/[0.07] px-1.5 py-0.5 font-mono font-semibold text-ink-secondary ${styles.code}`}
                      >
                        {option.code}
                      </span>
                    )}
                    <span
                      className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}
                    >
                      {option.label}
                    </span>
                  </span>
                  {option.meta && (
                    <span
                      className={`shrink-0 whitespace-nowrap font-normal text-ink-muted tabular-nums sm:ml-auto ${styles.meta}`}
                    >
                      {option.meta}
                    </span>
                  )}
                </span>
                <Check
                  className={`h-3.5 w-3.5 shrink-0 text-ink transition-opacity ${
                    isSelected ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

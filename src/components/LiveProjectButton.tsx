interface LiveProjectButtonProps {
  onClick?: () => void;
  href?: string;
  label?: string;
  className?: string;
}

export function LiveProjectButton({
  onClick,
  href,
  label = 'Live Project',
  className = '',
}: LiveProjectButtonProps) {
  const baseClassName = `rounded-full border-2 border-[#D7E2EA] text-[#D7E2EA] font-medium uppercase tracking-widest px-6 py-2.5 sm:px-8 sm:py-3 text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200 hover:bg-[#D7E2EA]/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA] inline-flex items-center justify-center ${className}`;

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={baseClassName}
      >
        {label}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} className={baseClassName}>
      {label}
    </button>
  );
}

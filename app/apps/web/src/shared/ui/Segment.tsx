type SegmentOption<T extends string | number> = { value: T; label: string };

type SegmentProps<T extends string | number> = {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
};

export default function Segment<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentProps<T>) {
  return (
    <div className="segment" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          className={option.value === value ? 'on' : ''}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

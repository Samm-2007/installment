import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  X,
  CalendarDays,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Search,
} from "lucide-react";
import {
  today,
  toJalali,
  fromJalali,
  addJalaliMonths,
  addDays,
  dayDiff,
} from "@mehran/domain";
import { fa, raw } from "./lib";
export function Button({
  children,
  onClick,
  type = "button",
  tone = "",
  disabled = false,
  className = "",
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  tone?: string;
  disabled?: boolean;
  className?: string;
  title?: string;
}) {
  return (
    <button
      title={title}
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`button ${tone} ${className}`}
    >
      {children}
    </button>
  );
}
export function Field({
  label,
  value,
  onChange,
  type = "text",
  hint,
  required = false,
  placeholder = "",
  disabled = false,
  min,
  max,
}: {
  label: string;
  value: string | number;
  onChange?: (v: string) => void;
  type?: string;
  hint?: string;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  min?: number;
  max?: number;
}) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span>
        {label}
        {required && (
          <b aria-hidden="true" className="required">
            {" "}
            *
          </b>
        )}
      </span>
      <input
        id={id}
        type={type === "money" ? "text" : type}
        inputMode={type === "money" ? "numeric" : undefined}
        step={type === "number" ? "any" : undefined}
        value={
          type === "money" && /^-?\d+$/.test(String(value))
            ? new Intl.NumberFormat("en-US").format(BigInt(value))
            : value
        }
        onChange={(e) =>
          onChange?.(type === "money" ? raw(e.target.value) : e.target.value)
        }
        required={required}
        placeholder={placeholder}
        disabled={disabled}
        min={min}
        max={max}
        dir={
          type === "money" || type === "tel" || type === "number"
            ? "ltr"
            : undefined
        }
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
  required = false,
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  options: Record<string, string>;
  required?: boolean;
}) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span>
        {label}
        {required && (
          <b aria-hidden="true" className="required">
            {" "}
            *
          </b>
        )}
      </span>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      >
        {Object.entries(options).map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
export function TextArea({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  const id = useId();
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <textarea
        id={id}
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
    </label>
  );
}
export function SearchBox({
  value,
  onChange,
  placeholder = "جستجو...",
}: {
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search">
      <Search size={18} />
      <input
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {value && (
        <button title="پاک کردن جستجو" onClick={() => onChange("")}>
          <X size={15} />
        </button>
      )}
    </div>
  );
}
export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [month, setMonth] = useState(() => {
      try {
        return fromJalali(value);
      } catch {
        return today();
      }
    });
  const parts = toJalali(month).split("/").map(Number),
    first = fromJalali(`${parts[0]}/${parts[1]}/1`),
    next = addJalaliMonths(first, 1),
    count = dayDiff(next, first),
    offset = (new Date(first).getUTCDay() + 1) % 7;
  const names = [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
  ];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="date-field" ref={ref}>
      <Field
        label={label + " (شمسی)"}
        value={value}
        onChange={onChange}
        placeholder="۱۴۰۵/۰۸/۲۵"
        required
      />
      <button
        type="button"
        className="calendar-toggle"
        aria-label={"تقویم " + label}
        onClick={() => setOpen(!open)}
      >
        <CalendarDays size={18} />
      </button>
      {open && (
        <div className="calendar">
          <div className="calendar-head">
            <button
              type="button"
              aria-label="ماه قبل"
              onClick={() => setMonth(addJalaliMonths(first, -1))}
            >
              <ChevronRight size={18} />
            </button>
            <b>
              {names[parts[1] - 1]} {fa(parts[0])}
            </b>
            <button
              type="button"
              aria-label="ماه بعد"
              onClick={() => setMonth(next)}
            >
              <ChevronLeft size={18} />
            </button>
          </div>
          <div className="calendar-grid">
            {["ش", "ی", "د", "س", "چ", "پ", "ج"].map((d, i) => (
              <span key={"h" + i}>{d}</span>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={"s" + i} />
            ))}
            {Array.from({ length: count }, (_, i) => {
              const date = toJalali(addDays(first, i));
              return (
                <button
                  type="button"
                  className={date === value ? "selected" : ""}
                  key={i}
                  onClick={() => {
                    onChange(date);
                    setOpen(false);
                  }}
                >
                  {fa(i + 1)}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="calendar-today"
            onClick={() => {
              onChange(toJalali(today()));
              setOpen(false);
            }}
          >
            امروز
          </button>
        </div>
      )}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    document.body.style.overflow = "hidden";
    ref.current
      ?.querySelector<HTMLElement>("input,select,textarea,button")
      ?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      if (e.key === "Tab") {
        const list = ref.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled]), input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]",
        );
        if (!list?.length) return;
        const first = list[0],
          last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={"modal " + (wide ? "wide" : "")}
      >
        <div className="modal-heading">
          <h2>{title}</h2>
          <button aria-label="بستن" className="icon-button" onClick={onClose}>
            <X size={21} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
export function Empty({
  children = "موردی برای نمایش وجود ندارد",
  action,
}: {
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-mark">—</div>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Busy() {
  return (
    <div className="loading">
      <Loader2 className="spin" /> در حال دریافت اطلاعات…
    </div>
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function Table({
  headers,
  children,
}: {
  headers: ReactNode[];
  children: ReactNode;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

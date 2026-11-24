import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";

export function SettingsSection({
  title,
  description,
  icon: Icon,
  children,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <details className="settings-section">
      <summary>
        <span className="settings-section-icon" aria-hidden="true">
          <Icon size={21} />
        </span>
        <span className="settings-section-label">
          <strong>{title}</strong>
          <small>{description}</small>
        </span>
        <ChevronDown
          className="settings-section-chevron"
          size={19}
          aria-hidden="true"
        />
      </summary>
      <div className="settings-section-content">{children}</div>
    </details>
  );
}

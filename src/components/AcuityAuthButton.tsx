import type { MouseEvent } from 'react';
import { LockKeyhole } from 'lucide-react';
import './acuityAuthButton.css';

export const ACUITY_AUTH_URL = 'https://auth.acuity.institute';

export type AcuityAuthButtonProps = {
  href?: string;
  label?: string;
  className?: string;
  variant?: 'solid' | 'compact';
  openInNewTab?: boolean;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
};

export default function AcuityAuthButton({
  href = ACUITY_AUTH_URL,
  label = 'Acuity.Auth',
  className,
  variant = 'solid',
  openInNewTab = true,
  onClick,
}: AcuityAuthButtonProps) {
  const classes = [
    'acuity-auth-btn',
    variant === 'compact' ? 'acuity-auth-btn--compact' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <a
      className={classes}
      href={href}
      target={openInNewTab ? '_blank' : undefined}
      rel={openInNewTab ? 'noopener noreferrer' : undefined}
      onClick={onClick}
    >
      <LockKeyhole size={14} strokeWidth={2} aria-hidden="true" />
      <span>{label}</span>
      <span className="sr-only">
        {' '}
        — sign in or create an account{openInNewTab ? ' (opens in a new tab)' : ''}
      </span>
    </a>
  );
}

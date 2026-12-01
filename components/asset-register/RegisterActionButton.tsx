import Link from 'next/link';
import type { ComponentPropsWithoutRef } from 'react';
import styles from './RegisterActionButton.module.css';

type ActionProps =
  | (ComponentPropsWithoutRef<'button'> & { href?: never })
  | ComponentPropsWithoutRef<typeof Link>;

/** Register menu choices share a layout and keep their native button or link behaviour. */
export default function RegisterActionButton(props: ActionProps) {
  const className = [props.className, styles.action].filter(Boolean).join(' ');
  if (props.href !== undefined) {
    return <Link {...props} className={className} />;
  }
  return <button type="button" {...props} className={className} />;
}

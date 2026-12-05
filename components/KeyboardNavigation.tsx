'use client';

import { useEffect } from 'react';
import { installKeyboardNavigation } from '../lib/keyboard-navigation';

export default function KeyboardNavigation() {
  useEffect(() => installKeyboardNavigation(document), []);
  return null;
}

'use client';

import { useEffect } from 'react';
import { installKeyboardNavigation } from '../public/app-offline/keyboard-navigation.mjs';

export default function KeyboardNavigation() {
  useEffect(() => installKeyboardNavigation(document), []);
  return null;
}

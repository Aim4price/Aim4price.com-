'use client';

import { useLayoutEffect, useState } from 'react';
import { currentWebsiteScale, websiteLayoutHeight } from '../../lib/website-canvas';

/** Measure in the same logical pixels used by the zoomable website dialogs. */
export function useDialogPageSize(enabled: boolean, rowHeight: number, reserved: number, maxRows: number, columnWidth?: number, screenColumnLimit?: number) {
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState(1);
  useLayoutEffect(() => {
    if (!enabled || !grid) return;
    const element = grid;
    function measure() {
      const rows = Math.max(1, Math.min(maxRows, Math.floor((websiteLayoutHeight() / currentWebsiteScale() - reserved) / rowHeight)));
      // A scaled website canvas can be desktop-wide in CSS pixels even on a phone.
      const width = screenColumnLimit ? Math.min(element.clientWidth, element.getBoundingClientRect().width) : element.clientWidth;
      const columns = columnWidth ? Math.max(1, Math.min(screenColumnLimit ?? 3, Math.floor((width + 10) / columnWidth))) : 1;
      element.style.setProperty('--finance-columns', String(columns));
      setSize(rows * columns);
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    const canvas = document.querySelector('[data-website-canvas]');
    const zoom = new MutationObserver(measure);
    if (canvas) zoom.observe(canvas, {attributes: true, attributeFilter: ['data-website-scale']});
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      zoom.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [enabled, grid, rowHeight, reserved, maxRows, columnWidth, screenColumnLimit]);
  return { ref: setGrid, size };
}

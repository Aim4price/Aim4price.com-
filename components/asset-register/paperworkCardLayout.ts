'use client';

import {createContext} from 'react';

// Choice dialogs are portalled outside the paperwork panel.
export const PaperworkCardContext = createContext(false);
export const paperworkCardLayout = {rowHeight: 104, columnWidth: 455, maxColumns: 2} as const;

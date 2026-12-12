import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

/** Render popup langsung di <body> agar tidak terpotong oleh kartu/animasi induknya. */
export default function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}

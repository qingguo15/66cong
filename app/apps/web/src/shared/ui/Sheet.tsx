import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
};

export default function Sheet({ open, onClose, title, subtitle, children }: SheetProps) {
  return (
    <>
      <div
        className={`sheet-mask${open ? ' show' : ''}`}
        onClick={onClose}
        aria-hidden={!open}
      />
      <motion.div
        className="sheet"
        initial={false}
        animate={{ y: open ? '0%' : '102%' }}
        transition={{ type: 'spring', stiffness: 320, damping: 34 }}
        aria-hidden={!open}
      >
        <div className="sheet-handle" />
        {title ? <div className="sheet-title">{title}</div> : null}
        {subtitle ? <div className="sheet-sub">{subtitle}</div> : null}
        {children}
      </motion.div>
    </>
  );
}

import { AnimatePresence, motion } from 'framer-motion';
import { useUiStore } from '../store/ui-store';

export default function Toast() {
  const toast = useUiStore((state) => state.toast);

  return (
    <AnimatePresence>
      {toast ? (
        <motion.div
          key={toast.id}
          className={`toast toast-${toast.kind}`}
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
          role="status"
          aria-live="polite"
        >
          {toast.text}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

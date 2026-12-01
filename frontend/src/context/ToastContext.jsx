import { createContext, useCallback, useContext, useState } from 'react';

const ToastCtx = createContext(() => {});

// แจ้งเตือนมุมจอ: const toast = useToast(); toast('บันทึกแล้ว'); toast('ผิดพลาด', true)
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const toast = useCallback((text, err = false) => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x, { id, text, err }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 3600);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div id="toasts" aria-live="polite">
        {items.map((t) => <div key={t.id} className={'toast' + (t.err ? ' err' : '')}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// ตอนพัฒนา: เรียก /api จะถูกส่งต่อไปที่ backend (localhost:4000) อัตโนมัติ
// ตอนขึ้นจริง: ตั้ง VITE_API_URL ให้ชี้ไปที่ URL ของ backend
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
});

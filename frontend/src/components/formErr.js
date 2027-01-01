import { createContext } from 'react';
// ข้อความเตือนของช่องในฟอร์มลูกค้า { id ของช่อง: ข้อความ } · null = ฟอร์มทั่วไป (หลังบ้าน) ไม่แสดง * และใช้การเตือนของเบราว์เซอร์ตามเดิม
export const FormErr = createContext(null);

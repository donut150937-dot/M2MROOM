// ช่องทางชำระเงินที่ลูกค้าเห็น: แสดงเฉพาะช่องทางที่ที่พักเปิดใช้ (API ส่งมาเฉพาะช่องที่เปิด)
// พร้อมเพย์ = QR ระบุยอดอัตโนมัติ · บัญชีธนาคาร = เลขบัญชี + รูป QR ของบัญชี (ถ้าที่พักอัปโหลดไว้)
import { QR, Icon, copyText } from './ui.jsx';
import { photoUrl } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { t, tx, bankTxt } from '../i18n/index.js';

export const hasPay = (s) => !!(s?.promptpay || s?.bankAcc);

export default function PayMethods({ s, amount, name, qrSize = 160 }) {
  const toast = useToast();
  if (!hasPay(s)) return null;
  const both = s.promptpay && s.bankAcc;
  const acc = s.accName || name;
  return (
    <div className="stack-sm">
      {both && <span className="muted sm">{t('เลือกชำระช่องทางใดช่องทางหนึ่ง')}</span>}
      <div className="paym">
        {s.promptpay && (
          <div className="paym-box">
            <span className="paym-h">{t('พร้อมเพย์')}</span>
            <QR promptpay={s.promptpay} amount={amount} size={qrSize} />
            <span className="muted sm">{t('สแกนแล้วยอดเงินขึ้นให้อัตโนมัติ')}</span>
            <span>{tx('พร้อมเพย์ {0}', [<b>{s.promptpay}</b>])}</span>
            {acc && <span className="muted sm">{tx('ชื่อบัญชี {0}', [acc])}</span>}
          </div>
        )}
        {s.bankAcc && (
          <div className="paym-box">
            <span className="paym-h">{t('โอนเข้าบัญชีธนาคาร')}</span>
            {s.bankQr?.id && <img src={photoUrl(s.bankQr)} alt={t('QR บัญชี {0}', [bankTxt(s.bank)])} style={{ width: qrSize, height: qrSize, objectFit: 'contain', background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: 6, boxSizing: 'content-box' }} />}
            {s.bank && <span>{bankTxt(s.bank)}</span>}
            <span className="row" style={{ gap: 6, justifyContent: 'center' }}><b style={{ fontSize: 18, letterSpacing: 0.5 }}>{s.bankAcc}</b>
              <button type="button" className="btn ghost sm" onClick={() => copyText(s.bankAcc.replace(/\D/g, '') || s.bankAcc, toast)} aria-label={t('คัดลอกเลขบัญชี')}>{tx('{0} คัดลอก', [<Icon name="copy" size={16} />])}</button>
            </span>
            {acc && <span className="muted sm">{tx('ชื่อบัญชี {0}', [acc])}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

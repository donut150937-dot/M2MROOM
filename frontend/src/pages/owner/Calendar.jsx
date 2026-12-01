// ปฏิทินห้อง 14 วัน: ว่าง/ทั้งหมด · เลขห้องที่ว่าง · ราคา · คลิกเพื่อเปิด/ปิดขาย
import { Link, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Loading, ErrorBox } from '../../components/ui.jsx';
import { WD, TM, parse, th, addDays } from '../../utils/format.js';

export default function Calendar() {
  const { user } = useAuth();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const start = sp.get('start') || '';
  const { data, error, reload } = useLoad(() => ownerApi.calendar(start), [start]);
  const canBlock = can(user, 'calendar_block');
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const act = async (fn) => { if (!canBlock) return; try { const r = await fn(); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  if (!data.rows.length) return <><h1 className="ph1">ปฏิทินห้อง</h1><div className="card empty" style={{ marginTop: 16 }}>ยังไม่มีห้องพัก {user.role === 'owner' && <Link to="/app/rooms">เพิ่มห้องพัก</Link>}</div></>;

  return (
    <>
      <div className="row between" style={{ marginBottom: 6 }}><h1 className="ph1">ปฏิทินห้อง</h1>
        <div className="row"><button className="btn sec sm" onClick={() => setSp({ start: addDays(data.start, -7) })}>← 7 วัน</button><button className="btn sec sm" onClick={() => setSp({})}>วันนี้</button><button className="btn sec sm" onClick={() => setSp({ start: addDays(data.start, 7) })}>7 วัน →</button></div>
      </div>
      <p className="muted" style={{ marginBottom: 14 }}>แต่ละช่อง: จำนวนว่าง/ทั้งหมด · <b>เลขห้องที่ว่าง</b> · ราคาต่อคืน (★ = ราคาพิเศษ){canBlock && <> · <b>คลิกช่อง</b>เพื่อเปิด/ปิดขาย · <b>คลิกหัววันที่</b>เพื่อปิด/เปิดทุกห้องทั้งวัน</>}</p>
      <div className="card tblw" style={{ padding: 12 }}>
        <table className="cal"><thead><tr><th />{data.days.map((d) => { const w = parse(d).getDay(); return (
          <th key={d}><button disabled={!canBlock} onClick={() => act(() => ownerApi.toggleBlockDay(d))} className={w === 0 || w === 6 ? 'wk' : ''} title={`ปิด/เปิดทุกห้องวันที่ ${th(d)}`}>{WD[w]}<br /><b style={{ fontSize: 14, color: 'var(--ink)' }}>{parse(d).getDate()}</b><br />{TM[parse(d).getMonth()]}</button></th>
        ); })}</tr></thead>
          <tbody>{data.rows.map((x) => (
            <tr key={x.id}><td className="nm">{x.name}<div className="muted sm" style={{ fontWeight: 400 }}>{x.rooms} ห้อง{!x.active && ' · ปิดขาย'}</div></td>
              {x.cells.map((c) => {
                const cls = c.blocked ? 'cl-off' : c.avail === 0 ? 'cl-full' : c.avail < x.rooms ? 'cl-part' : 'cl-free';
                return (
                  <td key={c.date}><button className={cls} disabled={!canBlock} onClick={() => act(() => ownerApi.toggleBlock(x.id, c.date))} aria-label={`${x.name} ${th(c.date)} ${c.blocked ? 'ปิดขาย' : 'ว่าง ' + c.avail + ' ห้อง'} ราคา ${c.price} บาท`}>
                    {c.blocked ? 'ปิด' : `${c.avail}/${x.rooms}`}
                    <span className="frn">{c.blocked ? '' : c.free.length ? c.free.slice(0, 6).join(' ') + (c.free.length > 6 ? ` +${c.free.length - 6}` : '') : 'เต็ม'}</span>
                    <span style={{ display: 'block', fontWeight: c.special ? 700 : 400, fontSize: 11, opacity: 0.85 }}>{c.special && '★'}{c.price.toLocaleString()}</span>
                  </button></td>
                );
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 12, fontSize: 13 }}><span className="pill cl-free">ว่างทั้งหมด</span><span className="pill cl-part">ว่างบางส่วน</span><span className="pill cl-full">เต็ม</span><span className="pill cl-off">ปิดขาย</span></div>
    </>
  );
}

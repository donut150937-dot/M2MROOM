// ปฏิทินห้อง 14 วัน: ว่าง/ทั้งหมด · เลขห้องที่ว่าง · ราคา · คลิกเพื่อเปิด/ปิดขาย
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ownerApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { useAuth, can } from '../../context/AuthContext.jsx';
import { useToast, useConfirm } from '../../context/ToastContext.jsx';
import { Loading, ErrorBox } from '../../components/ui.jsx';
import RoomStatusCopy from './RoomStatusCopy.jsx';
import OtaPanel from './OtaPanel.jsx';
import { WD, TM, parse, th, addDays, todayIso } from '../../utils/format.js';

const MAXCHIP = 8; // แสดงเลขห้องว่างสูงสุดต่อช่อง ที่เหลือแสดงเป็น +N

export default function Calendar() {
  const { user } = useAuth();
  const toast = useToast(), confirm = useConfirm();
  const [sp, setSp] = useSearchParams();
  const start = sp.get('start') || '';
  const { data, error, reload } = useLoad(() => ownerApi.calendar(start), [start]);
  const [copy, setCopy] = useState(false), [syncing, setSyncing] = useState(false);
  const sync = async () => { setSyncing(true); try { await ownerApi.otaBoard(1); await reload({ silent: true }); } catch (x) { toast(x.message, true); } finally { setSyncing(false); } };
  const canBlock = can(user, 'calendar_block');
  const t0 = todayIso();
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const act = async (fn, msg, off) => { if (!canBlock) return; if (!(await confirm(msg, { danger: off, ok: off ? 'ปิดขาย' : 'เปิดขาย' }))) return; try { const r = await fn(); toast(r.message); reload({ silent: true }); } catch (x) { toast(x.message, true); } };
  if (!data.rows.length) return <><h1 className="ph1">ปฏิทินห้อง</h1><div className="card empty" style={{ marginTop: 16 }}>ยังไม่มีห้องพัก {can(user, 'admin') && <Link to="/app/rooms">เพิ่มห้องพัก</Link>}</div></>;

  return (
    <>
      <div className="row between" style={{ marginBottom: 6 }}><h1 className="ph1">ปฏิทินห้อง</h1>
        <div className="row"><button className="btn sm" onClick={() => setCopy(true)}>คัดลอกสถานะห้อง (ส่ง LINE)</button><button className="btn sec sm" onClick={() => setSp({ start: addDays(data.start, -7) })}>← 7 วัน</button><button className="btn sec sm" onClick={() => setSp({})}>วันนี้</button><button className="btn sec sm" onClick={() => setSp({ start: addDays(data.start, 7) })}>7 วัน →</button></div>
      </div>
      <p className="muted" style={{ marginBottom: 14 }}>แต่ละช่อง: จำนวนว่าง/ทั้งหมด · <b>เลขห้องที่ว่าง</b> (กรอบละ 1 ห้อง) · ราคาต่อคืน (★ = ราคาพิเศษ){canBlock && <> · <b>คลิกช่อง</b>เพื่อเปิด/ปิดขาย · <b>คลิกหัววันที่</b>เพื่อปิด/เปิดทุกห้องทั้งวัน</>}</p>
      <OtaPanel board={data.ota} part="alerts" onChanged={() => reload({ silent: true })} />
      <div className="card tblw" style={{ padding: 12 }}>
        <table className="cal"><thead><tr><th />{data.days.map((d) => { const w = parse(d).getDay(); return (
          <th key={d} className={d === t0 ? 'tday' : ''}><button disabled={!canBlock} onClick={() => { const off = !data.rows.every((r) => r.cells.find((c) => c.date === d)?.blocked); act(() => ownerApi.toggleBlockDay(d), `${off ? 'ปิดขาย' : 'เปิดขาย'}ทุกหมวดห้อง วันที่ ${th(d)}?${off ? '\nลูกค้าจะจองวันนี้ไม่ได้' : ''}`, off); }} className={w === 0 || w === 6 ? 'wk' : ''} title={`ปิด/เปิดทุกห้องวันที่ ${th(d)}`}>{WD[w]}<br /><b style={{ fontSize: 14, color: 'var(--ink)' }}>{parse(d).getDate()}</b><br />{d === t0 ? 'วันนี้' : TM[parse(d).getMonth()]}</button></th>
        ); })}</tr></thead>
          <tbody>{data.rows.map((x) => (
            <tr key={x.id}><td className="nm">{x.name}<div className="muted sm" style={{ fontWeight: 400 }}>{x.rooms} ห้อง{!x.active && ' · ปิดขาย'}</div></td>
              {x.cells.map((c) => {
                const cls = c.blocked ? 'cl-off' : c.avail === 0 ? 'cl-full' : c.avail < x.rooms ? 'cl-part' : 'cl-free';
                return (
                  <td key={c.date} className={c.date === t0 ? 'tday' : ''}><button className={cls} disabled={!canBlock} onClick={() => act(() => ownerApi.toggleBlock(x.id, c.date), `${c.blocked ? 'เปิดขาย' : 'ปิดขาย'} ${x.name} วันที่ ${th(c.date)}?${c.blocked ? '' : '\nลูกค้าจะจองหมวดนี้วันนี้ไม่ได้'}`, !c.blocked)} aria-label={`${x.name} ${th(c.date)} ${c.blocked ? 'ปิดขาย' : 'ว่าง ' + c.avail + ' ห้อง'} ราคา ${c.price} บาท`}>
                    <span className="cnt">{c.blocked ? 'ปิดขาย' : c.avail ? <>ว่าง <b>{c.avail}</b>/{x.rooms}</> : 'เต็ม'}</span>
                    {!c.blocked && c.free.length > 0 && <span className="frn">{c.free.slice(0, MAXCHIP).map((n) => <i key={n}>{n}</i>)}{c.free.length > MAXCHIP && <i className="more">+{c.free.length - MAXCHIP}</i>}</span>}
                    {!c.blocked && c.closed?.length > 0 && <span className="frn" title={'ปิดรายห้อง: ' + c.closed.join(', ')}>{c.closed.slice(0, 4).map((n) => <i key={n} className="cls">{n}</i>)}{c.closed.length > 4 && <i className="more">+{c.closed.length - 4}</i>}</span>}
                    {!c.blocked && c.ota?.length > 0 && <span className="frn" title={'ขายผ่าน OTA: ' + c.ota.map((n) => `${n.number} ${n.channel}`).join(', ')}>{c.ota.slice(0, 4).map((n) => <i key={n.number} className="ota">{n.number}</i>)}{c.ota.length > 4 && <i className="more">+{c.ota.length - 4}</i>}</span>}
                    {!c.blocked && c.lease?.length > 0 && <span className="frn" title={'ห้องรายเดือน: ' + c.lease.map((n) => `${n.number} ${n.name}`).join(', ')}>{c.lease.slice(0, 4).map((n) => <i key={n.number} className="ls">{n.number}</i>)}{c.lease.length > 4 && <i className="more">+{c.lease.length - 4}</i>}</span>}
                    <span className={'cpr' + (c.special ? ' sp' : '')}>{c.special && '★'}{c.price.toLocaleString()}</span>
                  </button></td>
                );
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 12, fontSize: 13 }}><span className="pill cl-free">ว่างทั้งหมด</span><span className="pill cl-part">ว่างบางส่วน</span><span className="pill cl-full">เต็ม</span><span className="pill cl-off">ปิดขาย</span>{data.rows.some((x) => x.cells.some((c) => c.lease?.length)) && <span className="muted sm"><i className="lsk">101</i> = ห้องรายเดือน (ปิดขายรายวันให้อัตโนมัติ)</span>}<span className="muted sm"><s>101</s> = ห้องที่ปิดรายห้อง (ตั้งได้ที่เมนูห้องพัก → แท็บห้อง → "ปิดบางวัน")</span>{data.ota?.linked && <span className="muted sm"><span className="pill ch-ota">101</span> = ขายผ่าน OTA</span>}</div>
      <div style={{ marginTop: 18 }}><OtaPanel board={data.ota} part="list" onChanged={() => reload({ silent: true })} onSync={sync} syncing={syncing} /></div>
      {copy && <RoomStatusCopy onClose={() => setCopy(false)} />}
    </>
  );
}

// Super Admin · รายได้ของแพลตฟอร์ม (ค่าแพ็กเกจที่อนุมัติแล้ว) — รายวัน / รายเดือน / ทั้งหมด + CSV
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints.js';
import { useLoad } from '../../utils/useLoad.js';
import { Loading, ErrorBox, Pager } from '../../components/ui.jsx';
import PeriodNav from '../../components/PeriodNav.jsx';
import { th, thShort, thMonth, money, money2, todayIso, planName, TM, WD, parse } from '../../utils/format.js';
import { downloadCsv } from '../../utils/csv.js';

const PAGE = 20;

export default function AdminRevenue() {
  const [sp, setSp] = useSearchParams();
  const t0 = todayIso();
  // view ของหน้า: day = รายวันในเดือน · year = รายเดือนในปี · all = รายปี
  const view = ['day', 'year', 'all'].includes(sp.get('view')) ? sp.get('view') : 'year';
  const m = sp.get('m') || t0.slice(0, 7), y = sp.get('y') || t0.slice(0, 4);
  const [page, setPage] = useState(1);
  const api = view === 'year' ? 'month' : view;
  const { data, error, reload } = useLoad(() => adminApi.revenue({ view: api, m, y }), [api, m, y]);
  const upd = (patch) => { setSp({ view, m, y, ...patch }); setPage(1); };
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const label = view === 'day' ? thMonth(m) : view === 'year' ? 'ปี ' + (+y + 543) : 'ทั้งหมด';
  const keyTxt = (k) => (view === 'day' ? `${WD[parse(k).getDay()]} ${thShort(k)}` : view === 'year' ? TM[+k.slice(5) - 1] + ' ' + (+y + 543) : 'ปี ' + (+k + 543));
  const plans = data?.plans || [];
  const items = data?.items || [];
  const pages = Math.max(1, Math.ceil(items.length / PAGE)), p = Math.min(page, pages);
  const mx = data ? Math.max(1, ...data.rows.map((x) => x.amount)) : 1;
  const fn = 'platform_revenue_' + (view === 'day' ? m : view === 'year' ? y : 'all');
  const csvSum = () => downloadCsv(fn + '_summary', [[view === 'day' ? 'วันที่' : view === 'year' ? 'เดือน' : 'ปี', 'จำนวนรายการ', 'ยอดก่อน VAT'], ...data.rows.map((x) => [view === 'day' ? x.key : keyTxt(x.key), x.count, x.amount]), ['รวม', items.length, data.total]]);
  const csvList = () => downloadCsv(fn + '_list', [['วันที่อนุมัติ', 'วันที่ส่งสลิป', 'ที่พัก', 'ลิงก์', 'แพ็กเกจ', 'ยอดก่อน VAT', 'VAT', 'ยอดโอน'], ...items.map((x) => [x.at, x.createdAt, x.tenant?.name || '', x.tenant?.slug || '', planName(x.planId, plans), x.amount, x.vat, Math.round((x.amount + x.vat) * 100) / 100])]);

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}><h1 className="ph1">รายได้</h1>
        {data && <div className="row" style={{ gap: 6 }}>
          <button className="btn sec" onClick={csvSum}>CSV สรุป · {label}</button>
          <button className="btn sec" disabled={!items.length} onClick={csvList}>CSV รายการ ({items.length})</button>
        </div>}
      </div>
      <PeriodNav value={{ view, d: t0, m, y }} onChange={upd} today={t0} views={[['day', 'รายวัน'], ['year', 'รายเดือน'], ['all', 'ทั้งหมด']]} />
      {view === 'day' && <p className="muted sm" style={{ marginTop: -8, marginBottom: 12 }}>แสดงรายวันของเดือนที่เลือก</p>}
      {!data ? <Loading /> : <>
        <div className="grid-s" style={{ marginBottom: 18 }}>
          <div className="card kpi"><span className="muted">รายได้ก่อน VAT · {label}</span><span className="v" style={{ color: 'var(--brand)' }}>{money(data.total)}</span><span className="muted sm">{items.length} รายการ</span></div>
          <div className="card kpi"><span className="muted">VAT ที่เก็บได้ · {label}</span><span className="v">{money2(data.vat)}</span></div>
          <div className="card kpi"><span className="muted">รายได้เดือนนี้</span><span className="v">{money(data.thisMonth)}</span></div>
          <div className="card kpi"><span className="muted">รายได้รวมทั้งหมด</span><span className="v">{money(data.totalAll)}</span></div>
          {data.byPlan.map((pl) => <div key={pl.id} className="card kpi"><span className="muted">{pl.name}</span><span className="v">{pl.count}</span><span className="muted sm">{money(pl.amount)}</span></div>)}
        </div>
        <div className="card stack" style={{ marginBottom: 18 }}>
          <h3>สรุป{view === 'day' ? 'รายวัน' : view === 'year' ? 'รายเดือน' : 'รายปี'} · {label}</h3>
          <div className={view === 'day' ? 'dbar' : 'mbar'}>
            {data.rows.map((x) => view === 'day' ? (
              <button key={x.key} type="button" className={x.key === t0 ? 'on' : ''} title={`${th(x.key)} · ${money(x.amount)}`}><span className="bb" style={{ height: x.amount ? Math.max(3, (x.amount / mx) * 80) : 2 }} /><span className="bl">{+x.key.slice(8)}</span></button>
            ) : (
              <a key={x.key} href="#" className={x.key === (view === 'year' ? t0.slice(0, 7) : t0.slice(0, 4)) ? 'on' : ''} title={money(x.amount)} onClick={(e) => { e.preventDefault(); if (view === 'year') upd({ view: 'day', m: x.key }); else upd({ view: 'year', y: x.key }); }}>
                <span className="bv">{x.amount ? money(x.amount) : '–'}</span><span className="bb" style={{ height: Math.max(3, (x.amount / mx) * 90) }} /><span className="bl">{view === 'year' ? TM[+x.key.slice(5) - 1] : +x.key + 543}</span>
              </a>
            ))}
          </div>
          <div className="tblw"><table className="tbl revtbl" style={{ minWidth: 420 }}>
            <thead><tr><th>{view === 'day' ? 'วันที่' : view === 'year' ? 'เดือน' : 'ปี'}</th><th>จำนวนรายการ</th><th>ยอดก่อน VAT</th></tr></thead>
            <tbody>
              {data.rows.map((x) => <tr key={x.key} className={x.amount ? '' : 'zero'}><td>{keyTxt(x.key)}</td><td>{x.count || '–'}</td><td>{x.amount ? money(x.amount) : '–'}</td></tr>)}
              <tr className="tot"><td>รวม</td><td>{items.length}</td><td>{money(data.total)}</td></tr>
            </tbody>
          </table></div>
        </div>
        <div className="card flat"><div style={{ padding: '12px 16px', borderBottom: '1px solid var(--line2)' }}><b>รายการชำระค่าแพ็กเกจ · {label}</b></div>
          <div className="tblw"><table className="tbl" style={{ minWidth: 560 }}>
            <thead><tr><th>วันที่อนุมัติ</th><th>ที่พัก</th><th>แพ็กเกจ</th><th>ก่อน VAT</th><th>VAT</th><th>ยอดโอน</th></tr></thead>
            <tbody>
              {items.slice((p - 1) * PAGE, p * PAGE).map((x) => <tr key={x.id}><td>{th(x.at)}</td><td>{x.tenant ? <Link to={'/admin/tenants/' + x.tenant.id}>{x.tenant.name}</Link> : '-'}</td><td>{planName(x.planId, plans)}</td><td>{money(x.amount)}</td><td>{x.vat ? money2(x.vat) : '–'}</td><td>{money2(x.amount + x.vat)}</td></tr>)}
              {!items.length && <tr><td colSpan={6} className="empty">ยังไม่มีรายได้ในช่วงนี้</td></tr>}
            </tbody>
          </table></div>
          <Pager page={p} pages={pages} total={items.length} pageSize={PAGE} onPage={(n) => setPage(Math.min(Math.max(1, n), pages))} />
        </div>
      </>}
    </>
  );
}

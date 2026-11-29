import { useState, type ReactNode } from 'react';
import type { DayPoint, Row } from './metrics';

/* Gráficos simples em HTML/CSS: série única, uma cor (primária), valores à direita e tooltip ao passar o mouse. */

export function StatTile({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string | undefined; tone?: 'good' | 'bad' | undefined }) {
  return (
    <div className={`rp-stat ${tone ?? ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function Panel({ title, subtitle, children, wide }: { title: string; subtitle?: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`rp-panel ${wide ? 'wide' : ''}`}>
      <header>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </header>
      {children}
    </section>
  );
}

/** Barras horizontais (ranking ou etapas). `total` mostra o percentual ao lado do valor. */
export function HBars({ rows, total, empty = 'Sem dados no período.' }: { rows: Row[]; total?: number; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.value > 0)) return <p className="rp-empty">{empty}</p>;
  return (
    <ul className="rp-hbars">
      {rows.map((r) => {
        const share = total ? ` · ${Math.round((r.value / Math.max(total, 1)) * 100)}%` : '';
        return (
          <li key={r.key} title={`${r.label}: ${r.value.toLocaleString('pt-BR')}${share}`}>
            <span className="rp-hbar-label">{r.label}</span>
            <span className="rp-hbar-track">
              <span className="rp-hbar-fill" style={{ width: `${(r.value / max) * 100}%` }} />
            </span>
            <span className="rp-hbar-value">
              {r.value.toLocaleString('pt-BR')}
              {share && <small>{share.replace(' · ', '')}</small>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Colunas por dia com tooltip (data + valor). */
export function DayColumns({ points, unit }: { points: DayPoint[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const total = points.reduce((a, p) => a + p.value, 0);
  if (!total) return <p className="rp-empty">Sem registros no período.</p>;
  const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  const tick = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);
  const h = hover !== null ? points[hover] : null;
  return (
    <div className="rp-cols-wrap">
      <div className="rp-cols-tip" aria-live="polite">
        {h ? <><b>{h.value.toLocaleString('pt-BR')}</b> {unit} · {fmt(h.date)}</> : <>Pico: <b>{max.toLocaleString('pt-BR')}</b> {unit}/dia · Total: <b>{total.toLocaleString('pt-BR')}</b></>}
      </div>
      <div className="rp-cols" role="img" aria-label={`${total} ${unit} no período, pico de ${max} por dia`} onMouseLeave={() => setHover(null)}>
        {points.map((p, i) => (
          <span key={p.date} className={`rp-col ${hover === i ? 'on' : ''}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1}>
            <span className="rp-col-fill" style={{ height: p.value ? `${Math.max(4, (p.value / max) * 100)}%` : '0' }} />
          </span>
        ))}
      </div>
      <div className="rp-cols-axis">
        {points.map((p, i) => (tick.has(i) ? <span key={p.date} style={{ left: `${((i + 0.5) / points.length) * 100}%` }}>{fmt(p.date)}</span> : null))}
      </div>
    </div>
  );
}

export function SimpleTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <p className="rp-empty">Sem dados no período.</p>;
  return (
    <div className="rp-table-wrap">
      <table className="rp-table">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

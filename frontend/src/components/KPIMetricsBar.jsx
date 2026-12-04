import React, { useState } from 'react';
import { BarChart3, AlertOctagon, Zap, ShieldCheck } from 'lucide-react';

function TiltKpiCard({ card }) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false });
  const Icon = card.badgeIcon;

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const ry = (x - 0.5) * 10;
    const rx = (0.5 - y) * 10;
    setTilt({ rx, ry, gx: x * 100, gy: y * 100, hovering: true });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false });
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateY(${tilt.hovering ? '-4px' : '0px'})`,
        transition: tilt.hovering ? 'transform 0.08s ease-out' : 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
        transformStyle: 'preserve-3d',
      }}
      className={`relative overflow-hidden rounded-2xl p-5 bg-gradient-to-b from-white to-slate-50/70 border border-slate-200/90 border-b-[4px] ${card.bottomBorder} shadow-[0_14px_28px_-10px_rgba(15,23,42,0.12),0_4px_8px_-2px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,1)] flex flex-col justify-between cursor-default`}
    >
      {/* Specular 3D Light Sheen */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: tilt.hovering ? 1 : 0,
          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0) 60%)`,
        }}
      />

      <div className="relative flex items-start justify-between gap-2" style={{ transform: 'translateZ(14px)' }}>
        <div className="min-w-0">
          <span className="text-[11px] font-extrabold tracking-wider uppercase block text-slate-500">
            {card.label}
          </span>
          <div className="text-2xl xl:text-3xl font-extrabold font-mono text-slate-900 mt-2 tracking-tight whitespace-nowrap">
            {card.value}
          </div>
        </div>
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 icon-3d ${card.iconBg}`}
          style={{ transform: 'translateZ(24px)' }}
        >
          <Icon className="w-5 h-5 text-white drop-shadow-xs" />
        </div>
      </div>

      <div className={`relative text-xs mt-4 flex items-center gap-1.5 ${card.trendColor}`} style={{ transform: 'translateZ(10px)' }}>
        <span className={`w-1.5 h-1.5 rounded-full ${card.dotColor}`} />
        <span>{card.trend}</span>
      </div>
    </div>
  );
}

export default function KPIMetricsBar({ summary = {} }) {
  const cards = [
    {
      label: 'TOTAL TRANSACTIONS',
      value: (summary.total_transactions || 46380).toLocaleString(),
      badgeIcon: BarChart3,
      iconBg: 'bg-gradient-to-br from-blue-500 to-blue-700',
      bottomBorder: 'border-b-blue-500',
      dotColor: 'bg-blue-500',
      trend: 'Across Bank A, B, C & D',
      trendColor: 'text-slate-600 font-semibold',
    },
    {
      label: 'FLAGGED ACCOUNTS',
      value: (summary.high_risk_count || 128).toLocaleString(),
      badgeIcon: AlertOctagon,
      iconBg: 'bg-gradient-to-br from-rose-500 to-rose-700',
      bottomBorder: 'border-b-rose-500',
      dotColor: 'bg-rose-500',
      trend: 'Requires analyst review',
      trendColor: 'text-rose-700 font-bold',
    },
    {
      label: 'AVG CHECK TIME',
      value: '11.4 ms',
      badgeIcon: Zap,
      iconBg: 'bg-gradient-to-br from-indigo-500 to-indigo-700',
      bottomBorder: 'border-b-indigo-500',
      dotColor: 'bg-indigo-500',
      trend: 'Real-time screening',
      trendColor: 'text-indigo-700 font-semibold',
    },
    {
      label: 'FUNDS PROTECTED',
      value: '₹3.42 Cr',
      badgeIcon: ShieldCheck,
      iconBg: 'bg-gradient-to-br from-emerald-500 to-emerald-700',
      bottomBorder: 'border-b-emerald-500',
      dotColor: 'bg-emerald-500',
      trend: 'Blocked before payout',
      trendColor: 'text-emerald-700 font-bold',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((c, idx) => (
        <TiltKpiCard key={idx} card={c} />
      ))}
    </div>
  );
}

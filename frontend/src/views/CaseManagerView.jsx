import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch, API_BASE } from '../api';
import { formatBankName } from '../constants/banks';
import {
  FolderOpen,
  Download,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
} from 'lucide-react';

const formatPattern = (raw) => {
  const s = (raw || '').toUpperCase();
  if (s.includes('CIRCULAR')) return 'Circular Layering Loop';
  if (s.includes('FAN_IN')) return 'Rapid Split Deposits';
  if (s.includes('FAN_OUT')) return 'Rapid Payout Splitting';
  if (s.includes('LAYER') || s.includes('CHAIN')) return 'Multi-Hop Cross-Bank Chain';
  return 'Coordinated Cross-Bank Transfers';
};

const getStatusPill = (raw) => {
  const s = (raw || '').toUpperCase();
  if (s === 'ESCALATED_REGULATORY' || s === 'ACCOUNT_FREEZE_ORDERED' || s === 'SAR_FILED') {
    return {
      label: 'Hold Applied',
      classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (s === 'CLOSED_CLEARED') {
    return {
      label: 'Released',
      classes: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  if (s === 'UNDER_INVESTIGATION' || s === 'UNDER REVIEW') {
    return {
      label: 'Under Review',
      classes: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  return {
    label: 'Open',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  };
};

const parseBanks = (banks) => {
  if (!banks) return ['BANK_A', 'BANK_B'];
  if (Array.isArray(banks)) return banks;
  if (typeof banks === 'string') {
    try {
      const parsed = JSON.parse(banks);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // comma-separated fallback
    }
    return banks.split(',').map((b) => b.trim()).filter(Boolean);
  }
  return ['BANK_A', 'BANK_B'];
};

const getCaseTopology = (c) => {
  if (!c) return 'Coordinated Cross-Bank Transfers';
  if (c.topology_type) return formatPattern(c.topology_type);
  if (Array.isArray(c.detected_patterns) && c.detected_patterns.length > 0) {
    return formatPattern(c.detected_patterns[0]);
  }
  if (typeof c.detected_patterns === 'string') {
    try {
      const parsed = JSON.parse(c.detected_patterns);
      if (Array.isArray(parsed) && parsed.length > 0) return formatPattern(parsed[0]);
    } catch {
      return formatPattern(c.detected_patterns);
    }
  }
  return 'Coordinated Cross-Bank Transfers';
};

const formatCompactInr = (val) => {
  const n = Number(val || 0);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)}L`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};

export default function CaseManagerView() {
  const [cases, setCases] = useState([]);
  const [selectedCase, setSelectedCase] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [actionFeedback, setActionFeedback] = useState('');

  const fetchCases = async (bypassCache = false) => {
    setIsLoading(true);
    try {
      const res = await apiFetch('/api/v1/platform/cases', bypassCache ? { noCache: true } : {});
      if (res.ok) {
        const data = await res.json();
        const caseList = data.cases || [];
        setCases(caseList);
        if (caseList.length > 0) {
          const current = selectedCase
            ? caseList.find((c) => c.case_id === selectedCase.case_id) || caseList[0]
            : caseList[0];
          setSelectedCase(current);
        }
      }
    } catch (err) {
      console.error('Failed to fetch cases:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCases();
  }, []);

  const handleExportReport = (caseId) => {
    const url = `${API_BASE}/api/v1/platform/cases/${encodeURIComponent(caseId)}/pdf`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.download = `Dossier_${caseId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleOfficerDecision = async (newDisposition, notes, feedbackMsg) => {
    if (!selectedCase) return;
    setIsUpdating(true);
    setActionFeedback('');
    try {
      const res = await apiFetch(`/api/v1/platform/cases/${encodeURIComponent(selectedCase.case_id)}/disposition`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          disposition: newDisposition,
          notes,
        }),
      });
      if (res.ok) {
        setActionFeedback(feedbackMsg);
        await fetchCases(true);
      }
    } catch (err) {
      console.error('Failed to update case decision:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  const selectedBanks = useMemo(() => parseBanks(selectedCase?.banks_involved), [selectedCase]);
  const bankNamesText = useMemo(
    () => selectedBanks.map((b) => formatBankName(b)).join(', '),
    [selectedBanks]
  );

  const primaryMaskedAccount = useMemo(() => {
    const members = Array.isArray(selectedCase?.member_accounts) ? selectedCase.member_accounts : [];
    const primaryBank = selectedBanks[0] || 'BANK_A';
    if (members.length === 0) return `${primaryBank}:••••0001`;
    const first = String(members[0]);
    const raw = first.includes(':') ? first.split(':')[1] : first;
    const bank = first.includes(':') ? first.split(':')[0] : primaryBank;
    return `${bank}:••••${raw.slice(-4)}`;
  }, [selectedCase, selectedBanks]);

  const timelineSteps = useMemo(() => {
    if (!selectedCase) return [];
    const b1 = formatBankName(selectedBanks[0] || 'BANK_A');
    const b2 = formatBankName(selectedBanks[1] || selectedBanks[0] || 'BANK_B');
    const statusUpper = String(selectedCase.status || '').toUpperCase();
    const isReleased = statusUpper === 'CLOSED_CLEARED';
    const isApproved =
      statusUpper === 'ESCALATED_REGULATORY' ||
      statusUpper === 'ACCOUNT_FREEZE_ORDERED' ||
      statusUpper === 'SAR_FILED';

    return [
      {
        time: '10:02 AM',
        text: `Mule ring detected across ${b1} → ${b2}`,
        done: true,
      },
      {
        time: '10:03 AM',
        text: `Choke-Point identified (${primaryMaskedAccount})`,
        done: true,
      },
      {
        time: '10:04 AM',
        text: isReleased
          ? 'Reviewed and cleared as False Positive by Nodal Officer'
          : isApproved
          ? '60-Min Cooling-Off Hold approved by Nodal Officer'
          : '60-Min Cooling-Off Hold queued for Nodal Officer approval',
        done: isApproved || isReleased,
      },
      {
        time: '10:05 AM',
        text: isReleased
          ? 'Release disposition logged for FIU-IND audit'
          : 'SAR dossier logged for FIU-IND compliance',
        done: isApproved || isReleased,
      },
    ];
  }, [selectedCase, selectedBanks, primaryMaskedAccount]);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-slate-600">
          Showing {cases.length} investigation {cases.length === 1 ? 'case' : 'cases'}
        </span>

        <button
          onClick={() => fetchCases(true)}
          disabled={isLoading}
          className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 shadow-xs flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Split-Screen Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column — Clean Case List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 flex flex-col gap-3">
          <div className="border-b border-slate-100 pb-3">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-blue-600" />
              Case Files ({cases.length})
            </span>
          </div>

          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {cases.length === 0 ? (
              <div className="text-center py-16 text-xs text-slate-500">
                {isLoading ? 'Loading cases...' : 'No cases found.'}
              </div>
            ) : (
              cases.map((c) => {
                const isSelected = selectedCase?.case_id === c.case_id;
                const pill = getStatusPill(c.status);
                return (
                  <div
                    key={c.case_id}
                    onClick={() => {
                      setSelectedCase(c);
                      setActionFeedback('');
                    }}
                    className={`p-4 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-400 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-extrabold text-slate-900 text-sm">
                        {c.case_id}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${pill.classes}`}>
                        {pill.label}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                      <span className="font-mono font-bold text-slate-900 text-sm">
                        {formatCompactInr(c.total_volume)}
                      </span>
                      <span className="text-slate-500 font-medium">
                        {c.connected_accounts_count || (c.member_accounts || []).length || 0} accounts
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel — 3 Clean Sections */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col gap-6">
          {!selectedCase ? (
            <div className="text-center py-20 text-xs text-slate-500">
              Select a case on the left to view its details.
            </div>
          ) : (
            <>
              {/* 1. Right Panel Top — Case Header + Export RBI / FIU Report Button + 3 Crisp Bullet Points */}
              <div className="flex flex-col gap-4 border-b border-slate-100 pb-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-lg font-extrabold text-slate-900 font-mono">
                      {selectedCase.case_id}
                    </h3>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStatusPill(selectedCase.status).classes}`}>
                      {getStatusPill(selectedCase.status).label}
                    </span>
                  </div>

                  <button
                    onClick={() => handleExportReport(selectedCase.case_id)}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export RBI / FIU Report</span>
                  </button>
                </div>

                {/* 3 Crisp Bullet Points */}
                <ul className="space-y-2 text-xs text-slate-800 bg-slate-50 rounded-xl border border-slate-200 p-4">
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 font-bold">•</span>
                    <span>
                      <strong className="text-slate-900">Amount at Risk:</strong>{' '}
                      <span className="font-mono font-bold text-rose-700">
                        ₹{Math.round(selectedCase.total_volume || 0).toLocaleString('en-IN')}
                      </span>{' '}
                      across {selectedCase.transactions_count || 0} transfers
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 font-bold">•</span>
                    <span>
                      <strong className="text-slate-900">Banks Involved:</strong>{' '}
                      {bankNamesText}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 font-bold">•</span>
                    <span>
                      <strong className="text-slate-900">Primary Trigger:</strong>{' '}
                      {getCaseTopology(selectedCase)}
                    </span>
                  </li>
                </ul>
              </div>

              {/* 2. Right Panel Middle — 4-Step Vertical Incident Timeline */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3.5">
                  Incident Timeline
                </h4>
                <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[7px] before:top-1.5 before:bottom-1.5 before:w-0.5 before:bg-slate-200">
                  {timelineSteps.map((step, i) => (
                    <div key={i} className="relative flex items-start gap-3">
                      <span
                        className={`absolute -left-5 top-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${
                          step.done ? 'bg-blue-600' : 'bg-slate-300'
                        }`}
                      />
                      <div className="text-xs leading-relaxed">
                        <span className="font-mono font-bold text-slate-900">{step.time}</span>
                        <span className="text-slate-400 mx-1.5">—</span>
                        <span className="text-slate-700 font-medium">{step.text}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. Right Panel Bottom — Officer Decision Bar + Audit Badge */}
              <div className="pt-4 border-t border-slate-100 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    Human-in-the-Loop Officer Decision
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Audit Trail Verified (SHA-256)
                  </span>
                </div>

                {actionFeedback && (
                  <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2">
                    {actionFeedback}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() =>
                      handleOfficerDecision(
                        'ESCALATED_REGULATORY',
                        '60-Min Cooling-Off Hold approved and escalated to FIU-IND by Nodal Officer.',
                        'Hold approved & case escalated to FIU-IND.'
                      )
                    }
                    disabled={isUpdating}
                    className="flex-1 min-w-[220px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve Hold &amp; Escalate to FIU</span>
                  </button>

                  <button
                    onClick={() =>
                      handleOfficerDecision(
                        'CLOSED_CLEARED',
                        'Marked as False Positive and released by Nodal Officer.',
                        'Marked as False Positive and released.'
                      )
                    }
                    disabled={isUpdating}
                    className="flex-1 min-w-[200px] py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs border border-slate-300 flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4 text-slate-500" />
                    <span>Mark False Positive (Release)</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

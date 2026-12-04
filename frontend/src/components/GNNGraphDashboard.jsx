import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';
import { apiFetch } from '../api';
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import MuleNode, { ROLE_LABELS } from './MuleNode';
import {
  Network,
  Filter,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Layers,
  Box,
} from 'lucide-react';

const BankNetwork3D = lazy(() => import('./BankNetwork3D'));

const nodeTypes = {
  muleNode: MuleNode,
};

function getBankKey(node) {
  const raw = (node.bank || node.id || '').toUpperCase();
  if (raw.includes('_B') || raw.includes(':B') || raw.endsWith('BANK_B') || raw.includes('BANK B')) return 'BANK_B';
  if (raw.includes('_C') || raw.includes(':C') || raw.endsWith('BANK_C') || raw.includes('BANK C')) return 'BANK_C';
  if (raw.includes('_D') || raw.includes(':D') || raw.endsWith('BANK_D') || raw.includes('BANK D')) return 'BANK_D';
  return 'BANK_A';
}

// 4-Bank Interconnected Layout Generator with balanced quadrant spacing & zero line-crossings
function layoutEcosystemNodes(nodes, layoutMode = 'quadrant') {
  if (layoutMode === 'flow') {
    // Left-to-right pass-through pipeline across Bank A -> Bank B -> Bank C -> Bank D
    const pos = {};
    const bankOrder = ['BANK_A', 'BANK_B', 'BANK_C', 'BANK_D'];
    const bankBuckets = { BANK_A: [], BANK_B: [], BANK_C: [], BANK_D: [] };
    nodes.forEach((n) => {
      const bKey = getBankKey(n);
      bankBuckets[bKey].push(n);
    });
    bankOrder.forEach((bKey, colIdx) => {
      bankBuckets[bKey].forEach((n, rowIdx) => {
        pos[n.id] = {
          x: 60 + colIdx * 270,
          y: 100 + rowIdx * 170,
        };
      });
    });
    return pos;
  }

  // Unified 4-Quadrant Institutional Ecosystem:
  // Bank A (Top-Left: 60, 70)       ────────►   Bank B (Top-Right: 680, 70)
  //         ▲                                             │
  //         │                                             ▼
  // Bank D (Bottom-Left: 60, 390)    ◄────────   Bank C (Bottom-Right: 680, 390)
  const pos = {};
  const buckets = { BANK_A: [], BANK_B: [], BANK_C: [], BANK_D: [] };
  nodes.forEach((n) => {
    const bKey = getBankKey(n);
    buckets[bKey].push(n);
  });

  // Top-Left: Bank A (Retail Clearing Hub)
  buckets.BANK_A.forEach((n, i) => {
    pos[n.id] = { x: 60, y: 70 + i * 140 };
  });

  // Top-Right: Bank B (Corporate Treasury Core)
  buckets.BANK_B.forEach((n, i) => {
    pos[n.id] = { x: 680, y: 70 + i * 140 };
  });

  // Bottom-Right: Bank C (Regional Cooperative Society)
  buckets.BANK_C.forEach((n, i) => {
    pos[n.id] = { x: 680, y: 390 + i * 140 };
  });

  // Bottom-Left: Bank D (Wealth & Remittance Gateway)
  buckets.BANK_D.forEach((n, i) => {
    pos[n.id] = { x: 60, y: 390 + i * 140 };
  });

  return pos;
}

const INITIAL_ECOSYSTEM_NODES = [
  { id: 'BANK_A:A101', account_code: 'A101', label: 'A101 (Bank A)', masked_id: 'BANK_A:••••A101', bank: 'BANK_A', role: 'Laundering Originator & Return Node', pattern_type: 'CIRCULAR_LOOP', is_mule: 1, tier: 0, strategic_score: 0.142, outbound_volume: 50000.0 },
  { id: 'BANK_A:A102', account_code: 'A102', label: 'A102 (Bank A)', masked_id: 'BANK_A:••••A102', bank: 'BANK_A', role: 'Dispersion Distributor Account', pattern_type: 'FAN_OUT_DISPERSION', is_mule: 1, tier: 0, strategic_score: 0.131, outbound_volume: 35000.0 },
  { id: 'BANK_B:B205', account_code: 'B205', label: 'B205 (Bank B)', masked_id: 'BANK_B:••••B205', bank: 'BANK_B', role: 'Inter-Bank Transit Conduit', pattern_type: 'CIRCULAR_LOOP', is_mule: 1, tier: 1, strategic_score: 0.142, outbound_volume: 48000.0 },
  { id: 'BANK_B:B201', account_code: 'B201', label: 'B201 (Bank B)', masked_id: 'BANK_B:••••B201', bank: 'BANK_B', role: 'Smurfing Feeder Account', pattern_type: 'FAN_IN_SMURFING', is_mule: 1, tier: 1, strategic_score: 0.07, outbound_volume: 48500.0 },
  { id: 'BANK_C:C310', account_code: 'C310', label: 'C310 (Bank C)', masked_id: 'BANK_C:••••C310', bank: 'BANK_C', role: 'Cooperative Settlement Bridge', pattern_type: 'CIRCULAR_LOOP', is_mule: 1, tier: 2, strategic_score: 0.142, outbound_volume: 46000.0 },
  { id: 'BANK_C:C301', account_code: 'C301', label: 'C301 (Bank C)', masked_id: 'BANK_C:••••C301', bank: 'BANK_C', role: 'Central Mule Collector & Aggregator', pattern_type: 'FAN_IN_SMURFING', is_mule: 1, tier: 2, strategic_score: 0.131, outbound_volume: 28000.0 },
  { id: 'BANK_D:D410', account_code: 'D410', label: 'D410 (Bank D)', masked_id: 'BANK_D:••••D410', bank: 'BANK_D', role: 'Wealth Remittance Relay Node', pattern_type: 'CIRCULAR_LOOP', is_mule: 1, tier: 3, strategic_score: 0.142, outbound_volume: 44000.0 },
  { id: 'BANK_D:D401', account_code: 'D401', label: 'D401 (Bank D)', masked_id: 'BANK_D:••••D401', bank: 'BANK_D', role: 'Cash-Out Exit Mule Account', pattern_type: 'FAN_OUT_DISPERSION', is_mule: 1, tier: 3, strategic_score: 0.04, outbound_volume: 0 },
];

const INITIAL_ECOSYSTEM_EDGES = [
  { id: 'BANK_A:A101->BANK_B:B205', source: 'BANK_A:A101', target: 'BANK_B:B205', amount: 50000.0, transaction_id: 'TXN_HYB_001', is_cross_bank: true, sender_bank: 'BANK_A', receiver_bank: 'BANK_B', is_suspicious: 1, pattern_type: 'CIRCULAR_LOOP' },
  { id: 'BANK_A:A102->BANK_D:D401', source: 'BANK_A:A102', target: 'BANK_D:D401', amount: 35000.0, transaction_id: 'TXN_HYB_006', is_cross_bank: true, sender_bank: 'BANK_A', receiver_bank: 'BANK_D', is_suspicious: 1, pattern_type: 'FAN_OUT_DISPERSION' },
  { id: 'BANK_B:B205->BANK_C:C310', source: 'BANK_B:B205', target: 'BANK_C:C310', amount: 48000.0, transaction_id: 'TXN_HYB_002', is_cross_bank: true, sender_bank: 'BANK_B', receiver_bank: 'BANK_C', is_suspicious: 1, pattern_type: 'CIRCULAR_LOOP' },
  { id: 'BANK_B:B201->BANK_C:C301', source: 'BANK_B:B201', target: 'BANK_C:C301', amount: 48500.0, transaction_id: 'TXN_HYB_005', is_cross_bank: true, sender_bank: 'BANK_B', receiver_bank: 'BANK_C', is_suspicious: 1, pattern_type: 'FAN_IN_SMURFING' },
  { id: 'BANK_C:C310->BANK_D:D410', source: 'BANK_C:C310', target: 'BANK_D:D410', amount: 46000.0, transaction_id: 'TXN_HYB_003', is_cross_bank: true, sender_bank: 'BANK_C', receiver_bank: 'BANK_D', is_suspicious: 1, pattern_type: 'CIRCULAR_LOOP' },
  { id: 'BANK_C:C301->BANK_A:A102', source: 'BANK_C:C301', target: 'BANK_A:A102', amount: 28000.0, transaction_id: 'TXN_HYB_007', is_cross_bank: true, sender_bank: 'BANK_C', receiver_bank: 'BANK_A', is_suspicious: 0, pattern_type: 'INTERBANK_CLEARING' },
  { id: 'BANK_D:D410->BANK_A:A101', source: 'BANK_D:D410', target: 'BANK_A:A101', amount: 44000.0, transaction_id: 'TXN_HYB_004', is_cross_bank: true, sender_bank: 'BANK_D', receiver_bank: 'BANK_A', is_suspicious: 1, pattern_type: 'CIRCULAR_LOOP' },
];

export default function GNNGraphDashboard({ onFilterAccount = () => {} }) {
  const [nodes, setNodes] = useState(INITIAL_ECOSYSTEM_NODES);
  const [edges, setEdges] = useState(INITIAL_ECOSYSTEM_EDGES);
  const [gnnPredictions, setGnnPredictions] = useState({});
  const [selectedNodeId, setSelectedNodeId] = useState('BANK_A:A101');
  const [topologyInfo, setTopologyInfo] = useState(null);
  const [bankFilter, setBankFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('3d'); // '3d' | '2d'
  const [layoutMode, setLayoutMode] = useState('quadrant'); // 'quadrant' | 'flow'
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const fetchGraphData = async (bypassCache = false) => {
    setIsLoading(true);
    try {
      const opts = bypassCache ? { noCache: true } : {};
      // Fetch topology independently
      apiFetch('/api/v1/interception/topology?topology_type=HYBRID', opts)
        .then((r) => (r.ok ? r.json() : null))
        .then((topData) => {
          if (topData && topData.nodes && topData.nodes.length > 0) {
            setNodes(topData.nodes);
            setEdges(topData.edges || []);
            setTopologyInfo(topData);
            setSelectedNodeId(topData.nodes[0].id);
          }
        })
        .catch((e) => console.warn('Topology fetch fallback:', e));

      // Fetch GNN predictions overlay independently
      apiFetch('/api/v1/gnn/predictions/accounts?limit=60', opts)
        .then((r) => (r.ok ? r.json() : null))
        .then((gnnData) => {
          if (gnnData && gnnData.predictions) {
            const map = {};
            gnnData.predictions.forEach((p) => {
              map[p.account_id] = p;
            });
            setGnnPredictions(map);
          }
        })
        .catch((e) => console.warn('GNN prediction fetch fallback:', e));
    } catch (err) {
      console.warn('GNN dashboard graph load fallback (using initialized store):', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGraphData();
  }, []);

  const displayNodes = nodes && nodes.length > 0 ? nodes : INITIAL_ECOSYSTEM_NODES;
  const displayEdges = edges && edges.length > 0 ? edges : INITIAL_ECOSYSTEM_EDGES;

  // Compute positions
  const nodePositions = useMemo(() => {
    return layoutEcosystemNodes(displayNodes, layoutMode);
  }, [displayNodes, layoutMode]);

  // Convert to ReactFlow nodes with active highlighting
  const flowNodes = useMemo(() => {
    return displayNodes.map((node) => {
      const gnnInfo = gnnPredictions[node.id] || {};
      const gnnScore =
        gnnInfo.gnn_score !== undefined
          ? gnnInfo.gnn_score
          : node.is_mule
          ? 0.94
          : 0.08;
      const isTarget = node.id === selectedNodeId;
      const pos = nodePositions[node.id] || { x: 100, y: 100 };

      // Highlight checking
      const nodeBank = (node.bank || node.id.split(':')[0] || '').toUpperCase();
      const matchesBank = bankFilter === 'ALL' || nodeBank.includes(bankFilter.toUpperCase());
      const isDimmed = !matchesBank;

      return {
        id: node.id,
        type: 'muleNode',
        position: pos,
        data: {
          ...node,
          gnnScore,
          isTarget,
          isIntercepted: false,
          isNeutralized: false,
          isDimmed,
        },
        style: {
          opacity: isDimmed ? 0.22 : 1.0,
          transition: 'all 0.3s ease',
        },
        selected: node.id === selectedNodeId,
      };
    });
  }, [displayNodes, nodePositions, selectedNodeId, gnnPredictions, bankFilter]);

  // Convert to ReactFlow edges
  const flowEdges = useMemo(() => {
    return displayEdges.map((e) => {
      const isCirc = (e.pattern_type || '').includes('CIRCULAR');
      const isFanIn = (e.pattern_type || '').includes('FAN_IN');
      const isFanOut = (e.pattern_type || '').includes('FAN_OUT');
      const isTransit =
        (e.pattern_type || '').includes('TRANSIT') ||
        (e.pattern_type || '').includes('CHAIN') ||
        (e.pattern_type || '').includes('LAYERED');
      const isSuspicious = e.is_suspicious === 1 || isCirc || isFanIn || isFanOut || isTransit;

      // Color coding per topology
      let strokeColor = '#64748b'; // default legitimate
      if (isCirc) strokeColor = '#f43f5e'; // glowing red
      else if (isFanIn) strokeColor = '#a855f7'; // violet
      else if (isFanOut) strokeColor = '#f59e0b'; // amber
      else if (isTransit) strokeColor = '#06b6d4'; // cyan
      else if (e.is_cross_bank) strokeColor = '#10b981'; // emerald interbank clearing

      let isDimmed = false;
      if (bankFilter !== 'ALL') {
        const sBank = (e.sender_bank || '').toUpperCase();
        const rBank = (e.receiver_bank || '').toUpperCase();
        if (!sBank.includes(bankFilter) && !rBank.includes(bankFilter)) {
          isDimmed = true;
        }
      }

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'smoothstep',
        pathOptions: { borderRadius: 16 },
        animated: isSuspicious,
        style: {
          stroke: strokeColor,
          strokeWidth: isSuspicious ? 2.5 : 1.5,
          opacity: isDimmed ? 0.12 : 0.95,
          strokeDasharray: isSuspicious ? undefined : '5 4',
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 15,
          height: 15,
        },
        label: isDimmed ? undefined : `₹${(e.amount || 0).toLocaleString()}`,
        labelStyle: { fill: '#0f172a', fontWeight: 800, fontSize: 10 },
        labelBgStyle: {
          fill: '#ffffff',
          fillOpacity: 0.98,
          stroke: strokeColor,
          strokeWidth: 1.5,
          rx: 6,
          ry: 6,
        },
      };
    });
  }, [edges, bankFilter]);

  const selectedNode = useMemo(() => {
    return nodes.find((n) => n.id === selectedNodeId);
  }, [nodes, selectedNodeId]);

  const selectedGNN = useMemo(() => {
    return selectedNodeId ? gnnPredictions[selectedNodeId] : null;
  }, [selectedNodeId, gnnPredictions]);

  return (
    <div className="panel-3d rounded-2xl overflow-hidden flex flex-col transition-all bg-white">
      {/* Top Banner Toolbar */}
      <div className="p-4 bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center icon-3d text-white shrink-0">
            <Network className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-base text-slate-900 tracking-tight">
                Cross-Bank Money Flow Map
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                4 Banks Connected
              </span>
            </div>
            <div className="text-xs text-slate-600 font-medium mt-0.5">
              Click any account card to inspect its activity or filter the transactions table below.
            </div>
          </div>
        </div>

        {/* Toolbar Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* 3D / 2D View Switch */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            <button
              onClick={() => setViewMode('3d')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                viewMode === '3d'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-white'
              }`}
            >
              <Box className="w-3.5 h-3.5" />
              <span>3D View</span>
            </button>
            <button
              onClick={() => setViewMode('2d')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                viewMode === '2d'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>2D Map</span>
            </button>
          </div>

          {/* Bank Quick Filter */}
          <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            {['ALL', 'BANK_A', 'BANK_B', 'BANK_C', 'BANK_D'].map((b) => (
              <button
                key={b}
                onClick={() => setBankFilter(b)}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  bankFilter === b
                    ? 'bg-blue-600 text-white font-extrabold shadow-xs'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {b === 'ALL' ? 'All Banks' : b.replace('BANK_', 'Bank ')}
              </button>
            ))}
          </div>

          {/* Layout Mode Toggle (2D only) */}
          {viewMode === '2d' && (
            <button
              onClick={() => setLayoutMode(layoutMode === 'quadrant' ? 'flow' : 'quadrant')}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold border border-slate-200 flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
              title="Switch map layout"
            >
              <Layers className="w-4 h-4 text-blue-600" />
              <span>{layoutMode === 'quadrant' ? 'By Bank (4 Corners)' : 'Step-by-Step Flow'}</span>
            </button>
          )}

          <button
            onClick={() => fetchGraphData(true)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-colors shadow-xs"
            title="Refresh map"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition-colors shadow-xs"
            title={isCollapsed ? 'Expand map' : 'Collapse map'}
          >
            {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Clean Dedicated Legend Bar (never overlaps graph headers) */}
      {!isCollapsed && (
        <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-3 font-semibold">
            <span className="text-slate-500 font-bold">Banks:</span>
            <span className="flex items-center gap-1.5 text-cyan-800">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-500" /> Bank A
            </span>
            <span className="flex items-center gap-1.5 text-emerald-800">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Bank B
            </span>
            <span className="flex items-center gap-1.5 text-purple-800">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500" /> Bank C
            </span>
            <span className="flex items-center gap-1.5 text-amber-800">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Bank D
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-semibold">
            <span className="text-slate-500 font-bold">Transfer Type:</span>
            <span className="flex items-center gap-1.5 text-rose-700">
              <span className="w-3.5 h-1 bg-rose-500 rounded" /> Money Loop
            </span>
            <span className="flex items-center gap-1.5 text-purple-700">
              <span className="w-3.5 h-1 bg-purple-500 rounded" /> Split Deposits
            </span>
            <span className="flex items-center gap-1.5 text-emerald-700">
              <span className="w-3.5 h-1 bg-emerald-500 rounded" /> Normal Transfer
            </span>
          </div>
        </div>
      )}

      {/* Collapsible Canvas Body */}
      {!isCollapsed && (
        <div className="relative w-full h-[580px] bg-[#f8fafc]">
          {viewMode === '3d' ? (
            <Suspense
              fallback={
                <div className="h-[580px] flex items-center justify-center text-xs font-semibold text-slate-500">
                  Loading 3D Network...
                </div>
              }
            >
              <BankNetwork3D
                nodes={displayNodes}
                edges={displayEdges}
                bankFilter={bankFilter}
                selectedNodeId={selectedNodeId}
                onSelectNode={(id) => setSelectedNodeId(id)}
              />
            </Suspense>
          ) : (
            <>
              {/* Institutional Quadrant Overlays (Clockwise 4-Bank Topology: A -> B -> C -> D -> A) */}
              {layoutMode === 'quadrant' && (
                <div className="absolute inset-0 pointer-events-none grid grid-cols-2 grid-rows-2 p-5 gap-6">
                  {/* Top-Left: Bank A */}
                  <div className="border-2 border-dashed border-cyan-300 bg-cyan-50/40 rounded-2xl p-3 flex flex-col justify-start">
                    <div className="inline-flex items-center gap-2 w-fit px-3 py-1 rounded-xl bg-white border border-cyan-200 shadow-xs">
                      <span className="w-2.5 h-2.5 rounded-full bg-cyan-500" />
                      <span className="text-xs font-bold text-cyan-950">
                        Bank A · Retail
                      </span>
                    </div>
                  </div>

                  {/* Top-Right: Bank B */}
                  <div className="border-2 border-dashed border-emerald-300 bg-emerald-50/40 rounded-2xl p-3 flex flex-col justify-start items-end">
                    <div className="inline-flex items-center gap-2 w-fit px-3 py-1 rounded-xl bg-white border border-emerald-200 shadow-xs">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      <span className="text-xs font-bold text-emerald-950">
                        Bank B · Business
                      </span>
                    </div>
                  </div>

                  {/* Bottom-Left: Bank D */}
                  <div className="border-2 border-dashed border-amber-300 bg-amber-50/40 rounded-2xl p-3 flex flex-col justify-end">
                    <div className="inline-flex items-center gap-2 w-fit px-3 py-1 rounded-xl bg-white border border-amber-200 shadow-xs">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                      <span className="text-xs font-bold text-amber-950">
                        Bank D · Remittance
                      </span>
                    </div>
                  </div>

                  {/* Bottom-Right: Bank C */}
                  <div className="border-2 border-dashed border-purple-300 bg-purple-50/40 rounded-2xl p-3 flex flex-col justify-end items-end">
                    <div className="inline-flex items-center gap-2 w-fit px-3 py-1 rounded-xl bg-white border border-purple-200 shadow-xs">
                      <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                      <span className="text-xs font-bold text-purple-950">
                        Bank C · Co-op
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <ReactFlow
                nodes={flowNodes}
                edges={flowEdges}
                nodeTypes={nodeTypes}
                onNodeClick={(_, node) => setSelectedNodeId(node.id)}
                fitView
                fitViewOptions={{ padding: 0.16 }}
                minZoom={0.25}
                maxZoom={1.6}
                proOptions={{ hideAttribution: true }}
                className="bg-[#f8fafc]"
              >
                <Background color="#cbd5e1" gap={24} size={1.2} />
                <Controls className="!bg-white !border !border-slate-300 !text-slate-800 !fill-slate-800 !rounded-xl !overflow-hidden !shadow-md" />
              </ReactFlow>
            </>
          )}

          {/* Selected Node Floating Inspector Drawer */}
          {selectedNode && (
            <div className="card-3d absolute bottom-4 left-4 z-20 bg-white/95 backdrop-blur-xl rounded-2xl p-4 max-w-sm flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0" />
                  <span className="font-mono text-base font-extrabold text-slate-900">
                    {selectedNode.account_code || selectedNode.id}
                  </span>
                  <span className="text-xs text-slate-500 font-mono font-semibold">
                    ({selectedNode.masked_id})
                  </span>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold border shadow-xs ${
                    selectedNode.is_mule
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  Risk: {((selectedGNN?.gnn_score || (selectedNode.is_mule ? 0.94 : 0.08)) * 100).toFixed(0)}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block text-[11px] font-bold">Bank</span>
                  <span className="font-extrabold text-slate-900 text-sm mt-0.5 block">
                    {(selectedNode.bank || 'BANK_A').replace('BANK_', 'Bank ')}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block text-[11px] font-bold">Activity</span>
                  <span className="font-bold text-slate-800 block text-xs mt-0.5 leading-snug">
                    {ROLE_LABELS[selectedNode.role] || selectedNode.role || 'Transfer account'}
                  </span>
                </div>
              </div>

              <div className="pt-1">
                <button
                  onClick={() => onFilterAccount(selectedNode.account_code || selectedNode.id)}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/25 transition-all"
                >
                  <Filter className="w-4 h-4" />
                  <span>Show Transactions for This Account</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

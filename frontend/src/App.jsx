import React, { useState, useEffect, Suspense, lazy } from 'react';
import { apiFetch } from './api';
import Sidebar from './components/Sidebar';
import KPIMetricsBar from './components/KPIMetricsBar';
import MonitoringView from './views/MonitoringView';
import { formatBankName } from './constants/banks';
import { AlertTriangle, ArrowRight } from 'lucide-react';

const CaseManagerView = lazy(() => import('./views/CaseManagerView'));
const AdvancedAnalyticsView = lazy(() => import('./views/AdvancedAnalyticsView'));
const MuleRingCanvas = lazy(() => import('./components/MuleRingCanvas'));
const InterceptionSimulator = lazy(() => import('./components/InterceptionSimulator'));
const GNNIntelligenceView = lazy(() => import('./views/GNNIntelligenceView'));

function ViewLoader() {
  return (
    <div className="flex flex-col items-center justify-center p-12 bg-white rounded-2xl border border-slate-200">
      <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-3" />
      <span className="text-xs font-medium text-slate-500">Loading...</span>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [summary, setSummary] = useState({
    total_transactions: 0,
    suspicious_transactions: 0,
    bank_wise_monitoring: [],
  });

  // Topology State for Hold Tester Tab (focused 6-10 node ring)
  const [rings, setRings] = useState([]);
  const [activeRingId, setActiveRingId] = useState('');
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [bottlenecks, setBottlenecks] = useState([]);
  const [chokePointId, setChokePointId] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedTargetNode, setSelectedTargetNode] = useState(null);
  const [simulationResult, setSimulationResult] = useState(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isPostDisruption, setIsPostDisruption] = useState(false);

  const loadRingTopology = async (ringId, preserveTarget = false, preferredTarget = null) => {
    try {
      let url = `/api/v1/interception/topology?ring_id=${encodeURIComponent(ringId || '')}&mode=ring&max_nodes=8`;
      if (preferredTarget) {
        url += `&target_node=${encodeURIComponent(preferredTarget)}`;
      }
      const topRes = await apiFetch(url);
      if (topRes && topRes.ok) {
        const data = await topRes.json();
        setNodes(data.nodes || []);
        setEdges(data.edges || []);
        setBottlenecks(data.bottlenecks || []);
        if (data.ring_id) setActiveRingId(data.ring_id);
        const topChoke = data.choke_point_id || data.bottlenecks?.[0]?.node_id || data.nodes?.[0]?.id || null;
        setChokePointId(topChoke);
        if (!preserveTarget && topChoke) {
          setSelectedTargetNode(topChoke);
          setSelectedNodeId(topChoke);
        }
        setSimulationResult(null);
        setIsPostDisruption(false);
      }
    } catch (err) {
      console.warn('Failed to load focused ring topology:', err);
    }
  };

  // Fetch initial data in parallel
  useEffect(() => {
    const fetchInit = async () => {
      try {
        const [ringsRes, sumRes] = await Promise.all([
          apiFetch('/api/v1/interception/rings'),
          apiFetch('/api/v1/dashboard/summary?mode=federated'),
        ]);

        if (ringsRes && ringsRes.ok) {
          const ringsData = await ringsRes.json();
          const list = (ringsData.rings || []).sort(
            (a, b) => (b.mule_count >= 3 ? 1 : 0) - (a.mule_count >= 3 ? 1 : 0)
          );
          setRings(list);
          if (list.length > 0) {
            setActiveRingId(list[0].ring_id);
            loadRingTopology(list[0].ring_id);
          }
        }

        if (sumRes && sumRes.ok) {
          const sumData = await sumRes.json();
          setSummary(sumData);
        }
      } catch (err) {
        console.warn('Backend connection fallback:', err);
      }
    };

    fetchInit();
  }, []);

  const handleRunSimulation = async ({ strategyKey, strategy_key, delayMinutes, delay_minutes, target_account_id, target_node }) => {
    setIsSimulating(true);
    try {
      const target = target_account_id || target_node || selectedTargetNode || chokePointId || bottlenecks[0]?.node_id;
      if (!target) {
        setIsSimulating(false);
        return;
      }
      const strat = strategyKey || strategy_key || 'COOLING_OFF_DELAY';
      const delay = delayMinutes !== undefined ? delayMinutes : (delay_minutes !== undefined ? delay_minutes : 60);
      const res = await apiFetch('/api/v1/interception/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ring_id: activeRingId || 'CANDIDATE_RING_01',
          target_node: target,
          strategy_key: strat,
          delay_minutes: delay,
          officer_id: 'ANALYST-01',
          max_nodes: 8,
        }),
      });

      if (res.ok) {
        const result = await res.json();
        setSimulationResult(result);
        setIsPostDisruption(true);
      }
    } catch (err) {
      console.error('Simulation error:', err);
    } finally {
      setIsSimulating(false);
    }
  };

  const handleJumpToHoldTester = (accountNodeId) => {
    if (accountNodeId) {
      setSelectedNodeId(accountNodeId);
      setSelectedTargetNode(accountNodeId);
      setSimulationResult(null);
      setIsPostDisruption(false);
      loadRingTopology('', true, accountNodeId);
    }
    setActiveTab('interception');
  };

  const getPageMeta = () => {
    switch (activeTab) {
      case 'dashboard':
        return {
          title: 'Fraud Monitoring Dashboard',
          subtitle: 'RBIH dataset summary, active mule ring flow, and top flagged transfers.',
        };
      case 'gnn':
        return {
          title: 'Flagged Accounts',
          subtitle: 'Inspect flagged RBIH accounts, plain-English banking reasons, and simulate holds.',
        };
      case 'interception':
        return {
          title: 'Hold & Block Tester',
          subtitle: 'Test placing a temporary hold on a key account to stop linked transfers.',
        };
      case 'cases':
        return {
          title: 'Case Files',
          subtitle: 'Manage open investigation files, review checklists, and export PDFs.',
        };
      case 'analytics':
        return {
          title: 'Bank Analytics',
          subtitle: 'Compare transaction counts, fraud rates, and transfer volumes across banks.',
        };
      default:
        return {
          title: 'Fraud Monitoring Dashboard',
          subtitle: 'Overview of transactions, money flow across banks, and flagged activity.',
        };
    }
  };

  const pageMeta = getPageMeta();

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-slate-800 flex font-['Plus_Jakarta_Sans',sans-serif]">
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto h-screen bg-[#f4f6f9]">
        {/* Header Bar */}
        <header className="px-8 pt-7 pb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {pageMeta.title}
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-1">
              {pageMeta.subtitle}
            </p>
          </div>
        </header>

        {/* Content Body */}
        <main className="px-8 pb-10 flex-1 flex flex-col gap-6 max-w-[1400px] w-full">
          {activeTab === 'dashboard' && (() => {
            const chokeNode = nodes.find((n) => n.id === chokePointId) || bottlenecks[0];
            const inEdge = edges.find((e) => e.target === chokePointId && e.is_cross_bank) || edges.find((e) => e.target === chokePointId) || edges[0];
            const outEdge = edges.find((e) => e.source === chokePointId && e.is_cross_bank) || edges.find((e) => e.source === chokePointId) || edges[edges.length - 1];
            const fromBank = formatBankName(inEdge?.sender_bank || chokeNode?.bank || 'BANK_A');
            const toBank = formatBankName(outEdge?.receiver_bank || 'BANK_B');
            const flowAmt = edges.reduce((sum, e) => sum + Number(e.amount || 0), 0);
            const maskedChoke = chokeNode?.masked_id || (chokePointId ? `${chokePointId.split(':')[0]}:••••${chokePointId.slice(-4)}` : null);
            const targetId = chokeNode?.id || chokeNode?.node_id || chokePointId;

            if (!maskedChoke) return null;

            return (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs sm:text-sm text-rose-950 font-semibold">
                  <span className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </span>
                  <span>
                    <strong className="font-extrabold">Live Cross-Bank Alert:</strong>{' '}
                    ₹{Math.round(flowAmt).toLocaleString('en-IN')} moving from{' '}
                    <span className="font-bold">{fromBank}</span> to{' '}
                    <span className="font-bold">{toBank}</span> via Choke-Point{' '}
                    <span className="font-mono font-extrabold text-rose-700">{maskedChoke}</span>
                  </span>
                </div>
                <button
                  onClick={() => handleJumpToHoldTester(targetId)}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <span>Review in Hold Tester</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })()}

          {activeTab === 'dashboard' && <KPIMetricsBar summary={summary} />}

          <div>
            <Suspense fallback={<ViewLoader />}>
              {activeTab === 'dashboard' && <MonitoringView onJumpToHoldTester={handleJumpToHoldTester} />}
              {activeTab === 'gnn' && <GNNIntelligenceView onJumpToHoldTester={handleJumpToHoldTester} />}
              {activeTab === 'cases' && <CaseManagerView />}
              {activeTab === 'analytics' && <AdvancedAnalyticsView />}
              {activeTab === 'interception' && (
                <div className="flex flex-col gap-6">
                  <MuleRingCanvas
                    rings={rings}
                    activeRingId={activeRingId}
                    onChangeRing={(rid) => {
                      setActiveRingId(rid);
                      loadRingTopology(rid, false);
                    }}
                    nodesData={nodes}
                    edgesData={edges}
                    chokePointId={chokePointId}
                    selectedNodeId={selectedNodeId}
                    onSelectNode={(id) => {
                      setSelectedNodeId(id);
                      setSelectedTargetNode(id);
                      setSimulationResult(null);
                      setIsPostDisruption(false);
                    }}
                    targetNodeId={selectedTargetNode}
                    neutralizedNodes={simulationResult?.downstream_nodes_list || []}
                    severedEdges={simulationResult?.severed_edges || []}
                    isPostDisruption={isPostDisruption}
                  />
                  <InterceptionSimulator
                    nodes={nodes}
                    bottlenecks={bottlenecks}
                    selectedTargetNode={selectedTargetNode}
                    onSelectTargetNode={setSelectedTargetNode}
                    onRunSimulation={handleRunSimulation}
                    simulationResult={simulationResult}
                    isLoading={isSimulating}
                  />
                </div>
              )}
            </Suspense>
          </div>
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-200/80 py-4 px-8 text-xs text-slate-500 bg-white mt-auto">
          <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-slate-600">RingTrace AI · RBIH FIH26 Cross-Bank Fraud Monitor</span>
            <span className="text-slate-400">Sahyadri National Bank · Meridian Bank · Unnati SFB · Deccan Urban Co-op · Swift Payments Bank</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

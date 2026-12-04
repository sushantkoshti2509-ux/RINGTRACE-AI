import React, { useState, useEffect, Suspense, lazy } from 'react';
import { apiFetch } from './api';
import Sidebar from './components/Sidebar';
import KPIMetricsBar from './components/KPIMetricsBar';
import MonitoringView from './views/MonitoringView';

const AlertsView = lazy(() => import('./views/AlertsView'));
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
    total_transactions: 46380,
    high_risk_count: 128,
  });

  // Topology State for Hold Tester Tab
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [bottlenecks, setBottlenecks] = useState([]);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedTargetNode, setSelectedTargetNode] = useState(null);
  const [simulationResult, setSimulationResult] = useState(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isPostDisruption, setIsPostDisruption] = useState(false);

  // Fetch initial data in parallel
  useEffect(() => {
    const fetchInit = async () => {
      try {
        const [topRes, sumRes] = await Promise.all([
          apiFetch('/api/v1/interception/topology'),
          apiFetch('/api/v1/dashboard/summary?mode=federated'),
        ]);

        if (topRes && topRes.ok) {
          const data = await topRes.json();
          setNodes(data.nodes || []);
          setEdges(data.edges || []);
          setBottlenecks(data.bottlenecks || []);
          if (data.bottlenecks?.length > 0) {
            setSelectedTargetNode(data.bottlenecks[0].node_id);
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
      const target = target_account_id || target_node || selectedTargetNode || (bottlenecks[0]?.node_id) || 'BANK_A:BANK_MULE_00001';
      const strat = strategyKey || strategy_key || 'COOLING_OFF_DELAY';
      const delay = delayMinutes !== undefined ? delayMinutes : (delay_minutes !== undefined ? delay_minutes : 60);
      const res = await apiFetch('/api/v1/interception/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ring_id: 'RING_001',
          target_node: target,
          strategy_key: strat,
          delay_minutes: delay,
          officer_id: 'ANALYST-01',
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

  const getPageMeta = () => {
    switch (activeTab) {
      case 'dashboard':
        return {
          title: 'Fraud Monitoring Dashboard',
          subtitle: 'Overview of transactions, money flow across banks, and flagged activity.',
        };
      case 'gnn':
        return {
          title: 'Flagged Accounts & Transfers',
          subtitle: 'Inspect accounts, transfers, and linked groups marked as high risk.',
        };
      case 'interception':
        return {
          title: 'Hold & Block Tester',
          subtitle: 'Test placing a temporary hold on a key account to stop linked transfers.',
        };
      case 'alerts':
        return {
          title: 'Alerts Queue',
          subtitle: 'Review flagged alerts and update their review status.',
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
          {activeTab === 'dashboard' && <KPIMetricsBar summary={summary} />}

          <div>
            <Suspense fallback={<ViewLoader />}>
              {activeTab === 'dashboard' && <MonitoringView />}
              {activeTab === 'gnn' && <GNNIntelligenceView />}
              {activeTab === 'alerts' && <AlertsView />}
              {activeTab === 'cases' && <CaseManagerView />}
              {activeTab === 'analytics' && <AdvancedAnalyticsView />}
              {activeTab === 'interception' && (
                <div className="flex flex-col gap-6">
                  <MuleRingCanvas
                    nodesData={nodes}
                    edgesData={edges}
                    selectedNodeId={selectedNodeId}
                    onSelectNode={(id) => {
                      setSelectedNodeId(id);
                      setSelectedTargetNode(id);
                    }}
                    targetNodeId={selectedTargetNode}
                    neutralizedNodes={simulationResult?.downstream_nodes_list || []}
                    severedEdges={simulationResult?.severed_edges || []}
                    isPostDisruption={isPostDisruption}
                    onToggleDisruption={setIsPostDisruption}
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
            <span className="font-medium text-slate-600">RingTrace — Multi-Bank Fraud Monitor</span>
            <span className="text-slate-400">Bank A · Bank B · Bank C · Bank D</span>
          </div>
        </footer>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Printer } from 'lucide-react';
import { FUTURE_CLUSTER_TARIFFS } from '../simulation/mpTariff';
import type { OptimisationParams, OptimisationResult, TariffProfile } from '../simulation/types';

interface Props {
  activeTariff: TariffProfile;
  onSelectTariff: (t: TariffProfile) => void;
  optimisation: OptimisationResult;
  optParams: OptimisationParams;
}

const EXPANSION_CAPABILITIES = [
  {
    title: '01. Industrial Park & Shared Renewable Pooling',
    phase: 'Planned Expansion · Phase 2',
    summary:
      'Group captive open-access solar & wind wheeling across Pithampur Sector III MSME clusters (5–25 MW shared feeders) with automated energy accounting.',
  },
  {
    title: '02. Distributed Battery Storage & EV Fleet Corridors',
    phase: 'Planned Expansion · Phase 2',
    summary:
      'Coordinate multi-site LFP storage banks and heavy commercial EV logistics depots along the Indore–Dewas–Pithampur industrial freight corridor.',
  },
  {
    title: '03. Multi-Factory Microgrid Coordination',
    phase: 'Planned Expansion · Phase 3',
    summary:
      'Peer-to-peer local feeder balancing across adjacent foundries, heat-treatment units, and machining sheds during feeder maintenance or peak surges.',
  },
  {
    title: '04. Virtual Power Plant (VPP) & DISCOM Demand Response',
    phase: 'Planned Expansion · Phase 3',
    summary:
      'Aggregate flexible industrial load (furnaces, compressors, BESS) into 10+ MW dispatchable blocks for MPPKVVCL / POSOCO grid frequency & peak-flexibility events.',
  },
];

export function FutureGridView({ activeTariff, onSelectTariff, optimisation, optParams }: Props) {
  const [clusterFactories, setClusterFactories] = useState<number>(10);

  // MSME CapEx & Payback Model (India 2026 industrial benchmark: Solar ₹42k/kWp, LFP BESS ₹18k/kWh)
  const solarCapexInr = optParams.solarCapacityKwp * 42000;
  const bessCapexInr = optParams.bessCapacityKwh * 18000;
  const totalCapexInr = solarCapexInr + bessCapexInr;
  const annualCctsCarbonInr = Math.round(optimisation.co2AvoidedMonthlyTonnes * 12 * 1200); // ₹1,200/tCO2 CCTS estimate
  const totalAnnualBenefitInr = Math.max(1, optimisation.annualSavingsInr + annualCctsCarbonInr);
  const simplePaybackYears = Number((totalCapexInr / totalAnnualBenefitInr).toFixed(1));
  const fiveYearNetRoiPct = Math.round(
    ((totalAnnualBenefitInr * 5 - totalCapexInr) / Math.max(1, totalCapexInr)) * 100,
  );

  // 2036 VPP Cluster Aggregation
  const clusterSolarMw = Number(((optParams.solarCapacityKwp * clusterFactories) / 1000).toFixed(2));
  const clusterBessMwh = Number(((optParams.bessCapacityKwh * clusterFactories) / 1000).toFixed(2));
  const clusterDispatchMw = Number(((optParams.bessMaxPowerKw * clusterFactories) / 1000).toFixed(2));
  const clusterAnnualSavingsCr = Number(((totalAnnualBenefitInr * clusterFactories) / 1e7).toFixed(2));
  const clusterCo2TonnesYr = Math.round(optimisation.co2AvoidedMonthlyTonnes * 12 * clusterFactories);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="font-display text-xl font-semibold text-slate-900">
          Multi-State Tariff Architecture &amp; Future Grid Expansion
        </h2>
        <p className="mt-0.5 text-sm text-slate-600">
          Verified operational order configured for Indore–Pithampur (Madhya Pradesh). Maharashtra, Gujarat, Tamil Nadu &amp; West Bengal are unverified architectural planning blueprints.
        </p>
      </div>

      {/* Multi-State Tariff Profile Selector */}
      <div>
        <h3 className="font-display text-sm font-semibold text-slate-900">
          State &amp; DISCOM Tariff Profiles (5 Industrial Corridors)
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {FUTURE_CLUSTER_TARIFFS.map((profile) => {
            const selected = activeTariff.id === profile.id;
            const isVerified = profile.verificationStatus === 'Verified Official Order';
            return (
              <button
                key={profile.id}
                type="button"
                data-testid={`tariff-card-${profile.id}`}
                onClick={() => onSelectTariff(profile)}
                className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                  selected
                    ? 'border-[#0B1526] bg-[#0B1526] text-white'
                    : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide">
                    <span
                      className={
                        selected
                          ? isVerified
                            ? 'text-[#4ADE80]'
                            : 'text-amber-300'
                          : isVerified
                            ? 'text-[#15803D]'
                            : 'text-[#B45309]'
                      }
                    >
                      {profile.verificationStatus}
                    </span>
                  </div>
                  <div className="mt-1 font-display text-base font-semibold">{profile.state}</div>
                  <div className={`mt-0.5 text-xs ${selected ? 'text-slate-300' : 'text-slate-600'}`}>
                    {profile.clusterName}
                  </div>
                </div>

                <div
                  className={`mt-4 border-t pt-3 font-mono text-[11px] tabular-nums ${
                    selected ? 'border-slate-700 text-slate-200' : 'border-slate-100 text-slate-700'
                  }`}
                >
                  <div>
                    {profile.discom} · {profile.voltageLevelKv} kV
                  </div>
                  <div className="mt-1">
                    Energy ₹{profile.energyRateUpTo50LfInr.toFixed(2)} / ₹{profile.energyRateAbove50LfInr.toFixed(2)} · MD ₹
                    {profile.demandChargePerKvaInr}/kVA
                  </div>
                  <div className={`mt-1 font-sans text-[10px] ${selected ? 'text-slate-400' : 'text-slate-500'}`}>
                    {profile.validityPeriod}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Planned Future-Ready Architecture Roadmap */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              National MSME Energy Infrastructure Roadmap
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Architectural capabilities designed for phased deployment — clearly distinguished from verified pilot tariff orders.
            </p>
          </div>
          <span className="font-mono text-xs font-medium text-slate-500">
            Architecture Blueprint · Non-Operational
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {EXPANSION_CAPABILITIES.map((cap) => (
            <div key={cap.title} className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="text-xs font-medium text-slate-500">{cap.phase}</div>
              <div className="mt-1 font-display text-sm font-semibold text-slate-900">{cap.title}</div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{cap.summary}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 2036 VPP Cluster Scaling & MSME Unit Economics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                MSME Unit Economics &amp; Payback Dossier
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Single-plant CapEx vs MPERC tariff savings + India CCTS carbon credit upside.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1526] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 print:hidden"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Executive Dossier</span>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Total CapEx</div>
              <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
                ₹{(totalCapexInr / 1e5).toFixed(1)} L
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                {optParams.solarCapacityKwp} kWp + {optParams.bessCapacityKwh} kWh
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Annual Benefit</div>
              <div className="mt-1 font-mono text-sm font-bold text-[#15803D] tabular-nums">
                ₹{(totalAnnualBenefitInr / 1e5).toFixed(1)} L/yr
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                Incl. ₹{(annualCctsCarbonInr / 1e5).toFixed(2)} L CCTS
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Simple Payback</div>
              <div className="mt-1 font-mono text-sm font-bold text-[#2563EB] tabular-nums">
                {simplePaybackYears} yrs
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">26 op. days/mo</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">5-Yr Net ROI</div>
              <div className="mt-1 font-mono text-sm font-bold text-[#15803D] tabular-nums">
                {fiveYearNetRoiPct}%
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">Unlevered</div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                2036 Industrial Cluster VPP Simulator
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Scale across {activeTariff.clusterName} MSMEs for DISCOM Demand Response pooling.
              </p>
            </div>
            <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-[#15803D]">
              {clusterFactories} {clusterFactories === 1 ? 'Factory' : 'Factories'}
            </span>
          </div>

          <div className="mt-3">
            <label htmlFor="vpp-cluster-slider" className="sr-only">
              Number of MSME factories in VPP cluster
            </label>
            <input
              id="vpp-cluster-slider"
              type="range"
              min={1}
              max={25}
              value={clusterFactories}
              onChange={(e) => setClusterFactories(Number(e.target.value))}
              className="w-full accent-[#15803D]"
            />
            <div className="flex justify-between font-mono text-[10px] text-slate-500">
              <span>1 MSME (Pilot)</span>
              <span>10 MSMEs (Feeder)</span>
              <span>25 MSMEs (Sector VPP)</span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Pooled Solar</div>
              <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {clusterSolarMw} MWp
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Pooled BESS</div>
              <div className="mt-1 font-mono text-sm font-bold text-[#2563EB] tabular-nums">
                {clusterBessMwh} MWh
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">VPP Dispatch</div>
              <div className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums">
                {clusterDispatchMw} MW
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">Cluster Savings</div>
              <div className="mt-1 font-mono text-sm font-bold text-[#15803D] tabular-nums">
                ₹{clusterAnnualSavingsCr} Cr/yr
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                -{clusterCo2TonnesYr.toLocaleString('en-IN')} tCO₂/yr
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  getTechnicianChirpStackSource,
  getTechnicianCandidates,
  getLatestTechnicianIngestionTrace,
  getTechnicianPipelineSummary,
  getTechnicianRuleCatalog,
  getLatestTechnicianTestCampaign,
  getTechnicianTestCampaigns,
  getTechnicianTwins,
  getTechnicianTwinSummary,
  getTechnicianValidationSummary,
  getTechnicianValidationTraces,
} from "../../api/technician";

const initialData = {
  summary: null,
  validationSummary: null,
  ruleCatalog: null,
  ingestionTrace: null,
  traces: [],
  candidates: [],
  twins: [],
  twinSummary: null,
  sourceHealth: null,
  testCampaigns: [],
  latestTestCampaign: null,
  isLive: false,
  loading: true,
};

async function loadTechnicianData() {
  const [summary, validationSummary, ruleCatalog, ingestionTrace, traces, candidates, twins, twinSummary, sourceHealth, testCampaigns, latestTestCampaign] = await Promise.all([
    getTechnicianPipelineSummary().catch(() => null),
    getTechnicianValidationSummary().catch(() => null),
    getTechnicianRuleCatalog().catch(() => null),
    getLatestTechnicianIngestionTrace().catch(() => null),
    getTechnicianValidationTraces(100, 24).catch(() => null),
    getTechnicianCandidates().catch(() => null),
    getTechnicianTwins().catch(() => null),
    getTechnicianTwinSummary().catch(() => null),
    getTechnicianChirpStackSource().catch(() => null),
    getTechnicianTestCampaigns().catch(() => null),
    getLatestTechnicianTestCampaign().catch(() => null),
  ]);
  const isLive = Boolean(summary || validationSummary || ruleCatalog || ingestionTrace || traces || candidates || twins || twinSummary || sourceHealth || testCampaigns || latestTestCampaign);
  return {
    summary,
    validationSummary,
    ruleCatalog,
    ingestionTrace,
    traces: traces || [],
    candidates: candidates || [],
    twins: twins || [],
    twinSummary,
    sourceHealth,
    testCampaigns: testCampaigns || [],
    latestTestCampaign,
    isLive,
    loading: false,
  };
}

export default function useTechnicianData() {
  const [data, setData] = useState(initialData);
  const refresh = useCallback(async () => {
    setData(await loadTechnicianData());
  }, []);

  useEffect(() => {
    let active = true;
    loadTechnicianData().then((nextData) => {
      if (active) setData(nextData);
    });
    return () => { active = false; };
  }, []);

  return { ...data, refresh };
}

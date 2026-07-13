import { useCallback, useEffect, useState } from "react";
import {
  getTechnicianCandidates,
  getTechnicianPipelineSummary,
  getTechnicianTwins,
  getTechnicianValidationTraces,
} from "../../api/technician";

const initialData = {
  summary: null,
  traces: [],
  candidates: [],
  twins: [],
  isLive: false,
};

export default function useTechnicianData() {
  const [data, setData] = useState(initialData);
  const refresh = useCallback(async () => {
    try {
      const [summary, traces, candidates, twins] = await Promise.all([
        getTechnicianPipelineSummary(),
        getTechnicianValidationTraces(),
        getTechnicianCandidates(),
        getTechnicianTwins(),
      ]);
      setData({ summary, traces, candidates, twins, isLive: true });
    } catch {
      // Keep the educational fallback state during an offline demonstration.
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      getTechnicianPipelineSummary(),
      getTechnicianValidationTraces(),
      getTechnicianCandidates(),
      getTechnicianTwins(),
    ]).then(([summary, traces, candidates, twins]) => {
      if (active) setData({ summary, traces, candidates, twins, isLive: true });
    }).catch(() => {
      // The technical cockpit remains usable before the API receives data.
    });
    return () => { active = false; };
  }, []);

  return { ...data, refresh };
}

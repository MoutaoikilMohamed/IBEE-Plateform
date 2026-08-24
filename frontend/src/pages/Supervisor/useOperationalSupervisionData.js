import { useCallback, useEffect, useState } from "react";
import { getOperationalDashboard } from "../../api/operationalSupervision";

const EMPTY_DATA = {
  summary: null,
  sources: [],
  contracts: [],
  profiles: [],
  policies: [],
  twins: [],
  events: [],
  incidents: [],
  decisions: [],
  loading: true,
  error: null,
};

export default function useOperationalSupervisionData() {
  const [data, setData] = useState(EMPTY_DATA);
  const refresh = useCallback(async () => {
    setData((current) => ({ ...current, loading: true, error: null }));
    try {
      const payload = await getOperationalDashboard();
      setData({ ...EMPTY_DATA, ...payload, loading: false, error: null });
    } catch (error) {
      setData((current) => ({ ...current, loading: false, error }));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const timer = window.setInterval(refresh, 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);
  return { ...data, refresh };
}

import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useHives }   from './useHives'
import { getHiveLatest, getHiveEffectiveThresholds } from '../api/hives'
import { measurementAlertStatus } from './useHiveThresholds'

const FIFTEEN_SECONDS = 15 * 1000
const FIFTEEN_MIN = 15 * 60 * 1000

export function useDashboardStats() {
  const { data: hives = [], isLoading, isError } = useHives()

  // â”€â”€ Fetch latest measurement for every hive in parallel â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const latestResults = useQueries({
    queries: hives.map(h => ({
      queryKey       : ['hive-latest', h.id],
      queryFn        : () => getHiveLatest(h.id),
      staleTime      : FIFTEEN_SECONDS,
      refetchInterval: FIFTEEN_SECONDS,
      enabled        : !!h.id,
    })),
  })

  // â”€â”€ Fetch effective thresholds for every hive in parallel â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const thresholdResults = useQueries({
    queries: hives.map(h => ({
      queryKey : ['hive-thresholds', h.id],
      queryFn  : () => getHiveEffectiveThresholds(h.id),
      staleTime: FIFTEEN_MIN,
      enabled  : !!h.id,
    })),
  })

  // â”€â”€ Compute stats once all data is available â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const stats = useMemo(() => {
    const totalHives    = hives.length
    const openHivesList = []
    let alertCount  = 0
    let secureCount = 0
    let totalWithData = 0

    hives.forEach((hive, i) => {
      const latest     = latestResults[i]?.data
      const thresholds = thresholdResults[i]?.data

      if (!latest) return
      totalWithData++

      const status = measurementAlertStatus(latest, thresholds)
      if (status === 'urgente' || status === 'attention') alertCount++

      if (!latest.door_open) {
        secureCount++
      } else {
        openHivesList.push(hive)
      }
    })

    return {
      totalHives,
      totalWithData,
      alertCount,
      secureCount,
      doorOpenCount: openHivesList.length,
      openHives    : openHivesList,
      hasUrgent    : alertCount > 0,
    }
  }, [hives, latestResults, thresholdResults])

  return { isLoading, isError, ...stats }
}
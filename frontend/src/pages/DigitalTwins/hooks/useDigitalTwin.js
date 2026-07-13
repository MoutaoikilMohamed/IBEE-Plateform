import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getDigitalTwin } from '../../../api/digitalTwins'
import { useHiveList } from '../../../hooks/useHives'

export function useDigitalTwin() {
  const { apiculteurId, hiveId } = useParams()
  const numericApiculteurId = Number(apiculteurId)
  const routeHiveId = hiveId ? Number(hiveId) : null

  const { data: hives = [], isLoading: hivesLoading } = useHiveList(numericApiculteurId)
  const selectedHiveId = routeHiveId ?? hives[0]?.id

  const twinQuery = useQuery({
    queryKey: ['digital-twin', selectedHiveId],
    queryFn: () => getDigitalTwin(selectedHiveId),
    enabled: !!selectedHiveId,
    refetchInterval: 15_000,
    staleTime: 10_000,
  })

  return useMemo(() => ({
    apiculteurId: numericApiculteurId,
    hives,
    selectedHiveId,
    isLoading: hivesLoading || twinQuery.isLoading,
    isError: twinQuery.isError,
    twin: twinQuery.data,
  }), [numericApiculteurId, hives, selectedHiveId, hivesLoading, twinQuery.isLoading, twinQuery.isError, twinQuery.data])
}

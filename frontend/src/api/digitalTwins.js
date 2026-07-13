import {
  getHive,
  getHiveHistory,
  getHiveLatest,
  getHiveStats,
  getHiveEffectiveThresholds,
} from './hives'

export async function getDigitalTwin(hiveId) {
  const [hive, latest, stats, thresholds, history] = await Promise.allSettled([
    getHive(hiveId),
    getHiveLatest(hiveId),
    getHiveStats(hiveId),
    getHiveEffectiveThresholds(hiveId),
    getHiveHistory(hiveId, 80),
  ])

  const value = (result, fallback = null) =>
    result.status === 'fulfilled' ? result.value : fallback

  return {
    hive: value(hive),
    latest: value(latest),
    stats: value(stats),
    thresholds: value(thresholds),
    history: value(history, []),
  }
}

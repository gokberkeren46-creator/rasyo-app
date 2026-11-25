import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  fetchDailySnapshotsFromSupabase,
  upsertDailySnapshotToSupabase,
} from '../lib/supabase';
import { DailyBalanceSnapshot, SupabaseConfig } from '../types/finance';

const LOCAL_SNAPSHOTS_KEY = 'rasyo_daily_balance_snapshots_v1';

function sortSnapshotsDesc(list: DailyBalanceSnapshot[]): DailyBalanceSnapshot[] {
  return [...list].sort((a, b) => b.snapshotDate.localeCompare(a.snapshotDate));
}

function mergeSnapshots(
  localList: DailyBalanceSnapshot[],
  remoteList: DailyBalanceSnapshot[]
): DailyBalanceSnapshot[] {
  const map = new Map<string, DailyBalanceSnapshot>();
  for (const s of localList) {
    map.set(s.snapshotDate, s);
  }
  for (const s of remoteList) {
    const existing = map.get(s.snapshotDate);
    if (!existing || s.takenAt >= existing.takenAt) {
      map.set(s.snapshotDate, s);
    }
  }
  return sortSnapshotsDesc(Array.from(map.values())).slice(0, 180);
}

export async function loadLocalSnapshots(): Promise<DailyBalanceSnapshot[]> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortSnapshotsDesc(parsed as DailyBalanceSnapshot[]);
  } catch {
    return [];
  }
}

export async function saveLocalSnapshots(list: DailyBalanceSnapshot[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCAL_SNAPSHOTS_KEY, JSON.stringify(sortSnapshotsDesc(list).slice(0, 180)));
  } catch {
    // Ignore storage errors
  }
}

export async function loadAllDailySnapshots(
  config: SupabaseConfig | null,
  userId: string | null
): Promise<DailyBalanceSnapshot[]> {
  const local = await loadLocalSnapshots();
  if (!config || !userId) return local;
  try {
    const remote = await fetchDailySnapshotsFromSupabase(config, userId);
    const merged = mergeSnapshots(local, remote);
    await saveLocalSnapshots(merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveDailySnapshotEverywhere(
  config: SupabaseConfig | null,
  userId: string | null,
  snapshot: DailyBalanceSnapshot
): Promise<{ snapshots: DailyBalanceSnapshot[]; syncedToCloud: boolean }> {
  const local = await loadLocalSnapshots();
  const nextLocal = mergeSnapshots(local, [snapshot]);
  await saveLocalSnapshots(nextLocal);

  if (!config || !userId) {
    return { snapshots: nextLocal, syncedToCloud: false };
  }

  try {
    await upsertDailySnapshotToSupabase(config, userId, snapshot);
    return { snapshots: nextLocal, syncedToCloud: true };
  } catch {
    return { snapshots: nextLocal, syncedToCloud: false };
  }
}

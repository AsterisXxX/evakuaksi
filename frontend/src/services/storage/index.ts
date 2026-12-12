export {
  localStorageAdapter,
  createLocalStorageAdapter,
  LocalPersistenceError,
  PLAN_STORAGE_KEY,
} from './localStorageAdapter'

export {
  isPreparednessPlan,
} from './validators'

export type {
  LocalStorageAdapter,
  PreparednessPlan,
} from '@evakuaksi/contracts'

export {
  HAZARD_SNAPSHOT_KEY,
  hazardSnapshotStorage,
  createHazardSnapshotStorage,
  isHazardSnapshot,
  asHistoricalSnapshot,
  getMatchingReport,
} from './hazardSnapshot'

export type {
  HazardSnapshot,
} from './hazardSnapshot'

export {
  hazardState,
  createHazardState,
  useHazardState,
  selectEngineHazards,
} from './hazardState'

export type {
  HazardState,
} from './hazardState'

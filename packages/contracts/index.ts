/**
 * EvakuAksi internal contract v0.1
 * Source: Notion Technical Contracts
 * Internal types are not MAGMA upstream schemas.
 */

export type ISODateTime = string;

export type HazardKind =
  | 'volcano'
  | 'earthquake'
  | 'tsunami'
  | 'ground_movement';

export type Coordinates = {
  lat: number;
  lng: number;
};

export type Source = {
  provider: 'MAGMA Indonesia, PVMBG';
  endpoint: string;
  retrievedAt: ISODateTime;
  publishedAt: ISODateTime | null;
};

export type ApiError = {
  code:
    | 'INVALID_INPUT'
    | 'NOT_FOUND'
    | 'UPSTREAM_UNAVAILABLE'
    | 'RATE_LIMITED'
    | 'INTERNAL_ERROR';
  message: string;
  retryAfterSeconds?: number;
};

export type Envelope<T> =
  | {
      status: 'fresh' | 'stale';
      data: T;
      source: Source;
      expiresAt: ISODateTime;
      error: null;
    }
  | {
      status: 'unavailable';
      data: null;
      source: null;
      expiresAt: null;
      error: ApiError;
    };

export type HazardEntry = {
  kind: HazardKind;
  coverage: 'identified' | 'not_identified' | 'unknown';
  officialClassification: string | null;
  officialObjectName: string | null;
  volcanoCode: string | null;
};

export type HazardContext = {
  location: Coordinates;
  province: string | null;
  city: string | null;
  hazards: HazardEntry[];
};

export type VolcanoSummary = {
  code: string;
  name: string;
  officialStatus: string | null;
};

export type OfficialDisasterReport = {
  volcanoCode: string;
  noticeNumber: string | null;
  volcanoName: string;
  officialStatus: string | null;
  officialRecommendation: string | null;
  publishedAt: ISODateTime | null;
  revisionKey: string;
};

export type HistoricalEvent = {
  id: string;
  kind: HazardKind;
  occurredAt: ISODateTime | null;
  title: string;
  officialDescription: string | null;
};

export type FamilyProfile = {
  elderly: boolean;
  children: boolean;
  mobilityAssistance: boolean;
  pets: boolean;
};

export type RuleSource = {
  title: string;
  url: string;
  version: string;
};

export type ChecklistItem = {
  id: string;
  title: string;
  reason: string;
  sources: RuleSource[];
  state: 'pending' | 'done' | 'review';
  hazard: HazardKind | null;
};

export type EmergencyContact = {
  id: string;
  label: string;
  phone: string;
};

export type PreparednessPlan = {
  id: string;
  schemaVersion: 1;
  location: Coordinates | null;
  family: FamilyProfile;
  checklist: ChecklistItem[];
  meetingPoint: string;
  contacts: EmergencyContact[];
  observedRevisionKey: string | null;
  reviewedRevisionKey: string | null;
  reviewedAt: ISODateTime | null;
  reviewRequired: boolean;
  updatedAt: ISODateTime;
};

export type EngineInput = {
  context: Envelope<HazardContext>;
  report: Envelope<OfficialDisasterReport> | null;
  family: FamilyProfile;
  previousPlan: PreparednessPlan | null;
};

export type EngineOutput = {
  checklist: ChecklistItem[];
  observedRevisionKey: string | null;
  reviewRequired: boolean;
};

export type ScenarioChoice = {
  id: string;
  text: string;
  feedback: string;
  nextNodeId: string | null;
  correct: boolean;
};

export type Scenario = {
  id: string;
  title: string;
  kind: HazardKind;
  fictional: true;
  entryNodeId: string;
  sources: RuleSource[];
  nodes: {
    id: string;
    prompt: string;
    choices: ScenarioChoice[];
  }[];
};

export interface LocalStorageAdapter {
  getPlan(): Promise<PreparednessPlan | null>;
  savePlan(plan: PreparednessPlan): Promise<void>;
  clearPersonalData(): Promise<void>;
}

export interface MagmaClient {
  location(
    coords: Coordinates
  ): Promise<Envelope<HazardContext>>;

  volcanoes(): Promise<Envelope<VolcanoSummary[]>>;

  activity(
    code: string
  ): Promise<Envelope<OfficialDisasterReport>>;
}

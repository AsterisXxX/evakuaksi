import { readFileSync } from 'node:fs';

import type {
  Coordinates,
  Envelope,
  HazardContext,
  HazardKind,
  MagmaClient,
  OfficialDisasterReport,
  VolcanoSummary
} from '@evakuaksi/contracts';

import { unavailable } from '../middleware/errors.js';

export type FixtureRevision = 'v1' | 'v2';

const fixtureDirectory = new URL(
  '../../../fixtures/',
  import.meta.url
);

function readFixture<T>(name: string): Envelope<T> {
  return JSON.parse(
    readFileSync(
      new URL(name, fixtureDirectory),
      'utf8'
    )
  ) as Envelope<T>;
}

const hazardKinds: HazardKind[] = [
  'volcano',
  'earthquake',
  'tsunami',
  'ground_movement'
];

export class FixtureMagmaClient implements MagmaClient {
  constructor(
    private readonly revision: FixtureRevision = 'v1'
  ) {}

  async location(
    coords: Coordinates
  ): Promise<Envelope<HazardContext>> {
    const fixture =
      readFixture<HazardContext>('location.json');

    if (fixture.status === 'unavailable') {
      return fixture;
    }

    const matchesFixture =
      coords.lat === fixture.data.location.lat &&
      coords.lng === fixture.data.location.lng;

    if (matchesFixture) {
      return fixture;
    }

    return {
      ...fixture,
      data: {
        location: coords,
        province: null,
        city: null,
        hazards: hazardKinds.map(kind => ({
          kind,
          coverage: 'unknown',
          officialClassification: null,
          officialObjectName: null,
          volcanoCode: null
        }))
      }
    };
  }

  async volcanoes():
    Promise<Envelope<VolcanoSummary[]>> {
    return readFixture<VolcanoSummary[]>(
      'volcanoes.json'
    );
  }

  async activity(
    code: string
  ): Promise<Envelope<OfficialDisasterReport>> {
    if (code !== 'DEMO') {
      return unavailable(
        'NOT_FOUND',
        'Volcano code was not found'
      );
    }

    const filename =
      this.revision === 'v2'
        ? 'report-v2.json'
        : 'report-v1.json';

    return readFixture<OfficialDisasterReport>(
      filename
    );
  }
}

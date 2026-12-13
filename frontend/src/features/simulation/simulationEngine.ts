import type {
  Scenario,
  ScenarioChoice,
} from '@evakuaksi/contracts'

export type SimulationState = {
  scenarioId: string
  nodeId: string | null
  history: {
    nodeId: string
    choiceId: string
    correct: boolean
  }[]
}

export function startSimulation(
  scenario: Scenario,
): SimulationState {
  return {
    scenarioId: scenario.id,
    nodeId: scenario.entryNodeId,
    history: [],
  }
}

export function getCurrentNode(
  scenario: Scenario,
  state: SimulationState,
): Scenario['nodes'][number] | null {
  if (scenario.id !== state.scenarioId) {
    throw new Error('Scenario mismatch')
  }

  if (state.nodeId === null) return null

  const node = scenario.nodes.find(
    item => item.id === state.nodeId,
  )

  if (!node) {
    throw new Error('Invalid simulation node')
  }

  return node
}

export function resolveChoice(
  scenario: Scenario,
  state: SimulationState,
  choiceId: string,
): {
  choice: ScenarioChoice
  next: SimulationState
} {
  const node = getCurrentNode(scenario, state)

  if (!node) {
    throw new Error('Simulation already completed')
  }

  const choice = node.choices.find(
    item => item.id === choiceId,
  )

  if (!choice) {
    throw new Error('Invalid simulation choice')
  }

  if (
    choice.nextNodeId !== null &&
    !scenario.nodes.some(
      item => item.id === choice.nextNodeId,
    )
  ) {
    throw new Error('Invalid simulation transition')
  }

  return {
    choice,
    next: {
      ...state,
      nodeId: choice.nextNodeId,
      history: [
        ...state.history,
        {
          nodeId: node.id,
          choiceId: choice.id,
          correct: choice.correct,
        },
      ],
    },
  }
}

export function getSimulationSummary(
  state: SimulationState,
) {
  const primaryDecisions = state.history.filter(
    item => !item.nodeId.endsWith('-recovery'),
  )

  const correct = primaryDecisions.filter(
    item => item.correct,
  ).length

  return {
    correct,
    total: primaryDecisions.length,
    recoverySteps:
      state.history.length - primaryDecisions.length,
    score:
      primaryDecisions.length === 0
        ? 0
        : Math.round(
            correct / primaryDecisions.length * 100,
          ),
    completed: state.nodeId === null,
  }
}

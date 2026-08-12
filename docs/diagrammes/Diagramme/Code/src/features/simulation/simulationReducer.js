export const SimulationStep = Object.freeze({
  CLOSED: "CLOSED",
  DOMAIN_SELECTION: "DOMAIN_SELECTION",
  MODE_SELECTION: "MODE_SELECTION",
  CONFIGURATION: "CONFIGURATION",
  REVIEW: "REVIEW",
  SUBMITTING: "SUBMITTING",
  SUCCESS: "SUCCESS",
  ERROR: "ERROR",
});

export const initialSimulationState = {
  step: SimulationStep.CLOSED,
  domain: "BIOLOGICAL",
  mode: "PREDEFINED_SCENARIO",
  scenarioId: "BIOLOGICAL_SUMMER_HEAT",
  values: {},
  states: {},
  target: { hiveId: "", deviceId: "" },
  error: null,
  result: null,
  dirty: false,
};

export function simulationReducer(state, action) {
  switch (action.type) {
    case "OPEN": return { ...initialSimulationState, ...action.payload, step: SimulationStep.DOMAIN_SELECTION };
    case "CLOSE": return initialSimulationState;
    case "NEXT": return { ...state, step: action.step };
    case "BACK": return { ...state, step: action.step };
    case "DOMAIN": return { ...state, domain: action.domain, scenarioId: action.scenarioId, dirty: true };
    case "MODE": return { ...state, mode: action.mode, dirty: true };
    case "SCENARIO": return { ...state, scenarioId: action.scenarioId, dirty: true };
    case "TARGET": return { ...state, target: action.target, dirty: true };
    case "VALUES": return { ...state, values: { ...state.values, ...action.values }, dirty: true };
    case "STATES": return { ...state, states: { ...state.states, ...action.states }, dirty: true };
    case "SUBMIT": return { ...state, step: SimulationStep.SUBMITTING, error: null };
    case "SUCCESS": return { ...state, step: SimulationStep.SUCCESS, result: action.result, dirty: false };
    case "ERROR": return { ...state, step: SimulationStep.ERROR, error: action.error };
    case "RETRY": return { ...state, step: SimulationStep.REVIEW, error: null };
    default: return state;
  }
}

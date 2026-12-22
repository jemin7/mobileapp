import { testMockState } from "../mock-state.mjs";

export function randomUUID() {
  return testMockState.crypto.randomUUID();
}

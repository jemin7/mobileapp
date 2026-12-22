import { testMockState } from "../mock-state.mjs";

export const Platform = {
  get OS() {
    return testMockState.platformOS;
  },
  select(specifics) {
    if (Object.prototype.hasOwnProperty.call(specifics, testMockState.platformOS)) {
      return specifics[testMockState.platformOS];
    }
    return specifics.default;
  },
};

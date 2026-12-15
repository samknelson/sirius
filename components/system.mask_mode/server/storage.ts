import { getStorage } from "../../../server/storage/registry";
import { maskModeStorage } from "./storage/mask-mode";

export function createStorage() {
  return {
    get maskMode() {
      return getStorage(maskModeStorage);
    },
  };
}

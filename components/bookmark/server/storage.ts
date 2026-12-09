import { getStorage } from "../../../server/storage/registry";
import { bookmarkStorage } from "./storage/bookmarks";

export function createStorage() {
  return {
    get bookmarks() { return getStorage(bookmarkStorage); },
  };
}

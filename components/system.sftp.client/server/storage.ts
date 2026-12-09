import { getStorage } from "../../../server/storage/registry";
import { sftpClientDestinationStorage, type SftpClientDestinationStorage } from "./storage/sftp-client-destinations";

export function createStorage(): { sftpClientDestinations: SftpClientDestinationStorage } {
  return {
    get sftpClientDestinations() { return getStorage(sftpClientDestinationStorage); },
  };
}

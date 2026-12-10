/** A contributed options rule's explicit, safe refusal at the write boundary. */
export class OptionsWriteError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "OptionsWriteError";
  }
}

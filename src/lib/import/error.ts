/** Its message is written for the person who chose the file. */
export class ImportError extends Error {}
export function fail(message: string): never {
  throw new ImportError(message);
}

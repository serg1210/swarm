// A definite loss of publication authority is not a transient transport failure.
export class ClaimLostError extends Error {
  constructor(message = 'The claim is no longer current. Nothing was submitted.') {
    super(message);
    this.name = 'ClaimLostError';
  }
}

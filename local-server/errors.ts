// Request failures are reported to the client without retrying the order.
export class LocalWorldError extends Error {
  constructor(message:string,readonly status=409){
    super(message);
  }
}

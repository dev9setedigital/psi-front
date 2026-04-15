export type PageSpeedErrorCode =
  | 'timeout'
  | 'network'
  | 'rate_limit'
  | 'unauthorized'
  | 'bad_request'
  | 'invalid_response'
  | 'cancelled'
  | 'upstream';

export class PageSpeedRequestError extends Error {
  constructor(
    public readonly code: PageSpeedErrorCode,
    message: string,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'PageSpeedRequestError';
  }
}

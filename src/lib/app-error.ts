export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly options?: {
      code?: string;
      details?: unknown;
    },
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class AppError extends Error {
    statusCode;
    options;
    constructor(statusCode, message, options) {
        super(message);
        this.statusCode = statusCode;
        this.options = options;
        this.name = 'AppError';
    }
}
//# sourceMappingURL=app-error.js.map
export class PageSpeedRequestError extends Error {
    code;
    statusCode;
    constructor(code, message, statusCode) {
        super(message);
        this.code = code;
        this.statusCode = statusCode;
        this.name = 'PageSpeedRequestError';
    }
}
//# sourceMappingURL=page-speed-error.js.map
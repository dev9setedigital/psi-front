import { app } from './app.js';
import { env } from './config/env.js';
import { analysisService } from './services/analysis.service.js';
await analysisService.initialize();
app.listen(env.port, () => {
    console.log(`PageSpeed backend listening on http://localhost:${env.port}`);
});
//# sourceMappingURL=server.js.map
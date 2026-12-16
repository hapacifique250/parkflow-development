import app from "@/app.js";
import { config } from '@/config/env.js';

const PORT = config.port;


app.listen(PORT, () => {
    console.log(`🚀 Server running in ${(config.environment ?? 'development').toUpperCase()} mode`);
    console.log(`🌐 URL: ${config.apiBaseUrl}`);
    console.log(`📡 Port: ${PORT}`);
    console.log(`🔒 CORS Origins: ${config.corsOrigins.join(', ')}`);
    console.log(`📚 Swagger Docs: http://localhost:${PORT}/api/documentation`);
});

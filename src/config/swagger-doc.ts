import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

const isProduction = process.env.NODE_ENV === 'production';

const options: swaggerJsdoc.Options = {
    definition: {
        openapi: '3.0.3',
        info: {
            title: 'ParkFlow Backend API',
            version: '1.0.0',
            description: 'Core backend API for the ParkFlow project',
            contact: {
                name: "ParkFlow Backend Team",
                email: "hapacifique11@gmail.com"
            }
        },
        servers: [
            {
                url: 'http://localhost:3000',
                description: `Development server`,
            },
            {
                url: `https://parkflow-backend-ecrw.onrender.com`,
                description: `Production server`,
            },
        ],
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: 'http',
                    scheme: 'bearer',
                    bearerFormat: 'JWT',
                    description: 'Access token from /api/v1/auth/login or /api/v1/auth/register',
                },
            },
        },
    },
    apis: [
        isProduction
            ? './dist/src/modules/**/*.routes.js'
            : './src/modules/**/*.routes.ts',
    ],
};

export const specs = swaggerJsdoc(options);
export { swaggerUi };

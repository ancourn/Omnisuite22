const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { expressjwt: jwt } = require('express-jwt');
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');
const winston = require('winston');
const knex = require('knex');
require('dotenv').config();

const insightsRoutes = require('./routes/insights');
const openFGAMiddleware = require('./middleware/openFGA');

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize logger
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'insights-api.log' })
  ]
});

// Initialize Knex
const db = knex({
  client: 'pg',
  connection: {
    host: process.env.PGHOST || 'localhost',
    port: process.env.PGPORT || 5432,
    database: process.env.PGDATABASE || 'omnisuite',
    user: process.env.PGUSER || 'omnisuite',
    password: process.env.PGPASSWORD || 'omnisuite_password',
  },
  pool: { min: 2, max: 10 }
});

// Make database available to routes
app.locals.db = db;
app.locals.logger = logger;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// JWT Authentication middleware
const jwtMiddleware = jwt({
  secret: process.env.JWT_SECRET || 'your-secret-key',
  algorithms: ['HS256'],
  requestProperty: 'user',
  getToken: function fromHeaderOrQuerystring(req) {
    if (req.headers.authorization && req.headers.authorization.split(' ')[0] === 'Bearer') {
      return req.headers.authorization.split(' ')[1];
    } else if (req.query && req.query.token) {
      return req.query.token;
    }
    return null;
  }
}).unless({ path: ['/api-docs', '/api-docs.json'] });

// OpenAPI/Swagger configuration
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'OmniSuite Insights API',
      version: '1.0.0',
      description: 'Secure API for accessing team insights and wellness management',
      contact: {
        name: 'OmniSuite Team',
        email: 'support@omnisuite.com'
      }
    },
    servers: [
      {
        url: `http://localhost:${PORT}`,
        description: 'Development server'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'string',
              description: 'Error message'
            },
            details: {
              type: 'object',
              description: 'Additional error details'
            }
          }
        },
        TeamInsight: {
          type: 'object',
          properties: {
            user_id: {
              type: 'string',
              description: 'User identifier'
            },
            user_name: {
              type: 'string',
              description: 'User display name'
            },
            hours_worked: {
              type: 'number',
              description: 'Total hours worked in the week'
            },
            after_hours: {
              type: 'number',
              description: 'Hours worked after 8 PM or before 6 AM'
            },
            risk_level: {
              type: 'string',
              enum: ['low', 'medium', 'high'],
              description: 'Calculated risk level'
            },
            score: {
              type: 'number',
              description: 'Risk score (0-100)'
            }
          }
        },
        WellnessRequest: {
          type: 'object',
          required: ['user_id', 'message'],
          properties: {
            user_id: {
              type: 'string',
              description: 'User to send wellness check to'
            },
            message: {
              type: 'string',
              description: 'Personalized wellness message'
            },
            priority: {
              type: 'string',
              enum: ['low', 'medium', 'high'],
              default: 'medium',
              description: 'Wellness check priority'
            }
          }
        },
        WellnessResponse: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              description: 'Whether the wellness check was sent successfully'
            },
            message_id: {
              type: 'string',
              description: 'Unique identifier for the wellness check'
            },
            scheduled_at: {
              type: 'string',
              format: 'date-time',
              description: 'When the wellness check was scheduled'
            }
          }
        }
      }
    },
    security: [
      {
        bearerAuth: []
      }
    ]
  },
  apis: ['./routes/*.js', './index.js']
};

const specs = swaggerJsdoc(swaggerOptions);

// Swagger UI
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs, {
  explorer: true,
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'OmniSuite Insights API Documentation'
}));

// Serve OpenAPI specification
app.get('/api-docs.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(specs);
});

// Health check endpoint
/**
 * @openapi
 * /health:
 *   get:
 *     summary: Health check endpoint
 *     tags: [System]
 *     responses:
 *       200:
 *         description: API is healthy
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   example: healthy
 *                 timestamp:
 *                   type: string
 *                   format: date-time
 *                 version:
 *                   type: string
 *                   example: 1.0.0
 */
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Apply JWT authentication to all routes except health check and docs
app.use(jwtMiddleware);

// Error handler for JWT
app.use((err, req, res, next) => {
  if (err.name === 'UnauthorizedError') {
    logger.warn('Unauthorized access attempt', {
      ip: req.ip,
      path: req.path,
      error: err.message
    });
    return res.status(401).json({ 
      error: 'Invalid or missing authentication token',
      details: err.message 
    });
  }
  next(err);
});

// Apply OpenFGA middleware
app.use(openFGAMiddleware);

// API routes
app.use('/insights', insightsRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ 
    error: 'Endpoint not found',
    path: req.path,
    method: req.method 
  });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error', {
    error: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
    user: req.user?.sub
  });

  // Don't leak error details in production
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  res.status(err.status || 500).json({
    error: isDevelopment ? err.message : 'Internal server error',
    ...(isDevelopment && { stack: err.stack })
  });
});

// Graceful shutdown
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

async function gracefulShutdown() {
  logger.info('Received shutdown signal, closing server...');
  
  try {
    await db.destroy();
    logger.info('Database connections closed');
    
    process.exit(0);
  } catch (error) {
    logger.error('Error during graceful shutdown', { error: error.message });
    process.exit(1);
  }
}

// Start server
app.listen(PORT, () => {
  logger.info(`Insights API server running on port ${PORT}`);
  logger.info(`API documentation available at http://localhost:${PORT}/api-docs`);
});

module.exports = app;
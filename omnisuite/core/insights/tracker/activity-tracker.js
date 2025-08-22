const { connect, StringCodec } = require('nats');
const winston = require('winston');
const { Pool } = require('pg');
const { setTimeout } = require('timers/promises');

class ActivityTracker {
  constructor() {
    this.nc = null;
    this.js = null;
    this.subscription = null;
    this.activityBatch = new Map();
    this.batchInterval = null;
    this.isRunning = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.baseReconnectDelay = 1000;
    
    // Initialize logger
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
      ),
      transports: [
        new winston.transports.Console(),
        new winston.transports.File({ filename: 'activity-tracker.log' })
      ]
    });

    // Initialize PostgreSQL pool
    this.pool = new Pool({
      host: process.env.PGHOST || 'localhost',
      port: process.env.PGPORT || 5432,
      database: process.env.PGDATABASE || 'omnisuite',
      user: process.env.PGUSER || 'omnisuite',
      password: process.env.PGPASSWORD || 'omnisuite_password',
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });

    // String codec for NATS messages
    this.sc = StringCodec();
  }

  async initialize() {
    try {
      await this.createDatabaseTable();
      await this.connectToNATS();
      this.startBatching();
      this.setupGracefulShutdown();
      this.isRunning = true;
      this.logger.info('ActivityTracker initialized successfully');
    } catch (error) {
      this.logger.error('Failed to initialize ActivityTracker', { error: error.message });
      throw error;
    }
  }

  async createDatabaseTable() {
    const createTableQuery = `
      CREATE TABLE IF NOT EXISTS user_hourly_activity (
        user_id VARCHAR(255) NOT NULL,
        tenant_id VARCHAR(255) NOT NULL,
        hour TIMESTAMP NOT NULL,
        is_active BOOLEAN NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, tenant_id, hour)
      );
      
      CREATE INDEX IF NOT EXISTS idx_user_hourly_activity_tenant_hour 
      ON user_hourly_activity(tenant_id, hour);
      
      CREATE INDEX IF NOT EXISTS idx_user_hourly_activity_user_tenant 
      ON user_hourly_activity(user_id, tenant_id);
    `;

    try {
      await this.pool.query(createTableQuery);
      this.logger.info('Database table created/verified successfully');
    } catch (error) {
      this.logger.error('Failed to create database table', { error: error.message });
      throw error;
    }
  }

  async connectToNATS() {
    const servers = process.env.NATS_URL || 'nats://localhost:4222';
    
    try {
      this.nc = await connect({
        servers: servers.split(','),
        reconnect: false, // We'll handle reconnection manually
        timeout: 5000,
      });

      this.js = this.nc.jetstream();
      
      // Create JetStream stream if it doesn't exist
      try {
        await this.js.streams.add({
          name: 'USER_ACTIVITY',
          subjects: ['user.activity'],
          retention: 'limits',
          max_msgs: 1000000,
          max_age: 30 * 24 * 60 * 60 * 1000000000, // 30 days in nanoseconds
          storage: 'file',
        });
        this.logger.info('JetStream stream created/verified');
      } catch (error) {
        if (error.message.includes('stream name already in use')) {
          this.logger.info('JetStream stream already exists');
        } else {
          throw error;
        }
      }

      // Create consumer if it doesn't exist
      try {
        await this.js.consumers.add('USER_ACTIVITY', {
          durable_name: 'activity-tracker',
          ack_policy: 'explicit',
          max_waiting: 100,
          max_ack_pending: 1000,
        });
        this.logger.info('JetStream consumer created/verified');
      } catch (error) {
        if (error.message.includes('consumer already exists')) {
          this.logger.info('JetStream consumer already exists');
        } else {
          throw error;
        }
      }

      // Subscribe to messages
      this.subscription = await this.js.subscribe('user.activity', {
        stream: 'USER_ACTIVITY',
        durable: 'activity-tracker',
        callback: (err, msg) => this.handleMessage(err, msg)
      });

      this.logger.info('Connected to NATS JetStream successfully');
      this.reconnectAttempts = 0; // Reset reconnect attempts on successful connection
      
    } catch (error) {
      this.logger.error('Failed to connect to NATS JetStream', { error: error.message });
      await this.handleReconnection();
    }
  }

  async handleMessage(err, msg) {
    if (err) {
      this.logger.error('Error processing message', { error: err.message });
      return;
    }

    try {
      const data = JSON.parse(this.sc.decode(msg.data));
      
      // Validate message structure
      if (!this.validateMessage(data)) {
        this.logger.warn('Invalid message structure', { data });
        msg.ack();
        return;
      }

      // Log the event
      this.logger.info('User activity received', {
        user_id: data.user_id,
        tenant_id: data.tenant_id,
        app: data.app,
        action: data.action,
        timestamp: data.timestamp
      });

      // Add to batch
      this.addToBatch(data);
      
      // Acknowledge message
      msg.ack();
      
    } catch (error) {
      this.logger.error('Error processing activity message', { error: error.message });
      // Don't acknowledge on error, will be retried
    }
  }

  validateMessage(data) {
    const requiredFields = ['user_id', 'tenant_id', 'app', 'action', 'timestamp'];
    return requiredFields.every(field => data[field] !== undefined && data[field] !== null);
  }

  addToBatch(data) {
    const hour = new Date(data.timestamp);
    hour.setMinutes(0, 0, 0); // Round to the hour
    
    const key = `${data.user_id}:${data.tenant_id}:${hour.toISOString()}`;
    
    this.activityBatch.set(key, {
      user_id: data.user_id,
      tenant_id: data.tenant_id,
      hour: hour,
      is_active: true,
      last_activity: new Date(data.timestamp)
    });
  }

  startBatching() {
    this.batchInterval = setInterval(async () => {
      await this.processBatch();
    }, 10000); // Process batch every 10 seconds

    this.logger.info('Batch processing started (10-second intervals)');
  }

  async processBatch() {
    if (this.activityBatch.size === 0) {
      return;
    }

    const batchToProcess = new Map(this.activityBatch);
    this.activityBatch.clear();

    try {
      const query = `
        INSERT INTO user_hourly_activity (user_id, tenant_id, hour, is_active)
        VALUES ${Array.from(batchToProcess.values()).map(() => '(?, ?, ?, ?)').join(',')}
        ON CONFLICT (user_id, tenant_id, hour) 
        DO UPDATE SET 
          is_active = EXCLUDED.is_active,
          updated_at = CURRENT_TIMESTAMP
      `;

      const values = [];
      batchToProcess.forEach(activity => {
        values.push(
          activity.user_id,
          activity.tenant_id,
          activity.hour,
          activity.is_active
        );
      });

      await this.pool.query(query, values);
      
      this.logger.info(`Processed batch of ${batchToProcess.size} activities`);
      
    } catch (error) {
      this.logger.error('Failed to process batch', { 
        error: error.message,
        batchSize: batchToProcess.size 
      });
      
      // Re-add failed items to the batch for retry
      batchToProcess.forEach((value, key) => {
        this.activityBatch.set(key, value);
      });
    }
  }

  async handleReconnection() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.logger.error('Max reconnection attempts reached, shutting down');
      await this.shutdown();
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(
      this.baseReconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
      30000 // Max 30 seconds
    );

    this.logger.info(`Attempting to reconnect in ${delay}ms (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
    
    await setTimeout(delay);
    
    try {
      if (this.nc) {
        await this.nc.close();
      }
      await this.connectToNATS();
    } catch (error) {
      this.logger.error('Reconnection failed', { error: error.message });
      await this.handleReconnection();
    }
  }

  setupGracefulShutdown() {
    const shutdown = async (signal) => {
      this.logger.info(`Received ${signal}, shutting down gracefully...`);
      await this.shutdown();
      process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGQUIT', () => shutdown('SIGQUIT'));
  }

  async shutdown() {
    this.isRunning = false;
    
    // Stop batching
    if (this.batchInterval) {
      clearInterval(this.batchInterval);
      this.batchInterval = null;
    }

    // Process remaining batch
    if (this.activityBatch.size > 0) {
      this.logger.info('Processing remaining batch before shutdown...');
      await this.processBatch();
    }

    // Close NATS connection
    if (this.subscription) {
      try {
        await this.subscription.unsubscribe();
      } catch (error) {
        this.logger.error('Error unsubscribing from NATS', { error: error.message });
      }
    }

    if (this.nc) {
      try {
        await this.nc.close();
      } catch (error) {
        this.logger.error('Error closing NATS connection', { error: error.message });
      }
    }

    // Close PostgreSQL pool
    if (this.pool) {
      try {
        await this.pool.end();
      } catch (error) {
        this.logger.error('Error closing PostgreSQL pool', { error: error.message });
      }
    }

    this.logger.info('ActivityTracker shutdown complete');
  }
}

// Main execution
async function main() {
  const tracker = new ActivityTracker();
  
  try {
    await tracker.initialize();
    this.logger.info('ActivityTracker is running...');
    
    // Keep the process alive
    process.on('unhandledRejection', (reason, promise) => {
      tracker.logger.error('Unhandled Rejection at:', { reason, promise });
    });
    
    process.on('uncaughtException', (error) => {
      tracker.logger.error('Uncaught Exception:', { error: error.message, stack: error.stack });
      process.exit(1);
    });
    
  } catch (error) {
    console.error('Failed to start ActivityTracker:', error.message);
    process.exit(1);
  }
}

// Export for testing
module.exports = ActivityTracker;

// Run if called directly
if (require.main === module) {
  main();
}
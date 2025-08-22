const { connect, StringCodec } = require('nats');
const winston = require('winston');
const knex = require('knex');
const { setTimeout } = require('timers/promises');

class BurnoutScorer {
  constructor() {
    this.nc = null;
    this.js = null;
    this.isRunning = false;
    this.dailyJob = null;
    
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
        new winston.transports.File({ filename: 'burnout-scorer.log' })
      ]
    });

    // Initialize Knex.js
    this.knex = knex({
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

    // String codec for NATS messages
    this.sc = StringCodec();
  }

  async initialize() {
    try {
      await this.createDatabaseTables();
      await this.connectToNATS();
      this.startDailyJob();
      this.setupGracefulShutdown();
      this.isRunning = true;
      this.logger.info('BurnoutScorer initialized successfully');
    } catch (error) {
      this.logger.error('Failed to initialize BurnoutScorer', { error: error.message });
      throw error;
    }
  }

  async createDatabaseTables() {
    try {
      // Create insights_summary table
      await this.knex.schema.createTableIfNotExists('insights_summary', (table) => {
        table.string('user_id').notNullable();
        table.string('tenant_id').notNullable();
        table.date('week').notNullable(); // Week start date
        table.enum('risk_level', ['low', 'medium', 'high']).notNullable();
        table.integer('score').notNullable(); // 0-100 score
        table.jsonb('triggers').notNullable(); // Array of trigger reasons
        table.timestamps(true, true);
        
        // Primary key
        table.primary(['user_id', 'week']);
        
        // Indexes
        table.index(['tenant_id', 'week']);
        table.index(['risk_level']);
        table.index(['score']);
      });

      // Create vacation_records table for tracking user vacations
      await this.knex.schema.createTableIfNotExists('vacation_records', (table) => {
        table.string('user_id').notNullable();
        table.string('tenant_id').notNullable();
        table.date('start_date').notNullable();
        table.date('end_date').notNullable();
        table.string('vacation_type').notNullable(); // 'paid', 'unpaid', 'sick'
        table.string('status').notNullable(); // 'approved', 'pending', 'rejected'
        table.timestamps(true, true);
        
        // Indexes
        table.index(['user_id', 'tenant_id']);
        table.index(['start_date', 'end_date']);
      });

      this.logger.info('Database tables created/verified successfully');
    } catch (error) {
      this.logger.error('Failed to create database tables', { error: error.message });
      throw error;
    }
  }

  async connectToNATS() {
    const servers = process.env.NATS_URL || 'nats://localhost:4222';
    
    try {
      this.nc = await connect({
        servers: servers.split(','),
        reconnect: true,
        maxReconnectAttempts: 10,
        reconnectTimeWait: 2000,
      });

      this.js = this.nc.jetstream();
      this.logger.info('Connected to NATS successfully');
    } catch (error) {
      this.logger.error('Failed to connect to NATS', { error: error.message });
      throw error;
    }
  }

  startDailyJob() {
    // Run immediately on start, then every 24 hours
    this.runDailyScoring();
    
    // For simulation purposes, run every 5 minutes instead of 24 hours
    const interval = 5 * 60 * 1000; // 5 minutes for testing, change to 24 * 60 * 60 * 1000 for production
    this.dailyJob = setInterval(() => {
      this.runDailyScoring();
    }, interval);

    this.logger.info('Daily burnout scoring job started');
  }

  async runDailyScoring() {
    try {
      this.logger.info('Starting daily burnout scoring...');
      
      const lastWeekStart = this.getLastWeekStart();
      const lastWeekEnd = this.getLastWeekEnd();
      
      // Get all users with activity in the last week
      const users = await this.getUsersWithActivity(lastWeekStart, lastWeekEnd);
      
      this.logger.info(`Found ${users.length} users to analyze for week ${lastWeekStart.toISOString()}`);
      
      for (const user of users) {
        await this.analyzeUserBurnout(user.user_id, user.tenant_id, lastWeekStart, lastWeekEnd);
      }
      
      this.logger.info('Daily burnout scoring completed');
      
    } catch (error) {
      this.logger.error('Error in daily burnout scoring', { error: error.message });
    }
  }

  getLastWeekStart() {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Sunday, 1 = Monday, etc.
    const monday = new Date(now);
    monday.setDate(now.getDate() - dayOfWeek - 7); // Go to last week's Monday
    monday.setHours(0, 0, 0, 0);
    return monday;
  }

  getLastWeekEnd() {
    const start = this.getLastWeekStart();
    const end = new Date(start);
    end.setDate(start.getDate() + 6); // End on Sunday
    end.setHours(23, 59, 59, 999);
    return end;
  }

  async getUsersWithActivity(weekStart, weekEnd) {
    try {
      const users = await this.knex('user_hourly_activity')
        .select('user_id', 'tenant_id')
        .whereBetween('hour', [weekStart, weekEnd])
        .groupBy('user_id', 'tenant_id')
        .distinct();
      
      return users;
    } catch (error) {
      this.logger.error('Error fetching users with activity', { error: error.message });
      throw error;
    }
  }

  async analyzeUserBurnout(userId, tenantId, weekStart, weekEnd) {
    try {
      // Get user activity for the week
      const activityData = await this.getUserActivity(userId, tenantId, weekStart, weekEnd);
      
      // Get vacation records for the user
      const vacationRecords = await this.getVacationRecords(userId, tenantId, weekStart, weekEnd);
      
      // Calculate risk level and score
      const analysis = this.calculateBurnoutRisk(activityData, vacationRecords, weekStart, weekEnd);
      
      // Save results to database
      await this.saveInsightSummary(userId, tenantId, weekStart, analysis);
      
      // Emit alert if high risk
      if (analysis.risk_level === 'high') {
        await this.emitHighRiskAlert(userId, tenantId, analysis);
      }
      
      this.logger.info('User burnout analysis completed', {
        user_id: userId,
        tenant_id: tenantId,
        week: weekStart.toISOString(),
        risk_level: analysis.risk_level,
        score: analysis.score
      });
      
    } catch (error) {
      this.logger.error('Error analyzing user burnout', { 
        user_id: userId, 
        tenant_id: tenantId, 
        error: error.message 
      });
    }
  }

  async getUserActivity(userId, tenantId, weekStart, weekEnd) {
    try {
      const activities = await this.knex('user_hourly_activity')
        .select('*')
        .where({
          user_id: userId,
          tenant_id: tenantId
        })
        .whereBetween('hour', [weekStart, weekEnd])
        .orderBy('hour', 'asc');
      
      return activities;
    } catch (error) {
      this.logger.error('Error fetching user activity', { error: error.message });
      throw error;
    }
  }

  async getVacationRecords(userId, tenantId, weekStart, weekEnd) {
    try {
      const vacations = await this.knex('vacation_records')
        .select('*')
        .where({
          user_id: userId,
          tenant_id: tenantId,
          status: 'approved'
        })
        .where(function() {
          this.whereBetween('start_date', [weekStart, weekEnd])
            .orWhereBetween('end_date', [weekStart, weekEnd])
            .orWhere(function() {
              this.where('start_date', '<=', weekStart)
                .where('end_date', '>=', weekEnd);
            });
        });
      
      return vacations;
    } catch (error) {
      this.logger.error('Error fetching vacation records', { error: error.message });
      throw error;
    }
  }

  calculateBurnoutRisk(activityData, vacationRecords, weekStart, weekEnd) {
    const triggers = [];
    let riskScore = 0;
    let riskLevel = 'low';

    // Calculate total hours worked
    const totalHours = activityData.length; // Each record represents 1 hour
    if (totalHours > 50) {
      triggers.push('high_hours_over_50');
      riskScore += 40;
    }

    // Calculate after-hours work (8 PM - 6 AM)
    const afterHoursActivities = activityData.filter(activity => {
      const hour = new Date(activity.hour).getHours();
      return hour >= 20 || hour < 6; // 8 PM to 6 AM
    });
    const afterHoursCount = afterHoursActivities.length;

    if (totalHours > 45 && afterHoursCount > 10) {
      triggers.push('high_hours_with_excessive_after_hours');
      riskScore += 30;
    }

    // Check for consecutive days with no activity (離職 risk)
    const consecutiveInactiveDays = this.getConsecutiveInactiveDays(activityData, weekStart, weekEnd);
    const hasVacation = vacationRecords.length > 0;

    if (consecutiveInactiveDays >= 3 && !hasVacation) {
      triggers.push('consecutive_inactive_days_no_vacation');
      riskScore += 50;
    }

    // Determine risk level based on score
    if (riskScore >= 50) {
      riskLevel = 'high';
    } else if (riskScore >= 30) {
      riskLevel = 'medium';
    }

    return {
      risk_level: riskLevel,
      score: Math.min(riskScore, 100), // Cap at 100
      triggers: triggers
    };
  }

  getConsecutiveInactiveDays(activityData, weekStart, weekEnd) {
    const activeDays = new Set();
    
    // Mark active days
    activityData.forEach(activity => {
      const date = new Date(activity.hour);
      const dayKey = date.toISOString().split('T')[0]; // YYYY-MM-DD
      activeDays.add(dayKey);
    });

    // Check for consecutive inactive days
    let maxConsecutiveInactive = 0;
    let currentConsecutiveInactive = 0;
    
    const currentDate = new Date(weekStart);
    while (currentDate <= weekEnd) {
      const dayKey = currentDate.toISOString().split('T')[0];
      
      if (!activeDays.has(dayKey)) {
        currentConsecutiveInactive++;
        maxConsecutiveInactive = Math.max(maxConsecutiveInactive, currentConsecutiveInactive);
      } else {
        currentConsecutiveInactive = 0;
      }
      
      currentDate.setDate(currentDate.getDate() + 1);
    }

    return maxConsecutiveInactive;
  }

  async saveInsightSummary(userId, tenantId, weekStart, analysis) {
    try {
      await this.knex('insights_summary')
        .insert({
          user_id: userId,
          tenant_id: tenantId,
          week: weekStart,
          risk_level: analysis.risk_level,
          score: analysis.score,
          triggers: JSON.stringify(analysis.triggers),
          created_at: new Date(),
          updated_at: new Date()
        })
        .onConflict(['user_id', 'week'])
        .merge({
          risk_level: analysis.risk_level,
          score: analysis.score,
          triggers: JSON.stringify(analysis.triggers),
          updated_at: new Date()
        });
      
    } catch (error) {
      this.logger.error('Error saving insight summary', { error: error.message });
      throw error;
    }
  }

  async emitHighRiskAlert(userId, tenantId, analysis) {
    try {
      if (!this.js) {
        this.logger.warn('NATS JetStream not available, skipping alert emission');
        return;
      }

      const alertMessage = {
        user_id: userId,
        tenant_id: tenantId,
        alert_type: 'high_risk_burnout',
        risk_level: analysis.risk_level,
        score: analysis.score,
        triggers: analysis.triggers,
        timestamp: new Date().toISOString(),
        priority: 'high'
      };

      const message = this.sc.encode(JSON.stringify(alertMessage));
      
      await this.js.publish('insights.alert.high-risk', message);
      
      this.logger.info('High-risk alert emitted', {
        user_id: userId,
        tenant_id: tenantId,
        score: analysis.score
      });
      
    } catch (error) {
      this.logger.error('Error emitting high-risk alert', { error: error.message });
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
    
    // Stop daily job
    if (this.dailyJob) {
      clearInterval(this.dailyJob);
      this.dailyJob = null;
    }

    // Close NATS connection
    if (this.nc) {
      try {
        await this.nc.close();
      } catch (error) {
        this.logger.error('Error closing NATS connection', { error: error.message });
      }
    }

    // Close Knex connection
    if (this.knex) {
      try {
        await this.knex.destroy();
      } catch (error) {
        this.logger.error('Error closing Knex connection', { error: error.message });
      }
    }

    this.logger.info('BurnoutScorer shutdown complete');
  }
}

// Main execution
async function main() {
  const scorer = new BurnoutScorer();
  
  try {
    await scorer.initialize();
    scorer.logger.info('BurnoutScorer is running...');
    
    // Keep the process alive
    process.on('unhandledRejection', (reason, promise) => {
      scorer.logger.error('Unhandled Rejection at:', { reason, promise });
    });
    
    process.on('uncaughtException', (error) => {
      scorer.logger.error('Uncaught Exception:', { error: error.message, stack: error.stack });
      process.exit(1);
    });
    
  } catch (error) {
    console.error('Failed to start BurnoutScorer:', error.message);
    process.exit(1);
  }
}

// Export for testing
module.exports = BurnoutScorer;

// Run if called directly
if (require.main === module) {
  main();
}
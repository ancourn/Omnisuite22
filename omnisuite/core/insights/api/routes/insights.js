const express = require('express');
const { body, query, validationResult } = require('express-validator');
const router = express.Router();

/**
 * @openapi
 * /insights/team:
 *   get:
 *     summary: Get aggregated team insights
 *     description: Returns aggregated insights for team members including hours worked, after-hours activity, and risk levels
 *     tags: [Insights]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: tenant_id
 *         schema:
 *           type: string
 *         required: true
 *         description: Tenant identifier
 *       - in: query
 *         name: week_start
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date of the week to analyze (defaults to current week)
 *       - in: query
 *         name: team_id
 *         schema:
 *           type: string
 *         description: Filter by specific team (optional)
 *     responses:
 *       200:
 *         description: Successfully retrieved team insights
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/TeamInsight'
 *                 metadata:
 *                   type: object
 *                   properties:
 *                     total_users:
 *                       type: number
 *                     week_start:
 *                       type: string
 *                       format: date
 *                     week_end:
 *                       type: string
 *                       format: date
 *       400:
 *         description: Invalid input parameters
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: Forbidden - insufficient permissions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/team', [
  query('tenant_id').notEmpty().withMessage('tenant_id is required'),
  query('week_start').optional().isISO8601().withMessage('week_start must be a valid date'),
  query('team_id').optional().isString().withMessage('team_id must be a string')
], async (req, res) => {
  try {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }

    // Check OpenFGA permission
    if (!req.user.permissions?.includes('view_team_insights')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'Insufficient permissions to view team insights'
      });
    }

    const { tenant_id, week_start, team_id } = req.query;
    const db = req.app.locals.db;
    const logger = req.app.locals.logger;

    // Calculate week boundaries
    let weekStartDate = week_start ? new Date(week_start) : new Date();
    const dayOfWeek = weekStartDate.getDay();
    const monday = new Date(weekStartDate);
    monday.setDate(weekStartDate.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1)); // Adjust to Monday
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    logger.info('Fetching team insights', {
      tenant_id,
      week_start: monday.toISOString(),
      team_id
    });

    // Get team insights data
    const insights = await getTeamInsights(db, tenant_id, monday, sunday, team_id);

    res.json({
      success: true,
      data: insights,
      metadata: {
        total_users: insights.length,
        week_start: monday.toISOString(),
        week_end: sunday.toISOString()
      }
    });

  } catch (error) {
    const logger = req.app.locals.logger;
    logger.error('Error fetching team insights', {
      error: error.message,
      stack: error.stack,
      user: req.user?.sub,
      query: req.query
    });

    res.status(500).json({
      error: 'Internal server error',
      ...(process.env.NODE_ENV === 'development' && { details: error.message })
    });
  }
});

/**
 * @openapi
 * /insights/wellness:
 *   post:
 *     summary: Trigger wellness check-in email
 *     description: Sends a wellness check-in email to a user who may be experiencing burnout
 *     tags: [Insights]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/WellnessRequest'
 *     responses:
 *       200:
 *         description: Wellness check-in scheduled successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/WellnessResponse'
 *       400:
 *         description: Invalid input parameters
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: Forbidden - insufficient permissions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.post('/wellness', [
  body('user_id').notEmpty().withMessage('user_id is required'),
  body('message').notEmpty().withMessage('message is required'),
  body('priority').optional().isIn(['low', 'medium', 'high']).withMessage('priority must be low, medium, or high')
], async (req, res) => {
  try {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.array()
      });
    }

    // Check OpenFGA permission
    if (!req.user.permissions?.includes('trigger_wellness_check')) {
      return res.status(403).json({
        error: 'Forbidden',
        details: 'Insufficient permissions to trigger wellness checks'
      });
    }

    const { user_id, message, priority = 'medium' } = req.body;
    const db = req.app.locals.db;
    const logger = req.app.locals.logger;

    logger.info('Triggering wellness check', {
      user_id,
      priority,
      triggered_by: req.user.sub
    });

    // Get user details
    const user = await db('users')
      .select('id', 'email', 'name', 'tenant_id')
      .where({ id: user_id })
      .first();

    if (!user) {
      return res.status(404).json({
        error: 'User not found',
        details: `No user found with id: ${user_id}`
      });
    }

    // Create wellness check record
    const wellnessCheck = {
      user_id,
      tenant_id: user.tenant_id,
      message,
      priority,
      triggered_by: req.user.sub,
      status: 'pending',
      created_at: new Date()
    };

    const [insertedId] = await db('wellness_checks').insert(wellnessCheck).returning('id');

    // TODO: Integrate with mail service to send actual email
    // This would typically involve publishing to a message queue or calling the mail service API
    logger.info('Wellness check created', {
      wellness_check_id: insertedId,
      user_email: user.email,
      priority
    });

    res.json({
      success: true,
      message_id: insertedId,
      scheduled_at: new Date().toISOString()
    });

  } catch (error) {
    const logger = req.app.locals.logger;
    logger.error('Error triggering wellness check', {
      error: error.message,
      stack: error.stack,
      user: req.user?.sub,
      body: req.body
    });

    res.status(500).json({
      error: 'Internal server error',
      ...(process.env.NODE_ENV === 'development' && { details: error.message })
    });
  }
});

// Helper function to get team insights
async function getTeamInsights(db, tenantId, weekStart, weekEnd, teamId = null) {
  try {
    // Get user activity data for the week
    const activityQuery = db('user_hourly_activity as uha')
      .select(
        'uha.user_id',
        'uha.tenant_id',
        db.raw('COUNT(*) as total_hours'),
        db.raw(`
          SUM(CASE 
            WHEN EXTRACT(HOUR FROM uha.hour) >= 20 OR EXTRACT(HOUR FROM uha.hour) < 6 
            THEN 1 ELSE 0 
          END) as after_hours
        `)
      )
      .where('uha.tenant_id', tenantId)
      .whereBetween('uha.hour', [weekStart, weekEnd])
      .groupBy('uha.user_id', 'uha.tenant_id');

    // Add team filter if provided
    if (teamId) {
      activityQuery
        .join('team_members as tm', 'uha.user_id', 'tm.user_id')
        .where('tm.team_id', teamId);
    }

    const activityData = await activityQuery;

    // Get insights summary data
    const insightsQuery = db('insights_summary as isum')
      .select(
        'isum.user_id',
        'isum.risk_level',
        'isum.score',
        'isum.triggers'
      )
      .where('isum.tenant_id', tenantId)
      .where('isum.week', weekStart);

    if (teamId) {
      insightsQuery
        .join('team_members as tm', 'isum.user_id', 'tm.user_id')
        .where('tm.team_id', teamId);
    }

    const insightsData = await insightsQuery;

    // Get user names
    const usersQuery = db('users')
      .select('id', 'name', 'email')
      .where('tenant_id', tenantId);

    if (teamId) {
      usersQuery
        .join('team_members as tm', 'users.id', 'tm.user_id')
        .where('tm.team_id', teamId);
    }

    const users = await usersQuery;

    // Combine all data
    const insightsMap = new Map();
    insightsData.forEach(insight => {
      insightsMap.set(insight.user_id, insight);
    });

    const activityMap = new Map();
    activityData.forEach(activity => {
      activityMap.set(activity.user_id, activity);
    });

    const userMap = new Map();
    users.forEach(user => {
      userMap.set(user.id, user);
    });

    // Build final result
    const result = [];
    const allUserIds = new Set([...insightsMap.keys(), ...activityMap.keys(), ...userMap.keys()]);

    allUserIds.forEach(userId => {
      const user = userMap.get(userId);
      const activity = activityMap.get(userId);
      const insight = insightsMap.get(userId);

      if (user) {
        result.push({
          user_id: userId,
          user_name: user.name,
          user_email: user.email,
          hours_worked: activity ? parseInt(activity.total_hours) : 0,
          after_hours: activity ? parseInt(activity.after_hours) : 0,
          risk_level: insight ? insight.risk_level : 'low',
          score: insight ? insight.score : 0,
          triggers: insight ? insight.triggers : []
        });
      }
    });

    return result;

  } catch (error) {
    console.error('Error in getTeamInsights:', error);
    throw error;
  }
}

module.exports = router;
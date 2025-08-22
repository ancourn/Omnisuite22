const winston = require('winston');

// Mock OpenFGA client for demonstration
// In production, this would use the actual OpenFGA SDK
class OpenFGAClient {
  constructor() {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      transports: [new winston.transports.Console()]
    });
  }

  async checkPermission(user, object, relation) {
    // Mock implementation - in production, this would call OpenFGA API
    // For now, we'll simulate permission checks based on user roles
    
    this.logger.info('Checking OpenFGA permission', {
      user,
      object,
      relation
    });

    // Simulate some users having permissions
    const mockPermissions = {
      'user1': ['view_team_insights', 'trigger_wellness_check'],
      'user2': ['view_team_insights'],
      'admin': ['view_team_insights', 'trigger_wellness_check']
    };

    const userPermissions = mockPermissions[user] || [];
    return userPermissions.includes(relation);
  }
}

const openFGAClient = new OpenFGAClient();

// OpenFGA middleware
const openFGAMiddleware = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required',
        details: 'User must be authenticated to access this resource'
      });
    }

    const userId = req.user.sub;
    const path = req.path;
    const method = req.method;

    // Map routes to required permissions
    const permissionMap = {
      'GET:/insights/team': 'view_team_insights',
      'POST:/insights/wellness': 'trigger_wellness_check'
    };

    const requiredPermission = permissionMap[`${method}:${path}`];

    if (!requiredPermission) {
      // No specific permission required for this route
      return next();
    }

    // Check permission with OpenFGA
    const hasPermission = await openFGAClient.checkPermission(
      userId,
      `insights:${path}`,
      requiredPermission
    );

    if (!hasPermission) {
      return res.status(403).json({
        error: 'Forbidden',
        details: `User does not have required permission: ${requiredPermission}`
      });
    }

    // Add permissions to user object for route handlers
    req.user.permissions = req.user.permissions || [];
    req.user.permissions.push(requiredPermission);

    next();

  } catch (error) {
    const logger = req.app.locals.logger;
    logger.error('OpenFGA middleware error', {
      error: error.message,
      stack: error.stack,
      user: req.user?.sub,
      path: req.path,
      method: req.method
    });

    res.status(500).json({
      error: 'Authorization service unavailable',
      details: 'Unable to verify permissions at this time'
    });
  }
};

module.exports = openFGAMiddleware;